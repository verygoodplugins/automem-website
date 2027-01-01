---
title: Configuration Tools
description: CLI utilities for managing AutoMem configuration.
sidebar:
  order: 4
---

This page explains how to configure the mcp-automem client to connect to your AutoMem service. It covers environment variables, configuration resolution priority, platform-specific configuration files, and validation. For initial setup instructions, see [Setup & Installation](/docs/cli/setup/). For platform-specific integration details, see [Platform Installers](/docs/cli/platform-installers/).

This page covers [mcp-automem 0.21.0](https://github.com/verygoodplugins/mcp-automem/tree/371bbefa84935daced05c380583f017fc7fd6e98) with a local MCP process. For remote MCP, use the [bridge URL and OAuth sign-in](/docs/getting-started/choose-your-connection/). Never put a bridge URL ending in `/mcp` into `AUTOMEM_API_URL`.

## Environment Variables

The mcp-automem client uses two primary environment variables to locate and authenticate with the AutoMem backend service. These can be set via `.env` file, shell environment, or platform-specific MCP configuration files.

| Variable | Required | Default | Description |
|---|---|---|---|
| `AUTOMEM_API_URL` | No | `http://127.0.0.1:8001` | HTTP URL of the AutoMem service. Defaults to the local URL; set it for cloud or any non-default port |
| `AUTOMEM_API_KEY` | Yes, or `AUTOMEM_API_TOKEN` | (none) | Preferred name for the key. Use the value of the server's `AUTOMEM_API_TOKEN`. Local servers need it too: only the source Compose file defaults to `test-token` |
| `AUTOMEM_API_TOKEN` | Only without `AUTOMEM_API_KEY` | (none) | Older name for the same key. Still accepted |
| `AUTOMEM_PROCESS_TAG` | No | (none) | Process title tag for safe cleanup |
| `MCP_PROCESS_TAG` | No | (none) | Alternative process tag variable |
| `AUTOMEM_LOG_LEVEL` | No | (none) | Set to `debug` for verbose logging |
| `AUTOMEM_RECALL_TOKEN_BUDGET` | No | `18000` | Estimated token budget for MCP `recall_memory` responses |

### AUTOMEM_API_URL

Specifies the HTTP endpoint of your AutoMem service. Common values:

- **Local development**: `http://127.0.0.1:8001` or `http://localhost:8001`
- **Railway deployment**: `https://your-service.railway.app`
- **Custom deployment**: Your service's public or internal URL

The endpoint is read at server startup by `AutoMemClient` and written by the `setup` wizard. The legacy alias `AUTOMEM_ENDPOINT` is also accepted.

### AUTOMEM_API_KEY

Your AutoMem server's API token (its `AUTOMEM_API_TOKEN`). Local servers need it too: the Docker Compose stack uses `test-token` unless you change it, and the guided local install generates its own. From v0.17.0 a server with no token set answers `503`. The client checks several sources for compatibility, including the Claude Code plugin's option-passing convention:

- `AUTOMEM_API_KEY` (preferred)
- `AUTOMEM_API_TOKEN` (alternative)
- `CLAUDE_PLUGIN_OPTION_API_KEY` / `CLAUDE_PLUGIN_OPTION_api_key` (Claude Code plugin option)
- `CLAUDE_PLUGIN_OPTION_API_TOKEN` / `CLAUDE_PLUGIN_OPTION_api_token` (Claude Code plugin option)

The `readAutoMemApiKeyFromEnv()` function checks these in priority order and returns the first truthy, trimmed value:

1. `AUTOMEM_API_KEY`
2. `AUTOMEM_API_TOKEN`
3. `CLAUDE_PLUGIN_OPTION_API_KEY` or `CLAUDE_PLUGIN_OPTION_api_key`
4. `CLAUDE_PLUGIN_OPTION_API_TOKEN` or `CLAUDE_PLUGIN_OPTION_api_token`

### Process Tags

Optional variables for multi-process environments. When set, the server updates `process.title` to enable safe process management by supervisors like AutoHub:

```bash
AUTOMEM_PROCESS_TAG=cursor-session-1 npx @verygoodplugins/mcp-automem
```

## Configuration Resolution Priority

Set the URL and key together, either in the plugin form or in the environment. The local MCP server [checks that a saved plugin key belongs to the active URL](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/env.ts). If you override the URL, supply the matching key as well. A literal placeholder such as `${AUTOMEM_API_KEY}` counts as an empty value.

### Environment Variable Resolution Flow

```mermaid
graph TB
    subgraph Env_Resolution["Environment Variable Resolution<br/>src/env.ts + src/index.ts"]
        DOTENV["dotenv.config()<br/>.env file loading"]

        ENDPOINT_CHECK{"AUTOMEM_API_URL<br/>nonblank?"}
        PLUGIN_URL_CHECK{"CLAUDE_PLUGIN_OPTION_API_URL<br/>nonblank?"}
        LEGACY_URL_CHECK{"AUTOMEM_ENDPOINT<br/>nonblank?"}
        ENDPOINT_DEFAULT["Default:<br/>http://127.0.0.1:8001"]
        ENDPOINT_VALUE["Use AUTOMEM_API_URL"]
        PLUGIN_URL_VALUE["Use Claude plugin URL"]
        LEGACY_URL_VALUE["Use legacy alias"]

        API_KEY_FUNC["resolveAutoMemApiKey()<br/>Check saved key against URL"]
        KEY_PRIORITY["Priority:<br/>1. AUTOMEM_API_KEY<br/>2. AUTOMEM_API_TOKEN<br/>3. CLAUDE_PLUGIN_OPTION_API_KEY / api_key<br/>4. CLAUDE_PLUGIN_OPTION_API_TOKEN / api_token"]
    end

    subgraph Client_Config["AutoMemClient Config<br/>src/index.ts"]
        CONFIG_OBJ["clientConfig: AutoMemConfig<br/>{ endpoint, apiKey }"]
        CLIENT_INSTANCE["new AutoMemClient(config)"]
    end

    DOTENV --> ENDPOINT_CHECK
    ENDPOINT_CHECK -->|"No"| PLUGIN_URL_CHECK
    ENDPOINT_CHECK -->|"Yes"| ENDPOINT_VALUE
    PLUGIN_URL_CHECK -->|"No"| LEGACY_URL_CHECK
    PLUGIN_URL_CHECK -->|"Yes"| PLUGIN_URL_VALUE
    LEGACY_URL_CHECK -->|"No"| ENDPOINT_DEFAULT
    LEGACY_URL_CHECK -->|"Yes"| LEGACY_URL_VALUE
    ENDPOINT_DEFAULT --> CONFIG_OBJ
    ENDPOINT_VALUE --> CONFIG_OBJ
    PLUGIN_URL_VALUE --> CONFIG_OBJ
    LEGACY_URL_VALUE --> CONFIG_OBJ

    DOTENV --> API_KEY_FUNC
    API_KEY_FUNC --> KEY_PRIORITY
    KEY_PRIORITY --> CONFIG_OBJ

    CONFIG_OBJ --> CLIENT_INSTANCE
```

### Configuration File Locations

```mermaid
graph TB
    subgraph "Configuration Resolution Priority"
        direction TB
        ENV["1. Environment variables<br/>AUTOMEM_API_URL / AUTOMEM_ENDPOINT<br/>+ API key (.env or shell)"]
        CLAUDE_JSON["2. ~/.claude.json<br/>scans mcpServers entries"]
        DEFAULT["3. Default<br/>http://127.0.0.1:8001"]
    end

    RESOLVE["resolveAutoMemConfig()<br/>src/cli/queue.ts"] --> ENV
    ENV -->|Not found| CLAUDE_JSON
    CLAUDE_JSON -->|Not found| DEFAULT
```

### Priority Levels

The [queue command](/docs/cli/queue/#queue-processing-cli-command) has its own lookup in `src/cli/queue.ts`. If it finds either an API URL or a key in the environment, it uses that source alone. If you set only the key, the URL defaults to `http://127.0.0.1:8001`. Otherwise it checks `~/.claude.json` for the first MCP server with an AutoMem URL or key, then falls back to the local URL with no key. The regular MCP server doesn't scan that file.

## Platform-Specific Configuration Files

Each AI platform stores MCP server configuration differently. The guided installer and CLI tools generate appropriate configuration for each platform.

### Configuration File Locations

| Platform | Configuration File | Format |
|---|---|---|
| Claude Desktop | `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) / `%APPDATA%\Claude\claude_desktop_config.json` (Windows) / `~/.config/Claude/claude_desktop_config.json` (Linux) | JSON |
| Grok Build desktop app (formerly Cursor) | `~/.cursor/plugins/local/automem/cursor/connection.json` for the guided local plugin, `~/.cursor/mcp.json` in files mode | JSON |
| Grok Build CLI | `~/.grok/config.toml` | TOML |
| Hermes | `~/.hermes/config.yaml` | YAML |
| Claude Code (settings mode) | `~/.claude.json` | JSON |
| Codex | `~/.codex/config.toml` | TOML |
| OpenClaw | `~/.openclaw/openclaw.json` | JSON |

### JSON Configuration Example (Claude Desktop, Cursor, Claude Code)

```json
{
  "mcpServers": {
    "memory": {
      "command": "npx",
      "args": ["-y", "@verygoodplugins/mcp-automem@latest"],
      "env": {
        "AUTOMEM_API_URL": "http://localhost:8001",
        "AUTOMEM_API_KEY": "your-api-key"
      }
    }
  }
}
```

This generic JSON example matches the shipped `config --format=json` output shape: it uses the `memory` server key and includes `-y` and the `@latest` package tag. The `command` and `args` launch the MCP server in stdio mode, and the `env` block passes configuration to the server process.

### TOML Configuration Example (Codex)

```toml
[mcp_servers.memory]
command = "npx"
args = ["-y", "@verygoodplugins/mcp-automem@latest"]

[mcp_servers.memory.env]
AUTOMEM_API_URL = "http://localhost:8001"
AUTOMEM_API_KEY = "your-api-key"
```

This example mirrors the manual Codex template. The installer stores the URL and key separately in `~/.codex/automem/connection.json`.

## Configuration Validation

The client performs validation at multiple stages to ensure reliable operation and provide clear error messages.

### Validation Flow

The `setup` command is an alias for the [guided installer](/docs/cli/setup/). A fresh Docker setup generates its own key. For existing services the installer checks that the URL is an AutoMem API before sending your key. A failed recall stops setup before it writes the project `.env` and client configuration. If all clients use a bridge, the project `.env` stays untouched.

### Runtime Validation

When the MCP server starts, it performs startup validation:

1. Loads `.env` file (if present) via `dotenv.config()`
2. Reads `AUTOMEM_API_URL` (or legacy `AUTOMEM_ENDPOINT`) from environment
3. Reads API key from environment (checking all supported variable names)
4. Creates `AutoMemClient` instance with resolved config
5. Logs connection details to stderr (never stdout, to avoid polluting JSON-RPC stream)

### Content Size Governance

The `store_memory` tool enforces content size limits to maintain embedding quality:

| Limit Type | Threshold | Behavior |
|---|---|---|
| **Soft limit** | 500 characters | Warning; backend may auto-summarize |
| **Hard limit** | 2000 characters | Rejected immediately with error |

## Special Configuration Options

### Stdio Server Mode Configuration

When launched without arguments, the package runs in MCP server mode using stdio transport:

```bash
# Server mode (no args) - used by platform config files
npx @verygoodplugins/mcp-automem
```

In server mode, all logging is redirected to `stderr` to prevent contaminating the JSON-RPC stdio stream. The `dotenv` library is configured with `quiet: true` to suppress its output.

### CLI Mode Configuration

When launched with a recognized command such as `setup`, `config` or `recall`, the package runs in CLI mode. Configuration lookup depends on the command.

Example CLI commands that require configuration:

- `recall` — Direct query tool
- `queue` — Queue processing
- `config` — Configuration snippet generation

```bash
npx @verygoodplugins/mcp-automem recall --query "project architecture"
npx @verygoodplugins/mcp-automem queue
npx @verygoodplugins/mcp-automem config
```

### Debug Logging

Set `AUTOMEM_LOG_LEVEL=debug` to enable verbose logging in server mode:

```bash
AUTOMEM_LOG_LEVEL=debug npx @verygoodplugins/mcp-automem
```

At the audited release, debug stderr is narrow:

- `AUTOMEM_PROCESS_TAG` or `MCP_PROCESS_TAG` can add a tagged process-title line in interactive sessions.
- Server mode logs `AutoMem server running on stdio transport`.

## Configuration Generation

The CLI provides tools to generate platform-specific configuration snippets without modifying files.

### Config Command

```bash
# Print human-readable templates with key placeholders
npx @verygoodplugins/mcp-automem@latest config

# Print just the JSON object
npx @verygoodplugins/mcp-automem@latest config --format=json
```

The [JSON command](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/cli/setup.ts#L276-L294) uses `AUTOMEM_API_URL`, then `AUTOMEM_ENDPOINT`, then the local default. It prints the actual `AUTOMEM_API_KEY` when set and a placeholder otherwise. Avoid sharing the output in logs or screenshots.

### Platform Installers

See [Platform Installers](/docs/cli/platform-installers/#overview) for the files each command writes. In particular, `cursor` registers the server and writes project rules and a hook, while `codex` updates the TOML config, a private connection file and `AGENTS.md`.

## Troubleshooting Configuration Issues

### Connection Failures

If the MCP server cannot reach the AutoMem service:

1. **Verify endpoint**: Check that `AUTOMEM_API_URL` is correct and reachable
2. **Test health endpoint**: Run `curl http://your-endpoint/health`
3. **Check API key**: Ensure `AUTOMEM_API_KEY` matches your deployed service
4. **Network issues**: Verify firewall rules and DNS resolution

### Configuration Not Found

If the server cannot find configuration:

1. **Environment variables**: Ensure `.env` is in the working directory or variables are exported
2. **Platform config**: Check that platform config files exist and are readable
3. **Resolution priority**: Remember environment variables override platform configs

### Service Unavailable

The queue command skips processing if the endpoint is unreachable — this prevents queue operations from blocking when the service is down.

```
$ npx @verygoodplugins/mcp-automem queue
AutoMem endpoint unavailable; skipping queue drain.
```

### API Key Mismatch

If you receive `401 Unauthorized` errors:

1. Check the active server URL and the source of its API key
2. Compare against the token in your AutoMem service configuration
3. For Railway: check the `AUTOMEM_API_TOKEN` variable in the Railway dashboard
4. Update `.env` or platform config with the correct token

### Multiple Configurations Conflict

If configuration behaves unexpectedly, check for environment overrides and stale plugin settings. To confirm that the local MCP server starts, use debug mode.

```bash
AUTOMEM_LOG_LEVEL=debug npx @verygoodplugins/mcp-automem
```

Expect the narrow stderr lines above rather than per-tool traces, HTTP dumps, or retry/backoff logs.
