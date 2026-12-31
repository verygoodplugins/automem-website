---
title: Configuration Reference
description: Complete configuration reference for AutoMem.
sidebar:
  order: 1
---

This page provides a complete reference for all environment variables and configuration options used in AutoMem. Configuration controls service connectivity, authentication, embedding generation, background processing, and search behavior.

For a quick-reference table grouped by category, see [Environment Variables](/docs/getting-started/environment-variables/). For deployment-specific setup, see [Docker & Local Dev](/docs/getting-started/docker/) or [Railway Deployment](/docs/deployment/railway/).

This reference covers [AutoMem 0.18.0](https://github.com/verygoodplugins/automem/tree/d8cdaa09a8577a0112b926a04e6376194d4383ab) and [mcp-automem 0.21.0](https://github.com/verygoodplugins/mcp-automem/tree/371bbefa84935daced05c380583f017fc7fd6e98).

---

## Configuration Loading

AutoMem loads environment variables from multiple sources in a specific precedence order, allowing flexible configuration across different deployment scenarios.

**Load order (highest to lowest priority):**

1. **Process environment** — Variables set via `export` or passed directly to the process
2. **Project `.env`** — File in repository root
3. **User config** — `~/.config/automem/.env` (user-specific, never committed)

`config.py` calls `load_dotenv()` for the project `.env` first and for the user config second, and neither call overrides a value that is already set. The user config therefore only fills in variables that the process environment and the project `.env` leave unset. It cannot override the project `.env`: if both files set `FALKORDB_HOST`, the project value wins. For example, a developer can keep a personal `OPENAI_API_KEY` in their user config as long as the project `.env` does not set that variable.

```mermaid
graph TB
    subgraph "Configuration Hierarchy"
        EnvFile[".env<br/>(Repository Root)"]
        HomeConfig["~/.config/automem/.env<br/>(User-specific)"]
        RailwaySecrets["Railway Secrets<br/>(Production)"]
    end

    Config["automem/config.py"]
    ConsPy["consolidation.py"]
    Scripts["scripts/*.py"]

    EnvFile -->|"dotenv.load_dotenv()"| Config
    HomeConfig -->|"dotenv.load_dotenv()"| Config
    RailwaySecrets -->|"os.getenv()"| Config

    Config -->|"passes config"| ConsPy
    EnvFile -->|"directly read"| Scripts
```

---

## Server Configuration

### Core Service Connection

Required configuration for connecting to data stores:

| Variable | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `FALKORDB_HOST` | string | Yes | `localhost` | Graph database hostname |
| `FALKORDB_PORT` | int | Yes | `6379` | Graph database port |
| `FALKORDB_PASSWORD` | string | No | _unset_ | Redis/FalkorDB password if auth enabled |
| `FALKORDB_GRAPH` | string | No | `memories` | Graph database name (Cypher `GRAPH.QUERY` target) |
| `PORT` | int | No | `8001` | Flask API server port |

```mermaid
graph TB
    subgraph external["External Clients"]
        Client["HTTP Client"]
    end

    subgraph railway["Railway Internal Network (IPv6)"]
        subgraph mcp["MCP bridge"]
            MCPServer["Node.js Server<br/>Binds to ::<br/>PORT from env"]
        end

        subgraph api["automem"]
            FlaskApp["Flask App<br/>app.py<br/>Binds to ::<br/>PORT from env"]
        end

        subgraph db["falkordb"]
            FalkorDB["FalkorDB<br/>Port 6379<br/>FALKORDB_PASSWORD"]
        end
    end

    Client -->|"HTTPS<br/>Public Domain"| MCPServer
    Client -->|"HTTPS<br/>Public Domain"| FlaskApp

    MCPServer -->|"HTTP<br/>automem.railway.internal:8001"| FlaskApp
    FlaskApp -->|"Redis Protocol<br/>falkordb.railway.internal:6379"| FalkorDB
```

:::caution[PORT compatibility]
AutoMem defaults `PORT` to `8001` when unset. A platform-set non-`8001` `PORT` can conflict with callers using `:8001`; keep the service and its internal callers on the same port.
:::

### Vector Search (Optional)

Qdrant configuration enables semantic search but is not required. AutoMem operates in graph-only mode if these are unset:

| Variable | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `QDRANT_URL` | string | No | _unset_ | Qdrant API endpoint (HTTP/HTTPS) |
| `QDRANT_HOST` | string | No | _unset_ | Qdrant hostname (alternative to `QDRANT_URL`) |
| `QDRANT_PORT` | int | No | `6333` | Qdrant port (used with `QDRANT_HOST`) |
| `QDRANT_API_KEY` | string | No | _unset_ | Qdrant authentication key (required for cloud) |
| `QDRANT_COLLECTION` | string | No | `memories` | Collection name for memory vectors |
| `VECTOR_SIZE` | int | No | `1024` | Embedding dimension (common values: 256/512/1024/1536/2048/3072) |
| `QDRANT_VECTOR_SIZE` | int | No | `1024` | Alias for `VECTOR_SIZE` (checked as fallback when `VECTOR_SIZE` is unset) |

:::caution[Dimension compatibility]
If an existing Qdrant collection's dimension differs from `VECTOR_SIZE`, AutoMem logs a warning and uses the collection's dimension. With `VECTOR_SIZE_AUTODETECT=false` the mismatch raises `VectorDimensionMismatchError`, and from v0.17.0 `python app.py` exits. When migrating dimensions, keep `VECTOR_SIZE` matching the existing collection until re-embedding completes.
:::

### Authentication

Every endpoint except `/health`, `/backup`, and `/viewer*` (plus `OPTIONS` preflight requests) requires the API token. `/backup` skips that guard but requires the admin token instead. From v0.17.0, while `AUTOMEM_API_TOKEN` is unset the guarded endpoints and `/health` answer `503`:

| Variable | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `AUTOMEM_API_TOKEN` | string | Yes | _unset_ | Authentication token for standard operations |
| `ADMIN_API_TOKEN` | string | Admin only | _unset_ | Required for [admin operations](/docs/reference/authentication/#admin-protected-endpoints), including `/backup` |

:::tip
Query parameter authentication (`?api_key=`) is supported but discouraged in production due to log exposure. Use a Bearer token for the API. For remote MCP, sign in with OAuth or configure a static header. See [Authentication](/docs/reference/authentication/) for full details.
:::

### MCP Bridge Address

Set `AUTOMEM_MCP_URL` on the **memory service** to advertise an existing bridge to the installer. For example, `AUTOMEM_MCP_URL=https://your-mcp-bridge.up.railway.app/mcp`. From v0.18.0 the public [health response](/docs/reference/api/health/) includes `mcp_url` only for a valid HTTPS address ending in `/mcp`. Omit credentials, query strings and fragments. The service drops invalid addresses.

The bridge itself needs `AUTOMEM_API_URL` pointing back to the memory service. To enable [OAuth sign-in](/docs/getting-started/choose-your-connection/#turn-on-oauth), configure `MCP_OAUTH_SECRET` on the **bridge** and set `MCP_PUBLIC_URL` to its HTTPS origin if it cannot use the Railway public domain.

### Embedding Provider Configuration

Controls embedding generation with automatic provider selection:

| Variable | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `EMBEDDING_PROVIDER` | string | No | `auto` | Provider selection mode (`auto`/`voyage`/`openai`/`local`/`ollama`/`placeholder`) |
| `EMBEDDING_MODEL` | string | No | `text-embedding-3-small` | OpenAI model name or identifier |
| `VOYAGE_API_KEY` | string | No | _unset_ | Voyage AI API key |
| `VOYAGE_MODEL` | string | No | `voyage-4` | Voyage model (`voyage-4`, `voyage-4-large`) |
| `VOYAGE_INPUT_TYPES` | string | No | `query` | Which Voyage `input_type` to send, from v0.17.0: `query` (recall queries only, no re-embed), `off` (none, as before v0.17.0) or `both` (also embeds stored memories as `document`; switching to or from it needs a full re-embed) |
| `OPENAI_API_KEY` | string | No | _unset_ | OpenAI or compatible provider API key |
| `OPENAI_BASE_URL` | string | No | _unset_ | Custom endpoint for OpenAI-compatible APIs (OpenRouter, LiteLLM, vLLM) |
| `OLLAMA_BASE_URL` | string | No | `http://localhost:11434` | Ollama server endpoint |
| `OLLAMA_MODEL` | string | No | `nomic-embed-text` | Ollama embedding model name |

**Provider characteristics:**

| Provider | Quality | Cost | Offline | Dimensions | API Key |
|----------|---------|------|---------|------------|---------|
| Voyage | Excellent | $0.00012/1K tokens | No | 256/512/1024/2048 | Required |
| OpenAI | Excellent | $0.00002–$0.00013/1K tokens | No | 1536 native for `text-embedding-3-small`, 3072 for `text-embedding-3-large` | Required |
| Ollama | Good | Free | Yes | Model-dependent | Not required |
| FastEmbed | Good | Free | Yes (after download) | 384/768/1024 | Not required |
| Placeholder | None | Free | Yes | Configurable | Not required |

When `EMBEDDING_PROVIDER=auto`, the provider ladder is Voyage → OpenAI → Ollama (when configured) → FastEmbed → placeholder. If Voyage is configured but the current `VECTOR_SIZE` is incompatible, AutoMem skips Voyage and continues to the next provider. If OpenAI is selected and `VECTOR_SIZE > 1536`, the default `text-embedding-3-small` model is automatically upgraded to `text-embedding-3-large`.

:::note[OpenAI-compatible providers]
When `OPENAI_BASE_URL` is set, AutoMem uses that base URL for both the embedding provider and the OpenAI-backed classification client. For embedding requests against non-OpenAI URLs, AutoMem omits the `dimensions` parameter to avoid compatibility issues with OpenRouter, LiteLLM, and similar proxies.
:::

### Embedding Batching

Controls batch processing to reduce API costs:

| Variable | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `EMBEDDING_BATCH_SIZE` | int | No | `20` | Items per batch API call |
| `EMBEDDING_BATCH_TIMEOUT_SECONDS` | float | No | `2.0` | Max wait time before flushing partial batch |
| `EMBEDDING_MAX_ATTEMPTS` | int | No | `3` | Total attempts to embed and store one memory, including the first, from v0.17.0 |
| `EMBEDDING_RETRY_BACKOFF_SECONDS` | float | No | `1` | Seconds before the first embedding retry, doubling for each later one, from v0.17.0 |

Batching reduces the number of API requests. The same text can still cost the same amount with per-token billing. The timeout ensures reasonable latency even when traffic is low.

### Enrichment Pipeline

Controls automatic background enrichment after memory storage:

| Variable | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `ENRICHMENT_MAX_ATTEMPTS` | int | No | `3` | Total attempts per enrichment job, including the first |
| `ENRICHMENT_SIMILARITY_LIMIT` | int | No | `5` | Number of semantic neighbors to link |
| `ENRICHMENT_SIMILARITY_THRESHOLD` | float | No | `0.8` | Min cosine similarity for `SIMILAR_TO` edge |
| `ENRICHMENT_IDLE_SLEEP_SECONDS` | int | No | `2` | Worker sleep duration when queue empty |
| `ENRICHMENT_FAILURE_BACKOFF_SECONDS` | int | No | `5` | Flat delay the worker sleeps after a failed attempt, before it re-enqueues |
| `ENRICHMENT_ENABLE_SUMMARIES` | bool | No | `true` | Auto-generate memory summaries |
| `ENRICHMENT_CIRCUIT_COOLDOWN_SECONDS` | float | No | `300` | Cooldown (seconds) after a definitive LLM quota-exhaustion error before the worker sends one recovery probe |
| `ENRICHMENT_SPACY_MODEL` | string | No | `en_core_web_sm` | spaCy model for NER (if installed) |
| `JIT_ENRICHMENT_ENABLED` | bool | No | `true` | Run lightweight enrichment inline during recall for memories not yet enriched (just-in-time) |

**Entity tag generation:**

Extracted entities become structured tags with the pattern `entity:<category>:<slug>`. The category is always plural, and the slug is the lowercased value with each run of characters other than `a-z` and `0-9` replaced by `-`, with any leading or trailing `-` removed:

| Entity Category | Example Input | Generated Tag |
|-----------------|---------------|---------------|
| `tools` | `PostgreSQL` | `entity:tools:postgresql` |
| `projects` | `automem` | `entity:projects:automem` |
| `people` | `Sarah` | `entity:people:sarah` |
| `organizations` | `OpenAI` | `entity:organizations:openai` |
| `concepts` | `ACID compliance` | `entity:concepts:acid-compliance` |

### Consolidation Engine

Controls background memory maintenance cycles:

| Variable | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `CONSOLIDATION_TICK_SECONDS` | int | No | `60` | Scheduler check interval |
| `CONSOLIDATION_DECAY_INTERVAL_SECONDS` | int | No | `86400` | Decay cycle frequency (1 day) |
| `CONSOLIDATION_DECAY_IMPORTANCE_THRESHOLD` | float | No | `0.3` | Min importance to process in decay |
| `CONSOLIDATION_CREATIVE_INTERVAL_SECONDS` | int | No | `604800` | Creative cycle frequency (1 week) |
| `CONSOLIDATION_CLUSTER_INTERVAL_SECONDS` | int | No | `2592000` | Cluster cycle frequency (1 month) |
| `CONSOLIDATION_CLUSTER_SIMILARITY_THRESHOLD` | float | No | `0.75` | Min cosine similarity for a memory to join a cluster |
| `CONSOLIDATION_MIN_CLUSTER_SIZE` | int | No | `3` | Min members before a cluster is formed |
| `CONSOLIDATION_FORGET_INTERVAL_SECONDS` | int | No | `0` | Forget cycle frequency (disabled by default) |
| `CONSOLIDATION_ARCHIVE_THRESHOLD` | float | No | `0.0` | Relevance threshold for archiving (0.0 = disabled) |
| `CONSOLIDATION_DELETE_THRESHOLD` | float | No | `0.0` | Relevance threshold for deletion (0.0 = disabled) |
| `CONSOLIDATION_GRACE_PERIOD_DAYS` | int | No | `90` | Min age before memory can be forgotten |
| `CONSOLIDATION_IMPORTANCE_PROTECTION_THRESHOLD` | float | No | `0.7` | Memories above this importance are protected |
| `CONSOLIDATION_PROTECTED_TYPES` | string | No | `Decision,Insight` | Comma-separated types to never forget |
| `CONSOLIDATION_BASE_DECAY_RATE` | float | No | `0.01` | Base rate applied per decay cycle |
| `CONSOLIDATION_IMPORTANCE_FLOOR_FACTOR` | float | No | `0.3` | Minimum importance fraction after decay |
| `CONSOLIDATION_HISTORY_LIMIT` | int | No | `20` | Max consolidation run records retained in the graph |
| `CONSOLIDATION_CONTROL_NODE_ID` | string | No | `global` | ID of the consolidation control node in the graph |

**Consolidation task details:**

| Task | Cypher Operation | Purpose | Protected Conditions |
|------|-----------------|---------|---------------------|
| Decay | `SET m.importance = m.importance * decay_factor` | Exponential relevance reduction | `type IN PROTECTED_TYPES` OR `importance > IMPORTANCE_PROTECTION_THRESHOLD` |
| Creative | `MATCH (m1:Memory)-[*..3]-(m2:Memory)` | Multi-hop association discovery | N/A |
| Cluster | `MATCH (m:Memory) ... CREATE (p:Pattern)` | Pattern node generation | N/A |
| Forget | `SET m.archived = true` or `DELETE m` | Archive/remove low-value memories | Age < `GRACE_PERIOD_DAYS` OR protected conditions |

### Search Scoring Weights

Fine-tune hybrid search ranking. Weights are applied to individual signals and summed to produce a final score:

| Variable | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `SEARCH_WEIGHT_VECTOR` | float | No | `0.35` | Vector similarity component |
| `SEARCH_WEIGHT_KEYWORD` | float | No | `0.35` | Keyword/TF-IDF matching |
| `SEARCH_WEIGHT_METADATA` | float | No | `0.35` | Metadata sidecar match score |
| `SEARCH_WEIGHT_TAG` | float | No | `0.20` | Tag overlap score |
| `SEARCH_WEIGHT_IMPORTANCE` | float | No | `0.10` | User-assigned importance |
| `SEARCH_WEIGHT_RECENCY` | float | No | `0.10` | Freshness boost |
| `SEARCH_WEIGHT_CONFIDENCE` | float | No | `0.05` | Memory confidence score |
| `SEARCH_WEIGHT_EXACT` | float | No | `0.20` | Whole-query exact match against metadata terms |
| `SEARCH_WEIGHT_RELATION` | float | No | `0.25` | Graph relation proximity boost |
| `SEARCH_WEIGHT_RELEVANCE` | float | No | `0.0` | Weight on the stored consolidation-decay `relevance_score` (age, access, relationships, importance, confidence); `0.0` disables it |
| `SEARCH_WEIGHT_TEMPORAL` | float | No | `0.10` | Relative-recency re-rank bonus (inert unless `RECALL_RECENCY_BIAS` is active) |

The ten terms from `SEARCH_WEIGHT_VECTOR` through `SEARCH_WEIGHT_RELEVANCE` are summed as-is. Their defaults total 1.95, and nothing normalizes the result, so a `final_score` can exceed 1.0. An unweighted context bonus is added on top. After scoring, recall can add `SEARCH_WEIGHT_TEMPORAL` times relative recency (only when the recency re-rank runs) and a flat `0.15` to entity-expanded results. Recency decays with the age of the memory's `timestamp`, not with `last_accessed`.

Adjust weights to favor specific signals for your use case.

### Recall Behavior

Controls query result expansion and limits:

| Variable | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `RECALL_MAX_LIMIT` | int | No | `100` | Maximum results returned by `/recall` |
| `RECALL_RELATION_LIMIT` | int | No | `5` | Max related memories per result |
| `RECALL_EXPANSION_LIMIT` | int | No | `25` | Max memories added via `expand_relations=true` |
| `RECALL_MIN_SCORE` | float | No | `0.0` | Minimum score threshold for returned results |
| `RECALL_ADAPTIVE_FLOOR` | bool | No | `true` | Dynamically adjust score floor based on result set |
| `RECALL_VECTOR_OVERFETCH` | int | No | `4` | Vector candidate pool multiplier before hybrid re-rank. `1` = legacy 1× fetch |
| `RECALL_VECTOR_FETCH_CAP` | int | No | `200` | Absolute cap on over-fetched vector candidates (separate from `RECALL_MAX_LIMIT`) |
| `RECALL_EXCLUDED_TYPES` | string | No | `MetaPattern` | Comma-separated memory types excluded from `/recall` results and vector sync counts |

### Recall Ranking

Ranking-behavior knobs introduced in **v0.16.0**. All default to no behavior change; see the [Recall Tuning](/docs/core-concepts/recall-tuning/) guide for when and how to use each.

| Variable | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `SEARCH_RECENCY_WINDOW_DAYS` | float | No | `180` | Age-decay window. Non-positive values fall back to 180. |
| `SEARCH_RECENCY_CURVE` | string | No | `linear` | `linear` (score hits 0 at window edge) or `exp` (window = half-life). Invalid → `linear`. |
| `RECALL_RECENCY_BIAS` | string | No | `off` | Relative-recency re-rank mode: `off`, `on`, or `auto` (only on temporally-intended queries). Per-request override via the `recency_bias` param. |
| `RECALL_RELEVANCE_GATE` | float | No | `0.0` | Within-pool gate (issue #130). When >0, query-independent components are dampened for results whose topical evidence falls below the threshold. Clamped to `[0.0, 1.0]`; `0.0` = disabled. |
| `SEARCH_TAG_SCORE_TOKEN_CAP` | int | No | `0` | Caps the tag-score normalization denominator. `0` = legacy behavior; raising it regressed Recall@5 in testing, so it is opt-in. |
| `RECALL_METADATA_SEARCH_ENABLED` | bool | No | `true` | Admit bounded metadata-sidecar candidates during recall. No request parameter. |

### Sync Worker (Drift Repair)

Controls automatic drift detection between FalkorDB and Qdrant:

| Variable | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `SYNC_CHECK_INTERVAL_SECONDS` | int | No | `3600` | Frequency of drift checks (1 hour) |
| `SYNC_AUTO_REPAIR` | bool | No | `true` | Automatically queue missing embeddings |

The sync worker computes `missing_ids = falkor_ids - qdrant_ids`. When `SYNC_AUTO_REPAIR` is enabled, it queues every missing ID for repair.

### Memory Type Configuration

[`MEMORY_TYPES`, `RELATIONSHIP_TYPES` and `ALLOWED_RELATIONS`](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/config.py#L185-L414) are defined in the server code. Setting environment variables with those names has no effect.

**Default memory types:**

```
Decision, Pattern, Preference, Style, Habit, Insight, Context
```

The [HTTP API](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/api/memory.py#L186-L195) accepts other non-empty strings and preserves unknown names. Aliases are case sensitive. Lowercase `memory` maps to `Context`, while `Memory` is stored as supplied. The classifier can also return `Memory` when it finds no match. The MCP schema lists the seven canonical types above.

**Default relationship types:**

```
RELATES_TO, LEADS_TO, OCCURRED_BEFORE, SIMILAR_TO, PRECEDED_BY, PREFERS_OVER,
EXEMPLIFIES, CONTRADICTS, REINFORCES, INVALIDATED_BY, EVOLVED_INTO, DERIVED_FROM,
PART_OF, DISCOVERED
```

Eleven of the 14 relation types are user-authorable. The server creates `SIMILAR_TO`, `PRECEDED_BY` and `DISCOVERED` itself. Only the first two appear in public recall results. See [Relationship Operations](/docs/reference/api/relationships/).

**Type aliases** — The `TYPE_ALIASES` mapping in `automem.config` normalizes variations:

| Input | Normalized To |
|-------|--------------|
| `decision` | `Decision` |
| `pattern`, `template` | `Pattern` |
| `preference`, `interests` | `Preference` |
| `memory`, `milestone`, `document` | `Context` |

### Classification Model

Controls LLM-based memory classification fallback:

| Variable | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `CLASSIFICATION_MODEL` | string | No | `gpt-4o-mini` | OpenAI model for content classification |

When a request omits `type`, AutoMem first tries regex patterns. If none match and an LLM client is available, the classifier can use the configured model. This client is configured by `OPENAI_API_KEY` and also respects `OPENAI_BASE_URL` when you point classification at an OpenAI-compatible endpoint. The system prompt for classification is defined in `MemoryClassifier.SYSTEM_PROMPT` in [`automem/classification/memory_classifier.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/classification/memory_classifier.py).

### Memory Content Governance

Controls content size limits and automatic summarization:

| Variable | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `MEMORY_CONTENT_SOFT_LIMIT` | int | No | `500` | Character threshold above which a warning is issued and auto-summarize may trigger |
| `MEMORY_CONTENT_HARD_LIMIT` | int | No | `2000` | Character limit above which the request is rejected immediately |
| `MEMORY_AUTO_SUMMARIZE` | bool | No | `true` | Automatically summarize content exceeding the soft limit |
| `MEMORY_SUMMARY_TARGET_LENGTH` | int | No | `300` | Target character length for auto-generated summaries |

---

## MCP Client Configuration

These settings apply to the **Local** npm package. The [guided installer](/docs/cli/setup/) can supply them for you. If the app connects directly to a remote bridge, use the [remote MCP URL and sign-in instructions](/docs/getting-started/choose-your-connection/) instead. A URL ending in `/mcp` or `/mcp/sse` does not belong in the local package's `AUTOMEM_API_URL`.

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `AUTOMEM_API_URL` | No | `http://127.0.0.1:8001` | HTTP URL of the AutoMem service (written by the guided installer). Defaults to the local URL; set it for cloud |
| `AUTOMEM_ENDPOINT` | No | — | Legacy alias for `AUTOMEM_API_URL` (still accepted) |
| `AUTOMEM_API_KEY` | Yes, or `AUTOMEM_API_TOKEN` | (none) | Preferred name for the key. Use the value of the server's `AUTOMEM_API_TOKEN`. Local servers need it too: only the source Compose file defaults to `test-token` |
| `AUTOMEM_API_TOKEN` | Only without `AUTOMEM_API_KEY` | (none) | Older name for the same key. Still accepted |
| `AUTOMEM_PROCESS_TAG` | No | (none) | Process title tag for safe cleanup in multi-process environments |
| `MCP_PROCESS_TAG` | No | (none) | Alternative process tag variable |
| `AUTOMEM_LOG_LEVEL` | No | (none) | Set to `debug` for verbose logging |
| `AUTOMEM_RECALL_TOKEN_BUDGET` | No | `18000` | Global estimated token budget for MCP `recall_memory` responses (applies to all formats, including `json`; `memory_id` fetches are never truncated) |

**Common endpoint values:**
- Local development: `http://127.0.0.1:8001` or `http://localhost:8001`
- Railway deployment: `https://your-service.railway.app`
- Custom deployment: Your service's public or internal URL

### Configuration Resolution Priority

The local server [loads its connection](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/index.ts#L478-L546) when the host launches it. If the installer supplied `AUTOMEM_CONNECTION_FILE`, the file's URL and key are used together. A missing or invalid file stops startup. Run the installer again to repair it.

Otherwise, values from the host take priority over the project's `.env` for the same variable. The [URL lookup](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/env.ts#L77-L104) tries `AUTOMEM_API_URL`, the Claude Code plugin's `CLAUDE_PLUGIN_OPTION_API_URL` (or `CLAUDE_PLUGIN_OPTION_api_url`), then the legacy `AUTOMEM_ENDPOINT`. For a manual configuration with no URL the default is `http://127.0.0.1:8001`.

The [API key lookup](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/env.ts#L375-L389) checks these names in order, skipping blank values and unresolved placeholders.

1. `AUTOMEM_API_KEY`
2. `AUTOMEM_API_TOKEN`
3. `CLAUDE_PLUGIN_OPTION_API_KEY` (or `CLAUDE_PLUGIN_OPTION_api_key`)
4. `CLAUDE_PLUGIN_OPTION_API_TOKEN` (or `CLAUDE_PLUGIN_OPTION_api_token`)

A key saved with a plugin URL is withheld if another URL wins. If the host leaves a required URL unfilled, the package can refuse memory calls to avoid reaching the wrong server. [Grok Build desktop](/docs/platforms/cursor/) can fall back to the installer's saved Cursor connection in that case. To switch servers, update the URL and key together and restart the host.

### Platform-Specific Configuration Files

These are the files for manual setup. A [plugin installation](/docs/cli/platform-installers/) can register the server separately. Avoid adding a second entry for the same connection.

| Platform | Configuration File | Format |
|----------|-------------------|--------|
| Claude Desktop | `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) | JSON |
| Claude Desktop | `%APPDATA%\Claude\claude_desktop_config.json` (Windows) | JSON |
| Claude Desktop | `~/.config/Claude/claude_desktop_config.json` (Linux) | JSON |
| Grok Build desktop (formerly Cursor) | `~/.cursor/mcp.json` | JSON |
| Claude Code | `~/.claude.json` | JSON |
| Codex | `~/.codex/config.toml` | TOML |
| OpenClaw | `~/.openclaw/openclaw.json` | JSON |

**JSON configuration example (Claude Desktop, Grok Build desktop, Claude Code):**

```json
{
  "mcpServers": {
    "automem": {
      "command": "npx",
      "args": ["-y", "@verygoodplugins/mcp-automem"],
      "env": {
        "AUTOMEM_API_URL": "https://your-service.railway.app",
        "AUTOMEM_API_KEY": "your-api-token"
      }
    }
  }
}
```

The `command` and `args` launch the MCP server in stdio mode. The `env` block passes configuration to the server process.

**TOML configuration example (Codex):**

```toml
[mcp_servers.memory]
command = "npx"
args = ["-y", "@verygoodplugins/mcp-automem"]

[mcp_servers.memory.env]
AUTOMEM_API_URL = "https://your-service.railway.app"
AUTOMEM_API_KEY = "your-api-token"
```

### Content Size Governance

The `store_memory` tool enforces content size limits to maintain embedding quality:

| Limit Type | Threshold | Behavior |
|------------|-----------|---------|
| Soft limit | 500 characters | Warning; backend may auto-summarize |
| Hard limit | 2000 characters | Rejected immediately with error |

### MCP Client Validation

The guided installer (`install`, or its alias `setup`) works in this order:

1. **Plan.** It prints every change and waits for you to approve.
2. **Endpoint check.** For agents on a local connection, it calls `/health`, then runs a recall, with your API key if you gave one. If either doesn't answer like AutoMem, it stops before writing `.env` or any agent files.
3. **Write.** It saves `.env` and configures the agents you picked.

When every agent you picked connects through an MCP bridge, it skips this check and doesn't write `.env`.

At runtime, if the endpoint is unreachable, queue operations are skipped rather than blocking. This prevents queue operations from stalling when the service is temporarily down.

---

## Advanced Configuration

### Logging and Debug

AutoMem has no log-level or Flask-mode environment variable: `LOG_LEVEL` and `FLASK_ENV` are not read. The server starts logging at `INFO` ([`app.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/app.py#L104)) and runs with `debug=False` ([`runtime_wiring.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/runtime_wiring.py#L110)). Docker Compose exports `FLASK_ENV=development` and `FLASK_DEBUG=1`, but they do not enable Flask debug mode. The `AUTOMEM_LOG_LEVEL=debug` variable in the MCP client table above is read by mcp-automem, not by the AutoMem server.

### Testing Configuration

| Variable | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `AUTOMEM_RUN_INTEGRATION_TESTS` | bool | No | `0` | Enable integration test suite |
| `AUTOMEM_START_DOCKER` | bool | No | `0` | Auto-start Docker Compose for tests |
| `AUTOMEM_STOP_DOCKER` | bool | No | `0` | Auto-stop Docker after tests |
| `AUTOMEM_TEST_BASE_URL` | string | No | `http://localhost:8001` | Test target URL |
| `AUTOMEM_ALLOW_LIVE` | bool | No | `0` | Allow tests against non-localhost |
| `AUTOMEM_TEST_API_TOKEN` | string | No | _unset_ | Token for integration tests |
| `AUTOMEM_TEST_ADMIN_TOKEN` | string | No | _unset_ | Admin token for integration tests |

---

## Configuration Validation

Some settings are checked at startup. Other issues appear only when a client makes a request.

| Variable | Validation | Failure Behavior |
|----------|-----------|-----------------|
| `FALKORDB_HOST`, `FALKORDB_PORT` | Connection test on startup | A failed connection leaves the graph unavailable. Memory operations can return `503` |
| `AUTOMEM_API_TOKEN` | Required for the service | `503` on guarded routes and `/health` when unset |
| `ADMIN_API_TOKEN` | Required for admin operations | `403` at the admin check when unset |
| `PORT` | Integer, defaults to `8001` when unset | A non-numeric value stops startup |
| `QDRANT_URL` | Connection test if provided | Log warning, continue |
| `VECTOR_SIZE` | Compared with the Qdrant collection | Adopts the existing dimension unless `VECTOR_SIZE_AUTODETECT=false` |
| `EMBEDDING_PROVIDER` | Defaults to `auto` when unset | An unknown provider stops startup |

The health endpoint at `GET /health` reflects connection status and can be used to verify configuration:

```json
{
  "status": "healthy",
  "falkordb": "connected",
  "qdrant": "connected",
  "memory_count": 142,
  "enrichment": {
    "status": "running",
    "queue_depth": 0
  },
  "graph": "memories"
}
```

When Qdrant is unavailable (graph-only mode):

```json
{
  "status": "degraded",
  "falkordb": "connected",
  "qdrant": "disconnected",
  "memory_count": 142
}
```

---

## Configuration Examples

### Minimal local setup (graph-only, no vector search)

```bash
AUTOMEM_API_TOKEN=your-token-here
ADMIN_API_TOKEN=your-admin-token-here
FALKORDB_HOST=localhost
FALKORDB_PORT=6379
PORT=8001
```

### Railway production deployment

```bash
PORT=8001
FALKORDB_HOST=falkordb.railway.internal
FALKORDB_PORT=6379
FALKORDB_PASSWORD=<generated-by-template>
AUTOMEM_API_TOKEN=<generated-by-template>
ADMIN_API_TOKEN=<generated-by-template>
OPENAI_API_KEY=sk-...
QDRANT_URL=https://your-cluster.cloud.qdrant.io
QDRANT_API_KEY=your-qdrant-key
VECTOR_SIZE=1024
```

### OpenAI-compatible provider (OpenRouter)

```bash
EMBEDDING_PROVIDER=openai
OPENAI_API_KEY=sk-or-...
OPENAI_BASE_URL=https://openrouter.ai/api/v1
EMBEDDING_MODEL=text-embedding-3-small
VECTOR_SIZE=1024
```

### Variable resolution troubleshooting (Railway)

```mermaid
flowchart TD
    Start["Variable not resolving?"]

    Start --> Check1{"Using Railway<br/>template deploy?"}
    Check1 -->|Yes| Check2{"Variable shows<br/>literal $\{\{...\}\}?"}
    Check1 -->|No| UseHardcoded["Use hardcoded values<br/>NOT template syntax"]

    Check2 -->|Yes| Bug["Template bug<br/>Report to Railway"]
    Check2 -->|No| Working["Working correctly"]

    UseHardcoded --> SetVars["Set variables:<br/>FALKORDB_HOST=falkordb.railway.internal<br/>FALKORDB_PASSWORD=(copy from falkordb)"]

    SetVars --> Verify["Test connection:<br/>railway run redis-cli ping"]

    Bug --> Workaround["Workaround:<br/>Use hardcoded values"]
    Workaround --> SetVars
```

---

## Security Checklist

When deploying AutoMem to production, verify these security practices:

- Never commit `.env` files — add to `.gitignore`
- Use strong tokens — minimum 32 bytes of entropy for `AUTOMEM_API_TOKEN` and `ADMIN_API_TOKEN`
- Rotate secrets periodically — update tokens every 90 days
- Restrict `ADMIN_API_TOKEN` — use a separate, more restricted token for admin operations
- Enable FalkorDB authentication — always set `FALKORDB_PASSWORD` in production
- Use HTTPS for external services — Qdrant Cloud, OpenAI, Voyage endpoints must use TLS
- Validate environment on startup — review logs for configuration warnings
- Use Railway private networking — never expose FalkorDB publicly
- Never use query parameter auth (`?api_key=`) in production — tokens appear in server logs
