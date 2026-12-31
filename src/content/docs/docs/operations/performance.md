---
title: Performance Tuning
description: Optimize AutoMem performance.
sidebar:
  order: 3
---

:::note[Source files]
This page is based on [`automem/`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/) module paths, [`app.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/app.py), [`automem/embedding/runtime_pipeline.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/embedding/runtime_pipeline.py), [`consolidation.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py), and [`automem/api/recall.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/recall.py).
:::

This page describes AutoMem's performance optimization strategies, including embedding batching, relationship count caching, query time tracking, and structured logging. For operational monitoring strategies, see [Health Monitoring](/docs/operations/health/).

## Overview

AutoMem implements performance optimizations in four key areas:

```mermaid
graph TB
    subgraph "Optimization 1: Embedding Batching"
        EmbedRequest["Memory POST requests<br/>automem/api/memory.py:/memory"]
        EmbedQueue["embedding_queue<br/>ServiceState.embedding_queue"]
        BatchCollect["Batch Collection<br/>Size: EMBEDDING_BATCH_SIZE=20<br/>Timeout: EMBEDDING_BATCH_TIMEOUT_SECONDS=2.0"]
        BatchProcess["process_embedding_batch()<br/>Up to 20 items by default"]

        EmbedRequest --> EmbedQueue
        EmbedQueue --> BatchCollect
        BatchCollect --> BatchProcess
    end

    subgraph "Optimization 2: LRU Caching"
        ConsolRequest["Consolidation cycles<br/>Decay/Creative/Cluster"]
        CacheImpl["_get_relationship_count_cached_impl()<br/>@lru_cache(maxsize=10000)"]
        CacheKey["Cache key: memory_id + hour_timestamp<br/>Automatic hourly invalidation"]

        ConsolRequest --> CacheImpl
        CacheImpl --> CacheKey
    end

    subgraph "Optimization 3: Async Processing"
        MemoryPOST["/memory endpoint<br/>automem/api/memory.py"]
        SyncWrite["FalkorDB write<br/>Immediate, blocking"]
        AsyncEmbed["Embedding generation<br/>Queued for background"]
        AsyncEnrich["Enrichment<br/>Queued for background"]
        Return["Return 201 Created"]

        MemoryPOST --> SyncWrite
        MemoryPOST --> AsyncEmbed
        MemoryPOST --> AsyncEnrich
        SyncWrite --> Return
    end

    subgraph "Optimization 4: Structured Logging"
        APIRequest["API Request"]
        PerfCounters["time.perf_counter()<br/>Start/End timestamps"]
        StructuredLog["logger.info()<br/>extra={'latency_ms': ..., 'results': ...}"]
        QueryTimeField["Response JSON<br/>query_time_ms field"]

        APIRequest --> PerfCounters
        PerfCounters --> StructuredLog
        PerfCounters --> QueryTimeField
    end
```

---

## Embedding Batching

### Problem Statement

Sending one request per memory adds overhead during imports. When a provider supports batching, grouping requests can reduce that overhead. A single memory may wait longer for its embedding to become searchable.

### Implementation

The embedding worker collects queued memories and sends them to the [configured provider](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/embedding/runtime_helpers.py#L95-L132). The number of network requests depends on how that provider handles a batch.

The worker uses a timeout-based accumulation strategy:

1. Pop item from `embedding_queue`
2. Add to `batch` list
3. Check if `len(batch) >= EMBEDDING_BATCH_SIZE`. The batch deadline is not checked after a successful `get()`
4. If the batch is full, call `process_embedding_batch()`
5. Otherwise keep blocking on the queue until the batch deadline. The worker calls `get()` with the time remaining until that deadline (minimum 0.1s) and flushes any partial batch when the call times out. It does not poll on a sleep interval: the worker sleeps 1s only while the queue is not initialized or after an unexpected error in the loop

### Key Functions

| Function | Purpose | Location |
|---|---|---|
| `embedding_worker()` | Main worker loop with batch accumulation | [`automem/embedding/runtime_pipeline.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/embedding/runtime_pipeline.py#L48) |
| `process_embedding_batch()` | Processes accumulated batch | [`automem/embedding/runtime_pipeline.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/embedding/runtime_pipeline.py#L97) |
| `store_embedding_in_qdrant()` | Stores single embedding in Qdrant | [`automem/embedding/runtime_pipeline.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/embedding/runtime_pipeline.py#L181) |

### Configuration Parameters

| Variable | Default | Suggested range | Description | Tuning Guidance |
|---|---|---|---|---|
| `EMBEDDING_BATCH_SIZE` | 20 | 1-2048 | Maximum items per batch | High-volume: 50-100; Low-latency: 10 |
| `EMBEDDING_BATCH_TIMEOUT_SECONDS` | 2.0 | 0.1-60.0 | Queue timeout for partial batches | Cost-optimized: 5-10s; Low-latency: 1s |

These two batching variables are read in [`app.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/app.py#L231-L232) and passed into `embedding_worker()`. The consolidation timing variables later in this page come from `automem/config.py`.

### Performance Impact

For 1,000 queued memories with a batch size of 20, 50 full batches would replace 1,000 single-item requests if the provider sends one request per batch. Partial batches and retries increase the request count. If the provider charges by input tokens, batching the same text does not reduce the token count.

---

## Relationship Count Caching

### Problem Statement

During consolidation, `calculate_relevance_score()` queries the graph for relationship counts to determine memory preservation weight. With 10,000 memories, each task that scores them all runs 10,000 count queries. A `full` run can score every memory twice, once for decay and once for forget.

### Implementation

An LRU cache with hourly invalidation lets a second scoring in the same run reuse the counts from the first.

The cache uses `functools.lru_cache` with a clever hour-based key for automatic invalidation. The wrapper function generates an `hour_key` based on the current timestamp truncated to the hour, and combines it with the `memory_id` to form the cache key.

The `hour_key` approach provides a balance between:

- **Freshness**: Every run starts without saved counts, and counts expire after an hour within a run
- **Performance**: No repeat count queries when a run scores the same memories twice, up to 10,000 memories
- **Simplicity**: No manual cache clearing required

### Cache Key Strategy

| Component | Purpose | Invalidation |
|---|---|---|
| `memory_id` | Unique identifier | Per-memory granularity |
| `hour_key` | Timestamp bucket | Automatic hourly refresh |
| LRU policy | Memory management | Evicts least-used entries |

### Performance Impact

| Metric | Before | After | Improvement |
|---|---|---|---|
| Count queries, daily decay pass (10k memories) | 10,000 | 10,000 | None |
| Count queries, `full` run, best case (10k memories, none archived) | 20,000 | 10,000 | 50% decrease |

The daily pass doesn't get faster because it scores each memory once and starts without any saved counts. Above 10,000 memories, a `full` run saves little or nothing, because counts are dropped before they're needed again. For measured times, see [Decay Timing](/docs/core-concepts/consolidation/#decay-timing).

### Cache Performance

| Metric | Value | Notes |
|---|---|---|
| LRU cache max size | 10,000 entries | Sufficient for 10k memories |
| Cache hit rate (daily decay pass) | 0% | Each memory is scored once per pass |
| Cache lifetime | One run | Counts also expire hourly via `hour_key` |
| Memory overhead | ~1-2 MB | Negligible for typical usage |

---

## Query Time Tracking

Selected API endpoints track query execution time using `time.perf_counter()` and include it in responses. The table below lists the current response fields; `/health` is intentionally a lightweight status endpoint and does not include a query-time field.

### Endpoints with Query Time Tracking

| Endpoint | Location | Metric Name |
|---|---|---|
| `GET /recall` | [`automem/api/recall.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/recall.py#L2823) | `query_time_ms` |
| `POST /memory` | [`automem/api/memory.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/memory.py#L877) | `query_time_ms` |
| `GET /health` | [`automem/api/health.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/health.py) | none — `/health` has no query-time field at all |
| `GET /analyze` | [`automem/api/recall.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/recall.py#L3165) | `elapsed_ms` (hardcoded to `0`, not actually measured) |

### Response Format

**`/recall` endpoint:**

```json
{
  "results": [...],
  "count": 5,
  "query_time_ms": 42.3
}
```

**`POST /memory` endpoint:**

```json
{
  "status": "success",
  "memory_id": "<uuid>",
  "stored_at": "<timestamp>",
  "type": "<memory_type>",
  "confidence": 0.0,
  "qdrant": "queued",
  "embedding_status": "queued",
  "enrichment": "queued",
  "metadata": {},
  "timestamp": "<timestamp>",
  "updated_at": "<timestamp>",
  "last_accessed": "<timestamp>",
  "query_time_ms": 112.7
}
```

---

## Structured Logging

### Purpose

Structured logging attaches machine-parseable performance data to log records. From v0.17.0 the server prints those fields as JSON at the end of the log line. This enables:

- Automated performance analysis
- Bottleneck identification
- Production debugging
- Metrics dashboard integration

### Implementation Pattern

Logs use the `extra={}` parameter to include structured data alongside log messages:

```python
logger.info("recall_complete", extra={
    "results": len(memories),
    "latency_ms": elapsed_ms,
    "vector_enabled": qdrant_available,
    "vector_matches": vector_hit_count,
    "has_time_filter": bool(time_filter),
    "has_tag_filter": bool(tag_filter),
    "has_exclude_filter": bool(exclude_tags),
    "limit": limit,
    "dedup_removed": dedup_removed,
    "is_multi": is_multi,
    "context_language": context_language
})
```

### Recall Endpoint Logged Fields

| Field | Type | Description |
|---|---|---|
| `results` | int | Direct matches, before expansion and score filters. The response `count` has the number returned |
| `latency_ms` | float | Query execution time |
| `vector_enabled` | bool | Qdrant availability |
| `vector_matches` | int | Semantic search hits (if applicable) |
| `has_time_filter` | bool | Temporal filtering active |
| `has_tag_filter` | bool | Tag filtering active |
| `has_exclude_filter` | bool | `exclude_tags` filtering active |
| `limit` | int | Result limit |
| `dedup_removed` | int | Results dropped as duplicates (same memory ID or content fingerprint) |
| `is_multi` | bool | Multi-query mode: `queries` supplied, or `auto_decompose` generated sub-queries |
| `context_language` | string \| null | Language from the context profile |

From v0.17.0 the query text is no longer logged, and the service's own access log replaces everything after `?` in a URL with `[REDACTED]`. A proxy in front of AutoMem can still log the full URL, so send the API key in a header. Logs from older versions can contain query text and API keys sent as `?api_key=`.

### Memory Store Logged Fields

| Field | Type | Description |
|---|---|---|
| `memory_id` | string | Unique identifier |
| `type` | string | Memory classification |
| `importance` | float | User-defined priority |
| `tags_count` | int | Number of tags |
| `content_length` | int | Content length in characters (`len(content)`) |
| `latency_ms` | float | Store operation time |
| `embedding_status` | string | `"queued"`, `"provided"`, or `"skipped"` |
| `qdrant_status` | string \| null | `"queued"`, `"stored"`, `"failed"`, `"unconfigured"`, or `null` |
| `enrichment_queued` | bool | Enrichment pipeline status |

### Log Parsing and Analysis

From v0.17.0 a log line looks like this, with the fields at the end:

```
2026-12-24 10:30:00,000 | INFO | automem.api | recall_complete | {"latency_ms": 47.3, "limit": 5, "results": 5}
```

The `sed` command below removes the text before the JSON. Older versions print only the message, without the fields.

```bash
# Find slow recall queries (>500ms)
railway logs | grep "recall_complete" | sed 's/^[^{]*//' | jq 'select(.latency_ms > 500)'

# Count recalls by number of direct matches (before expansion and score filters)
railway logs | grep "recall_complete" | sed 's/^[^{]*//' | jq '.results' | sort -n | uniq -c

# Monitor embedding queue status
railway logs | grep "embedding_status" | sed 's/^[^{]*//' | jq '{status: .embedding_status, id: .memory_id}'
```

---

## Monitoring and Observability

### Enrichment Metrics in /health

The `/health` endpoint includes enrichment queue metrics without requiring authentication:

```json
{
  "status": "healthy",
  "enrichment": {
    "status": "running",
    "queue_depth": 3,
    "pending": 2,
    "inflight": 1,
    "processed": 1247,
    "failed": 2
  }
}
```

| Metric | Description | Alert Threshold |
|---|---|---|
| `status` | `"running"` or `"stopped"` | Alert if not `"running"` |
| `queue_depth` | Jobs waiting in queue | Alert if > 100 for 5+ min |
| `pending` | Unprocessed memories | Monitor for backlog |
| `inflight` | Currently processing | Usually 0-3 |
| `processed` | Total successful enrichments | Trend analysis |
| `failed` | Total failures | Alert if increasing |

---

## Configuration Reference

### All Optimization Environment Variables

| Variable | Default | Suggested range | Purpose | Performance Impact |
|---|---|---|---|---|
| `EMBEDDING_BATCH_SIZE` | 20 | 1-2048 | Max items per embedding batch | Higher = fewer API calls, higher latency |
| `EMBEDDING_BATCH_TIMEOUT_SECONDS` | 2.0 | 0.1-60.0 | Queue timeout for partial batches | Higher = better batching, higher latency |
| `CONSOLIDATION_DECAY_INTERVAL_SECONDS` | 86400 | 60-86400 | Seconds between decay runs | Lower = fresher scores, more CPU |
| `CONSOLIDATION_CREATIVE_INTERVAL_SECONDS` | 604800 | 600-604800 | Seconds between creative association discovery | Lower = more associations, more CPU |
| `CONSOLIDATION_CLUSTER_INTERVAL_SECONDS` | 2592000 | 3600-2592000 | Seconds between clustering runs | Lower = fresher clusters, more CPU |

### Tuning Guidelines

**High-Volume Scenario (>5000 memories/day):**

```bash
EMBEDDING_BATCH_SIZE=100
EMBEDDING_BATCH_TIMEOUT_SECONDS=5
CONSOLIDATION_DECAY_INTERVAL_SECONDS=7200
```

**Trade-offs:**
- Pros: Fewer requests when batches fill
- Cons: Partial batches can wait about 5 seconds, and decay runs more often than the daily default

**Low-Latency Scenario (interactive applications):**

```bash
EMBEDDING_BATCH_SIZE=10
EMBEDDING_BATCH_TIMEOUT_SECONDS=1
CONSOLIDATION_DECAY_INTERVAL_SECONDS=1800
```

**Trade-offs:**
- Pros: Shorter batching delay, fresher relevance scores
- Cons: More requests and more frequent consolidation

**Cost-Optimized Scenario (can tolerate delays):**

```bash
EMBEDDING_BATCH_SIZE=50
EMBEDDING_BATCH_TIMEOUT_SECONDS=10
CONSOLIDATION_DECAY_INTERVAL_SECONDS=86400
```

**Trade-offs:**
- Pros: Fewer partial batches during slow imports
- Cons: A partial batch can wait about 10 seconds before processing

---

## Performance Metrics

Compare the same workload before and after a change. Record the time from storing a memory until it appears in search, and monitor `embedding.queue_depth` and `embedding.inflight` in `/health`. The time reported by `POST /memory` excludes work that happens later in the background.

---

## Trade-offs and Considerations

### Embedding Batch Latency

**Trade-off**: A partial batch may wait for a queue timeout. `EMBEDDING_BATCH_TIMEOUT_SECONDS` does not cap total latency, which also includes time waiting behind other jobs, provider requests and retries.

**Mitigation**:
- Set timeout based on use case (1-2s for interactive, 5-10s for batch processing)
- Monitoring: Track `embedding.queue_depth` in `/health`
- Alert threshold: Queue depth > 50 indicates batching may be too aggressive

### Cache Freshness

**Trade-off**: During a run, relationship counts may be up to 1 hour stale.

**Impact**: Minimal for consolidation use case, as relevance scores change slowly.

**Alternative**: For real-time applications, consider cache invalidation on relationship creation (requires code modification in [`consolidation.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L203-L218), where `_get_relationship_count_cached_impl()` lives; the `automem/consolidation/runtime_*` modules handle runtime wiring, while other modules in that package cover separate consolidation features).

### Memory Overhead

The [embedding queue](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/embedding/runtime_pipeline.py#L29) has no fixed item limit. Memory use depends on queued content and the number of items awaiting processing. The relationship cache holds at most 10,000 entries.

### Monitoring Overhead

**Query Time Tracking**: `time.perf_counter()` adds <0.1ms per request (negligible)

**Structured Logging**: From v0.17.0 the logged fields add roughly 200 bytes per request
- Impact: Minimal for most log aggregation services
- Mitigation: Configure log retention policies appropriately

---

## Future Optimization Opportunities

### Dimension Reduction

Some providers can produce shorter vectors. Check [provider support](/docs/architecture/embeddings/) before changing `VECTOR_SIZE`. An existing collection still has its original dimension. Test retrieval quality and [plan to re-embed](/docs/operations/troubleshooting/#solution-reconfigure-or-reset-collection) before changing providers or dimensions.

### Batch Graph Queries (Not Implemented)

**Potential**: Fetch all relationship counts in a single Cypher query. This would remove one of the three database calls decay makes per memory. The other two save the score to FalkorDB and Qdrant.

**Complexity**: Requires rewriting decay logic to fetch all counts at once, then compute scores

**Estimated effort**: 4 hours implementation + testing

### Prometheus Metrics (Not Implemented)

**Potential**: Export structured metrics via `/metrics` endpoint for Grafana dashboards

**Benefits**: Real-time performance monitoring, historical trend analysis

**Libraries**: `prometheus_client` for Python

---

## Rollback Procedures

### Disable Embedding Batching

Set the batch size to 1 to process each queued item individually.

```bash
EMBEDDING_BATCH_SIZE=1
EMBEDDING_BATCH_TIMEOUT_SECONDS=0.1
```

The worker still runs in the background. It no longer waits for other items to fill the batch.

### Disable Relationship Caching

The LRU cache uses `hour_key` for invalidation. There is no configuration switch to disable it. `CONSOLIDATION_DECAY_INTERVAL_SECONDS` controls how often decay runs and does not change the cache lifetime.

### Remove Health Enrichment Stats

Remove the enrichment section from the health response by modifying [`automem/api/health.py`](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/api/health.py#L162-L169) to exclude the full `enrichment` key from the response JSON.
