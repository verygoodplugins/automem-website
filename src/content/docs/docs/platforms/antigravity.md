---
title: Google Antigravity
description: Add AutoMem memory to Google Antigravity editor via MCP.
sidebar:
  order: 12
---

Google Antigravity supports MCP natively through its **built-in MCP Store** and a `mcp_config.json` configuration file. AutoMem connects as a custom MCP server, exposing six memory tools (`store_memory`, `recall_memory`, `associate_memories`, `update_memory`, `delete_memory`, `check_database_health`) directly inside Antigravity conversations.

:::note
AutoMem is not yet available in Antigravity's MCP Store. Install it as a custom MCP server using the manual configuration below.
:::

---

## Architecture

```mermaid
graph TB
    subgraph "Antigravity Editor"
        UI["Antigravity UI"]
        STORE["MCP Store (built-in)"]
        MCP_CLIENT["MCP Client"]
    end

    subgraph "MCP Server Process"
        STDIO["StdioServerTransport"]
        TOOLS["Tool Registry — 6 MCP Tools"]
        CLIENT["AutoMemClient"]
    end

    subgraph "AutoMem Service"
        API["HTTP API :8001"]
        FALKOR[("FalkorDB Graph")]
        QDRANT[("Qdrant Vectors")]
    end

    UI --> MCP_CLIENT
    STORE -.->|"Manage custom servers"| MCP_CLIENT
    MCP_CLIENT -->|"JSON-RPC via stdio"| STDIO
    STDIO --> TOOLS
    TOOLS --> CLIENT
    CLIENT -->|"HTTP — AUTOMEM_API_URL"| API
    API --> FALKOR
    API --> QDRANT
```

Antigravity spawns the AutoMem MCP server as a child process and communicates over stdin/stdout using JSON-RPC — the same stdio transport used by Claude Desktop and Cursor.

---

## Installation

### Step 1: Open the MCP Configuration

1. Open the **MCP Store** panel via the `...` dropdown at the top of Antigravity's agent panel
2. Click **Manage MCP Servers**
3. Click **View raw config** to open `mcp_config.json`

### Step 2: Add the AutoMem Server

**Cloud deployment (Railway or other hosted AutoMem):**

```json
{
  "mcpServers": {
    "memory": {
      "command": "npx",
      "args": ["-y", "@verygoodplugins/mcp-automem"],
      "env": {
        "AUTOMEM_API_URL": "https://your-automem-service.up.railway.app",
        "AUTOMEM_API_KEY": "your-api-token-here"
      }
    }
  }
}
```

For **local Docker** started by the guided installer, use the generated `AUTOMEM_API_TOKEN` from `~/.automem/server/.env`. The following example uses the **manual Docker Compose default token**.

```json
{
  "mcpServers": {
    "memory": {
      "command": "npx",
      "args": ["-y", "@verygoodplugins/mcp-automem"],
      "env": {
        "AUTOMEM_API_URL": "http://127.0.0.1:8001",
        "AUTOMEM_API_KEY": "test-token"
      }
    }
  }
}
```

**Using a local build instead of the npm package:**

```json
{
  "mcpServers": {
    "memory": {
      "command": "node",
      "args": ["/path/to/mcp-automem/dist/index.js"],
      "env": {
        "AUTOMEM_API_URL": "http://127.0.0.1:8001",
        "AUTOMEM_API_KEY": "test-token"
      }
    }
  }
}
```

### Step 3: Reload

After saving `mcp_config.json`, Antigravity should automatically detect the new server. If tools don't appear, restart the editor.

---

## Tool Naming

Antigravity prefixes MCP tools with the server name. With the server registered as `"memory"`, tools appear as:

- `store_memory`
- `recall_memory`
- `associate_memories`
- `update_memory`
- `delete_memory`
- `check_database_health`

:::note
Antigravity's exact tool prefix format may vary. Check the editor's tool list after installation to confirm the naming pattern used in your version.
:::

---

## Multiple Server Instances

Run separate AutoMem instances for different contexts — personal vs. work memory, or per-project isolation:

```json
{
  "mcpServers": {
    "memory-personal": {
      "command": "npx",
      "args": ["-y", "@verygoodplugins/mcp-automem"],
      "env": { "AUTOMEM_API_URL": "http://127.0.0.1:8001", "AUTOMEM_API_KEY": "personal-token" }
    },
    "memory-work": {
      "command": "npx",
      "args": ["-y", "@verygoodplugins/mcp-automem"],
      "env": {
        "AUTOMEM_API_URL": "https://work-automem.example.com",
        "AUTOMEM_API_KEY": "work-token"
      }
    }
  }
}
```

---

## Available Memory Tools

| Tool | Description |
|------|-------------|
| `store_memory` | Store content with tags, importance, and metadata |
| `recall_memory` | Hybrid search (semantic + keyword + tags + time) |
| `associate_memories` | Create typed relationships between memories |
| `update_memory` | Modify existing memory fields |
| `delete_memory` | Permanently remove a memory |
| `check_database_health` | Check FalkorDB and Qdrant connection status |

---

## Configuring Agent Instructions

Antigravity's AI agent benefits from explicit instructions on when and how to use memory. Add these patterns to your editor's agent instructions or system prompt:

**Recommended recall strategy:**
- At conversation start, recall recent work and relevant project context
- Before creating content, check for style preferences and past corrections
- During debugging, search for similar past errors

**Recommended storage triggers:**

| Type | Importance | Example |
|------|-----------|---------|
| Decision | 0.9 | "Chose Firestore over BigQuery for real-time reads" |
| Insight / Bug fix | 0.8 | "CORS failing in Cloud Run. Root: missing allow-origin header" |
| Pattern | 0.7 | "Using service account impersonation for all GCP API calls" |
| Context | 0.5–0.7 | "Added Pub/Sub event pipeline for order processing" |

**Tagging convention:**

```json
{
  "tags": ["decision", "project-name"],
  "type": "Decision",
  "importance": 0.9
}
```

Keep tags bare: one stable category (such as `decision`, `bugfix`, or `pattern`) and, for project-specific memories, the project slug. The memory rules that mcp-automem generates for Codex, Cursor, Grok, and Claude Desktop (and its OpenClaw policy) exclude platform tags (`antigravity`, `cursor`), namespace prefixes (`project/*`, `lang/*`), and date-stamped tags (`YYYY-MM`). For facts with a shelf life, use `t_valid` and `t_invalid` on a single-memory `store_memory` call instead of encoding a date in a tag. Batch items do not accept those fields.

---

## Environment Variables

| Variable | Required | Purpose | Example |
|----------|---------|---------|---------|
| `AUTOMEM_API_URL` | No | AutoMem service URL. Defaults to the local URL; set it for cloud deployments | `http://127.0.0.1:8001` |
| `AUTOMEM_API_KEY` | Yes | The server's `AUTOMEM_API_TOKEN`. Local servers need it too: only the source Compose file defaults to `test-token` | `your-token-here` |

---

## Verification

After installation, ask Antigravity's agent to verify the connection:

```
Check the health of the AutoMem service
```

Expected response includes:
- FalkorDB connection status (`connected` or `disconnected`)
- Qdrant connection status (`connected` or `disconnected`)
- Memory and vector counts, plus a sync status (`synced`, `drift_detected`, `orphaned_vectors`, or `unknown` when a count is unavailable)

---

## Troubleshooting

### Tools not appearing in Antigravity

1. Verify `mcp_config.json` is valid JSON (no trailing commas)
2. Check that `AUTOMEM_API_URL` is reachable from your machine
3. Restart Antigravity completely
4. Re-open the MCP Store panel and confirm the server appears in the list

### Service unreachable

```bash
# Test your endpoint directly
curl http://127.0.0.1:8001/health

# For cloud deployments
curl https://your-automem.up.railway.app/health
```

`/health` skips the API token check, so these commands only show whether the service is reachable. They succeed even if `AUTOMEM_API_KEY` is wrong.

### Authentication failures (401/403)

1. Verify `AUTOMEM_API_KEY` matches the token set in your AutoMem service
2. Test authentication against an endpoint that requires the token, because `/health` does not check it: `curl -i -H "Authorization: Bearer $KEY" "$ENDPOINT/recall?limit=1"`. A `401 Unauthorized` response means the service rejected the key.
3. AutoMem checks the key against the token configured on the service and has no token expiry, so a key that worked earlier fails only if the service token changed. Update `AUTOMEM_API_KEY` to the current value and restart Antigravity

### MCP Store vs. custom server conflicts

If you've installed another MCP server from the store that conflicts with your AutoMem config, check `mcp_config.json` for duplicate server names. Each server must have a unique key.

---

## Cross-Platform Memory Access

Memories stored via Antigravity are accessible from any other AutoMem-connected platform (Cursor, Claude Desktop, Claude Code, GitHub Copilot) as long as they all point to the same AutoMem service endpoint.

---

## Related Platforms

Antigravity's `mcp_config.json` follows the same `mcpServers` JSON structure as other MCP-enabled platforms:

- **Claude Desktop** — uses `claude_desktop_config.json` + Personal Preferences
- **Cursor IDE** — uses `~/.cursor/mcp.json` + `.cursor/rules/automem.mdc`
- **Claude Code** — uses `~/.claude.json` + `~/.claude/settings.json`
- **OpenAI Codex** — uses `~/.codex/config.toml` (TOML format)

All platforms share the same `@verygoodplugins/mcp-automem` npm package.
