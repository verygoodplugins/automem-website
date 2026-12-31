---
title: System Overview
description: "AutoMem's three-tier architecture: AI platforms, MCP bridge, and memory service."
sidebar:
  order: 1
---

:::note[Source files]
Key GitHub sources:
- [automem/service_state.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/service_state.py) — ServiceState dataclass and shared state
- [automem/config.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/config.py) — Centralized configuration and constants
- [automem/runtime_wiring.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/runtime_wiring.py) — Application startup and worker initialization
- [automem/api/](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/) — Route blueprints (memory.py, recall.py, graph.py, entity.py, admin.py, backup.py, health.py, enrichment.py, consolidation.py, stream.py, viewer.py)
- [automem/stores/graph_store.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/stores/graph_store.py) — FalkorDB operations
- [automem/stores/vector_store.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/stores/vector_store.py) — Qdrant operations
- [automem/embedding/provider.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/embedding/provider.py) — Embedding provider abstraction
:::

This document provides a comprehensive overview of AutoMem's internal architecture, design decisions, and component interactions. It covers the Flask application structure, service initialization, request processing flow, and the coordination between storage systems and background workers.

For detailed information about specific components:

- Storage layer implementation: see [Data Stores](/docs/architecture/data-stores/)
- Background worker systems: see [Background Processing](/docs/architecture/background-processing/)
- MCP protocol integration: see [MCP Bridge](/docs/architecture/mcp-bridge/)
- Enrichment pipeline: see [Enrichment Pipeline](/docs/architecture/enrichment/)
- Embedding generation: see [Embedding Generation](/docs/architecture/embeddings/)

---

## Core Architecture Principles

AutoMem implements three fundamental architectural patterns:

### 1. Dual-Storage Canonical Design

FalkorDB serves as the **canonical data store** with authoritative memory records, while Qdrant provides **optional semantic search capabilities**. All memory writes commit to FalkorDB first; Qdrant failures do not block operations.

This design ensures:

- **Graph operations always succeed** regardless of vector store availability
- Built-in redundancy for disaster recovery
- Graceful degradation to graph-only mode when Qdrant is unavailable

### 2. Asynchronous Enrichment Pipeline

Memory storage returns immediately to clients while enrichment processes asynchronously. This prevents blocking on:

- Entity extraction via spaCy NLP
- Embedding generation via external APIs
- Pattern detection across the memory graph
- Relationship creation between memories

### 3. Provider Pattern for External Services

The embedding system uses a provider abstraction that enables automatic fallback and explicit provider selection.

Implementations: `VoyageEmbeddingProvider`, `OpenAIEmbeddingProvider`, `FastEmbedProvider`, `OllamaEmbeddingProvider`, `PlaceholderEmbeddingProvider`.

---

## System Architecture Diagram

```mermaid
graph TB
    subgraph "API Layer"
        POST["/memory POST endpoint"]
    end

    subgraph "Event-Driven Systems"
        EQ["enrichment_queue<br/>(Queue)"]
        EW["enrichment_worker()<br/>Thread"]

        EmQ["embedding_queue<br/>(Queue)"]
        EmW["embedding_worker()<br/>Thread"]
        Batch["Batch Accumulator<br/>20 items / 2s timeout"]
    end

    subgraph "Scheduled System"
        Sched["ConsolidationScheduler"]
        Consol["MemoryConsolidator"]

        Decay["decay task<br/>daily"]
        Creative["creative task<br/>weekly"]
        Cluster["cluster task<br/>monthly"]
        Forget["forget task<br/>disabled by default"]
    end

    subgraph "Data Stores"
        Falkor[("FalkorDB<br/>Graph")]
        Qdrant[("Qdrant<br/>Vectors")]
    end

    subgraph "External Services"
        OpenAI["OpenAI API<br/>embeddings + classification"]
        Spacy["spaCy NLP<br/>entity extraction"]
    end

    POST -->|"enqueue(memory_id)"| EQ
    POST -->|"enqueue(memory_id)"| EmQ
    POST -->|"immediate write"| Falkor

    EQ --> EW
    EW -->|"extract entities"| Spacy
    EW -->|"create relationships"| Falkor
    EW -->|"similarity search"| Qdrant

    EmQ --> EmW
    EmW --> Batch
    Batch -->|"bulk generate"| OpenAI
    OpenAI -->|"store vectors"| Qdrant

    Sched -->|"check interval"| Decay
    Sched -->|"check interval"| Creative
    Sched -->|"check interval"| Cluster
    Sched -->|"check interval"| Forget

    Decay --> Consol
    Creative --> Consol
    Cluster --> Consol
    Forget --> Consol

    Consol -->|"update scores"| Falkor
    Consol -->|"create edges"| Falkor
    Consol -->|"delete points"| Qdrant
```

---

## Service Topology

```mermaid
graph TB
    subgraph Internet["Public Internet"]
        Client["AI Client<br/>(Claude, Grok Build, API)"]
    end

    subgraph Railway["Railway Project<br/>(your-project.railway.app)"]
        subgraph MemSvc["automem<br/>(Flask Container)"]
            Flask["Flask App<br/>Port: 8001<br/>Bind: :: (IPv6)"]
            Workers["Background Workers<br/>- EnrichmentWorker<br/>- EmbeddingWorker<br/>- ConsolidationScheduler<br/>- Sync worker"]
        end

        subgraph FalkorSvc["FalkorDB<br/>(Docker Image)"]
            Falkor["falkordb/falkordb<br/>Port: 6379"]
            Vol["Persistent Volume<br/>/var/lib/falkordb/data"]
        end

        subgraph MCPSvc["MCP bridge<br/>(Optional Node.js)"]
            MCPBridge["mcp-sse-server/server.js<br/>Port: 8080"]
        end

        DNS["RAILWAY_PRIVATE_DOMAIN<br/>automem.railway.internal"]
        PubDomain["Generated Public Domain<br/>automem-prod-xyz.up.railway.app"]
    end

    subgraph External["External Services"]
        QCloud["Qdrant Cloud<br/>(Optional)"]
        OpenAI["OpenAI API<br/>Embeddings"]
    end

    Client -->|"Remote MCP over HTTPS"| MCPBridge
    Client -->|"Local MCP or REST over HTTPS"| PubDomain
    PubDomain --> Flask
    MCPBridge -->|HTTP :8001| DNS
    DNS --> Flask

    Flask -->|Redis Protocol :6379| Falkor
    Falkor --> Vol
    Flask -.->|Vector Search| QCloud
    Flask -->|Embeddings| OpenAI
    Workers -->|Graph Updates| Falkor
```

---

## Flask Application Structure

### ServiceState Dataclass

The `ServiceState` dataclass ([automem/service_state.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/service_state.py)) serves as the central state container for all service components.

This single `state` instance is shared across all Flask request handlers and background threads, requiring careful lock management for queue operations.

---

## Service Initialization Sequence

The Flask application initializes services in a specific order to ensure dependencies are available:

```mermaid
sequenceDiagram
    participant Flask as Flask App
    participant DB as Database Clients
    participant EW as Enrichment Worker
    participant EmW as Embedding Worker
    participant CS as Consolidation Scheduler

    Flask->>DB: Initialize FalkorDB client
    Flask->>DB: Initialize Qdrant client (optional)
    Flask->>Flask: Create consolidator instance

    Flask->>EW: Thread(target=enrichment_worker, daemon=True).start()
    activate EW
    EW->>EW: Enter infinite loop

    Flask->>EmW: Thread(target=embedding_worker, daemon=True).start()
    activate EmW
    EmW->>EmW: Enter infinite loop

    Flask->>CS: init_consolidation_scheduler()
    activate CS
    CS->>CS: Begin periodic checks

    Flask->>Flask: Ready to accept requests

    Note over EW,EmW: Workers poll queues continuously
    Note over CS: Scheduler wakes on intervals
```

### Key Initialization Functions

| Function | Purpose | Location |
|---|---|---|
| `init_falkordb()` | Establishes FalkorDB connection | [automem/stores/runtime_clients.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/stores/runtime_clients.py) |
| `init_qdrant()` | Establishes optional Qdrant connection | [automem/stores/runtime_clients.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/stores/runtime_clients.py) |
| `init_openai()` | Initializes OpenAI client for memory classification | [automem/service_runtime.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/service_runtime.py) |
| `init_embedding_provider()` | Selects and initializes embedding provider | [automem/embedding/provider_init.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/embedding/provider_init.py) |
| `init_enrichment_pipeline()` | Launches entity extraction and linking pipeline | [automem/enrichment/runtime_queue_bindings.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/enrichment/runtime_queue_bindings.py) |
| `init_embedding_pipeline()` | Launches batch embedding generation worker | [automem/embedding/runtime_bindings.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/embedding/runtime_bindings.py) |
| `init_consolidation_scheduler()` | Launches scheduled consolidation cycles | [automem/consolidation/runtime_bindings.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/consolidation/runtime_bindings.py) |
| `init_sync_worker()` | Launches drift detection and repair worker | [automem/sync/runtime_bindings.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/sync/runtime_bindings.py) |

---

## Request Processing Flow

### Memory Storage Request

The `POST /memory` request flows through synchronous and asynchronous phases:

:::note[Critical Design Point]
The graph write to FalkorDB always succeeds before queuing asynchronous tasks. Qdrant writes are best-effort and logged but do not block the response.
:::

### Memory Recall Request

Recall implements hybrid search combining vector similarity, keyword matching, and graph traversal.

### 10-Component Hybrid Scoring

The `_compute_metadata_score()` function ([automem/utils/scoring.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/scoring.py)) combines signals with configurable weights:

| Component | Weight | Source | Config Variable |
|---|---|---|---|
| Vector similarity | 35% | Qdrant cosine distance | `SEARCH_WEIGHT_VECTOR` |
| Keyword match | 35% | TF-IDF from graph query | `SEARCH_WEIGHT_KEYWORD` |
| Metadata sidecar match | 35% | Candidates admitted via the metadata sidecar channel | `SEARCH_WEIGHT_METADATA` |
| Relationship strength | 25% | Graph edge properties | `SEARCH_WEIGHT_RELATION` |
| Exact match | 20% | Exact string match | `SEARCH_WEIGHT_EXACT` |
| Tag matching | 20% | Query-token hits against tag and metadata terms | `SEARCH_WEIGHT_TAG` |
| Importance score | 10% | User-assigned priority | `SEARCH_WEIGHT_IMPORTANCE` |
| Recency boost | 10% | Freshness decay function | `SEARCH_WEIGHT_RECENCY` |
| Confidence score | 5% | Classification confidence | `SEARCH_WEIGHT_CONFIDENCE` |
| Relevance | 0% | Stored `relevance_score` written by consolidation decay (weight 0.0 disables it) | `SEARCH_WEIGHT_RELEVANCE` |

`_compute_metadata_score()` returns the raw weighted sum of these ten terms plus an unweighted context bonus. The default weights total 1.95 and nothing normalizes it, so a score can exceed 1.0. After scoring, recall can add a temporal re-rank term (`SEARCH_WEIGHT_TEMPORAL` times relative recency, only when the recency re-rank runs) and a flat `0.15` for entity-expanded results to the `final_score` it returns. The recency term decays with the age of the memory's `timestamp`, not with `last_accessed`.

---

## Background Worker Architecture

AutoMem runs four independent background threads that process memories asynchronously without blocking API requests.

### Worker Coordination via ServiceState

All workers share the `ServiceState` instance and use thread-safe coordination:

| Worker | Queue | Lock | Tracking Sets | Stop Signal |
|---|---|---|---|---|
| Enrichment | `enrichment_queue` | `enrichment_lock` | `enrichment_inflight`, `enrichment_pending` | None (daemon) |
| Embedding | `embedding_queue` | `embedding_lock` | `embedding_inflight`, `embedding_pending` | None (daemon) |
| Consolidation | N/A (schedule-based) | N/A | N/A | `consolidation_stop_event` |
| Sync | N/A (interval-based) | N/A | N/A | `sync_stop_event` |

:::note[Critical Pattern]
The `_inflight` sets prevent duplicate processing when the same `memory_id` appears multiple times in a queue. Workers acquire the lock, check the set, add the ID, process, then remove the ID before releasing the lock.
:::

---

## Storage Layer Abstraction

AutoMem uses two abstraction modules to isolate database-specific logic:

### Graph Store Module

The `automem/stores/graph_store.py` module holds the FalkorDB (Cypher) tag-filter helper:

Key functions:
- `_build_graph_tag_predicate(tag_mode, tag_match)` — Generates Cypher WHERE clauses for tag filtering

Node serialization lives in [automem/utils/graph.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/graph.py):

- `_serialize_node(node)` — Converts FalkorDB node to dictionary with property extraction
- `_summarize_relation_node(data)` — Reduces a serialized related memory to a compact summary (id, type, timestamp, summary or a trimmed content snippet, importance, confidence, up to five tags)

### Vector Store Module

The `automem/stores/vector_store.py` module handles Qdrant operations:

Key functions:
- `_build_qdrant_tag_filter(tags, mode, match)` — Constructs Qdrant filter objects for tag queries
- `ensure_qdrant_collection()` — Creates collection with appropriate vector parameters if missing ([automem/stores/runtime_clients.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/stores/runtime_clients.py))
- Graceful degradation: All Qdrant operations wrapped in try-except with logging but no request failures

---

## Authentication and Authorization Flow

For remote MCP, the [bridge](/docs/architecture/mcp-bridge/#oauth-sign-in) accepts an OAuth sign-in or a static header. The memory service checks the underlying API token. Admin operations can require an additional token.

### Token Extraction Methods

The `extract_api_token()` function ([automem/api/auth_helpers.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/auth_helpers.py)) tries three methods in order:

1. **Bearer token** (recommended): `Authorization: Bearer {token}`
2. **Custom header**: `X-API-Key: {token}`
3. **Query parameter** (discouraged): `?api_key={token}`

### Admin Endpoints

Admin operations require a separate token checked by `require_admin_token()` ([automem/api/auth_helpers.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/auth_helpers.py)):

| Endpoint | Purpose | Tokens Required |
|---|---|---|
| `GET /backup` | Export a backup | Admin token only |
| `POST /admin/sync` | Check and repair missing vectors | API token + admin token |
| `GET /entities/audit` | Audit entity tags | API token + admin token |
| `POST /entity/<slug>/merge` | Merge entities | API token + admin token |
| `POST /admin/reembed` | Regenerate all embeddings | API token + admin token |
| `POST /enrichment/reprocess` | Force re-enrichment | API token + admin token |
| `GET /consolidate/status` | View scheduler state | API token |
| `POST /consolidate` | Trigger consolidation | API token |

A [`before_request` guard](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/app.py#L280-L296) and [`require_api_token()`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/auth_helpers.py#L63-L82) apply the API token to every route except `/health`, `/viewer*`, `/backup` (admin token only), and `OPTIONS` requests. From v0.17.0, while `AUTOMEM_API_TOKEN` is unset those guarded routes and `/health` answer `503` with "API token not configured".

**Configuration:**
- `AUTOMEM_API_TOKEN` — Standard API access ([automem/config.py:594](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/config.py#L594))
- `ADMIN_API_TOKEN` — Admin operations ([automem/config.py:595](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/config.py#L595))

---

## Embedding Provider Architecture

The embedding system uses a provider pattern that enables automatic fallback and explicit selection.

### Provider Interface

All providers implement the `EmbeddingProvider` abstract base class.

### Auto-Selection Priority

When `EMBEDDING_PROVIDER=auto` (default), the system tries providers in order:

1. **Voyage AI** — Best quality, requires API key ([automem/embedding/voyage.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/embedding/voyage.py))
2. **OpenAI** — High quality, requires API key ([automem/embedding/openai.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/embedding/openai.py))
3. **Ollama** — Local server, no API key ([automem/embedding/ollama.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/embedding/ollama.py))
4. **FastEmbed** — Local ONNX, no API key ([automem/embedding/fastembed.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/embedding/fastembed.py))
5. **Placeholder** — Hash-based, always available ([automem/embedding/placeholder.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/embedding/placeholder.py))

### Dimension Validation

Dimension checks live in [automem/utils/validation.py](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/validation.py). By default (`VECTOR_SIZE_AUTODETECT=true`), `get_effective_vector_size()` adopts an existing collection's dimension and logs a warning when it differs from `VECTOR_SIZE`. The legacy `validate_vector_dimensions()` only logs. With `VECTOR_SIZE_AUTODETECT=false`, a mismatch raises `VectorDimensionMismatchError`.

:::caution
If validation fails, the memory still writes to FalkorDB (canonical record preserved) but the embedding is not stored in Qdrant.
:::

---

## Configuration Management

Configuration is centralized in `automem/config.py` which loads environment variables and provides constants throughout the codebase.

### Core Configuration Categories

| Category | Key Variables | Purpose |
|---|---|---|
| **Database** | `FALKORDB_HOST`, `FALKORDB_PORT`, `FALKORDB_GRAPH` | Graph database connection |
| **Vector Store** | `QDRANT_URL`, `QDRANT_API_KEY`, `QDRANT_COLLECTION`, `VECTOR_SIZE` | Optional semantic search |
| **Authentication** | `AUTOMEM_API_TOKEN`, `ADMIN_API_TOKEN` | API access control |
| **Embedding** | `EMBEDDING_PROVIDER`, `EMBEDDING_MODEL`, `VOYAGE_API_KEY`, `OPENAI_API_KEY` | Embedding generation |
| **Enrichment** | `ENRICHMENT_MAX_ATTEMPTS`, `ENRICHMENT_SIMILARITY_LIMIT`, `ENRICHMENT_SIMILARITY_THRESHOLD`, `ENRICHMENT_FAILURE_BACKOFF_SECONDS` | Entity extraction, linking |
| **Consolidation** | `CONSOLIDATION_TICK_SECONDS`, `CONSOLIDATION_DECAY_INTERVAL_SECONDS`, `CONSOLIDATION_DECAY_IMPORTANCE_THRESHOLD`, `CONSOLIDATION_GRACE_PERIOD_DAYS` | Schedule, thresholds |
| **Search** | `SEARCH_WEIGHT_VECTOR`, `SEARCH_WEIGHT_KEYWORD`, `SEARCH_WEIGHT_TAG`, `SEARCH_WEIGHT_RECENCY` | Hybrid scoring weights |
| **Memory** | `MEMORY_TYPES`, `RELATIONSHIP_TYPES`, `TYPE_ALIASES` | Type system |

### Configuration Loading Priority

The `automem/config.py` module loads configuration in this order:

1. **Environment variables** — Highest priority
2. **Project .env** — Development defaults, loaded first
3. **~/.config/automem/.env** — User-level defaults, loaded second
4. **Hardcoded defaults** — Fallback values in config.py

`config.py` calls `load_dotenv()` for the project `.env` before the user file, and `load_dotenv` does not override names that are already set, so a key set in the environment or the project `.env` wins over the same key in `~/.config/automem/.env`.

### Memory Type System

The type system supports classification and normalization across defined memory types.

### Relationship Type System

The relationship type system defines 14 typed edges (11 authorable + 3 system-generated) with validation.

---

## Error Handling and Graceful Degradation

AutoMem implements defense-in-depth error handling to maximize availability.

### Storage Layer Resilience

**Design principle:** FalkorDB writes commit before Qdrant operations. Vector store failures are logged but do not return errors to clients.

### Background Worker Resilience

Failure handling differs by worker:

| Worker | Max Retries | Backoff | Failure Handling |
|---|---|---|---|
| Enrichment | Up to 2 (`ENRICHMENT_MAX_ATTEMPTS` defaults to 3 attempts; see note) | Flat `ENRICHMENT_FAILURE_BACKOFF_SECONDS` (default 5s) before each re-enqueue | Log error, update stats, discard job |
| Embedding | Up to 2 (`EMBEDDING_MAX_ATTEMPTS` defaults to 3 attempts) | `EMBEDDING_RETRY_BACKOFF_SECONDS` (default 1s), doubling | Retry the memories that still have no stored vector (the whole batch if the provider call failed), then leave the ones with no vector to the sync worker |
| Consolidation | Infinite (scheduled) | None | Log error, continue to next cycle |
| Sync | Infinite (interval) | None | Log error, retry on next interval |

:::note[Enrichment retries]
After a failure the worker sleeps the flat backoff, then [puts the job back on the queue](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/enrichment/runtime_worker.py#L162-L179) with the attempt counter incremented, until `ENRICHMENT_MAX_ATTEMPTS` is used up. Before v0.17.0 only forced jobs from `POST /enrichment/reprocess` were retried.
:::

### API Error Responses

The Flask application uses structured error responses.

HTTP status codes:
- `400` — Client error (invalid request)
- `401` — Unauthorized (missing/invalid token)
- `403` — Forbidden (admin token unconfigured)
- `404` — Not found (memory doesn't exist)
- `500` — Server error (unexpected failure)
- `503` — Service unavailable (database down or API token unconfigured)

---

## Performance Optimizations

### Embedding Batch Processing

The embedding worker batches requests to reduce API costs and latency.

:::tip
Batching reduces embedding API calls by 95% (20 memories per call vs. 1 memory per call).
:::

### Query Result Deduplication

The `seen_ids` set prevents duplicate results when combining vector and keyword search.

### LRU Caching for Entity Extraction

The spaCy NLP model is loaded once and cached.

:::tip
This eliminates model loading time (5-10 seconds) on every enrichment job.
:::

---

## Summary

AutoMem's architecture implements three core principles:

1. **Dual-storage canonical design** — FalkorDB as authoritative record, Qdrant as optional enhancement
2. **Asynchronous enrichment** — Non-blocking entity extraction, embedding generation, and relationship creation
3. **Provider pattern abstractions** — Pluggable embedding providers with automatic fallback

The system coordinates four independent background workers (enrichment, embedding, consolidation, sync) through a shared `ServiceState` dataclass, using thread-safe queues and lock-protected tracking sets.

For detailed information about specific components, see:

- [Data Stores](/docs/architecture/data-stores/) — FalkorDB and Qdrant implementation details
- [Background Processing](/docs/architecture/background-processing/) — Worker thread implementations
- [MCP Bridge](/docs/architecture/mcp-bridge/) — Protocol translation for cloud AI platforms
- [Enrichment Pipeline](/docs/architecture/enrichment/) — Entity extraction and relationship building
- [Embedding Generation](/docs/architecture/embeddings/) — Provider system and batching
