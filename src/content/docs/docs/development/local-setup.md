---
title: Local Setup
description: Set up local development environments for both the AutoMem server (Python/Flask) and the mcp-automem client (TypeScript/Node.js).
sidebar:
  order: 2
---

:::note[Two repositories]
To use AutoMem with your apps, start with the [guided installer](/docs/getting-started/quick-start/). This page covers development from source for both the **automem** server (Python/Flask) and the **mcp-automem** client (TypeScript/Node.js). For production deployment, see [Deployment](/docs/deployment/railway/).
:::

## AutoMem Server — Local Setup

### Prerequisites

Before setting up the development environment, ensure the following tools are installed:

| Tool | Minimum Version | Purpose |
|---|---|---|
| Python | 3.12 | Core runtime (standardized via `.python-version`) |
| pip | Latest | Package management |
| Docker | Latest | Local service dependencies (optional) |
| Docker Compose | Latest | Multi-container orchestration (optional) |
| git | Any recent version | Source control |

:::tip[One-shot bootstrap]
The repo now ships [`scripts/bootstrap_dev.sh`](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/scripts/bootstrap_dev.sh), which creates a Python 3.12 virtualenv and installs dev requirements in one command. Prefer it over the manual steps below unless you need a custom setup.
:::

### Repository Contents

After cloning the repository, the structure relevant to development:

| Path | Description |
|---|---|
| `app.py` | Thin Flask bootstrap — creates the app, registers `@app.before_request` auth, delegates startup to `automem/runtime_wiring.py` |
| `consolidation.py` | Background consolidation engine |
| `requirements.txt` | Production dependencies |
| `requirements-dev.txt` | Development dependencies |
| `Dockerfile` | Container image definition |
| `docker-compose.yml` | Local service orchestration |
| `tests/` | Test suite |
| `scripts/` | Utility scripts |

### Virtual Environment Setup

Create an isolated Python environment to avoid dependency conflicts:

```bash
python3.12 -m venv venv
source venv/bin/activate   # macOS/Linux
# or: venv\Scripts\activate  # Windows
```

The virtual environment isolates all installed packages from system Python, ensuring reproducible builds.

### Install Dependencies

#### Development Dependencies (Recommended)

```bash
pip install -r requirements-dev.txt
```

This installs:

- **Production dependencies** via `-r requirements.txt` (includes `requests`, `python-dotenv`, FastEmbed and spaCy)
- **Benchmarks and monitoring** — `nltk` and `rich`
- **Testing tools**: `pytest==8.3.4`
- **Code quality**: `black==24.8.0`, `isort==5.13.2`, `flake8==7.1.1`
- **Pre-commit hooks**: `pre-commit==4.0.1`

#### Production Dependencies Only

```bash
pip install -r requirements.txt
```

Use this for minimal installations without testing/development tools.

#### spaCy for Enhanced Entity Extraction

`requirements.txt` installs both spaCy and its English model.

The `en_core_web_sm` model enables Named Entity Recognition (NER) in the enrichment pipeline for extracting persons, organizations, locations, and temporal entities from memory content. AutoMem degrades gracefully if the model is unavailable — entity extraction simply won't run.

---

### Running Dependencies

#### Development Environment Architecture

```mermaid
graph TB
    subgraph "Developer Machine"
        subgraph "Virtual Environment (venv)"
            Flask["app.py + automem/<br/>Flask API<br/>Port 8001"]
            Consol["consolidation.py\nBackground Engine"]
        end

        subgraph "Docker Compose Stack (make dev)"
            DC["docker-compose.yml"]
            Falkor["falkordb/falkordb:v4.20.7\nPort 6379\nVolume: falkordb_data"]
            Qdrant["qdrant/qdrant:v1.11.3\nPort 6333\nVolume: qdrant_data"]
            APIContainer["flask-api\nPort 8001\nOptional"]
        end

        subgraph "External Services (Optional)"
            ExtFalkor["External FalkorDB\nlocalhost:6379"]
            ExtQdrant["External Qdrant\nlocalhost:6333"]
        end
    end

    Flask -->|"FALKORDB_HOST=localhost\nFALKORDB_PORT=6379"| Falkor
    Flask -->|"QDRANT_URL=http://localhost:6333"| Qdrant
    Flask -.->|"Alternative"| ExtFalkor
    Flask -.->|"Alternative"| ExtQdrant

    DC --> Falkor
    DC --> Qdrant
    DC -.->|"Optional"| APIContainer
```

Two primary approaches exist for running the database dependencies.

#### Option 1: Docker Compose (Recommended)

```bash
make dev   # equivalent to: docker compose up --build
```

This starts all services in the foreground (attached), rebuilding images if `Dockerfile` or `requirements.txt` changed:

- **FalkorDB** on port `6379`, with data in the `falkordb_data` named volume
- **Qdrant** on port `6333`, with data in the `qdrant_data` named volume
- **AutoMem API** on port `8001` by default. Skip `python app.py` when this container is running.

The [`docker-compose.yml`](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/docker-compose.yml) file defines these services with persistent storage, ensuring data survives container restarts. Its API service is named `flask-api`.

```bash
# Stop services
docker compose down

# Check service status
docker compose ps

# View logs
docker compose logs -f falkordb
```

#### Option 2: External Services

Run FalkorDB and Qdrant independently (bare metal, separate Docker containers, or cloud) and configure connection via environment variables (see [Development Configuration](#development-configuration) below).

---

### Running the API

To run Python on the host instead of in the API container, [configure the development environment](#development-configuration) first. If you already ran `make dev`, stop it with `make stop`. Start only the databases with `docker compose up -d falkordb qdrant`, or use external services. Then start the API in the activated virtual environment.

```bash
python app.py
```

The Flask application binds to `::` (IPv6 dual-stack) on port `8001` by default. The `PORT` environment variable controls the listening port.

**Verify startup:**

```bash
curl http://localhost:8001/health
```

Expected response:

```json
{
  "status": "healthy",
  "falkordb": "connected",
  "qdrant": "connected"
}
```

#### Startup Sequence

```mermaid
sequenceDiagram
    participant Dev as "Developer"
    participant Flask as "app.py (Flask)"
    participant Falkor as "FalkorDB :6379"
    participant Qdrant as "Qdrant :6333"
    participant Enrich as "EnrichmentWorker"
    participant Embed as "EmbeddingWorker"
    participant Sched as "ConsolidationScheduler"

    Dev->>Flask: "python app.py"
    Flask->>Flask: "Load env vars\n(PORT, FALKORDB_HOST, etc.)"
    Flask->>Falkor: "Connect to localhost:6379"

    alt Qdrant configured
        Flask->>Qdrant: "Connect to localhost:6333"
        Qdrant-->>Flask: "Connection OK"
    else No Qdrant
        Flask->>Flask: "Graceful degradation\n(FalkorDB-only mode)"
    end

    Flask->>Enrich: "Start worker thread"
    Enrich->>Enrich: "Begin polling queue"

    Flask->>Embed: "Start worker thread"
    Embed->>Embed: "Begin batch accumulator"

    Flask->>Sched: "Initialize scheduler"
    Sched->>Sched: "Schedule decay (1d)\ncreative (7d)\ncluster (30d)\nforget disabled"

    Flask->>Flask: "Bind to [::]:8001"
    Flask-->>Dev: "Server ready"

    Dev->>Flask: "GET /health"
    Flask->>Falkor: "Ping"
    Falkor-->>Flask: "PONG"
    Flask->>Qdrant: "Collection info"
    Qdrant-->>Flask: "Collection exists"
    Flask-->>Dev: '{"status": "healthy"}'
```

The [scheduler defaults](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/config.py) run decay daily, creative consolidation weekly, and clustering every 30 days. Forgetting defaults to `0` seconds, which disables it until explicitly configured.

---

### Development Configuration

AutoMem loads configuration from three sources in order of precedence:

1. **Process environment** (highest priority)
2. **`.env` file** in project root
3. **`~/.config/automem/.env`** (user-wide config)

**Minimal development configuration** — create `.env` in the project root:

```bash
PORT=8001
FALKORDB_HOST=localhost
FALKORDB_PORT=6379
QDRANT_URL=http://localhost:6333
AUTOMEM_API_TOKEN=your-dev-token
ADMIN_API_TOKEN=your-separate-admin-token
```

Replace both example tokens with distinct random values. A hosted embedding key is optional.

#### Full Configuration Reference

| Variable | Default | Description |
|---|---|---|
| `PORT` | `8001` | Flask API port |
| `FALKORDB_HOST` | `localhost` | FalkorDB hostname |
| `FALKORDB_PORT` | `6379` | FalkorDB port |
| `FALKORDB_PASSWORD` | _unset_ | FalkorDB auth password |
| `FALKORDB_GRAPH` | `memories` | Graph database name |
| `QDRANT_URL` | _unset_ | Qdrant endpoint URL |
| `QDRANT_API_KEY` | _unset_ | Qdrant API key |
| `QDRANT_COLLECTION` | `memories` | Qdrant collection name |
| `VECTOR_SIZE` | `1024` | Embedding dimension |
| `OPENAI_API_KEY` | _unset_ | OpenAI API key |
| `ENRICHMENT_MAX_ATTEMPTS` | `3` | Total attempts per enrichment job, including the first |
| `ENRICHMENT_SIMILARITY_LIMIT` | `5` | Semantic neighbors count |
| `ENRICHMENT_SIMILARITY_THRESHOLD` | `0.8` | SIMILAR_TO edge threshold |
| `FLASK_ENV` | _unset_ | Docker Compose exports `development`; it does not control the runtime debug setting. |
| `FLASK_DEBUG` | _unset_ | Docker Compose exports `1`; it does not control the runtime debug setting. |

**Application logging:** AutoMem has no log-level environment variable, and `LOG_LEVEL` is not read. The server starts logging at `INFO` ([`app.py`](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/app.py#L104)). Read the output in the terminal running `python app.py`, or with `docker compose logs -f flask-api`.

Docker Compose exports `FLASK_ENV=development` and `FLASK_DEBUG=1` for the `flask-api` container, but the [runtime entry point](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/runtime_wiring.py) hardcodes `debug=False`. Those exports therefore do not enable Flask debug mode or the autoreloader; restart the process or container after changing source files.

---

### Development Workflow

**Code formatting** with Black + isort:

```bash
make fmt
# equivalent to: black . && isort .
```

**Code linting** with Flake8:

```bash
flake8 app.py automem/ tests/
```

**Running unit tests:**

```bash
pytest -m unit tests/
```

**Manual API testing:**

```bash
# Store a test memory
curl -X POST http://localhost:8001/memory \
  -H "Authorization: Bearer your-dev-token" \
  -H "Content-Type: application/json" \
  -d '{"content": "Test memory", "tags": ["test"], "importance": 0.5}'

# Recall memories
curl "http://localhost:8001/recall?query=test&limit=5" \
  -H "Authorization: Bearer your-dev-token"
```

---

### Troubleshooting

#### Port Already in Use

**Symptom**: `OSError: [Errno 48] Address already in use`

```bash
lsof -i :8001       # Find process using port
kill -9 <PID>       # Kill it
```

Or change the port: `PORT=8002 python app.py`

#### FalkorDB Connection Failed

**Symptom**: `503 Service Unavailable` or `FalkorDB is unavailable`

```bash
docker compose ps           # Check if FalkorDB container is running
docker-compose up -d falkordb  # Start it if not
docker compose logs falkordb   # Check for errors
```

#### Import Errors

**Symptom**: `ModuleNotFoundError: No module named 'flask'`

```bash
source venv/bin/activate    # Activate virtualenv
pip install -r requirements-dev.txt
```

#### Qdrant Not Working

**Symptom**: Qdrant errors in logs but API still works

**Behavior**: AutoMem operates in graceful degradation mode, using FalkorDB-only functionality. Vector search is replaced by keyword search. This is acceptable for development but impacts recall quality.

```bash
docker-compose up -d qdrant
curl http://localhost:6333/health   # Verify Qdrant is accessible
```

#### Enrichment Worker Not Processing

**Symptom**: Memories stored but `enrichment: queued` never completes

**Debug steps**: Check logs for `enrichment_worker` thread exceptions. Look for `metadata.enriched_at` field to confirm enrichment ran.

**Common causes:**

- Worker thread crashed (check logs for exceptions)
- spaCy model not downloaded (`python -m spacy download en_core_web_sm`)
- Memory already enriched (check `metadata.enriched_at` field)

#### Docker Volumes Permission Issues

Compose keeps database data in the `falkordb_data` and `qdrant_data` named volumes, which Docker manages. The database services bind-mount only `./backups/falkordb` and `./backups/qdrant` from the host.

**Symptom**: `Permission denied` errors when writing to `./backups/falkordb` or `./backups/qdrant`

```bash
sudo chown -R $(whoami) ./backups/
```

---

## mcp-automem Client — Local Setup

### Prerequisites

- **Node.js**: `^20.19.0 || ^22.13.0 || >=24`
- **npm**: Comes with Node.js
- **git**: For version control
- **AutoMem Service**: Running instance for integration testing (local or Railway-hosted)

### Quick Start

```bash
git clone https://github.com/verygoodplugins/mcp-automem
cd mcp-automem
npm install   # Also installs Husky git hooks via "prepare" lifecycle script
```

### npm Scripts Reference

At this release, the [`package.json`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/package.json) scripts below run as shown.

| Script | Command | Purpose |
|---|---|---|
| `prebuild` | `tsx scripts/sync-memory-policy.ts && tsx scripts/sync-plugin-packages.ts && node scripts/sync-template-versions.mjs` | Sync memory policy, plugin packages and template versions before build |
| `build` | `tsc` | Compile TypeScript to `dist/` |
| `postbuild` | `node scripts/build-openclaw-plugin-package.mjs` | Build OpenClaw plugin package |
| `sync-versions` | `node scripts/sync-template-versions.mjs` | Manually sync template versions without triggering a build |
| `dev` | `tsx watch src/index.ts` | Hot-reload development server |
| `lint` | `eslint .` | Run ESLint static analysis |
| `prepare` | `husky` | Install git hooks (runs on `npm install`) |
| `start` | `node dist/index.js` | Run compiled server |
| `test` | `vitest run` | Execute unit tests |
| `test:watch` | `vitest` | Run tests in watch mode |
| `test:coverage` | `vitest run --coverage` | Generate coverage report |
| `test:integration` | `vitest run --config vitest.integration.config.ts` | Run integration tests |
| `test:all` | `vitest run && vitest run --config vitest.integration.config.ts` | Run unit and service integration tests |
| `typecheck` | `tsc --noEmit` | Type-check without compilation |
| `prepublishOnly` | `npm run build && npm run test` | Pre-publish validation |
| `build:extension` | `npm run build && node scripts/build-desktop-extension.mjs` | Build `.mcpb` Claude Desktop extension |
| `test:extension` | `vitest run --config vitest.extension.config.ts` | Verify the built Claude Desktop extension |

### Development Environment Configuration

Create a `.env` file in the project root:

```bash
AUTOMEM_API_URL=http://localhost:8001
AUTOMEM_API_KEY=your-api-key
```

The entry point reads `.env` from the current directory. Existing process variables take precedence. For the API address, the package checks `AUTOMEM_API_URL`, the Claude Code plugin URL, the older `AUTOMEM_ENDPOINT`, then `http://127.0.0.1:8001`. The plugin key is used only with its matching address. See [configuration](/docs/reference/configuration/) for the client and server variable names.

### Development Mode

The `dev` script uses `tsx` for hot-reload development — TypeScript runs directly without a compilation step:

```bash
npm run dev   # Watch mode, restarts on file changes
```

This is the recommended mode when actively developing. For testing the compiled output:

```bash
npm run build && node dist/index.js
```

### Debugging the MCP Server

**Method 1: Direct invocation** — test CLI commands without MCP client:

```bash
node dist/index.js install --dry-run   # Preview the guided installer
node dist/index.js --help     # Show available commands
```

**Method 2: Hot-reload in server mode** — run without arguments to enter server mode, then send JSON-RPC messages via stdin.

**Debugging tips:**

- Add `console.error()` statements (goes to stderr, doesn't corrupt stdio protocol)
- Use `DEBUG=*` environment variable if using the debug library
- Check AutoMem service logs for backend errors
- Validate JSON payloads with `jq` or online validators

### Pre-Commit Checklist

Before committing changes to mcp-automem:

- Run `npm run lint` (no errors)
- Run `npm run typecheck` (no type errors)
- Run `npm test` (all tests pass)
- Ensure commit message follows Conventional Commits format
- Update documentation if adding new features
- Add tests for new functionality

:::note[Conventional Commits enforcement]
The `.husky/commit-msg` hook runs `commitlint` on every commit. Commit messages that don't follow the `type: description` format will be rejected. PR titles are also validated by the `semantic-pr-title` GitHub Actions workflow, since the repository uses squash-merge and PR titles become merge commit messages.
:::
