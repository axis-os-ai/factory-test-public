# Factory Memory System — Tasks

## Track A: Embedding API (no dependencies)

### T-M01: EmbeddingProvider interface and types
**Files:** `model/embedding.go`
- Define `EmbeddingProvider` interface: `Embed(ctx, model, texts) (*EmbeddingResponse, error)`
- Define `EmbeddingResponse` struct: `Embeddings [][]float32`, `Model string`, `Dimension int`, `TokensUsed int`
- Define `ErrEmbeddingNotSupported` sentinel error
- Tests: interface satisfaction check, response struct validation

### T-M02: OpenAI embedding provider
**Files:** `model/openai_embedding.go`, `model/openai.go`
- Add `Embed()` method to OpenAI provider (implements `EmbeddingProvider`)
- POST to `/v1/embeddings` with model + input array
- Parse response: extract embedding vectors, dimension, token usage
- Batch limit: 100 texts per request, error if exceeded
- Reuse existing HTTP client and API key from OpenAI provider
- Tests: mock HTTP server returning embedding response, error cases, batch limit

### T-M03: Google embedding provider
**Files:** `model/google_embedding.go`, `model/google.go`
- Add `Embed()` method to Google provider
- POST to `models/{model}:batchEmbedContents` for batch, `:embedContent` for single
- Parse response: extract embedding values
- Tests: mock HTTP server, single and batch paths

### T-M04: Router embedding resolution
**Files:** `model/router.go`
- Add `Embed(ctx, texts) (*EmbeddingResponse, error)` to Router
- Resolve `memory.embedding_model` config to provider via prefix split
- Assert provider implements `EmbeddingProvider`, return `ErrEmbeddingNotSupported` if not
- Tests: route to correct provider, error on unsupported provider, config resolution

## Track B: Memory Types and Store (depends on A)

### T-M05: Memory types
**Files:** `memory/types.go`
- Define `Memory` struct with all frontmatter fields (id, type, title, tags, score, pinned, shared, timestamps, access_count, query_hashes, source_run, body)
- Define `SearchResult` struct (Memory + Similarity)
- Define `SearchOptions` and `ListOptions` structs
- Define memory type constants: `TypeContext`, `TypePattern`, `TypeDecision`, `TypeIncident`, `TypeProcedural`
- YAML frontmatter marshal/unmarshal helpers: `ParseMemoryFile(data []byte) (*Memory, error)`, `MarshalMemoryFile(m *Memory) ([]byte, error)`
- Tests: roundtrip marshal/unmarshal, parse file with body, handle missing fields gracefully

### T-M06: Store interface
**Files:** `memory/store.go`
- Define `Store` interface: Save, Get, Update, Delete, List, Search, RecordAccess, SyncIndex, Prune, RecomputeScores, RelevantForStage
- Tests: none (interface only)

### T-M07: DiskPgStore — CRUD operations
**Files:** `memory/disk_pg_store.go`
- Implement `NewDiskPgStore(pool, router, git, logger)` constructor
- `Save()`: generate UUID, slugify title for filename, write .md file, embed, upsert pgvector + FTS, git commit. **Embedding fallback:** if embed fails, skip pgvector upsert (log WARN), still write file + commit. SyncIndex backfills on restart.
- `Get()`: glob `.factory/memory/*.md`, parse frontmatter to match ID, return Memory with body
- `Update()`: load existing, merge changes, rewrite file, re-embed, git commit. Same embedding fallback as Save.
- `Delete()`: `git rm` file (preserves git history per non-destructive convention), delete from pgvector + FTS + access_log, git commit
- `List()`: glob + parse all memory files, filter by type/tags, sort by updated_at desc
- Slug generation: lowercase, replace spaces with hyphens, strip non-alphanumeric, truncate to 60 chars
- Tests: full CRUD cycle in temp dir with test Postgres (or mock for unit tests), slug generation edge cases

### T-M08: DiskPgStore — Search (hybrid retrieval)
**Files:** `memory/disk_pg_store.go`
- `Search()`: embed query → vector search → FTS search → RRF fusion → load bodies from disk
- **Embedding fallback:** if embed call fails, skip vector search and use FTS-only (log WARN)
- Vector search SQL: cosine distance via `<=>` operator, filter by namespace, optional tag/type filter via JOIN
- FTS search SQL: `plainto_tsquery` over memory_fts, filter by namespace
- RRF fusion: `score = w_vec / (60 + rank_vec) + w_kw / (60 + rank_kw)`, configurable weights. When vector search skipped, FTS-only results.
- Apply threshold filter, hard cap limit at 20 (clamp any larger request)
- `RelevantForStage()`: search with `"{stage}: {truncated_input}"` query, include procedural memories unconditionally
- Tests: insert test memories, verify search returns expected order, threshold filtering, tag filtering, RRF produces better results than either alone

### T-M09: DiskPgStore — Scoring and access tracking
**Files:** `memory/disk_pg_store.go`, `memory/scoring.go`
- `RecordAccess()`: insert into `memory_access_log`, update memory file's access_count/last_accessed_at/query_hashes
- `RecomputeScores()`: for each memory in namespace, compute composite score from 6 signals, update score in file frontmatter
- Scoring formula: weighted sum of relevance (avg similarity from access_log), frequency (log-scaled access_count), query_diversity (unique query_hashes count), recency (exponential decay), consolidation_potential (placeholder 0.5 until dream state), richness (token_count / unique_words ratio)
- `Prune()`: check total size, if > 90% of max, delete lowest-scoring non-pinned memories until under 80%
- Tests: score computation with known inputs, decay curve validation, pruning removes correct memories

### T-M10: DiskPgStore — Index sync
**Files:** `memory/disk_pg_store.go`
- `SyncIndex()`: glob all .md files, compute content_hash for each, compare against DB, re-embed changed files, delete orphaned embeddings
- Detect dimension mismatch: if configured dimension != DB dimension, drop and recreate index
- Batch embedding calls: group changed files into batches of 50 for Embed() calls
- Tests: add/modify/delete files between syncs, verify index stays consistent

## Track C: Postgres Migration (no dependencies)

### T-M11: Memory tables migration
**Files:** `internal/postgres/migrations/NNN_memory_tables.sql`, `docker-compose.yml`
- **Docker image change:** update Postgres service from `postgres:16` to `pgvector/pgvector:pg16` (pgvector extension pre-installed)
- `CREATE EXTENSION IF NOT EXISTS vector`
- Create `memory_embeddings` table (id UUID PK, namespace, content_hash, embedding vector(1536), updated_at)
- Create `memory_access_log` table (id UUID PK, memory_id, namespace, query_hash, similarity, accessed_at)
- Create `memory_fts` table (id UUID PK, namespace, title, tags, body_preview, tsv TSVECTOR GENERATED)
- IVFFlat index on embedding column: `USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100)`
- GIN index on tsv column
- B-tree indexes on namespace columns
- Tests: migration applies cleanly, tables exist, pgvector extension loaded

## Track D: Chat Memory Tools (depends on B, C)

### T-M12: memory_save tool
**Files:** `server/tools/memory.go`
- Implement `memorySaveTool`: Name, Description, InputSchema, Execute
- Input: type (enum), title (string), content (string), tags ([]string optional)
- Secret detection: scan content against secret patterns, reject with clear message
- Execute: validate input → build Memory → store.Save() → return ID
- Tests: happy path, secret rejection, missing required fields, invalid type

### T-M13: memory_search tool
**Files:** `server/tools/memory.go`
- Implement `memorySearchTool`
- Input: query (string), limit (int optional, default 10, hard cap 20), tags ([]string optional), type (string optional)
- Clamp limit to max 20 regardless of input value
- Execute: build SearchOptions → store.Search() → format results as markdown list
- Output format: numbered list with title, type, similarity score, and truncated body (200 chars)
- Tests: returns formatted results, respects limit, limit clamped at 20, handles empty results

### T-M14: memory_update, memory_forget, memory_list tools
**Files:** `server/tools/memory.go`
- `memoryUpdateTool`: input (id, content?, tags?), calls store.Update()
- `memoryForgetTool`: input (id), calls store.Delete(), returns confirmation
- `memoryListTool`: input (type?, tags?, limit?), calls store.List(), returns metadata table
- Tests: update modifies content, forget removes memory, list filters correctly

## Track E: Chat Handler Integration (depends on B, D)

### T-M15: System prompt — active context injection
**Files:** `server/handlers_chat.go`
- Modify `buildChatSystemPrompt()` to load type=context memory for namespace
- Inject as `## Memory — Active Context` section, capped at 2KB
- Graceful degradation: if store is nil or query fails, return base prompt unchanged
- Tests: prompt includes context memory, respects 2KB cap, handles nil store

### T-M16: Auto-search on message
**Files:** `server/handlers_chat.go`
- Before agentic loop, call `memoryStore.Search()` with user message as query
- If results above threshold, inject as `## Recalled Memories` in system prompt
- Configurable: auto_search, auto_search_threshold, auto_search_limit from config
- Add latency logging: measure and log auto-search duration
- Tests: auto-search injects memories, respects threshold, disabled when config off

## Track F: Pipeline Memory Extraction (depends on B)

### T-M17: Extractor activity
**Files:** `memory/extractor.go`
- `ExtractorActivity` struct with store, router, logger
- `Extract()` method: read pipeline artifacts, build extraction prompt, call model, parse structured output, save memories
- Extraction prompt: instructs model to output JSON array of `{type, title, content, tags}`
- Max 5 memories per extraction
- Model call uses default model from config
- Tests: mock model returns structured JSON, memories saved correctly, handles malformed model output

### T-M18: Run summary and failure memories
**Files:** `memory/extractor.go`
- After extraction, always create a run summary memory (type=pattern)
- Summary includes: pipeline name, input description, outcome, stage durations, key decisions
- On failure: create incident memory with stage, error, attempt count, input context
- Tags: include pipeline name, stage name, outcome
- Tests: summary created on pass, incident created on fail, tags correct

### T-M19: Stage context injection
**Files:** `stage/refinery.go`, `stage/foundry.go`, `stage/planner.go`, `stage/triager.go`, `stage/assembler.go`
- Add `memoryStore` field to each stage executor
- Add `SetMemoryStore(store memory.Store)` method
- In `Execute()`, call `store.RelevantForStage()` and inject results into system prompt via updated `BuildSystemPrefix()`
- Update `BuildSystemPrefix()` signature to accept `[]memory.Memory`
- Graceful: if store nil or search fails, proceed without memories
- Tests: system prompt includes relevant memories, handles nil store

### T-M20: Reviewer insight extraction
**Files:** `memory/extractor.go`
- When review artifacts exist and show revision history (attempt > 1), extract reviewer feedback as pattern memory
- Parse review artifact header for attempt count and verdict
- Content: "Reviewer ({model}) rejected initial {stage} output. Key feedback: {issues}. Resolution: {what changed}."
- Tags: stage name, "reviewer-insight", reviewer model name
- Tests: extraction from review artifact with revisions, skips first-attempt approvals

## Track G: Dream State (depends on B, C)

### T-M21: Consolidation workflow
**Files:** `temporal/memory_consolidation.go`
- `MemoryConsolidationWorkflow`: iterates namespaces, runs 3 phases as activities
- Budget tracking: pass remaining model calls to each subsequent phase
- Non-fatal: individual phase failures log but don't fail the workflow
- Tests: Temporal test framework, verify phase ordering and budget propagation

### T-M22: Deduplication activity (Light Sleep)
**Files:** `temporal/memory_consolidation.go`
- Load all embeddings for namespace
- Find near-duplicates via vector search (similarity > 0.92)
- For each pair: call model to merge bodies, update winner, delete loser
- Track model calls against budget
- Tests: two similar memories merged, dissimilar memories untouched, budget respected

### T-M23: Connection activity (REM Sleep)
**Files:** `temporal/memory_consolidation.go`
- Find related memories (similarity 0.75-0.92) from different source_runs
- Group into clusters (max 5 memories per cluster)
- Call model to generate connection insight
- Save as new pattern memory
- Tests: creates connection memory linking related incidents, respects budget

### T-M24: Promotion activity (Deep Sleep)
**Files:** `temporal/memory_consolidation.go`
- Find memories with score > 0.8, access_count >= 3, unique query_hashes >= 3
- Check procedural count < 5 for namespace
- Promote by changing type to procedural, set pinned=true
- Tests: eligible memory promoted, max 5 enforced, ineligible memory untouched

### T-M25: Consolidation log and cron registration
**Files:** `temporal/memory_consolidation.go`
- Write `consolidation-log.md` to `.factory/memory/` after each run
- Format: date, namespace, merges count, connections count, promotions count, model calls used
- Git commit the log
- `RegisterConsolidationCron()`: create Temporal schedule from config
- Tests: log file written with correct content, cron created with correct schedule

## Track H: Wiring and Config (depends on all above)

### T-M26: Config schema for memory
**Files:** `config/config.go`
- Add `Memory` struct to Config: Enabled, EmbeddingModel, EmbeddingDimension, MaxStorageMB, AutoSearch, AutoSearchThreshold, AutoSearchLimit, Consolidation (Enabled, Schedule, MaxModelCalls), Scoring (all 6 weights + decay rate)
- Defaults: enabled=false, model=openai/text-embedding-3-small, dimension=1536, max_storage=10, auto_search=true, threshold=0.7, limit=3
- Validation: dimension must be positive, schedule must be valid cron
- **Weight normalization:** if scoring weights don't sum to 1.0 (within epsilon 0.01), normalize by dividing each by the sum and log a warning. Never reject the config for weight mismatch.
- Tests: default values, validation errors, YAML roundtrip

### T-M27: Server and dev wiring
**Files:** `cmd/server.go`, `cmd/dev.go`
- When `memory.enabled` and Postgres pool available:
  1. Create DiskPgStore with pool, router, git, logger
  2. Run SyncIndex on startup (non-fatal on error)
  3. Register 5 memory tools in ToolRegistry
  4. Set memoryStore on server
  5. Set memoryStore on stage executors
- When `memory.consolidation.enabled`:
  1. Register consolidation cron with Temporal schedule client
- Tests: memory tools registered when enabled, not registered when disabled, graceful when no Postgres

### T-M28: Pipeline workflow integration
**Files:** `temporal/workflow.go`, `temporal/activities.go`
- Add `memory_extract` activity to StageActivities
- In pipeline workflow, after final stage completion, execute extraction activity (non-fatal)
- Wire ExtractorActivity into WorkerDeps
- Tests: extraction runs after successful pipeline, extraction failure doesn't fail pipeline

---

## Execution Order

### Phase 1: Foundation (A + C in parallel)
- T-M01: EmbeddingProvider interface
- T-M02: OpenAI embedding provider
- T-M03: Google embedding provider
- T-M04: Router embedding resolution
- T-M11: Postgres migration (parallel with A)

### Phase 2: Core Store (B, sequential)
- T-M05: Memory types
- T-M06: Store interface
- T-M07: DiskPgStore CRUD
- T-M08: DiskPgStore search (hybrid retrieval)
- T-M09: Scoring and access tracking
- T-M10: Index sync

### Phase 3: Integration (D, E, F in parallel)
- T-M12, T-M13, T-M14: Chat memory tools (Track D)
- T-M15, T-M16: Chat handler integration (Track E, after D)
- T-M17, T-M18, T-M19, T-M20: Pipeline extraction + stage injection (Track F)

### Phase 4: Dream State (G, after B + C — does not require D/E/F)
- T-M21: Consolidation workflow
- T-M22: Deduplication activity
- T-M23: Connection activity
- T-M24: Promotion activity
- T-M25: Consolidation log + cron

**Note:** Dream state (Track G) only depends on the store (Track B) and migration (Track C). It can run in parallel with Tracks D, E, and F.

### Phase 5: Wiring (H, after all)
- T-M26: Config schema
- T-M27: Server/dev wiring
- T-M28: Pipeline workflow integration
