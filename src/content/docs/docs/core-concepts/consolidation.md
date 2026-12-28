---
title: Consolidation & Decay
description: "AutoMem's neuroscience-inspired memory consolidation system."
sidebar:
  order: 4
---

:::note[Source files]
Key implementation files:
- [consolidation.py#L121](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L121) — `MemoryConsolidator` class
- [consolidation.py#L1136](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L1136) — `ConsolidationScheduler` class
- [consolidation.py#L229-L334](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L229-L334) — Relevance score calculation (decay task)
- [consolidation.py#L336-L457](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L336-L457) — Creative association discovery
- [consolidation.py#L459-L619](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L459-L619) — Clustering algorithm
- [consolidation.py#L621-L823](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L621-L823) — Forgetting/archiving
- [consolidation.py#L994-L1021](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L994-L1021) — Optional identity consolidation
- [automem/consolidation/runtime_helpers.py#L78-L99](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/consolidation/runtime_helpers.py#L78-L99) — Runtime schedule overrides
- [automem/consolidation/runtime_scheduler.py#L82-L107](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/consolidation/runtime_scheduler.py#L82-L107) — Scheduler initialization
- [automem/consolidation/runtime_bindings.py#L42-L178](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/consolidation/runtime_bindings.py#L42-L178) — Background thread startup
- [automem/api/consolidation.py#L8-L71](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/consolidation.py#L8-L71) — Manual trigger endpoint
- [tests/test_consolidation_engine.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/tests/test_consolidation_engine.py) — Test coverage
:::

The Consolidation Engine maintains and optimizes the memory graph through scheduled background processing inspired by biological memory consolidation. It applies exponential decay, discovers non-obvious associations, clusters similar memories, optionally synthesizes entity identity records, and implements controlled forgetting to prevent unbounded memory growth.

This page covers the `MemoryConsolidator` and `ConsolidationScheduler` classes and their integration with the Flask API. For the enrichment pipeline that processes new memories, see [Enrichment Pipeline](/docs/architecture/enrichment/). For the overall background processing architecture, see [Background Processing](/docs/architecture/background-processing/).

---

## System Overview

The consolidation engine runs independently from client requests on configurable schedules. Unlike enrichment (which processes individual memories) or embedding generation (which handles batches of new memories), consolidation operates on the entire memory graph to maintain its health over time.

### Consolidation in the Background Processing System

```mermaid
graph TB
    API["Flask API<br/>(app.py)"]

    subgraph "Background Workers"
        EnrichQ["Enrichment Queue<br/>Per-memory processing"]
        EmbedQ["Embedding Queue<br/>Batch generation"]
        Sched["ConsolidationScheduler<br/>(consolidation.py)"]
    end

    subgraph "Consolidation Tasks"
        Decay["Decay Task<br/>calculate_relevance_score()"]
        Creative["Creative Task<br/>discover_creative_associations()"]
        Cluster["Cluster Task<br/>cluster_similar_memories()"]
        Identity["Identity Task<br/>entity dedup + synthesis"]
        Forget["Forget Task<br/>apply_controlled_forgetting()"]
    end

    Falkor[("FalkorDB<br/>memories graph")]
    Qdrant[("Qdrant<br/>vectors")]

    API -->|"POST /memory"| EnrichQ
    API -->|"POST /memory"| EmbedQ
    API -->|"Starts on init"| Sched

    Sched -->|"Daily"| Decay
    Sched -->|"Weekly"| Creative
    Sched -->|"Monthly"| Cluster
    Sched -->|"Disabled by default"| Identity
    Sched -->|"Disabled"| Forget

    Decay -->|"Update scores"| Falkor
    Creative -->|"Create typed edges"| Falkor
    Cluster -->|"Create MetaMemory nodes"| Falkor
    Identity -->|"Merge/synthesize identities"| Falkor
    Forget -->|"Archive/delete"| Falkor
    Forget -->|"Delete vectors"| Qdrant
```

---

## Core Components

### MemoryConsolidator Class

The `MemoryConsolidator` class implements the four core consolidation tasks plus an optional identity synthesis task. It depends on a graph store (FalkorDB) and optionally a vector store (Qdrant) for deletions during forgetting.

**Key Parameters:**

| Parameter | Default | Purpose |
|---|---|---|
| `base_decay_rate` | 0.01 | Daily exponential decay rate |
| `reinforcement_bonus` | 0.2 | Strength added when memory accessed |
| `relationship_preservation` | 0.3 | Extra weight for connected memories |
| `min_cluster_size` | 3 | Minimum memories for a group to be reported as a cluster (`CONSOLIDATION_MIN_CLUSTER_SIZE`); a MetaPattern summary is created only for clusters of 5 or more |
| `similarity_threshold` | 0.75 | Cosine similarity for clustering (`CONSOLIDATION_CLUSTER_SIMILARITY_THRESHOLD`) |
| `archive_threshold` | 0.0 | Archive below this relevance (disabled by default) |
| `delete_threshold` | 0.0 | Delete below this relevance (disabled by default) |

The raw Python constructor still has nonzero fallback values for `archive_threshold` and `delete_threshold`, but the application runtime builds the consolidator from `automem/config.py` and passes the configured values. The effective deployed defaults are therefore `0.0` for both thresholds.

### ConsolidationScheduler Class

The `ConsolidationScheduler` manages when each consolidation task runs based on configured intervals.

The scheduler constructor defines fallback intervals, then `automem/consolidation/runtime_helpers.py` overrides them with environment-derived values during application startup. This is why `CONSOLIDATION_FORGET_INTERVAL_SECONDS=0` disables scheduled forgetting even though the bare scheduler fallback is 90 days.

**Default Schedule Configuration:**

| Task | Interval (Environment Variable) | Default Value |
|---|---|---|
| `decay` | `CONSOLIDATION_DECAY_INTERVAL_SECONDS` | 86400 (1 day) |
| `creative` | `CONSOLIDATION_CREATIVE_INTERVAL_SECONDS` | 604800 (1 week) |
| `cluster` | `CONSOLIDATION_CLUSTER_INTERVAL_SECONDS` | 2592000 (1 month) |
| `forget` | `CONSOLIDATION_FORGET_INTERVAL_SECONDS` | 0 (disabled) |
| `identity` | `CONSOLIDATION_IDENTITY_INTERVAL_SECONDS` | 0 (disabled; 604800 when `IDENTITY_SYNTHESIS_ENABLED=true`) |

---

## Decay Task: Relevance Score Calculation

The decay task updates `relevance_score` for all memories using exponential decay based on age, access patterns, relationships, importance, and confidence.

### Relevance Score Algorithm

```mermaid
graph LR
    Memory["Memory Node<br/>(FalkorDB)"]

    subgraph "Factors"
        Age["Age Factor<br/>exp(-0.01 * days)"]
        Access["Access Factor<br/>0.3 + 0.3 * exp(-0.05 * days_since_access)"]
        Rel["Relationship Factor<br/>1 + 0.3 * log(1 + rel_count)"]
        Imp["Importance<br/>0.5 + user_importance"]
        Conf["Confidence<br/>0.7 + 0.3 * confidence"]
    end

    Memory --> Age
    Memory --> Access
    Memory --> Rel
    Memory --> Imp
    Memory --> Conf

    Age --> Score["Relevance Score<br/>= decay * access * rel * imp * conf"]
    Access --> Score
    Rel --> Score
    Imp --> Score
    Conf --> Score

    Score --> Update["SET m.relevance_score"]
```

**Calculation Steps:**

1. **Age-based decay:** `exp(-0.01 * age_days)` — Exponential decay from creation timestamp (gentler than older rates to preserve mid-life memories)
2. **Access reinforcement:** `0.3 + 0.3 * recency`, where `recency` is `1.0` if accessed within 24 hours, else `exp(-0.05 * days_since_access)`. The factor is `0.6` for a memory read in the last day and falls toward `0.3`
3. **Relationship preservation:** `1 + 0.3 * log(1 + relationship_count)` — Connected memories decay slower
4. **Importance scaling:** `0.5 + importance` (scales from 0.5 to 1.5)
5. **Confidence bonus:** `0.7 + 0.3 * confidence` (adds up to 30%)
6. **Importance floor clamp:** Final score is never allowed below `importance * 0.3` — a high-importance memory cannot decay into oblivion purely because it is old and unread
7. **Combined score:** Product of all factors, capped at 1.0, floored by the importance clamp

**Cypher Query Pattern:**

```cypher
MATCH (m:Memory)
WHERE (m.archived IS NULL OR m.archived = false)
  AND m.importance >= $importance_threshold  -- Optional filter
RETURN m.id, m.timestamp, m.importance, m.last_accessed, m.relevance_score
```

:::note[Archived memories are skipped]
The decay task, recall, and consolidation queries all filter out memories where `archived = true`. The forget task archives rather than deleting, so a consolidator that wakes up mid-way through a long-running pass cannot re-process the same memory twice, and archived memories stop contributing to ranking or appearing in results.
:::

The consolidator then updates each memory with:

```cypher
MATCH (m:Memory {id: $id})
SET m.relevance_score = $score
```

### Relationship Count Caching Optimization

Relationship counts are cached for one consolidation run, which means one scheduler check or one manual request. Each run creates its own `MemoryConsolidator`, so it starts without any saved counts. The `hour_key` parameter also makes counts expire every hour, in case a run lasts that long.

This doesn't shorten the daily decay pass, which scores each memory once and so runs one count query per memory. The cache helps when one run scores the same memories twice. That happens when decay and forget run together, such as in a manual `full` run. It holds 10,000 counts. With more memories than that, a `full` run saves little or nothing, because counts are dropped before they're needed again.

:::note
The relationship count cache is an LRU cache keyed by `(memory_id, hour_key)` and by the run's own `MemoryConsolidator`. If links change during a run, a saved count can be slightly out of date.
:::

---

## Creative Task: Association Discovery

The creative task discovers non-obvious connections between memories by randomly sampling the graph and analyzing semantic similarity and temporal patterns.

### Creative Association Algorithm

```mermaid
graph TB
    Sample["Sample Memories<br/>WHERE relevance_score > 0.3<br/>ORDER BY rand()<br/>LIMIT 20"]

    subgraph "Pairwise Analysis"
        Check["Check Existing Edges<br/>MATCH (m1)-[r]-(m2)"]
        Similarity["Load vectors (prefer Qdrant)<br/>then calculate cosine similarity"]
        Type["Determine Connection Type"]
    end

    subgraph "Connection Rules"
        R1["Decision + Decision<br/>similarity < 0.3<br/>→ contrastive candidate<br/>(stored as CONTRADICTS)"]
        R2["Insight + Pattern<br/>similarity > 0.5<br/>→ DISCOVERED (kind=explains)"]
        R3["Different types<br/>similarity > 0.7<br/>→ DISCOVERED (kind=shares_theme)"]
        R4["Same week<br/>similarity < 0.4<br/>→ DISCOVERED (kind=parallel_context)"]
    end

    Sample --> Check
    Check -->|"No edge exists"| Similarity
    Similarity --> Type
    Type --> R1
    Type --> R2
    Type --> R3
    Type --> R4

    R1 --> Create["CREATE typed edge (m1)-[r]->(m2)"]
    R2 --> Create
    R3 --> Create
    R4 --> Create
```

In `v0.15.1`, the creative pass prefers vectors retrieved from Qdrant and only falls back to legacy graph-stored embeddings when they already exist on memory nodes.

**Connection Types Discovered:**

| Type | Conditions | Confidence | Example |
|---|---|---|---|
| `CONTRADICTS` | Both `Decision`, similarity < 0.3 | 0.6 | Opposing architectural choices |
| `DISCOVERED` (kind=explains) | `Insight` + `Pattern`, similarity > 0.5 | 0.7 | Insight explains pattern |
| `DISCOVERED` (kind=shares_theme) | Different types, similarity > 0.7 | similarity | Cross-domain patterns |
| `DISCOVERED` (kind=parallel_context) | Same week, similarity < 0.4 | 0.5 | Unrelated concurrent work |

**Edge Properties:**

Contrastive decision pairs are normalized into the public `CONTRADICTS` relation before persistence. Heuristic discovery kinds are stored under `DISCOVERED` with a `kind` property (`explains`, `shares_theme`, `parallel_context`) plus metadata about confidence:

```json
{
  "confidence": 0.6,
  "discovered_at": "2025-01-15T10:00:00Z",
  "algorithm": "creative_association"
}
```

:::tip
The creative task mimics REM sleep — it randomly samples from the graph rather than exhaustively comparing all pairs. This keeps computation bounded (O(N²) on sample size, not total memories) while still discovering meaningful connections.
:::

---

## Cluster Task: Semantic Grouping

The cluster task groups semantically similar memories using a graph-based clustering algorithm (similar to DBSCAN) and creates `MetaMemory` nodes to represent patterns.

### Clustering Algorithm

```mermaid
graph TB
    Load["Load memory metadata from graph<br/>WHERE relevance_score > 0.3<br/>then fetch vectors from Qdrant"]

    Build["Build Adjacency Graph<br/>For each pair:<br/>if cosine_similarity >= 0.75:<br/>  connect(i, j)"]

    DFS["Find Connected Components<br/>DFS traversal to find clusters"]

    Filter["Filter by Size<br/>Keep clusters >= min size<br/>(default 3 memories)<br/>MetaMemory created only if size >= 5"]

    subgraph "Meta-Memory Creation"
        Theme["Identify Dominant Type<br/>max(set(types), key=count)"]
        Span["Calculate Temporal Span<br/>max(timestamps) - min(timestamps)"]
        Create["CREATE Node<br/>:Memory:MetaMemory<br/>type: 'MetaPattern'<br/>cluster_size: N"]
        Link["CREATE (meta)-[:SUMMARIZES]->(m)"]
    end

    Load --> Build
    Build --> DFS
    DFS --> Filter
    Filter --> Theme
    Theme --> Span
    Span --> Create
    Create --> Link
```

**Clustering Parameters:**

- **Similarity threshold:** 0.75 (configurable via `CONSOLIDATION_CLUSTER_SIMILARITY_THRESHOLD`)
- **Minimum cluster size:** 3 memories (configurable via `CONSOLIDATION_MIN_CLUSTER_SIZE`) — components smaller than this are discarded during clustering; MetaMemory nodes are created only when [`cluster["size"] >= 5`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L942-L943).
- **Relevance filter:** Only clusters memories with `relevance_score > 0.3`

The primary clustering path in `v0.15.1` loads memory metadata from FalkorDB and scrolls vectors from Qdrant. Reading `m.embeddings` from graph nodes remains a legacy/test fallback when no vector store is available.

**MetaMemory Node Properties:**

| Property | Type | Description |
|---|---|---|
| `id` | string | Generated cluster identifier |
| Labels | graph labels | `:Memory:MetaMemory` |
| `type` | string | `"MetaPattern"` |
| `confidence` | float | `0.8` |
| `cluster_size` | integer | Number of memories in the cluster |
| `timestamp` | ISO datetime | Cluster creation time |
| `relevance_score` | float | `0.9` |
| `content` | string | Auto-generated cluster summary |

:::note[Excluded from recall]
`MetaMemory` nodes with `type: "MetaPattern"` are internal consolidation artifacts. They are excluded from user-facing `/recall` results and from vector sync counts via `RECALL_EXCLUDED_TYPES` (default `MetaPattern`). Query them directly by ID or via graph tools if needed for debugging.
:::

MetaMemory nodes are connected to their member memories via `SUMMARIZES` relationships:

```cypher
MATCH (meta:MetaMemory {id: $meta_id})
MATCH (m:Memory {id: $mem_id})
CREATE (meta)-[:SUMMARIZES]->(m)
```

---

## Forget Task: Controlled Memory Pruning

The forget task archives low-relevance memories and permanently deletes very low-relevance memories, preventing unbounded graph growth.

### Forgetting Thresholds

```mermaid
graph LR
    Memory["Memory<br/>relevance_score"]

    High["relevance >= 0.0<br/>PRESERVE<br/>Update score only (archiving disabled by default)"]
    Archive["archive_threshold > 0.0<br/>ARCHIVE<br/>SET archived = true (if configured)"]
    Delete["delete_threshold > 0.0<br/>DELETE<br/>DETACH DELETE + vector delete (if configured)"]

    Memory -->|"Calculate current relevance"| High
    Memory --> Archive
    Memory --> Delete

    Archive --> Graph["Mark in FalkorDB<br/>SET m.archived = true<br/>SET m.archived_at = now()"]
    Delete --> GraphDel["Delete from FalkorDB<br/>DETACH DELETE m"]
    Delete --> VectorDel["Delete from Qdrant<br/>vector_store.delete()"]
```

**Forgetting Lifecycle:**

By default both `archive_threshold` and `delete_threshold` are `0.0`, meaning forgetting and archiving are **disabled**. Memory protection is the primary mechanism preventing unbounded growth:

- **Grace period:** Memories younger than `CONSOLIDATION_GRACE_PERIOD_DAYS` (default: 90) are never archived or deleted
- **Importance protection:** Memories with `importance >= 0.7` are protected from archiving/deletion
- **Protected types:** Types in `CONSOLIDATION_PROTECTED_TYPES` (default: `"Decision,Insight"`) are never archived or deleted

When thresholds are configured above `0.0`:

1. **Fresh/protected memories**: Updated but preserved
2. **Low-relevance memories** (below `archive_threshold`): Archived (kept in graph, marked `archived = true`)
3. **Very low-relevance memories** (below `delete_threshold`): Permanently deleted from both stores

**Archive Query (when `archive_threshold > 0.0`):**

```cypher
MATCH (m:Memory)
WHERE (m.archived IS NULL OR m.archived = false)
  AND m.relevance_score < $archive_threshold
  AND m.importance < 0.7
  AND NOT m.type IN ['Decision', 'Insight']
  AND m.timestamp < $grace_cutoff
SET m.archived = true,
    m.archived_at = $now
```

**Delete Queries (when `delete_threshold > 0.0`):**

```cypher
-- FalkorDB deletion
MATCH (m:Memory)
WHERE m.relevance_score < $delete_threshold
  AND (m.archived IS NULL OR m.archived = false)
  AND m.importance < 0.7
  AND NOT m.type IN ['Decision', 'Insight']
  AND m.timestamp < $grace_cutoff
DETACH DELETE m

-- Qdrant deletion (for each deleted memory ID)
vector_store.delete(memory_id)
```

:::caution
Deletion from both stores is permanent and irreversible. Both `archive_threshold` and `delete_threshold` default to `0.0` (disabled). When enabled, the memory protection system (90-day grace period, importance >= 0.7 threshold, and protected types Decision/Insight) prevents accidental loss of important memories.
:::

---

## Scheduling and Execution

### Background Thread Integration

Consolidation runs in a background thread started at Flask application initialization via `automem/consolidation/runtime_bindings.py`. The scheduler's execution method is `run_scheduled_tasks()`:

```python
# ConsolidationScheduler public API
scheduler = ConsolidationScheduler(consolidator=consolidator)
scheduler.run_scheduled_tasks()   # called by the background thread
scheduler.get_next_runs()         # returns timing info for upcoming tasks
```

The scheduler checks every `CONSOLIDATION_TICK_SECONDS` (default: 60) whether any task is due for execution.

### Manual Consolidation Endpoint

You can trigger consolidation manually with the `/consolidate` endpoint, using the API token:

```
POST /consolidate
Authorization: Bearer <AUTOMEM_API_TOKEN>
Content-Type: application/json

{
  "mode": "decay"
}
```

`dry_run` defaults to `true`. No step writes any changes in dry-run mode: pass `"dry_run": false` to apply consolidation results, including decayed scores.

If no `mode` is specified, `full` runs the core tasks sequentially. Identity synthesis is included only when `IDENTITY_SYNTHESIS_ENABLED=true`; otherwise the `identity` step is reported as skipped.

### Consolidation Control Node

Consolidation state is persisted in a `ConsolidationControl` node in FalkorDB:

**Node Creation:**

```cypher
MERGE (c:ConsolidationControl {id: 'global'})
SET c.decay_last_run = coalesce(c.decay_last_run, $now),
    c.creative_last_run = coalesce(c.creative_last_run, $now),
    c.cluster_last_run = coalesce(c.cluster_last_run, $now),
    c.forget_last_run = coalesce(c.forget_last_run, $now),
    c.identity_last_run = coalesce(c.identity_last_run, $now),
    c.full_last_run = coalesce(c.full_last_run, $now)
```

**Update After Task:**

```cypher
MERGE (c:ConsolidationControl {id: 'global'})
SET c.decay_last_run = $timestamp
```

Each execution is also recorded as a separate `ConsolidationRun` node, which allows the `/consolidate/status` endpoint to report scheduler timing and recent run history.

---

## Configuration Reference

### Environment Variables

| Variable | Default | Description |
|---|---|---|
| `CONSOLIDATION_TICK_SECONDS` | 60 | How often scheduler checks if tasks are due (seconds) |
| `CONSOLIDATION_DECAY_INTERVAL_SECONDS` | 86400 | How often decay task runs (1 day) |
| `CONSOLIDATION_CREATIVE_INTERVAL_SECONDS` | 604800 | How often creative task runs (1 week) |
| `CONSOLIDATION_CLUSTER_INTERVAL_SECONDS` | 2592000 | How often cluster task runs (1 month) |
| `CONSOLIDATION_FORGET_INTERVAL_SECONDS` | 0 | How often forget task runs (0 = disabled) |
| `IDENTITY_SYNTHESIS_ENABLED` | false | Enables identity synthesis during full and scheduled identity consolidation |
| `CONSOLIDATION_IDENTITY_INTERVAL_SECONDS` | 0 | How often identity synthesis runs (0 = disabled; defaults to 604800 when identity synthesis is enabled) |
| `CONSOLIDATION_DECAY_IMPORTANCE_THRESHOLD` | 0.3 | Optional: Only decay memories with importance >= threshold |
| `CONSOLIDATION_HISTORY_LIMIT` | 20 | Max consolidation runs to keep in history |
| `CONSOLIDATION_PROTECTED_TYPES` | `"Decision,Insight"` | Comma-separated memory types never archived or deleted |
| `CONSOLIDATION_GRACE_PERIOD_DAYS` | 90 | Memories younger than this are never archived or deleted |
| `CONSOLIDATION_ARCHIVE_THRESHOLD` | 0.0 | Archive memories below this relevance score (0.0 = disabled) |
| `CONSOLIDATION_DELETE_THRESHOLD` | 0.0 | Delete memories below this relevance score (0.0 = disabled) |

### Tuning Recommendations

**High-Traffic Production (>10k memories/day):**

```bash
CONSOLIDATION_DECAY_INTERVAL_SECONDS=1800      # Every 30 minutes
CONSOLIDATION_CREATIVE_INTERVAL_SECONDS=7200   # Every 2 hours
CONSOLIDATION_CLUSTER_INTERVAL_SECONDS=43200   # Every 12 hours
CONSOLIDATION_FORGET_INTERVAL_SECONDS=86400    # Daily (keep at 24 hours)
```

**Low-Traffic Development:**

```bash
CONSOLIDATION_DECAY_INTERVAL_SECONDS=3600      # Every hour
CONSOLIDATION_CREATIVE_INTERVAL_SECONDS=3600   # Every hour
CONSOLIDATION_CLUSTER_INTERVAL_SECONDS=86400   # Daily
CONSOLIDATION_FORGET_INTERVAL_SECONDS=604800   # Weekly (longer retention)
```

**Memory-Constrained Environments:**

```bash
CONSOLIDATION_FORGET_INTERVAL_SECONDS=43200    # Every 12 hours (aggressive pruning)
CONSOLIDATION_DECAY_IMPORTANCE_THRESHOLD=0.3   # Skip memories with importance below this (0.3 is the default)
```

---

## Performance Characteristics

### Decay Timing

Decay time grows with the number of memories. For each one, the pass reads its relationship count, then saves the new score to FalkorDB and Qdrant.

| Memories scored | Time for one decay pass |
|---|---|
| 500 | 2.2-4.2s |
| 2,500 | 10.8-17.1s |
| 5,000 | 22.8-26.0s |

These are the fastest and slowest passes from two test runs on 27 December 2026. They used made-up memories on a cloud server with 4 virtual CPUs, with both databases on the same machine. At the 5,000-memory rate, 10,000 memories would take around 50 seconds on that server, though we haven't timed that size.

Your hardware makes a big difference. In our other test setups, 2,500 memories took 4 to 25 seconds and 5,000 took 20 to 68. The slowest pass ran on a desktop that was busy with other work. A remote database adds network time to every read and write.

### Execution Time Estimates

These are rough estimates, not measurements.

| Task | Complexity | 1k Memories | 10k Memories | 100k Memories |
|---|---|---|---|---|
| Creative | O(N²) sample | <1s | <2s | <5s |
| Cluster | O(N²) edges | 2-3s | 10-15s | 60-90s |

**Notes:**

- Creative samples only 20-30 memories, so scales with sample size not total memories
- Cluster complexity depends on embedding similarity distribution
- Forget (off by default) does about the same work per memory as decay. It scores every memory, including the archived and low-importance ones that the daily decay pass skips, so plan for your full store

### Memory Usage

**Typical Memory Footprint:**

- **Baseline:** ~5MB (LRU cache + worker overhead)
- **During decay:** +1-2MB (result dictionaries)
- **During creative:** +2-3MB (sample embeddings)
- **During cluster:** +10-50MB (all embeddings + adjacency graph for 10k memories)

:::note
The cluster task loads all memory embeddings into memory simultaneously to build the adjacency graph. For very large memory collections (>100k), consider running cluster less frequently or increasing available RAM.
:::

---

## Testing and Observability

### Test Coverage

The consolidation engine has comprehensive test coverage in `tests/test_consolidation_engine.py`:

**Key Test Fixtures:**

- `FakeGraph`: Simulates FalkorDB with configurable responses
- `FakeVectorStore`: Simulates Qdrant for deletion tracking
- `freeze_time`: Freezes datetime for deterministic decay calculations

Tests cover all four core tasks, edge cases (empty graph, single memory, max thresholds), and the scheduler timing logic.

### Monitoring Endpoints

**GET /consolidate/status**:

```json
{
  "status": "success",
  "next_runs": {
    "decay": "In 23 hour(s)",
    "creative": "In 6 day(s)",
    "cluster": "In 29 day(s)",
    "forget": "Disabled",
    "identity": "Disabled"
  },
  "history": [
    {
      "mode": "decay",
      "task": "decay",
      "success": true,
      "started_at": "2025-01-15T10:00:00Z",
      "completed_at": "2025-01-15T10:00:01Z"
    }
  ],
  "thread_alive": true,
  "tick_seconds": 60
}
```

### Logging

Each consolidation task logs a line when it starts:

```
2026-01-15 10:00:00,000 | INFO | consolidation | Running scheduled decay consolidation...
2026-01-15 10:00:00,001 | INFO | consolidation | Applying exponential decay to memories...
```

The counts are not in the log. A manual `POST /consolidate` returns them under `consolidation.steps`. For scheduled runs, and manual runs with `"dry_run": false`, they are also in the `result` field of each `history` entry in `GET /consolidate/status`.

---

## Biological Inspiration

The consolidation engine implements memory principles from neuroscience research:

| Task | Biological Analog | Implementation |
|---|---|---|
| **Decay** | Synaptic weakening over time | Exponential relevance decay based on age and access |
| **Creative** | REM sleep association formation | Random memory sampling + similarity analysis |
| **Cluster** | Memory compression during sleep | Semantic grouping + meta-pattern creation |
| **Forget** | Controlled forgetting during consolidation | Archival before deletion, importance-weighted |

**Key Research Connections:**

- **Exponential decay** mirrors [forgetting curves](https://en.wikipedia.org/wiki/Forgetting_curve) (Ebbinghaus, 1885)
- **REM-like processing** inspired by [memory replay during sleep](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4648295/)
- **Clustering** implements principles from MELODI (DeepMind, 2024) for memory compression
- **Controlled forgetting** follows [active forgetting research](https://www.nature.com/articles/nrn.2016.147) showing forgetting aids learning

For related API operations (triggering consolidation manually, viewing status), see [Consolidation Operations](/docs/reference/api/consolidation/).
