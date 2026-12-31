---
title: Environment Variables
description: Complete reference for all AutoMem configuration environment variables.
sidebar:
  order: 4
---

This page is a quick-reference table of all AutoMem environment variables, grouped by category. For full documentation of each variable including validation rules, behavior details, and configuration examples, see [Configuration Reference](/docs/reference/configuration/).

---

## Configuration Loading

Variables are loaded from multiple sources in priority order:

1. **Process environment** — `export VAR=value` or variables injected by the platform (Railway, Docker)
2. **Project `.env`** — File in repository root
3. **User config** — `~/.config/automem/.env` (personal defaults, never committed; it only fills in variables the first two sources leave unset)

Variables set earlier in this list take precedence over later sources.

:::tip
Use `~/.config/automem/.env` for personal API keys and secrets that should never be committed. Use project `.env` for shared development defaults like `FALKORDB_HOST=localhost`.
:::

---

## Server Variables

### Core Database

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `FALKORDB_HOST` | No | `localhost` | FalkorDB graph database hostname |
| `FALKORDB_PORT` | No | `6379` | FalkorDB port |
| `FALKORDB_PASSWORD` | No | _unset_ | Password used by the API to connect. The source Compose file also enforces it on FalkorDB from v0.18.0. On [Railway](/docs/deployment/railway/), configure both services. |
| `FALKORDB_GRAPH` | No | `memories` | Graph name for Cypher queries |
| `GRAPH_NAME` | — | `memories` | Python-internal alias for `FALKORDB_GRAPH`; set `FALKORDB_GRAPH`, not this name |
| `PORT` | No | `8001` | Flask API server port |

:::caution
AutoMem defaults `PORT` to `8001` when unset. If you configure `PORT`, ensure callers use that same port.
:::

### Vector Search (Qdrant)

AutoMem operates in graph-only mode if these variables are not set. Qdrant enables semantic vector search but is optional.

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `QDRANT_URL` | No | _unset_ | Qdrant API endpoint (HTTP or HTTPS) |
| `QDRANT_HOST` | No | _unset_ | Qdrant hostname (alternative to `QDRANT_URL`) |
| `QDRANT_PORT` | No | `6333` | Qdrant port (used with `QDRANT_HOST`) |
| `QDRANT_API_KEY` | No | _unset_ | Qdrant authentication key (required for Qdrant Cloud) |
| `QDRANT_COLLECTION` | No | `memories` | Collection name for memory vectors |
| `COLLECTION_NAME` | — | `memories` | Python-internal alias for `QDRANT_COLLECTION`; set `QDRANT_COLLECTION`, not this name |
| `VECTOR_SIZE` | No | `1024` | Embedding dimension — must match the collection and model (for example 384, 768 or 1024) |
| `QDRANT_VECTOR_SIZE` | No | `1024` | Alternative name for `VECTOR_SIZE` (checked as fallback when `VECTOR_SIZE` is unset) |

### Authentication

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `AUTOMEM_API_TOKEN` | Yes | _unset_ | Token for all standard API operations |
| `ADMIN_API_TOKEN` | Yes | _unset_ | Token for admin endpoints (`/admin/*`, `/enrichment/reprocess`) |

On the API service, set `AUTOMEM_MCP_URL` to your public HTTPS bridge address ending in `/mcp` if you want installers to discover it. From AutoMem v0.18.0, the public `/health` response includes a valid address as `mcp_url`. Keep credentials out of this URL.

On the **bridge** service, `AUTOMEM_API_URL` points back to the API. Set `MCP_OAUTH_SECRET` to enable OAuth, and `MCP_PUBLIC_URL` to the public origin without `/mcp` when the domain isn't detected automatically. See [Turn on OAuth](/docs/getting-started/choose-your-connection/#turn-on-oauth).

See [Authentication](/docs/reference/authentication/) for token generation and usage details.

### Embeddings

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `EMBEDDING_PROVIDER` | No | `auto` | Provider selection: `auto` / `voyage` / `openai` / `local` / `ollama` / `placeholder` |
| `EMBEDDING_MODEL` | No | `text-embedding-3-small` | OpenAI model name |
| `OPENAI_API_KEY` | No | _unset_ | OpenAI (or compatible provider) API key |
| `OPENAI_BASE_URL` | No | _unset_ | Custom base URL for OpenAI-compatible APIs (OpenRouter, LiteLLM, vLLM) |
| `VOYAGE_API_KEY` | No | _unset_ | Voyage AI API key |
| `VOYAGE_MODEL` | No | `voyage-4` | Voyage AI embedding model (also: `voyage-4-large`, `voyage-4-lite`) |
| `VOYAGE_INPUT_TYPES` | No | `query` | Which Voyage `input_type` to send, from v0.17.0: `query` (recall queries only, no re-embed), `off` (none, as before v0.17.0) or `both` (also embeds stored memories as `document`; switching to or from it needs a [full re-embed](/docs/architecture/embeddings/#manual-re-embedding)) |
| `OLLAMA_BASE_URL` | No | `http://localhost:11434` | Ollama server endpoint |
| `OLLAMA_MODEL` | No | `nomic-embed-text` | Ollama embedding model |
| `OLLAMA_TIMEOUT` | No | `30` | Ollama request timeout in seconds |
| `OLLAMA_MAX_RETRIES` | No | `2` | Retry attempts on Ollama connection failure |
| `EMBEDDING_BATCH_SIZE` | No | `20` | Items per batch API call (reduces costs 40–50%) |
| `EMBEDDING_BATCH_TIMEOUT_SECONDS` | No | `2.0` | Max wait before flushing a partial batch |
| `EMBEDDING_MAX_ATTEMPTS` | No | `3` | Total attempts to embed and store one memory, including the first, from v0.17.0 |
| `EMBEDDING_RETRY_BACKOFF_SECONDS` | No | `1` | Seconds before the first embedding retry, doubling for each later one, from v0.17.0 |
| `AUTOMEM_MODELS_DIR` | No | `~/.config/automem/models/` | Local FastEmbed model cache directory |

### Enrichment Pipeline

Background enrichment runs after each memory is stored — it generates similarity links, entity tags, and summaries.

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `ENRICHMENT_MAX_ATTEMPTS` | No | `3` | Total attempts per enrichment job, including the first |
| `ENRICHMENT_SIMILARITY_LIMIT` | No | `5` | Number of semantic neighbors to link |
| `ENRICHMENT_SIMILARITY_THRESHOLD` | No | `0.8` | Min cosine similarity for `SIMILAR_TO` edge |
| `ENRICHMENT_IDLE_SLEEP_SECONDS` | No | `2` | Worker sleep duration when queue is empty |
| `ENRICHMENT_FAILURE_BACKOFF_SECONDS` | No | `5` | Flat delay the worker sleeps after a failed attempt, before it re-enqueues |
| `ENRICHMENT_ENABLE_SUMMARIES` | No | `true` | Auto-generate memory summaries |
| `ENRICHMENT_CIRCUIT_COOLDOWN_SECONDS` | No | `300` | Cooldown (seconds) after a definitive LLM quota-exhaustion error before the worker probes again |
| `ENRICHMENT_SPACY_MODEL` | No | `en_core_web_sm` | spaCy model for NER (if installed) |
| `JIT_ENRICHMENT_ENABLED` | No | `true` | Run lightweight enrichment during recall for memories not yet handled by the background worker |

### Consolidation Engine

Background maintenance cycles that decay, cluster, and optionally forget low-value memories.

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `CONSOLIDATION_TICK_SECONDS` | No | `60` | Scheduler check interval |
| `CONSOLIDATION_DECAY_INTERVAL_SECONDS` | No | `86400` | Decay cycle frequency (1 day) |
| `CONSOLIDATION_DECAY_IMPORTANCE_THRESHOLD` | No | `0.3` | Min importance to process in decay |
| `CONSOLIDATION_CREATIVE_INTERVAL_SECONDS` | No | `604800` | Creative association cycle frequency (1 week) |
| `CONSOLIDATION_CLUSTER_INTERVAL_SECONDS` | No | `2592000` | Cluster pattern cycle frequency (1 month) |
| `CONSOLIDATION_FORGET_INTERVAL_SECONDS` | No | `0` | Forget cycle frequency (disabled by default) |
| `CONSOLIDATION_ARCHIVE_THRESHOLD` | No | `0.0` | Relevance threshold for archiving (0.0 = disabled) |
| `CONSOLIDATION_DELETE_THRESHOLD` | No | `0.0` | Relevance threshold for deletion (0.0 = disabled) |
| `CONSOLIDATION_GRACE_PERIOD_DAYS` | No | `90` | Min age in days before a memory can be forgotten |
| `CONSOLIDATION_IMPORTANCE_PROTECTION_THRESHOLD` | No | `0.7` | Memories above this importance are never forgotten |
| `CONSOLIDATION_PROTECTED_TYPES` | No | `Decision,Insight` | Comma-separated types to never forget |
| `CONSOLIDATION_BASE_DECAY_RATE` | No | `0.01` | Base rate applied per decay cycle |
| `CONSOLIDATION_IMPORTANCE_FLOOR_FACTOR` | No | `0.3` | Minimum importance fraction after decay |
| `CONSOLIDATION_HISTORY_LIMIT` | No | `20` | Max consolidation run records retained in the graph |
| `CONSOLIDATION_CONTROL_NODE_ID` | No | `global` | ID of the consolidation control node in the graph |
| `CONSOLIDATION_CLUSTER_SIMILARITY_THRESHOLD` | No | `0.75` | Min cosine similarity for cluster membership (0–1) |
| `CONSOLIDATION_MIN_CLUSTER_SIZE` | No | `3` | Min memories required to form a cluster |
| `IDENTITY_SYNTHESIS_ENABLED` | No | `false` | Enable experimental scheduled entity identity synthesis |
| `CONSOLIDATION_IDENTITY_INTERVAL_SECONDS` | No | `0` (`604800` when enabled) | Identity synthesis cycle frequency; `0` disables the cycle |
| `IDENTITY_SYNTHESIS_MODEL` | No | `CLASSIFICATION_MODEL` | Model used for entity identity synthesis |

### Search and Recall

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `SEARCH_WEIGHT_VECTOR` | No | `0.35` | Vector similarity weight |
| `SEARCH_WEIGHT_KEYWORD` | No | `0.35` | Keyword/TF-IDF matching weight |
| `SEARCH_WEIGHT_METADATA` | No | `0.35` | Structured metadata field match weight |
| `SEARCH_WEIGHT_TAG` | No | `0.20` | Tag overlap weight |
| `SEARCH_WEIGHT_IMPORTANCE` | No | `0.10` | User-assigned importance weight |
| `SEARCH_WEIGHT_RECENCY` | No | `0.10` | Freshness boost weight |
| `SEARCH_WEIGHT_CONFIDENCE` | No | `0.05` | Memory confidence weight |
| `SEARCH_WEIGHT_EXACT` | No | `0.20` | Whole-query exact match against metadata terms |
| `SEARCH_WEIGHT_RELATION` | No | `0.25` | Graph relation proximity boost |
| `SEARCH_WEIGHT_RELEVANCE` | No | `0.0` | Weight on consolidation-decay `relevance_score` (access patterns + age); `0.0` disables it. |
| `RECALL_RELATION_LIMIT` | No | `5` | Max related memories per result |
| `RECALL_EXPANSION_LIMIT` | No | `25` | Max memories added via `expand_relations=true` |
| `RECALL_MIN_SCORE` | No | `0.0` | Minimum score threshold for returned results |
| `RECALL_ADAPTIVE_FLOOR` | No | `true` | Dynamically adjust score floor based on result set |
| `RECALL_VECTOR_OVERFETCH` | No | `4` | Vector candidate pool multiplier before hybrid re-rank (`1` = legacy 1× fetch) |
| `RECALL_VECTOR_FETCH_CAP` | No | `200` | Hard cap on over-fetched vector candidates (separate from `RECALL_MAX_LIMIT`) |
| `RECALL_EXCLUDED_TYPES` | No | `MetaPattern` | Comma-separated memory types excluded from `/recall` and vector sync counts |
| `RECALL_MAX_LIMIT` | No | `100` | Hard cap on the number of results `/recall` can return |
| `SEARCH_RECENCY_WINDOW_DAYS` | No | `180` | Recency decay window in days (shapes `SEARCH_WEIGHT_RECENCY`, not a weight) |
| `SEARCH_RECENCY_CURVE` | No | `linear` | Recency decay curve: `linear` (reaches 0 at the window) or `exp` (window acts as half-life); invalid falls back to `linear` |
| `SEARCH_WEIGHT_TEMPORAL` | No | `0.1` | Relative-recency re-rank bonus; only applied when the `recency_bias` re-rank runs. Inert by default |
| `RECALL_METADATA_SEARCH_ENABLED` | No | `true` | Enable bounded metadata sidecar recall candidates (on by default; no request parameter) |
| `RECALL_RECENCY_BIAS` | No | `off` | Default relative-recency re-rank mode: `off`, `on`, or `auto` (temporal-intent queries only). Per-request override via the `recency_bias` query param |
| `RECALL_RELEVANCE_GATE` | No | `0.0` | Within-pool relevance gate; ramps down query-independent score components for low-evidence results. `0.0` = disabled |
| `SEARCH_TAG_SCORE_TOKEN_CAP` | No | `0` | Caps the tag-score normalization denominator; `0` = legacy behavior (raising it is opt-in — it regressed Recall@5 in testing) |

For guidance on *when* to tune these ranking knobs, see the [Recall Tuning](/docs/core-concepts/recall-tuning/) guide.

### Sync Worker

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `SYNC_CHECK_INTERVAL_SECONDS` | No | `3600` | Frequency of drift checks between FalkorDB and Qdrant (1 hour) |
| `SYNC_AUTO_REPAIR` | No | `true` | Automatically queue missing embeddings when drift detected |

### Memory Types and Classification

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `CLASSIFICATION_MODEL` | No | `gpt-4o-mini` | OpenAI model used for content classification fallback |
| `MEMORY_CONTENT_SOFT_LIMIT` | No | `500` | Character threshold above which a warning is issued and auto-summarize may trigger |
| `MEMORY_CONTENT_HARD_LIMIT` | No | `2000` | Character limit above which the request is rejected immediately |
| `MEMORY_AUTO_SUMMARIZE` | No | `true` | Automatically summarize content exceeding the soft limit |
| `MEMORY_SUMMARY_TARGET_LENGTH` | No | `300` | Target character length for auto-generated summaries |

## MCP Client Variables

These variables configure the `mcp-automem` client package, not the server.

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `AUTOMEM_API_URL` | No | `http://127.0.0.1:8001` | HTTP URL of the AutoMem server (canonical name). Defaults to the local URL; set it for cloud |
| `AUTOMEM_ENDPOINT` | No | _unset_ | Deprecated alias for `AUTOMEM_API_URL`; still accepted but logs a warning |
| `AUTOMEM_API_KEY` | Yes, or `AUTOMEM_API_TOKEN` | _unset_ | Preferred name for the key. Use the value of the server's `AUTOMEM_API_TOKEN`. Local servers need it too: the guided installer generates a key, the downloadable Compose file requires one, and only the development Compose file defaults to `test-token` |
| `AUTOMEM_API_TOKEN` | Only without `AUTOMEM_API_KEY` | _unset_ | Older name for the same key. Still accepted |
| `AUTOMEM_LOG_LEVEL` | No | _unset_ | Set to `debug` for verbose MCP client logging |
| `AUTOMEM_RECALL_TOKEN_BUDGET` | No | `18000` | Global estimated token budget for MCP `recall_memory` responses (applies to all formats, including `json`; `memory_id` fetches are never truncated) |
| `AUTOMEM_PROCESS_TAG` | No | _unset_ | Process title tag for safe process management |
| `MCP_PROCESS_TAG` | No | _unset_ | Alternative process tag variable |
| `AUTOMEM_PARENT_WATCHDOG_MS` | No | `30000` | Parent-process heartbeat timeout in milliseconds. Invalid, zero, or negative values fall back to 30 seconds; positive values are floored at 100 ms. |

The client checks endpoint variables in this priority order: `AUTOMEM_API_URL` → `AUTOMEM_ENDPOINT` (deprecated).
The client checks API key variables in this priority order: `AUTOMEM_API_KEY` → `AUTOMEM_API_TOKEN`.

---

## Testing Variables

Used only for the AutoMem test suite — do not set in production.

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `AUTOMEM_RUN_INTEGRATION_TESTS` | No | `0` | Enable integration test suite |
| `AUTOMEM_START_DOCKER` | No | `0` | Auto-start Docker Compose before tests |
| `AUTOMEM_STOP_DOCKER` | No | `1` | Auto-stop Docker Compose started by the test fixture; set `0`, `false`, or `no` to leave it running |
| `AUTOMEM_TEST_BASE_URL` | No | `http://localhost:8001` | Test target URL |
| `AUTOMEM_ALLOW_LIVE` | No | `0` | Allow tests against non-localhost URLs |
| `AUTOMEM_TEST_API_TOKEN` | No | `test-token` | API token for integration tests |
| `AUTOMEM_TEST_ADMIN_TOKEN` | No | `test-admin-token` | Admin token for integration tests |

---

Source-verified against AutoMem [`060b28054e47e3a667b3563a4fed99484739a370`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/runtime_wiring.py#L82-L84), [`060b28054e47e3a667b3563a4fed99484739a370`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/config.py#L121-L125), [`060b28054e47e3a667b3563a4fed99484739a370`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/scoring.py#L236-L239), and [`060b28054e47e3a667b3563a4fed99484739a370`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/tests/test_integration.py#L53-L92).

MCP watchdog defaults verified against `mcp-automem` [`9a0bbf754dd31db524da25638b0e97907e32ff37`](https://github.com/verygoodplugins/mcp-automem/blob/9a0bbf754dd31db524da25638b0e97907e32ff37/src/index.ts#L478-L485).

---

## Example Configurations

### Minimal local (graph-only, no vector search)

```bash
AUTOMEM_API_TOKEN=your-token-here
ADMIN_API_TOKEN=your-admin-token-here
FALKORDB_HOST=localhost
FALKORDB_PORT=6379
PORT=8001
```

### Local with OpenAI embeddings and Qdrant

```bash
AUTOMEM_API_TOKEN=your-token-here
ADMIN_API_TOKEN=your-admin-token-here
FALKORDB_HOST=localhost
PORT=8001
OPENAI_API_KEY=sk-...
QDRANT_URL=http://localhost:6333
VECTOR_SIZE=1024
```

### Local with Ollama (fully offline)

```bash
AUTOMEM_API_TOKEN=your-token-here
ADMIN_API_TOKEN=your-admin-token-here
FALKORDB_HOST=localhost
PORT=8001
EMBEDDING_PROVIDER=ollama
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=nomic-embed-text
QDRANT_URL=http://localhost:6333
VECTOR_SIZE=768
```

### Railway production

```bash
PORT=8001
FALKORDB_HOST=falkordb.railway.internal
FALKORDB_PORT=6379
FALKORDB_PASSWORD=<generated>
AUTOMEM_API_TOKEN=<generated>
ADMIN_API_TOKEN=<generated>
OPENAI_API_KEY=sk-...
QDRANT_URL=https://your-cluster.cloud.qdrant.io
QDRANT_API_KEY=your-qdrant-key
VECTOR_SIZE=1024
```

### MCP client (in platform config file)

```json
{
  "env": {
    "AUTOMEM_API_URL": "https://your-service.railway.app",
    "AUTOMEM_API_KEY": "your-api-token"
  }
}
```

---

## Security Checklist

- Never commit `.env` files — add to `.gitignore`
- Use strong tokens — minimum 32 bytes: `openssl rand -hex 32`
- Use separate tokens for `AUTOMEM_API_TOKEN` and `ADMIN_API_TOKEN`
- Set `FALKORDB_PASSWORD` in all production environments
- Use HTTPS for all external service endpoints (Qdrant Cloud, OpenAI, Voyage)
- Use Railway private networking — never expose FalkorDB publicly
- Avoid query parameter auth (`?api_key=`) in production — tokens appear in server logs
