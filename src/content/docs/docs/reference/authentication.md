---
title: Authentication
description: "Use OAuth for remote MCP, API keys for direct and local connections, and separate tokens for admin operations."
sidebar:
  order: 2
---

Connecting an app? For **Remote MCP**, [sign in with OAuth](#mcp-bridge) using the bridge URL ending in `/mcp`. For **Local MCP**, give the [local package](#mcp-client-authentication) the AutoMem API base URL and key. [Choose Your Connection](/docs/getting-started/choose-your-connection/) lists the options for each app.

AutoMem uses a two-tier token-based authentication system to control access to different classes of operations. All endpoints except `/health`, `/backup`, and `/viewer*` (plus `OPTIONS` preflight requests) require a valid API token. Set `AUTOMEM_API_TOKEN` on the server before you start it. From v0.17.0 a server without one answers `503` instead of running open. The `/backup` endpoint bypasses the API token guard and is protected by the admin token only.

For deployment-specific token generation on Railway, see [Railway Deployment](/docs/deployment/railway/). For complete endpoint documentation with authentication requirements, see [Memory Operations](/docs/reference/api/memory-operations/). If you import the [OpenAPI description](/openapi.json), set the server URL to your own deployment before entering credentials.

---

## Token Types

| Token Type | Environment Variable | Required For | Purpose |
|------------|---------------------|-------------|---------|
| **API Token** | `AUTOMEM_API_TOKEN` | All endpoints except `/health`, `/backup`, and `/viewer*` (and `OPTIONS` preflights) | Standard memory operations (store, recall, update, delete) |
| **Admin Token** | `ADMIN_API_TOKEN` | `/admin/reembed`, `/admin/sync`, `/enrichment/reprocess`, `/entities/audit`, `/entity/<slug>/merge`, and `/backup` | Privileged operations (reprocessing, re-embedding, bulk operations) |

---

## Authentication Methods

AutoMem accepts authentication credentials via three methods, checked in the following priority order:

```mermaid
graph TD
    Request["Incoming Request"]

    CheckBearer{"Authorization header<br/>starts with 'Bearer'?"}
    ExtractBearer["Extract token<br/>from Bearer string"]

    CheckCustomHeader{"X-API-Key header?"}
    ExtractHeader["Extract token<br/>from header"]

    CheckQuery{"Query param<br/>api_key?"}
    ExtractQuery["Extract token<br/>from query string"]

    NoToken["Return None<br/>→ 401 Unauthorized"]
    ValidateToken["Validate against<br/>AUTOMEM_API_TOKEN"]

    Request --> CheckBearer
    CheckBearer -->|Yes| ExtractBearer
    CheckBearer -->|No| CheckCustomHeader

    CheckCustomHeader -->|Yes| ExtractHeader
    CheckCustomHeader -->|No| CheckQuery

    CheckQuery -->|Yes| ExtractQuery
    CheckQuery -->|No| NoToken

    ExtractBearer --> ValidateToken
    ExtractHeader --> ValidateToken
    ExtractQuery --> ValidateToken
```

### 1. Bearer Token (Recommended)

Send the AutoMem API token directly in the `Authorization` header. The Flask API does not accept a bridge-issued OAuth access token.

```bash
curl -H "Authorization: Bearer YOUR_API_TOKEN" \
  https://your-service.railway.app/recall?query=decisions
```

**Advantages:**
- Industry standard
- Automatically handled by most HTTP libraries
- Keeps the token out of URL logs. Redact authorization headers in request logs too.

### 2. Custom Header

Alternative header-based authentication using `X-API-Key` (only `X-API-Key` is checked — not `X-API-Token`):

```bash
curl -H "X-API-Key: YOUR_API_TOKEN" \
  https://your-service.railway.app/recall?query=decisions
```

Use this when client libraries do not support Bearer tokens easily.

### 3. Query Parameter

Fallback authentication via URL query string using only `api_key` (not `apiKey` or `api_token`):

```bash
curl "https://your-service.railway.app/recall?query=decisions&api_key=YOUR_API_TOKEN"
```

:::caution[Security warning]
Query parameters may be logged by proxies, load balancers, and web servers. Use only when headers are not feasible — for example, browser-based testing or webhooks with limited configuration options.
:::

---

## Full Token Validation Flow

This diagram shows how requests flow through the Flask API authentication layer:

```mermaid
graph LR
    subgraph "Token Sources"
        BearerHeader["Authorization: Bearer TOKEN"]
        APIKeyHeader["X-API-Key: TOKEN"]
        QueryParam["?api_key=TOKEN"]
    end

    subgraph "Flask API :8001"
        RequireAPIToken["require_api_token()"]
        ExtractToken["extract_api_token(request_obj,<br/>configured_api_token)<br/>→ token string or None"]
        ValidateToken["Compare extracted token<br/>vs AUTOMEM_API_TOKEN"]
        CheckLevel["Check endpoint<br/>requires ADMIN?"]
        ValidateAdmin["Validate<br/>ADMIN_API_TOKEN"]
        ProcessRequest["Route to handler"]
    end

    BearerHeader --> RequireAPIToken
    APIKeyHeader --> RequireAPIToken
    QueryParam --> RequireAPIToken

    RequireAPIToken -->|"OPTIONS, /viewer*, /health"| ProcessRequest
    RequireAPIToken -->|"AUTOMEM_API_TOKEN unset<br/>(/health too, not /viewer* or /backup)"| Reject503["503 Service Unavailable"]
    RequireAPIToken -->|"/backup skips the API token"| ValidateAdmin
    RequireAPIToken --> ExtractToken
    ExtractToken --> ValidateToken
    ValidateToken -->|Valid| CheckLevel
    ValidateToken -->|Token missing/invalid| Reject401["401 Unauthorized"]

    CheckLevel -->|Standard| ProcessRequest
    CheckLevel -->|Admin endpoint| ValidateAdmin
    ValidateAdmin -->|Valid| ProcessRequest
    ValidateAdmin -->|"Admin token missing or incorrect"| Reject401Admin["401 Unauthorized"]
    ValidateAdmin -->|"ADMIN_API_TOKEN not configured"| Reject403["403 Forbidden"]
```

---

## Admin Authentication

Most admin endpoints require **both** the API token and an additional admin token. AutoMem reads the admin token from the `X-Admin-Token` header, then the `X-Admin-Api-Key` header, then the `admin_token` query parameter, and compares the first non-empty value it finds against `ADMIN_API_TOKEN`. Prefer `X-Admin-Token`:

```bash
curl -H "Authorization: Bearer YOUR_API_TOKEN" \
     -H "X-Admin-Token: YOUR_ADMIN_TOKEN" \
     -X POST https://your-service.railway.app/enrichment/reprocess
```

### Admin-Protected Endpoints

| Endpoint | Method | Purpose | API Token | Admin Token |
|----------|--------|---------|-----------|-------------|
| `/admin/reembed` | POST | Regenerate embeddings in batches | Yes | Yes |
| `/admin/sync` | POST | Non-destructive drift repair | Yes | Yes |
| `/enrichment/reprocess` | POST | Re-queue memories for enrichment | Yes | Yes |
| `/entities/audit` | GET | Dry-run entity cleanup audit | Yes | Yes |
| `/entity/<slug>/merge` | POST | Merge one entity into another | Yes | Yes |
| `/backup` | GET | Export restore-compatible backup archive | **No** | Yes |

Note: `/enrichment/status` requires an API token. The API token guard skips only `/health`, `/backup`, `/viewer*`, and `OPTIONS` requests. The `/backup` endpoint is still protected by the admin token. `/viewer*` is a compatibility route that redirects to the standalone graph viewer at `GRAPH_VIEWER_URL`. It is registered only while `ENABLE_GRAPH_VIEWER` is enabled (the default) and is not a data-API exemption, so the viewer's own API calls still need the API token.

---

## Endpoint Authentication Requirements

```mermaid
graph TB
    subgraph "Public Endpoints"
        Health["/health<br/>GET"]
        Viewer["/viewer*<br/>GET"]
    end

    subgraph "API Token Required"
        Memory["/memory and /memory/batch<br/>POST"]
        Single["/memory/:id<br/>GET, PATCH, DELETE"]
        Recall["/recall<br/>GET"]
        Associate["/associate<br/>POST"]
        ByTag["/memory/by-tag<br/>GET, DELETE"]
        Consolidate["/consolidate<br/>POST"]
        ConsolidateStatus["/consolidate/status<br/>GET"]
        Analyze["/analyze<br/>GET"]
        StartupRecall["/startup-recall<br/>GET"]
        EnrichStatus["/enrichment/status<br/>GET"]
        Stream["/stream and /stream/status<br/>GET"]
        Graph["/graph/*<br/>GET"]
    end

    subgraph "API Token + Admin Token Required"
        Reembed["/admin/reembed<br/>POST"]
        Sync["/admin/sync<br/>POST"]
        Reprocess["/enrichment/reprocess<br/>POST"]
        EntitiesAudit["/entities/audit<br/>GET"]
        EntityMerge["/entity/&lt;slug&gt;/merge<br/>POST"]
    end

    subgraph "Admin Token Only (no API token)"
        Backup["/backup<br/>GET"]
    end

    style Health fill:#90EE90
    style Viewer fill:#90EE90
    style Memory fill:#FFD700
    style Single fill:#FFD700
    style Recall fill:#FFD700
    style Associate fill:#FFD700
    style ByTag fill:#FFD700
    style Consolidate fill:#FFD700
    style ConsolidateStatus fill:#FFD700
    style Analyze fill:#FFD700
    style StartupRecall fill:#FFD700
    style EnrichStatus fill:#FFD700
    style Stream fill:#FFD700
    style Graph fill:#FFD700
    style Reembed fill:#FF6B6B
    style Sync fill:#FF6B6B
    style Reprocess fill:#FF6B6B
    style EntitiesAudit fill:#FF6B6B
    style EntityMerge fill:#FF6B6B
    style Backup fill:#FF6B6B
```

| Category | Endpoints | API Token | Admin Token |
|----------|-----------|-----------|-------------|
| **Public** | `/health`, `/viewer*` | No | No |
| **Standard** | `/memory`, `/recall`, `/associate`, `/memory/by-tag`, `/consolidate`, `/consolidate/status`, `/analyze`, `/startup-recall`, `/enrichment/status`, `/memory/batch`, `/memory/:id`, `/graph/*`, `/stream`, `/stream/status`, `/entities`, `/entities/merge-candidates`, `/entity/:slug` | Yes | No |
| **Admin** | `/admin/reembed`, `/admin/sync`, `/enrichment/reprocess`, `/entities/audit`, `/entity/<slug>/merge` | Yes | Yes |
| **Admin-only** | `/backup` | No | Yes |

---

## Configuration

### Environment Variables

Configure authentication tokens via environment variables loaded in this order:

1. Process environment (e.g., `export AUTOMEM_API_TOKEN=...`)
2. `.env` file in project root
3. `~/.config/automem/.env` (user-specific configuration)

### Token Generation

**Railway (Automatic):**

For Railway deployments, set `AUTOMEM_API_TOKEN` and `ADMIN_API_TOKEN` as Railway environment variables or generated secrets in the service configuration. The repo no longer ships a standalone `railway-template.json` for this.

**Manual (Local Development):**

Generate secure tokens using OpenSSL:

```bash
# Generate API token
openssl rand -hex 32

# Generate Admin token (use a different value)
openssl rand -hex 32
```

---

## Client Integration Examples

### Python (requests)

```python
import requests

headers = {
    "Authorization": f"Bearer {api_token}",
    "Content-Type": "application/json"
}

response = requests.post(
    "https://your-service.railway.app/memory",
    headers=headers,
    json={"content": "Important decision made today", "type": "Decision"}
)
```

### JavaScript (fetch)

```javascript
const response = await fetch("https://your-service.railway.app/recall?query=decisions", {
  headers: {
    "Authorization": `Bearer ${apiToken}`,
  }
});
const data = await response.json();
```

### cURL

```bash
# Store a memory
curl -X POST https://your-service.railway.app/memory \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"content": "Prefer PostgreSQL for relational data", "type": "Preference"}'

# Recall memories
curl "https://your-service.railway.app/recall?query=database+preferences" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

---

## MCP Client Authentication

### NPM Package (@verygoodplugins/mcp-automem)

In Local mode the [guided installer](/docs/cli/setup/) configures the npm package with the AutoMem API base URL and key. For Docker Compose, the default URL is `http://127.0.0.1:8001`. The key is the value of `AUTOMEM_API_TOKEN` on the memory service. If configuring a client manually, use a local MCP entry like this one.

```json
{
  "mcpServers": {
    "automem": {
      "command": "npx",
      "args": ["-y", "@verygoodplugins/mcp-automem"],
      "env": {
        "AUTOMEM_API_URL": "http://127.0.0.1:8001",
        "AUTOMEM_API_KEY": "YOUR_API_TOKEN"
      }
    }
  }
}
```

The client sends the key as `Authorization: Bearer` on memory requests. An unauthenticated health check can succeed even when the key is wrong. Test access with a recall.

<span id="sse-bridge-mcp-sse-server"></span>

### MCP Bridge

**OAuth sign-in.** Connect the app to `https://your-mcp-bridge.up.railway.app/mcp`. The bridge needs AutoMem v0.17.0 or later, a public address and [`MCP_OAUTH_SECRET`](/docs/getting-started/choose-your-connection/#turn-on-oauth). [ChatGPT](/docs/platforms/chatgpt/) and [Grok](/docs/platforms/grok/) can sign in this way, as can [Claude.ai](/docs/platforms/claude-web/) and supported desktop clients.

On the bridge's sign-in page, check the app name and return address. Choose **Read and write** or **Read only**, enter the memory service's `AUTOMEM_API_TOKEN` and select **Connect**. The app receives its own access and refresh tokens. With **Read only** it sees only `recall_memory` and `check_database_health`. See [OAuth sign-in and revocation](/docs/architecture/mcp-bridge/#oauth-sign-in).

**Static header.** For clients without interactive sign-in, such as ElevenLabs, send one of these headers. This gives full access to the six MCP tools. The legacy `/mcp/sse` transport requires a static header.

```text
Authorization: Bearer YOUR_API_TOKEN
X-API-Key: YOUR_API_TOKEN
X-API-Token: YOUR_API_TOKEN
```

The bridge forwards a static key to the AutoMem API as a Bearer token. AutoMem validates it on memory requests. The `X-API-Token` alias works only on the bridge.

**Never put the token in the URL.** A URL with a token in it ends up in server logs, proxy logs, browser history and screenshots. From v0.17.0 the bridge ignores URL tokens and answers `401` if no header is present. Versions 0.16.3 and older still accept them.

<span id="close-an-open-sidecar"></span>

### Close an open MCP bridge

This affects bridges older than v0.17.0. They treat `AUTOMEM_API_TOKEN` in the bridge's own environment as a default token. A request that carries no token at all is served with it. **Anyone who finds the bridge's URL can read and write your memories.** The Railway template sets the variable on the bridge (a reference to the memory service's token), so an older bridge deployed from the template is in this state until you update it or remove the variable.

From v0.17.0 the bridge doesn't read that variable. A request with no token gets `401` whether or not it's set.

Check yours. This request carries no token:

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://your-mcp-bridge.up.railway.app/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

`401` is the right answer. `200` means the bridge is open. `403` with `Invalid Host` means a v0.17.0 or later bridge started before it knew its public domain. Redeploy it and check again.

To close an open bridge, update it to v0.17.0 or later. If you can't update it yet, take the token away from it:

1. Look at the bridge's health check path. If one is set, it has to be `/health`. Once the variable is gone, `/ready` answers `503` on a bridge older than v0.17.0, and Railway marks a deploy failed when its health check never returns a 2xx.
2. Remove `AUTOMEM_API_TOKEN` from the bridge service. Keep it on the memory service.
3. Redeploy the bridge and run the `curl` check again. You want `401`.

The current Railway template names the bridge service `mcp-automem` and the memory service `automem`. These docs use the same names.

Calls that carry a token keep working. An older bridge's `/health` now reports `upstream: unconfigured`, because the bridge has no token of its own to probe AutoMem with. That reading is expected. From v0.17.0, `/health` returns only `{"status": "ok"}` or `{"status": "degraded"}`, so an `upstream` field in the reply also tells you the bridge is older.

### If your connector URL still has a token in it

Older versions of these docs had you paste the token into the bridge URL as `?api_token=...`. From v0.17.0 the bridge answers that URL with `401`. An older bridge still accepts it, so stop using the URL even if it connects.

1. Remove the connector from the client.
2. Rotate `AUTOMEM_API_TOKEN` on the memory service. The old URL contains your real API token, and copies of it can sit in request logs. Updating the bridge or moving the token to a header doesn't change that. Don't put this off if the URL was ever shared, pasted into a chat or caught in a screenshot.
3. Add the connector again with the plain `/mcp` URL and the new token in a header, or sign in with OAuth.
4. Give every other client that uses the token the new value.

A ChatGPT connector can't be moved to a header. Remove it, then [connect again with OAuth](/docs/platforms/chatgpt/#connect-chatgpt) once your bridge runs v0.17.0 or later.

---

## Security Best Practices

| Practice | Description | Priority |
|----------|-------------|---------|
| **Strong tokens** | Use cryptographically random tokens (32+ bytes) | Critical |
| **Environment variables** | Never hardcode tokens in code or commit to Git | Critical |
| **Separate admin tokens** | Use different tokens for API and admin access | Critical |
| **HTTPS only** | Always use HTTPS in production (Railway provides automatically) | Critical |
| **Prefer Bearer auth** | Use `Authorization: Bearer` over query params | High |
| **Rotate regularly** | Change tokens every 90 days or after suspected exposure | High |
| **Environment separation** | Different tokens for dev/staging/production | High |
| **Monitor logs** | Watch for 401 errors indicating unauthorized attempts | Medium |
| **Audit trail** | Log who performs admin operations (via admin token) | Medium |

### Common Security Mistakes

| Mistake | Risk | Solution |
|---------|------|---------|
| Committing tokens to Git | Public exposure, unauthorized access | Use `.gitignore`, environment variables |
| Using same token everywhere | Single point of compromise | Separate tokens per environment |
| Query param authentication in production | Tokens logged in server logs | Use Bearer header |
| No admin token separation | Anyone with API access can perform admin ops | Configure separate `ADMIN_API_TOKEN` |
| Weak tokens (e.g., "password123") | Easy to guess/brute force | Use cryptographic generators |

### Token Rotation Procedure

When rotating tokens (for example, after suspected exposure or periodic maintenance):

1. Generate a fresh value for each token you need to replace with `openssl rand -hex 32`.
2. Replace the corresponding environment variable on the memory service and restart or redeploy it. Each variable accepts a single value, so clients using the old token lose access at this point.
3. For an API token change, update local clients and static headers, then sign in again on each OAuth connection. For an admin token change, update the admin tools that use it.
4. Verify the API token with a recall. Use a read-only admin operation such as `GET /entities/audit` with both tokens to verify the admin token.

---

## Troubleshooting

### 401 Unauthorized

**Symptom:** All requests return `401 Unauthorized`

**Common causes:**

1. The client isn't sending a token. A server with no `AUTOMEM_API_TOKEN` of its own answers [`503`](#503-api-token-not-configured) from v0.17.0
2. Typo in token value — check for trailing spaces or newlines
3. Using wrong token (API token vs admin token)
4. Token mismatch between client and server

**Diagnosis:**

```bash
# Test your token directly
curl -i -H "Authorization: Bearer YOUR_TOKEN" \
  https://your-service.railway.app/recall?query=test
```

### 503 API token not configured

**Symptom:** API requests return `503` with "API token not configured", including `/health`. Only `/viewer*`, `/backup` (which needs the admin token) and `OPTIONS` requests still work

**Cause:** `AUTOMEM_API_TOKEN` isn't set on the AutoMem server. Before v0.17.0 a server without it accepted every request. Set the variable and restart the service.

### Admin Endpoint Returns 401

**Symptom:** Standard endpoints work, but admin endpoints return `401 Unauthorized`

**Common causes:**

1. Missing admin token. AutoMem reads it from the `X-Admin-Token` header, the `X-Admin-Api-Key` header, or the `admin_token` query parameter. Admin endpoints other than `/backup` also need the API token
2. Admin token mismatch between client and server

### Admin Endpoint Returns 403

**Symptom:** Admin endpoints return `403 Forbidden` with "Admin token not configured"

**Cause:** `ADMIN_API_TOKEN` is not set on the server. The server rejects admin requests with `403` before it compares any supplied token, so a missing or wrong token on a configured server returns `401` instead. Set `ADMIN_API_TOKEN` and restart the service.

### Token Exposure Response

**If a token is exposed (committed to Git, shared in logs):**

1. **Immediate rotation:** Generate a new token and update server configuration — deploy immediately
2. **Audit access:** Check server logs for unauthorized requests; look for unusual patterns in `/health` or `/analyze` endpoints
3. **Revoke old token:** Remove from environment variables and restart the service to ensure it is not cached
