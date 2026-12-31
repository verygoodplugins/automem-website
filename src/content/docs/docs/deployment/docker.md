---
title: Docker Deployment
description: Deploy AutoMem with Docker Compose.
sidebar:
  order: 2
---

For a first install, use the [guided installer](/docs/getting-started/quick-start/). It defaults to local Docker and generates keys for a new server. Run the commands below from the server checkout, normally `~/.automem/server` after a guided install. Check that directory’s `.env` for `AUTOMEM_API_HOST_PORT` and `AUTOMEM_API_TOKEN` before connecting a client.

This page describes the repository’s `docker-compose.yml`. If you downloaded the [prebuilt Compose file](/docs/getting-started/docker/#prebuilt-image), its API service is called `automem` and it requires your own keys. Docker Compose provides a complete, isolated stack with FalkorDB, Qdrant, and the Flask API running in containers with persistent volumes.

For cloud deployment on Railway, see [Railway Deployment](/docs/deployment/railway/). For environment variable reference across all deployment types, see the [Configuration Reference](/docs/reference/configuration/).

## Service Architecture

Docker Compose orchestrates three services defined in [`docker-compose.yml`](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/docker-compose.yml): the Flask API, FalkorDB graph database (which includes its own browser UI on port 3000 for local graph inspection), and the Qdrant vector store.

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

### Service Details

| Service | Image/Build | Ports | Purpose | Health Check |
|---|---|---|---|---|
| `flask-api` | Built from Dockerfile | 8001 | AutoMem Flask API with background workers | None (depends on FalkorDB health) |
| `falkordb` | `falkordb/falkordb:v4.20.7` | 6379 (Redis), 3000 (UI) | Graph database (canonical memory storage) | Password-aware `redis-cli ping` every 10s |
| `qdrant` | `qdrant/qdrant:v1.11.3` | 6333 (REST), 6334 (gRPC) | Vector search database (optional) | None (service_started) |

:::caution[Match the FalkorDB image to your data]
Since v0.17.0, AutoMem's `docker-compose.yml` pins `falkordb/falkordb:v4.20.7`. Earlier versions used `falkordb/falkordb:latest`, which moved from 4.x to 6.0 on 2026-09-29. Before you update or pull, check which version you run now:

```bash
docker compose exec falkordb redis-cli MODULE LIST
```

If you set a FalkorDB password, add `-a` and the password after `redis-cli`. The `ver` of the `graph` module is the version as one number: `42007` is 4.20.7 and `60004` is 6.0.4.

- **4.x:** use a `v4.x` tag no older than that version. FalkorDB 6 can't start on data that AutoMem wrote with 4.x. The container restarts in a loop and the API stays down.
- **6.x:** set the image to that exact version, for example `falkordb/falkordb:6.0.4`. FalkorDB 4.x may not start on this data. From 6.2, the default images also can't read data from earlier 6.x images.

If FalkorDB won't start after an update, your data is still in the volume. Set the image back to the version you ran before. To move from 4.x to 6, take a backup and follow FalkorDB's [upgrade notes](https://github.com/FalkorDB/FalkorDB/releases/tag/v6.4.0).
:::

> **Local FalkorDB UI vs `/viewer`.** The FalkorDB browser at `http://localhost:3000` is the official local graph-inspection UI shipped inside the `falkordb` container. The `/viewer` path on the AutoMem API is the production entrypoint — it redirects to the standalone [`automem-graph-viewer`](https://github.com/verygoodplugins/automem-graph-viewer) app when `GRAPH_VIEWER_URL` is set, and does not serve a local UI. Note that the standalone viewer docs also use port `3000` by default, so if you run it locally alongside this Docker stack you should change its port (for example, `PORT=3001`) to avoid a conflict with FalkorDB's built-in UI.

## Volume Configuration

Docker Compose defines three named volumes for persistent data and three bind mounts for source code and backup directories. This ensures data survives container restarts and makes source files available inside the API container for local iteration.

### Volume Persistence Strategy

| Volume | Container Path | Purpose | Persistence Level | Backup Strategy |
|---|---|---|---|---|
| `falkordb_data` | `/data` | RDB snapshots + AOF (append-only file) | RDB after 60s with at least one change, AOF synced every second | `SAVE` writes to `/data`. Export a separate backup with `scripts/backup_automem.py` |
| `qdrant_data` | `/qdrant/storage` | Vector collections + write-ahead log | High (write-ahead log) | Export with `scripts/backup_automem.py` |
| `fastembed_models` | `/root/.config/automem/models` | Downloaded ONNX embedding models | Medium (cache, re-downloadable) | Not backed up (excluded in .gitignore) |
| `.` (bind mount) | `/app` | Source code for local iteration | N/A (host filesystem) | Git repository |
| `./backups/falkordb` | `/backups` | Manual RDB exports | N/A (host filesystem) | Excluded in .gitignore |
| `./backups/qdrant` | `/backups` | Manual snapshot exports | N/A (host filesystem) | Excluded in .gitignore |

### FalkorDB Persistence Configuration

FalkorDB runs with aggressive persistence enabled via `REDIS_ARGS`:

- `--save 60 1`: Create RDB snapshot every 60 seconds if at least 1 key changed
- `--appendonly yes`: Enable AOF (append-only file) for durability
- `--appendfsync everysec`: Sync AOF to disk every second

The persistence directory is set separately via `FALKORDB_DATA_PATH=/data` (not a `REDIS_ARGS` flag) — FalkorDB's startup script always appends `--dir $FALKORDB_DATA_PATH` after `REDIS_ARGS`, so a `--dir` flag inside `REDIS_ARGS` itself would be silently overridden.

This configuration prioritizes data safety over performance, suitable for development where memory operations should not be lost on container restart.

## Environment Variables

The Flask API service accepts environment variables for configuration. Most have sensible defaults for local development.

### Required Environment Variables

| Variable | Docker Compose Default | Purpose | Notes |
|---|---|---|---|
| `PORT` | `8001` | Flask API port | Set `AUTOMEM_API_HOST_PORT` to change the published port |
| `AUTOMEM_API_TOKEN` | `${AUTOMEM_API_TOKEN:-test-token}` | Client authentication | Set via shell or `.env` |
| `ADMIN_API_TOKEN` | `${ADMIN_API_TOKEN:-test-admin-token}` | Admin endpoint authentication | Set via shell or `.env` |
| `FALKORDB_HOST` | `falkordb` | FalkorDB service name | Docker internal DNS resolution |
| `FALKORDB_PORT` | `6379` | FalkorDB port | Standard Redis port |

### Optional Configuration (with defaults)

| Variable | Docker Compose Default | Purpose | Notes |
|---|---|---|---|
| `FLASK_ENV` | `development` | Passed through by Docker Compose | The server runs with `debug=False`; this does not enable Flask debug mode or hot reload |
| `FLASK_DEBUG` | `"1"` | Passed through by Docker Compose | The server runs with `debug=False`; this does not enable detailed Flask error pages |
| `FALKORDB_PASSWORD` | `${FALKORDB_PASSWORD:-}` | FalkorDB authentication | Empty by default (no auth). When set, the bundled FalkorDB container is also started with `--requirepass`, so both the API and direct connections must supply the password. The value cannot contain spaces |
| `QDRANT_URL` | `http://qdrant:6333` | Qdrant endpoint | Docker internal URL |
| `QDRANT_API_KEY` | `${QDRANT_API_KEY:-}` | Qdrant authentication | Not required for local Qdrant |
| `OPENAI_API_KEY` | `${OPENAI_API_KEY:-}` | OpenAI API access | Optional. `auto` tries it after Voyage; without it, `auto` tries configured Ollama, then FastEmbed, then placeholder embeddings |
| `VOYAGE_API_KEY` | `${VOYAGE_API_KEY:-}` | Voyage AI API access | Used when `EMBEDDING_PROVIDER=voyage` or auto-selected |
| `EMBEDDING_PROVIDER` | `${EMBEDDING_PROVIDER:-auto}` | Provider selection | `auto\|voyage\|openai\|ollama\|local\|placeholder` |
| `VECTOR_SIZE` | `1024` | Embedding vector dimension | Must match the selected provider's output dimension |
| `AUTOMEM_MODELS_DIR` | `/root/.config/automem/models` | FastEmbed model cache | Must match volume mount path |
| `MEMORY_CONTENT_HARD_LIMIT` | `2000` | Max memory content length (chars) | Content over this is rejected |
| `MEMORY_AUTO_SUMMARIZE` | `true` | Auto-summarize oversized content | Set `false` to disable |
| `AUTOMEM_MCP_URL` | Empty | Public bridge URL ending in `/mcp` | Advertised in `/health` when valid. The Compose stack itself does not include a bridge |
| `QDRANT_TIMEOUT_SECONDS` | `${QDRANT_TIMEOUT_SECONDS:-}` | Qdrant client request timeout | Empty by default (client library default applies) |
| `QDRANT_ENSURE_PAYLOAD_INDEXES` | `true` | Create Qdrant payload indexes at startup | Set `false` to skip |

### Accessing Variables

Environment variables can be set three ways (in order of precedence):

1. **Process environment**: `export OPENAI_API_KEY=sk-...` before running `docker compose up`
2. **`.env` file**: Create `.env` in project root with `OPENAI_API_KEY=sk-...`
3. **Docker Compose defaults**: Fallback values in `docker-compose.yml`

## Service Dependencies and Health Checks

Docker Compose manages startup order and readiness using `depends_on` conditions and health checks. This prevents the Flask API from attempting to connect to FalkorDB before it's ready.

**Health Check Details**

FalkorDB is the only service with a health check defined:

- **Test command**: If `REDIS_PASSWORD` is set, `redis-cli -a "$REDIS_PASSWORD" ping`; otherwise `redis-cli ping` (expects `PONG`)
- **Interval**: Check every 10 seconds
- **Timeout**: Fail if command doesn't respond within 5 seconds
- **Retries**: Attempt 5 times before marking unhealthy
- **Initial delay**: No explicit `start_period`, begins checking immediately

The Flask API waits for `condition: service_healthy`, ensuring FalkorDB is accepting connections before the API attempts to connect.

Qdrant uses `condition: service_started`, meaning the Flask API starts as soon as the Qdrant container starts (not waiting for full initialization). The API handles Qdrant connection failures gracefully: when Qdrant is unavailable, [`/health`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/health.py#L83-L103) reports `"qdrant": "disconnected"` and the overall `"status"` is `"degraded"`; the service can continue running.

## Networking

Docker Compose creates an isolated network where services communicate using service names as hostnames. Clients on the host reach the Flask API through its published port (`localhost:8001` by default).

### Port Mappings

| Container Port | Host Port | Service | Protocol | Purpose |
|---|---|---|---|---|
| 8001 | 8001 | flask-api | HTTP | AutoMem REST API |
| 6379 | 6379 | falkordb | TCP (Redis protocol) | FalkorDB graph queries |
| 3000 | 3000 | falkordb | HTTP | FalkorDB built-in web UI |
| 6333 | 6333 | qdrant | HTTP | Qdrant vector search API |
| 6334 | 6334 | qdrant | gRPC | Qdrant vector search API (gRPC) |

The API port is published on all host interfaces, not only on `localhost`. From v0.16.3 the FalkorDB and Qdrant ports are published on `127.0.0.1` only, unless you set `AUTOMEM_DB_BIND_ADDRESS`. See [Restricting Network Exposure](#restricting-network-exposure) before you run the stack anywhere other than a trusted machine.

### Internal DNS Resolution

Flask API connects to dependencies using service names:

- `FALKORDB_HOST=falkordb` resolves to the `falkordb` container's internal IP
- `QDRANT_URL=http://qdrant:6333` resolves to the `qdrant` container's internal IP

Docker Compose automatically creates a DNS entry for each service name on the `automem_default` bridge network. This differs from Railway's `.railway.internal` hostnames (see [Railway Deployment](/docs/deployment/railway/)).

## Development Workflow

The Makefile provides commands for common Docker Compose operations. These commands handle container lifecycle, testing, and cleanup.

### Makefile Commands Reference

| Command | Underlying Action | Purpose | Data Loss Risk |
|---|---|---|---|
| `make dev` | `docker compose up --build` | Start all services, rebuild images if Dockerfile changed | None |
| `make stop` | `docker compose down` | Stop containers, preserve volumes | None |
| `make logs` | `docker compose logs -f flask-api` | Follow Flask API logs in real-time | None |
| `make test-integration` | Start services, run `pytest -rs -m integration`, keep running | Run integration test suite against local Docker stack | Writes test data. Use a disposable stack |
| `make clean` | `docker compose down -v` | Stop containers, remove volumes | **High** — deletes all memory data |

### Starting Services

```bash
make dev
```

The `--build` flag ensures the Flask API image is rebuilt if `Dockerfile` or `requirements.txt` changed.

### Viewing Logs

```bash
make logs
# or for all services:
docker compose logs -f
```

### Running Integration Tests

The `make test-integration` command orchestrates a full test run:

1. Starts Docker Compose with test tokens (`AUTOMEM_API_TOKEN=test-token`, `ADMIN_API_TOKEN=test-admin-token`)
2. Waits 5 seconds for service initialization
3. Runs pytest with `AUTOMEM_RUN_INTEGRATION_TESTS=1` environment variable
4. Leaves services running for debugging

### Stopping and Cleanup

```bash
# Stop containers, preserve data volumes:
docker compose down

# Stop containers AND delete all data volumes:
make clean
```

:::caution[`make clean` deletes data]
`make clean` runs `docker compose down -v` which removes all named volumes. All stored memories will be permanently deleted.
:::

### Restart After Source Changes

The Flask API container mounts the project directory as a volume, but the [server starts with `debug=False`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/runtime_wiring.py#L82-L110). It does not enable Flask debug mode or hot reload. After editing Python source, restart the `flask-api` container:

```bash
docker compose restart flask-api
```

## Production Considerations

Docker Compose is optimized for development. Production deployments require security hardening, different persistence strategies, and monitoring.

### Development vs. Production Configuration

| Aspect | Docker Compose (Dev) | Production Recommendations |
|---|---|---|
| **Debug Mode** | Server runs with `debug=False` | Keep the production process configured without the Flask debugger |
| **API Tokens** | Defaults to `test-token`, `test-admin-token` | Generate cryptographically secure tokens (32+ chars) |
| **Port Exposure** | API port published on all host interfaces; database ports on `127.0.0.1` | Bind the API to `127.0.0.1` too; to filter instead, use Docker's `DOCKER-USER` iptables chain or an external firewall (on Linux, ufw and firewalld rules do not apply to Docker-published ports); use a reverse proxy (nginx, Traefik) and expose only necessary ports |
| **Volume Backups** | Manual exports to `./backups/` | Automated backups to S3/remote storage (see [Backup & Recovery](/docs/operations/backup/)) |
| **Resource Limits** | Unlimited | Set `deploy.resources.limits` in docker-compose.yml |
| **Restart Policy** | `restart: unless-stopped` | Use `restart: always` with health checks |
| **FalkorDB Persistence** | Aggressive (`save 60 1`) | Balance between durability and performance |
| **SSL/TLS** | HTTP only | Terminate SSL at reverse proxy or use Traefik |
| **Monitoring** | Docker logs | External monitoring (Prometheus, health checks) |

### Restricting Network Exposure

`docker-compose.yml` publishes the API port without a host IP (`"${AUTOMEM_API_HOST_PORT:-8001}:8001"`), so Docker binds it on all host interfaces, and other machines that can reach this host can reach the API. From v0.16.3 the FalkorDB and Qdrant ports bind to `127.0.0.1` by default. Compose files older than that publish them on all interfaces too, and so does `AUTOMEM_DB_BIND_ADDRESS=0.0.0.0`. The compose file also falls back to `test-token` and `test-admin-token` when `AUTOMEM_API_TOKEN` and `ADMIN_API_TOKEN` are unset, and it sets no FalkorDB password or Qdrant API key by default.

Before you use the stack on a shared network or a server:

- **Bind to loopback.** Add `127.0.0.1:` to the API's port mapping: `"127.0.0.1:${AUTOMEM_API_HOST_PORT:-8001}:8001"`. Leave `AUTOMEM_DB_BIND_ADDRESS` unset. On a Compose file older than v0.16.3, add `127.0.0.1:` to the database ports too. If you filter the ports instead, use rules in Docker's `DOCKER-USER` iptables chain or a firewall outside the host, such as a cloud security group. On Linux, ufw and firewalld rules do not apply to Docker-published ports, so `ufw deny 6379` does not close the FalkorDB port.
- **Drop ports you do not use.** The Flask API reaches FalkorDB and Qdrant over the Compose network (`FALKORDB_HOST=falkordb`, `QDRANT_URL=http://qdrant:6333`), so only your own tools need the `6379`, `3000`, `6333`, and `6334` host ports.
- **Set real secrets.** Put strong `AUTOMEM_API_TOKEN` and `ADMIN_API_TOKEN` values in `.env`, and set `FALKORDB_PASSWORD`, before you expose any port.

### When to Use Docker Compose vs. Hosted Providers

| Scenario | Recommended Deployment |
|---|---|
| Single developer, local-only access | Docker Compose on local machine |
| Fast hosted setup with generated MCP config | InstaPods (see [InstaPods Deployment](/docs/deployment/instapods/)) |
| Team collaboration, remote access needed | Railway (see [Railway Deployment](/docs/deployment/railway/)) |
| Self-hosted production, existing infrastructure | Docker Compose with reverse proxy + backups |
| Prototyping, short-term experiments | Docker Compose (no cloud costs) |
| Production with minimal ops overhead | InstaPods or Railway |
| Air-gapped environments, strict data locality | Docker Compose on self-hosted infrastructure |
| Multi-region deployment | Multiple Railway projects or Kubernetes |

### Migrating from Docker Compose to Railway

Data can be migrated using backup/restore scripts:

1. **Export from Docker Compose**:
   ```bash
   python scripts/backup_automem.py --backup-dir ./backups/
   ```
2. **Import to Railway**:
   - Run `scripts/restore_from_backup.py` with the backup directory, timestamp and destination database settings. A restore replaces existing data, so verify the target first.
   - See [Backup & Recovery](/docs/operations/backup/) for full restore procedures
