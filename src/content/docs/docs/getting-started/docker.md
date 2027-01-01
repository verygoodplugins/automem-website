---
title: Docker & Local Dev
description: Run AutoMem locally with Docker Compose or bare Flask for development.
sidebar:
  order: 3
---

For a local setup, use the published Docker image below. To have the [guided installer](/docs/cli/setup/) build the stack and configure your apps together, follow [Quick Start](/docs/getting-started/quick-start/). Choose one route to avoid running two stacks on the same port. If you want to change the server code, use the [source checkout](#starting-the-stack).

## Prebuilt image

The [published AutoMem image](https://github.com/verygoodplugins/automem/pkgs/container/automem) supports Intel/AMD and Apple Silicon. The downloadable Compose file runs it alongside FalkorDB and Qdrant, with persistent volumes. You need a running Docker engine and Docker Compose.

### Download the stack

In a new directory, download [compose.yaml](/downloads/compose.yaml). With a macOS or Linux terminal, you can run:

```bash
mkdir automem-local
cd automem-local
curl -fsSLO https://automem.ai/downloads/compose.yaml
```

Create a file named `.env` beside it. Give the two tokens distinct random values. For example, run `openssl rand -hex 32` twice and paste one result for each token.

```dotenv
AUTOMEM_API_TOKEN=replace-with-your-first-random-token
ADMIN_API_TOKEN=replace-with-your-second-random-token
EMBEDDING_PROVIDER=local
VECTOR_SIZE=768
```

This example selects FastEmbed's BGE Base model. Its first startup downloads the model and uses your machine's RAM and CPU. For a smaller local model, choose `VECTOR_SIZE=384` **before creating the collection**. For a hosted embedding API, set its key, provider, and matching dimension using the [embedding guide](/docs/architecture/embeddings/#provider-specific-configuration).

### Start and connect

```bash
docker compose up -d
curl http://localhost:8001/health
npx @verygoodplugins/mcp-automem install --target existing
```

If `curl` says `Empty reply from server`, the API is still starting. Wait a few seconds and run it again. Continue when it answers with `"status":"healthy"`. In this recording the images are already downloaded, so your first start takes longer:

<video controls muted playsinline preload="none" width="1200" height="740" style="width: 100%; height: auto" poster="/img/docs/docker-start-still.png" src="/img/docs/docker-start.mp4" aria-label="Recording of docker compose up. The first health check gets an empty reply, and the same check a few seconds later reports healthy"></video>

The last command needs Node.js and npm. Enter `http://localhost:8001` and the value of `AUTOMEM_API_TOKEN`. Then [store and recall your first memory](/docs/getting-started/quick-start/#try-it-end-to-end).

The API is bound to localhost and database ports stay inside the Compose network. This differs from the source-development Compose file described below. Keep the directory and volumes between restarts. `docker compose down` stops the stack while retaining its data. If the health check still fails after a minute, look at `docker compose logs automem`.

To update AutoMem, back up your data, run `docker compose pull automem`, then `docker compose up -d`. This leaves FalkorDB and Qdrant on the images you have. Keep the `compose.yaml` you already have. Keep an existing model and dimension unless you are following a [re-embedding migration](/docs/architecture/embeddings/#manual-re-embedding).

:::caution[Already running this stack? Keep your FalkorDB image]
The file now pins `falkordb/falkordb:v4.20.7`. Copies downloaded before 2026-12-25 used `falkordb/falkordb:latest`, which was FalkorDB 6, and 4.x may not start on that data. Don't replace your file with the new one. Instead, set its FalkorDB image to the exact version you run now, so a later pull can't change it. [Service Details](#service-details) shows how to find the version.
:::

---

## Installation Method Comparison

The rest of this guide covers development from a source checkout. Its Compose file publishes different ports from the prebuilt stack above.

| Feature | Docker Compose | Bare Metal |
|---------|---------------|-----------|
| External Access | API port published on all host interfaces, databases on `127.0.0.1` ([see below](#restricting-network-exposure)) | `app.py` listens on all interfaces |
| Data Persistence | Named volumes (manual backup) | External DB dependent |
| Use Case | Full-stack development | API development only |
| Services Included | `app.py`, FalkorDB, Qdrant | `app.py` only |

**Prerequisites for bare Python:**

| Requirement | Version | Purpose |
|-------------|---------|---------|
| Python | 3.10+ | Runtime for `app.py` and background workers |
| Git | Any recent | Repository cloning |

---

<span id="docker-compose-recommended"></span>

## Docker Compose for source development

Use Docker Compose v2.24 or newer for the optional `.env.bench` file in the source checkout. Docker Compose provides a complete, isolated stack with FalkorDB, Qdrant, and the Flask API running in containers with persistent volumes.

```mermaid
graph TB
    subgraph host["Host Machine"]
        Make["make dev<br/>docker compose up"]

        subgraph docker["Docker Network<br/>automem_default"]
            API["flask-api<br/>app.py<br/>localhost:8001"]
            Falkor["falkordb<br/>localhost:6379"]
            QdrantLocal["qdrant<br/>localhost:6333"]
        end

        subgraph volumes["Docker Volumes"]
            FalkorVol["falkordb_data<br/>/data"]
            QdrantVol["qdrant_data<br/>/qdrant/storage"]
        end
    end

    subgraph tools["Development Tools"]
        Curl["curl<br/>localhost:8001"]
        Python["Python Scripts<br/>scripts/"]
        Tests["pytest<br/>tests/"]
    end

    Make --> API
    Make --> Falkor
    Make --> QdrantLocal

    API --> Falkor
    API --> QdrantLocal

    Falkor --> FalkorVol
    QdrantLocal --> QdrantVol

    Curl --> API
    Python --> API
    Tests --> API
```

### Prerequisites

- Docker 20.10+
- [Docker Compose 2.24.0 or later](https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/)
- Git

### Starting the Stack

Clone the server repository and open its directory.

```bash
git clone https://github.com/verygoodplugins/automem.git
cd automem
```

Set the provider in the repository's `.env` before starting the stack. For on-server embeddings, use:

```dotenv
EMBEDDING_PROVIDER=local
VECTOR_SIZE=1024
```

This selects FastEmbed with BGE Large for a new 1024-dimension collection. For Ollama or a hosted embedding API, use the corresponding settings in [Embedding Generation](/docs/architecture/embeddings/#provider-specific-configuration).

Compose publishes the API port on all host interfaces by default. From v0.16.3 the database ports are on `127.0.0.1` only. On a shared network, [restrict port exposure](#restricting-network-exposure) and set your own API and admin tokens before startup.

**Method 1 — Makefile (recommended):**

```bash
make dev
```

This runs `docker compose up --build` and rebuilds the Flask API image if `Dockerfile` or `requirements.txt` have changed.

**Method 2 — Direct Docker Compose:**

```bash
docker compose up --build
```

Confirm the API is reachable with `curl http://localhost:8001/health`, then connect your agent with `npx @verygoodplugins/mcp-automem install --target existing`, or [by hand](/docs/cli/setup/#connect-an-agent-by-hand). When prompted, enter the API URL and the value of the server's `AUTOMEM_API_TOKEN`.

### Service Details

| Service | Image/Build | Ports | Purpose | Health Check |
|---------|-------------|-------|---------|-------------|
| `flask-api` | Built from Dockerfile | 8001 | AutoMem Flask API with background workers | None (depends on FalkorDB health) |
| `falkordb` | `falkordb/falkordb:v4.20.7` | 6379 (Redis), 3000 (UI) | Graph database (canonical memory storage) | Password-aware `redis-cli ping` every 10s |
| `qdrant` | `qdrant/qdrant:v1.11.3` | 6333 (REST), 6334 (gRPC) | Vector search database (optional) | None (service_started) |

:::caution[Match the FalkorDB image to your data]
Since v0.17.0, AutoMem's `docker-compose.yml` pins `falkordb/falkordb:v4.20.7`. Earlier versions used `falkordb/falkordb:latest`, which moved from 4.x to 6.0 on 2026-09-29. Before you update or pull, check which version you run now:

```bash
docker compose exec falkordb redis-cli MODULE LIST
```

With password protection, use `redis-cli --askpass` to enter the password at the prompt. The `ver` of the `graph` module is the version as one number: `42007` is 4.20.7 and `60004` is 6.0.4.

- **4.x:** use a `v4.x` tag no older than that version. FalkorDB 6 can't start on data that AutoMem wrote with 4.x. The container restarts in a loop and the API stays down.
- **6.x:** set the image to that exact version, for example `falkordb/falkordb:6.0.4`. FalkorDB 4.x may not start on this data. From 6.2, the default images also can't read data from earlier 6.x images.

If FalkorDB won't start after an update, your data is still in the volume. Set the image back to the version you ran before. To move from 4.x to 6, take a backup and follow FalkorDB's [upgrade notes](https://github.com/FalkorDB/FalkorDB/releases/tag/v6.4.0).
:::

**Default service URLs:**
- API: `http://localhost:8001`
- FalkorDB: `localhost:6379` (Redis protocol)
- FalkorDB UI (built-in, official): `http://localhost:3000` — use this for local graph inspection
- Qdrant: `http://localhost:6333`

> **Local FalkorDB UI vs `/viewer`.** The FalkorDB browser at `http://localhost:3000` is the official local graph-inspection UI shipped inside the `falkordb` container. The `/viewer` path on the AutoMem API is the production entrypoint — it redirects to the standalone [`automem-graph-viewer`](https://github.com/verygoodplugins/automem-graph-viewer) app when `GRAPH_VIEWER_URL` is set, and does not serve a local UI. If you run that standalone viewer locally alongside the Docker stack, note that it may also default to `http://localhost:3000`, so you will need to change one of the ports (for example, set `PORT` for the viewer) to avoid a collision.

### Volume Configuration

Docker Compose defines named volumes for persistent data and a bind mount for the source tree:

| Volume | Container Path | Purpose | Persistence Level |
|--------|---------------|---------|------------------|
| `falkordb_data` | `/data` | RDB snapshots + AOF (append-only file) | High (every 60s or 1 key change) |
| `qdrant_data` | `/qdrant/storage` | Vector collections + write-ahead log | High (write-ahead log) |
| `fastembed_models` | `/root/.config/automem/models` | Downloaded ONNX embedding models | Medium (cache, re-downloadable) |
| `.` (bind mount) | `/app` | Source code (see note below — editing files does not auto-reload the running server) | N/A (host filesystem) |
| `./backups/falkordb` | `/backups` | Manual RDB exports | N/A (host filesystem) |
| `./backups/qdrant` | `/backups` | Manual snapshot exports | N/A (host filesystem) |

**FalkorDB persistence settings** (`REDIS_ARGS` in `docker-compose.yml`):

- `--save 60 1` — Create RDB snapshot every 60 seconds if at least 1 key changed
- `--appendonly yes` — Enable AOF for durability
- `--appendfsync everysec` — Sync AOF to disk every second

From AutoMem v0.18.0, the **source** Compose file adds `--requirepass` when you set `FALKORDB_PASSWORD`. Use a value without spaces, tabs or line breaks. The downloadable prebuilt stack keeps FalkorDB on the internal network and does not pass this variable.

The persistence directory itself is set separately via `FALKORDB_DATA_PATH=/data` (not via a `--dir` flag in `REDIS_ARGS`): FalkorDB's container entrypoint always appends `--dir $FALKORDB_DATA_PATH` after `REDIS_ARGS`, so any `--dir` value inside `REDIS_ARGS` would be silently overridden.

### Environment Variables

Required variables for the Docker Compose stack:

| Variable | Docker Compose Default | Purpose | Notes |
|----------|----------------------|---------|-------|
| `PORT` | `8001` | Flask API port | Must match container port mapping |
| `AUTOMEM_API_TOKEN` | `${AUTOMEM_API_TOKEN:-test-token}` | Client authentication | Set via shell or `.env` |
| `ADMIN_API_TOKEN` | `${ADMIN_API_TOKEN:-test-admin-token}` | Admin endpoint authentication | Set via shell or `.env` |
| `FALKORDB_HOST` | `falkordb` | FalkorDB service name | Docker internal DNS resolution |
| `FALKORDB_PORT` | `6379` | FalkorDB port | Standard Redis port |

Optional variables with defaults:

| Variable | Docker Compose Default | Purpose | Notes |
|----------|----------------------|---------|-------|
| `FLASK_ENV` | `development` | Flask environment mode | Set for convention, but not read by `app.py` — see hot-reload note below |
| `FLASK_DEBUG` | `"1"` | Flask debug flag | Set for convention, but not read by `app.py` — see hot-reload note below |
| `FALKORDB_PASSWORD` | `${FALKORDB_PASSWORD:-}` | FalkorDB authentication | Empty by default (no auth) |
| `QDRANT_URL` | `http://qdrant:6333` | Qdrant endpoint | Docker internal URL |
| `QDRANT_API_KEY` | `${QDRANT_API_KEY:-}` | Qdrant authentication | Not required for local Qdrant |
| `OPENAI_API_KEY` | `${OPENAI_API_KEY:-}` | OpenAI API access | Optional. `auto` tries it after Voyage; without it, `auto` tries configured Ollama, then FastEmbed, then placeholder embeddings |
| `VOYAGE_API_KEY` | `${VOYAGE_API_KEY:-}` | Voyage AI API access | Used when `EMBEDDING_PROVIDER=voyage` or auto-selected |
| `EMBEDDING_PROVIDER` | `${EMBEDDING_PROVIDER:-auto}` | Provider selection | `auto\|voyage\|openai\|ollama\|local\|placeholder` |
| `VECTOR_SIZE` | `${VECTOR_SIZE:-1024}` | Embedding vector dimension | Reported as `vector_dimensions.configured` in `/health` |
| `AUTOMEM_MODELS_DIR` | `/root/.config/automem/models` | FastEmbed model cache | Must match volume mount path |

Environment variable resolution order inside Docker Compose:

1. **Process environment** — `export OPENAI_API_KEY=sk-...` before running `docker compose up`
2. **`.env` file** — Create `.env` in project root with `OPENAI_API_KEY=sk-...`
3. **Docker Compose defaults** — Fallback values in `docker-compose.yml`

### Service Dependencies and Health Checks

Docker Compose manages startup order using `depends_on` conditions:

- **FalkorDB** has an active health check (password-aware `redis-cli ping` every 10s, 5 retries)
- **Flask API** waits for `condition: service_healthy` on FalkorDB — it will not start until FalkorDB is accepting connections
- **Qdrant** uses `condition: service_started` — the Flask API starts as soon as the Qdrant container starts and handles connection failures gracefully

### Port Mappings

| Container Port | Default Host Port | Service | Protocol | Purpose |
|---------------|-------------------|---------|----------|---------|
| 8001 | 8001 | flask-api | HTTP | AutoMem REST API |
| 6379 | 6379 | falkordb | TCP (Redis) | FalkorDB graph queries |
| 3000 | 3000 | falkordb | HTTP | FalkorDB built-in web UI |
| 6333 | 6333 | qdrant | HTTP | Qdrant vector search API |
| 6334 | 6334 | qdrant | gRPC | Qdrant gRPC API |

Each host port can be overridden with an environment variable (set in your shell or `.env`): `AUTOMEM_API_HOST_PORT` (API), `FALKORDB_HOST_PORT` (Redis), `FALKORDB_BROWSER_HOST_PORT` (FalkorDB UI), `QDRANT_HOST_PORT` (Qdrant REST), and `QDRANT_GRPC_HOST_PORT` (Qdrant gRPC). Only the host side changes: container ports and the service-to-service addresses below stay the same. If you change `AUTOMEM_API_HOST_PORT`, use that port instead of `8001` when you call the Compose stack from the host.

The API port is published on all host interfaces, not only on `localhost`. From v0.16.3 the FalkorDB and Qdrant ports are published on `127.0.0.1` only, unless you set `AUTOMEM_DB_BIND_ADDRESS`. See [Restricting Network Exposure](#restricting-network-exposure) before you run the stack anywhere other than a trusted machine.

Flask API connects to dependencies using service names (`FALKORDB_HOST=falkordb`, `QDRANT_URL=http://qdrant:6333`). Docker Compose automatically creates DNS entries for each service name on the `automem_default` bridge network.

### Development Workflow

**Makefile commands reference:**

| Command | Underlying Action | Purpose | Data Loss Risk |
|---------|-----------------|---------|---------------|
| `make dev` | `docker compose up --build` | Start all services, rebuild images if Dockerfile changed | None |
| `make stop` | `docker compose down` | Stop containers, preserve volumes | None |
| `make logs` | `docker compose logs -f flask-api` | Follow Flask API logs in real-time | None |
| `make test-integration` | Start services, run `pytest -rs -m integration`, keep running | Run integration test suite against local Docker stack | None (uses test tokens) |
| `make clean` | `docker compose down -v` | Stop containers, remove volumes | **High** — deletes all memory data |

**No hot-reload — restart required after code changes:**

The Flask API container mounts the project directory as a volume, and `docker-compose.yml` sets `FLASK_ENV=development` / `FLASK_DEBUG=1`. However, `app.py` starts the server via `run_default_server()`, which always calls `app.run(host="::", port=port, debug=False)` — the `debug` flag is hardcoded, so `FLASK_ENV`/`FLASK_DEBUG` have no effect and Werkzeug's auto-reloader never activates. Editing a Python file will **not** reload the running server; restart the container to pick up changes: `docker compose restart flask-api` (or `make stop && make dev`).

**Running integration tests:**

`make test-integration` orchestrates a full test run:

1. Starts Docker Compose with test tokens (`AUTOMEM_API_TOKEN=test-token`, `ADMIN_API_TOKEN=test-admin-token`)
2. Waits 5 seconds for service initialization
3. Runs pytest with `AUTOMEM_RUN_INTEGRATION_TESTS=1`
4. Leaves services running for debugging

---

## Bare Metal Python

Direct execution of `app.py` without containerization. Requires external database instances.

### Prerequisites

- External FalkorDB instance on port 6379
- Optional: External Qdrant instance on port 6333
- Python 3.10+ virtual environment

### Setup Steps

**Step 1 — Create virtual environment and install dependencies:**

```bash
git clone https://github.com/verygoodplugins/automem.git
cd automem
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

**Step 2 — Configure environment:**

Create `.env` in project root or export variables:

```bash
FALKORDB_HOST=localhost
FALKORDB_PORT=6379
AUTOMEM_API_TOKEN=your-dev-token
ADMIN_API_TOKEN=your-admin-token
PORT=8001
# Optional: enable vector search
QDRANT_URL=http://localhost:6333
# Optional: enable real embeddings
OPENAI_API_KEY=sk-...
```

**Step 3 — Run the application:**

```bash
python app.py
```

**Expected startup output:**

```
2026-07-16 12:00:00,000 | INFO | automem.api | Starting Flask API on port 8001
 * Running on http://[::]:8001
Press CTRL+C to quit
```

`app.py` logs a single line before initializing FalkorDB, Qdrant, and the enrichment/embedding/consolidation workers — there is no per-step "connecting to..." or "worker started" logging. FalkorDB and Qdrant connection failures are caught internally and degrade gracefully (the service starts with that dependency marked unavailable — check `/health` below); `sys.exit(1)` is reserved for genuinely fatal initialization errors, such as a Qdrant vector-dimension mismatch with autodetection disabled. The server binds to `[::]` (IPv6 dual-stack) on port 8001.

---

## Verification and Health Checks

After starting either method, verify AutoMem is operational:

```bash
curl http://localhost:8001/health
```

**Expected response (healthy):**

```json
{
  "status": "healthy",
  "falkordb": "connected",
  "qdrant": "connected",
  "memory_count": 0,
  "vector_count": 0,
  "sync_status": "synced",
  "vector_dimensions": {
    "configured": 1024,
    "effective": 1024,
    "collection": 1024,
    "mismatch": false
  },
  "enrichment": {
    "status": "running",
    "queue_depth": 0,
    "pending": 0,
    "inflight": 0,
    "processed": 0,
    "failed": 0
  },
  "timestamp": "2026-07-16T12:00:00+00:00",
  "graph": "memories"
}
```

**Response fields:**

| Field | Type | Description |
|-------|------|-------------|
| `status` | string | Overall health: `"healthy"` or `"degraded"` (either database disconnected, or vector/graph counts have drifted apart) |
| `falkordb` | string | FalkorDB connection: `"connected"` or `"disconnected"` |
| `qdrant` | string | Qdrant connection: `"connected"` or `"disconnected"` |
| `memory_count` | integer | Total memories in the graph |
| `vector_count` | integer or `null` | Total points in the Qdrant collection; `null` if the count couldn't be collected (e.g. Qdrant disconnected) |
| `sync_status` | string | `"synced"`, `"drift_detected"` (fewer vectors than memories), `"orphaned_vectors"` (more vectors than memories), or `"unknown"` (one of the counts is unavailable, so nothing to compare) |
| `vector_dimensions` | object | Configured vs. effective vs. collection embedding dimension, and whether they `mismatch` |
| `enrichment.status` | string | Worker thread state: `"running"` or `"stopped"` |
| `enrichment.queue_depth` | integer | Jobs currently queued |
| `enrichment.pending` / `.inflight` | integer | Jobs waiting vs. actively processing |
| `enrichment.processed` / `.failed` | integer | Lifetime success/failure counters |
| `graph` | string | FalkorDB graph name (default: `memories`) |

:::note
Qdrant is optional but is **not** disabled by default in this local Docker Compose setup — `docker-compose.yml` runs a `qdrant` service and points `QDRANT_URL` at it, so `"qdrant": "connected"` is the expected steady state here. If you deliberately run without Qdrant (e.g. bare-metal without `QDRANT_URL` set), the field reports `"disconnected"` and `status` becomes `"degraded"`; vector search is unavailable but graph-based operations continue normally.
:::

### Common Health Check Failures

| Problem | Cause | Solution |
|---------|-------|---------|
| 503 Service Unavailable | FalkorDB not running | `docker compose up -d falkordb` |
| 503 Service Unavailable | Incorrect `FALKORDB_HOST` | Railway uses `.railway.internal`; Docker uses `falkordb` |
| 503 Service Unavailable | Wrong `FALKORDB_PORT` | Default is `6379` |
| 503 Service Unavailable | Auth failure | Check `FALKORDB_PASSWORD` matches both services |

### First Memory Test

After the health check passes, store and retrieve a test memory:

```bash
# Store a memory
curl -X POST http://localhost:8001/memory \
  -H "Authorization: Bearer test-token" \
  -H "Content-Type: application/json" \
  -d '{"content": "Prefer PostgreSQL for relational data", "type": "Preference"}'

# Recall memories
curl "http://localhost:8001/recall?query=database+preferences" \
  -H "Authorization: Bearer test-token"
```

**Successful response indicators:**
- POST returns `201 Created` with `memory_id`
- GET `/recall` returns non-empty `results` array
- Memory appears with `match_type: "vector"` or `"keyword"`

---

## Production Considerations

Docker Compose is optimized for development. Production deployments require additional hardening:

| Aspect | Docker Compose (Dev) | Production Recommendations |
|--------|---------------------|--------------------------|
| **Debug Mode** | Compose exports `FLASK_DEBUG=1`; the server runs with `debug=False` | Remove the debug exports from the compose file. AutoMem has no log-level variable: the server logs at `INFO` |
| **API Tokens** | Defaults to `test-token`, `test-admin-token` | Generate cryptographically secure tokens (32+ chars) |
| **Port Exposure** | API port published on all host interfaces; database ports on `127.0.0.1` | Bind the API to `127.0.0.1` too; to filter instead, use Docker's `DOCKER-USER` iptables chain or an external firewall (on Linux, ufw and firewalld rules do not apply to Docker-published ports); use a reverse proxy (nginx, Traefik) and expose only necessary ports |
| **Volume Backups** | Manual exports to `./backups/` | Automated backups to S3/remote storage |
| **Resource Limits** | Unlimited | Set `deploy.resources.limits` in docker-compose.yml |
| **Restart Policy** | `restart: unless-stopped` | Use `restart: always` with health checks |
| **SSL/TLS** | HTTP only | Terminate SSL at reverse proxy or use Traefik |
| **Monitoring** | Docker logs | External monitoring (Prometheus, health checks) |

### Restricting Network Exposure

`docker-compose.yml` publishes the API port without a host IP (`"${AUTOMEM_API_HOST_PORT:-8001}:8001"`), so Docker binds it on all host interfaces, and other machines that can reach this host can reach the API. From v0.16.3 the FalkorDB and Qdrant ports bind to `127.0.0.1` by default. Compose files older than that publish them on all interfaces too, and so does `AUTOMEM_DB_BIND_ADDRESS=0.0.0.0`. The compose file also falls back to `test-token` and `test-admin-token` when `AUTOMEM_API_TOKEN` and `ADMIN_API_TOKEN` are unset, and it sets no FalkorDB password or Qdrant API key by default.

Before you use the stack on a shared network or a server:

- **Bind to loopback.** Add `127.0.0.1:` to the API's port mapping: `"127.0.0.1:${AUTOMEM_API_HOST_PORT:-8001}:8001"`. Leave `AUTOMEM_DB_BIND_ADDRESS` unset. On a Compose file older than v0.16.3, add `127.0.0.1:` to the database ports too. If you filter the ports instead, use rules in Docker's `DOCKER-USER` iptables chain or a firewall outside the host, such as a cloud security group. On Linux, ufw and firewalld rules do not apply to Docker-published ports, so `ufw deny 6379` does not close the FalkorDB port.
- **Drop ports you do not use.** The Flask API reaches FalkorDB and Qdrant over the Compose network (`FALKORDB_HOST=falkordb`, `QDRANT_URL=http://qdrant:6333`), so only your own tools need the `6379`, `3000`, `6333`, and `6334` host ports.
- **Set real secrets.** Put strong `AUTOMEM_API_TOKEN` and `ADMIN_API_TOKEN` values in `.env`, and set `FALKORDB_PASSWORD`, before you expose any port.

**When to use Docker Compose vs. Railway:**

| Scenario | Recommended Deployment |
|----------|----------------------|
| Single developer, local-only access | Docker Compose on local machine |
| Team collaboration, remote access needed | Railway |
| Self-hosted production, existing infrastructure | Docker Compose with reverse proxy + backups |
| Prototyping, short-term experiments | Docker Compose (no cloud costs) |
| Production with minimal ops overhead | Railway (managed backups, monitoring) |
| Air-gapped environments, strict data locality | Docker Compose on self-hosted infrastructure |

### Migrating from Docker Compose to Railway

Data can be migrated using backup/restore scripts:

1. **Export from Docker Compose:**

   ```bash
   # Export FalkorDB RDB
   docker compose exec falkordb redis-cli SAVE
   docker compose cp falkordb:/data/dump.rdb ./backups/falkordb/

   # Export Qdrant snapshot
   curl -X POST http://localhost:6333/collections/memories/snapshots
   ```

2. **Import to Railway:**

   Use the GitHub Actions backup workflow to populate Railway from exported snapshots.
