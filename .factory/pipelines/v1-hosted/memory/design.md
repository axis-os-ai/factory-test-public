# Factory Memory System — Technical Design

## Architecture

```
                    ┌──────────────────────────┐
                    │   Chat Agent / Pipeline   │
                    │                           │
                    │  memory_save/search/...   │
                    └──────────┬────────────────┘
                               │
                    ┌──────────▼────────────────┐
                    │   MemoryStore (memory/)    │
                    │                            │
                    │  1. Write .md to disk      │
                    │  2. Compute embedding      │
                    │  3. Upsert pgvector        │
                    │  4. Update FTS index       │
                    │  5. Git commit             │
                    └──────────┬────────────────┘
                               │
              ┌────────────────┼────────────────┐
              │                │                │
    ┌─────────▼──────┐ ┌──────▼──────┐ ┌───────▼───────┐
    │  .factory/     │ │  Postgres   │ │  Postgres     │
    │  memory/*.md   │ │  pgvector   │ │  FTS index    │
    │  (git-tracked) │ │  embeddings │ │  memory_fts   │
    └────────────────┘ └─────────────┘ └───────────────┘

                    ┌──────────────────────────┐
                    │  Temporal Cron Workflow   │
                    │  (Dream State)           │
                    │                          │
                    │  Light Sleep: dedup      │
                    │  REM Sleep: connections  │
                    │  Deep Sleep: promotion   │
                    └──────────────────────────┘
```

## 1. Model Layer — Embedding API

### 1a. EmbeddingProvider Interface (model/embedding.go)

```go
// EmbeddingProvider generates vector embeddings from text.
type EmbeddingProvider interface {
    Name() string
    Embed(ctx context.Context, model string, texts []string) (*EmbeddingResponse, error)
}

// EmbeddingResponse holds the result of an embedding request.
type EmbeddingResponse struct {
    Embeddings [][]float32 // one vector per input text
    Model      string      // resolved model ID
    Dimension  int         // vector dimension
    TokensUsed int         // total input tokens consumed
}
```

### 1b. OpenAI Embedding Provider (model/openai_embedding.go)

OpenAI's text-embedding-3-small is the default. The implementation:
- POST to `https://api.openai.com/v1/embeddings`
- Body: `{"model": "text-embedding-3-small", "input": ["text1", "text2"]}`
- Response: `{"data": [{"embedding": [...], "index": 0}], "usage": {"total_tokens": N}}`
- Batch up to 100 texts per request (API limit: 8191 tokens per text)
- Reuse the existing OpenAI provider's HTTP client and API key

```go
// OpenAI provider gains Embed method.
func (o *OpenAI) Embed(ctx context.Context, model string, texts []string) (*EmbeddingResponse, error) {
    // POST /v1/embeddings with model + input
    // Parse response, extract embedding vectors
    // Return EmbeddingResponse with dimension from first vector length
}
```

### 1c. Anthropic Embedding Provider (model/anthropic_embedding.go)

Anthropic does not currently expose an embeddings API. The Anthropic provider's
`Embed()` method returns `ErrEmbeddingNotSupported`. If Anthropic adds embeddings
in the future, this is the extension point.

### 1d. Google Embedding Provider (model/google_embedding.go)

Google's text-embedding-004 is supported as an alternative:
- POST to `https://generativelanguage.googleapis.com/v1beta/models/{model}:embedContent`
- Body: `{"content": {"parts": [{"text": "..."}]}}`
- Batch via `batchEmbedContents` endpoint (up to 100 texts)

### 1e. Router Embedding Resolution (model/router.go)

```go
// Router gains Embed method, resolving via provider prefix.
func (r *Router) Embed(ctx context.Context, texts []string) (*EmbeddingResponse, error) {
    providerName, modelID := splitModelID(r.cfg.Memory.EmbeddingModel)
    provider, ok := r.providers[providerName]
    embedder, ok := provider.(EmbeddingProvider)
    return embedder.Embed(ctx, modelID, texts)
}
```

The Router checks `memory.embedding_model` in config. Provider prefix
(`openai/`, `google/`) routes to the correct provider. Only providers
implementing `EmbeddingProvider` are eligible.

## 2. Memory Store (memory/)

New package `memory/` at the repo root, same level as `model/`, `stage/`, `pipeline/`.

### 2a. Types (memory/types.go)

```go
// Memory represents a single memory entry with metadata.
type Memory struct {
    ID             string    `yaml:"id"`
    Type           string    `yaml:"type"`              // context, pattern, decision, incident, procedural
    Title          string    `yaml:"title"`
    Tags           []string  `yaml:"tags"`
    Score          float64   `yaml:"score"`
    Pinned         bool      `yaml:"pinned"`
    Shared         bool      `yaml:"shared"`
    CreatedAt      time.Time `yaml:"created_at"`
    UpdatedAt      time.Time `yaml:"updated_at"`
    LastAccessedAt time.Time `yaml:"last_accessed_at"`
    AccessCount    int       `yaml:"access_count"`
    QueryHashes    []string  `yaml:"query_hashes"`
    SourceRun      string    `yaml:"source_run,omitempty"`
    Body           string    `yaml:"-"` // markdown body, not in frontmatter
}

// SearchResult is a memory with its retrieval score.
type SearchResult struct {
    Memory     Memory
    Similarity float64 // combined RRF score
}

// SearchOptions filters for memory search.
type SearchOptions struct {
    Query     string
    Namespace string
    Tags      []string
    Type      string
    Limit     int
    Threshold float64 // minimum similarity score
}
```

### 2b. Store Interface (memory/store.go)

```go
// Store is the main interface for memory operations.
type Store interface {
    // CRUD
    Save(ctx context.Context, namespace string, m *Memory) error
    Get(ctx context.Context, namespace, id string) (*Memory, error)
    Update(ctx context.Context, namespace string, m *Memory) error
    Delete(ctx context.Context, namespace, id string) error
    List(ctx context.Context, namespace string, opts ListOptions) ([]Memory, error)

    // Search
    Search(ctx context.Context, opts SearchOptions) ([]SearchResult, error)

    // Lifecycle
    RecordAccess(ctx context.Context, namespace, memoryID, queryHash string, similarity float64) error
    SyncIndex(ctx context.Context, namespace string) error  // bulk re-index
    Prune(ctx context.Context, namespace string) (int, error)

    // Scoring
    RecomputeScores(ctx context.Context, namespace string) error
}
```

### 2c. DiskPgStore Implementation (memory/disk_pg_store.go)

The primary implementation combines disk and Postgres:

**Write path (Save/Update):**
1. Generate UUID if new, compute slug filename from title
2. Marshal Memory to YAML frontmatter + markdown body
3. Write file to `{repoDir}/.factory/memory/{slug}.md`
4. Compute SHA-256 content hash
5. Call `router.Embed(ctx, [body])` to get embedding vector
6. Upsert into `memory_embeddings` (id, namespace, content_hash, embedding)
7. Upsert into `memory_fts` (id, namespace, title, tags, body_preview)
8. Git add + commit the file

**Read path (Get):**
1. Glob `.factory/memory/*.md`, parse frontmatter to find matching ID
2. Return parsed Memory struct with body

**Search path:**
1. Embed the query text: `router.Embed(ctx, [query])`
   - **Fallback:** If embedding fails (rate limit, network, provider down), skip vector search and proceed with FTS-only. Log at WARN level.
2. Vector search: `SELECT id, 1 - (embedding <=> $1) AS similarity FROM memory_embeddings WHERE namespace = $2 ORDER BY embedding <=> $1 LIMIT $3`
3. FTS search: `SELECT id, ts_rank(tsv, query) AS rank FROM memory_fts, plainto_tsquery('english', $1) query WHERE namespace = $2 AND tsv @@ query ORDER BY rank DESC LIMIT $3`
4. Reciprocal Rank Fusion: For each result, `rrf_score = w_vec / (k + rank_vec) + w_kw / (k + rank_kw)` where k=60 (standard RRF constant), w_vec=0.7, w_kw=0.3. When vector search is skipped (fallback), only FTS results are used.
5. Sort by combined score, apply threshold filter, return top-k (hard cap: k <= 20)
6. Load memory bodies from disk for returned IDs

**Write path — embedding failure:** If `router.Embed()` fails during Save/Update,
the memory file is still written to disk and committed to git. The pgvector row
is skipped (logged at WARN). SyncIndex on next startup will backfill the missing
embedding. This ensures memory persistence is never blocked by embedding API issues.

**Delete path (memory_forget):**
1. `git rm` the file (preserves history per non-destructive git convention)
2. Delete from `memory_embeddings`
3. Delete from `memory_fts`
4. Delete from `memory_access_log`
5. Git commit the deletion (file recoverable via `git log`)

**SyncIndex path (startup):**
1. Glob all `.factory/memory/*.md` files
2. For each, compute content_hash
3. Compare against `memory_embeddings.content_hash`
4. Re-embed and upsert only changed files
5. Delete orphaned embeddings (in DB but not on disk)

### 2d. Git Operations

Memory file commits use the existing `gitops.Engine` interface:
- Commit message format: `[memory] {action}: {title}` (e.g., `[memory] save: Monorepo assembler pattern`)
- Commits are batched: if multiple memory operations happen in one request (e.g., pipeline extraction creates 3 memories), they are committed in a single commit
- The git operations use the namespace's repo (resolved via WorkspaceResolver for multi-repo setups)

## 3. Chat Agent Memory Tools (server/tools/memory.go)

Five new tools registered in the ToolRegistry when `memory.enabled: true`:

```go
// memorySaveTool implements the memory_save chat tool.
type memorySaveTool struct {
    store     memory.Store
    namespace string
}

func (t *memorySaveTool) Name() string        { return "memory_save" }
func (t *memorySaveTool) Description() string {
    return "Save a memory for future recall. Use this when you learn something " +
        "worth remembering: patterns, decisions, user preferences, failure modes."
}
func (t *memorySaveTool) InputSchema() map[string]any {
    return map[string]any{
        "type": "object",
        "properties": map[string]any{
            "type":    map[string]any{"type": "string", "enum": []string{"context", "pattern", "decision", "incident", "procedural"}},
            "title":   map[string]any{"type": "string", "description": "Short descriptive title"},
            "content": map[string]any{"type": "string", "description": "Memory content in markdown"},
            "tags":    map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
        },
        "required": []string{"type", "title", "content"},
    }
}
func (t *memorySaveTool) Execute(ctx context.Context, input map[string]any) (string, error) {
    // 1. Validate input
    // 2. Scan content for secret patterns (reject if found)
    // 3. Build Memory struct with UUID, timestamps
    // 4. Call store.Save(ctx, namespace, memory)
    // 5. Return memory ID
}
```

Similar pattern for `memory_search`, `memory_update`, `memory_forget`, `memory_list`.

### Secret Detection

Before saving, content is scanned against known secret patterns:
```go
var secretPatterns = []*regexp.Regexp{
    regexp.MustCompile(`(?i)(api[_-]?key|apikey)\s*[:=]\s*\S+`),
    regexp.MustCompile(`(?i)(secret|password|passwd|token)\s*[:=]\s*\S+`),
    regexp.MustCompile(`(?i)sk-[a-zA-Z0-9]{20,}`),        // OpenAI keys
    regexp.MustCompile(`(?i)ghp_[a-zA-Z0-9]{36}`),         // GitHub PAT
    regexp.MustCompile(`(?i)AKIA[0-9A-Z]{16}`),            // AWS access key
}
```

Matches trigger a rejection: `"memory_save rejected: content appears to contain a secret (matched pattern: %s). Remove sensitive data before saving."`

## 4. Pipeline Memory Extraction (memory/extractor.go)

Automatic memory extraction runs as a Temporal activity after pipeline completion.

```go
// ExtractorActivity extracts memories from a completed pipeline run.
type ExtractorActivity struct {
    store  memory.Store
    router *model.Router
    logger *slog.Logger
}

func (e *ExtractorActivity) Extract(ctx context.Context, input ExtractInput) error {
    // 1. Read pipeline artifacts (prd.md, architecture.md, tasks.md, review files)
    // 2. Read run.yaml for timing data and outcome
    // 3. Build extraction prompt with all artifacts
    // 4. Call model to extract structured memories:
    //    - Key decisions from PRD/architecture
    //    - Failure patterns from validator/fixer loops
    //    - Reviewer feedback themes from review artifacts
    //    - Run summary
    // 5. For each extracted memory, call store.Save()
    // 6. If pipeline failed, create incident memory
}

// ExtractInput is the activity input.
type ExtractInput struct {
    Namespace   string
    Pipeline    string
    RepoDir     string
    FactoryDir  string
    Outcome     string // "pass", "fail", "stopped"
}
```

The extraction model call uses the configured default model (not a specialized one).
The prompt instructs the model to output structured JSON with memory type, title,
content, and tags for each extracted memory. Max 5 memories per extraction to
bound cost.

### Stage Context Injection

Each stage executor receives memories via a new method on the Store:

```go
// RelevantForStage returns memories relevant to the given stage and input.
func (s *DiskPgStore) RelevantForStage(ctx context.Context, namespace, stage, input string) ([]Memory, error) {
    query := fmt.Sprintf("%s: %s", stage, truncate(input, 500))
    results, err := s.Search(ctx, SearchOptions{
        Query:     query,
        Namespace: namespace,
        Limit:     5,
        Threshold: 0.65,
    })
    // Filter: include procedural memories unconditionally
    // Combine and return
}
```

Stage executors inject these into the system prompt:

```go
func BuildSystemPrefix(repoDir string, memories []memory.Memory) string {
    prefix := existingPrefix(repoDir)
    if len(memories) == 0 {
        return prefix
    }
    prefix += "\n\n## Relevant History\n"
    for _, m := range memories {
        prefix += fmt.Sprintf("- **%s** (%s): %s\n", m.Title, m.Type, truncate(m.Body, 300))
    }
    return prefix
}
```

## 5. Chat Handler Integration

### 5a. System Prompt — Active Context

The chat handler loads the active context memory (type=context) for the
namespace and injects it into the system prompt:

```go
func (s *Server) buildChatSystemPrompt(ctx context.Context, namespace string) string {
    base := chatSystemPrompt // existing prompt
    if s.memoryStore == nil {
        return base
    }

    // Load active context (at most 1 per namespace)
    contexts, _ := s.memoryStore.List(ctx, namespace, memory.ListOptions{
        Type: "context", Limit: 1,
    })
    if len(contexts) > 0 {
        body := truncate(contexts[0].Body, 2048) // 2KB cap
        base += "\n\n## Memory — Active Context\n" + body
    }

    return base
}
```

### 5b. Auto-Search on Message (FR-M3.7)

Before the agentic loop begins, the handler performs an automatic search:

```go
func (s *Server) autoSearchMemories(ctx context.Context, namespace, userMessage string) []memory.SearchResult {
    if !s.cfg.Memory.AutoSearch || s.memoryStore == nil {
        return nil
    }
    results, err := s.memoryStore.Search(ctx, memory.SearchOptions{
        Query:     userMessage,
        Namespace: namespace,
        Limit:     s.cfg.Memory.AutoSearchLimit,     // default 3
        Threshold: s.cfg.Memory.AutoSearchThreshold,  // default 0.7
    })
    if err != nil {
        slog.Warn("auto-search failed", "error", err)
        return nil
    }
    return results
}
```

Retrieved memories are appended to the system prompt as a `## Recalled Memories`
section, separate from the active context.

## 6. Dream State — Temporal Workflows (temporal/memory_consolidation.go)

### 6a. Consolidation Workflow

```go
func MemoryConsolidationWorkflow(ctx workflow.Context, input ConsolidationInput) error {
    // Process each namespace sequentially
    for _, ns := range input.Namespaces {
        // Phase 1: Light Sleep — deduplication
        var dedupResult DedupResult
        workflow.ExecuteActivity(ctx, "memory_dedup", DedupInput{Namespace: ns}).Get(ctx, &dedupResult)

        // Phase 2: REM Sleep — cross-run connections
        var connResult ConnectionResult
        workflow.ExecuteActivity(ctx, "memory_connect", ConnectInput{
            Namespace: ns, BudgetRemaining: input.MaxModelCalls - dedupResult.ModelCalls,
        }).Get(ctx, &connResult)

        // Phase 3: Deep Sleep — procedural promotion
        var promoResult PromotionResult
        workflow.ExecuteActivity(ctx, "memory_promote", PromoteInput{
            Namespace: ns, BudgetRemaining: input.MaxModelCalls - dedupResult.ModelCalls - connResult.ModelCalls,
        }).Get(ctx, &promoResult)

        // Write consolidation log
        workflow.ExecuteActivity(ctx, "memory_consolidation_log", LogInput{
            Namespace: ns, Dedup: dedupResult, Connections: connResult, Promotions: promoResult,
        }).Get(ctx, nil)
    }
    return nil
}
```

### 6b. Deduplication Activity (Light Sleep)

```go
func (a *MemoryActivities) Dedup(ctx context.Context, input DedupInput) (DedupResult, error) {
    // 1. Load all memory embeddings for namespace
    // 2. Compute pairwise cosine similarity (optimized: only compare memories
    //    with similarity > 0.85 via approximate nearest neighbor)
    // 3. For pairs with similarity > 0.92:
    //    a. Call model to synthesize merged body
    //    b. Keep higher-scoring memory, update with merged content + combined tags
    //    c. Delete lower-scoring duplicate
    // 4. Return count of merges, model calls used
}
```

### 6c. Connection Activity (REM Sleep)

```go
func (a *MemoryActivities) Connect(ctx context.Context, input ConnectInput) (ConnectionResult, error) {
    // 1. Find memory pairs with similarity 0.75-0.92 (related but not duplicates)
    // 2. Group related memories (e.g., 3 incident memories about similar failures)
    // 3. Call model to generate a connection insight:
    //    "These memories share a common theme: [insight]. Recommendation: [action]"
    // 4. Save as new pattern memory, tagged with source memory IDs
    // 5. Return count of connections, model calls used
}
```

### 6d. Promotion Activity (Deep Sleep)

```go
func (a *MemoryActivities) Promote(ctx context.Context, input PromoteInput) (PromotionResult, error) {
    // 1. Find memories with score > 0.8 AND access_count >= 3
    //    AND unique query_hashes >= 3 (diverse retrieval contexts)
    // 2. Check current procedural count (max 5 per namespace)
    // 3. If room, promote highest-scoring eligible to type=procedural
    // 4. Procedural memories get pinned=true automatically
    // 5. Return count of promotions
}
```

### 6e. Cron Registration

```go
// RegisterConsolidationCron schedules the memory consolidation workflow.
func RegisterConsolidationCron(client client.Client, cfg *config.Config) error {
    if !cfg.Memory.Consolidation.Enabled {
        return nil
    }
    _, err := client.ScheduleClient().Create(ctx, client.ScheduleCreateOptions{
        ID: "memory-consolidation",
        Spec: client.ScheduleSpec{
            CronExpressions: []string{cfg.Memory.Consolidation.Schedule},
        },
        Action: &client.ScheduleWorkflowAction{
            Workflow:  MemoryConsolidationWorkflow,
            Args:      []any{ConsolidationInput{MaxModelCalls: cfg.Memory.Consolidation.MaxModelCalls}},
            TaskQueue: "factory-pipeline",
        },
    })
    return err
}
```

## 7. Postgres Migrations

Two new migration files:

### 7a. Memory tables (migrations/NNN_memory_tables.sql)

Creates `memory_embeddings`, `memory_access_log`, `memory_fts` tables with
pgvector extension and indexes as specified in the requirements doc.

**Docker image change:** `docker-compose.yml` MUST change the Postgres service
from `postgres:16` to `pgvector/pgvector:pg16` (same Postgres, with pgvector
extension pre-installed). Without this, `CREATE EXTENSION vector` will fail.

### 7b. IVFFlat vs HNSW Index

Use IVFFlat for the initial implementation:
- `CREATE INDEX ... USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100)`
- IVFFlat is simpler, lower memory overhead, and sufficient for < 10K memories
- HNSW is faster for queries but uses more memory; switch when scale warrants it

## 8. Wiring and Initialization

### 8a. Server Startup (cmd/server.go + cmd/dev.go)

```go
// In server/dev startup, after Postgres pool creation:
if cfg.Memory.Enabled && pool != nil {
    embeddingRouter := model.NewRouter(cfg) // reuse existing router
    memStore := memory.NewDiskPgStore(pool, embeddingRouter, gitEngine, logger)
    
    // Sync index on startup (re-embed changed files)
    if err := memStore.SyncIndex(ctx, namespace); err != nil {
        logger.Warn("memory index sync failed", "error", err)
        // Non-fatal: memories still work without fresh index
    }
    
    // Register memory tools
    toolRegistry.Register(tools.NewMemorySave(memStore, namespace))
    toolRegistry.Register(tools.NewMemorySearch(memStore, namespace))
    toolRegistry.Register(tools.NewMemoryUpdate(memStore, namespace))
    toolRegistry.Register(tools.NewMemoryForget(memStore, namespace))
    toolRegistry.Register(tools.NewMemoryList(memStore, namespace))
    
    server.SetMemoryStore(memStore)
}
```

### 8b. Pipeline Workflow Integration (temporal/workflow.go)

```go
// After pipeline completion (pass or fail), run memory extraction:
if cfg.Memory.Enabled {
    extractOpts := workflow.ActivityOptions{
        TaskQueue:           taskQueue,
        StartToCloseTimeout: 2 * time.Minute,
    }
    _ = workflow.ExecuteActivity(
        workflow.WithActivityOptions(ctx, extractOpts),
        "memory_extract",
        memory.ExtractInput{
            Namespace:  input.Namespace,
            Pipeline:   input.Name,
            RepoDir:    input.RepoDir,
            FactoryDir: input.FactoryDir,
            Outcome:    result.Outcome,
        },
    ).Get(ctx, nil)
    // Non-fatal: extraction failure doesn't fail the pipeline
}
```

## 9. Implementation Tracks

| Track | Scope | Files | Depends On |
|-------|-------|-------|-----------|
| A: Embedding API | EmbeddingProvider interface + OpenAI impl + Router.Embed | model/embedding.go, model/openai_embedding.go, model/google_embedding.go, model/router.go | -- |
| B: Memory types + store | Memory struct, Store interface, DiskPgStore | memory/types.go, memory/store.go, memory/disk_pg_store.go | A |
| C: Postgres migration | pgvector extension, tables, indexes | internal/postgres/migrations/NNN_memory_tables.sql | -- |
| D: Chat memory tools | 5 tools in registry | server/tools/memory.go | B, C |
| E: Chat handler integration | System prompt injection, auto-search | server/handlers_chat.go | B, D |
| F: Pipeline extraction | ExtractorActivity, stage context injection | memory/extractor.go, stage/*.go | B |
| G: Dream state workflows | Consolidation workflow + 3 activities | temporal/memory_consolidation.go | B, C |
| H: Wiring | Server/dev startup, config loading | cmd/server.go, cmd/dev.go, config/config.go | All above |

**Parallelism:** A and C are independent. B depends on A. D depends on B+C. F depends on B. E depends on B+D. G depends on B+C (can run in parallel with D/E/F). H is last.

**Critical path:** A → B → D → E → H (embedding → store → tools → chat integration → wiring)
