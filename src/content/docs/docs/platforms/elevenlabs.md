---
title: ElevenLabs
description: Connect AutoMem to ElevenLabs via remote MCP.
sidebar:
  order: 9
---

ElevenLabs Agents connect to AutoMem through the same **remote MCP bridge** used by other cloud platforms (ChatGPT, Claude.ai). ElevenLabs supports custom HTTP headers, so the token goes in an `Authorization` header and stays out of the URL. [Claude.ai (Web)](/docs/platforms/claude-web/) can use OAuth or a request header. [ChatGPT](/docs/platforms/chatgpt/) has no header field and signs in with OAuth instead.

:::note
ElevenLabs has a **30-second idle timeout**. The bridge's SSE transport sends heartbeats every 20 seconds to keep the connection alive. Streamable HTTP is also supported.
:::

---

## Architecture

The MCP bridge connects ElevenLabs voice agents to AutoMem's HTTP API:

```mermaid
graph TB
    subgraph "Remote MCP (HTTP/SSE Transport)"
        EL["ElevenLabs Agents Platform"]
        BRIDGE["MCP bridge — POST /mcp / GET /mcp/sse"]
        AUTOMEM["AutoMem API :8001"]

        EL -->|"HTTPS + Bearer token"| BRIDGE
        BRIDGE -->|"HTTP"| AUTOMEM
    end
```

---

## Prerequisites

1. A deployed AutoMem service
2. The MCP bridge deployed and accessible over HTTPS
3. An ElevenLabs account with Agents access

---

<span id="deploy-the-mcp-sidecar"></span>

## Deploy the MCP Bridge

The bridge is included in the AutoMem Railway one-click template. See [Claude.ai (Web)](/docs/platforms/claude-web/) for full deployment instructions.

**Bridge environment variables:**

| Variable | Purpose |
|----------|---------|
| `AUTOMEM_API_URL` | AutoMem service URL |
| `PORT` | Listen port (default: `8080`) |

Leave `AUTOMEM_API_TOKEN` off the MCP bridge. From v0.17.0 the bridge doesn't read it. An older bridge uses it to serve requests that carry no token at all. See [Close an open MCP bridge](/docs/reference/authentication/#close-an-open-mcp-bridge).

**ElevenLabs-specific note:** The SSE transport heartbeat (every 20 seconds) is specifically designed to keep connections alive past ElevenLabs' 30-second idle timeout. Ensure the bridge deployment does not have its own idle timeout shorter than 30 seconds.

---

## Connect ElevenLabs Agent

Configure the MCP server in your ElevenLabs Agent settings:

Send the token in the `Authorization` header:

- **Server URL:** `https://your-mcp-bridge.up.railway.app/mcp/sse`
- **Custom Header Name:** `Authorization`
- **Custom Header Value:** `Bearer YOUR_AUTOMEM_TOKEN`

Or using Streamable HTTP:

- **Server URL:** `https://your-mcp-bridge.up.railway.app/mcp`
- **Custom Header Name:** `Authorization`
- **Custom Header Value:** `Bearer YOUR_AUTOMEM_TOKEN`

:::caution
Never put the token in the server URL. A URL with `?api_token=` in it ends up in server logs, reverse proxy logs, and potentially in ElevenLabs' own analytics. Older versions of this page offered that as an option. If your agent still uses it, see [If your connector URL still has a token in it](/docs/reference/authentication/#if-your-connector-url-still-has-a-token-in-it).
:::

---

## Voice Agent Memory Patterns

ElevenLabs voice agents benefit from memory in several ways:

**User preference recall** — Remember communication preferences across sessions:
```
recall_memory(
  tags: ["preference", "elevenlabs"],
  limit: 5
)
```

**Context continuity** — Resume conversations with context from previous sessions:
```
recall_memory(
  query: "last conversation with this user",
  time_query: "last 7 days"
)
```

**Knowledge persistence** — Store facts the user shares:
```
store_memory(
  content: "User's name is Alex. Prefers brief responses.",
  type: "Preference",
  importance: 0.9,
  tags: ["elevenlabs", "user-preferences"]
)
```

---

## Available Memory Tools

All six AutoMem tools are accessible to ElevenLabs agents:

| Tool | Description |
|------|-------------|
| `store_memory` | Store voice-captured information |
| `recall_memory` | Find relevant memories for current conversation |
| `associate_memories` | Create relationships between related memories |
| `update_memory` | Update existing memory content or metadata |
| `delete_memory` | Remove a specific memory |
| `check_database_health` | Verify AutoMem service is running |

---

## Connection Stability

ElevenLabs has a **30-second idle timeout** on SSE connections. The bridge handles this automatically:

- SSE heartbeats sent every **20 seconds** (within the 30s timeout window)
- Heartbeat format: `: ping\n\n` (SSE comment, not a data event)
- Anti-buffering headers set: `X-Accel-Buffering: no`, `Cache-Control: no-cache, no-transform`

If you observe connection drops:
1. Check that no intermediate proxy is buffering the SSE stream
2. Verify the proxy passes through SSE headers
3. Consider using Streamable HTTP (`/mcp`) instead of SSE (`/mcp/sse`)

---

## Verification

Test the connection through your ElevenLabs agent:

```
"Check the health of the AutoMem service"
```

Test memory:

```
"Remember that I prefer concise responses."
"What are my preferences?"
```

---

## Troubleshooting

### Agent cannot connect

1. Verify bridge health: `curl https://your-mcp-bridge.up.railway.app/health`. It returns `200` whenever the bridge process is up, even if AutoMem is down, so read the body: `{"status": "ok"}` means the bridge's last check found AutoMem healthy. `{"status": "degraded"}` means AutoMem was unreachable, reported itself degraded, or hasn't been checked yet. The reason is in the bridge's log, under `health_probe_failed` or `health_probe_ok`. That check runs at startup and every 30 seconds by default. `GET /ready` repeats the check when the last one is more than 8 seconds old, and returns `503` unless AutoMem reports healthy.
2. Check TLS certificate is valid
3. Ensure port 443 is reachable from ElevenLabs' servers

If `/health` also returns an `upstream` field, the bridge is older than v0.17.0. On those versions, `upstream: unconfigured` and a `503` from `/ready` are the expected readings once `AUTOMEM_API_TOKEN` is off the bridge, not a fault.

A `403` with `Invalid Host` means the bridge doesn't know the domain you called. Redeploy it if you just generated the domain on Railway, or add a custom domain to `MCP_ALLOWED_HOSTS`.

### 401 Unauthorized

1. Verify the header name is exactly `Authorization` and value is `Bearer YOUR_TOKEN`
2. Test the token against AutoMem directly, not through the bridge: `curl -i -H "Authorization: Bearer $TOKEN" "https://your-automem.up.railway.app/recall?query=test&limit=1"`. A `401` means AutoMem rejected the token; a `200` means the token was accepted. Do not use `/health` for this: neither the bridge's `/health` nor AutoMem's own `/health` checks the token.

The bridge itself returns `401` when a request carries no token in a header. A token in the URL is ignored. A token that is present but wrong is forwarded to AutoMem. Connecting and listing tools still succeed, and a tool call that reads or writes memories fails with an MCP tool error (for example `AutoMem error: Unauthorized`) instead of an HTTP `401` from the bridge. `check_database_health` can still succeed with a wrong token, because AutoMem's `/health` does not check it.

A bridge older than v0.17.0 behaves differently when `AUTOMEM_API_TOKEN` is set on it: a request with no token uses that token, so anyone who has the bridge's URL gets in. See [Close an open MCP bridge](/docs/reference/authentication/#close-an-open-mcp-bridge).

### Connection drops during agent conversation

The SSE heartbeat (every 20 seconds) should prevent ElevenLabs' 30-second timeout. If drops persist:
- Switch to Streamable HTTP (`/mcp`) — lower latency, no idle timeout issues
- Update a bridge older than v0.17.0. It closes a connected stream after 1 hour without a message. From v0.17.0 a quiet stream stays open while the client is connected

### Memory service unreachable

When AutoMem is unreachable or returns an error, the bridge does not turn it into an HTTP `502`. The tool call comes back as an MCP tool error (`isError: true`) whose text describes the failure, for example `AutoMem error: fetch failed`, `AutoMem request timed out`, or `AutoMem service is temporarily unavailable`.

Verify `AUTOMEM_API_URL` in bridge environment variables points to the correct AutoMem service. On Railway, use the internal hostname, for example `http://automem.railway.internal:8001`. `automem` is the API service's name in the Railway template, so use yours if it differs. If `AUTOMEM_API_URL` is not set, the bridge falls back to the legacy `AUTOMEM_ENDPOINT`, then to `http://127.0.0.1:8001`, instead of reporting a configuration error, so a missing variable usually shows up as this same tool error.

---

## Related Platforms

Other cloud platforms using the same MCP bridge:
- [ChatGPT](/docs/platforms/chatgpt/): OAuth sign-in
- [Claude.ai (Web)](/docs/platforms/claude-web/) supports OAuth and header authentication
