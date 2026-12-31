---
title: Health & Analytics
description: Monitor AutoMem service health and analytics.
sidebar:
  order: 6
---

:::note[Source files]
- [automem/api/health.py](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/api/health.py) — `/health` endpoint
- [automem/api/recall.py](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/api/recall.py) — `/analyze` and `/startup-recall` endpoints
- [app.py](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/app.py) — Thin bootstrap; `@app.before_request` delegates to `require_api_token()`
- [automem/api/auth_helpers.py](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/api/auth_helpers.py) — Token validation and `/health` auth exemption
- [automem/runtime_environment.py](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/runtime_environment.py) — Process logging configuration
- [scripts/health_monitor.py](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/scripts/health_monitor.py#L40-L365) - Polling health monitor, drift thresholds, and alerts
:::

AutoMem provides three monitoring and introspection endpoints that give visibility into service health, database connectivity, enrichment queue state, and memory graph statistics. These endpoints are essential for deployment monitoring, debugging, and understanding the characteristics of stored memories.

For administrative operations like reprocessing, see [Admin Operations](/docs/reference/api/admin/). For memory operations, see [Memory Operations](/docs/reference/api/memory-operations/).

---

## Overview

| Endpoint | Authentication | Purpose |
|----------|---------------|---------|
| `GET /health` | None | Service health check with database connectivity and queue status |
| `GET /analyze` | API Token | Comprehensive memory graph statistics and patterns |
| `GET /startup-recall` | API Token | Retrieve high-importance memories for initialization context |

---

## GET /health

The health endpoint provides real-time service status, database connectivity checks, and enrichment pipeline metrics. This endpoint does **not** require authentication and is designed for automated health monitoring systems.

**Authentication:** None required

**Response:** JSON with HTTP 200, including when the status is `"degraded"`. From v0.17.0 it returns HTTP 503 with "API token not configured" while `AUTOMEM_API_TOKEN` is unset on the server.

### Health Check Flow

```mermaid
sequenceDiagram
    participant Client
    participant Flask as "Flask API<br/>/health"
    participant FalkorDB
    participant Qdrant
    participant EnrichmentQ as "Enrichment Queue"

    Client->>Flask: GET /health

    Flask->>FalkorDB: Get configured graph client
    alt FalkorDB client available
        FalkorDB-->>Flask: connected
        Note over Flask: status.falkordb = "connected"
    else Client unavailable
        Note over Flask: status.falkordb = "disconnected"<br/>status.status = "degraded"
    end

    Flask->>Qdrant: Get configured Qdrant client
    alt Qdrant client available
        Qdrant-->>Flask: connected
        Note over Flask: status.qdrant = "connected"
    else Client unavailable
        Note over Flask: status.qdrant = "disconnected"<br/>status.status = "degraded"
    end

    Flask->>FalkorDB: Count memories
    Flask->>Qdrant: Count vectors
    Note over Flask: vector count below memory count<br/>sets sync_status = "drift_detected"<br/>and status = "degraded"

    Flask->>EnrichmentQ: qsize()
    EnrichmentQ-->>Flask: queue_depth

    Flask-->>Client: HTTP 200 + JSON status
```

### Response Schema

```json
{
  "status": "healthy",
  "falkordb": "connected",
  "qdrant": "connected",
  "memory_count": 1247,
  "vector_count": 1247,
  "sync_status": "synced",
  "original_text_index": "ready",
  "vector_dimensions": {
    "configured": 1024,
    "effective": 1024,
    "collection": 1024,
    "mismatch": false
  },
  "enrichment": {
    "status": "running",
    "queue_depth": 3,
    "pending": 2,
    "inflight": 1,
    "processed": 5823,
    "failed": 4
  },
  "embedding": {
    "successes": 1247,
    "failures": 2,
    "retries": 2,
    "exhausted": 0,
    "skipped": 0,
    "last_error": null,
    "queue_depth": 0,
    "pending": 0,
    "inflight": 0
  },
  "graph": "automem",
  "timestamp": "2025-01-15T10:30:00Z",
  "mcp_url": "https://your-mcp-bridge.up.railway.app/mcp"
}
```

### Top-Level Field Definitions

| Field | Type | Description |
|-------|------|-------------|
| `status` | string | Overall health: `"healthy"` or `"degraded"` (degraded when FalkorDB or Qdrant is unavailable, or when `sync_status` is `"drift_detected"`, or when `original_text_index` is `"failed"` or `"unavailable"`) |
| `falkordb` | string | FalkorDB status: `"connected"` or `"disconnected"` |
| `qdrant` | string | Qdrant status: `"connected"` or `"disconnected"` |
| `memory_count` | integer \| null | User-facing memories in FalkorDB, excluding `RECALL_EXCLUDED_TYPES` (default `MetaPattern`; null if query fails) |
| `vector_count` | integer \| null | Vector-sync-eligible points in Qdrant, excluding the same types (null if unavailable) |
| `sync_status` | string | Drift status between FalkorDB and Qdrant: `"synced"`, `"drift_detected"`, `"orphaned_vectors"`, or `"unknown"` |
| `original_text_index` | string | State of the FalkorDB index behind original-text search: `"ready"`, `"building"`, `"failed"`, `"unavailable"`, or `"unknown"` (from v0.17.0) |
| `vector_dimensions` | object | Embedding dimension info: `configured` (from `VECTOR_SIZE`), `effective` (dimension in use, which can follow an existing collection when autodetection is enabled), `collection` (Qdrant collection size), `mismatch` (boolean: `true` when `collection` differs from `configured`; `false` when Qdrant is unavailable; it does not change `status`) |
| `enrichment` | object | Enrichment queue metrics (see below) |
| `embedding` | object | Embedding worker metrics (see below), from v0.17.0 |
| `graph` | string | FalkorDB graph name (`FALKORDB_GRAPH` env variable) |
| `timestamp` | string | ISO 8601 timestamp of health check |
| `mcp_url` | string | Public URL of the MCP bridge (e.g. `https://your-mcp-bridge.up.railway.app/mcp`). Present only when `AUTOMEM_MCP_URL` is set to a usable value on the server. The field is absent when the variable is unset or invalid. See [Environment Variables — MCP Bridge Address](/docs/reference/configuration/#mcp-bridge-address) |

### Enrichment Object Fields

The `enrichment` object provides visibility into the background enrichment pipeline:

| Field | Type | Description |
|-------|------|-------------|
| `status` | string | Worker state: `"running"` or `"stopped"` |
| `queue_depth` | integer | Current size reported by the enrichment queue; it does not equal `pending` + `inflight`, which are tracked separately |
| `pending` | integer | Jobs waiting to be processed |
| `inflight` | integer | Jobs currently being processed |
| `processed` | integer | Total jobs completed since service start |
| `failed` | integer | Failed attempts since service start, including ones that were retried |

### Embedding Object Fields

From v0.17.0 the `embedding` object reports on the background embedding worker. The counters start at zero when the process starts:

| Field | Type | Description |
|-------|------|-------------|
| `successes` | integer | Memories embedded and stored in Qdrant |
| `failures` | integer | Failed attempts, including ones that were retried |
| `retries` | integer | Memories tried again after a failure |
| `exhausted` | integer | Memories that used up `EMBEDDING_MAX_ATTEMPTS` |
| `skipped` | integer | Memories deleted before their vector was stored |
| `last_error` | string \| null | Text of the last error |
| `queue_depth` | integer | Jobs in the queue |
| `pending` | integer | Memories waiting for the worker |
| `inflight` | integer | Memories being embedded, including ones waiting for a retry |

If `exhausted` goes up, check `last_error`. The sync worker queues memories with no vector again on its next check, or call [`POST /admin/sync`](/docs/reference/api/admin/).

### Example Request

```bash
curl https://your-automem-instance/health
```

### Graceful Degradation

AutoMem continues operating even when some components are unavailable:

| Component Failure | `status` field | HTTP code | Behavior |
|-------------------|---------------|-----------|---------|
| Qdrant unavailable | `"degraded"` | 200 | `qdrant` shows `"disconnected"`, vector search disabled |
| FalkorDB unavailable | `"degraded"` | 200 | All memory operations fail |
| Vector count below memory count | `"degraded"` | 200 | `sync_status` is `"drift_detected"` |
| Original-text index failed or unavailable | `"degraded"` | 200 | Recall works without original-text search |
| Enrichment worker stopped | `"healthy"` | 200 | Service runs but enrichment pipeline stops |

:::tip[Drift detection]
Compare `memory_count` (FalkorDB) against `vector_count` (Qdrant) to detect database drift. A significant difference indicates that some memories are missing their vector embeddings and may need `/admin/sync`. The `sync_status` field summarizes this automatically.
:::

---

## GET /analyze

The analyze endpoint provides comprehensive statistics about the memory graph, including type distributions, entity frequencies, temporal patterns, and preference relationships. Useful for understanding memory characteristics and identifying patterns in stored data.

**Authentication:** Required (`Authorization: Bearer <token>`, `X-API-Key: <token>`, or `?api_key=<token>`)

**Response:** HTTP 200 with JSON analytics, HTTP 401 if unauthorized, HTTP 503 if FalkorDB is unavailable, or HTTP 500 with `{"error": "Analyze failed", "details": "<exception message>"}` if an analytics query fails.

### Analytics Query Flow

```mermaid
graph TB
    Client[/"GET /analyze<br/>(with API token)"/]
    Auth["require_api_token()<br/>Validate token"]
    Connect["get_memory_graph()<br/>FalkorDB connection"]

    subgraph "Cypher Queries"
        Q1["Query 1:<br/>Memory types"]
        Q2["Query 2:<br/>High-confidence patterns"]
        Q3["Query 3:<br/>Preference relationships"]
        Q4["Query 4:<br/>Temporal activity"]
        Q5["Query 5:<br/>Entity frequency"]
        Q6["Query 6:<br/>Confidence distribution"]
    end

    Aggregate["Aggregate results<br/>into JSON response"]
    Response[/"HTTP 200 + JSON"/]

    Client-->Auth
    Auth-->|Authorized|Connect
    Auth-->|Unauthorized|Abort401["HTTP 401"]
    Connect-->|Connected|Q1
    Connect-->|Failed|Abort503["HTTP 503"]

    Q1-->Q2
    Q2-->Q3
    Q3-->Q4
    Q4-->Q5
    Q5-->Q6
    Q6-->Aggregate
    Aggregate-->Response
```

### Analytics Components

The `/analyze` endpoint executes 6 Cypher queries against FalkorDB:

| # | Component | Cypher | Returns |
|---|-----------|--------|---------|
| 1 | Memory Types | `MATCH (m:Memory) WHERE m.type IS NOT NULL RETURN m.type, COUNT(m) as count, AVG(m.confidence) as avg_confidence ORDER BY count DESC` | `{type: {count, average_confidence}}` map |
| 2 | High-Confidence Patterns | `MATCH (p:Pattern) WHERE p.confidence > 0.6 RETURN p.type, p.content, p.confidence, p.observations ORDER BY p.confidence DESC LIMIT 10` | Top 10 pattern objects |
| 3 | Preference Relationships | `MATCH (m1:Memory)-[r:PREFERS_OVER]->(m2:Memory) RETURN m1.content, m2.content, r.context, r.strength ORDER BY r.strength DESC LIMIT 10` | Top 10 preference pairs |
| 4 | Temporal Activity | `MATCH (m:Memory) WHERE m.timestamp IS NOT NULL RETURN m.timestamp, m.importance LIMIT 100` | Aggregated into `hour_HH: {count, avg_importance}` |
| 5 | Entity Frequency | `MATCH (m:Memory) WHERE m.metadata IS NOT NULL RETURN m.metadata LIMIT 200` | Extracts `entities`/`keywords`/`topics` from metadata JSON; top 50 by count |
| 6 | Confidence Distribution | `MATCH (m:Memory) WHERE m.confidence IS NOT NULL RETURN m.confidence LIMIT 500` | Buckets: `low` (< 0.4), `medium` (0.4–0.7), `high` (≥ 0.7) |

The temporal activity query is guarded separately and may fail without aborting the whole response. The other analytics queries run inside the endpoint's main error handler; if one of them fails, the endpoint returns HTTP 500 with an error JSON response.

### Response Schema

```json
{
  "status": "success",
  "analytics": {
    "memory_types": {
      "Decision": {"count": 312, "average_confidence": 0.851},
      "Pattern": {"count": 289, "average_confidence": 0.803}
    },
    "patterns": [
      {"type": "workflow", "description": "User iterates on code before committing", "confidence": 0.9, "observations": 12}
    ],
    "preferences": [
      {"prefers": "TypeScript", "over": "JavaScript", "context": "new projects", "strength": 0.95}
    ],
    "temporal_insights": {
      "hour_09": {"count": 145, "avg_importance": 0.72},
      "hour_14": {"count": 134, "avg_importance": 0.65}
    },
    "entity_frequency": {"python": 87, "fastapi": 54},
    "confidence_distribution": {"low": 23, "medium": 187, "high": 1037}
  },
  "elapsed_ms": 0
}
```

The top-level `elapsed_ms` field is a hardcoded `0`, not a timing measurement. The handler does not time the request, so don't use this field to track `/analyze` latency.

### Example Requests

```bash
# Basic analytics
curl "https://your-automem-instance/analyze" \
  -H "Authorization: Bearer YOUR_API_TOKEN"

# With custom API key header
curl "https://your-automem-instance/analyze" \
  -H "X-API-Key: YOUR_API_TOKEN"
```

### Use Cases

| Use Case | Relevant Fields |
|----------|-----------------|
| Identify memory class imbalance | `memory_types` |
| Find frequently discussed projects or tools | `entity_frequency` |
| Review learned recurring patterns | `patterns` |
| Inspect explicit preference relationships | `preferences` |
| Assess overall memory quality | `confidence_distribution` |
| Understand when memories are most created | `temporal_insights` |

---

## GET /startup-recall

The startup recall endpoint returns a curated set of memories suitable for initializing AI agent context at session start. It prioritizes high-importance memories and falls back to recent memories to ensure the agent always has relevant context.

**Authentication:** Required (`Authorization: Bearer <token>`, `X-API-Key: <token>`, or `?api_key=<token>`)

**Query Parameters:** None

**Response:** HTTP 200 with JSON memory list, HTTP 401 if unauthorized, HTTP 503 if FalkorDB is unavailable, or HTTP 500 with `{"error": "Startup recall failed", "details": "<exception message>"}` if a query fails.

### Startup Recall Flow

```mermaid
sequenceDiagram
    participant Client
    participant Flask as "Flask API<br/>/startup-recall"
    participant FalkorDB

    Client->>Flask: GET /startup-recall

    Flask->>FalkorDB: MATCH (m:Memory)<br/>WHERE 'critical' IN m.tags<br/>OR 'lesson' IN m.tags<br/>OR 'ai-assistant' IN m.tags<br/>ORDER BY m.importance DESC LIMIT 10
    FalkorDB-->>Flask: critical_lessons (up to 10)

    Flask->>FalkorDB: MATCH (m:Memory)<br/>WHERE 'system' IN m.tags<br/>OR 'memory-recall' IN m.tags<br/>LIMIT 5
    FalkorDB-->>Flask: system_rules (up to 5)

    Flask-->>Client: HTTP 200 + JSON<br/>{status, critical_lessons, system_rules,<br/>lesson_count, has_critical, summary}
```

### Retrieval Strategy

The endpoint runs two sequential Cypher queries:

**Phase 1: Critical / Lesson Memories**

```cypher
MATCH (m:Memory)
WHERE 'critical' IN m.tags OR 'lesson' IN m.tags OR 'ai-assistant' IN m.tags
RETURN m.id, m.content, m.tags, m.importance, m.type, m.metadata
ORDER BY m.importance DESC
LIMIT 10
```

Returns memories tagged as critical lessons or AI-assistant instructions, ordered by importance.

**Phase 2: System Rules**

```cypher
MATCH (m:Memory)
WHERE 'system' IN m.tags OR 'memory-recall' IN m.tags
RETURN m.id, m.content, m.tags
LIMIT 5
```

Returns system-level rules and memory-recall directives.

### Response Schema

```json
{
  "status": "success",
  "critical_lessons": [
    {
      "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
      "content": "User prefers TypeScript over JavaScript for new projects",
      "tags": ["preference", "language:typescript", "critical"],
      "importance": 0.9,
      "type": "Preference",
      "metadata": {}
    }
  ],
  "system_rules": [
    {
      "id": "b2c3d4e5-f6a7-8901-bcde-f12345678901",
      "content": "Always respond in English",
      "tags": ["system"]
    }
  ],
  "lesson_count": 1,
  "has_critical": true,
  "summary": "Recalled 1 lesson(s) and 1 system rule(s)"
}
```

### Example Request

```bash
curl https://your-automem-instance/startup-recall \
  -H "Authorization: Bearer YOUR_API_TOKEN"
```

### Integration with AI Agents

The startup recall endpoint is designed for session initialization. A typical MCP client uses it at startup to load context into the agent's working memory:

```python
# At session start, load context memories
response = requests.get(
    f"{AUTOMEM_URL}/startup-recall",
    headers={"Authorization": f"Bearer {AUTOMEM_API_TOKEN}"},
)
data = response.json()
lessons = data["critical_lessons"]   # high-importance / tagged 'critical'/'lesson'
system_rules = data["system_rules"]  # tagged 'system'/'memory-recall'

# Inject into system prompt
context_block = "\n".join([f"- {m['content']}" for m in lessons + system_rules])
system_prompt = f"Known context:\n{context_block}\n\n{base_prompt}"
```

:::tip[Startup recall vs. recall_memory]
Use `/startup-recall` for passive context loading at session start. Use `/recall` (or the `recall_memory` MCP tool) for active retrieval when answering specific questions. Startup recall selects by importance, not relevance to any particular query.
:::

---

## Monitoring Integration

### Health Monitoring Service

```mermaid
graph LR
    subgraph "Health Monitoring Flow"
        Monitor["Health Monitor Service<br/>(Python script)"]
        Health["/health endpoint"]
        FalkorDB[("FalkorDB<br/>graph database")]
        Qdrant[("Qdrant<br/>vector database")]
        EnrichQ["Enrichment Queue"]
        Alert["Alert System<br/>(Log/Webhook)"]
    end

    Monitor-->|"Poll every 5min"|Health
    Health-->|"Count query"|FalkorDB
    Health-->|"Get collection"|Qdrant
    Health-->|"Queue status"|EnrichQ
    Health-->|"Return metrics"|Monitor
    Monitor-->|"Direct count query"|FalkorDB
    Monitor-->|"Direct collection query"|Qdrant
    Monitor-->|"If FalkorDB vs Qdrant count drift > 5%"|Alert
```

For production deployments, the health monitor script (`scripts/health_monitor.py`) polls on an interval and takes action on anomalies:

- Runs a check every 300 seconds (5 minutes) by default; change it with `--interval`
- Calls `/health` and logs whether it answered HTTP 200. It does not read `status`, so a `"degraded"` response does not raise an alert
- Queries FalkorDB and Qdrant directly and compares their own counts, not the `memory_count` and `vector_count` fields from `/health`. Drift is the absolute count difference as a percentage of the Qdrant count
- Sends a warning alert if drift exceeds 5% (`--drift-threshold`)
- Sends a critical alert if drift exceeds 50% (`--critical-threshold`). With `--auto-recover`, if FalkorDB has fewer memories than Qdrant, it then runs `scripts/recover_from_qdrant.py`; without that flag it only alerts and asks for a manual recovery. When Qdrant has fewer, it only alerts
- Alerts are written to the log and posted to the webhook set with `--webhook` or `HEALTH_MONITOR_WEBHOOK`

### Structured Logging

At the current source baseline, process logging is configured at `INFO` and written to stdout. The `/health` handler returns its JSON response without adding endpoint-specific logs, so do not assume logs from other API routes describe each health check.

### Alert Thresholds

| Condition | Recommended Alert |
|-----------|------------------|
| `status: "degraded"` with `falkordb` or `qdrant` showing `"disconnected"` | Immediate page — FalkorDB or Qdrant unavailable |
| `qdrant` shows `"disconnected"` | Warning — vector search degraded |
| `memory_count` vs `vector_count` drift > 5% | Warning — if `vector_count` is the lower one, run `/admin/sync`. `/health` itself reports `status: "degraded"` (with `sync_status: "drift_detected"`) as soon as `vector_count` is below `memory_count`, with no 5% tolerance |
| `enrichment.status: "stopped"` | Warning — enrichment stopped, restart service |
| `enrichment.failed` count growing | Investigation — check application logs |

See [Operations / Health](/docs/operations/health/) for complete monitoring and recovery procedures.
