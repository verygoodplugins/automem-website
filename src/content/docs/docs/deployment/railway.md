---
title: Railway Deployment
description: Deploy AutoMem to Railway with persistent storage.
sidebar:
  order: 1
---

This page provides step-by-step instructions for deploying AutoMem on Railway, including service configuration, internal networking setup, and troubleshooting. Railway is a Platform-as-a-Service (PaaS) that provides containerized deployments with persistent volumes and internal service discovery.

For the fastest hosted setup with generated MCP config, see [InstaPods Deployment](/docs/deployment/instapods/). To let the installer deploy this template and capture the endpoint + token for you, see [Guided Cloud Setup](/docs/cli/guided-cloud-setup/). For local development setup, see the [Development Guide](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/INSTALLATION.md). For backup configuration and monitoring, see [Backup & Recovery](/docs/operations/backup/) and [Health Monitoring](/docs/operations/health/). For MCP bridge setup specifically, see the [MCP Integration guide](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/docs/MCP_SSE.md).

## Overview

Railway deployment provisions three services: the AutoMem Flask API (`automem`), FalkorDB graph database (`falkordb`), and optionally the MCP bridge for cloud AI platforms (`mcp-automem`). Railway handles container orchestration, internal networking via IPv6, persistent volumes, and health checks.

### Production Deployment Architecture

```mermaid
graph TB
    subgraph internet["External Clients"]
        DirectAPI["Direct API Clients<br/>curl, Python, MCP package"]
        CloudAI["Cloud AI Platforms<br/>ChatGPT, Claude.ai, ElevenLabs"]
        LocalTools["Local Development Tools<br/>Cursor, Claude Desktop"]
    end

    subgraph railway["Railway Project"]
        subgraph public["Public Layer"]
            Domain1["automem.up.railway.app<br/>HTTPS/443"]
            Domain2["mcp.up.railway.app<br/>HTTPS/443"]
            LB["Railway Load Balancer<br/>SSL Termination"]
        end

        subgraph services["Service Layer"]
            subgraph api["automem"]
                FlaskApp["python app.py<br/>Flask<br/>PORT=8001"]
                Workers["Background Workers<br/>enrichment_worker<br/>embedding_worker<br/>consolidation_worker<br/>sync_worker"]
            end

            subgraph mcp["mcp-automem"]
                MCPBridge["server.js<br/>Express<br/>PORT=8080"]
            end

            subgraph db["falkordb"]
                FalkorDB["FalkorDB Container<br/>Port 6379<br/>FALKOR_PASSWORD"]
                Volume["Persistent Volume<br/>/var/lib/falkordb/data<br/>50GB"]
            end
        end

        subgraph networking["Internal Network"]
            DNS["*.railway.internal<br/>IPv6 DNS<br/>RAILWAY_PRIVATE_DOMAIN"]
        end

        subgraph external["External Services"]
            Qdrant["Qdrant Cloud<br/>QDRANT_URL<br/>QDRANT_API_KEY"]
            OpenAI["OpenAI API<br/>OPENAI_API_KEY"]
            Voyage["Voyage AI<br/>VOYAGE_API_KEY"]
            S3["S3 Bucket<br/>Backups"]
        end
    end

    DirectAPI -->|HTTPS| Domain1
    CloudAI -->|HTTPS/SSE| Domain2
    LocalTools -->|HTTPS| Domain1

    LB --> Domain1
    LB --> Domain2
    Domain1 --> FlaskApp
    Domain2 --> MCPBridge

    MCPBridge -->|"http://automem.railway.internal:8001<br/>AUTOMEM_API_URL"| FlaskApp

    FlaskApp -->|"redis://falkordb.railway.internal:6379<br/>FALKORDB_HOST"| FalkorDB
    FlaskApp -->|HTTPS| Qdrant
    FlaskApp -->|HTTPS| OpenAI
    FlaskApp -->|HTTPS| Voyage

    Workers --> FalkorDB
    Workers --> Qdrant

    FalkorDB --> Volume

    DNS -.->|Resolves| FlaskApp
    DNS -.->|Resolves| MCPBridge
    DNS -.->|Resolves| FalkorDB
```

## Quick Start: One-Click Template

The Railway template automates service provisioning with pre-configured environment variables and networking.

### What Gets Deployed

The template deploys prebuilt images. It names the API `automem` and the bridge `mcp-automem`, and the rest of this page uses the same names.

:::note[If your API service is called memory-service]
Earlier versions of this page used that name for the manual setup. You don't need to rename the service. Railway builds the internal hostname from the service name, so use `memory-service` wherever this page says `automem`, for example `http://memory-service.railway.internal:8001`.
:::

| Service | Image | Purpose | Public Domain |
|---|---|---|---|
| `automem` | `ghcr.io/verygoodplugins/automem:stable` | Flask API, background workers | Yes (required) |
| `falkordb` | `falkordb/falkordb:latest` | Graph database with persistence | Not needed (remove it if Railway created one) |
| `qdrant` | `qdrant/qdrant` | Vector database with persistence, used unless you set `QDRANT_URL` | No (internal only) |
| `mcp-automem` | `ghcr.io/verygoodplugins/mcp-automem:stable` | MCP bridge for cloud AI platforms | Yes (if using ChatGPT/Claude.ai) |

:::danger[Remove AUTOMEM_API_TOKEN from the bridge after a template deploy]
The template sets `AUTOMEM_API_TOKEN` on the bridge service (`mcp-automem` in the current template). From v0.17.0 the bridge doesn't read it. A bridge older than that uses it to serve requests that carry no token, so with a public domain it is open to anyone who has its URL. Delete the variable from the bridge and keep it on the memory service. If the bridge's health check path is `/ready`, change it to `/health` first. See [Close an open MCP bridge](/docs/reference/authentication/#close-an-open-mcp-bridge).
:::

:::caution[Keep a 4.x FalkorDB volume on a 4.x image]
The template's `falkordb/falkordb:latest` tag moved from 4.x to 6.0 on 2026-09-29. FalkorDB 6 can't start on a volume that AutoMem wrote with 4.x. The container restarts in a loop and the API stays down, but the data is still there. If you deployed before then, set the service's image to a `v4.x` tag before it redeploys. Choose one no older than the version you run now. If it already redeployed and FalkorDB won't start, put the 4.x tag back. To move to 6, take a backup and follow FalkorDB's [upgrade notes](https://github.com/FalkorDB/FalkorDB/releases/tag/v6.4.0).
:::

### Template Variables (Auto-Generated)

The template generates `AUTOMEM_API_TOKEN` and `ADMIN_API_TOKEN` on `automem` and `FALKOR_PASSWORD` on `falkordb`. Other services read them through variable references, so there is nothing to copy. After the deploy, add a key for your embedding provider:

1. Navigate to Railway Dashboard → `automem` → Variables
2. Set at least one of these:
   - `VOYAGE_API_KEY`: embeddings with `voyage-4`, which the template prefers
   - `OPENAI_API_KEY`: classification, and embeddings when there is no Voyage key
3. Redeploy `automem` to apply changes

The template runs its own Qdrant, so it needs no Qdrant settings. To use Qdrant Cloud instead, set `QDRANT_URL` and `QDRANT_API_KEY` on `automem`.

## Manual Deployment

For production deployments or custom configurations, manual setup provides more control.

### Step 1: FalkorDB Service

FalkorDB requires persistent volume configuration to survive restarts.

**Required Environment Variables**

| Variable | Value | Purpose |
|---|---|---|
| `PORT` | `6379` | Redis protocol port |
| `FALKOR_PASSWORD` | `<generated-secret>` | Authentication password |
| `REDIS_ARGS` | `--save 60 1 --appendonly yes --appendfsync everysec` | Persistence configuration |

:::caution[Do not use `--requirepass`]
Do NOT add `--requirepass` to `REDIS_ARGS`. FalkorDB handles authentication via the `FALKOR_PASSWORD` environment variable. Adding `--requirepass` causes authentication to fail.
:::

**Volume Configuration**

- **Mount Path**: `/var/lib/falkordb/data` (not `/data`)
- **Minimum Size**: 1GB (adjust based on expected data)
- **Purpose**: Persists graph data across container restarts

### Step 2: Memory Service

This service runs the Flask API and background workers, and handles all memory operations. Name it `automem`, as the template does. The bridge finds it by that name.

**Build Configuration**

```
Builder: DOCKERFILE
Dockerfile Path: ./Dockerfile
Root Directory: (empty - use repo root)
```

Railway detects the repo's `Dockerfile` and builds from it. The repo has no `railway.json` or `railway.toml`: Railway [deprecated Config as Code](https://docs.railway.com/config-as-code) and stops reading those files on 2027-01-01. Releases up to v0.16.3 contain them, and until that date the file overrides the service settings on a service that already uses it. The health check, restart policy and replicas are settings on the Railway service. The default restart policy, On Failure with 10 retries, is fine.

:::caution[PORT is required]
`PORT=8001` is **required**. AutoMem's own default already falls back to `8001` when `PORT` is unset (`automem/runtime_wiring.py`), but Railway does not guarantee that fallback is reachable from other services unless the variable is set explicitly. Set `PORT=8001` on the `automem` service either way.
:::

**Variable Reference Patterns**

Railway supports two patterns for environment variables:

| Pattern | Example | Use Case | Stability |
|---|---|---|---|
| **Hardcoded** | `FALKORDB_HOST=falkordb.railway.internal` | Production, manual setup | Stable, easier to debug |
| **Reference** | `FALKORDB_HOST=${{FalkorDB.RAILWAY_PRIVATE_DOMAIN}}` | Templates only | Updates automatically, harder to troubleshoot |

:::tip
Use hardcoded values for manual deployments. Variable references only work in Railway templates.
:::

**Health Check Configuration**

Set the path and timeout in the service's settings. Railway doesn't run a health check until you set one.

- **Path**: `/health`
- **Timeout**: 100 seconds
- **Expected Response**: `{"status": "healthy"}`

Set `AUTOMEM_API_TOKEN` before you turn the health check on. From v0.17.0 the API answers `503 API token not configured` on `/health` too while the variable is missing, and Railway then marks the deploy failed.

### Step 3: MCP Bridge (Optional)

Cloud AI platforms (ChatGPT, Claude.ai, grok.com, ElevenLabs) need the MCP bridge. Apps on your own machine, such as Cursor and Claude Code, can use it but don't need it: [Choose Your Connection](/docs/getting-started/choose-your-connection/) shows what each one supports. Skip this step if every app runs the local package or calls the API directly. Name the service `mcp-automem`, as the template does. Its code is in the `mcp-sse-server/` folder. A bridge you already run under another name keeps working.

**Build Configuration**

```
Builder: DOCKERFILE
Dockerfile Path: mcp-sse-server/Dockerfile
Root Directory: mcp-sse-server
```

Set the root directory on the service. Railway then detects the `Dockerfile` in that directory and builds from it.

**Environment Variables**

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | Yes | `8080` | HTTP server port |
| `AUTOMEM_API_URL` | Yes on Railway | `http://127.0.0.1:8001` | Internal URL: `http://automem.railway.internal:8001`. The default is a local address, so set it |
| `AUTOMEM_API_TOKEN` | No | None | Leave unset on the bridge. From v0.17.0 the bridge doesn't read it. With it set, an older bridge serves requests that carry no token. See [Close an open MCP bridge](/docs/reference/authentication/#close-an-open-mcp-bridge) |
| `MCP_OAUTH_SECRET` | For OAuth sign-in | None | Turns on OAuth sign-in, which ChatGPT and grok.com need. At least 32 random characters. See [Turn on OAuth](/docs/getting-started/choose-your-connection/#turn-on-oauth) |
| `MCP_ALLOWED_HOSTS` | For a custom domain | None | Hostnames the bridge answers on besides its Railway domains, comma-separated |

If you give the bridge a health check, use `/health`. `/ready` fails whenever AutoMem isn't healthy, and Railway then marks the bridge's deploy failed.

To use the bridge from ChatGPT or Claude.ai, give it a public domain under Settings → Networking, then redeploy it once. The bridge reads its domain at startup and answers `403 Invalid Host` on a domain it doesn't know.

## Networking Architecture

Railway uses IPv6-based internal networking with automatic DNS resolution.

### Health Check Sequence

```mermaid
sequenceDiagram
    participant Client
    participant API as "app.py<br/>/health"
    participant Falkor as "FalkorDB<br/>redis_ping()"
    participant Qdrant as "Qdrant<br/>client.get_collections()"

    Client->>API: GET /health

    API->>Falkor: Test connection<br/>redis_ping()
    alt FalkorDB Available
        Falkor-->>API: PONG
        API->>API: Set falkordb: connected
    else FalkorDB Unavailable
        Falkor-->>API: Exception
        API->>API: Set falkordb: disconnected<br/>status: degraded
    end

    API->>Qdrant: Test connection<br/>get_collections()
    alt Qdrant Available
        Qdrant-->>API: Collections list
        API->>API: Set qdrant: connected
    else Qdrant Unavailable
        Qdrant-->>API: Exception
        API->>API: Set qdrant: disconnected<br/>status: degraded (continue anyway)
    end

    opt FalkorDB connected
        API->>Falkor: Count memories<br/>MATCH (m:Memory) RETURN count(m)
        Falkor-->>API: count
    end

    API->>API: Check enrichment queue<br/>ServiceState.enrichment_queue

    API-->>Client: 200 OK<br/>{status, falkordb, qdrant,<br/>memory_count, enrichment}
```

### IPv6 Dual-Stack Binding

Railway's internal networking uses IPv6 addresses. Services must bind to `::` (dual-stack) instead of `0.0.0.0` (IPv4 only). AutoMem v0.7.1+ handles this automatically — Flask binds to `host="::"` at startup.

If you see this in startup logs, the service is correctly bound:
```
* Running on http://[::]:8001
```

If you see the following (old versions only), upgrade to v0.7.1+:
```
* Running on http://0.0.0.0:8001
```

### Internal Service Discovery

Services communicate using internal hostnames:

| Service Name | Internal Hostname | Port | Usage |
|---|---|---|---|
| `automem` | `automem.railway.internal` | 8001 | MCP bridge connects here |
| `falkordb` | `falkordb.railway.internal` | 6379 | Memory service connects here |

The internal hostname is automatically set by Railway as `<service-name>.railway.internal`.

### TCP Proxy for External Access

TCP Proxy enables external services (like GitHub Actions) to access internal Railway services.

**When TCP Proxy Is Required**

| Use Case | Needs TCP Proxy? | Reason |
|---|---|---|
| Internal service-to-service | No | Use `.railway.internal` hostnames |
| GitHub Actions backups | Yes | External runners can't access internal network |
| Local development testing | Yes | External connection to Railway database |
| Public API access | No | Use public domains |

**Configuration Steps**

1. Railway Dashboard → `falkordb` service
2. Settings → Networking → **Enable TCP Proxy**
3. Note the generated endpoint:
   - `RAILWAY_TCP_PROXY_DOMAIN`: e.g., `monorail.proxy.rlwy.net`
   - `RAILWAY_TCP_PROXY_PORT`: e.g., `12345` (random high port)

**Usage in GitHub Actions**

For GitHub Actions backups, set these secrets:

```
FALKORDB_HOST = monorail.proxy.rlwy.net    # TCP Proxy domain
FALKORDB_PORT = 12345                       # TCP Proxy port (not 6379!)
FALKORDB_PASSWORD = <same-as-railway>
```

The backup workflow validates connectivity before running and checks that `FALKORDB_HOST` is not a `*.railway.internal` hostname (which external runners cannot reach).

## Post-Deployment Verification

After deploying all services, verify connectivity and data flow.

**Health Check**

```bash
curl https://your-project.up.railway.app/health
```

Expected response (some fields left out):
```json
{
  "status": "healthy",
  "falkordb": "connected",
  "qdrant": "connected",
  "original_text_index": "ready",
  "memory_count": 0,
  "enrichment": {
    "status": "running",
    "queue_depth": 0
  }
}
```

**Store Test Memory**

```bash
curl -X POST https://your-project.up.railway.app/memory \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"content": "Test memory for deployment verification"}'
```

**Verify Background Workers**

Check enrichment queue processing via `/health` — the `processed` count should increase after storing memories.

**Verification Checklist**

- Health endpoint returns `"status": "healthy"`
- FalkorDB shows `"connected"`
- Qdrant shows `"connected"` (if configured)
- Test memory stores successfully
- Enrichment worker processes memories (`processed` count increases)
- MCP bridge responds on `/health` (if deployed)

## Configuration Test Patterns

```mermaid
graph TB
    subgraph "Unit Tests (make test)"
        UnitConfig["No external services<br/>Mock configuration<br/>Fast execution"]

        MockFalkor["DummyGraph fixture<br/>In-memory stubs"]
        MockQdrant["Mock Qdrant client<br/>No network calls"]
        MockProvider["Mock embedding provider<br/>Deterministic outputs"]
    end

    subgraph "Integration Tests (make test-integration)"
        IntConfig["Real services via Docker<br/>Actual configuration<br/>Comprehensive validation"]

        DockerServices["docker-compose up<br/>FalkorDB + Qdrant"]
        RealConfig["Load from .env<br/>or environment"]
        TestAPICalls["HTTP requests to API<br/>AUTOMEM_TEST_BASE_URL"]
    end

    subgraph "Live Tests (make test-live)"
        LiveConfig["Railway deployment<br/>Production-like environment<br/>Safety checks"]

        ConfirmPrompt["Interactive confirmation<br/>AUTOMEM_ALLOW_LIVE=1"]
        RailwayAPI["https://automem.up.railway.app"]
        CleanupTests["Unique UUIDs<br/>Self-cleaning"]
    end

    UnitConfig --> MockFalkor
    UnitConfig --> MockQdrant
    UnitConfig --> MockProvider

    IntConfig --> DockerServices
    DockerServices --> RealConfig
    RealConfig --> TestAPICalls

    LiveConfig --> ConfirmPrompt
    ConfirmPrompt --> RailwayAPI
    RailwayAPI --> CleanupTests
```

## Environment Variables Reference

<span id="memory-service-variables"></span>

### automem Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | Yes (Railway) | `8001` | Flask listen port (`automem/runtime_wiring.py` defaults to `8001`, not Flask's own `5000`). **Must be set to 8001 on Railway** so other services can reach it at a known port |
| `FALKORDB_HOST` | Yes | `localhost` | FalkorDB hostname. Use `falkordb.railway.internal` on Railway |
| `FALKORDB_PORT` | Yes | `6379` | FalkorDB port |
| `FALKORDB_PASSWORD` | Yes | None | FalkorDB authentication password |
| `FALKORDB_GRAPH` | No | `memories` | Graph name in FalkorDB |
| `AUTOMEM_API_TOKEN` | Yes | None | API authentication token |
| `ADMIN_API_TOKEN` | Yes | None | Admin endpoint authentication |
| `OPENAI_API_KEY` | Recommended | None | Required for embeddings and classification |
| `QDRANT_URL` | Recommended | None | Qdrant Cloud endpoint |
| `QDRANT_API_KEY` | Recommended | None | Qdrant authentication |
| `QDRANT_COLLECTION` | No | `memories` | Qdrant collection name |
| `VOYAGE_API_KEY` | No | None | Alternative embedding provider to OpenAI |
| `EMBEDDING_PROVIDER` | No | `auto` | Forces a specific embedding provider instead of auto-selection |
| `VECTOR_SIZE` | No | `1024` | Embedding vector dimensionality |
| `MEMORY_CONTENT_HARD_LIMIT` | No | `2000` | Max memory content length in characters (rejected above this) |
| `MEMORY_AUTO_SUMMARIZE` | No | `true` | Auto-summarize content above the soft length limit |
| `QDRANT_TIMEOUT_SECONDS` | No | None | Qdrant client request timeout |
| `QDRANT_ENSURE_PAYLOAD_INDEXES` | No | `true` | Create Qdrant payload indexes on startup |

### falkordb Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | Yes | `6379` | Redis protocol port |
| `FALKOR_PASSWORD` | Yes | None | Database authentication |
| `REDIS_ARGS` | Recommended | None | Persistence config: `--save 60 1 --appendonly yes --appendfsync everysec` |

<span id="mcp-sse-server-variables"></span>

### mcp-automem Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | Yes | `8080` | HTTP server port |
| `AUTOMEM_API_URL` | Yes on Railway | `http://127.0.0.1:8001` | Internal URL: `http://automem.railway.internal:8001`. The default is a local address, so set it |
| `AUTOMEM_API_TOKEN` | No | None | Leave unset on the bridge. From v0.17.0 the bridge doesn't read it. With it set, an older bridge serves requests that carry no token. See [Close an open MCP bridge](/docs/reference/authentication/#close-an-open-mcp-bridge) |
| `MCP_OAUTH_SECRET` | For OAuth sign-in | None | Turns on OAuth sign-in, which ChatGPT and grok.com need. At least 32 random characters. See [Turn on OAuth](/docs/getting-started/choose-your-connection/#turn-on-oauth) |
| `MCP_ALLOWED_HOSTS` | For a custom domain | None | Hostnames the bridge answers on besides its Railway domains, comma-separated |

## Troubleshooting

### ECONNREFUSED on Port 8001

**Symptoms**

```
Error: connect ECONNREFUSED fd12:ca03:42be:0:1000:50:1079:5b6c:8001
```

MCP bridge or other services cannot connect to the `automem` service.

**Solution 1: Add PORT Variable**

Most common cause. AutoMem defaults to port `8001` when `PORT` is unset, but other services need a known, explicitly-set port to connect to reliably. Add `PORT=8001` to the `automem` service's variables in Railway Dashboard, then redeploy.

**Solution 2: Update IPv6 Binding**

If using older AutoMem versions (before v0.7.1), the service bound only to IPv4. Update to AutoMem v0.7.1 or later — Flask now binds to `host="::"` for dual-stack support.

**Solution 3: Verify Internal Hostname**

Ensure the MCP bridge uses `AUTOMEM_API_URL=http://automem.railway.internal:8001` (internal hostname, not the public domain). The first part must be the API service's name on Railway, so change it if yours isn't `automem`.

### 403 Invalid Host From the MCP Bridge

From v0.17.0 the bridge answers only on its Railway domains, `localhost` and the hosts you allow.

- **You just generated the domain:** redeploy the bridge once so it picks the domain up
- **You use a custom domain:** set `MCP_ALLOWED_HOSTS` on the bridge to the hostname, for example `memory.example.com`. If OAuth is on, set `MCP_PUBLIC_URL` to `https://memory.example.com` instead

### 503 API Token Not Configured

The memory service has no `AUTOMEM_API_TOKEN`. From v0.17.0 it then refuses API requests, `/health` included. Only `/viewer*`, `/backup` and `OPTIONS` requests skip that check. Set the variable on the memory service and redeploy. See [Authentication](/docs/reference/authentication/#503-api-token-not-configured).

### Variable Reference Not Resolving

**Symptoms**

Logs show literal `${{...}}` strings instead of resolved values.

**Cause**

Railway variable references only work in templates, not manual service configuration.

**Solution**

Replace variable references with hardcoded values:

```
# Instead of:
FALKORDB_HOST=${{FalkorDB.RAILWAY_PRIVATE_DOMAIN}}

# Use:
FALKORDB_HOST=falkordb.railway.internal
```

### FalkorDB Data Loss After Restart

**Symptoms**

All memories disappear after FalkorDB service restarts. `/health` shows `memory_count: 0`.

**Cause**

No persistent volume configured on FalkorDB service.

**Solution**

1. **Add Volume** (prevents future data loss)
   - Railway Dashboard → `falkordb` service
   - Settings → Volumes → Add Volume
   - Mount Path: `/var/lib/falkordb/data`
   - Redeploy service
2. **Recover Existing Data** (if Qdrant is intact)
   - Run `scripts/recover_from_qdrant.py`. It restores memories but not the relationships between them. See [Backup & Recovery](/docs/operations/backup/)

### GitHub Actions Backup Fails

**Symptoms**

```
Error: Connection reset by peer (error 104)
```

Backup workflow cannot connect to FalkorDB.

**Cause**

TCP Proxy not enabled or incorrect secrets configuration.

**Solution**

1. **Enable TCP Proxy** (if not already enabled)
   - Railway Dashboard → `falkordb` service
   - Settings → Networking → Enable TCP Proxy
   - Note the public endpoint
2. **Update GitHub Secrets**
   - Go to GitHub repo → Settings → Secrets and variables → Actions
   - Set these values:
     ```
     FALKORDB_HOST = monorail.proxy.rlwy.net    # TCP Proxy domain
     FALKORDB_PORT = 12345                       # TCP Proxy port (not 6379!)
     FALKORDB_PASSWORD = <same-as-railway>
     ```
3. **Verify Connectivity** — the backup workflow includes pre-flight checks that validate the TCP proxy connection before attempting backup

## Cost Optimization

Railway uses usage-based pricing with resource limits.

**Service Sizing Recommendations**

| Service | RAM | vCPU | Storage | Est. Cost/Month |
|---|---|---|---|---|
| `automem` | 512MB | 0.5 | - | ~$5 |
| `falkordb` | 1GB | 1.0 | 2GB volume | ~$10 |
| `mcp-automem` | 256MB | 0.25 | - | ~$2-3 |

**Total Estimated Cost**: $17-18/month (Railway Pro plan required: $20/month base)

**Cost-Saving Options**

1. **Remove `mcp-automem`** if only using Cursor/Claude Desktop
   - Saves ~$2-3/month
   - No impact on core API functionality
   - Delete service from Railway Dashboard
2. **Use Qdrant Cloud Free Tier**
   - 1GB storage free
   - Upgrade to $25/month for 10GB if needed
3. **Start with Smaller Volumes**
   - FalkorDB: 1GB initially (expand as needed)
   - Volume resizing is non-disruptive

## Security Best Practices

1. **Always set `FALKOR_PASSWORD`**
   - Railway auto-generates this in templates
   - For manual setup, use a strong random value
2. **Use Internal Networking**
   - Service-to-service communication via `.railway.internal` hostnames
   - Never expose FalkorDB publicly (no public domain)
3. **Rotate API Tokens Periodically**
   - Update `AUTOMEM_API_TOKEN` and `ADMIN_API_TOKEN` via Railway Dashboard
   - Redeploy affected services
4. **Disable Public Domains on FalkorDB**
   - Only `automem` and `mcp-automem` need public access
   - FalkorDB should only be accessible via internal network or TCP Proxy
5. **Service Naming Stability**
   - Internal DNS is based on service name (`<name>.railway.internal`)
   - Renaming a service updates its `RAILWAY_PRIVATE_DOMAIN`
   - Update hardcoded hostnames in other services after renaming

## Next Steps

After successful deployment:

- Configure automated backups — see [Backup & Recovery](/docs/operations/backup/)
- Set up health monitoring — see [Health Monitoring](/docs/operations/health/)
- Test disaster recovery procedures — see [Backup & Recovery](/docs/operations/backup/)
- Review environment configuration — see the [Configuration Reference](/docs/reference/configuration/)
