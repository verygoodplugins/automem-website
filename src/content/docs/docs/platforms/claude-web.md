---
title: Claude.ai (Web)
description: Connect AutoMem to Claude.ai web via remote MCP or SSE sidecar.
sidebar:
  order: 6
---

Claude.ai (web) and Claude mobile apps (iOS/Android) connect to AutoMem through a **remote MCP sidecar** — a separately deployed HTTPS service that bridges the MCP protocol to AutoMem's HTTP API. This is required because cloud-based Claude cannot spawn local processes.

Claude's custom connector can send a request header, so your token never has to go in the URL.

---

## Architecture

```mermaid
graph TB
    subgraph "Remote MCP (HTTP/SSE Transport)"
        CW["Claude.ai Web / Claude Mobile"]
        SIDECAR["MCP Sidecar (separate deployment) — POST /mcp / GET /mcp/sse"]
        AUTOMEM["AutoMem API :8001"]

        CW -->|"HTTPS"| SIDECAR
        SIDECAR -->|"HTTP"| AUTOMEM
    end
```

The sidecar service (`mcp-sse-server`) is included in the AutoMem server repository. It implements:
- **Streamable HTTP** (recommended): `POST /mcp` — stateless MCP-over-HTTP, MCP protocol version 2025-03-26
- **SSE** (legacy): `GET /mcp/sse` — server→client event stream, MCP protocol version 2024-11-05

Only the SSE transport keeps server-side sessions: each connection is registered in memory under a `sessionId`, and the client sends that ID with every `POST /mcp/messages`. Streamable HTTP is stateless. Every `/mcp` request builds a new server and transport with no session ID generator and no event store, any `Mcp-Session-Id` header is ignored, and the sidecar does not resume streams or replay events after a reconnect, so a `Last-Event-ID` header has no effect.

Source: [server.js:1051-1085](https://github.com/verygoodplugins/automem/blob/5df0b83eb37a34b1206f89bf5d52190fe5a6ccdb/mcp-sse-server/server.js#L1051-L1085) (Streamable HTTP), [server.js:1119-1128](https://github.com/verygoodplugins/automem/blob/5df0b83eb37a34b1206f89bf5d52190fe5a6ccdb/mcp-sse-server/server.js#L1119-L1128) (SSE sessions)

---

## Prerequisites

1. A deployed AutoMem service
2. The MCP sidecar deployed and accessible over HTTPS
3. A Claude.ai account (Pro recommended for MCP features)

---

## Deploy the MCP Sidecar

**Sidecar environment variables:**

| Variable | Purpose |
|----------|---------|
| `AUTOMEM_API_URL` | AutoMem service URL |
| `PORT` | Listen port (default: `8080`) |

`AUTOMEM_ENDPOINT` is supported as a legacy alias for `AUTOMEM_API_URL`.

:::danger[Leave AUTOMEM_API_TOKEN off the sidecar]
The sidecar treats `AUTOMEM_API_TOKEN` in its own environment as a default token. With it set, a request that carries no token at all is served with it, so anyone who finds the sidecar's URL can read and write your memories. The Railway template sets it on the sidecar for you, so check the sidecar's variables even if you never added one. Keep the variable on the memory service and remove it from the sidecar: [Close an open sidecar](/docs/reference/authentication/#close-an-open-sidecar).
:::

**Railway deployment (recommended):**
1. Deploy via Railway one-click template
2. Before anything else, open the sidecar service (`mcp-automem` in the current template), go to Variables, delete `AUTOMEM_API_TOKEN` and let the service redeploy. The template sets it there, and a sidecar that already has a public domain answers requests with no token until it is gone. If the service's health check path is `/ready`, change it to `/health` first
3. On the same service, go to Settings → Networking → Generate Domain (skip this if it already has one)
4. Your sidecar URL will be: `https://your-mcp-bridge.up.railway.app`

:::caution
The sidecar's `AUTOMEM_API_URL` must point at the port the memory service listens on. The memory service reads `PORT` and falls back to `8001` only when it is unset ([runtime_wiring.py:82](https://github.com/verygoodplugins/automem/blob/5df0b83eb37a34b1206f89bf5d52190fe5a6ccdb/automem/runtime_wiring.py#L82)). Keep the memory service's `PORT` and the port in `AUTOMEM_API_URL` identical; a mismatch makes the sidecar's tool calls fail with connection errors.

On Railway, set `PORT=8001` on the memory service (see the [Railway guide](/docs/deployment/railway/)) and use internal DNS for `AUTOMEM_API_URL`: `http://memory-service.railway.internal:8001`
:::

**Sidecar endpoints:**

| Endpoint | Method | Transport | Purpose |
|----------|--------|-----------|---------|
| `/mcp` | POST | Streamable HTTP | Stateless MCP over HTTP (recommended) |
| `/mcp/sse` | GET | SSE | Server→client event stream (legacy) |
| `/mcp/messages?sessionId=<id>` | POST | SSE | Client→server JSON-RPC (legacy) |
| `/health` | GET | HTTP | Health probe |

---

## Connect Claude.ai Web

1. On claude.ai, open the [Connectors directory](https://claude.ai/customize/connectors), select **Add**, then **Add custom connector**.
2. Enter `https://your-mcp-bridge.up.railway.app/mcp` as the server URL. Nothing goes after `/mcp`.
3. For sign-in pick **API key**, send it as `Authorization: Bearer`, and paste your AutoMem API token. If your dialog has no API key option, choose **No sign-in** and add a header named `authorization` under **Request headers**, with the value `Bearer YOUR_AUTOMEM_TOKEN`. Claude sends that value exactly as typed, so the `Bearer ` prefix is yours to include. Don't leave the dialog on OAuth. OAuth keeps the `Authorization` header for itself.
4. Ask Claude to recall something from AutoMem, for example "What do you remember about me?", and check that it called `recall_memory`. If the [no-token check](/docs/reference/authentication/#close-an-open-sidecar) answered `401`, a recall that works proves your token is arriving. A health check doesn't, because `check_database_health` never tests the token.

Claude won't let you edit a connector's sign-in settings later. To change the token or the URL, remove the connector and add it again. The dialog comes in a few forms and its labels vary. Anthropic's own steps, Team and Enterprise included, are in [Add a connector that isn't in the directory](https://claude.com/docs/connectors/custom/add-unlisted).

**SSE (fallback):** `https://your-mcp-bridge.up.railway.app/mcp/sse` takes the same header.

---

## Connect Claude Mobile (iOS/Android)

Add the connector once on claude.ai and it follows your account into Claude Desktop and the mobile apps.

---

## Authentication Options

Send the token in a request header. Either of these works:

- `Authorization: Bearer YOUR_AUTOMEM_TOKEN`
- `X-API-Key: YOUR_AUTOMEM_TOKEN`

:::caution
Never put the token in the URL. A URL with `?api_token=` in it ends up in server logs, proxy logs, browser history and screenshots. Older versions of this page had you connect that way. If yours still does, see [If your connector URL still has a token in it](/docs/reference/authentication/#if-your-connector-url-still-has-a-token-in-it).
:::

**Token extraction priority** (sidecar `getAuthToken()` function):
1. `Authorization: Bearer <token>` header
2. `X-API-Key: <token>` header
3. `X-API-Token: <token>` header
4. `?api_key=<token>` query parameter
5. `?apiKey=<token>` query parameter
6. `?api_token=<token>` query parameter

`getAuthToken()` checks only those six sources. When it finds none, the `/mcp` and `/mcp/sse` route handlers fall back to the sidecar's `AUTOMEM_API_TOKEN` environment variable, and they answer `401` if that is unset too. A token sent by the client therefore takes precedence over the environment variable. The sidecar only checks that a token is present; whichever one it uses is forwarded to AutoMem as a `Bearer` token, which AutoMem checks against its own API token when one is configured (on every endpoint except `/health`, so `check_database_health` does not test the token).

Source: [getAuthToken()](https://github.com/verygoodplugins/automem/blob/5df0b83eb37a34b1206f89bf5d52190fe5a6ccdb/mcp-sse-server/server.js#L908-L916), [`/mcp` fallback](https://github.com/verygoodplugins/automem/blob/5df0b83eb37a34b1206f89bf5d52190fe5a6ccdb/mcp-sse-server/server.js#L1067-L1071), [`/mcp/sse` fallback](https://github.com/verygoodplugins/automem/blob/5df0b83eb37a34b1206f89bf5d52190fe5a6ccdb/mcp-sse-server/server.js#L1106-L1109)

That list documents what the released sidecar reads. It isn't a menu. Use a header. The query parameters put your token in logs, and the environment fallback is the reason `AUTOMEM_API_TOKEN` has to stay off the sidecar: with it set, a request with no token never reaches the `401`. Both go away in a later release. [automem #312](https://github.com/verygoodplugins/automem/pull/312) is merged and, as of 2026-12-24, not in a tagged release yet.

---

## Available Memory Tools

All six AutoMem tools are available via remote MCP:

| Tool | Type | Description |
|------|------|-------------|
| `store_memory` | Write | Store content with tags, importance, metadata |
| `recall_memory` | Read | Hybrid search (semantic + keyword + tags + time) |
| `associate_memories` | Write | Create typed relationships between memories |
| `update_memory` | Write | Modify existing memory fields |
| `delete_memory` | Write/Destructive | Permanently remove a memory |
| `check_database_health` | Read | Check FalkorDB and Qdrant connection status |

The `recall_memory` tool supports advanced parameters including `expand_relations`, `expand_entities`, `auto_decompose`, `expand_min_importance`, `expand_min_strength`, `context`, `language`, `active_path`, `context_tags`, `context_types`, and `priority_ids`.

---

## Verification

Test the connection:

```
Check the health of the AutoMem service
```

Test storing and recalling:

```
Store a memory: I prefer concise responses without unnecessary preamble.
```

```
What are my communication preferences?
```

---

## Migrating from SSE to Streamable HTTP

Streamable HTTP is the recommended transport. To migrate:

**Before (SSE):**
```
https://your-mcp-bridge.up.railway.app/mcp/sse
```

**After (Streamable HTTP):**
```
https://your-mcp-bridge.up.railway.app/mcp
```

The header stays the same.

Benefits of Streamable HTTP:
- Each JSON-RPC request is answered in the body of its own `POST /mcp`, with no `GET /mcp/sse` stream to open first
- No `sessionId` management needed: the endpoint keeps no session and ignores any `Mcp-Session-Id` header

Streamable HTTP on this sidecar cannot resume a stream with `Last-Event-ID` (see [Reconnecting](#reconnecting-streamable-http)).

---

## Troubleshooting

### Claude.ai cannot connect to MCP endpoint

1. Check sidecar health: `curl https://your-mcp-bridge.up.railway.app/health`
2. Verify DNS resolves for your domain
3. Ensure valid TLS certificate (Railway auto-provisions)
4. Check firewall allows HTTPS (443)

### 401 Unauthorized

1. Check that the connector sends the token in a header. A sidecar with no `AUTOMEM_API_TOKEN` of its own answers `401` to any request that arrives without one
2. Check that the token is the memory service's `AUTOMEM_API_TOKEN`
3. Test token against an endpoint that checks it (`/health` does not): `curl -H "Authorization: Bearer $TOKEN" "https://your-automem.up.railway.app/recall?query=test&limit=1"`

### SSE connection drops

The sidecar sends heartbeats every 20 seconds to maintain SSE connections. If Claude.ai drops the connection before 20 seconds:
- Check if a reverse proxy is buffering the SSE stream
- The sidecar sets anti-buffering headers (`X-Accel-Buffering: no`, `Cache-Control: no-cache, no-transform`)
- Consider switching to Streamable HTTP transport

### Reconnecting (Streamable HTTP)

The sidecar does not replay missed events. Each `/mcp` request gets its own transport, created without an event store, so a `Last-Event-ID` header has no effect and there is no stream to resume. The `InMemoryEventStore` class in `server.js` is defined but never attached to a transport ([server.js:223-263](https://github.com/verygoodplugins/automem/blob/5df0b83eb37a34b1206f89bf5d52190fe5a6ccdb/mcp-sse-server/server.js#L223-L263)). A client that reconnects simply sends a new `POST /mcp`; the sidecar keeps no session between requests.

---

## Related Platforms

Other cloud platforms using the same remote MCP sidecar:
- [ChatGPT](/docs/platforms/chatgpt/): no header field, so it can't connect safely yet
- [ElevenLabs](/docs/platforms/elevenlabs/) — SSE with header auth, 30s idle timeout handled by heartbeat
