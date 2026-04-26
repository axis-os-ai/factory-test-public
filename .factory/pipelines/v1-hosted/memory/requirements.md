# Factory Memory System — Requirements

## Overview

Factory pipelines and chat agents operate statelessly today — each pipeline run and chat session starts from scratch with no knowledge of prior runs, decisions, failures, or patterns. The memory system gives Factory persistent, searchable, cross-session memory that improves pipeline quality and chat agent effectiveness over time.

**Key insight:** Memory is not just recall — it is the mechanism by which Factory learns from its own output. A pipeline that remembers "monorepos without explicit package boundaries always fail at assembler" can preemptively restructure its planner output. A chat agent that remembers "this user prefers Go table-driven tests" can match their style without being told.

**Architecture:** Git-tracked markdown files as source of truth (human-readable, diffable, branch-isolated), pgvector-backed Postgres for semantic retrieval, and Temporal cron workflows for background consolidation.

---

## Functional Requirements

### FR-M1: Memory Storage

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-M1.1 | **Markdown source of truth:** All memories are stored as individual markdown files under `.factory/memory/` in the namespace's repo. Each file has YAML frontmatter (id, type, tags, created_at, updated_at, score) and markdown body. Files are committed to git, giving version history, branch isolation, and human readability. | P0 |
| FR-M1.2 | **Memory types:** The system supports five memory types: `context` (active working context for current pipeline/session), `pattern` (recurring code/architecture patterns), `decision` (design decisions with rationale), `incident` (failure patterns and root causes), `procedural` (learned workflows and preferences). | P0 |
| FR-M1.3 | **Tagging:** Each memory has a `tags` list in frontmatter (e.g., `["assembler", "monorepo", "go"]`). Tags are free-form strings, normalized to lowercase. Used for filtered retrieval alongside semantic search. | P0 |
| FR-M1.4 | **Memory identity:** Each memory has a unique `id` field (UUID v4) in frontmatter. The filename is a slugified version of the memory title for human readability, but the `id` is the canonical identifier for deduplication and updates. | P0 |
| FR-M1.5 | **Size limits:** Individual memory files MUST NOT exceed 16KB. The total `.factory/memory/` directory MUST NOT exceed 10MB per namespace. The system prunes lowest-scoring memories when limits are approached (90% threshold triggers pruning). | P0 |

### FR-M2: Vector Index

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-M2.1 | **pgvector storage:** Memory embeddings are stored in Postgres using the pgvector extension. A `memory_embeddings` table stores: `id` (UUID, FK to memory), `namespace` (text), `embedding` (vector), `content_hash` (text, SHA-256 of source content for staleness detection), `updated_at` (timestamptz). **Infrastructure requirement:** The Postgres instance MUST have the pgvector extension installed. For local dev, docker-compose MUST use the `pgvector/pgvector:pg16` image instead of the stock `postgres:16` image. The migration (`CREATE EXTENSION IF NOT EXISTS vector`) will fail without the extension binary present. | P0 |
| FR-M2.2 | **Embedding provider:** The model layer MUST support an `Embed(ctx, model, texts)` method on the `Provider` interface. Default embedding model configurable in `factory.yaml` under `memory.embedding_model` (default: `openai/text-embedding-3-small`). The Router resolves embedding requests through the same provider registry as completions. | P0 |
| FR-M2.3 | **Index sync:** When a memory file is created, updated, or deleted, the corresponding embedding MUST be updated in pgvector. Sync runs on memory write (inline for chat agent tools) and on startup (bulk re-index for files whose `content_hash` has changed). **Sync direction:** Git (disk files) is always authoritative. On startup, SyncIndex reads all `.factory/memory/*.md` files, compares content hashes against Postgres, and overwrites stale embeddings. If a file was manually edited on disk, the new content is re-embedded. Postgres rows without corresponding disk files are deleted. There is no Postgres→disk sync path. | P0 |
| FR-M2.4 | **Semantic search:** `memory_search(query, limit, tags?, type?)` performs cosine similarity search over the vector index. Results are filtered by namespace (mandatory), and optionally by tags and memory type. Returns top-k memories ranked by similarity score. Default k=10, max k=50. | P0 |
| FR-M2.5 | **Hybrid retrieval:** Search combines vector similarity (cosine distance) with keyword matching (Postgres `ts_vector` full-text search) using Reciprocal Rank Fusion (RRF). Weight configurable: default 0.7 vector / 0.3 keyword. This handles both semantic ("patterns causing assembler failures") and exact-match ("pgvector migration") queries well. | P0 |
| FR-M2.6 | **Namespace isolation:** Vector search MUST filter by namespace. Cross-namespace search is forbidden unless the memory has an explicit `shared: true` flag in frontmatter. Shared memories are opt-in per memory, not per namespace. | P0 |
| FR-M2.7 | **Dimension configuration:** Embedding dimension is configured per model (e.g., 1536 for text-embedding-3-small, 3072 for text-embedding-3-large). The `memory_embeddings` table uses a dimension matching the configured model. Migration creates the table with a configurable dimension parameter. | P0 |

### FR-M3: Chat Agent Memory Tools

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-M3.1 | **memory_save tool:** The chat agent MUST have a `memory_save(type, title, content, tags?)` tool. The agent decides what to remember and when. The tool creates a markdown file in `.factory/memory/`, computes and stores the embedding, and commits the file to git. Returns the memory ID. | P0 |
| FR-M3.2 | **memory_search tool:** The chat agent MUST have a `memory_search(query, limit?, tags?, type?)` tool. Performs hybrid retrieval (FR-M2.5) and returns matching memories with similarity scores. The agent uses this to recall relevant context before responding. **Hard cap:** The `limit` parameter MUST be clamped to a maximum of 20, regardless of what the agent or user requests. This prevents context window blowup from large result sets. Default limit=10. | P0 |
| FR-M3.3 | **memory_update tool:** The chat agent MUST have a `memory_update(id, content?, tags?)` tool. Updates an existing memory's content and/or tags. Re-computes the embedding. Commits the updated file. | P0 |
| FR-M3.4 | **memory_forget tool:** The chat agent MUST have a `memory_forget(id)` tool. Removes the memory file via `git rm` and deletes the embedding from pgvector. The deletion is committed to git, so the memory remains recoverable in git history (consistent with the repo's non-destructive git convention). The file is not present on disk after the commit, but `git log` preserves the full history. | P0 |
| FR-M3.5 | **memory_list tool:** The chat agent MUST have a `memory_list(type?, tags?, limit?)` tool. Lists memories matching the filter criteria, sorted by updated_at descending. Returns metadata only (no body content), to keep token usage low. Default limit=20. | P0 |
| FR-M3.6 | **System prompt injection:** The chat agent's system prompt MUST include a `## Memory` section containing the active context memory (type=context, at most 1 per namespace). This gives the agent always-on awareness of current project state without requiring an explicit search. Limited to 2KB of context to preserve prompt budget. | P0 |
| FR-M3.7 | **Auto-search on message:** Before generating a response, the chat handler SHOULD perform an automatic memory search using the user's message as the query (top 3 results, similarity threshold > 0.7). Retrieved memories are injected as context alongside the conversation transcript. This is in addition to the agent's ability to call memory_search explicitly. | P1 |

### FR-M4: Pipeline Memory

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-M4.1 | **Automatic extraction:** At the end of each pipeline run, the system MUST extract memories from the run's artifacts and commit history. Extracted memories include: key decisions from PRD/architecture, failure patterns from validator/fixer loops, reviewer feedback themes, and timing data (stage durations). | P0 |
| FR-M4.2 | **Stage context injection:** Each stage executor's system prompt MUST include relevant memories retrieved via semantic search. The query is constructed from the stage name + pipeline input. Top 5 memories with similarity > 0.65 are injected as a `## Relevant History` section. This gives stages awareness of prior runs without manual context building. | P0 |
| FR-M4.3 | **Run summary memory:** At pipeline completion, the system MUST create a `pattern` type memory summarizing the run: what was built, key decisions, reviewer feedback, validation results, and total duration. This is the primary mechanism for cross-run learning. | P0 |
| FR-M4.4 | **Failure memory:** When a pipeline fails or exhausts retries at any stage, the system MUST create an `incident` type memory capturing: stage name, error message, number of attempts, input that caused the failure, and any fixer feedback. Tagged with the stage name and failure category. | P0 |
| FR-M4.5 | **Reviewer insight extraction:** When an adversarial reviewer rejects and then approves after revisions, the system MUST extract the reviewer's key feedback points as a `pattern` memory. This captures what the reviewer taught the generator, making future first-attempt quality higher. | P1 |

### FR-M5: Memory Scoring and Lifecycle

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-M5.1 | **Composite score:** Each memory has a `score` field (0.0-1.0) computed from six weighted signals: Relevance (0.30, average similarity when retrieved), Frequency (0.24, retrieval count), Query Diversity (0.15, unique query contexts), Recency (0.15, days since last access with exponential decay), Consolidation Potential (0.10, overlap with other memories), Conceptual Richness (0.06, information density via token count / unique concepts ratio). **Weight validation:** On config load, the six scoring weights MUST sum to 1.0 (within epsilon 0.01). If they do not, the loader MUST normalize them (divide each by the sum) and log a warning. This prevents silent scoring drift from misconfiguration. | P0 |
| FR-M5.2 | **Score update on access:** Each time a memory is retrieved via search, its access count, last_accessed_at, and unique query hash set are updated. Score is recomputed lazily (on next consolidation cycle, not inline). **Initial score:** New memories start with `score: 0.5` (neutral). The score is system-computed from access patterns — neither the user nor the model sets it directly. This avoids calibration differences across providers. | P0 |
| FR-M5.3 | **Pruning:** When `.factory/memory/` approaches the 10MB limit (90% = 9MB), the system prunes memories with the lowest composite scores. Pruning deletes the file, removes the embedding, and commits the deletion. Memories with `pinned: true` in frontmatter are never pruned. | P0 |
| FR-M5.4 | **Decay curve:** The recency signal uses exponential decay: `recency = exp(-0.03 * days_since_access)`. A memory accessed today scores 1.0; at 30 days it scores ~0.41; at 90 days ~0.07. This ensures stale memories naturally lose priority without hard TTLs. | P0 |

### FR-M6: Dream State (Background Consolidation)

| ID | Requirement | Priority |
|----|-------------|----------|
| FR-M6.1 | **Temporal cron workflow:** A `MemoryConsolidationWorkflow` runs on a configurable schedule via `memory.consolidation.schedule` (default: `0 2 * * *` = daily at 2 AM UTC). Configurable per deployment. Implemented as a Temporal scheduled workflow on the `factory-pipeline` task queue. Processes one namespace at a time, sequentially. For active projects with frequent pipeline runs, a more aggressive schedule (e.g., every 6 hours) may be warranted; for low-activity namespaces, weekly is sufficient. | P1 |
| FR-M6.2 | **Light Sleep — Deduplication:** The first consolidation phase identifies near-duplicate memories (cosine similarity > 0.92) and merges them. The merged memory retains the higher score, combined tags, and a synthesized body (model call to merge the two texts). The lower-scoring duplicate is deleted. | P1 |
| FR-M6.3 | **REM Sleep — Cross-run connections:** The second phase finds memories from different pipeline runs that are semantically related (similarity 0.75-0.92) and creates a new `pattern` memory linking them. Example: "Assembler failures in runs X, Y, Z all involved missing interface implementations in monorepo packages — consider adding interface validation to planner output." | P1 |
| FR-M6.4 | **Deep Sleep — Procedural promotion:** The third phase identifies high-scoring patterns (score > 0.8, accessed in 3+ distinct contexts) and promotes them to `procedural` type. Procedural memories are injected into stage system prompts unconditionally (not just when retrieved by search), making them part of Factory's learned behavior. Max 5 procedural memories per namespace to bound prompt size. | P1 |
| FR-M6.5 | **Consolidation budget:** Each consolidation run is capped at 50 model calls (for merge synthesis and connection discovery). If the budget is exhausted, remaining work is deferred to the next cycle. This prevents runaway cost from large memory stores. | P1 |
| FR-M6.6 | **Consolidation log:** Each run produces a `consolidation-log.md` in `.factory/memory/` documenting: memories merged, connections created, promotions made, memories pruned, model calls used. Committed to git for auditability. | P1 |

---

## Non-Functional Requirements

| ID | Requirement |
|----|-------------|
| NFR-M1 | **Latency:** memory_search MUST return results in < 200ms for namespaces with up to 1000 memories. Auto-search on chat message (FR-M3.7) MUST NOT add more than 300ms to first-token latency. |
| NFR-M2 | **Embedding cost:** Default model (text-embedding-3-small) costs ~$0.02 per 1M tokens. A 16KB memory is ~4K tokens. Budget: embedding cost for memory operations MUST NOT exceed $0.10/day per namespace under normal usage (< 100 memory writes/day). |
| NFR-M3 | **Storage:** pgvector index for 1000 memories at 1536 dimensions ≈ 6MB. Total Postgres overhead for memory (embeddings + metadata + FTS index) MUST NOT exceed 100MB per namespace. |
| NFR-M4 | **Backward compatibility:** Memory system is opt-in. When `memory.enabled: false` (default for v0), no memory tools are registered, no auto-search runs, and no pipeline extraction occurs. All existing behavior is unchanged. |
| NFR-M5 | **Graceful degradation:** If pgvector is unavailable (extension not installed, Postgres down), the system falls back to tag-based filtering only (no semantic search). Memory files on disk remain functional — they can be read directly by file_read tool. **Embedding failure during search:** If the embedding API call fails during `Search()` (rate limit, network error, provider down), the system MUST fall back to FTS-only retrieval (keyword matching) rather than returning an error. The fallback is logged at WARN level. Embedding failure during `Save()` is also non-fatal: the memory file is written to disk and committed to git, but the pgvector row is skipped (SyncIndex will backfill on next startup). **Implementation:** the migration runner probes `pg_extension` via `postgres.HasPgvector` before applying migrations; the vector-only migration `030_memory_vector_index.sql` is skipped when the extension is absent (the rest of the schema, `memory_fts` + `memory_access_log` from `025_memory_tables.sql`, applies normally). At runtime the entrypoint propagates the same flag to `DiskPgStore` via `SetPgvectorAvailable(false)`, which gates `embedAndUpsert` and the vector branch of `Search`. The `/health` endpoint reports `pgvector: "unavailable"` so operators can correlate with degraded-mode behavior without grepping logs. |
| NFR-M6 | **No PII in memories:** Memory content MUST NOT contain secrets, API keys, passwords, or personally identifiable information. The memory_save tool MUST scan content for common secret patterns (API keys, tokens, passwords) and reject saves that match. |
| NFR-M7 | **Test coverage:** Memory package MUST have 90% test coverage. Integration tests MUST verify the full flow: save → embed → search → retrieve → update → forget. |
| NFR-M8 | **Embedding model flexibility:** Changing the embedding model (e.g., from text-embedding-3-small to text-embedding-3-large) MUST trigger a full re-index on next startup. The system detects dimension mismatch and rebuilds the index. |

---

## Config

```yaml
# factory.yaml additions
memory:
  enabled: false                              # opt-in (default off)
  embedding_model: "openai/text-embedding-3-small"  # provider/model format
  embedding_dimension: 1536                   # must match model output
  max_storage_mb: 10                          # per-namespace .factory/memory/ cap
  auto_search: true                           # FR-M3.7 auto-search on chat message
  auto_search_threshold: 0.7                  # minimum similarity for auto-search results
  auto_search_limit: 3                        # max auto-search results injected
  consolidation:
    enabled: false                            # dream state (FR-M6)
    schedule: "0 2 * * *"                     # cron expression (daily 2 AM UTC)
    max_model_calls: 50                       # budget per consolidation run
  scoring:
    relevance_weight: 0.30
    frequency_weight: 0.24
    query_diversity_weight: 0.15
    recency_weight: 0.15
    consolidation_weight: 0.10
    richness_weight: 0.06
    recency_decay_rate: 0.03                  # exponential decay lambda
```

---

## Memory File Format

```markdown
---
id: "550e8400-e29b-41d4-a716-446655440000"
type: pattern
title: "Monorepo assembler failures require explicit package boundaries"
tags: ["assembler", "monorepo", "go", "planner"]
score: 0.82        # system-computed, not user-set (see FR-M5.1)
pinned: false
shared: false
created_at: "2026-04-11T14:30:00Z"
updated_at: "2026-04-11T14:30:00Z"
last_accessed_at: "2026-04-11T16:00:00Z"
access_count: 7
query_hashes: ["a1b2c3", "d4e5f6", "g7h8i9"]
source_run: "orchestrator-v6-0411220145"
---

When assembling code for Go monorepos with multiple packages, the planner
MUST define explicit package boundaries and interface contracts in tasks.md.
Without these, the assembler generates packages that import each other
circularly or define duplicate types.

**Evidence:** Runs orchestrator-v3 through v6 all failed at assembler when
the planner output lacked package boundary definitions. After adding explicit
boundaries in orchestrator-v7, first-attempt assembly succeeded.

**Action:** Inject this as additional context in the planner system prompt
when the input mentions "monorepo" or the repo has > 5 Go packages.
```

---

## Postgres Migration

```sql
-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Memory embeddings table
CREATE TABLE memory_embeddings (
    id           UUID PRIMARY KEY,
    namespace    TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    embedding    vector(1536) NOT NULL,  -- dimension matches configured model
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Memory access tracking (for scoring)
CREATE TABLE memory_access_log (
    id              UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    memory_id       UUID NOT NULL,
    namespace       TEXT NOT NULL,
    query_hash      TEXT NOT NULL,
    similarity      REAL NOT NULL,
    accessed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_memory_embeddings_namespace ON memory_embeddings(namespace);
CREATE INDEX idx_memory_embeddings_ivfflat ON memory_embeddings
    USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
CREATE INDEX idx_memory_access_log_memory ON memory_access_log(memory_id);
CREATE INDEX idx_memory_access_log_namespace ON memory_access_log(namespace);

-- Full-text search support (for hybrid retrieval)
-- Content stored in memory files on disk; FTS index over title + tags
CREATE TABLE memory_fts (
    id        UUID PRIMARY KEY,
    namespace TEXT NOT NULL,
    title     TEXT NOT NULL,
    tags      TEXT NOT NULL,  -- space-separated for tsvector
    body_preview TEXT NOT NULL,  -- first 500 chars for FTS
    tsv       TSVECTOR GENERATED ALWAYS AS (
        setweight(to_tsvector('english', title), 'A') ||
        setweight(to_tsvector('english', tags), 'B') ||
        setweight(to_tsvector('english', body_preview), 'C')
    ) STORED
);

CREATE INDEX idx_memory_fts_tsv ON memory_fts USING GIN(tsv);
CREATE INDEX idx_memory_fts_namespace ON memory_fts(namespace);
```
