---
title: OpenClaw
description: AutoMem with OpenClaw via native plugin, MCP, or legacy curl skill.
sidebar:
  order: 11
---

OpenClaw is a personal AI assistant that runs locally and supports 11+ messaging platforms (WhatsApp, Telegram, Slack, Discord, Signal, iMessage, Teams, Matrix, Zalo, etc.). AutoMem integrates with OpenClaw through three setup modes, in recommended order:

1. **`plugin`** — native OpenClaw plugin with typed AutoMem tools and auto-recall
2. **`mcp`** — mcporter-based setup with the same typed tools
3. **`skill`** — legacy curl fallback

---

## Finish setup after the installer

The AutoMem installer and plugin give OpenClaw a local connection: your API URL and API key. They don't connect it to an MCP bridge, so there is no sign-in.

1. Restart the OpenClaw gateway if you use `plugin` mode, which is the default.
2. Start a new session and ask: "What do you remember about me?"

It works when OpenClaw recalls from AutoMem without an authentication error. An empty answer is fine on a new server.

To change the URL or key, run the installer again. The URL is the address of the AutoMem API, such as `http://127.0.0.1:8001`, not a bridge address that ends in `/mcp`.

### Find your API token

It is the `AUTOMEM_API_TOKEN` of your AutoMem server. The installer asks for it as the API key.

- **Railway:** open the `automem` service, then **Variables**.
- **Docker, set up by the installer:** look in `~/.automem/server/.env`.
- **Downloaded Compose file:** use the key you set in `.env` beside `compose.yaml`. Only the source checkout defaults to `test-token`.
- **InstaPods:** it is the key in the email you got.

Never put the token in a URL.

---

## Integration Modes

| Aspect | Plugin (recommended) | MCP | Skill (legacy) |
|--------|---------------------|-----|-----------------|
| Protocol | Native plugin HTTP client | MCP over stdio (mcporter) | Direct HTTP via `curl` |
| Tool interface | Typed tools (`automem_store_memory`, etc.) | Same typed tools via mcporter | Raw curl commands |
| Auto-recall | Built-in hook, DM-only by default | Via skill rules | Via skill rules |
| Dependencies | OpenClaw plugin system | Node.js + mcporter | bash + curl |
| Config location | `plugins.entries.automem` | `skills.entries.automem` + `mcporter.json` | `skills.entries.automem` |

---

## Architecture

### Plugin mode (recommended)

```mermaid
graph LR
    subgraph "Messaging Platforms"
        WA["WhatsApp"]
        TG["Telegram"]
        SL["Slack"]
        DC["Discord"]
        OT["Signal, iMessage, Teams, etc."]
    end

    subgraph "OpenClaw"
        OC["OpenClaw Gateway"]
        PL["AutoMem Plugin"]
    end

    AM["AutoMem API<br/>FalkorDB + Qdrant"]

    WA --> OC
    TG --> OC
    SL --> OC
    DC --> OC
    OT --> OC

    OC --> PL
    PL -->|"HTTP client"| AM
```

### MCP mode architecture

```text
OpenClaw skill → mcporter → mcp-automem stdio server → AutoMem HTTP API
```

### Skill mode architecture (legacy)

```text
OpenClaw skill → curl → AutoMem HTTP API
```

---

## Installation

### Plugin mode (recommended)

```bash
npx @verygoodplugins/mcp-automem openclaw --mode plugin
```

### MCP mode

```bash
npx @verygoodplugins/mcp-automem openclaw --mode mcp --workspace ~/clawd
```

### Legacy skill mode

```bash
npx @verygoodplugins/mcp-automem openclaw --mode skill --workspace ~/clawd
```

### Common options

```bash
npx @verygoodplugins/mcp-automem openclaw --dry-run  # Preview without writing
```

### CLI Options

| Option | Description | Default |
|--------|-------------|---------|
| `--mode <plugin\|mcp\|skill>` | Integration mode | `plugin` |
| `--scope <workspace\|shared>` | Install scope for mcp/skill modes | `workspace` |
| `--workspace <path>` | OpenClaw workspace directory | Auto-detected |
| `--endpoint <url>` | AutoMem service endpoint | `$AUTOMEM_API_URL`, then `$AUTOMEM_ENDPOINT`, then `http://127.0.0.1:8001` |
| `--api-key <key>` | AutoMem API key | `$AUTOMEM_API_KEY`, then `$AUTOMEM_API_TOKEN` (or the saved key for this endpoint) |
| `--plugin-source <spec>` | npm spec or local path for plugin installs | The package's bundled `dist/openclaw-plugin-package` when present, otherwise `@verygoodplugins/mcp-automem` |
| `--name <name>` | Project name for memory tags | Auto-detected |
| `--dry-run` | Preview changes without modifying files | Off |
| `--quiet` | Suppress non-error output | Off |

The environment fallback for the key is paired with the endpoint. An exported key is used only when no endpoint is exported (`AUTOMEM_API_URL`, then `AUTOMEM_ENDPOINT`) or when the exported endpoint matches the one being installed, so the installer does not hand a key to a different server. When nothing else supplies a key, a key already stored in `openclaw.json` is reused on a re-run, again only for the same endpoint.

### What the installer does

**Plugin mode:**
1. Installs the package as an OpenClaw plugin
2. Configures `plugins.entries.automem` in `openclaw.json`
3. Archives old skill overrides that would shadow the plugin-shipped skill
4. Cleans up legacy `AGENTS.md` blocks from previous installs

**MCP mode:**
1. Installs the `automem` skill to `<workspace>/skills/automem/SKILL.md`
2. Creates `<workspace>/config/mcporter.json` with the `automem` server entry
3. Stores endpoint/API key in `skills.entries.automem` (secrets stay out of `mcporter.json`)

**Skill mode (legacy):**
1. Installs the curl-based `automem` skill to `<workspace>/skills/automem/SKILL.md`
2. Configures `skills.entries.automem`: the endpoint as `env.AUTOMEM_API_URL` (plus `env.AUTOMEM_DEFAULT_TAGS` when a default project tag resolves) and the API key as a top-level `apiKey`

### Workspace Detection

The installer searches for the workspace in this order:
1. `--workspace` flag (explicit)
2. `OPENCLAW_WORKSPACE` or `CLAWDBOT_WORKSPACE` environment variable
3. `~/.openclaw/openclaw.json` config file (reads `agents.defaults.workspace`)
4. Default paths: `~/.openclaw/workspace`, `~/clawd`, `~/.clawdbot/workspace`

---

## Plugin Configuration

In plugin mode, the installer writes to `~/.openclaw/openclaw.json` under `plugins.entries.automem`:

```json
{
  "plugins": {
    "entries": {
      "automem": {
        "enabled": true,
        "config": {
          "endpoint": "http://127.0.0.1:8001",
          "apiKey": "your-token-here",
          "autoRecall": true,
          "preferenceRecallLimit": 20,
          "contextRecallLimit": 30,
          "debugRecallLimit": 20,
          "contextRecallWindowDays": 90,
          "exposure": "dm-only",
          "defaultTags": ["my-project"]
        }
      }
    }
  }
}
```

### Config fields

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `endpoint` | string | — | Base URL for the AutoMem service (required) |
| `apiKey` | string | — | The server's `AUTOMEM_API_TOKEN`. Local servers need it too |
| `autoRecall` | boolean | `true` | Recall relevant memories before each agent turn |
| `preferenceRecallLimit` | integer | `20` | Max memories for the preference recall phase (1–50) |
| `contextRecallLimit` | integer | `30` | Max memories for the task-context recall phase (1–50) |
| `debugRecallLimit` | integer | `20` | Max memories for debug-context recall (1–50) |
| `contextRecallWindowDays` | integer | `90` | Lookback window in days for task-context recall (1–365) |
| `exposure` | string | `"dm-only"` | Auto-recall scope: `dm-only`, `all`, or `off` |
| `defaultTags` | string[] | `[]` | Merged with the tags each store or update call supplies and sent as that call's tags. On an update the merged list replaces the memory's tags, so when `defaultTags` is non-empty an update that passes no tags resets them to `defaultTags`. When unambiguous, also the project gate for first-turn task-context recall. See [Tags](#tags) |

:::note
`autoRecallLimit` (a single limit, 1–50) still works as a **legacy** fallback: if any of `preferenceRecallLimit`/`contextRecallLimit`/`debugRecallLimit` are unset, they fall back to `autoRecallLimit`, then to the defaults above. New configs should set the three granular limits directly rather than `autoRecallLimit`.
:::

### MCP/Skill configuration

In MCP and skill modes, the installer writes to `skills.entries.automem` instead:

```json
{
  "skills": {
    "entries": {
      "automem": {
        "enabled": true,
        "env": {
          "AUTOMEM_API_URL": "http://127.0.0.1:8001",
          "AUTOMEM_DEFAULT_TAGS": "my-project"
        },
        "apiKey": "your-token-here"
      }
    }
  }
}
```

:::note
A new entry keeps the API key in the top-level `apiKey` field, not in `env`. The installer relies on OpenClaw mapping that field into the skill's environment; the shipped skills declare `AUTOMEM_API_KEY` as their `primaryEnv`. With no key, `apiKey` is removed and `AUTOMEM_API_KEY` and `AUTOMEM_API_TOKEN` in `env` are set to empty strings, so a key exported in your shell is not passed through. An entry that already has `AUTOMEM_API_KEY` or `AUTOMEM_API_TOKEN` in `env` (including the blank values a keyless install writes) has that copy synced to `apiKey` on a re-run. `AUTOMEM_DEFAULT_TAGS` is added only when a default tag resolves (see [Tags](#tags)).
:::

:::note
The installer handles JSON5-style comments in OpenClaw config files (single-line `//`, block `/* */`, trailing commas) using a string-aware comment stripper that preserves URLs containing `//`.
:::

---

## Natural Language Mappings

In plugin and MCP modes, the skill maps natural language to typed AutoMem tools:

| User says | Tool called |
|-----------|-------------|
| "remember ..." or "store this" | `automem_store_memory` |
| "what do you know about ..." or "recall ..." | `automem_recall_memory` |
| "update memory ..." | `automem_update_memory` |
| "delete memory ..." | `automem_delete_memory` (recalls first if ambiguous) |
| "link these memories ..." | `automem_associate_memories` |
| "is memory healthy?" | `automem_check_health` |

Slash commands also work: `/automem remember ...`, `/automem recall ...`, `/automem update ...`, `/automem delete ...`.

---

## Memory Operations (Legacy Skill)

In legacy skill mode, the bot constructs curl commands directly:

**Store a memory:**

```bash
curl -s -X POST "$AUTOMEM_API_URL/memory" \
  -H "Content-Type: application/json" \
  ${AUTOMEM_API_KEY:+-H "Authorization: Bearer $AUTOMEM_API_KEY"} \
  -d '{
    "content": "Brief title. Context and details. Impact/outcome.",
    "tags": ["project-slug", "decision"],
    "importance": 0.7
  }'
```

Replace `project-slug` with your bare project tag (see [Tags](#tags)).

**Recall memories:**

```bash
curl -s \
  ${AUTOMEM_API_KEY:+-H "Authorization: Bearer $AUTOMEM_API_KEY"} \
  "$AUTOMEM_API_URL/recall?query=your+search+query&limit=5"
```

**Update a memory:**

```bash
curl -s -X PATCH "$AUTOMEM_API_URL/memory/MEMORY_ID" \
  -H "Content-Type: application/json" \
  ${AUTOMEM_API_KEY:+-H "Authorization: Bearer $AUTOMEM_API_KEY"} \
  -d '{"content":"Updated context."}'
```

**Delete a memory:**

```bash
curl -s -X DELETE "$AUTOMEM_API_URL/memory/MEMORY_ID" \
  ${AUTOMEM_API_KEY:+-H "Authorization: Bearer $AUTOMEM_API_KEY"}
```

---

## Behavioral Rules

### Session Start — Recall First

The skill (or plugin auto-recall hook) recalls at session start for:
- Questions about past decisions, preferences, or history
- Debugging or troubleshooting (search for similar past issues)
- Project planning or architecture discussions

Skip recall for:
- Simple greetings or small talk
- Questions answerable from general knowledge
- Direct file operations or commands

### Storage Importance Levels

| Category | Importance | Examples |
|----------|-----------|---------|
| Decisions | 0.9 | "Chose Railway over Fly.io for deployment. Reason: persistent volumes." |
| User corrections | 0.8 | "Human prefers dark mode themes. Corrected my light mode suggestion." |
| Bug fixes | 0.8 | "WhatsApp webhook failing. Root cause: expired token. Solution: auto-refresh." |
| Preferences | 0.7 | "Human likes terse responses, no fluff." |
| Patterns | 0.7 | "Use early returns for validation in all API routes." |
| Context | 0.5 | "Set up new Telegram channel for family group." |

### Tags

Tags are bare strings. The MCP and legacy skill templates say tags are a hard gate: use bare tags only and avoid platform tags like `openclaw`. The installer adds no `platform/` or `project/` tag.

The installer seeds at most one default tag from the project name: `--name`, otherwise detected from `package.json`, the git remote, or the directory name where you run the installer. The name becomes a slug: a leading `@scope/` is dropped, the rest is lowercased, each run of non-alphanumeric characters becomes `-`, leading and trailing `-` are trimmed, and the result is cut to 64 characters. If the slug is empty or is one of the ambiguous names `api`, `app`, `test`, or `video`, the installer writes no default tag (a value from an earlier install is left as is).

- **Plugin mode:** the slug is saved as `defaultTags` in `plugins.entries.automem.config` (see [Config fields](#config-fields)).
- **MCP and skill modes:** the slug is recorded as `AUTOMEM_DEFAULT_TAGS` in the skill entry's `env`. Both skill templates say default project tags are for stored memories, not for every recall.

### Memory Layers

OpenClaw uses four complementary memory layers:

| Layer | Storage | Purpose | Scope |
|-------|---------|---------|-------|
| Daily files (`memory/YYYY-MM-DD.md`) | Local filesystem | Raw session logs | Single workspace |
| `MEMORY.md` / workspace notes | Local filesystem | Curated local notes | Single workspace |
| `memory-core` | OpenClaw file memory tools | Fast file-backed retrieval | Single workspace |
| AutoMem | FalkorDB + Qdrant | Semantic graph memory | Cross-session, cross-platform |

`memory-core` is complementary — AutoMem does not replace it. Use `memory-core` for local file-backed notes and AutoMem for the semantic cross-session layer.

---

## Error Handling

- **If AutoMem is unavailable:** Continue normally — memory enhances but never blocks
- **Do not announce failures** to the human
- **Fall back** to file-based memory (`memory/` directory and `MEMORY.md`)
- Only check `/health` endpoint to diagnose persistent failures

---

## Troubleshooting

### Plugin not taking effect

1. Run `openclaw plugins list` — verify `automem` appears
2. Restart the OpenClaw gateway after installation
3. Check `~/.openclaw/openclaw.json` for `plugins.entries.automem`

### MCP tools missing

1. Run `mcporter list` — verify `automem` server appears
2. Check `<workspace>/config/mcporter.json` contains the `automem` server
3. Confirm `skills.entries.automem.env.AUTOMEM_API_URL` is set in `~/.openclaw/openclaw.json`

### Legacy skill not connecting

1. Verify endpoint: `curl "$AUTOMEM_API_URL/health"`
2. Check that the API key matches the server’s `AUTOMEM_API_TOKEN`, including for local Docker
3. Check firewall/VPN for Railway endpoints
4. Consider switching to `plugin` or `mcp` mode for a better experience

### Bot mentions "Memory Tools Disabled"

This refers to OpenClaw's built-in `memory-lancedb` plugin, **not** AutoMem. The AutoMem skill explicitly instructs the bot to ignore this message — AutoMem handles embeddings server-side. The client needs the AutoMem API key only.

### Quick verification commands

| Mode | Command |
|------|---------|
| Plugin | `openclaw plugins list` |
| MCP | `mcporter list` |
| Skill | `openclaw skills info automem` |

---

## Comparison with MCP Integrations

| Feature | Plugin | MCP | Skill (legacy) | MCP Platforms |
|---------|--------|-----|-----------------|---------------|
| Protocol | Native plugin HTTP | MCP over stdio | REST via curl | MCP over stdio |
| Setup | Single CLI command | CLI + mcporter | CLI only | CLI + config |
| Runtime deps | OpenClaw plugin system | Node.js + mcporter | bash + curl | Node.js |
| Auto-recall | Built-in hook | Skill rules | Skill rules | Platform-dependent |
| Error recovery | Plugin error handling | MCP error protocol | curl exit codes | MCP error protocol |
| Auth | Plugin config | Environment variables | HTTP Bearer token | Environment variables |
