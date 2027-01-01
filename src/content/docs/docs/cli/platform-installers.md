---
title: Platform Installers
description: One-command platform installers for AutoMem.
sidebar:
  order: 2
---

Start with the [guided installer](/docs/cli/setup/) to set up Docker, connect an existing service or configure a remote MCP bridge. This page lists the standalone commands for each client. Their outputs differ from the guided defaults, especially for Claude Code and Grok Build.

## Overview

Each platform installer generates and installs appropriate configuration files for that platform's MCP server format. The installers read your current AutoMem configuration from the environment or `.env` file and write the correct JSON, TOML, or Markdown files for each platform.

| Command | Generated Files | Configuration Location |
|---|---|---|
| `copilot` | Hooks in `~/.copilot/hooks/`, rules in `~/.copilot/copilot-instructions.md` (CLI) and `~/.copilot/instructions/automem.instructions.md` (VS Code) | CLI: `~/.copilot/mcp-config.json` (automatic from 0.20.0, manual before). VS Code: `.vscode/mcp.json` (manual) |
| `cursor` (files mode) | `~/.cursor/mcp.json` + `.cursor/rules/automem.mdc` + `.cursor/hooks/automem-session-start.mjs` + `.cursor/hooks.json` | Automatic (all four written by the installer); guided `install` defaults to plugin mode (`~/.cursor/plugins/local/automem`) |
| `claude-code` | Hook scripts in `~/.claude/hooks/` (SessionStart recall, PostToolUse store tracker; optional Stop nudge via `--profile nudged`) | Merges `~/.claude/settings.json` (CLAUDE.md must be appended manually) |
| `codex` | `AGENTS.md` updates | `~/.codex/config.toml` + `~/.codex/automem/connection.json` (automatic) |
| `openclaw` | `<workspace>/skills/automem/SKILL.md` + `<workspace>/config/mcporter.json` (MCP mode); plugin entry in `openclaw.json` (plugin mode) | `~/.openclaw/openclaw.json` (automatic) |
| `hermes` | `mcp_servers.automem` and/or `memory.provider` in `config.yaml`, rules in `SOUL.md`; provider plugin + `.env` (provider/both modes) | `~/.hermes/` (automatic) |
| `grok` | Memory rules in `~/.grok/AGENTS.md` | [Grok Build CLI](/docs/platforms/grok/#grok-build) uses `~/.grok/config.toml` |

## Claude Desktop

Choose the [Claude Desktop extension or custom connector](/docs/platforms/claude-desktop/) for a setup without file editing. For manual setup, `npx @verygoodplugins/mcp-automem config` prints the configuration snippet.

### Configuration File Location

| Platform | Path |
|---|---|
| macOS | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Windows | `%APPDATA%\Claude\claude_desktop_config.json` |
| Linux | `~/.config/Claude/claude_desktop_config.json` |

### Configuration Structure

Add the `memory` entry to the `mcpServers` object in your Claude Desktop config file:

```json
{
  "mcpServers": {
    "memory": {
      "command": "npx",
      "args": ["-y", "@verygoodplugins/mcp-automem@latest"],
      "env": {
        "AUTOMEM_API_URL": "http://127.0.0.1:8001",
        "AUTOMEM_API_KEY": "your-api-key"
      }
    }
  }
}
```

The `command` and `args` launch the MCP server in stdio mode. The `env` block passes configuration to the server process. Claude Desktop spawns this command when initializing MCP connections.

After editing the config file, **restart Claude Desktop** for changes to take effect.

:::tip[Generate the snippet]
Run `npx @verygoodplugins/mcp-automem config` to print a Claude Desktop template with placeholders. Replace them with the API URL and key. `config --format=json` can print your actual key.
:::

### Personal Preferences

Claude Desktop also needs an instruction layer so it knows when to recall and store memories. Add the starter template from [`templates/CLAUDE_DESKTOP_INSTRUCTIONS.md`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/templates/CLAUDE_DESKTOP_INSTRUCTIONS.md) to **Claude Desktop → Settings → Profile → Personal Preferences**.

If your MCP server key is not `memory`, update the pasted tool names to match Claude Desktop's generated prefix.

<span id="cursor-ide"></span>

## Grok Build desktop app (formerly Cursor)

Cursor is now the **Grok Build desktop app**. For Grok Bot sync, use [AutoMem (remote) from the marketplace](/docs/platforms/cursor/#install-from-the-marketplace) instead of installing another copy here. The guided `install` command defaults to **plugin mode**; the standalone `cursor` command always uses **files mode**.

### Plugin Mode (Default via Guided Installer)

The guided installer defaults to `--cursor-mode plugin`, which copies the bundled AutoMem plugin into `~/.cursor/plugins/local/automem`:

```bash
npx @verygoodplugins/mcp-automem install
```

Select **Grok Build desktop app (formerly Cursor)**. The plugin bundles the MCP server, a Cursor-native `sessionStart` recall hook, and the always-on rule file — no `mcp.json` entry is written. The installer saves your connection in the plugin. What is left to do is on the [Cursor page](/docs/platforms/cursor/#finish-setup-after-the-installer). With full access, Cursor gets all six tools, `delete_memory` included.

To select this client and mode up front, use the guided installer flags.

```bash
npx @verygoodplugins/mcp-automem install --cursor-mode plugin --clients cursor
```

### Files Mode (Standalone `cursor` Command)

The `cursor` command writes all file-mode components in one step: the global MCP server registration, the project memory rule file, and the session-start recall hook.

```bash
npx @verygoodplugins/mcp-automem cursor
```

This writes four files:
- **`~/.cursor/mcp.json`** — global MCP server entry for AutoMem (merged or created)
- **`.cursor/rules/automem.mdc`** — always-on project memory rule (storage triggers, tagging, recall guidance)
- **`.cursor/hooks/automem-session-start.mjs`** — session-start script that emits a two-phase recall prompt at the start of each conversation
- **`.cursor/hooks.json`** — registers the session-start hook in Cursor's hook system

### MCP Configuration (Files Mode)

The `cursor` command writes the MCP server entry into `~/.cursor/mcp.json` automatically. The generated entry looks like:

```json
{
  "mcpServers": {
    "memory": {
      "command": "npx",
      "args": ["-y", "@verygoodplugins/mcp-automem@latest"],
      "env": {
        "AUTOMEM_API_URL": "http://127.0.0.1:8001",
        "AUTOMEM_API_KEY": "your-api-key",
        "AUTOMEM_API_TOKEN": ""
      }
    }
  }
}
```

The file is written with `600` permissions (owner-only read/write) to protect stored credentials.

:::note
Cursor can receive `AUTOMEM_API_URL` and `AUTOMEM_API_KEY` from the MCP config `env` block in `~/.cursor/mcp.json`. Set the key during installation. Empty key fields in the written configuration override inherited credentials.
:::

### Project-Specific Rules and Hook

The `.cursor/rules/automem.mdc` rule (always applied via `alwaysApply: true`) tells Cursor's AI when to store memories, how to structure recalls, and what context to preserve. The session-start hook runs before the first response in each new conversation and injects a two-phase recall prompt — preferences recall and task-context recall — as `additional_context`. Treat the rule file as the source of truth for operational behavior; keep any global Cursor rules thin and cross-project.

## Claude Code

The `claude-code` command is the **settings-level** install path. It writes hook scripts into `~/.claude/hooks/`, merges the six `mcp__memory__*` tool permissions into `~/.claude/settings.json`, and removes retired hook-era files from older installs. It does not write `CLAUDE.md` — that file must be appended manually. For the recommended plugin path, see [Claude Code](/docs/platforms/claude-code/).

### Installation

```bash
# Default: SessionStart recall + PostToolUse store tracking (silent session end)
npx @verygoodplugins/mcp-automem claude-code

# Opt in to the visible Stop storage nudge at session end
npx @verygoodplugins/mcp-automem claude-code --profile nudged
```

This command:

1. Installs hook scripts into `~/.claude/hooks/`:
   - `automem-session-start.sh` — recalls context at session start
   - `automem-track-store.sh` — observes `store_memory` calls (PostToolUse)
   - `automem-stop-nudge.sh` — optional LLM-judged storage nudge (registered only with `--profile nudged`)
2. Merges `~/.claude/settings.json` with the six `mcp__memory__*` tool permissions (the installer template assumes the MCP server key is `"memory"` — if your `~/.claude.json` uses another key such as `"automem"`, rename the server or change the permission prefixes to match)
3. Removes retired hooks and scripts from older installs (`capture-*.sh`, `session-memory.sh`, queue machinery, and their support files)

Storage is **LLM-judged** — hooks prompt and observe; they never write memories themselves. After running the installer, follow the printed instructions to append the memory rules to `~/.claude/CLAUDE.md` manually.

### MCP Configuration

Claude Code reads MCP server configuration from `~/.claude.json`:

```json
{
  "mcpServers": {
    "memory": {
      "command": "npx",
      "args": ["@verygoodplugins/mcp-automem"],
      "env": {
        "AUTOMEM_API_URL": "http://localhost:8001",
        "AUTOMEM_API_KEY": "your-api-key"
      }
    }
  }
}
```

The server name (`memory` above) determines the tool prefix in Claude Code (`mcp__memory__*`). If you use a different server name, update the six permission entries in `~/.claude/settings.json` to match.

## OpenAI Codex

The `codex` command adds the AutoMem MCP server to Codex and installs memory rules into the project's `AGENTS.md` file, which Codex reads as agent instructions.

### Installation

```bash
npx @verygoodplugins/mcp-automem codex
```

This updates `AGENTS.md` in the current directory, adds the `memory` server to `~/.codex/config.toml` and saves the API URL and key in `~/.codex/automem/connection.json`.

### MCP Configuration (TOML)

The `codex` command sets this up for you. To do it by hand, add the entry yourself. Codex uses TOML format for its configuration file at `~/.codex/config.toml`. The TOML format is semantically equivalent to the JSON format used by other platforms:

```toml
[mcp_servers.memory]
command = "npx"
args = ["-y", "@verygoodplugins/mcp-automem"]

[mcp_servers.memory.env]
AUTOMEM_API_URL = "http://localhost:8001"
AUTOMEM_API_KEY = "your-api-key"
```

### Config Snippet Generation

Print the current configuration for other platforms (Claude Desktop JSON, Claude Code env export, Hermes YAML):

```bash
npx @verygoodplugins/mcp-automem config
```

Add `--format=json` (or `--json`) to get the raw JSON snippet instead of the human-readable text output.

## OpenClaw

The `openclaw` command supports three installation modes. The `--mode` flag controls which integration is set up.

### Installation

```bash
# Plugin mode (recommended) — native OpenClaw plugin with typed tools
npx @verygoodplugins/mcp-automem openclaw --mode plugin

# MCP mode — mcporter-based setup with typed tools
npx @verygoodplugins/mcp-automem openclaw --mode mcp --workspace ~/clawd

# Legacy skill mode — curl-based fallback
npx @verygoodplugins/mcp-automem openclaw --mode skill --workspace ~/clawd
```

What each mode installs:

- **Plugin**: Registers the AutoMem plugin in `plugins.entries.automem` within `~/.openclaw/openclaw.json`
- **MCP**: Creates `<workspace>/skills/automem/SKILL.md` + `<workspace>/config/mcporter.json`
- **Skill**: Creates `<workspace>/skills/automem/SKILL.md` with curl-based API reference

All modes automatically update `~/.openclaw/openclaw.json`. See the [OpenClaw platform guide](/docs/platforms/openclaw/) for full details on each mode.

## Hermes

The `hermes` command installs AutoMem into the [Hermes terminal agent](/docs/platforms/hermes/) in one of three modes. The default is MCP-only.

### Installation

```bash
# MCP tools only (default)
npx @verygoodplugins/mcp-automem hermes --mode mcp

# Native memory provider — ambient recall via memory.provider
npx @verygoodplugins/mcp-automem hermes --mode provider

# Both — ambient recall plus explicit MCP tools
npx @verygoodplugins/mcp-automem hermes --mode both
```

What each mode installs:

- **MCP**: Registers `mcp_servers.automem` in `~/.hermes/config.yaml` (five `mcp__automem__*` tools; `delete_memory` excluded by default)
- **Provider**: Sets `memory.provider: automem`, installs the provider plugin in `~/.hermes/plugins/automem/`, and writes `~/.hermes/.env`
- **Both**: MCP server + provider, with duplicate provider tools disabled (`AUTOMEM_HERMES_PROVIDER_TOOLS=false`)

All modes also write an AutoMem rules block to `~/.hermes/SOUL.md`. See the [Hermes platform guide](/docs/platforms/hermes/) for verification, recall behavior, and troubleshooting.

## Remote MCP (Cloud Platforms)

For cloud AI platforms that cannot run local processes (ChatGPT on the web, Claude.ai, ElevenLabs), the AutoMem server includes a remote MCP bridge (see [`docs/MCP_SSE.md`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/docs/MCP_SSE.md)).

The bridge exposes AutoMem tools over Streamable HTTP (recommended) with SSE (Server-Sent Events) as a legacy fallback, both compatible with remote MCP clients. Deploy it alongside the AutoMem backend — see [Railway Deployment](/docs/deployment/railway/) for the deployment setup.

Configure cloud platforms with the `/mcp` URL of your deployed bridge:

```
https://your-mcp-bridge.up.railway.app/mcp
```

Use [OAuth](/docs/getting-started/choose-your-connection/#turn-on-oauth) with ChatGPT, Claude.ai or Grok Bot. ElevenLabs uses a request header. That address speaks Streamable HTTP. A client that only supports the legacy SSE transport uses `https://your-mcp-bridge.up.railway.app/mcp/sse` instead.

## Configuration Structure by Platform

The following diagram shows how configuration files map to different platforms:

```mermaid
graph TB
    subgraph "JSON Platforms"
        ClaudeDesktop["Claude Desktop<br/>claude_desktop_config.json"]
        CursorIDE["Grok Build desktop (files mode)<br/>~/.cursor/mcp.json"]
        ClaudeCode["Claude Code<br/>~/.claude.json"]
    end

    subgraph "TOML Platforms"
        Codex["OpenAI Codex<br/>~/.codex/config.toml"]
    end

    subgraph "Rule Files"
        CursorRules[".cursor/rules/automem.mdc"]
        ClaudeMD["~/.claude/CLAUDE.md"]
        AgentsMD["AGENTS.md"]
    end

    subgraph "OpenClaw Outputs"
        OpenClawPlugin["plugins.entries.automem<br/>in ~/.openclaw/openclaw.json"]
        OpenClawMCPFiles["&lt;workspace&gt;/skills/automem/SKILL.md<br/>+ &lt;workspace&gt;/config/mcporter.json"]
    end

    subgraph "MCP Server"
        NPX["npx @verygoodplugins/mcp-automem<br/>(stdio transport)"]
        SSE["automem remote MCP bridge<br/>(Streamable HTTP, SSE fallback; cloud platforms)"]
    end

    ClaudeDesktop --> NPX
    CursorIDE --> NPX
    ClaudeCode --> NPX
    Codex --> NPX

    CursorInstaller["cursor command"] --> CursorRules
    ClaudeCodeInstaller["claude-code command"] --> HookScripts["~/.claude/hooks/"]
    CodexInstaller["codex command"] --> AgentsMD
    OpenClawInstaller["openclaw command"] -->|"--mode plugin"| OpenClawPlugin
    OpenClawInstaller -->|"--mode mcp/skill"| OpenClawMCPFiles
```

## Verification

After installing for any platform, verify the MCP connection is working:

1. Restart the AI platform application
2. Ask the AI to check memory health: "Check my AutoMem database health"
3. The AI should call `check_database_health` and return status information
4. Ask it to recall a memory and confirm `recall_memory` succeeds. The health check alone cannot verify your credentials.

A successful response looks like:
```
AutoMem is connected and healthy:
- FalkorDB: connected (0 memories)
- Qdrant: connected
- Enrichment worker: running
```

## Troubleshooting Platform Installers

### Claude Desktop: Server Not Found

**Symptom**: Claude Desktop reports "Server not found" for AutoMem

**Solutions**:
1. Verify the config file path is correct for your OS
2. Validate JSON syntax (the config file must be valid JSON)
3. Ensure `npx` is in the PATH accessible to Claude Desktop
4. Restart Claude Desktop after config changes

### Cursor: Tools Not Available

For a plugin install, [check for duplicate copies](/docs/platforms/cursor/#if-you-also-have-a-marketplace-copy). In files mode, check the following.

**Solutions**:
1. Check `~/.cursor/mcp.json` exists and has valid JSON
2. Ensure `AUTOMEM_API_URL` and `AUTOMEM_API_KEY` are available either in `~/.cursor/mcp.json` under `env` or via the inherited process environment
3. Reload the Cursor window (Cmd/Ctrl+Shift+P → "Reload Window")

### Claude Code: Permission Denied

**Symptom**: Claude Code reports permission errors when calling AutoMem tools

**Solutions**:
1. Run `npx @verygoodplugins/mcp-automem claude-code` to update permissions
2. Check `~/.claude/settings.json` for the `automem` tool permissions
3. Add tool allowances manually if needed

### All Platforms: ECONNREFUSED

**Symptom**: MCP server starts but cannot reach AutoMem service

**Solutions**:
1. Verify AutoMem service is running: `curl http://localhost:8001/health`
2. Check `AUTOMEM_API_URL` is set correctly in `.env` or platform config `env` block
3. For Railway deployments, verify the public URL is accessible
