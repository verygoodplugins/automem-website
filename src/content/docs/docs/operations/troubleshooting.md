---
title: Troubleshooting
description: Solutions to common AutoMem issues.
sidebar:
  order: 4
---

:::note[Source files]
This page is based on [`docs/RAILWAY_DEPLOYMENT.md`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/docs/RAILWAY_DEPLOYMENT.md), [`docs/MONITORING_AND_BACKUPS.md`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/docs/MONITORING_AND_BACKUPS.md), and [`docs/MCP_SSE.md`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/docs/MCP_SSE.md) in the AutoMem repository.
:::

This page covers common operational issues and their solutions when deploying and running AutoMem. For configuration reference, see [Railway Deployment](/docs/deployment/railway/). For monitoring setup, see [Health Monitoring](/docs/operations/health/). For backup and recovery procedures, see [Backup & Recovery](/docs/operations/backup/).

---

## Connection Failures

### ECONNREFUSED Errors

The most common deployment issue is services unable to connect to each other, manifesting as `ECONNREFUSED` errors in logs.

```mermaid
graph TB
    subgraph external["External Clients"]
        Client["HTTP Client"]
    end

    subgraph railway["Railway Internal Network (IPv6)"]
        subgraph mcp["MCP bridge"]
            MCPServer["Node.js Server<br/>Binds to ::<br/>PORT from env"]
        end

        subgraph api["automem"]
            FlaskApp["Flask App<br/>app.py<br/>Binds to ::<br/>PORT from env"]
        end

        subgraph db["falkordb"]
            FalkorDB["FalkorDB<br/>Port 6379<br/>FALKORDB_PASSWORD"]
        end
    end

    Client -->|"HTTPS<br/>Public Domain"| MCPServer
    Client -->|"HTTPS<br/>Public Domain"| FlaskApp

    MCPServer -->|"HTTP<br/>automem.railway.internal:8001"| FlaskApp
    FlaskApp -->|"Redis Protocol<br/>falkordb.railway.internal:6379"| FalkorDB
```

#### Symptom: Connection Refused to Memory Service

**Error in the MCP bridge logs** (some fields left out):

```json
{"level":"error","msg":"upstream_fetch_failed","url":"http://automem.railway.internal:8001/health","method":"GET","error":"fetch failed"}
```

#### Root Cause 1: Misconfigured PORT Environment Variable

**Problem:** The server reads `PORT` from the environment and falls back to `8001` if unset — but if `PORT` is explicitly set to something other than `8001` elsewhere in the Railway config, other services still expect port 8001.

**Solution:**

1. Go to Railway Dashboard → `automem` → Variables
2. Add: `PORT=8001`
3. Redeploy the service

**Code reference:** [`automem/runtime_wiring.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/runtime_wiring.py) — reads `PORT` from environment with an `8001` default. `app.py` is a thin bootstrap module that delegates startup to `runtime_wiring.py`.

#### Root Cause 2: IPv4-Only Binding (Fixed in v0.7.1+)

**Problem:** Older versions bound to `0.0.0.0` (IPv4 only), but Railway's internal network uses IPv6 addresses.

**Check startup logs:**

```
# Expected output (v0.7.1+):
* Running on http://[::]:8001

# Bad output (old versions):
* Running on http://0.0.0.0:8001
```

**Solution:** Update to AutoMem v0.7.1 or later. Flask now binds to `::` (dual-stack IPv6/IPv4) via the `host="::"` parameter in [`automem/runtime_wiring.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/runtime_wiring.py), not in `app.py` directly.

#### Root Cause 3: Wrong Internal Hostname

**Problem:** Using public domain or incorrect internal hostname.

**Solution:** Ensure `AUTOMEM_API_URL` uses the internal hostname format:

```bash
# Correct (internal):
AUTOMEM_API_URL=http://automem.railway.internal:8001

# Incorrect (public domain):
AUTOMEM_API_URL=https://your-service.up.railway.app
```

Internal hostnames follow the pattern `{service-name}.railway.internal`. The template names the API service `automem`. If yours has another name, such as `memory-service`, use that name in the hostname.

---

### Variable Resolution Failures

#### Symptom: Variables Show Literal `${{...}}` in Logs

**Error example:**

```
FALKORDB_HOST=${{falkordb.RAILWAY_PRIVATE_DOMAIN}}
```

#### Root Cause: Template Syntax in Manual Configuration

**Problem:** Railway's `${{...}}` variable reference syntax only works in Railway templates, not manual service configuration.

```mermaid
flowchart TD
    Start["Variable not resolving?"]

    Start --> Check1{"Using Railway<br/>template deploy?"}
    Check1 -->|Yes| Check2{"Variable shows<br/>literal ${{...}}?"}
    Check1 -->|No| UseHardcoded["Use hardcoded values<br/>NOT template syntax"]

    Check2 -->|Yes| Bug["Template bug<br/>Report to Railway"]
    Check2 -->|No| Working["Working correctly"]

    UseHardcoded --> SetVars["Set variables:<br/>FALKORDB_HOST=falkordb.railway.internal<br/>FALKORDB_PASSWORD=(copy from falkordb)"]

    SetVars --> Verify["Test connection:<br/>railway run redis-cli ping"]

    Bug --> Workaround["Workaround:<br/>Use hardcoded values"]
    Workaround --> SetVars
```

**Solution:** Use hardcoded values for manual deployments:

```bash
# Set these directly in Railway Dashboard → automem → Variables
FALKORDB_HOST=falkordb.railway.internal
FALKORDB_PORT=6379
FALKORDB_PASSWORD=(copy exact value from falkordb service variables)
```

**Benefits:**
- More stable and predictable
- Easier to debug
- Works across redeployments
- Clear in logs

---

## Authentication Issues

### Invalid API Token Errors

#### Symptom: 401 Unauthorized

**Error response:**

```json
{"status": "error", "code": 401, "message": "Unauthorized"}
```

#### Diagnosis Flow

```mermaid
flowchart TD
    Error["401 Unauthorized Error"]

    Error --> Check1{"Which endpoint<br/>failing?"}

    Check1 -->|"/admin/*"| AdminToken["Check ADMIN_API_TOKEN"]
    Check1 -->|"Other endpoints"| StdToken["Check AUTOMEM_API_TOKEN"]

    AdminToken --> Verify1["Compare token in request<br/>vs Railway variables"]
    StdToken --> Verify2["Compare token in request<br/>vs Railway variables"]

    Verify1 --> Match1{"Tokens match?"}
    Verify2 --> Match2{"Tokens match?"}

    Match1 -->|No| Rotate1["Update token in:<br/>1. Railway variables<br/>2. Client config<br/>3. MCP bridge"]
    Match2 -->|No| Rotate2["Update token in:<br/>1. Railway variables<br/>2. Client config<br/>3. MCP bridge"]

    Match1 -->|Yes| CheckMethod1["Check auth method"]
    Match2 -->|Yes| CheckMethod2["Check auth method"]

    CheckMethod1 --> Methods["Supported methods:<br/>1. Authorization: Bearer TOKEN<br/>2. X-API-Key: TOKEN<br/>3. ?api_key=TOKEN"]
    CheckMethod2 --> Methods
```

#### Solution: Verify Token Configuration

**Step 1: Get current tokens**

```bash
# Check token in Railway Dashboard → automem → Variables
# Look for AUTOMEM_API_TOKEN or ADMIN_API_TOKEN
```

**Step 2: Test token**

```bash
curl -i -H "Authorization: Bearer your-token" \
  "https://your-service.up.railway.app/recall?limit=1"
```

A `401 Unauthorized` response means the service rejected the token. Do not test the token against `/health`: it skips the API token check, so it succeeds even with a wrong token.

**Step 3: If tokens don't match, update everywhere:**

1. **Railway variable** (source of truth): Update `AUTOMEM_API_TOKEN` in Railway Dashboard
2. **MCP bridge** (if using): Update the `Authorization` header value in each cloud client (Claude.ai connector, ElevenLabs agent). The bridge service shouldn't hold a copy of the token (see [Close an open MCP bridge](/docs/reference/authentication/#close-an-open-mcp-bridge))
3. **Client configuration** (Claude Desktop, Cursor, etc.): Update `.env` or platform config file with the copied token value

**Code reference:** [`automem/api/auth_helpers.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/auth_helpers.py) — `require_api_token` validates tokens (invoked from `app.py`'s `@app.before_request` hook).

---

## TCP Proxy Configuration

### When TCP Proxy is Required

TCP Proxy enables external access to FalkorDB for:

- GitHub Actions automated backups
- Local development against production
- Manual database inspection

**Not needed for:**

- Service-to-service communication (use `*.railway.internal`)
- Normal API operations

```mermaid
graph TB
    subgraph external["External Network"]
        GHA["GitHub Actions<br/>Backup Workflow"]
        DevMachine["Developer Machine<br/>redis-cli"]
    end

    subgraph railway["Railway Project"]
        subgraph services["Internal Network"]
            API["automem<br/>automem.railway.internal:8001"]
            FalkorInternal["falkordb<br/>falkordb.railway.internal:6379"]
        end

        subgraph networking["Railway Networking"]
            TCPProxy["TCP Proxy<br/>monorail.proxy.rlwy.net:XXXXX<br/>RAILWAY_TCP_PROXY_DOMAIN<br/>RAILWAY_TCP_PROXY_PORT"]
        end
    end

    API -->|"Internal connection<br/>No proxy needed"| FalkorInternal

    GHA -->|"MUST use TCP Proxy<br/>External connection"| TCPProxy
    DevMachine -->|"MUST use TCP Proxy<br/>External connection"| TCPProxy

    TCPProxy -->|"Forwards to"| FalkorInternal
```

### Symptom: GitHub Actions Backup Failing

**Error in GitHub Actions logs:**

```
❌ ERROR: Cannot connect to FalkorDB
Error: [Errno 104] Connection reset by peer
```

#### Root Cause: Using Internal Hostname from External Runner

GitHub Actions runners are outside Railway's network and cannot resolve `*.railway.internal` hostnames. The workflow at [`.github/workflows/backup.yml`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/.github/workflows/backup.yml) validates that `FALKORDB_HOST` does not contain `.railway.internal`.

#### Solution: Enable and Configure TCP Proxy

**Step 1: Enable TCP Proxy**

1. Railway Dashboard → `falkordb` service
2. Settings → Networking → **Enable TCP Proxy**
3. Note the public endpoint (e.g., `monorail.proxy.rlwy.net:12345`)

**Step 2: Update GitHub Secrets**

In your GitHub repository → Settings → Secrets and variables → Actions:

```
FALKORDB_HOST = monorail.proxy.rlwy.net
FALKORDB_PORT = 12345
FALKORDB_PASSWORD = (same password as the Railway service variable)
```

**Step 3: Test Connectivity**

```bash
# From local machine with redis-cli
redis-cli -h monorail.proxy.rlwy.net -p 12345 -a your-password ping
```

**Debug checklist:**

- TCP Proxy is enabled in Railway Dashboard
- `FALKORDB_HOST` secret uses TCP proxy domain (not `.railway.internal`)
- `FALKORDB_PORT` secret uses TCP proxy port (not `6379`)
- `FALKORDB_PASSWORD` matches value in FalkorDB service variables
- Test connection with `redis-cli` from local machine succeeds

---

## Data Synchronization Issues

### Health Monitor Drift Detection

#### Symptom: Drift Alerts or Health Check Warnings

**Log output:**

```
Inconsistency detected: FalkorDB=850, Qdrant=992, drift=14.3%
```

#### Understanding Drift Thresholds

```mermaid
flowchart TD
    Monitor["Health Monitor<br/>scripts/health_monitor.py"]

    Monitor --> Count["Count memories:<br/>FalkorDB vs Qdrant"]

    Count --> Calc["Calculate drift %:<br/>(|falkor - qdrant| / qdrant) * 100"]

    Calc --> Check{"Drift level?"}

    Check -->|"< 1%"| Normal["Normal<br/>In-flight writes<br/>No action needed"]
    Check -->|"1-5%"| Warning["Warning<br/>HEALTH_MONITOR_DRIFT_THRESHOLD<br/>Monitor but OK"]
    Check -->|"5-50%"| Alert["Alert<br/>Investigation needed<br/>Webhook notification"]
    Check -->|"> 50%"| Critical["Critical<br/>HEALTH_MONITOR_CRITICAL_THRESHOLD<br/>Data loss event<br/>Trigger recovery"]

    Alert --> Manual["Manual review:<br/>Check logs<br/>Verify writes"]
    Critical -->|"FalkorDB has fewer"| Auto["Auto-recovery (if enabled):<br/>recover_from_qdrant.py"]
    Critical -->|"Qdrant has fewer"| Repair["Alert only:<br/>POST /admin/sync"]
```

**Default thresholds:**

- `HEALTH_MONITOR_DRIFT_THRESHOLD=5` (warning level — alert if drift exceeds 5%)
- `HEALTH_MONITOR_CRITICAL_THRESHOLD=50` (critical level — trigger recovery if drift exceeds 50%)

#### Common Causes of Drift

**1. In-Flight Writes (Normal, <1% drift)**

- Memory being written during health check
- Embedding worker processing queue
- Enrichment pipeline updating metadata

**2. Failed Writes (5-10% drift)**

Qdrant upsert logic is in [`automem/api/memory.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/memory.py). If the Qdrant service is unreachable, writes to FalkorDB succeed but Qdrant writes fail with exception logging, causing drift.

**3. Data Loss Event (>50% drift)**

- FalkorDB restart without persistent volume
- Qdrant collection deleted or reset
- Manual data manipulation

#### Solution: Recover from Drift

**Option 1: Auto-Recovery (if enabled)**

Auto-recovery is off by default: the monitor only sends alerts. Enable it by starting the monitor with the `--auto-recover` flag. There is no environment variable for this. From v0.17.0 the monitor recovers only when FalkorDB has fewer memories than Qdrant. When Qdrant has fewer, call `POST /admin/sync` instead.

```bash
# Run the health monitor with automatic recovery enabled
python scripts/health_monitor.py --auto-recover --interval 300
```

**Option 2: Manual Recovery**

This inserts the memories FalkorDB is missing. It doesn't restore relationships, so restore a FalkorDB backup instead if you have one. Before v0.17.0 the script clears the graph first.

```bash
python scripts/recover_from_qdrant.py
```

**Expected recovery time:**
- 5-10 minutes for 1000 memories
- Relationships are not restored. [`POST /enrichment/reprocess`](/docs/reference/api/admin/) can rebuild some derived links, not the original ones

For complete recovery procedures, see [Backup & Recovery](/docs/operations/backup/).

---

## Embedding Provider Issues

### API Key Configuration Errors

#### Symptom: Embeddings Skipped or Placeholder Used

**Log output:**

```
Failed to initialize fastembed provider, using placeholder: <FastEmbed error>
Using placeholder embeddings (no semantic search). Install fastembed or set VOYAGE_API_KEY/OPENAI_API_KEY for semantic embeddings.
```

With `EMBEDDING_PROVIDER=auto`, both warnings appear when no Voyage or OpenAI key is set, Ollama is not configured, and FastEmbed fails to load. The first line carries the FastEmbed error. A missing API key alone does not cause this, because `auto` tries FastEmbed before it falls back to placeholder vectors.

#### Embedding Provider Selection Flow

```mermaid
flowchart TD
    Request["Embedding Request<br/>init_embedding_provider()"]

    Request --> CheckConfig{"EMBEDDING_PROVIDER<br/>config?"}

    CheckConfig -->|"auto (default)"| Priority["Auto-selection priority"]
    CheckConfig -->|"voyage"| ForceVoyage["Force Voyage<br/>Require VOYAGE_API_KEY"]
    CheckConfig -->|"openai"| ForceOpenAI["Force OpenAI<br/>Require OPENAI_API_KEY"]
    CheckConfig -->|"ollama"| ForceOllama["Force Ollama<br/>Defaults to localhost:11434"]
    CheckConfig -->|"local"| ForceLocal["Force FastEmbed<br/>Local ONNX model"]
    CheckConfig -->|"placeholder"| ForcePlaceholder["Force Placeholder<br/>Hash-based"]

    Priority --> Try1{"VOYAGE_API_KEY<br/>set?"}
    Try1 -->|Yes| Voyage["VoyageEmbeddingProvider<br/>voyage-4: 1024d"]
    Try1 -->|No| Try2{"OPENAI_API_KEY<br/>set?"}

    Try2 -->|Yes| OpenAI["OpenAIEmbeddingProvider<br/>text-embedding-3-small: 1024d"]
    Try2 -->|No| Try3{"OLLAMA_BASE_URL or<br/>OLLAMA_MODEL set?"}

    Try3 -->|Yes| Ollama["OllamaEmbeddingProvider"]
    Try3 -->|No| Try4{"FastEmbed<br/>available?"}

    Try4 -->|Yes| FastEmbed["FastEmbedProvider<br/>BAAI/bge-base-en-v1.5: 768d"]
    Try4 -->|No| Placeholder["PlaceholderEmbeddingProvider<br/>No semantic meaning"]

    Voyage --> Validate["Validate dimension<br/>matches VECTOR_SIZE"]
    OpenAI --> Validate
    Ollama --> Validate
    FastEmbed --> Validate
    Placeholder --> Validate

    ForceVoyage --> Validate
    ForceOpenAI --> Validate
    ForceOllama --> Validate
    ForceLocal --> Validate
    ForcePlaceholder --> Validate

    Validate --> Store["Store in Qdrant<br/>or log warning"]
```

#### Solution: Configure API Keys

**Step 1: Choose provider**

| Provider | Cost | Quality | Key Required |
|---|---|---|---|
| Voyage AI | $0.00012/1K tokens | Best | `VOYAGE_API_KEY` |
| OpenAI | $0.00002/1K tokens | Good | `OPENAI_API_KEY` |
| Ollama | Free (self-hosted) | Good | None — auto-selected if `OLLAMA_BASE_URL` or `OLLAMA_MODEL` is set (defaults to `http://localhost:11434`) |
| FastEmbed | Free | Good (local ONNX) | None |
| Placeholder | Free | No semantic meaning | None (testing only) |

**Step 2: Verify provider is working**

```bash
# Check service health
curl https://your-service.up.railway.app/health | jq '.status'
```

**Step 3: Re-embed existing memories (if needed)**

If you switch providers, existing memories may have incorrect-dimension vectors. Trigger re-embedding:

```bash
curl -X POST https://your-service.up.railway.app/admin/reembed \
  -H "Authorization: Bearer your-api-token" \
  -H "X-Admin-Token: your-admin-token"
```

---

### Vector Dimension Mismatch

#### Symptom: Qdrant Upsert Errors

**Error in logs:**

```
ValueError: Vector dimension mismatch: expected 768, got 1024
Failed to upsert memory to Qdrant
```

#### Root Cause: Changed Provider or Model

- **Scenario 1:** Switching from a 768d setup (`VECTOR_SIZE=768`, for example FastEmbed or OpenAI `text-embedding-3-small` truncated to 768d) to Voyage (1024d)
- **Scenario 2:** Changing `EMBEDDING_MODEL` to different dimensions
- **Scenario 3:** Existing Qdrant collection has different dimensions

#### Solution: Reconfigure or Reset Collection

**Option 1: Auto-detect existing dimensions (safe)**

The auto-detection logic in [`automem/utils/validation.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/utils/validation.py#L64-L85) compares the existing collection's dimension with `VECTOR_SIZE`. It is controlled by `VECTOR_SIZE_AUTODETECT`, which defaults to `true`: leave it enabled and restart the service, and it adopts the existing collection's dimension (with a warning in the logs) instead of failing. Auto-detection only keeps the existing dimension. It does not convert vectors from a different model, so after changing providers or models use Option 2 or 3 to re-embed.

Setting `VECTOR_SIZE_AUTODETECT=false` enforces strict matching instead. A mismatch then raises `VectorDimensionMismatchError` (logged as `FATAL: Vector dimension mismatch detected!`). From v0.17.0 [`ensure_qdrant_collection`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/stores/runtime_clients.py#L193-L197) passes the error on and `python app.py` exits. If you run the app under a WSGI server, the error appears on the first request that uses Qdrant instead. Older versions keep running with the Qdrant client disabled, so vector search is unavailable until you fix the mismatch.

**Option 2: Reset Qdrant collection (data loss)**

```bash
# Delete and recreate the collection
curl -X DELETE https://your-qdrant-url/collections/memories \
  -H "api-key: your-qdrant-key"
# Then restart the automem service to recreate with correct dimensions
```

:::caution[Data loss]
Resetting the Qdrant collection deletes all embeddings. Rebuild them from FalkorDB with `POST /admin/reembed`.
:::

**Option 3: Create new collection and migrate**

```bash
# Create a new collection with target dimensions
# Migrate by re-embedding all memories from FalkorDB
curl -X POST https://your-service.up.railway.app/admin/reembed \
  -H "Authorization: Bearer your-api-token" \
  -H "X-Admin-Token: your-admin-token"
```

---

## Performance Issues

### High Memory Usage

#### Symptom: OOM Kills or Slow Performance

**Railway logs:**

```
Error: Process killed (OOM)
Memory usage: 1.2GB / 1GB limit
```

#### Memory Usage by Component

| Component | Typical RAM | High Load | Config |
|---|---|---|---|
| Flask API | 100-200MB | 300-500MB | - |
| FalkorDB | 200-400MB | 800MB-2GB | `--maxmemory` |
| Enrichment Queue | 50-100MB | 200MB | - |
| Embedding Queue | 50-100MB | 200MB | `EMBEDDING_BATCH_SIZE` |
| **Total recommended** | **512MB-1GB** | **1.5-2GB** | Railway service size |

#### Solution: Optimize Memory Configuration

**FalkorDB memory limits:**

```bash
# In Railway Dashboard → falkordb → Variables
REDIS_ARGS=--maxmemory 512mb --maxmemory-policy allkeys-lru --save 60 1 --appendonly yes
```

**Queue size limits:**

```bash
# Reduce batch size if experiencing memory pressure
EMBEDDING_BATCH_SIZE=10
```

**Graceful degradation check:**

```bash
# Check if service is degrading gracefully
curl https://your-service.up.railway.app/health | jq '.enrichment.queue_depth'
```

---

### Slow Query Performance

#### Symptom: High Latency on /recall

**Response includes timing:**

```json
{
  "memories": [...],
  "query_time_ms": 1247.3
}
```

#### Performance Optimization Checklist

**1. Check relationship cache:**

The LRU cache in [`consolidation.py:203-218`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/consolidation.py#L203-L218) (the repo-root consolidation engine, imported by `automem/consolidation/runtime_bindings.py` — not itself inside the `automem/consolidation/` package) only lasts for one run, so it doesn't speed up the daily decay pass. A low hit rate there is normal. To see whether your decay times are typical, compare them with the [measured ones](/docs/core-concepts/consolidation/#decay-timing).

**2. Verify indexes:**

Ensure the Qdrant payload indexes are set up correctly. The index setup is in [`automem/stores/runtime_clients.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/stores/runtime_clients.py#L175-L192), which creates keyword payload indexes on `tags`, `tag_prefixes`, and `type` at startup. It runs by default; set `QDRANT_ENSURE_PAYLOAD_INDEXES` to `false` to skip it.

**3. Limit expansion:**

**4. Check batch processing:**

A high `queue_depth` in `/health` indicates the embedding worker is backlogged. Increase `EMBEDDING_BATCH_SIZE` or reduce `EMBEDDING_BATCH_TIMEOUT_SECONDS`.

---

## Diagnostic Commands

### Quick Health Check

```bash
# Full health status
curl https://your-service.up.railway.app/health | jq .

# Check specific components
curl https://your-service.up.railway.app/health | jq '{
  status: .status,
  falkordb: .falkordb,
  qdrant: .qdrant,
  enrichment: .enrichment.status,
  queue: .enrichment.queue_depth
}'
```

### Connection Testing

```bash
# Test memory service
curl https://your-service.up.railway.app/health

# Test FalkorDB via TCP proxy (external)
redis-cli -h monorail.proxy.rlwy.net -p 12345 -a your-password ping

# Test Qdrant
curl https://your-qdrant-url/collections/memories
```

### Log Analysis

```bash
# Railway CLI log streaming
railway logs --follow --service automem

# Filter for errors
railway logs | grep -E "ERROR|CRITICAL|Exception"

# Filter for performance issues (v0.17.0 or later; older versions don't print the fields)
railway logs | grep "latency_ms" | sed 's/^[^{]*//' | jq 'select(.latency_ms > 500)'

# Check drift warnings
railway logs | grep -iE "drift detected|inconsistency detected"
```

### Service Status

```bash
# List all Railway services in project
railway status

# Check specific service variables
railway variables --service automem

# Trigger manual redeploy
railway redeploy --service automem
```

---

## Getting Help

If issues persist after following this guide:

1. **Check logs first:**

   ```bash
   railway logs --service automem | tail -100
   ```

2. **Verify configuration:**
   - All required environment variables set (see [Railway Deployment](/docs/deployment/railway/))
   - Tokens match between services
   - Hostnames use internal `.railway.internal` domains
   - `PORT=8001` is set on the automem service

3. **Test minimal configuration:**
   - Deploy with only FalkorDB (no Qdrant)
   - Use placeholder embeddings (`EMBEDDING_PROVIDER=placeholder`) instead of an embedding API
   - Disable MCP bridge temporarily

4. **Open an issue:**
   - GitHub: [https://github.com/verygoodplugins/automem/issues](https://github.com/verygoodplugins/automem/issues)
   - Include: error logs, configuration (redact secrets), Railway service logs
   - Mention which troubleshooting steps you've already tried
