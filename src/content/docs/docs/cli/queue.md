---
title: Queue Management
description: CLI tools for managing the memory processing queue.
sidebar:
  order: 3
---

The `queue` CLI command provides utilities for managing the memory processing queue in the mcp-automem client. This page documents the `update_memory`, `delete_memory`, and `check_database_health` MCP tools, as well as the queue processing CLI command that processes pending memories from the local queue.

For setup commands, see [Setup & Installation](/docs/cli/setup/). For configuration tools, see [Configuration Tools](/docs/cli/config-tools/).

## Memory Lifecycle Overview

Memories in AutoMem follow a managed lifecycle with distinct operations at each stage. Understanding this lifecycle helps determine when to update, delete, or create new memories.

### Memory State Transitions

The three lifecycle management tools correspond to three operations:

- `update_memory` — Modify existing memories (correct errors, add tags, adjust importance)
- `delete_memory` — Permanently remove memories (destructive, irreversible)
- `check_database_health` — Monitor service status before and after operations

All three tools follow the same request flow through the MCP server to the AutoMem backend: MCP tool call → `src/index.ts` handler → `AutoMemClient` method → HTTP request to AutoMem API.

## Updating Memories

The `update_memory` tool modifies existing memory fields without changing the memory's identity or relationships. This is preferred over creating duplicate memories with corrected information.

### When to Use Update vs Create New

```mermaid
graph TB
    Question["Memory needs changing?"] --> TypeCheck{"What type<br/>of change?"}

    TypeCheck -->|"Typo or minor<br/>correction"| Update["Use update_memory<br/>Preserves memory_id<br/>and relationships"]

    TypeCheck -->|"Fundamentally<br/>wrong information"| Delete["Delete + Create New<br/>Use INVALIDATED_BY<br/>association"]

    TypeCheck -->|"Missing tags<br/>or metadata"| Update

    TypeCheck -->|"Wrong importance<br/>score"| Update

    TypeCheck -->|"Sensitive data"| DeleteOnly["Delete immediately<br/>Security requirement"]
```

### UpdateMemoryArgs Parameters

The `update_memory` tool accepts the following parameters (defined in [`src/types.ts`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/types.ts)):

| Parameter | Type | Required | Description |
|---|---|---|---|
| `memory_id` | `string` | **Yes** | ID of memory to update (from `store_memory` or `recall_memory`) |
| `content` | `string` | No | New content (replaces existing) |
| `tags` | `string[]` | No | New tags (replaces existing array) |
| `importance` | `number` (0-1) | No | New importance score |
| `metadata` | `object` | No | New metadata (replaces existing entirely) |
| `timestamp` | `string` (ISO) | No | Override creation timestamp |
| `t_valid` | `string` (ISO) | No | Time when the memory becomes valid |
| `t_invalid` | `string` (ISO) | No | Time when the memory expires or becomes invalid |
| `updated_at` | `string` (ISO) | No | Explicit update timestamp |
| `last_accessed` | `string` (ISO) | No | Last access timestamp |
| `type` | `string` | No | Memory type classification |
| `confidence` | `number` (0-1) | No | Confidence score for memory |

### Update Implementation

The `update_memory` tool handler validates the `memory_id` parameter and delegates to `AutoMemClient.updateMemory()`. The client makes a `PATCH` request to the AutoMem API:

```
PATCH /memory/{memory_id}
Authorization: Bearer {api_key}
Content-Type: application/json

{
  "content": "Updated content here",
  "tags": ["updated-tag"],
  "importance": 0.8
}
```

### Update Use Cases

**Correcting Inaccurate Information:**
```
update_memory({
  memory_id: "abc-123",
  content: "The correct information after correction"
})
```

**Adding Forgotten Tags:**
```
update_memory({
  memory_id: "abc-123",
  tags: ["project:automem", "type:decision", "status:active"]
})
```

**Enhancing Content:**
```
update_memory({
  memory_id: "abc-123",
  content: "Original content. Additional context added later.",
  importance: 0.9
})
```

**Adding Structured Metadata:**
```
update_memory({
  memory_id: "abc-123",
  metadata: {
    "project": "automem-website",
    "ticket": "DOCS-42",
    "verified": true
  }
})
```

## Deleting Memories

The `delete_memory` tool permanently removes a memory and its embedding from both FalkorDB and Qdrant. This operation is **destructive** and **irreversible**.

### When to Delete Memories

```mermaid
graph TB
    Scenario["Memory scenario?"] --> Check{"Category?"}

    Check -->|"Duplicate memory"| Delete1["Delete one<br/>Keep more complete version"]
    Check -->|"Sensitive data leak"| Delete2["Delete immediately<br/>Security requirement"]
    Check -->|"Test/debug memory"| Delete3["Delete<br/>Cleanup non-production data"]
    Check -->|"Fundamentally wrong info"| Delete4["Delete + Create New<br/>Add INVALIDATED_BY association"]
    Check -->|"Low-relevance memory"| Update["Update importance to 0.1<br/>Allows recall filtering"]
    Check -->|"Typo or minor error"| UpdateOnly["Use update_memory instead"]
```

### DeleteMemoryArgs Parameters

The `delete_memory` tool accepts the following parameters (defined in [`src/types.ts`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/types.ts)). Use either `memory_id` or `tags` — they are mutually exclusive deletion modes:

| Parameter | Type | Required | Description |
|---|---|---|---|
| `memory_id` | `string` | No | ID of a single memory to delete (from `store_memory` or `recall_memory`) |
| `tags` | `string[]` | No | Delete all memories tagged with ANY of these tags (bulk delete) |

### Delete Implementation

The `delete_memory` tool is marked with `destructiveHint: true` to indicate its irreversible nature. For bulk deletion the client sends `DELETE /memory/by-tag` with a repeated `tags` query parameter for each tag. For one memory the client uses the verified `memory_id`.

```
DELETE /memory/{memory_id}
Authorization: Bearer {api_key}
```

### Deletion Side Effects

When a memory is deleted, the following occurs in the AutoMem backend:

1. Memory node is removed from FalkorDB graph
2. Embedding vector is removed from Qdrant collection
3. All relationships where this memory is either source or target are deleted
4. Other memories that were associated with the deleted memory remain, but their connections to the deleted memory are permanently severed

:::caution[Irreversible operation]
Deleting a memory removes all relationships attached to it. Other memories that were associated with the deleted memory will remain, but their connections to the deleted memory are permanently severed. Consider using `update_memory` with a lower importance score instead of deletion when possible.
:::

### Delete Use Cases

**Removing Duplicate Memories:**
```
# First, recall to find duplicates
recall_memory({ query: "project architecture decision" })

# Delete the less complete duplicate
delete_memory({ memory_id: "duplicate-id" })
```

**Removing Sensitive Information:**
```
# Delete immediately when sensitive data is found
delete_memory({ memory_id: "sensitive-memory-id" })
```

**Cleaning Up Test Memories:**
```
# After testing, delete test memories
delete_memory({ memory_id: "test-memory-id-1" })
delete_memory({ memory_id: "test-memory-id-2" })
```

## Health Monitoring

The `check_database_health` tool queries the AutoMem service to verify connectivity and retrieve statistics from both FalkorDB (graph database) and Qdrant (vector database).

### Health Check Architecture

```mermaid
graph TB
    Tool["check_database_health<br/>MCP tool call"] --> Handler["src/index.ts<br/>tool handler"]
    Handler --> Client["AutoMemClient<br/>checkHealth()"]
    Client --> API["GET /health<br/>AutoMem service"]
    API --> FalkorDB["FalkorDB<br/>connection check"]
    API --> Qdrant["Qdrant<br/>connection check"]
    API --> Queue["Enrichment queue<br/>metrics"]
    API --> Response["HealthStatus response"]
    Response --> Client
    Client --> Handler
    Handler --> Tool
```

### HealthStatus Response Structure

The `check_database_health` tool returns a `HealthStatus` object (defined in [`src/types.ts`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/types.ts)):

| Field | Type | Description |
|---|---|---|
| `status` | `"healthy"` \| `"degraded"` \| `"error"` | Overall health status (`degraded` means the service is reachable but a backend or sync check needs attention) |
| `backend` | `string` | Backend type (always `"automem"`) |
| `statistics` | `object` | Optional database statistics and diagnostics |
| `statistics.falkordb` | `any` (optional) | FalkorDB statistics or diagnostics when supplied by the service |
| `statistics.qdrant` | `any` (optional) | Qdrant statistics or diagnostics when supplied by the service |
| `statistics.graph` | `string` (optional) | Graph database name |
| `statistics.timestamp` | `string` (optional) | Health check timestamp |
| `statistics.memory_count` | `number` (optional) | Number of stored memories |
| `statistics.vector_count` | `number` (optional) | Number of stored vectors |
| `statistics.sync_status` | `string` (optional) | Vector synchronization status |
| `statistics.vector_dimensions` | `Record<string, any>` (optional) | Vector dimension diagnostics |
| `statistics.enrichment` | `Record<string, any>` (optional) | Enrichment diagnostics |
| `error` | `string` (optional) | Error message if status is `"error"` |

### Health Check Use Cases

**Session Start Verification:**

The health check is useful at the start of a session to confirm the AutoMem service is available before attempting memory operations.

**Troubleshooting Connection Issues:**

```
check_database_health()
# Returns:
# {
#   status: "error",
#   error: "ECONNREFUSED http://localhost:8001/health"
# }
```

This immediately identifies whether the issue is the AutoMem service being down versus a data issue.

**Monitoring Integration:**

AI platforms can periodically call `check_database_health()` to detect service degradation or outages before attempting memory operations.

The `AutoMemClient` implements automatic retry logic with exponential backoff for network errors and 5xx HTTP errors. Health checks leverage this retry mechanism to distinguish transient errors from persistent failures.

## Update vs Delete Decision Matrix

| Scenario | Recommended Action | Rationale |
|---|---|---|
| Typo in content | **Update** | Preserves memory_id and relationships |
| Wrong importance score | **Update** | Quick correction without data loss |
| Missing tags | **Update** | Enhances existing memory |
| Fundamentally wrong info | **Delete + Create New** | Prevents confusion; use `INVALIDATED_BY` association |
| Duplicate memory | **Delete** one | Keep the more complete version |
| Sensitive data leak | **Delete immediately** | Security requirement |
| Low-relevance memory | **Update** (lower importance) | Allows recall filtering |
| Test/debug memory | **Delete** | Cleanup non-production data |

## Memory Lifecycle Patterns

### Iterative Refinement Pattern

```
# Store initial memory
memory_id = store_memory({
  content: "Initial understanding of the problem"
})

# Later, refine with more detail
update_memory({
  memory_id: memory_id,
  content: "Refined understanding: the problem was caused by X, solved by Y",
  importance: 0.9,
  tags: ["problem:solved", "root-cause:X"]
})
```

### Cleanup Pattern

```
# After project completion, lower importance of outdated memories
update_memory({
  memory_id: "old-decision-id",
  importance: 0.1,
  metadata: { status: "superseded", superseded_by: "new-decision-id" }
})

# Or delete if no longer relevant at all
delete_memory({ memory_id: "temporary-id" })
```

## Queue Processing CLI Command

The `queue` CLI command processes pending memories from a local JSONL queue file (newline-delimited JSON, one memory entry per line). The default path is `~/.claude/scripts/memory-queue.jsonl`. This is a **manual recovery tool** — the Claude Code installer no longer drains the queue automatically (the retired capture/queue Stop hooks were removed in v0.15). Use it to replay entries that were written to the queue file by older installs or custom tooling.

### Usage

```bash
# Process all pending queue entries
npx @verygoodplugins/mcp-automem queue

# Process a specific queue file (JSONL — one entry per line)
npx @verygoodplugins/mcp-automem queue --file /path/to/memory-queue.jsonl

# Preview what would be processed without writing
npx @verygoodplugins/mcp-automem queue --dry-run

# Limit the number of entries to process
npx @verygoodplugins/mcp-automem queue --limit 10
```

Set `AUTOMEM_API_URL` (or its legacy alias `AUTOMEM_ENDPOINT`) and `AUTOMEM_API_KEY` together. If either the URL or key is present in the environment, the queue command skips `~/.claude.json`. With only a key it uses `http://127.0.0.1:8001`. Use the API URL here even if your agent normally uses OAuth through a bridge.

Back up the JSONL file before replaying it. On a real run, malformed records and records without content are discarded. Failed stores stay in the queue, but a failed association after a successful store only generates a warning. A dry run prints the first 80 characters of each valid memory, so keep its output private.

### Queue Processing Architecture

```mermaid
graph TB
    subgraph "Queue Processing"
        QueueCmd["queue command<br/>src/cli/queue.ts"]
        ConfigResolve["Config resolution<br/>Environment → ~/.claude.json → default"]
        HealthCheck["Health check<br/>GET /health"]
        QueueEntries["Read pending entries<br/>local queue file"]
        ProcessEntry["Process each entry<br/>storeMemory(), then optional associateMemories()"]
        Cleanup["Remove processed entries<br/>from queue file"]
    end

    subgraph "Configuration Priority"
        EnvVars["1. Environment<br/>API URL or key"]
        EnvFile["2. ~/.claude.json<br/>MCP server config"]
        Default["3. Default<br/>http://127.0.0.1:8001"]
    end

    QueueCmd --> ConfigResolve
    ConfigResolve --> EnvVars
    EnvVars -->|Not found| EnvFile
    EnvFile -->|Not found| Default

    ConfigResolve --> HealthCheck
    HealthCheck -->|Available| QueueEntries
    HealthCheck -->|Unavailable| Skip["Skip processing<br/>Service unreachable"]
    QueueEntries --> ProcessEntry
    ProcessEntry --> Cleanup
```

### Service Unavailability Handling

The queue command reads records from a local `.jsonl` file, then calls `storeMemory()` for each valid record. When a queued record includes `relatesTo`, the command optionally follows the successful store with `associateMemories()`. It does not update queued records through a queue-specific PATCH path. If the endpoint is unreachable, it skips processing and preserves the entries for the next run.

```
$ npx @verygoodplugins/mcp-automem queue
AutoMem endpoint unavailable; skipping queue drain.
```

### Error Handling Patterns

**Graceful Degradation:**

When the AutoMem service is down, the MCP server continues to operate but memory operations fail until the service is reachable. The `queue` command is for manual replay of a local queue file, not automatic background draining.

**Deletion Safety:**

Before deleting a memory, verify the memory ID is correct using `recall_memory`. The `delete_memory` operation cannot be undone, so always confirm the correct `memory_id` before calling.
