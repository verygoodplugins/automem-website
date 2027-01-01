---
title: MCP Bridge
description: How the MCP bridge translates AI platform requests into AutoMem API calls.
sidebar:
  order: 2
---

:::note[Source files]
Key GitHub sources:
- [mcp-sse-server/server.js](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js): Express app, transport handlers, session management; delegates all six tool definitions and server construction to the `mcp-automem` package
- [mcp-sse-server/oauth.js](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/oauth.js): OAuth sign-in
- [docs/MCP_SSE.md](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/docs/MCP_SSE.md): client setup and transport documentation
- [mcp-sse-server/README.md](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/README.md): endpoints and environment variables
- [src/index.ts](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/index.ts) — mcp-automem package entry point (mode detection, CLI routing, stdio transport wiring)
- [src/mcp-surface.ts](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/mcp-surface.ts) — tool definitions, server instructions, and `createAutoMemMcpServer()` (server construction and the `CallToolRequestSchema` handler)
- [src/automem-client.ts](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/automem-client.ts) — HTTP client implementation
:::

AI platforms reach AutoMem's memory service through one of two MCP servers, which serve different integration scenarios:

1. **Remote MCP bridge** (`mcp-sse-server/` in the `automem` repo) — A Node.js/Express service that exposes AutoMem's HTTP API as an MCP server over Streamable HTTP or SSE transports, enabling **cloud-hosted AI platforms** (ChatGPT, Claude.ai, ElevenLabs) to access memory over the network.

2. **mcp-automem** (separate npm package) — A TypeScript package that runs as a **local stdio MCP server**, spawned directly by AI platforms on the developer's machine (Claude Desktop, Grok Build desktop (formerly Cursor), Claude Code, OpenAI Codex).

Desktop apps can also use a remote bridge, for example through the **AutoMem (remote)** plugin. [Choose Your Connection](/docs/getting-started/choose-your-connection/) lists the modes available in each app.

From AutoMem v0.18.0 the bridge serves all six tools from the same package as the local server. Its [lockfile](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/package-lock.json#L732-L734) selects `mcp-automem` 0.19.3. Updating the local package to 0.21.0 does not update a deployed bridge. The bridge extends `AutoMemClient` with its own timeouts and retry rules.

---

## Architecture Overview

```mermaid
graph TB
    subgraph "Cloud AI Platforms"
        ChatGPT["ChatGPT / Claude.ai<br/>Grok Bot / ElevenLabs"]
    end

    subgraph "Local AI Platforms"
        LocalAI["Claude Desktop<br/>Grok Build / Claude Code<br/>OpenAI Codex"]
    end

    subgraph "Remote MCP bridge"
        Express["Express App<br/>:8080"]
        AutoMemClientSSE["AutoMemClient<br/>(HTTP)"]
        Sessions["Legacy SSE Session Map"]
    end

    subgraph "Local MCP server (mcp-automem package)"
        StdioServer["stdio MCP Server<br/>spawned by platform"]
        AutoMemClientLocal["AutoMemClient<br/>(HTTP)"]
    end

    subgraph "AutoMem API"
        Flask["Flask App<br/>:8001"]
    end

    ChatGPT -->|"HTTPS MCP<br/>Streamable HTTP / SSE"| Express
    LocalAI -->|"Remote MCP over HTTPS"| Express
    Express --> AutoMemClientSSE
    AutoMemClientSSE -->|"HTTP REST"| Flask

    LocalAI -->|"stdin/stdout<br/>MCP protocol"| StdioServer
    StdioServer --> AutoMemClientLocal
    AutoMemClientLocal -->|"HTTP REST"| Flask
```

<span id="mcp-sse-server-key-components"></span>

### Remote Bridge Key Components

| Component | File Location | Purpose |
|---|---|---|
| Express app | [server.js](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js) | HTTP server with endpoint routing |
| `BridgeAutoMemClient` | [upstream.js](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/upstream.js) | HTTP client for AutoMem API |
| `buildMcpServer()` | [server.js:154-167](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L154-L167) | MCP server factory; wraps `createAutoMemMcpServer()` from the `mcp-automem` package — all six tool definitions come from that package |
| `InMemoryEventStore` | [server.js:111-150](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L111-L150) | Dormant event-buffer helper; not wired into the current `/mcp` handler |
| Session management | [server.js:236-265](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L236-L265) | Legacy SSE session tracking with TTL sweep |
| OAuth sign-in | [oauth.js](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/oauth.js) | Optional sign-in for clients with no header field |

---

## mcp-automem: Local stdio Server

The `mcp-automem` npm package operates as a local MCP server using stdio transport. When invoked with no arguments, it launches the server; with arguments, it runs CLI commands.

### Entry Mode Detection

```mermaid
graph LR
    START["npx @verygoodplugins/mcp-automem"]

    subgraph Detection["Mode Detection<br/>src/index.ts:44-45"]
        CHECK{"process.argv[2]<br/>exists?"}
    end

    subgraph Server_Mode["Server Mode"]
        STDIO_GUARD["installStdioErrorGuards()<br/>src/index.ts:127-137"]
        MCP_SERVER["new Server()<br/>src/mcp-surface.ts:881"]
        STDIO_TRANSPORT["StdioServerTransport<br/>src/index.ts:561"]
        TOOL_HANDLER["CallToolRequestSchema<br/>handler<br/>src/mcp-surface.ts:893"]
    end

    subgraph CLI_Mode["CLI Mode"]
        INSTALL["runInstallCommand()<br/>src/cli/install.ts"]
        WELCOME["runWelcomeCommand()<br/>src/cli/welcome.ts"]
        CONFIG["runConfig()<br/>src/cli/setup.ts"]
        CURSOR["runCursorSetup()<br/>src/cli/cursor.ts"]
        CLAUDE_CODE["runClaudeCodeSetup()<br/>src/cli/claude-code.ts"]
        COPILOT["runCopilotSetup()<br/>src/cli/copilot.ts"]
        CODEX["runCodexSetup()<br/>src/cli/codex.ts"]
        OPENCLAW["runOpenClawSetup()<br/>src/cli/openclaw.ts"]
        HERMES["runHermesSetup()<br/>src/cli/hermes.ts"]
        GROK["runGrokSetup()<br/>src/cli/grok.ts"]
        MIGRATE["runMigrateCommand()<br/>src/cli/migrate.ts"]
        UNINSTALL["runUninstallCommand()<br/>src/cli/uninstall.ts"]
        QUEUE["runQueueCommand()<br/>src/cli/queue.ts"]
        RECALL["Direct recall via<br/>AutoMemClient"]
    end

    START --> CHECK
    CHECK -->|"No args"| STDIO_GUARD
    CHECK -->|"install or setup"| INSTALL

    STDIO_GUARD --> MCP_SERVER
    MCP_SERVER --> STDIO_TRANSPORT
    MCP_SERVER --> TOOL_HANDLER

    CHECK --> WELCOME
    CHECK --> CONFIG
    CHECK --> CURSOR
    CHECK --> CLAUDE_CODE
    CHECK --> COPILOT
    CHECK --> CODEX
    CHECK --> OPENCLAW
    CHECK --> HERMES
    CHECK --> GROK
    CHECK --> MIGRATE
    CHECK --> UNINSTALL
    CHECK --> QUEUE
    CHECK --> RECALL
```

**Server Mode** (no arguments): Launches an MCP server using stdio transport. AI platforms (Claude Desktop, Grok Build desktop, etc.) spawn this process as an MCP server. Console output is redirected to stderr to avoid corrupting the stdio protocol stream.

**CLI Mode** (with arguments): Provides interactive commands for setup, configuration, platform installation, and memory operations.

### Standard MCP Integration Pattern

The [guided installer](/docs/cli/setup/) can register a plugin where supported or write a manual MCP entry. A local plugin or MCP entry launches the npm package. A remote plugin gives the app the bridge URL. The app applies any memory rules or skills.

```mermaid
graph LR
    Host["AI app"]
    Plugin["Local plugin or MCP entry"]
    Remote["Remote plugin or connector"]
    Package["Local mcp-automem process"]
    Bridge["MCP bridge"]
    API["AutoMem API"]

    Host --> Plugin
    Host --> Remote
    Plugin -->|"stdio"| Package
    Remote -->|"HTTPS /mcp"| Bridge
    Package -->|"API key"| API
    Bridge -->|"API key"| API
```

---

<span id="mcp-sse-server-transport-protocols"></span>

## Remote Bridge: Transport Protocols

The remote bridge supports two MCP transport protocols with different characteristics and lifecycle models.

### Streamable HTTP Transport (2025-03-26)

**Implementation Details:**

- **Request handling**: [server.js:410-467](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L410-L467). Handles all `/mcp` methods through a fresh server/transport per request
- **Session header**: [server.js:416-424](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L416-L424). Logs and ignores any incoming `Mcp-Session-Id`
- **Transport setup**: [server.js:439-443](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L439-L443). Creates `StreamableHTTPServerTransport` with `sessionIdGenerator: undefined` and `enableJsonResponse: true`, so a call is answered with a plain JSON body
- **Session persistence**: Not implemented in the current handler; no streamable session map, event store, or TTL cleanup is used

### SSE Transport (2024-11-05, Deprecated)

**Implementation Details:**

- **Stream setup**: [server.js:469-516](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L469-L516). Creates `SSEServerTransport` with `/mcp/messages` endpoint
- **Heartbeat**: [server.js:494-496](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L494-L496). Sends `: ping\n\n` every 20 seconds
- **Message handling**: [server.js:520-538](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L520-L538). Routes POST to `handlePostMessage()`. The message must carry the same token that opened the stream, or it gets a `401`
- **Cleanup**: [server.js:497-500](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L497-L500). `res.on('close')` clears heartbeat and session

### Transport Comparison

| Feature | Streamable HTTP | SSE (Deprecated) |
|---|---|---|
| Protocol version | 2025-03-26 | 2024-11-05 |
| Initialization | Single endpoint (`POST /mcp`) | Separate endpoints (`GET /mcp/sse`, `POST /mcp/messages`) |
| Session ID | None; `Mcp-Session-Id` is ignored | Query param in POST URL |
| Resumability | Not implemented in current handler | None |
| Event buffering | Not wired in current handler | None |
| Connection style | Request-scoped, fresh transport per request | Long-lived SSE stream |
| Heartbeat | Not needed (stateless requests) | 20-second ping interval |

---

## Protocol Translation

The MCP bridge and the local MCP server both translate between MCP JSON-RPC tool calls and AutoMem's REST API.

### Tool-to-Endpoint Mapping

```mermaid
graph LR
    subgraph mcp["MCP JSON-RPC Tools"]
        StoreMemory["store_memory"]
        RecallMemory["recall_memory"]
        AssociateMemories["associate_memories"]
        UpdateMemory["update_memory"]
        DeleteMemory["delete_memory"]
        CheckHealth["check_database_health"]
    end

    subgraph client["AutoMemClient Methods"]
        StoreMethod["storeMemory(args)"]
        RecallMethod["recallMemory(args)"]
        AssociateMethod["associateMemories(args)"]
        UpdateMethod["updateMemory(args)"]
        DeleteMethod["deleteMemory(args)"]
        HealthMethod["checkHealth()"]
    end

    subgraph api["AutoMem HTTP API"]
        PostMemory["POST /memory"]
        GetRecall["GET /recall"]
        GetById["GET /memory/:id"]
        GetByTag["GET /memory/by-tag"]
        PostAssociate["POST /associate"]
        PatchMemory["PATCH /memory/:id"]
        DeleteMemoryEndpoint["DELETE /memory/:id"]
        GetHealth["GET /health"]
    end

    StoreMemory --> StoreMethod
    RecallMemory --> RecallMethod
    AssociateMemories --> AssociateMethod
    UpdateMemory --> UpdateMethod
    DeleteMemory --> DeleteMethod
    CheckHealth --> HealthMethod

    StoreMethod -->|"JSON body"| PostMemory
    RecallMethod -->|"Ranked: query params"| GetRecall
    RecallMethod -->|"memory_id"| GetById
    RecallMethod -->|"tags + exhaustive"| GetByTag
    AssociateMethod -->|"JSON body"| PostAssociate
    UpdateMethod -->|"JSON body"| PatchMemory
    DeleteMethod -->|"URL param"| DeleteMemoryEndpoint
    HealthMethod -->|"No params"| GetHealth
```

### AutoMemClient HTTP Request Flow

```mermaid
sequenceDiagram
    participant Handler as "Tool Handler"
    participant Client as "AutoMemClient"
    participant Request as "makeRequest(method, path, body)"
    participant API as "Flask API :8001"

    Handler->>Client: client.storeMemory({content, tags, ...})
    Client->>Client: Build request body with all fields
    Client->>Request: makeRequest('POST', 'memory', body)
    Request->>Request: Construct URL:<br/>endpoint + '/' + path
    Request->>Request: Add headers:<br/>Content-Type: application/json<br/>Authorization: Bearer ${apiKey}
    Request->>API: fetch(url, {method, headers, body})
    API-->>Request: HTTP response
    Request->>Request: await res.json()
    alt Response OK
        Request-->>Client: Parsed JSON data
        Client-->>Handler: {memory_id, message}
    else Response Error
        Request->>Request: throw Error(data.message || data.detail)
        Request-->>Handler: Error thrown
    end
```

**Key AutoMemClient Methods (remote bridge):**

| Method | HTTP Method | Endpoint Pattern | Request Body |
|---|---|---|---|
| `storeMemory()` | POST | `/memory` or `/memory/batch` | A single memory or a `memories` array |
| `recallMemory()` | GET | `/recall?{params}`, `/memory/{id}` or `/memory/by-tag?{params}` | URLSearchParams encoding |
| `associateMemories()` | POST | `/associate` | Two IDs + type/strength, or an `associations` array (1-500 entries) for batch |
| `updateMemory()` | PATCH | `/memory/{id}` | Partial updates |
| `deleteMemory()` | DELETE | `/memory/{id}` or `/memory/by-tag` | ID or tags in URL |
| `checkHealth()` | GET | `/health` | No body |

**Batch associations:** [`associateMemories()`](https://github.com/verygoodplugins/mcp-automem/blob/da55f06c1d10b063ee688f6c715770cd04edb945/src/automem-client.ts#L862-L927) sends `{ associations }` as the request body when `associations` is an array, and otherwise sends the single `memory1_id`/`memory2_id`/`type`/`strength` pair. The [`associate_memories` tool schema](https://github.com/verygoodplugins/mcp-automem/blob/da55f06c1d10b063ee688f6c715770cd04edb945/src/mcp-surface.ts#L566-L670) requires either that single pair or `associations`, with 1-500 entries per batch, and each entry needs `memory1_id`, `memory2_id`, `type`, and `strength`.

**Error Handling:** [upstream.js:113-279](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/upstream.js#L113-L279) retries eligible timeouts, network errors and `408`, `429`, `502`, `503` and `504` responses up to twice by default. It retries a `POST` only after a `429` or when no connection opened. It never retries a bulk delete by tag or a health probe. If a store times out, check whether it succeeded before sending it again.

---

## Authentication

The bridge supports OAuth sign-in or a static header. The local MCP package uses the memory service’s API key.

### Authentication Flow

```mermaid
graph TB
    subgraph client["Client Request"]
        ReqHeaders["Token in a header:<br/>- Authorization: Bearer TOKEN<br/>- X-API-Key: TOKEN<br/>- X-API-Token: TOKEN"]
        NoHeader["No token, or a token<br/>only in the URL"]
    end

    subgraph bridge["MCP Bridge (v0.17.0 and later)"]
        GetAuthToken["getAuthToken(req)<br/>1. Authorization: Bearer<br/>2. X-API-Key / X-API-Token"]
        TokenKind{"OAuth access token<br/>from this bridge?<br/>(/mcp only)"}
        Verify["Verify it and take out<br/>the API token sealed inside"]
        Reject["401 Unauthorized"]
    end

    subgraph forwarding["Request Forwarding"]
        AddHeader["Add Authorization:<br/>Bearer ${apiKey}<br/>to AutoMem request"]
        AutoMemAPI["AutoMem API<br/>require_api_token()"]
    end

    ReqHeaders --> GetAuthToken
    NoHeader --> Reject
    GetAuthToken --> TokenKind

    TokenKind -->|"No"| AddHeader
    TokenKind -->|"Yes"| Verify
    Verify -->|"Valid"| AddHeader
    Verify -->|"Expired or revoked"| Reject

    AddHeader --> AutoMemAPI
    AutoMemAPI -->|"Valid token"| Success["Process request"]
    AutoMemAPI -->|"Invalid token"| ApiReject["401, returned to the client<br/>as an MCP tool error"]
```

**Token Extraction Priority (remote bridge):**

1. `Authorization: Bearer` header (preferred)
2. `X-API-Key` or `X-API-Token` header

From v0.17.0 the bridge ignores a token in the URL. A request with no token in a header gets `401`, and if its URL has a token parameter such as `?api_token=`, the message says to send the token in a header instead. The bridge does not read `AUTOMEM_API_TOKEN` from its own environment. It doesn't check a plain API token either. It passes the token on, and AutoMem accepts or rejects it. (Source: [getAuthToken()](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L364-L371), [resolveCaller()](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L391-L406))

:::danger[Leave AUTOMEM_API_TOKEN off the MCP bridge]
A bridge older than v0.17.0 falls back to `AUTOMEM_API_TOKEN` from its own environment, so a request with no token at all is served with the bridge's own token. The bridge has a public domain, so the URL alone is then enough to read and write memories. Those versions also accept a token in the URL, where it lands in logs. Update the bridge, keep the variable on the memory service only, and send the client's token in a header. See [Close an open MCP bridge](/docs/reference/authentication/#close-an-open-mcp-bridge).
:::

**mcp-automem environment variable priority:**

1. `AUTOMEM_API_KEY` (primary, current)
2. `AUTOMEM_API_TOKEN` (deprecated alias, still read)
3. `CLAUDE_PLUGIN_OPTION_API_KEY` (or the lowercase-suffix spelling `CLAUDE_PLUGIN_OPTION_api_key`)
4. `CLAUDE_PLUGIN_OPTION_API_TOKEN` (or `CLAUDE_PLUGIN_OPTION_api_token`)

The first non-blank value wins among [eligible keys](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/env.ts#L375-L389). The local package withholds a plugin key if it was saved with a different URL. An installer-provided connection file takes priority over these variables. See [configuration resolution](/docs/reference/configuration/#configuration-resolution-priority).

### OAuth sign-in

From v0.17.0 the bridge can sign clients in with OAuth. ChatGPT and grok.com need it because they have no documented field for a request header. Claude.ai can use either method. OAuth needs `MCP_OAUTH_SECRET` and a public HTTPS address on the bridge. See [Turn on OAuth](/docs/getting-started/choose-your-connection/#turn-on-oauth).

- **Endpoint:** OAuth works on `/mcp` only. `/mcp/sse` takes a static header
- **What the client holds:** by default, an access token that lasts 1 hour and a refresh token that lasts 90 days and is renewed on each use. The bridge issues both, with your API token encrypted inside. The client can't read it
- **What the bridge stores:** no persistent client credentials. Connections survive a redeploy as long as `MCP_OAUTH_SECRET` stays the same
- **Read only:** a client signed in with **Read only** gets `recall_memory` and `check_database_health`. The other four tools aren't listed for it, and a call to one is refused before it reaches AutoMem. A static header always has full access

| To end | Do this |
|---|---|
| One connection | Add its grant id to `MCP_OAUTH_REVOKED_GRANTS`. Each sign-in logs `oauth_grant_issued` with the id and the app's name |
| Every sign-in before a date | Set `MCP_OAUTH_NOT_BEFORE` to an ISO time such as `2027-01-31T00:00:00Z` |
| Every OAuth connection | Change `MCP_OAUTH_SECRET` |
| Every connection of any kind | Rotate `AUTOMEM_API_TOKEN` on the memory service. OAuth clients must sign in again at the next refresh |

A client can also end its own connection when you remove the connector. The bridge remembers that only until it restarts, so add the grant id to make it permanent.

---

## Tool Definitions

The MCP bridge and the local MCP server both expose six MCP tools with JSON schemas for validation.

### Detailed Tool Specifications

**`store_memory`** ([mcp-surface.ts:86-247](https://github.com/verygoodplugins/mcp-automem/blob/da55f06c1d10b063ee688f6c715770cd04edb945/src/mcp-surface.ts#L86-L247))

| Parameter | Type | Required | Constraints | Description |
|---|---|---|---|---|
| `content` | string | Single mode | Up to 2,000 characters | Memory text content |
| `memories` | object[] | Batch mode | 1–500 entries | Supply each memory's fields inside the array |
| `supersedes_memory_id` | string | No | Single mode | Replace an earlier memory |
| `supersede_relation` | string | No | `INVALIDATED_BY` or `EVOLVED_INTO` | Link the old memory to its replacement |
| `supersede_reason` | string | No | Single mode | Record why the old memory changed |
| `tags` | string[] | No | — | Classification tags |
| `importance` | number | No | 0.0-1.0 | Relevance score |
| `embedding` | number[] | No | — | Pre-computed vector |
| `metadata` | object | No | — | Custom key-value pairs |
| `timestamp` | string | No | ISO 8601 | Creation time |
| `type` | string | No | One of the 7 memory types | Memory classification |
| `confidence` | number | No | 0.0-1.0 | Classification confidence |
| `t_valid` | string | No | ISO 8601 | When the memory becomes valid |
| `t_invalid` | string | No | ISO 8601 | When the memory expires |
| `updated_at` | string | No | ISO 8601 | Last update time |
| `last_accessed` | string | No | ISO 8601 | Last access time |

AutoMem assigns the ID. Send either `content` or `memories`. See [Direct API vs MCP Tools](/docs/reference/api/direct-vs-mcp/) for batch restrictions and the extra requests the client makes to supersede a memory.

**`recall_memory`** ([mcp-surface.ts:250-564](https://github.com/verygoodplugins/mcp-automem/blob/da55f06c1d10b063ee688f6c715770cd04edb945/src/mcp-surface.ts#L250-L564))

From v0.17.0 the bridge takes the same parameters as the `mcp-automem` package. They select one of three modes:

| Mode | Parameters | What it returns |
|---|---|---|
| ID fetch | `memory_id` | That memory in full. Every other parameter except `format` is ignored |
| Tag enumeration | `tags` with `exhaustive: true` | Every memory with any of the tags, up to 200 a page. Continue at `next_offset` with `offset`. Parameters that only apply to ranked recall are rejected |
| Ranked (default) | Anything else | The best matches. A positive `offset` is rejected, so raise `limit` for more |

Filters for ranked recall:
- `exclude_tags` (string[]): Drop memories with any of these tags
- `current_only` (boolean, default true): Hide archived, expired, not-yet-valid and superseded memories
- `state_mode` (`current` or `history`): `history` includes superseded memories
- `state_debug` (boolean): Say which memories the state filter hid, and why
- `recency_bias` (`auto`, `on` or `off`): Recency boost
- `min_score` (number 0-1) and `adaptive_floor` (boolean): Drop weak matches
- `scope_fallback` (boolean): Fill from outside the tags when they match too little

Advanced recall parameters:
- `expand_relations` (boolean): Enable graph traversal
- `expand_entities` (boolean): Multi-hop via entities
- `auto_decompose` (boolean): Generate sub-queries
- `expansion_limit` (integer 1-500): Max expanded results
- `relation_limit` (integer 1-200): Relations per seed
- `expand_min_importance` (number 0-1): Filter threshold
- `expand_min_strength` (number 0-1): Relation strength threshold
- `expand_respect_tags` (boolean): Keep expansion inside the tag filter

Context hints:
- `context` (string): e.g., "coding-style", "architecture"
- `language` (string): e.g., "python", "typescript"
- `active_path` (string): Current file path
- `context_tags` (string[]): Priority tags
- `context_types` (string[]): Priority memory types
- `priority_ids` (string[]): Specific IDs to boost

**Output Formats** ([recall-memory.ts:428-528](https://github.com/verygoodplugins/mcp-automem/blob/da55f06c1d10b063ee688f6c715770cd04edb945/src/recall-memory.ts#L428-L528)):
- `text` (default): Single-block text with all results
- `items`: One MCP content item per memory, plus a last item for notes when there are any
- `detailed`: Single-block text that adds type, confidence, dates and score
- `json`: The full fields of each result as a JSON string

### Result Formatting

[`buildRecallMemoryResponse()`](https://github.com/verygoodplugins/mcp-automem/blob/da55f06c1d10b063ee688f6c715770cd04edb945/src/recall-memory.ts#L530-L621) turns the AutoMem API response into an MCP result. Every format also returns the results as `structuredContent`, for clients that read it.

**Compact (`text` and `items`):** `text` lists each memory with its tags, importance, score and match type, then a line with the `ID:` and a line with `Created:` and `Updated:`. The `Created:` date tells a reader whether relative language in the recalled memory still refers to the current moment. It is the memory's `timestamp`, or `created_at` when there is no `timestamp`. `items` shows only the ID and the content. ([recall-memory.ts:333-353](https://github.com/verygoodplugins/mcp-automem/blob/da55f06c1d10b063ee688f6c715770cd04edb945/src/recall-memory.ts#L333-L353))

**Detailed (`detailed`):** One line per field: ID, type, `Created:`, `Updated:`, last access, importance, confidence, tags, score and match type. Metadata keys and up to 3 relations are in `structuredContent`. ([recall-memory.ts:355-376](https://github.com/verygoodplugins/mcp-automem/blob/da55f06c1d10b063ee688f6c715770cd04edb945/src/recall-memory.ts#L355-L376))

**Full (`json`):** Returns each result with its full content, metadata, relations and score components. If even the first result is too large for the response budget, it comes back as a preview and `truncation.compacted_results` is `1`. Fetch the full memory with `memory_id`. ([recall-memory.ts:596-610](https://github.com/verygoodplugins/mcp-automem/blob/da55f06c1d10b063ee688f6c715770cd04edb945/src/recall-memory.ts#L596-L610))

**Previews:** `text`, `items` and `detailed` cut content off after 400 characters and say so. Fetch the full memory with `memory_id`. ([recall-memory.ts:149-168](https://github.com/verygoodplugins/mcp-automem/blob/da55f06c1d10b063ee688f6c715770cd04edb945/src/recall-memory.ts#L149-L168))

**Response budget:** Except for an ID fetch, a response stays within about 18,000 tokens in every format. Results that don't fit are left out from the bottom of the ranking, and `truncation` in `structuredContent` says how many. Change the budget with `AUTOMEM_RECALL_TOKEN_BUDGET`.

Bridges older than v0.17.0 return the API's own response for `json`, and don't shorten content or limit the response size.

---

<span id="session-management-mcp-sse-server"></span>

## Session Management (remote bridge)

The remote bridge maintains stateful sessions for the legacy SSE transport only. The Streamable HTTP endpoint is request-scoped at AutoMem v0.18.0: it ignores incoming session IDs and creates a fresh MCP server/transport per request.

### Session State Structure

**Session Creation:**

Streamable HTTP: [server.js:410-467](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L410-L467) (fresh request-scoped transport; no stored session)

SSE: [server.js:470-516](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L470-L516). The bridge holds up to 100 streams at once (`MAX_SSE_SESSIONS`) and answers `503` beyond that.

**Session Cleanup:**

| Transport | Cleanup Strategy | TTL | Implementation |
|---|---|---|---|
| Streamable HTTP | Response close closes the per-request transport | Request lifetime | [server.js:445-447](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L445-L447) |
| SSE | Connection close, plus a sweep for sessions whose connection is gone | Until disconnect. The sweep removes disconnected sessions after 1 hour | [server.js:241-259](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L241-L259), [server.js:497-500](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L497-L500) |

A quiet stream stays open while the client is connected. Bridges older than v0.17.0 also close connected streams after 1 hour without a message.

### Event Store Implementation

**Purpose:** Provide event buffering primitives for resumable streams. At AutoMem v0.18.0, the class is present but not instantiated by the current Streamable HTTP or SSE handlers.

[server.js:111-150](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L111-L150) `InMemoryEventStore` class:

| Method | Parameters | Return | Description |
|---|---|---|---|
| `storeEvent()` | streamId, message | eventId | Store event with auto-generated ID, limit 1000 per stream |
| `replayEventsAfter()` | streamId, lastEventId | message[] | Return all events after specified ID |
| `removeStream()` | streamId | void | Delete all events for stream |
| `stopCleanup()` | — | void | Stop TTL sweep timer |

**Event ID Format:** [server.js:130-131](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L130-L131): `${streamId}-${Date.now()}-${randomUUID().slice(0, 8)}`

**TTL Sweep:** [server.js:112-124](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L112-L124). Runs every 5 minutes by default and removes streams idle > 1 hour when the helper is instantiated.

---

## Additional Features

### Health Endpoint

**Route:** `GET /health` ([server.js:337-343](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L337-L343))

**Purpose:** Railway health checks and monitoring. It returns `200` whenever the bridge is running. The body is `{"status": "ok"}` when the bridge's last check found AutoMem healthy, and `{"status": "degraded"}` otherwise. The reason is in the bridge's log. Before v0.17.0 the body also had details about AutoMem.

`GET /ready` ([server.js:347-356](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/mcp-sse-server/server.js#L347-L356)) returns `503` unless AutoMem is healthy. Don't use it as Railway's health check: the bridge's deploy would then fail whenever AutoMem is down.

### Host and Origin Checks

From v0.17.0 the bridge answers only on hostnames it knows and returns `403 Invalid Host` on any other. It knows `localhost`, the Railway public and private domains it had at startup, the host in `MCP_PUBLIC_URL` when OAuth is on, and the names in `MCP_ALLOWED_HOSTS`. After you generate a Railway domain, redeploy the bridge once.

Browser-based clients send an `Origin` header. By default the bridge accepts an origin whose hostname is one of those, and returns `403` for any other. Setting `MCP_ALLOWED_ORIGINS` replaces that rule, so list every browser origin you use, not only the new one. ChatGPT and Claude.ai call from their servers and aren't affected.

---

<span id="deployment-integration-mcp-sse-server"></span>

## Deployment Integration (remote bridge)

### Railway Configuration

The MCP Bridge deploys as a separate service alongside the AutoMem API service.

**Connection settings:**

| Variable | Example | Purpose |
|---|---|---|
| `PORT` | `8080` | Express listener port, defaults to `8080` when unset |
| `AUTOMEM_API_URL` | `http://automem.railway.internal:8001` | Internal AutoMem API endpoint. `automem` is the API service's name on Railway, so use yours if it differs |

**Optional Environment Variables:**

| Variable | Default | Purpose |
|---|---|---|
| `UPSTREAM_TIMEOUT_MS` | `15000` | Timeout for a request to AutoMem |
| `UPSTREAM_MAX_RETRIES` | `2` | Maximum retries on eligible failures |
| `HEALTH_TIMEOUT_MS` | `5000` | Timeout for an upstream health probe |
| `MCP_OAUTH_SECRET` | None | Turns on [OAuth sign-in](#oauth-sign-in). At least 32 characters, or the bridge doesn't start |
| `MCP_PUBLIC_URL` | The Railway domain | Public `https://` address. Set it when you use a custom domain with OAuth |
| `MCP_OAUTH_REVOKED_GRANTS` | None | Grant ids to refuse, comma-separated |
| `MCP_OAUTH_NOT_BEFORE` | None | Refuse OAuth sign-ins older than this time |
| `MCP_OAUTH_ACCESS_TTL_SECONDS` | `3600` | Access token lifetime |
| `MCP_OAUTH_REFRESH_TTL_DAYS` | `90` | Refresh token lifetime |
| `MCP_ALLOWED_HOSTS` | None | Extra hostnames to answer on, comma-separated |
| `MCP_ALLOWED_ORIGINS` | None | Browser origins to accept, comma-separated |
| `RATE_LIMIT_MAX` | `300` | Requests per minute from one IP address |
| `RATE_LIMIT_SSE_MAX` | `20` | New SSE streams per minute from one IP address |
| `RATE_LIMIT_READY_MAX` | `30` | `/ready` requests per minute from one IP address |
| `RATE_LIMIT_OAUTH_SIGNIN_MAX` | `10` | OAuth sign-in attempts per minute from one IP address |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Length of the rate limit window |
| `TRUST_PROXY_HOPS` | `1` | Proxies in front of the bridge, used to find the client's IP address |
| `MAX_SSE_SESSIONS` | `100` | SSE streams open at once |
| `JSON_BODY_LIMIT` | `1mb` | Largest request body |
| `READY_CACHE_TTL_MS` | `8000` | How long `/ready` reuses its last check |
| `AUTOMEM_RECALL_TOKEN_BUDGET` | `18000` | Size limit for one `recall_memory` response, in estimated tokens |

Don't set `AUTOMEM_API_TOKEN` on the bridge. See the warning under [Authentication Flow](#authentication-flow).

**Railway Template Setup:** [docs/RAILWAY_DEPLOYMENT.md](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/docs/RAILWAY_DEPLOYMENT.md). One-click deployment includes the bridge by default.

**Manual Setup:** Add service with root directory `mcp-sse-server`, auto-detects Dockerfile.

**Internal Networking:** Uses `*.railway.internal` domains for service-to-service communication (IPv6).

### Network Architecture

**Port Configuration:**
- MCP Bridge: External `:443` (HTTPS) → Internal `:8080` (HTTP)
- AutoMem API: Internal `:8001` (HTTP only, no public domain by default)
- FalkorDB: Internal `:6379` (Redis protocol, no public access)

:::caution[Common Issue: PORT Mismatch]
The AutoMem API listens on `PORT` and falls back to `8001` only when it is unset ([`run_default_server()`](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/runtime_wiring.py#L82-L84)). `ECONNREFUSED` errors from the MCP bridge usually mean the port in the bridge's `AUTOMEM_API_URL` does not match the port the memory service is actually listening on. Keep the memory service's `PORT` and the port in `AUTOMEM_API_URL` identical (the examples above use `8001`), and set `PORT=8001` explicitly on the memory service rather than relying on the fallback.
:::

### Cost Optimization

**Resource Sizing:**

| Component | CPU | Memory | Monthly Cost |
|---|---|---|---|
| Remote MCP bridge | 0.25 vCPU | 256 MB | ~$2-3 |
| AutoMem API | 0.5 vCPU | 512 MB | ~$5 |
| FalkorDB | 1 vCPU | 1 GB | ~$10 |

:::tip
You can delete the bridge service to save $2-3/month only if every app you use connects in [Local mode](/docs/getting-started/choose-your-connection/#three-ways-to-connect). Cloud apps need the bridge, and so does any desktop app or CLI that signs in with OAuth or sends a header.
:::

---

## Security Considerations

**Token Exposure:**
- Never put the token in a URL. Query parameter auth (`?api_token=`) ends up in logs, and the bridge rejects it from v0.17.0
- Send the token in a header (`Authorization: Bearer`)
- Proxies can log request URLs

**Network Isolation:**
- MCP bridge has public domain (required for cloud AI platforms)
- Keep the API internal when all clients use the bridge. Local MCP packages and direct API consumers need a route to the API
- FalkorDB never exposed publicly

**Token Rotation:**
- Update `AUTOMEM_API_TOKEN` on the memory service, then update the key in local clients and static headers. OAuth clients must sign in again at the next refresh (within an hour by default)
- The bridge service shouldn't hold a copy of the token (see the warning under Authentication), so there is nothing to rotate on it

---

## Choosing the Right Integration

| Scenario | Mode | What it uses |
|---|---|---|
| AutoMem in Docker on your own machine | Local | The `mcp-automem` npm package |
| Hosted AutoMem, with Claude Code, Claude Desktop, Grok Build desktop, Codex and other apps that can sign in | Remote, OAuth. Local if the bridge has OAuth off | The MCP bridge, or the npm package for Local |
| ChatGPT on the web or your phone, Claude.ai, ElevenLabs, any cloud AI with remote MCP support (including Grok Bot) | Remote, OAuth. ElevenLabs can't sign in and uses Remote, header | The MCP bridge |
| Unattended runs, such as CI | Local, or Remote, header | The npm package, or the MCP bridge |

[Choose Your Connection](/docs/getting-started/choose-your-connection/) explains the modes and lists [what each host supports](/docs/getting-started/choose-your-connection/#what-each-host-supports).

For platform-specific integration guides, see [Platform Integrations](/docs/platforms/claude-desktop/).
