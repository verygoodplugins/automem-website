---
title: ChatGPT
description: Connect ChatGPT desktop to AutoMem on your computer, or ChatGPT on the web and your phone through the MCP bridge.
sidebar:
  order: 5
---

How you connect depends on which ChatGPT you use:

- **ChatGPT desktop** can use AutoMem on your own computer. See [ChatGPT desktop](#chatgpt-desktop).
- **ChatGPT on the web or your phone** can't reach your computer. It needs AutoMem in the cloud, with a **remote MCP bridge**: a separate service that passes requests to the AutoMem API. The rest of this page covers that setup.

## ChatGPT desktop

The ChatGPT desktop app, Codex CLI and the Codex IDE extension [share the same MCP settings](https://learn.chatgpt.com/docs/extend/mcp), in `~/.codex/config.toml`. Set up Codex and ChatGPT desktop is connected too, even if you don't use Codex itself:

```bash
npx @verygoodplugins/mcp-automem@latest install --clients codex
```

Restart ChatGPT desktop, then type `/mcp` in a chat to see the connected servers. AutoMem is listed as `memory`. To check it, ask "What do you remember about me?"

The [AutoMem marketplace plugin for ChatGPT desktop](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/plugins/automem/README.md#codex-and-grok-build) adds memory instructions and skills only. It needs a separate MCP connection.

## ChatGPT on the web and your phone

**Check your plan before you pay for hosting.** OpenAI lets only some plans add a custom MCP server, and you have to add it on the web, not in the phone app. See [OpenAI's current rules](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt).

:::note[Needs AutoMem v0.17.0 or later]
ChatGPT on the web signs in with OAuth, which the bridge supports from [v0.17.0](https://github.com/verygoodplugins/automem/releases/tag/v0.17.0). Update the bridge before you start. Older versions have no safe way to connect ChatGPT, because it has no field for a request header and a token must never go in the URL.
:::

---

## Architecture

```mermaid
graph TB
    subgraph "Remote MCP (HTTP/SSE Transport)"
        CGP["ChatGPT Developer Mode"]
        BRIDGE["MCP bridge (separate deployment) — POST /mcp / GET /mcp/sse"]
        AUTOMEM["AutoMem API :8001"]

        CGP -->|"HTTP POST"| BRIDGE
        BRIDGE -->|"HTTP"| AUTOMEM
    end
```

- **Local MCP** (Claude Desktop, ChatGPT desktop, Grok Build desktop, Claude Code): AI platform → stdio → MCP server → AutoMem API
- **Remote MCP** (ChatGPT on the web, Claude.ai, ElevenLabs): AI platform → HTTPS → MCP bridge → AutoMem API

The MCP bridge is part of the AutoMem server repository (`mcp-sse-server/`), deployed separately from your local tools.

---

## Prerequisites

1. A deployed AutoMem service (see [deployment guide](/docs/deployment/railway/))
2. The MCP bridge deployed and accessible over HTTPS
3. A ChatGPT account that can add a custom MCP server. OpenAI decides which plans can: see [Developer mode and MCP connectors](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-connectors)

---

<span id="deploy-the-mcp-sidecar"></span>

## Deploy the MCP Bridge

The bridge is included in the AutoMem Railway one-click template. For manual deployment:

**Bridge environment variables:**

| Variable | Purpose |
|----------|---------|
| `AUTOMEM_API_URL` | AutoMem service URL (e.g., `http://automem.railway.internal:8001`) |
| `PORT` | Server listen port (default: `8080`) |
| `MCP_OAUTH_SECRET` | Turns on OAuth sign-in, which ChatGPT needs. See [Turn on OAuth](/docs/getting-started/choose-your-connection/#turn-on-oauth) |

Leave `AUTOMEM_API_TOKEN` off the MCP bridge. From v0.17.0 the bridge doesn't read it. An older bridge uses it to serve requests that carry no token at all. See [Close an open MCP bridge](/docs/reference/authentication/#close-an-open-mcp-bridge).

**Railway deployment:**
1. Deploy via Railway one-click template (includes bridge)
2. Open the bridge service (`mcp-automem` in the current template), go to Variables, delete `AUTOMEM_API_TOKEN` and let the service redeploy. The template sets it there, and nothing from v0.17.0 on needs it. If you deployed before v0.17.0, follow [Close an open MCP bridge](/docs/reference/authentication/#close-an-open-mcp-bridge) instead. On an older bridge the redeploy fails if its health check path is `/ready`, so change that to `/health` first
3. On the same service, go to Settings → Networking → Generate Domain (skip this if it already has one), then redeploy the service. The bridge reads its domain at startup and answers `403 Invalid Host` on a domain it doesn't know
4. Note the public URL: `https://your-mcp-bridge.up.railway.app`

:::caution
On Railway, use the internal DNS (`http://automem.railway.internal:8001`) for `AUTOMEM_API_URL` to avoid egress charges. `automem` is the API service's name in the Railway template, so use yours if it differs. The memory service listens on `PORT` and falls back to `8001` only when `PORT` is unset ([`run_default_server()`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/runtime_wiring.py#L82-L84)), so the port in `AUTOMEM_API_URL` must match the port the service is actually listening on. Set `PORT=8001` explicitly on the memory service rather than relying on the fallback.
:::

**Bridge endpoints:**

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/mcp` | POST | Streamable HTTP — full-duplex MCP (recommended) |
| `/mcp/sse` | GET | SSE stream — server→client events (legacy) |
| `/mcp/messages?sessionId=<id>` | POST | SSE client→server messages (legacy) |
| `/health` | GET | Service health probe |

---

## Connect ChatGPT

ChatGPT connects with OAuth sign-in. You paste your AutoMem API token once, on a page your own bridge serves. ChatGPT gets tokens issued by the bridge and never sees the API token.

### Turn on OAuth

OAuth is off until you set `MCP_OAUTH_SECRET` on the bridge: follow [Turn on OAuth](/docs/getting-started/choose-your-connection/#turn-on-oauth), then come back here.

### Add AutoMem to ChatGPT

1. In ChatGPT on the web, open [**Plugins**](https://chatgpt.com/plugins), select **Add**, then **Add custom MCP server**.

   <img src="/img/docs/chatgpt-add-mcp.png" width="243" height="197" loading="lazy" alt="The Add menu in ChatGPT. Add custom MCP server is the last option, below Upload plugin archive." />

2. Name the plugin **AutoMem**. The description is optional. Under **Connection**, select **Server URL** and enter the bridge’s public server URL `https://your-mcp-bridge.up.railway.app/mcp`. Nothing goes after `/mcp`.
3. Set **Authentication** to **OAuth**. Check the domain and read the warning. If you trust this server, select **I understand and want to continue**, then **Create as a plugin**.

   <img src="/img/docs/chatgpt-oauth.png" width="582" height="169" loading="lazy" alt="ChatGPT connection settings with Server URL selected instead of Tunnel and Authentication set to OAuth" />

4. On the AutoMem page that opens, choose **Read and write** or **Read only**, paste your AutoMem API token and select **Connect**.

Review the tools and install the plugin. In a new conversation, type `@` and select AutoMem. See [OpenAI’s connection guide](https://developers.openai.com/apps-sdk/deploy/connect-chatgpt/) for the current steps.

### If you already connected ChatGPT with a token in the URL

1. Remove the connector from ChatGPT. It can't be moved to a header.
2. Rotate `AUTOMEM_API_TOKEN` on the memory service. The old URL contains your real API token, and removing the connector doesn't change that. Copies of the URL can sit in request logs, and a bridge older than v0.17.0 still accepts it. Don't put this off if the URL was ever shared, pasted into a chat or caught in a screenshot. Every other client that uses the token needs the new value afterwards.
3. Check that your bridge isn't answering requests that carry no token: [Close an open MCP bridge](/docs/reference/authentication/#close-an-open-mcp-bridge).
4. Once your bridge runs v0.17.0 or later, connect again with the steps above and the new token.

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

If you chose **Read only** when you signed in, ChatGPT gets `recall_memory` and `check_database_health` only. To change that, remove the connector and sign in again. To end a connection from the bridge's side, see [OAuth sign-in](/docs/architecture/mcp-bridge/#oauth-sign-in).

---

## Verification

Test the connection by asking ChatGPT:

```
Check the health of the AutoMem service
```

Ask ChatGPT to call `recall_memory`. A successful recall verifies sign-in even if it returns no memories. With **Read and write**, also test storing and recalling:

```
Store a memory: I prefer dark mode in all applications

What are my preferences?
```

---

## Troubleshooting

### ChatGPT cannot connect to the MCP endpoint

1. Verify the bridge is running: `curl https://your-mcp-bridge.up.railway.app/health`
2. Check DNS resolves for your domain
3. Ensure HTTPS (port 443) is open — ChatGPT requires TLS
4. Verify TLS certificate is valid (Railway domains use wildcard certs automatically)

### 401 Unauthorized

1. The first `401` is normal. It tells ChatGPT to start OAuth sign-in
2. If the sign-in page never opens, look for `oauth_enabled` in the bridge's log. Without it, OAuth is off: see [Turn on OAuth](/docs/getting-started/choose-your-connection/#turn-on-oauth), and check that your bridge runs v0.17.0 or later
3. If the sign-in page rejects your token, it isn't the current `AUTOMEM_API_TOKEN` of the memory service
4. If ChatGPT asks you to sign in again later, the API token was rotated, `MCP_OAUTH_SECRET` changed, or the connection went unused for 90 days
5. Test the token directly against an endpoint that checks it (`/health` does not): `curl -i -H "Authorization: Bearer $TOKEN" "https://your-automem.up.railway.app/recall?limit=1"`. A `401` means AutoMem rejected the token.

### 403 Invalid Host

The bridge answers only on hostnames it knows: `localhost`, its Railway domains, the host in `MCP_PUBLIC_URL`, and anything listed in `MCP_ALLOWED_HOSTS` (comma-separated).

- Right after you generate a Railway domain, redeploy the bridge once. It reads the domain at startup
- With a custom domain, set `MCP_PUBLIC_URL` to its `https://` address and redeploy

### Memory service connection errors (502/504)

**Symptom in bridge logs** (some fields left out):
```json
{"level":"error","msg":"upstream_fetch_failed","url":"http://automem.railway.internal:8001/memory","method":"POST","error":"fetch failed"}
```

| Cause | Solution |
|-------|---------|
| Memory service listening on a different port | Set `PORT=8001` explicitly on the memory service so it matches the port in `AUTOMEM_API_URL`, then redeploy (AutoMem uses `8001` only when `PORT` is unset) |
| Wrong internal hostname | Use the name of your API service on Railway: `<service-name>.railway.internal:8001`. The template names it `automem` |
| Service not running | Check Railway dashboard for deployment status |

### Variable resolution failures

**Symptom:** The `url` in an `upstream_request` log line has a literal `${{...}}` in it (some fields left out):
```json
{"level":"info","msg":"upstream_request","method":"POST","url":"http://${{automem.railway_private_domain}}:8001/memory"}
```

Railway variable references (`${{...}}`) only work in template deployments. Use hardcoded values for manual service configuration.

### SSE connection drops

If using SSE transport (legacy), the bridge sends heartbeats every 20 seconds. Some proxies buffer SSE streams — ensure your proxy is configured for streaming responses.

Consider switching to Streamable HTTP (`/mcp`) instead of SSE (`/mcp/sse`) for better reliability.

---

## Security Notes

- Never put the token in a URL. URL-based tokens (`?api_token=`) appear in server logs and browser history
- ChatGPT has no field for a custom header, so it uses OAuth. If it connects with no authentication, your bridge is open: [close it](/docs/reference/authentication/#close-an-open-mcp-bridge)
- Leave `AUTOMEM_API_TOKEN` off the MCP bridge. With it set, a bridge older than v0.17.0 serves requests that carry no token
- Use Railway's private networking to keep the bridge-to-AutoMem communication internal
- Rotate your `AUTOMEM_API_TOKEN` periodically, and right away if it was ever in a connector URL

---

## Related Platforms

Other cloud-based platforms using the same remote MCP bridge:
- [Claude.ai (Web)](/docs/platforms/claude-web/) — supports header-based auth
- [ElevenLabs](/docs/platforms/elevenlabs/) — uses SSE transport with header auth
