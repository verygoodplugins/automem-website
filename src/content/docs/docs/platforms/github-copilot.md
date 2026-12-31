---
title: GitHub Copilot
description: Add AutoMem to GitHub Copilot via MCP config.
sidebar:
  order: 7
---

AutoMem works with Copilot CLI, Copilot in VS Code and the Copilot **coding agent** on GitHub.com. The standalone `copilot` command configures Copilot CLI and installs VS Code rules and hooks. Add the VS Code server entry separately. The coding agent takes its MCP configuration from the repository settings on GitHub.com, and the rest of this page is about that.

:::note
Copilot's code completion doesn't use MCP servers.
:::

---

## Finish setup after the installer

These steps are for **Copilot CLI**, which the installer's `copilot` command connects from `mcp-automem` 0.20.0. For the coding agent on GitHub.com, go to [Configuration](#configuration).

### MCP bridge with OAuth

This needs a bridge with [OAuth turned on](/docs/getting-started/choose-your-connection/#turn-on-oauth).

1. Restart Copilot CLI.
2. Sign in from Copilot CLI:

   ```text
   /mcp auth automem
   ```

3. On the page that opens, choose **Read and write**, paste your [AutoMem API token](#find-your-api-token) and select **Connect**. With **Read only**, Copilot can't store memories.
4. Start a new session and ask: "What do you remember about me?"

It works when Copilot calls `recall_memory` without an authentication error. An empty answer is fine on a new server.

To move from a local connection to a bridge, run the command again:

```bash
npx @verygoodplugins/mcp-automem@latest copilot \
  --mcp-url https://your-mcp-bridge.up.railway.app/mcp
```

### Local connection

The command has saved your API URL in `~/.copilot/mcp-config.json`, with the API key from `AUTOMEM_API_KEY`. There is no sign-in. Restart Copilot, start a new session and ask the same question.

If it says that no API key was saved, set `AUTOMEM_API_KEY` to your API token and run it again.

**VS Code** gets the hooks and memory rules from the same command, but add the server to `.vscode/mcp.json` yourself. The [install guide](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/INSTALLATION.md#github-copilot-cli-and-vs-code) has the entry.

### Find your API token

It is the `AUTOMEM_API_TOKEN` of your AutoMem server. The sign-in page and the **API key** field both take this value.

- **Railway:** open the `automem` service, then **Variables**.
- **Docker, set up by the installer:** look in `~/.automem/server/.env`.
- **Downloaded Compose file:** use the key you set in `.env` beside `compose.yaml`. Only the source checkout defaults to `test-token`.
- **InstaPods:** it is the key in the email you got.

Never put the token in a URL. If you don't know which connection you have, see [Choose Your Connection](/docs/getting-started/choose-your-connection/).

---

## Architecture

```mermaid
graph LR
    subgraph Platform_Config["Platform Configuration"]
        COPILOT_JSON["MCP configuration — GitHub repo settings"]
    end

    subgraph MCP_Server["MCP Server Process"]
        NPX["npx -y @verygoodplugins/mcp-automem"]
        SERVER_PROC["Server Mode — stdio transport"]
    end

    COPILOT_JSON -->|"Launch command"| NPX
    NPX --> SERVER_PROC
```

GitHub Copilot spawns the MCP server using the same stdio transport pattern as Claude Desktop and Cursor. The server name in the configuration determines the tool prefix.

---

## Configuration

GitHub Copilot Coding Agent supports three MCP server types: `"local"`, `"http"`, and `"sse"`. For AutoMem, use `"local"` to run the stdio-based MCP server.

### Repository-Level Configuration

In your GitHub repository, open **Settings → Copilot → MCP servers**. Save the JSON below under **MCP configuration** and add an Agents secret named `COPILOT_MCP_AUTOMEM_API_KEY` with your AutoMem API key. Keep the variable reference in the JSON.

[GitHub’s cloud agent](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/coding-agent/extend-coding-agent-with-mcp) can call enabled tools without asking first. These examples enable recall and health checks only. Add specific write tools to `tools` if you want the agent to store memories.

**MCP server configuration:**

```json
{
  "mcpServers": {
    "memory": {
      "type": "local",
      "tools": ["recall_memory", "check_database_health"],
      "command": "npx",
      "args": ["-y", "@verygoodplugins/mcp-automem@latest"],
      "env": {
        "AUTOMEM_API_URL": "https://your-automem-service.up.railway.app",
        "AUTOMEM_API_KEY": "$COPILOT_MCP_AUTOMEM_API_KEY"
      }
    }
  }
}
```

:::caution
GitHub Copilot Coding Agent runs in a GitHub-hosted environment. `localhost` or `127.0.0.1` URLs will not work. You must provide a publicly accessible `AUTOMEM_API_URL` (Railway, Docker, or other cloud deployment).
:::

### Using Remote MCP (HTTP/SSE)

The GitHub.com repository configuration supports header authentication for the MCP bridge. OAuth sign-in is available in [Copilot CLI](#mcp-bridge-with-oauth). The token goes in a header, never in the URL:

```json
{
  "mcpServers": {
    "memory": {
      "type": "http",
      "url": "https://your-mcp-bridge.up.railway.app/mcp",
      "tools": ["recall_memory", "check_database_health"],
      "headers": {
        "Authorization": "$COPILOT_MCP_AUTOMEM_AUTH_HEADER"
      }
    }
  }
}
```

Or via SSE:

```json
{
  "mcpServers": {
    "memory": {
      "type": "sse",
      "url": "https://your-mcp-bridge.up.railway.app/mcp/sse",
      "tools": ["recall_memory", "check_database_health"],
      "headers": {
        "Authorization": "$COPILOT_MCP_AUTOMEM_AUTH_HEADER"
      }
    }
  }
}
```

Add an Agents secret named `COPILOT_MCP_AUTOMEM_AUTH_HEADER` that holds the full header value, `Bearer YOUR_AUTOMEM_TOKEN`. Copilot only passes secrets whose names start with `COPILOT_MCP_` to the MCP configuration.

---

## Tool Naming

With the server named `"memory"`, tools are prefixed as `mcp__memory__`. The examples above enable only the recall and health tools. The complete list is shown below.
- `mcp__memory__store_memory`
- `mcp__memory__recall_memory`
- `mcp__memory__associate_memories`
- `mcp__memory__update_memory`
- `mcp__memory__delete_memory`
- `mcp__memory__check_database_health`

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

## Memory Rules for Copilot

Unlike Cursor (which uses `.cursor/rules/automem.mdc`) or Claude Code (which uses `~/.claude/CLAUDE.md`), GitHub Copilot reads agent instructions from repository-level files. Add memory rules to your repository's Copilot instructions or system prompt configuration.

**Recommended tagging strategy for GitHub repositories:**

```json
{
  "tags": ["decision", "repo-name"],
  "type": "Decision",
  "importance": 0.9
}
```

Tags are bare strings: a category such as `decision` plus the repository slug. The shared mcp-automem memory policy (the source of the Cursor, Codex, and Claude rules) rules out platform tags (for example `copilot`), date-stamped tags (for example `YYYY-MM`), and namespace prefixes (for example `project/` or `lang/`). The [Copilot instructions template](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/templates/COPILOT_INSTRUCTIONS_MEMORY_RULES.md) follows the same rules. Leave `entity:*:*` tags to the server. Every memory already carries a `timestamp`, and for facts with a shelf life you set `t_valid` and `t_invalid` instead of adding a date tag.

**Repository-level memory patterns:**
- Store decisions made during code review
- Remember why code was written a certain way
- Capture PR-related implementation rationale
- Recall past discussions about implementations

Branch-independent memories tagged with the project name persist across all branches.

---

## Cross-Platform Memory Access

Memories stored by GitHub Copilot are accessible from any other AutoMem-connected platform (Cursor, Claude Code, Claude Desktop) as long as they all point to the same AutoMem service.

**Cross-platform workflow example:**
1. Store architectural decision via GitHub Copilot while reviewing a PR
2. Recall that decision in Cursor IDE during implementation
3. Memory includes context: tagged with the repository slug and a category such as `decision`, plus the stored `timestamp`

---

## Environment Variables

| Variable | Required | Purpose |
|----------|---------|---------|
| `AUTOMEM_API_URL` | Yes for the cloud agent | AutoMem service URL (must be public). It defaults to `http://127.0.0.1:8001`, which the Copilot agent cannot reach |
| `AUTOMEM_API_KEY` | Yes | The server's `AUTOMEM_API_TOKEN` |

---

## Troubleshooting

### MCP tools not appearing in Copilot

1. Verify the MCP configuration is saved correctly in GitHub.com settings
2. Check that `AUTOMEM_API_URL` is publicly accessible
3. Test the endpoint: `curl https://your-automem.example.com/health`
4. Ensure the AutoMem service has a valid API token configured

### Connection errors from cloud agent

The Copilot coding agent cannot reach `localhost` or `127.0.0.1`. Deploy AutoMem to Railway, Docker, or another cloud provider and use the public URL.

### Authentication failures

For `"local"` type configurations, env vars are passed to the spawned process. Verify that:
1. `AUTOMEM_API_KEY` matches the `AUTOMEM_API_TOKEN` set in your AutoMem service
2. The token value doesn't contain characters that need escaping in the config

For `"http"` or `"sse"` type, check that the `COPILOT_MCP_AUTOMEM_AUTH_HEADER` secret holds the whole header value, `Bearer ` prefix included.
