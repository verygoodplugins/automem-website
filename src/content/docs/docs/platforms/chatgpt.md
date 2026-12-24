---
title: ChatGPT
description: ChatGPT can't connect to AutoMem safely yet. Why, and what to do if you already connected it.
sidebar:
  order: 5
---

ChatGPT connects to AutoMem through a **remote MCP sidecar** — a separately deployed HTTP service that translates MCP protocol requests to AutoMem API calls. This is required because ChatGPT is cloud-based and cannot spawn local processes.

:::danger[ChatGPT can't connect safely yet]
ChatGPT's connector has no field for a request header, and this guide no longer tells you to put your token in the URL. OAuth sign-in for the sidecar is merged but not in a release yet. Until it ships, ChatGPT has no supported path. Details are under [Connect ChatGPT](#connect-chatgpt).
:::

---

## Architecture

```mermaid
graph TB
    subgraph "Remote MCP (HTTP/SSE Transport)"
        CGP["ChatGPT Developer Mode"]
        SIDECAR["MCP Sidecar (separate deployment) — POST /mcp / GET /mcp/sse"]
        AUTOMEM["AutoMem API :8001"]

        CGP -->|"HTTP POST"| SIDECAR
        SIDECAR -->|"HTTP"| AUTOMEM
    end
```

- **Local MCP** (Claude Desktop, Cursor, Claude Code): AI platform → stdio → MCP server → AutoMem API
- **Remote MCP** (ChatGPT, Claude.ai, ElevenLabs): AI platform → HTTPS → MCP sidecar → AutoMem API

The MCP sidecar is part of the AutoMem server repository (`mcp-sse-server/`), deployed separately from your local tools.

---

## Prerequisites

1. A deployed AutoMem service (see [deployment guide](/docs/getting-started/introduction/))
2. The MCP sidecar deployed and accessible over HTTPS
3. A ChatGPT Plus, Pro, Team, or Enterprise account (Developer Mode required)

---

## Deploy the MCP Sidecar

The sidecar is included in the AutoMem Railway one-click template. For manual deployment:

**Sidecar environment variables:**

| Variable | Purpose |
|----------|---------|
| `AUTOMEM_API_URL` | AutoMem service URL (e.g., `http://memory-service.railway.internal:8001`) |
| `PORT` | Server listen port (default: `8080`) |

Leave `AUTOMEM_API_TOKEN` off the sidecar. With it set, the sidecar serves requests that carry no token at all. See [Close an open sidecar](/docs/reference/authentication/#close-an-open-sidecar).

**Railway deployment:**
1. Deploy via Railway one-click template (includes sidecar)
2. Before anything else, open the sidecar service (`mcp-automem` in the current template), go to Variables, delete `AUTOMEM_API_TOKEN` and let the service redeploy. The template sets it there, and a sidecar that already has a public domain answers requests with no token until it is gone. If the service's health check path is `/ready`, change it to `/health` first
3. On the same service, go to Settings → Networking → Generate Domain (skip this if it already has one)
4. Note the public URL: `https://your-mcp-bridge.up.railway.app`

:::caution
On Railway, use the internal DNS (`http://memory-service.railway.internal:8001`) for `AUTOMEM_API_URL` to avoid egress charges. The memory service listens on `PORT` and falls back to `8001` only when `PORT` is unset ([`run_default_server()`](https://github.com/verygoodplugins/automem/blob/5df0b83eb37a34b1206f89bf5d52190fe5a6ccdb/automem/runtime_wiring.py#L81-L83)), so the port in `AUTOMEM_API_URL` must match the port the service is actually listening on. Set `PORT=8001` explicitly on the memory service rather than relying on the fallback.
:::

**Sidecar endpoints:**

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/mcp` | POST | Streamable HTTP — full-duplex MCP (recommended) |
| `/mcp/sse` | GET | SSE stream — server→client events (legacy) |
| `/mcp/messages?sessionId=<id>` | POST | SSE client→server messages (legacy) |
| `/health` | GET | Service health probe |

---

## Connect ChatGPT

Not yet. ChatGPT's custom MCP connector offers OAuth or no authentication. It has no field for a request header, so there is nowhere safe to put the token.

OAuth sign-in for the sidecar merged as [automem #315](https://github.com/verygoodplugins/automem/pull/315) on 2026-12-24. No tagged release includes it yet, and these docs follow releases. Once a release does, OAuth stays off until you switch it on for the sidecar. With it on, ChatGPT connects to the plain `/mcp` URL and you paste your token once on a sign-in page.

### If you already connected ChatGPT with a token in the URL

1. Remove the connector from ChatGPT. It can't be moved to a header.
2. Rotate `AUTOMEM_API_TOKEN` on the memory service. Removing the connector doesn't retire the old URL. The released sidecar still accepts it, and copies of it can sit in request logs. Don't put this off if the URL was ever shared, pasted into a chat or caught in a screenshot. Every other client that uses the token needs the new value afterwards.
3. Check that your sidecar isn't answering requests that carry no token: [Close an open sidecar](/docs/reference/authentication/#close-an-open-sidecar).

---

## Available Memory Tools

All six AutoMem tools are available via remote MCP:

| Tool | Description |
|------|-------------|
| `store_memory` | Store content with tags, importance, and metadata |
| `recall_memory` | Hybrid search (semantic + keyword + tags + time) |
| `associate_memories` | Create typed relationships between memories |
| `update_memory` | Modify existing memory fields |
| `delete_memory` | Permanently remove a memory |
| `check_database_health` | Check FalkorDB and Qdrant connection status |

---

## Verification

Test the connection by asking ChatGPT:

```
Check the health of the AutoMem service
```

Then test storing and recalling:

```
Store a memory: I prefer dark mode in all applications

What are my preferences?
```

---

## Troubleshooting

### ChatGPT cannot connect to the MCP endpoint

1. Verify the sidecar is running: `curl https://your-mcp-bridge.up.railway.app/health`
2. Check DNS resolves for your domain
3. Ensure HTTPS (port 443) is open — ChatGPT requires TLS
4. Verify TLS certificate is valid (Railway domains use wildcard certs automatically)

### 401 Unauthorized

1. A `401` from the sidecar means the request carried no token. ChatGPT can't send one in a header, which is why it can't connect yet (see [Connect ChatGPT](#connect-chatgpt))
2. Test the token directly against an endpoint that checks it (`/health` does not): `curl -i -H "Authorization: Bearer $TOKEN" "https://your-automem.up.railway.app/recall?limit=1"`. A `401` means AutoMem rejected the token.

### Memory service connection errors (502/504)

**Symptom in sidecar logs:**
```
[AutoMem] Fetch failed for http://memory-service.railway.internal:8001/memory:
Error: connect ECONNREFUSED fd12:ca03:42be:0:1000:50:1079:5b6c:8001
```

| Cause | Solution |
|-------|---------|
| Memory service listening on a different port | Set `PORT=8001` explicitly on the memory service so it matches the port in `AUTOMEM_API_URL`, then redeploy (AutoMem uses `8001` only when `PORT` is unset) |
| Wrong internal hostname | Update to `memory-service.railway.internal:8001` |
| Service not running | Check Railway dashboard for deployment status |

### Variable resolution failures

**Symptom:** Logs show literal `${{...}}` syntax:
```
[AutoMem] GET http://${{FalkorDB.RAILWAY_PRIVATE_DOMAIN}}:6379/health
```

Railway variable references (`${{...}}`) only work in template deployments. Use hardcoded values for manual service configuration.

### SSE connection drops

If using SSE transport (legacy), the sidecar sends heartbeats every 20 seconds. Some proxies buffer SSE streams — ensure your proxy is configured for streaming responses.

Consider switching to Streamable HTTP (`/mcp`) instead of SSE (`/mcp/sse`) for better reliability.

---

## Security Notes

- Never put the token in a URL. URL-based tokens (`?api_token=`) appear in server logs and browser history
- ChatGPT's connector UI does not support custom headers, so ChatGPT waits for OAuth
- Leave `AUTOMEM_API_TOKEN` off the sidecar. With it set, the sidecar serves requests that carry no token
- Use Railway's private networking to keep the sidecar-to-AutoMem communication internal
- Rotate your `AUTOMEM_API_TOKEN` periodically, and right away if it was ever in a connector URL

---

## Related Platforms

Other cloud-based platforms using the same remote MCP sidecar:
- [Claude.ai (Web)](/docs/platforms/claude-web/) — supports header-based auth
- [ElevenLabs](/docs/platforms/elevenlabs/) — uses SSE transport with header auth
