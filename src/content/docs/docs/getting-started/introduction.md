---
title: How the Server and Client Fit Together
description: AutoMem has two parts, a server that keeps the memories and a client that connects your AI apps to it.
sidebar:
  order: 1
---

AutoMem gives AI assistants persistent memory that survives across sessions, devices, and platforms. Ask Claude Desktop to save a project decision. Connect Grok Build to the same AutoMem server and you can recall that decision there the next day.

:::tip[Ready to get started?]
New here? Start with [Quick Start](/docs/getting-started/quick-start/). [Choose Your Connection](/docs/getting-started/choose-your-connection/) covers running AutoMem with Docker, deploying it to a hosted provider, or connecting to an existing service. You can [choose where embeddings run](/docs/architecture/embeddings/#choose-how-embeddings-run) independently of where you deploy the server.
:::

## What AutoMem Is

AutoMem is a memory backend for AI assistants that you can run yourself or deploy with a hosting provider. It stores, enriches, and retrieves memories using a combination of graph and vector databases, enabling AI tools to remember facts, decisions, preferences, and patterns across any number of sessions or platforms.

Unlike context windows that reset with every conversation, AutoMem maintains a persistent knowledge graph that grows over time. Memories are enriched in the background with entity extraction, embeddings, and relationship mapping — then recalled via hybrid search that combines semantic similarity with graph traversal.

**What gets remembered:**

| Memory Type | Description | Example |
|---|---|---|
| `Decision` | Strategic or technical decisions | "Chose PostgreSQL for ACID compliance" |
| `Pattern` | Recurring approaches | "Always use transactions for batch updates" |
| `Preference` | User or team preferences | "Prefer async/await over callbacks" |
| `Style` | Code style conventions | "Use 4-space indentation for Python" |
| `Habit` | Regular workflows | "Run tests before committing" |
| `Insight` | Key learnings | "Connection pooling reduces latency by 40%" |
| `Context` | General information | "Project uses Python 3.10+" |

:::tip
If you omit `type` when storing a memory, `MemoryClassifier` tries regex patterns first and uses an LLM only when no pattern matches. If the LLM returns no usable result or fails, AutoMem falls back to `Memory` with confidence `0.3`.
:::

## Two-Component Architecture

AutoMem consists of two separate components that work together:

1. **The AutoMem server** (`verygoodplugins/automem`) — a Python/Flask service that handles memory storage, retrieval, and enrichment. It runs your databases and exposes a REST API.

2. **The MCP client** (`verygoodplugins/mcp-automem`) — a TypeScript/Node.js package that translates Model Context Protocol calls from AI platforms into AutoMem HTTP API requests.

This package runs as a local MCP server. It receives instructions from AI platforms over MCP and forwards them to the AutoMem server over HTTP. The local Claude Code plugin bundles that client. For cloud apps and remote plugins, the [MCP bridge](/docs/architecture/mcp-bridge/) accepts requests over HTTPS. With OAuth, each app gets its own sign-in.

```mermaid
graph TB
    subgraph clients["External Clients"]
        AITools["AI Tools<br/>Claude Desktop, Grok Build desktop"]
        CloudAI["Cloud AI Platforms<br/>ChatGPT, Claude.ai"]
        DirectAPI["Direct API Clients<br/>HTTP/REST"]
    end

    subgraph core["AutoMem Core Services"]
        direction TB

        subgraph bridge["MCP Bridge Layer"]
            MCPBridge["MCP bridge<br/>Node.js :8080<br/>Protocol Translation"]
        end

        subgraph app_layer["Application Layer"]
            FlaskAPI["Flask API<br/>app.py<br/>Flask :8001"]

            subgraph workers["Background Workers"]
                EnrichWorker["EnrichmentWorker<br/>Entity extraction<br/>Pattern detection"]
                EmbedWorker["EmbeddingWorker<br/>Batch generation"]
                ConsolWorker["ConsolidationScheduler<br/>Decay/Creative/Cluster/Forget"]
                SyncWorker["SyncWorker<br/>Drift repair"]
            end
        end

        subgraph storage["Storage Layer"]
            FalkorDB[("FalkorDB<br/>Graph Database :6379<br/>Canonical Memory Records")]
            Qdrant[("Qdrant<br/>Vector Database :6333<br/>Semantic Search<br/>Optional")]
        end
    end

    AITools -->|"MCP Protocol"| FlaskAPI
    CloudAI -->|"SSE/HTTP"| MCPBridge
    DirectAPI -->|"HTTP REST"| FlaskAPI

    MCPBridge -->|"Internal HTTP"| FlaskAPI

    FlaskAPI -->|"Graph Queries"| FalkorDB
    FlaskAPI -.->|"Vector Search"| Qdrant

    EnrichWorker --> FalkorDB
    EnrichWorker -.-> Qdrant
    EmbedWorker --> Qdrant
    ConsolWorker --> FalkorDB
    ConsolWorker -.-> Qdrant
    SyncWorker --> FalkorDB
    SyncWorker --> Qdrant

    style FalkorDB fill:#f9f9f9,stroke:#333
    style Qdrant fill:#f9f9f9,stroke:#333,stroke-dasharray: 5 5
```

### The AutoMem Server

The server (Flask on port 8001, run via `python app.py`) is the authoritative memory store. `app.py` starts the service and wires together the modules in the `automem/` Python package. It provides:

- A REST API for storing, recalling, updating, and deleting memories
- A FalkorDB graph database for canonical memory records and relationship traversal
- An optional Qdrant vector database for semantic search (the system degrades gracefully without it)
- Background worker threads for enrichment (entity extraction, embedding generation) and consolidation (decay, creative association, clustering, forgetting)

### The MCP Client

The MCP client (`@verygoodplugins/mcp-automem`) operates in two modes depending on how it is invoked:

- **Server mode**: When AI platforms launch it with no arguments (`npx -y @verygoodplugins/mcp-automem`), it starts a `StdioServerTransport` and listens on stdin/stdout for JSON-RPC messages from the platform.
- **CLI mode**: When invoked with arguments (`npx @verygoodplugins/mcp-automem install`), it routes to command handlers for installation, configuration, and platform installation. `setup` is an alias of `install`.

Both modes use the same `AutoMemClient` class (`src/automem-client.ts`) for HTTP communication with the AutoMem service.

```mermaid
graph TB
    subgraph "AI Platform Layer"
        CD["Claude Desktop"]
        CUR["Grok Build desktop"]
        CC["Claude Code"]
        COD["OpenAI Codex"]
        CGIT["GitHub Copilot"]
        GROK["Grok Build CLI"]
        AG["Google Antigravity"]
        OC["OpenClaw"]
        HERM["Hermes"]
    end

    subgraph "THIS PACKAGE: @verygoodplugins/mcp-automem"
        SERVER["MCP Server<br/>src/index.ts<br/>StdioServerTransport"]
        CLI["CLI Commands<br/>src/cli/*<br/>setup, config, platform installers"]
        CLIENT["AutoMemClient<br/>src/automem-client.ts<br/>HTTP wrapper"]

        SERVER --> CLIENT
        CLI --> CLIENT
    end

    subgraph "AutoMem Service (External)"
        API["AutoMem HTTP API<br/>:8001<br/>github.com/verygoodplugins/automem"]
        FALKOR["FalkorDB<br/>Graph database"]
        QDRANT["Qdrant<br/>Vector database"]

        API --> FALKOR
        API --> QDRANT
    end

    CD -->|"MCP Protocol<br/>stdio"| SERVER
    CUR -->|"MCP Protocol<br/>stdio"| SERVER
    CC -->|"MCP Protocol<br/>stdio"| SERVER
    COD -->|"MCP Protocol<br/>stdio"| SERVER
    CGIT -->|"MCP Protocol<br/>stdio"| SERVER
    GROK -->|"MCP Protocol<br/>stdio"| SERVER
    AG -->|"MCP Protocol<br/>stdio"| SERVER
    HERM -->|"MCP Protocol<br/>stdio"| SERVER
    OC -->|"HTTP<br/>Direct API"| API

    CLIENT -->|"HTTP<br/>POST /memory<br/>GET /recall<br/>etc."| API

    style SERVER fill:#f9f9f9
    style CLIENT fill:#f9f9f9
    style CLI fill:#f9f9f9
```

## How Memory Works End-to-End

When an AI assistant calls `store_memory`:

1. The MCP client validates content length (hard limit: 2000 characters; soft limit: 500 characters — above this, the backend may summarize before embedding)
2. The Flask API receives a `POST /memory` request
3. `MemoryClassifier` classifies the content type
4. The canonical memory record is stored in FalkorDB via a MERGE query
5. Background enrichment is queued via `ServiceState.enrichment_queue`
6. When Qdrant is configured and no embedding is supplied, ordinary embedding work is queued for the embedding worker; both `embedding_status` and the Qdrant status are `queued`
7. A caller-supplied embedding is attempted inline against Qdrant and reports `embedding_status` as `provided`; when Qdrant is unavailable for an ordinary store, `embedding_status` is `skipped` and the Qdrant status is `unconfigured`

The enrichment response status is `queued` when its worker queue is available and `disabled` otherwise. A supplied embedding can therefore be attempted inline, but automatic embedding is not a universal synchronous path.

When an AI assistant calls `recall_memory`, the system runs hybrid search: parallel queries against both the semantic vector store and the graph database, then merges and re-ranks results using a 10-component relevance score.

:::note
The `recall_memory` tool selects one of three mutually exclusive retrieval modes: ID fetch (`GET /memory/{id}`), tag enumeration (`GET /memory/by-tag`, when `exhaustive: true`), or ranked hybrid search (`GET /recall`, the default). Only one endpoint is called per request.
:::

## Why Two Repositories

The separation between server and client is intentional:

- **Deployment flexibility** — run the memory backend on different infrastructure than the MCP client
- **Multi-client support** — multiple MCP clients (on different machines or platforms) can share one AutoMem instance
- **Scaling independence** — scale memory storage separately from MCP protocol handling
- **Technology separation** — backend uses Python/Flask while the client uses TypeScript

## Prerequisites

### Server Prerequisites

| Deployment Method | Requirements |
|---|---|
| Railway (Cloud) | Railway account (free trial available) |
| Docker Compose (Local) | Docker with Compose v2 (v2.24+ for the source checkout) |
| Bare Metal | Python 3.10+, external FalkorDB instance |

**Optional enhancements** that improve functionality:

- **OpenAI API key** — optional hosted embeddings. With no provider key, `EMBEDDING_PROVIDER=auto` uses a configured Ollama server or a local FastEmbed model
- **Voyage API key** — another hosted embedding provider
- **Qdrant Cloud account** — enables vector search (AutoMem degrades gracefully without it)
- **spaCy model** — richer entity extraction during enrichment (`python -m spacy download en_core_web_sm`)

:::note
Without a Voyage or OpenAI key, `EMBEDDING_PROVIDER=auto` tries Ollama (when `OLLAMA_BASE_URL` or `OLLAMA_MODEL` is set), then a local FastEmbed model. At startup, `auto` falls back to `PlaceholderEmbeddingProvider`, which generates deterministic hash-based vectors with no semantic meaning, only when FastEmbed cannot load; setting `EMBEDDING_PROVIDER=placeholder` forces it. A provider call that fails or returns the wrong dimensions can also fall back to a placeholder vector for that memory. Memory storage and graph queries still work, but recall quality will be lower with placeholder vectors.
:::

### MCP Client Prerequisites

- **Node.js 20.19.0+, 22.13.0+, or 24+** — required for ESM support, the native fetch API, and modern async/await patterns (`engines: "^20.19.0 || ^22.13.0 || >=24"` in package.json)
- **A running AutoMem service** — the guided installer can start one with Docker

Check your Node.js version:

```bash
node --version
# Should output v20.19.x, v22.13.x, or v24.x.x or higher
```

If you need to upgrade:

| Method | Command |
|---|---|
| nvm (recommended) | `nvm install 20` |
| Official installer | Download from [nodejs.org](https://nodejs.org) |
| Homebrew (macOS) | `brew install node@20` |
| Package manager (Linux) | `apt install nodejs` or equivalent |

## Supported Platforms

These AI platforms can start the MCP client themselves and talk to it over stdio:

- Claude Desktop (macOS, Windows, Linux)
- [Grok Build desktop app (formerly Cursor)](/docs/platforms/cursor/)
- Claude Code
- OpenAI Codex, and [ChatGPT desktop](/docs/platforms/chatgpt/#chatgpt-desktop), which shares its settings
- [GitHub Copilot](/docs/platforms/github-copilot/)
- [Grok Build CLI](/docs/platforms/grok/#grok-build)
- [Google Antigravity](/docs/platforms/antigravity/)
- OpenClaw
- [Hermes](/docs/platforms/hermes/) (Nous Research terminal agent — MCP tools, native memory provider, or both)

Cloud AI platforms (ChatGPT and Claude on the web or your phone, [grok.com](/docs/platforms/grok/#remote-mcp-bridge), [Grok Bot](/docs/platforms/grok/#grok-bot), ElevenLabs) connect via a remote MCP bridge deployed alongside the AutoMem server. Grok Bot picks up the **AutoMem (remote)** marketplace plugin from Grok Build desktop and needs its own OAuth sign-in.

Most of the platforms in the first list can use the bridge too. [Choose Your Connection](/docs/getting-started/choose-your-connection/) shows what each one supports and which mode to start with.

## Next Steps

- **Install in one command**: See [Quick Start](/docs/getting-started/quick-start/) — `curl -fsSL get.automem.ai | sh` sets up the server and connects your first agent.
- **Platform-specific setup**: See the Platform Integrations section for Claude Desktop, Grok Build, Claude Code, and others.
- **Understand the memory model**: See Core Concepts for memory types, relationships, and hybrid search.
- **API reference**: See the API Reference section for complete endpoint documentation.
