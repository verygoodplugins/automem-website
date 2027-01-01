---
title: Railway Deployment
description: Deploy AutoMem to Railway with persistent storage.
sidebar:
  order: 1
---

This page provides step-by-step instructions for deploying AutoMem on Railway, including service configuration, internal networking setup, and troubleshooting. Railway is a Platform-as-a-Service (PaaS) that provides containerized deployments with persistent volumes and internal service discovery.

For the fastest hosted setup with generated MCP config, see [InstaPods Deployment](/docs/deployment/instapods/). To let the installer deploy this template and capture the endpoint + token for you, see [Guided Cloud Setup](/docs/cli/guided-cloud-setup/). For local development setup, see the [Development Guide](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/INSTALLATION.md). For backup configuration and monitoring, see [Backup & Recovery](/docs/operations/backup/) and [Health Monitoring](/docs/operations/health/). For MCP bridge setup specifically, see the [MCP Integration guide](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/docs/MCP_SSE.md).

## Overview

The template deploys the AutoMem API, FalkorDB, Qdrant and a remote MCP bridge. Local clients can run the MCP package on their own machine and connect directly to the hosted API. Clients using OAuth connect to the bridge at its public HTTPS URL ending in `/mcp`.

### Production Deployment Architecture

```mermaid
graph TB
    subgraph internet["External Clients"]
        DirectAPI["Direct API Clients<br/>curl, Python, MCP package"]
        CloudAI["Cloud AI Platforms<br/>ChatGPT, Claude.ai, ElevenLabs"]
        LocalTools["Local Development Tools<br/>Grok Build desktop, Claude Desktop"]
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
                Volume["Persistent Volume<br/>/var/lib/falkordb/data"]
            LocalQdrant["Qdrant<br/>Port 6333<br/>/qdrant/storage"]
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
    CloudAI -->|Streamable HTTP| Domain2
    LocalTools -->|HTTPS| Domain1

    LB --> Domain1
    LB --> Domain2
    Domain1 --> FlaskApp
    Domain2 --> MCPBridge

    MCPBridge -->|"http://automem.railway.internal:8001<br/>AUTOMEM_API_URL"| FlaskApp

    FlaskApp -->|"redis://falkordb.railway.internal:6379<br/>FALKORDB_HOST"| FalkorDB
    FlaskApp -->|Internal| LocalQdrant
    FlaskApp -.->|Optional alternative| Qdrant
    FlaskApp -->|HTTPS| OpenAI
    FlaskApp -->|HTTPS| Voyage

    Workers --> FalkorDB
    Workers --> LocalQdrant

    FalkorDB --> Volume

    DNS -.->|Resolves| FlaskApp
    DNS -.->|Resolves| MCPBridge
    DNS -.->|Resolves| FalkorDB
```

## Quick Start: One-Click Template

The Railway template automates service provisioning with pre-configured environment variables and networking.

### What Gets Deployed

The [template described in AutoMem v0.18.0](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/docs/RAILWAY_DEPLOYMENT.md#how-updates-work) deploys prebuilt images. It names the API `automem` and the bridge `mcp-automem`, and the rest of this page uses the same names.

:::note[If your API service is called memory-service]
Earlier versions of this page used that name for the manual setup. You don't need to rename the service. Railway builds the internal hostname from the service name, so use `memory-service` wherever this page says `automem`, for example `http://memory-service.railway.internal:8001`.
:::

| Service | Image | Purpose | Public Domain |
|---|---|---|---|
| `automem` | `ghcr.io/verygoodplugins/automem:stable` | Flask API, background workers | Yes (required) |
| `falkordb` | `falkordb/falkordb:v4.20.7` | Graph database with persistence | Not needed (remove it if Railway created one) |
| `qdrant` | `qdrant/qdrant:v1.11.3` | Vector database with persistence, used unless you set `QDRANT_URL` | No (internal only) |
| `mcp-automem` | `ghcr.io/verygoodplugins/mcp-automem:stable` | MCP bridge for cloud AI platforms | Yes (if using ChatGPT/Claude.ai) |

:::danger[Remove AUTOMEM_API_TOKEN from the bridge after a template deploy]
Check whether your template set `AUTOMEM_API_TOKEN` on the bridge service (`mcp-automem`). From v0.17.0 the bridge doesn't read it. A bridge older than that uses it to serve requests that carry no token, so with a public domain it is open to anyone who has its URL. If present, delete the variable from the bridge and keep it on the API service. If the bridge's health check path is `/ready`, change it to `/health` first. See [Close an open MCP bridge](/docs/reference/authentication/#close-an-open-mcp-bridge).
:::

:::caution[Keep a 4.x FalkorDB volume on a 4.x image]
Projects deployed before 2026-12-25 may still use `falkordb/falkordb:latest`. That tag moved from 4.x to 6.0 on 2026-09-29. FalkorDB 6 can't start on a volume that AutoMem wrote with 4.x. The container restarts in a loop and the API stays down, but the data is still there. If you deployed before then, set the service's image to a `v4.x` tag before it redeploys. Choose one no older than the version you run now. If it already redeployed and FalkorDB won't start, put the 4.x tag back. To move to 6, take a backup and follow FalkorDB's [upgrade notes](https://github.com/FalkorDB/FalkorDB/releases/tag/v6.4.0).
:::

:::caution[Check password protection on older deployments]
Before 2026-12-25 the template generated a password without passing it to FalkorDB. Check that the API’s `FALKORDB_PASSWORD` and any backup jobs use the same value as `FALKOR_PASSWORD` on `falkordb`. Then follow [Step 1](#step-1-falkordb-service) to set `--requirepass`, remove any public domain on the database and verify that it rejects unauthenticated requests.
:::

### Template Variables (Auto-Generated)

The template generates `AUTOMEM_API_TOKEN` and `ADMIN_API_TOKEN` on `automem` and `FALKOR_PASSWORD` on `falkordb`. The API reads the database password through a variable reference. You can optionally set `VOYAGE_API_KEY` or `OPENAI_API_KEY` on `automem` for hosted embeddings. See [Embedding providers](/docs/architecture/embeddings/) for the selection order and local alternatives.

The template runs its own Qdrant. To use Qdrant Cloud instead, set `QDRANT_URL` and `QDRANT_API_KEY` on `automem`. For remote clients, [configure the bridge](#step-3-mcp-bridge-optional) after deployment. OAuth sign-in requires a public domain and a separate `MCP_OAUTH_SECRET`.

## Manual Deployment

For production deployments or custom configurations, manual setup provides more control.

### Step 1: FalkorDB Service

For a new database use `falkordb/falkordb:v4.20.7`. In **Project Settings → Shared Variables**, create `FALKOR_PASSWORD` with a long random value containing only letters and digits. Set these variables on `falkordb`.

| Variable | Value | Purpose |
|---|---|---|
| `PORT` | `6379` | Redis protocol port |
| `FALKOR_PASSWORD` | `${{shared.FALKOR_PASSWORD}}` | Password shared with the API |
| `REDIS_ARGS` | `--save 60 1 --appendonly yes --appendfsync everysec --requirepass ${{FALKOR_PASSWORD}}` | Persistence and authentication |

The image only enforces the password when `REDIS_ARGS` passes it to Redis with `--requirepass`. After redeploying, run `redis-cli ping` in a shell on `falkordb` without credentials. Expect `NOAUTH Authentication required.` If you get `PONG`, the database still accepts unauthenticated connections. Keep it private.

**Volume Configuration**

- **Mount Path**: `/var/lib/falkordb/data` (not `/data`)
- **Minimum Size**: 1GB (adjust based on expected data)
- **Purpose**: Persists graph data across container restarts

### Vector storage

For a self-hosted vector store, add a private `qdrant/qdrant:v1.11.3` service named `qdrant` with a volume at `/qdrant/storage`. Set `QDRANT__SERVICE__HOST=::` so it accepts IPv6 connections. Set `QDRANT_HOST=qdrant.railway.internal` on the API. For Qdrant Cloud, use `QDRANT_URL` and `QDRANT_API_KEY` on the API instead.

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

Set separate, randomly generated `AUTOMEM_API_TOKEN` and `ADMIN_API_TOKEN` values on `automem`. For the database connection, use [Railway variable references](https://docs.railway.com/variables#reference-variables). These work for both manual and template deployments. Match the service name exactly.

```text
FALKORDB_HOST=${{falkordb.RAILWAY_PRIVATE_DOMAIN}}
FALKORDB_PORT=6379
FALKORDB_PASSWORD=${{falkordb.FALKOR_PASSWORD}}
```

**Health Check Configuration**

Set the path and timeout in the service's settings. Railway doesn't run a health check until you set one.

- **Path**: `/health`
- **Timeout**: 100 seconds
- **Expected Response**: `{"status": "healthy"}`

Set `AUTOMEM_API_TOKEN` before you turn the health check on. From v0.17.0 the API answers `503 API token not configured` on `/health` too while the variable is missing, and Railway then marks the deploy failed.

### Step 3: MCP Bridge (Optional)

Cloud AI platforms (ChatGPT on the web or your phone, Claude.ai, grok.com, ElevenLabs) need the MCP bridge. Apps on your own machine, such as Grok Build desktop (formerly Cursor), ChatGPT desktop and Claude Code, can use it but don't need it: [Choose Your Connection](/docs/getting-started/choose-your-connection/) shows what each one supports. Skip this step if every app runs the local package or calls the API directly. Name the service `mcp-automem`, as the template does. Its code is in the `mcp-sse-server/` folder. A bridge you already run under another name keeps working.

**Build Configuration**

```
Builder: DOCKERFILE
Dockerfile Path: Dockerfile (relative to the root directory)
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
| `MCP_PUBLIC_URL` | For OAuth on a custom domain | Railway public domain | Public origin such as `https://memory.example.com` |
| `MCP_ALLOWED_HOSTS` | For additional domains | None | Other hostnames the bridge answers on, comma-separated |

If you give the bridge a health check, use `/health`. `/ready` fails whenever AutoMem isn't healthy, and Railway then marks the bridge's deploy failed.

To use the bridge from ChatGPT or Claude.ai, give it a public domain under Settings → Networking, then redeploy it once. The bridge reads its domain at startup and answers `403 Invalid Host` on a domain it doesn't know.

Give clients the public URL ending in `/mcp`. On the **API** service, you can optionally set `AUTOMEM_MCP_URL=https://memory.example.com/mcp` to advertise the bridge to the installer. AutoMem v0.18.0 and later return this as `mcp_url` on the public `/health` endpoint. Leave it unset to keep the address private. Enter the API key only when the bridge asks you to sign in.

## Networking Architecture

Railway uses IPv6-based internal networking with automatic DNS resolution.

### Health Check Sequence

```mermaid
sequenceDiagram
    participant Client
    participant API as "app.py<br/>/health"
    participant Falkor as "FalkorDB<br/>get_memory_graph()"
    participant Qdrant as "Qdrant<br/>get_qdrant_client()"

    Client->>API: GET /health

    API->>Falkor: Get graph handle<br/>get_memory_graph()
    alt FalkorDB Available
        Falkor-->>API: graph handle
        API->>API: Set falkordb: connected
    else FalkorDB Unavailable
        Falkor-->>API: None
        API->>API: Set falkordb: disconnected<br/>status: degraded
    end

    API->>Qdrant: Get client<br/>get_qdrant_client()
    alt Qdrant Available
        Qdrant-->>API: client
        API->>API: Set qdrant: connected
    else Qdrant Unavailable
        Qdrant-->>API: None
        API->>API: Set qdrant: disconnected<br/>status: degraded (continue anyway)
    end

    opt FalkorDB connected
        API->>Falkor: Count memories excluding configured types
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

Before opening a proxy, [verify that FalkorDB requires authentication](#step-1-falkordb-service). A TCP proxy exposes a public endpoint.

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
| `OPENAI_API_KEY` | No | None | OpenAI embeddings and classification |
| `QDRANT_URL` | For Qdrant Cloud | None | Full Qdrant URL, overrides `QDRANT_HOST` |
| `QDRANT_HOST` | For internal Qdrant | None | Private hostname, defaults to port 6333 |
| `QDRANT_API_KEY` | For protected instances | None | Qdrant authentication |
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
| `REDIS_ARGS` | Yes | None | `--save 60 1 --appendonly yes --appendfsync everysec --requirepass ${{FALKOR_PASSWORD}}` |

<span id="mcp-sse-server-variables"></span>

### mcp-automem Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | Yes | `8080` | HTTP server port |
| `AUTOMEM_API_URL` | Yes on Railway | `http://127.0.0.1:8001` | Internal URL: `http://automem.railway.internal:8001`. The default is a local address, so set it |
| `AUTOMEM_API_TOKEN` | No | None | Leave unset on the bridge. From v0.17.0 the bridge doesn't read it. With it set, an older bridge serves requests that carry no token. See [Close an open MCP bridge](/docs/reference/authentication/#close-an-open-mcp-bridge) |
| `MCP_OAUTH_SECRET` | For OAuth sign-in | None | Turns on OAuth sign-in, which ChatGPT and grok.com need. At least 32 random characters. See [Turn on OAuth](/docs/getting-started/choose-your-connection/#turn-on-oauth) |
| `MCP_PUBLIC_URL` | For OAuth on a custom domain | Railway public domain | Public origin such as `https://memory.example.com` |
| `MCP_ALLOWED_HOSTS` | For additional domains | None | Other hostnames the bridge answers on, comma-separated |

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

The reference may name the wrong service or variable.

**Solution**

In **Variables**, use Railway’s autocomplete to select the service and variable. For a service called `falkordb`, use `${{falkordb.RAILWAY_PRIVATE_DOMAIN}}` and `${{falkordb.FALKOR_PASSWORD}}`. Deploy the staged changes and check `/health` for `"falkordb": "connected"`.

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

Check [Railway pricing](https://railway.com/pricing) and your project’s usage for the cost of each service and its storage. The template runs two databases, the API and the bridge. You can omit the bridge if all your clients use the local MCP package or the REST API directly. Keep it for remote plugins and hosted connectors.

## Security Best Practices

1. **Enforce the password with `--requirepass ${{FALKOR_PASSWORD}}`**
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
