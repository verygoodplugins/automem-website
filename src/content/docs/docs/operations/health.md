---
title: Health Monitoring
description: Monitor AutoMem service health and detect drift.
sidebar:
  order: 1
---

:::note[Source files]
This page merges content from two source documents: the **Health and Analytics** API reference (`5.6-health-and-analytics`) covering endpoint details and response schemas, and the **Health Monitoring** operations guide (`8.1-health-monitoring`) covering the monitoring architecture, drift detection, deployment options, and alerting.
:::

This page covers AutoMem's health monitoring system, which continuously tracks the status of FalkorDB and Qdrant databases, detects data synchronization drift, and can automatically trigger recovery when data loss is detected. It also documents the monitoring and introspection endpoints that provide visibility into AutoMem's operational status, database connectivity, queue health, and memory statistics.

For backup strategies and disaster recovery procedures, see [Backup & Recovery](/docs/operations/backup/). For deployment configuration, see [Railway Deployment](/docs/deployment/railway/).

## Architecture Overview

AutoMem's health monitoring system operates at multiple levels to ensure data integrity and service availability.

### Health Monitoring Components

```mermaid
graph TB
    subgraph "Health Monitoring System"
        HealthEndpoint["/health Endpoint<br/>automem/api/health.py"]
        HealthMonitor["health_monitor.py<br/>Continuous Monitoring"]
        GHAWorkflow[".github/workflows/backup.yml<br/>Scheduled Checks"]
    end

    subgraph "Data Stores"
        FalkorDB["FalkorDB<br/>Graph Database<br/>Port 6379"]
        Qdrant["Qdrant<br/>Vector Database<br/>Port 6333"]
    end

    subgraph "Monitoring Outputs"
        Dashboard["Railway Dashboard<br/>Service Metrics"]
        Webhooks["Slack/Discord<br/>Alert Webhooks"]
        AutoRecovery["recover_from_qdrant.py<br/>Auto-Recovery Script"]
    end

    subgraph "External Tools"
        UptimeRobot["UptimeRobot<br/>External Monitoring"]
        Grafana["Grafana Cloud<br/>Observability"]
    end

    HealthEndpoint -->|"Check Status"| FalkorDB
    HealthEndpoint -->|"Check Status"| Qdrant

    HealthMonitor -->|"Poll /health"| HealthEndpoint
    HealthMonitor -->|"Count Memories"| FalkorDB
    HealthMonitor -->|"Count Vectors"| Qdrant
    HealthMonitor -->|"Calculate Drift"| DriftCheck{"Drift > 5%?"}

    GHAWorkflow -->|"Scheduled Check"| HealthEndpoint

    DriftCheck -->|"Warning"| Webhooks
    DriftCheck -->|"Critical > 50%"| Webhooks
    DriftCheck -->|"Critical + Auto-Recover,<br/>FalkorDB has fewer"| AutoRecovery

    HealthMonitor -->|"Metrics"| Dashboard

    UptimeRobot -->|"HTTP Checks"| HealthEndpoint
    Grafana -->|"Metrics Aggregation"| HealthEndpoint

    AutoRecovery -->|"Insert missing memories"| FalkorDB
    AutoRecovery -->|"Source Data"| Qdrant
```

## Health Endpoint

### `GET /health`

The health endpoint provides real-time service status, database connectivity checks, and enrichment pipeline metrics. This endpoint does **not** require authentication and is designed for automated health monitoring systems.

| Property | Value |
|---|---|
| **Path** | `/health` |
| **Method** | `GET` |
| **Authentication** | None (public endpoint) |
| **Response Type** | JSON |
| **Timeout** | 100 seconds for Railway's health check, set on the service |

#### Response Structure

```json
{
  "status": "healthy",
  "falkordb": "connected",
  "qdrant": "connected",
  "memory_count": 884,
  "vector_count": 884,
  "sync_status": "synced",
  "original_text_index": "ready",
  "vector_dimensions": {
    "configured": 1024,
    "effective": 1024,
    "collection": 1024,
    "mismatch": false
  },
  "graph": "memories",
  "timestamp": "2025-10-20T14:30:00Z",
  "enrichment": {
    "status": "running",
    "queue_depth": 2,
    "pending": 2,
    "inflight": 0,
    "processed": 1247,
    "failed": 0
  },
  "embedding": {
    "successes": 1251,
    "failures": 2,
    "retries": 2,
    "exhausted": 0,
    "skipped": 0,
    "last_error": null,
    "queue_depth": 0,
    "pending": 0,
    "inflight": 0
  }
}
```

#### Field Definitions

| Field | Type | Description |
|---|---|---|
| `status` | string | Overall health: `"healthy"` or `"degraded"` |
| `falkordb` | string | FalkorDB status: `"connected"` or `"disconnected"` |
| `qdrant` | string | Qdrant status: `"connected"` or `"disconnected"` |
| `memory_count` | integer\|null | Total memories in FalkorDB (null if query fails) |
| `vector_count` | integer\|null | Total points in Qdrant collection (null if unavailable) |
| `sync_status` | string | FalkorDB/Qdrant count comparison: `"synced"`, `"drift_detected"`, `"orphaned_vectors"`, or `"unknown"` |
| `mcp_url` | string, optional | [Public bridge address](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/api/health.py#L19-L55) from `AUTOMEM_MCP_URL` (v0.18.0 and later). Omitted unless a valid HTTPS address ending in `/mcp` is configured. This advertises the address without testing the bridge. |
| `original_text_index` | string | State of the original-text search index: `"ready"`, `"building"`, `"failed"`, `"unavailable"`, or `"unknown"` (from v0.17.0) |
| `vector_dimensions` | object | Configured, effective, and Qdrant collection vector dimensions (see below) |
| `enrichment` | object | Enrichment queue metrics (see below) |
| `embedding` | object | Embedding worker counters and queue sizes, from v0.17.0. See the [Health API](/docs/reference/api/health/#embedding-object-fields) |
| `graph` | string | FalkorDB graph name (`FALKORDB_GRAPH` env variable) |
| `timestamp` | string | ISO 8601 timestamp of health check |

#### Vector Dimension Fields

The `vector_dimensions` object helps detect mismatches between the configured embedding size and the active Qdrant collection:

| Field | Type | Description |
|---|---|---|
| `configured` | integer | `VECTOR_SIZE` from configuration |
| `effective` | integer\|null | Runtime effective vector size after provider/Qdrant initialization |
| `collection` | integer\|null | Vector size reported by the Qdrant collection |
| `mismatch` | boolean | `true` when a Qdrant collection dimension differs from `VECTOR_SIZE` after provider initialization |

#### Enrichment Queue Metrics

The `enrichment` object provides visibility into the background enrichment pipeline:

| Field | Type | Description |
|---|---|---|
| `status` | string | Worker state: `"running"` or `"stopped"` |
| `queue_depth` | integer | Current size reported by the enrichment queue; it does not equal `pending` + `inflight`, which are tracked separately |
| `pending` | integer | Jobs waiting to be processed |
| `inflight` | integer | Jobs currently being processed |
| `processed` | integer | Total jobs completed since service start |
| `failed` | integer | Failed enrichment attempts since service start; every failed attempt counts, including one that is retried |

#### Status Values

| Field | Possible Values | Meaning |
|---|---|---|
| `status` | `healthy`, `degraded` | Overall service status |
| `falkordb` | `connected`, `disconnected` | FalkorDB connection state |
| `qdrant` | `connected`, `disconnected` | Qdrant connection state (optional service) |
| `sync_status` | `synced`, `drift_detected`, `orphaned_vectors`, `unknown` | Count comparison between FalkorDB memories and Qdrant vectors |
| `original_text_index` | `ready`, `building`, `failed`, `unavailable`, `unknown` | `failed` and `unavailable` make `status` `degraded` |
| `enrichment.status` | `running`, `stopped` | Background enrichment worker state |

#### Health Check Flow

```mermaid
sequenceDiagram
    participant Client
    participant API as "app.py<br/>/health"
    participant Falkor as "FalkorDB<br/>get_memory_graph()"
    participant Qdrant as "Qdrant<br/>get_qdrant_client()"

    Client->>API: GET /health

    API->>Falkor: Test connection<br/>get_memory_graph()
    alt FalkorDB Available
        Falkor-->>API: graph handle
        API->>API: Set falkordb: connected
    else FalkorDB Unavailable
        Falkor-->>API: None
        API->>API: Set falkordb: disconnected
        API->>API: Set status: degraded
    end

    API->>Qdrant: Get client<br/>get_qdrant_client()
    alt Qdrant Available
        Qdrant-->>API: client
        API->>API: Set qdrant: connected
    else Qdrant Unavailable
        Qdrant-->>API: None
        API->>API: Set qdrant: disconnected<br/>and status: degraded
    end

    opt FalkorDB connected
        API->>Falkor: Count memories excluding configured types
        Falkor-->>API: count
    end

    API->>API: Check enrichment queue<br/>ServiceState.enrichment_queue

    API-->>Client: 200 OK<br/>{status, falkordb, qdrant,<br/>memory_count, sync_status,<br/>vector_dimensions, enrichment, embedding}
```

#### Example Requests

```bash
# Basic health check
curl https://your-project.up.railway.app/health

# With jq formatting
curl -s https://your-project.up.railway.app/health | jq .

# Check just the status field
curl -s https://your-project.up.railway.app/health | jq .status
```

#### Graceful Degradation

AutoMem continues operating even when components are unavailable:

- **Qdrant unavailable**: `status` becomes `"degraded"`, `qdrant` shows `"disconnected"`, vector fields are `null`/`unknown`
- **FalkorDB unavailable**: `status` becomes `"degraded"`, `falkordb` shows `"disconnected"`
- **Count drift**: `sync_status` becomes `"drift_detected"` or `"orphaned_vectors"`; missing vectors degrade the overall status
- **Original-text index failed**: `status` becomes `"degraded"`. Recall keeps working without that search channel
- **Enrichment worker stopped**: Service remains healthy but enrichment pipeline stops processing

#### Health Check Response Codes

| Status Code | Meaning | Action |
|---|---|---|
| `200` | Health handler returned a JSON body | Inspect the body `status`, database fields, `sync_status`, and `vector_dimensions` |
| `503` | `AUTOMEM_API_TOKEN` isn't set on the server (from v0.17.0) | Set the token and restart. See [Authentication](/docs/reference/authentication/#503-api-token-not-configured) |
| `500` | Health handler failed before returning JSON | Investigate application logs and service startup state |

#### Integration with Railway

Railway's health check configuration monitors the `/health` endpoint to determine service availability. The current handler reports degraded database and sync states in the JSON body, so external monitors should inspect `status`, `sync_status`, and `vector_dimensions` rather than relying only on HTTP status.

The health check is a setting on the Railway service, not a file in the repo. Railway doesn't run one until you set it:

| Setting | Value |
|---|---|
| **Healthcheck path** | `/health` |
| **Healthcheck timeout** | 100 seconds (Railway's default is 300) |

## Memory Analytics

### `GET /analyze`

The analyze endpoint provides comprehensive statistics about the memory graph, including type distributions, learned patterns and preferences, entity frequencies, temporal patterns, and confidence distributions.

| Property | Value |
|---|---|
| **Path** | `/analyze` |
| **Method** | `GET` |
| **Authentication** | Required (API token via Bearer, `X-API-Key`, or `api_key` query parameter) |
| **Response** | HTTP 200 with JSON analytics, or HTTP 401 if unauthorized |

#### Analytics Components

The current `/analyze` response has six result groups under `analytics`:

1. **`memory_types`**: Counts and average confidence grouped by memory type
2. **`patterns`**: High-confidence Pattern nodes (up to 10)
3. **`preferences`**: `PREFERS_OVER` relationships (up to 10)
4. **`temporal_insights`**: Hourly aggregates calculated from up to 100 timestamped memories
5. **`entity_frequency`**: Terms extracted from memory metadata
6. **`confidence_distribution`**: Confidence values grouped into low, medium, and high buckets

The temporal query is isolated: a temporal-query failure leaves `temporal_insights` empty. Other analytics failures return the endpoint's error response rather than partial placeholder values. See the current [analytics handler](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/recall.py#L3019-L3168).

#### Analytics Query Flow

```mermaid
sequenceDiagram
    participant Client
    participant API as "app.py<br/>/analyze"
    participant FalkorDB

    Client->>API: GET /analyze<br/>Authorization: Bearer TOKEN

    API->>API: Validate token

    API->>FalkorDB: Query memory types, patterns, and preferences
    FalkorDB-->>API: result groups

    API->>FalkorDB: Read up to 100 timestamped memories
    FalkorDB-->>API: temporal rows

    API->>FalkorDB: Read metadata and confidence values
    FalkorDB-->>API: entity and confidence rows

    API-->>Client: 200 OK {analytics object}
```

#### Example Requests

```bash
# Get memory analytics
curl -H "Authorization: Bearer YOUR_TOKEN" \
  https://your-project.up.railway.app/analyze

# Inspect the six result groups
curl -s -H "Authorization: Bearer YOUR_TOKEN" \
  https://your-project.up.railway.app/analyze | jq .analytics
```

#### Use Cases

| Use Case | Relevant Fields |
|---|---|
| Identify memory class imbalance | `memory_types` |
| Find frequently discussed projects/tools | `entity_frequency` |
| Assess memory quality | `confidence_distribution` |
| Understand activity patterns | `temporal_insights` |
| Inspect learned patterns | `patterns` |
| Inspect stored preferences | `preferences` |

`/analyze` does not report edge counts. For edge counts by relationship type, use `GET /graph/stats` (`totals.edges` and `by_relationship`). See the current [graph stats handler](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/graph.py#L366-L458).

## Startup Context Retrieval

### `GET /startup-recall`

The startup recall endpoint returns a fixed, curated context set suitable for initializing an AI agent.

| Property | Value |
|---|---|
| **Path** | `/startup-recall` |
| **Method** | `GET` |
| **Authentication** | Required (standard API token via Bearer, `X-API-Key`, or `api_key` query parameter) |
| **Query Parameters** | None |
| **Response** | HTTP 200 with `critical_lessons` and `system_rules`, or HTTP 503 if FalkorDB is unavailable |

#### Retrieval Strategy

The endpoint makes two fixed tag queries:

- `critical`, `lesson`, or `ai-assistant` memories, ordered by importance, up to 10 results
- `system` or `memory-recall` memories, up to 5 results

It does not fall back to a recent-memory query. See the current [startup recall handler](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/recall.py#L2960-L3017).

#### Integration with AI Agents

The startup recall endpoint is designed for AI agent initialization. An agent can call this endpoint at the start of a session to load relevant context before processing user requests.

```bash
# Retrieve startup context
curl -H "Authorization: Bearer YOUR_TOKEN" \
  https://your-project.up.railway.app/startup-recall | jq .
```

## Health Monitor Service

The `health_monitor.py` script provides continuous monitoring with drift detection, alerting, and optional auto-recovery.

### Monitoring Flow

```mermaid
sequenceDiagram
    participant HM as health_monitor.py
    participant API as Flask API /health
    participant FK as FalkorDB
    participant QD as Qdrant
    participant WH as Webhook<br/>(Slack/Discord)
    participant REC as recover_from_qdrant.py

    Note over HM: Check Interval<br/>(300s default)

    HM->>API: GET /health
    API-->>HM: {"status": "healthy", ...}

    HM->>FK: MATCH (m:Memory) RETURN count(m)
    FK-->>HM: falkor_count: 884

    HM->>QD: GET /collections/memories
    QD-->>HM: qdrant_count: 884

    HM->>HM: Calculate drift %<br/>|FK - QD| / max(QD, 1)

    alt Drift < 5%
        Note over HM: Normal - No action
    else Drift 5-50%
        HM->>WH: POST warning alert
        Note over WH: "Warning: 12% drift detected"
    else Drift > 50%
        HM->>WH: POST critical alert
        Note over WH: "Critical: 52% drift detected"

        alt Auto-Recover Enabled and FalkorDB has fewer
            HM->>REC: Execute recovery script
            REC->>QD: Read all vectors + payloads
            REC->>FK: Insert missing memories
            REC-->>HM: Recovery complete
            HM->>WH: POST success notification
        else Manual Mode
            Note over HM: Log critical event<br/>Wait for manual intervention
        end
    end
```

### Drift Detection

Drift percentage is calculated as:

```
drift_percent = |falkordb_count - qdrant_count| / max(qdrant_count, 1) * 100
```

The denominator is the Qdrant count, floored at 1 so an empty Qdrant collection does not divide by zero.

#### Drift Detection Architecture

```mermaid
graph LR
    subgraph "Monitoring Services"
        SyncWorker["Sync Worker Thread<br/>automem/sync/runtime_worker.py<br/>SYNC_CHECK_INTERVAL"]
        HealthMonitor["health_monitor.py<br/>scripts/<br/>External monitoring"]
        HealthEndpoint["/health endpoint<br/>automem/api/health.py<br/>Public access"]
    end

    subgraph "Data Stores"
        FalkorDB[("FalkorDB<br/>MATCH (m:Memory) RETURN count(m)")]
        Qdrant[("Qdrant<br/>client.count()")]
    end

    subgraph "Detection Thresholds"
        Normal["Normal Drift<br/>< 5%<br/>In-flight writes"]
        Warning["Warning Drift<br/>5% - 50%<br/>Failed writes"]
        Critical["Critical Drift<br/>> 50%<br/>Data loss event"]
    end

    subgraph "Response Actions"
        Log["Log Metrics<br/>sync_last_result"]
        Alert["Webhook Alert<br/>Slack/Discord"]
        AutoRecover["Auto Recovery<br/>recover_from_qdrant.py<br/>Optional"]
    end

    SyncWorker --> FalkorDB
    SyncWorker --> Qdrant
    HealthMonitor --> FalkorDB
    HealthMonitor --> Qdrant
    HealthEndpoint --> SyncWorker

    FalkorDB --> DriftCalc["Drift Calculation<br/>abs(falkor - qdrant) / max(qdrant, 1)"]
    Qdrant --> DriftCalc

    DriftCalc --> Normal
    DriftCalc --> Warning
    DriftCalc --> Critical

    Normal --> Log
    Warning --> Log
    Warning --> Alert
    Critical --> Alert
    Critical --> AutoRecover
```

#### Drift Thresholds

| Threshold | Percentage | Action | Meaning |
|---|---|---|---|
| **Normal** | < 5% | None | Acceptable in-flight writes |
| **Warning** | 5-50% | Alert webhook | Possible failed writes to one store |
| **Critical** | > 50% | Alert webhook + Optional auto-recovery when FalkorDB has fewer memories | Data loss event likely |

**Common Causes of Drift:**

- **Up to the warning threshold (5%)**: Normal — in-flight writes during health check
- **Above the warning threshold, up to the critical threshold (5-50%)**: Failed writes to one database during temporary outage
- **Above the critical threshold (> 50%)**: Critical data loss — one database was cleared/corrupted

#### Understanding Drift Thresholds

```mermaid
flowchart TD
    Monitor["Health Monitor<br/>health_monitor.py"]

    Monitor --> Count["Count memories:<br/>FalkorDB vs Qdrant"]

    Count --> Calc["Calculate drift %:<br/>abs(falkor - qdrant) / max(qdrant, 1) * 100"]

    Calc --> Check{"Drift level?"}

    Check -->|"< 5%"| Normal["Normal<br/>In-flight writes<br/>No action needed"]
    Check -->|"5-50%"| Alert["Warning<br/>--drift-threshold<br/>Investigation needed<br/>Webhook notification"]
    Check -->|"> 50%"| Critical["Critical<br/>--critical-threshold<br/>Data loss event<br/>Trigger recovery"]

    Alert --> Manual["Manual review:<br/>Check logs<br/>Verify writes"]
    Critical -->|"FalkorDB has fewer"| Auto["Auto-recovery (if enabled):<br/>recover_from_qdrant.py"]
    Critical -->|"Qdrant has fewer"| Repair["Alert only:<br/>POST /admin/sync"]
```

## Deployment Options

### Option 1: Railway Service (Recommended for Production)

Deploy as a dedicated Railway service for continuous monitoring.

**Start command for the health-monitor service:**

```bash
# Alert only (the safe default)
python scripts/health_monitor.py --interval 300

# Enable recovery explicitly when the deployment is ready for it
python scripts/health_monitor.py --auto-recover --interval 300
```

Configure the API URL and webhook in the service environment as needed; the monitor's cadence and recovery mode are controlled by `--interval` and `--auto-recover`.

**Pros:**
- Continuous monitoring 24/7
- Isolated from main service
- Railway restart policies apply
- Separate logging and metrics

**Cons:**
- Additional Railway service cost (~$2/month)
- Requires Pro plan resources

### Option 2: GitHub Actions (Recommended for Free Tier)

Use GitHub Actions for scheduled health checks without consuming Railway resources.

**Pros:**
- Free (2000 minutes/month on free tier)
- No Railway resource consumption
- GitHub Actions alerting built-in
- Simple to set up

**Cons:**
- No drift detection (only endpoint checks)
- No auto-recovery
- 5-minute minimum interval

### Option 3: Cron Job (Development/Testing)

Run periodic checks via Railway CLI or local cron.

**Pros:**
- No additional deployment complexity
- Direct access to recovery scripts
- Easy to test and debug

**Cons:**
- Requires active terminal/process
- No automatic restart on failure
- Not suitable for production

## Alerting Configuration

### Webhook Alert Format

Health monitor sends JSON payloads to configured webhooks. This example is a drift warning:

```json
{
  "level": "warning",
  "title": "Memory Count Drift Detected",
  "message": "FalkorDB and Qdrant are 12.3% out of sync",
  "details": {
    "falkordb_count": 877,
    "qdrant_count": 1000,
    "drift": 123,
    "drift_percent": 12.3
  },
  "timestamp": "2025-10-20T14:30:00.123456",
  "system": "AutoMem Health Monitor"
}
```

`level` is one of `info`, `warning`, or `critical`. Every alert carries the same six top-level keys (`level`, `title`, `message`, `details`, `timestamp`, and `system`). Alert-specific values, such as the drift figures, are nested under `details` and vary by alert. `timestamp` is a UTC ISO 8601 string without a timezone suffix. See the current [alert sender](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/scripts/health_monitor.py#L184-L217).

### Slack Integration

The monitor posts the JSON payload above unchanged. It does not add a `text` field, which Slack incoming webhooks expect. Point `HEALTH_MONITOR_WEBHOOK` (or `--webhook`) at a small relay that builds the Slack `text` from the alert's `title` and `message` and forwards it to your Slack webhook URL:

```
HEALTH_MONITOR_WEBHOOK=https://your-relay.example.com/health-alerts
```

The monitor does not check the response status, so a rejected post still logs `Alert sent to webhook`.

### Discord Integration

The payload is not in Discord's format either. Discord webhooks expect a `content` (or `embeds`) field, and the monitor sends neither. Use a relay that maps the alert to `content` before it reaches your Discord webhook URL (`https://discord.com/api/webhooks/...`).

### Custom Webhook Endpoint

Implement your own webhook receiver to handle health alerts by accepting POST requests with the JSON payload format above.

## Auto-Recovery

### Recovery Mechanism

When drift is critical (> 50% by default) and FalkorDB has fewer memories than Qdrant, the monitor can insert the missing memories from Qdrant. It never repairs a Qdrant that has fewer: it sends a critical alert, and you call [`POST /admin/sync`](/docs/reference/api/admin/).

:::caution[Warning]
Auto-recovery restores memories, not the relationships between them. It can also bring back a deleted memory [whose point stayed in Qdrant](/docs/operations/backup/#method-1-qdrant-based-recovery). If you have a FalkorDB backup, [restore that instead](/docs/operations/backup/#method-2-backup-file-restoration) with `restore_from_backup.py --falkordb-only`. Before v0.17.0 the recovery script cleared the graph first and also ran when Qdrant had fewer, so don't turn auto-recovery on with an older version.
:::

### Enabling Auto-Recovery

**Enable via command line:**

```bash
python scripts/health_monitor.py --auto-recover
```

### Recovery Process

The recovery script performs these steps:

1. **Read every payload from Qdrant.** Nothing is written yet
2. **Check every payload.** If one is invalid or the collection is empty, it stops and leaves the graph unchanged
3. **Insert the missing memories.** Memories already in the graph stay as they are
4. **Print the result.** `Confirmed: N; failed: M`, with a nonzero exit code if any failed

For detailed recovery procedures, see [Backup & Recovery](/docs/operations/backup/).

## Configuration Reference

### Monitor Command Options

| Option | Default | Description |
|---|---|---|
| `--interval` | `300` | Seconds between health checks |
| `--auto-recover` | disabled | Enable automatic recovery |
| `--webhook URL` | none | URL that receives the JSON alert payload (see [Alerting Configuration](#alerting-configuration)) |
| `--drift-threshold` | `5` | Warning threshold (percentage) |
| `--critical-threshold` | `50` | Critical threshold for recovery (percentage) |

From v0.17.0 a threshold flag wins over its environment variable (`HEALTH_MONITOR_DRIFT_THRESHOLD`, `HEALTH_MONITOR_CRITICAL_THRESHOLD`), which wins over the default. Older versions ignore the two variables, so set the thresholds with the flags there.

## Monitoring Best Practices

### Recommended Schedules

**Personal Use:**
- Health checks: Every 5 minutes (alert-only)
- Drift monitoring: Every 10 minutes
- Auto-recovery: Disabled (manual trigger)

**Team Use:**
- Health checks: Every 2 minutes
- Drift monitoring: Every 5 minutes
- Auto-recovery: Enabled (>50% drift)

**Production Use:**
- Health checks: Every 30 seconds
- Drift monitoring: Every 1 minute
- Auto-recovery: Enabled (>50% drift) with immediate alerting

### Monitoring Stack Integration

**Railway + GitHub Actions (Free Tier):**
- GitHub Actions for scheduled `/health` endpoint checks
- UptimeRobot for external HTTP monitoring (free tier, 5-minute checks)

**Railway Pro (Production):**
- Dedicated health-monitor Railway service
- Slack/Discord webhook alerts
- Optional Grafana Cloud integration

## Cost Analysis

| Configuration | Monthly Cost | Services |
|---|---|---|
| **Basic** | ~$15 | Memory service + FalkorDB (no monitoring) |
| **Standard** | ~$18 | + Health monitor service (alert-only) |
| **Production** | ~$20 | + Health monitor (auto-recovery) + Backup service |

| Configuration | Cost | Trade-offs |
|---|---|---|
| **Railway + GitHub Actions** | ~$15/month | Free health checks, but no drift detection |
| **Railway + UptimeRobot** | ~$15/month | Free HTTP monitoring, but no database checks |
| **Railway Pro + Grafana** | ~$15/month | Advanced metrics, but requires configuration |

## Troubleshooting

### Problem: Health Monitor Shows High Drift

**Symptoms:**

```
⚠️ Warning: 13.6% drift detected
FalkorDB: 884 memories
Qdrant: 778 vectors
```

**Solutions:**

1. **< 5% drift**: Normal — in-flight writes during check
2. **5-50% drift**: Possible failed writes — check logs for errors
3. **> 50% drift, FalkorDB has fewer**: Restore a FalkorDB backup if you have one. Otherwise run the recovery script:
   ```bash
   python scripts/recover_from_qdrant.py
   ```
4. **Qdrant has fewer**: Call `POST /admin/sync` to create the missing vectors. It answers when it has finished, so allow a long client timeout and check `failed` in the response

### Problem: Health Endpoint Reports Degraded

**Causes:**
- FalkorDB connection failed
- Qdrant connection failed (if configured)
- Qdrant has fewer memories than FalkorDB
- `original_text_index` is `failed` or `unavailable` (from v0.17.0)
- Service still starting up

**Solutions:**
- Check FalkorDB container is running: `docker ps | grep falkordb`
- Verify FalkorDB environment variables: `FALKORDB_HOST`, `FALKORDB_PORT`, `FALKORDB_PASSWORD`
- Inspect `sync_status` and `vector_dimensions` in `/health`
- Wait 30-60 seconds if service was just deployed

### Problem: Auto-Recovery Not Triggering

**Symptoms:**
- Critical drift detected
- Alert sent to webhook
- But recovery script not running

**Solutions:**
- Start the monitor with `--auto-recover`
- Check which side has fewer memories. From v0.17.0 the monitor recovers only when FalkorDB does
- Check that `scripts/recover_from_qdrant.py` is accessible
- Review health monitor logs for permission errors

## Structured Logging

None of the three monitoring endpoints logs a structured event on a successful request:

- `/health`: no endpoint-specific logging
- `/analyze`: logs only a failure, as an error message
- `/startup-recall`: logs only a failure, as an error message

Structured `extra={}` events such as `recall_complete` (`GET /recall`) and `memory_stored` (`POST /memory`) do carry machine-parseable fields. From v0.17.0 the server prints them as JSON at the end of the log line. Older versions print only the message. See [Performance Tuning](/docs/operations/performance/) for the logging fields and how to parse them.
