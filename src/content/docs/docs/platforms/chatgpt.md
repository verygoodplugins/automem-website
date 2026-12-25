---
title: ChatGPT
description: Connect ChatGPT to AutoMem through the remote MCP sidecar with OAuth sign-in.
sidebar:
  order: 5
---

ChatGPT connects to AutoMem through a **remote MCP sidecar** — a separately deployed HTTP service that translates MCP protocol requests to AutoMem API calls. This is required because ChatGPT is cloud-based and cannot spawn local processes.

:::note[Needs AutoMem v0.17.0 or later]
ChatGPT signs in with OAuth, which the sidecar supports from [v0.17.0](https://github.com/verygoodplugins/automem/releases/tag/v0.17.0). Update the sidecar before you start. Older versions have no safe way to connect ChatGPT, because it has no field for a request header and a token must never go in the URL.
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
3. A ChatGPT account that can add a custom MCP server. OpenAI decides which plans can: see [Developer mode and MCP connectors](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-connectors)

---

## Deploy the MCP Sidecar

The sidecar is included in the AutoMem Railway one-click template. For manual deployment:

**Sidecar environment variables:**

| Variable | Purpose |
|----------|---------|
| `AUTOMEM_API_URL` | AutoMem service URL (e.g., `http://memory-service.railway.internal:8001`) |
| `PORT` | Server listen port (default: `8080`) |
| `MCP_OAUTH_SECRET` | Turns on OAuth sign-in, which ChatGPT needs. See [Turn on OAuth](#turn-on-oauth) |

Leave `AUTOMEM_API_TOKEN` off the sidecar. From v0.17.0 the sidecar doesn't read it. An older sidecar uses it to serve requests that carry no token at all. See [Close an open sidecar](/docs/reference/authentication/#close-an-open-sidecar).

**Railway deployment:**
1. Deploy via Railway one-click template (includes sidecar)
2. Open the sidecar service (`mcp-automem` in the current template), go to Variables, delete `AUTOMEM_API_TOKEN` and let the service redeploy. The template sets it there, and nothing from v0.17.0 on needs it. If you deployed before v0.17.0, follow [Close an open sidecar](/docs/reference/authentication/#close-an-open-sidecar) instead. On an older sidecar the redeploy fails if its health check path is `/ready`, so change that to `/health` first
3. On the same service, go to Settings → Networking → Generate Domain (skip this if it already has one), then redeploy the service. The sidecar reads its domain at startup and answers `403 Invalid Host` on a domain it doesn't know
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

ChatGPT connects with OAuth sign-in. You paste your AutoMem API token once, on a page your own sidecar serves. ChatGPT gets tokens issued by the sidecar and never sees the API token.

### Turn on OAuth

OAuth is off until you set a secret on the sidecar.

1. Generate a secret of at least 32 characters:

   ```bash
   openssl rand -base64 48
   ```

2. Set it as `MCP_OAUTH_SECRET` on the sidecar service. Protect it like the API token. Changing it later ends every OAuth connection.
3. Make sure the sidecar has a public domain, then redeploy it. On Railway it reads its generated domain at startup, so a domain added later needs another redeploy. With a custom domain, or on any other host, also set `MCP_PUBLIC_URL`, for example `https://memory.example.com`.
4. Check the sidecar's log for `oauth_enabled`. `oauth_disabled` means it has no public address yet.

### Add AutoMem to ChatGPT

1. In ChatGPT on the web, open **Plugins**, select **Add**, then **Add custom MCP server**.
2. Enter a name and the server URL `https://your-mcp-bridge.up.railway.app/mcp`. Nothing goes after `/mcp`.
3. Set **Authentication** to **OAuth** and select **Create as a plugin**.
4. On the AutoMem page that opens, choose **Read and write** or **Read only**, paste your AutoMem API token and select **Connect**.

These are the labels ChatGPT showed on 2026-12-24.

### If you already connected ChatGPT with a token in the URL

1. Remove the connector from ChatGPT. It can't be moved to a header.
2. Rotate `AUTOMEM_API_TOKEN` on the memory service. The old URL contains your real API token, and removing the connector doesn't change that. Copies of the URL can sit in request logs, and a sidecar older than v0.17.0 still accepts it. Don't put this off if the URL was ever shared, pasted into a chat or caught in a screenshot. Every other client that uses the token needs the new value afterwards.
3. Check that your sidecar isn't answering requests that carry no token: [Close an open sidecar](/docs/reference/authentication/#close-an-open-sidecar).
4. Once your sidecar runs v0.17.0 or later, connect again with the steps above and the new token.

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

If you chose **Read only** when you signed in, ChatGPT gets `recall_memory` and `check_database_health` only. To change that, remove the connector and sign in again. To end a connection from the sidecar's side, see [OAuth sign-in](/docs/architecture/mcp-bridge/#oauth-sign-in).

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

1. The first `401` is normal. It tells ChatGPT to start OAuth sign-in
2. If the sign-in page never opens, look for `oauth_enabled` in the sidecar's log. Without it, OAuth is off: see [Turn on OAuth](#turn-on-oauth), and check that your sidecar runs v0.17.0 or later
3. If the sign-in page rejects your token, it isn't the current `AUTOMEM_API_TOKEN` of the memory service
4. If ChatGPT asks you to sign in again later, the API token was rotated, `MCP_OAUTH_SECRET` changed, or the connection went unused for 90 days
5. Test the token directly against an endpoint that checks it (`/health` does not): `curl -i -H "Authorization: Bearer $TOKEN" "https://your-automem.up.railway.app/recall?limit=1"`. A `401` means AutoMem rejected the token.

### 403 Invalid Host

The sidecar answers only on hostnames it knows: `localhost`, its Railway domains, the host in `MCP_PUBLIC_URL`, and anything listed in `MCP_ALLOWED_HOSTS` (comma-separated).

- Right after you generate a Railway domain, redeploy the sidecar once. It reads the domain at startup
- With a custom domain, set `MCP_PUBLIC_URL` to its `https://` address and redeploy

### Memory service connection errors (502/504)

**Symptom in sidecar logs** (some fields left out):
```json
{"level":"error","msg":"upstream_fetch_failed","url":"http://memory-service.railway.internal:8001/memory","method":"POST","error":"fetch failed"}
```

| Cause | Solution |
|-------|---------|
| Memory service listening on a different port | Set `PORT=8001` explicitly on the memory service so it matches the port in `AUTOMEM_API_URL`, then redeploy (AutoMem uses `8001` only when `PORT` is unset) |
| Wrong internal hostname | Update to `memory-service.railway.internal:8001` |
| Service not running | Check Railway dashboard for deployment status |

### Variable resolution failures

**Symptom:** The `url` in an `upstream_request` log line has a literal `${{...}}` in it (some fields left out):
```json
{"level":"info","msg":"upstream_request","method":"POST","url":"http://${{memory-service.railway_private_domain}}:8001/memory"}
```

Railway variable references (`${{...}}`) only work in template deployments. Use hardcoded values for manual service configuration.

### SSE connection drops

If using SSE transport (legacy), the sidecar sends heartbeats every 20 seconds. Some proxies buffer SSE streams — ensure your proxy is configured for streaming responses.

Consider switching to Streamable HTTP (`/mcp`) instead of SSE (`/mcp/sse`) for better reliability.

---

## Security Notes

- Never put the token in a URL. URL-based tokens (`?api_token=`) appear in server logs and browser history
- ChatGPT has no field for a custom header, so it uses OAuth. If it connects with no authentication, your sidecar is open: [close it](/docs/reference/authentication/#close-an-open-sidecar)
- Leave `AUTOMEM_API_TOKEN` off the sidecar. With it set, a sidecar older than v0.17.0 serves requests that carry no token
- Use Railway's private networking to keep the sidecar-to-AutoMem communication internal
- Rotate your `AUTOMEM_API_TOKEN` periodically, and right away if it was ever in a connector URL

---

## Related Platforms

Other cloud-based platforms using the same remote MCP sidecar:
- [Claude.ai (Web)](/docs/platforms/claude-web/) — supports header-based auth
- [ElevenLabs](/docs/platforms/elevenlabs/) — uses SSE transport with header auth
