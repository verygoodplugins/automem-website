---
title: Claude.ai (Web)
description: Connect AutoMem to Claude.ai web through the remote MCP bridge.
sidebar:
  order: 6
---

Claude.ai (web) and Claude mobile apps (iOS/Android) connect to AutoMem through a **remote MCP bridge** — a separately deployed HTTPS service that translates the MCP protocol to AutoMem's HTTP API. This is required because cloud-based Claude cannot spawn local processes.

Claude's custom connector can send a request header or sign in with OAuth, so your token never has to go in the URL. OAuth needs a bridge on v0.17.0 or later.

---

## Architecture

```mermaid
graph TB
    subgraph "Remote MCP (HTTP/SSE Transport)"
        CW["Claude.ai Web / Claude Mobile"]
        BRIDGE["MCP bridge (separate deployment) — POST /mcp / GET /mcp/sse"]
        AUTOMEM["AutoMem API :8001"]

        CW -->|"HTTPS"| BRIDGE
        BRIDGE -->|"HTTP"| AUTOMEM
    end
```

The bridge is included in the AutoMem server repository (`mcp-sse-server/`). It implements:
- **Streamable HTTP** (recommended): `POST /mcp` — stateless MCP-over-HTTP, MCP protocol version 2025-03-26
- **SSE** (legacy): `GET /mcp/sse` — server→client event stream, MCP protocol version 2024-11-05

Only the SSE transport keeps server-side sessions: each connection is registered in memory under a `sessionId`, and the client sends that ID with every `POST /mcp/messages`. Streamable HTTP is stateless. Every `/mcp` request builds a new server and transport with no session ID generator and no event store, any `Mcp-Session-Id` header is ignored, and the bridge does not resume streams or replay events after a reconnect, so a `Last-Event-ID` header has no effect.

Source: [server.js:1982-2018](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/mcp-sse-server/server.js#L1982-L2018) (Streamable HTTP), [server.js:2059-2075](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/mcp-sse-server/server.js#L2059-L2075) (SSE sessions)

---

## Prerequisites

1. A deployed AutoMem service
2. The MCP bridge deployed and accessible over HTTPS
3. A Claude.ai account (Pro recommended for MCP features)

---

<span id="deploy-the-mcp-sidecar"></span>

## Deploy the MCP Bridge

**Bridge environment variables:**

| Variable | Purpose |
|----------|---------|
| `AUTOMEM_API_URL` | AutoMem service URL |
| `PORT` | Listen port (default: `8080`) |
| `MCP_OAUTH_SECRET` | Optional. Turns on OAuth sign-in. See [Turn on OAuth](/docs/getting-started/choose-your-connection/#turn-on-oauth) |

`AUTOMEM_ENDPOINT` is supported as a legacy alias for `AUTOMEM_API_URL`.

:::danger[Leave AUTOMEM_API_TOKEN off the MCP bridge]
A bridge older than v0.17.0 treats `AUTOMEM_API_TOKEN` in its own environment as a default token. With it set, a request that carries no token at all is served with it, so anyone who finds the bridge's URL can read and write your memories. The Railway template sets it on the bridge for you, so check the bridge's variables even if you never added one. From v0.17.0 the bridge doesn't read the variable. Keep it on the memory service, and update the bridge or remove the variable from it: [Close an open MCP bridge](/docs/reference/authentication/#close-an-open-mcp-bridge).
:::

**Railway deployment (recommended):**
1. Deploy via Railway one-click template
2. Open the bridge service (`mcp-automem` in the current template), go to Variables, delete `AUTOMEM_API_TOKEN` and let the service redeploy. The template sets it there, and nothing from v0.17.0 on needs it. If you deployed before v0.17.0, follow [Close an open MCP bridge](/docs/reference/authentication/#close-an-open-mcp-bridge) instead. On an older bridge the redeploy fails if its health check path is `/ready`, so change that to `/health` first
3. On the same service, go to Settings → Networking → Generate Domain (skip this if it already has one), then redeploy the service. The bridge reads its domain at startup and answers `403 Invalid Host` on a domain it doesn't know
4. Your bridge URL will be: `https://your-mcp-bridge.up.railway.app`

:::caution
The bridge's `AUTOMEM_API_URL` must point at the port the memory service listens on. The memory service reads `PORT` and falls back to `8001` only when it is unset ([runtime_wiring.py:83](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/runtime_wiring.py#L83)). Keep the memory service's `PORT` and the port in `AUTOMEM_API_URL` identical; a mismatch makes the bridge's tool calls fail with connection errors.

On Railway, set `PORT=8001` on the memory service (see the [Railway guide](/docs/deployment/railway/)) and use internal DNS for `AUTOMEM_API_URL`: `http://automem.railway.internal:8001`. `automem` is the API service's name in the Railway template, so use yours if it differs.
:::

**Bridge endpoints:**

| Endpoint | Method | Transport | Purpose |
|----------|--------|-----------|---------|
| `/mcp` | POST | Streamable HTTP | Stateless MCP over HTTP (recommended) |
| `/mcp/sse` | GET | SSE | Server→client event stream (legacy) |
| `/mcp/messages?sessionId=<id>` | POST | SSE | Client→server JSON-RPC (legacy) |
| `/health` | GET | HTTP | Health probe |

---

## Connect Claude.ai Web

If the Claude Code installer gave you a connector link after an OAuth setup, open it and check the server address in step 1. You'll still need to sign in on the web.

1. Put your bridge's domain in this link and open it. Claude shows its **Add custom connector** dialog with the server URL filled in. Never add a token to the link.

   ```text
   https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=AutoMem&connectorUrl=https%3A%2F%2Fyour-mcp-bridge.up.railway.app%2Fmcp
   ```

   To type it yourself, open [your connectors](https://claude.ai/customize/connectors), select **Add**, then **Add custom connector**. Enter `https://your-mcp-bridge.up.railway.app/mcp` as the server URL. Nothing goes after `/mcp`.

   Check the host under **Connects to** before selecting **Continue**. The warning about an external link appears when a link fills in the form. You should see your own domain in place of `memory.example.com`.

   <img src="/img/docs/claude-connector.png" width="600" height="464" loading="lazy" alt="Claude’s Add custom connector dialog, step 1 of 2. Server URL ends in /mcp and Connects to shows the example host." />

2. Choose how to sign in:
   - **With OAuth (recommended):** choose **Sign in now** or **OAuth** depending on the [connector settings Claude shows](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), then add the connector and connect it. On the AutoMem page that opens, choose **Read and write** or **Read only**, paste your AutoMem API token and select **Connect**. This needs a bridge on v0.17.0 or later with [OAuth turned on](/docs/getting-started/choose-your-connection/#turn-on-oauth). If you also use the `automem-remote` plugin with this bridge, pick **Read and write** to store memories from `claude -p`, the Agent SDK or VS Code: [they use this connector](/docs/platforms/claude-code/#already-have-the-claudeai-connector) instead of the plugin.
   - **With a header:** pick **API key**, send it as `Authorization: Bearer`, and paste your AutoMem API token. If your dialog has no API key option, choose **No sign-in** and add a header named `authorization` under **Request headers**, with the value `Bearer YOUR_AUTOMEM_TOKEN`. Claude sends that value exactly as typed, so the `Bearer ` prefix is yours to include. Don't leave the dialog on OAuth. OAuth keeps the `Authorization` header for itself.
3. Ask Claude to recall something from AutoMem, for example "What do you remember about me?", and check that it called `recall_memory`. If the [no-token check](/docs/reference/authentication/#close-an-open-mcp-bridge) answered `401`, a recall that works proves your token is arriving. A health check doesn't, because `check_database_health` never tests the token.

Claude won't let you edit a connector's sign-in settings later. To change the token or the URL, remove the connector and add it again. The dialog comes in a few forms and its labels vary. Anthropic's own steps, Team and Enterprise included, are in [Add a connector that isn't in the directory](https://claude.com/docs/connectors/custom/add-unlisted).

**SSE (fallback):** `https://your-mcp-bridge.up.railway.app/mcp/sse` takes the same header. It doesn't accept OAuth.

### Add it from Claude Code

Claude Code can start this from a terminal. Sign in there with your Claude account first:

```bash
claude mcp add --web AutoMem "https://your-mcp-bridge.up.railway.app/mcp"
```

It opens claude.ai, where you add the connector and sign in as above. In a Claude Code session that is already open, run `/reload-plugins`, then check that `/mcp` lists the connector. The command needs a paid Claude plan and Claude Code 2.1.330 or later (2.1.332 on Team and Enterprise). On Team and Enterprise, an Owner has to add the connector for the organization first.

---

## Connect Claude Mobile (iOS/Android)

Add the connector once on claude.ai and it follows your account into Claude Desktop, the mobile apps and [Claude Code](/docs/platforms/claude-code/#already-have-the-claudeai-connector). It brings the tools only. The hooks and skill are part of the Claude Code plugins.

---

## Authentication Options

Sign in with OAuth, or send the token in a request header. Either of these headers works:

- `Authorization: Bearer YOUR_AUTOMEM_TOKEN`
- `X-API-Key: YOUR_AUTOMEM_TOKEN`

:::caution
Never put the token in the URL. A URL with `?api_token=` in it ends up in server logs, proxy logs, browser history and screenshots. Older versions of this page had you connect that way. If yours still does, see [If your connector URL still has a token in it](/docs/reference/authentication/#if-your-connector-url-still-has-a-token-in-it).
:::

**Token extraction priority** (bridge `getAuthToken()` function):
1. `Authorization: Bearer <token>` header
2. `X-API-Key: <token>` header
3. `X-API-Token: <token>` header

`getAuthToken()` reads only those three headers. It ignores a token in the URL, and the bridge never uses `AUTOMEM_API_TOKEN` from its own environment. When a request has none of the headers, `/mcp` and `/mcp/sse` answer `401`. The bridge only checks that a token is present. It is forwarded to AutoMem as a `Bearer` token, which AutoMem checks against its own API token (on every endpoint except `/health`, so `check_database_health` does not test the token). An OAuth access token is the exception: on `/mcp` the bridge verifies it and forwards the API token sealed inside it. `/mcp/sse` answers `401` to one.

Source: [getAuthToken()](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/mcp-sse-server/server.js#L1936-L1943), [resolveCaller()](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/mcp-sse-server/server.js#L1963-L1979) (`/mcp`), [`/mcp/sse` check](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/mcp-sse-server/server.js#L2038-L2046)

Bridges older than v0.17.0 also read `?api_key=`, `?apiKey=` and `?api_token=`, then fall back to their own `AUTOMEM_API_TOKEN`. The query parameters put your token in logs, and the fallback is the reason the variable has to stay off an older bridge: with it set, a request with no token never reaches the `401`.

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

A **Read only** OAuth connection gets `recall_memory` and `check_database_health` only.

From v0.17.0, the bridge's `recall_memory` takes the same parameters as the local `mcp-automem` package. That adds fetching one memory by `memory_id`, listing every memory with a tag (`tags` with `exhaustive: true`), `exclude_tags`, `state_mode`, `recency_bias` and `min_score` to the advanced parameters it already had, including `expand_relations`, `expand_entities`, `auto_decompose`, `expand_min_importance`, `expand_min_strength`, `context`, `language`, `active_path`, `context_tags`, `context_types`, and `priority_ids`.

---

## Verification

Test the connection:

```
Check the health of the AutoMem service
```

For **Read only**, ask Claude to recall a memory and check for a successful `recall_memory` call. For **Read and write**, test storing and recalling:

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

Streamable HTTP on this bridge cannot resume a stream with `Last-Event-ID` (see [Reconnecting](#reconnecting-streamable-http)).

---

## Troubleshooting

### Claude.ai cannot connect to MCP endpoint

1. Check bridge health: `curl https://your-mcp-bridge.up.railway.app/health`
2. Verify DNS resolves for your domain
3. Ensure valid TLS certificate (Railway auto-provisions)
4. Check firewall allows HTTPS (443)

### 401 Unauthorized

1. Check that the connector sends the token in a header. The bridge answers `401` to any request that arrives without one, and a token in the URL doesn't count
2. Check that the token is the memory service's `AUTOMEM_API_TOKEN`
3. Test token against an endpoint that checks it (`/health` does not): `curl -H "Authorization: Bearer $TOKEN" "https://your-automem.up.railway.app/recall?query=test&limit=1"`
4. With OAuth, look for `oauth_enabled` in the bridge's log. If Claude asks you to sign in again, the API token was rotated, `MCP_OAUTH_SECRET` changed, or the connection went unused for 90 days

### 403 Invalid Host

From v0.17.0 the bridge answers only on hostnames it knows. Right after you generate a Railway domain, redeploy the bridge once, because it reads the domain at startup. For a custom domain, set `MCP_ALLOWED_HOSTS` to the hostname, for example `memory.example.com`. With OAuth on, setting `MCP_PUBLIC_URL` covers it.

### SSE connection drops

The bridge sends heartbeats every 20 seconds to maintain SSE connections. If Claude.ai drops the connection before 20 seconds:
- Check if a reverse proxy is buffering the SSE stream
- The bridge sets anti-buffering headers (`X-Accel-Buffering: no`, `Cache-Control: no-cache, no-transform`)
- Consider switching to Streamable HTTP transport

### Reconnecting (Streamable HTTP)

The bridge does not replay missed events. Each `/mcp` request gets its own transport, created without an event store, so a `Last-Event-ID` header has no effect and there is no stream to resume. The `InMemoryEventStore` class in `server.js` is defined but never attached to a transport ([server.js:291-331](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/mcp-sse-server/server.js#L291-L331)). A client that reconnects simply sends a new `POST /mcp`; the bridge keeps no session between requests.

---

## Related Platforms

Other cloud platforms using the same remote MCP bridge:
- [ChatGPT](/docs/platforms/chatgpt/): OAuth sign-in
- [ElevenLabs](/docs/platforms/elevenlabs/) — SSE with header auth, 30s idle timeout handled by heartbeat
