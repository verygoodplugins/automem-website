---
title: Grok Build desktop app (formerly Cursor)
description: Connect Grok Build to AutoMem with the marketplace, guided installer or project files, and sync the remote plugin to Grok Bot.
sidebar:
  order: 2
---

[Cursor is now the Grok Build desktop app](https://grok.com/news/cursor-is-now-grok-build). The installer still uses `--clients cursor` for the desktop app and stores its files under `~/.cursor`. For the `grok` terminal command, see [Grok Build CLI](/docs/platforms/grok/#grok-build).

**Using Grok Bot too?** [Install **AutoMem (remote)** from the marketplace](#install-from-the-marketplace). That plugin syncs to Grok Bot automatically. You'll sign in separately in each app. Use just one installation method to avoid duplicate tools.

For a guided install, choose between two modes:

- **Plugin mode** (default via the guided installer) — copies the AutoMem plugin into `~/.cursor/plugins/local/automem`. Cursor's native plugin system bundles the MCP server, a Cursor-native `sessionStart` recall hook, and the always-on rule. The installer fills in the connection, so there is no `mcp.json` to edit.
- **Files mode** (via `npx @verygoodplugins/mcp-automem cursor`) — the classic three-component approach: MCP server config (`~/.cursor/mcp.json`), rule file (`.cursor/rules/automem.mdc`), and session-start hook (`.cursor/hooks/automem-session-start.mjs` + `.cursor/hooks.json`).

Memory storage remains model-judged in both modes — hooks never write memories themselves.

---

## Finish setup after the installer

### MCP bridge with OAuth

This needs `mcp-automem` 0.20.0 or later and a bridge with [OAuth turned on](/docs/getting-started/choose-your-connection/#turn-on-oauth).

1. In Grok Build, open **Customize → Automem → memory** and sign in. For the marketplace plugin, choose **AutoMem (remote)** under **Customize** instead. If you installed with `--cursor-mode files`, open **Settings → Tools & MCPs → memory** instead.
2. On the page that opens, choose **Read and write**, paste your [AutoMem API token](#find-your-api-token) and select **Connect**. With **Read only**, Cursor can't store memories.
3. Open a new Agent chat and ask: "What do you remember about me?" Approve the `memory` server if Cursor asks.

It works when Cursor calls `recall_memory` without an authentication error. An empty answer is fine on a new server.

No sign-in there? Cursor is probably running another copy of AutoMem:

- **A marketplace copy:** see [If you also have a marketplace copy](#if-you-also-have-a-marketplace-copy).
- **Claude Code's `automem` plugin:** Cursor loads it instead of the installer's copy, and it doesn't use the bridge. Turn it off with `claude plugin disable automem@verygoodplugins-mcp-automem --scope user`, reload the Cursor window and sign in. That also takes AutoMem out of Claude Code, unless you [connect it to the bridge](/docs/platforms/claude-code/#mcp-bridge-the-automem-remote-plugin) as well.

To move from a local connection to a bridge, run the installer again:

```bash
npx @verygoodplugins/mcp-automem@latest install --target existing \
  --clients cursor --mcp-url https://your-mcp-bridge.up.railway.app/mcp
```

### Local connection

The installer has saved your API URL and API key, so there is nothing to fill in or sign in to. Open a new Agent chat and ask the same question. To change the URL or key, run the installer again.

If memory calls are refused or go to `http://127.0.0.1:8001`, Cursor may be loading an older `automem` plugin from Claude Code. Update it, then reload the Cursor window:

```bash
claude plugin update automem@verygoodplugins-mcp-automem --scope user
```

Cursor needs version 0.20.0 or later of that plugin.

### Find your API token

It is the `AUTOMEM_API_TOKEN` of your AutoMem server. The sign-in page and the **API key** field both take this value.

- **Railway:** open the `automem` service, then **Variables**.
- **Docker, set up by the installer:** look in `~/.automem/server/.env`.
- **Downloaded Compose file:** use the key you set in `.env` beside `compose.yaml`. Only the source checkout defaults to `test-token`.
- **InstaPods:** it is the key in the email you got.

Never put the token in a URL. If you don't know which connection you have, see [Choose Your Connection](/docs/getting-started/choose-your-connection/).

### If you also have a marketplace copy

In **Customize**, the installer's copy has the **Local** tag and no **Configure** button. The installer can detect a downloaded marketplace copy, but it can't tell whether it's active or remove it for you.

**To keep the installer's copy,** remove the marketplace entry without the **Local** tag. With an MCP bridge, then [sign in](#mcp-bridge-with-oauth).

**To keep the marketplace copy:**

1. Select **Configure** and fill in [its form](#the-plugins-form) first. A blank **AutoMem** form can use the installer's saved local connection, which goes away in the next step.
2. Disable the Local copy in **Customize**. With both copies enabled, the marketplace **AutoMem** can take precedence over the installer's copy. **AutoMem (remote)** can run alongside it and duplicate every tool.
3. For **AutoMem (remote)** with OAuth, [sign in](#mcp-bridge-with-oauth).
4. Open a new Agent chat and ask the question again.

### The plugin's form

Each marketplace plugin has its own form. Choose one plugin and fill in its two fields.

| Plugin | Field | What to enter |
|---|---|---|
| **AutoMem (remote)** | **Remote MCP URL (required)** | `https://your-mcp-bridge.up.railway.app/mcp`, with your own bridge's address |
| | **API token (leave blank for OAuth)** | Leave it empty to sign in with OAuth. Fill it only for a bridge without OAuth sign-in |
| **AutoMem** | **AutoMem API URL** | `http://127.0.0.1:8001` for local Docker, or your server's address without `/mcp` |
| | **AutoMem API key** | Your [API token](#find-your-api-token) |

If the catalog lists only one plugin, or a single form has both URL fields, refresh the marketplace. Removing and adding it again can erase saved settings, so have your URL and key ready first.

---

## Installation

### Install from the marketplace

1. Open **Settings → Customize → Browse Marketplace** in Grok Build. If AutoMem is missing, use **Add Marketplace** to open **Import Marketplace**. Set **Repository** to `https://github.com/verygoodplugins/mcp-automem` and **Scope** to **User**. Use the full URL. The short GitHub name can give an `[invalid_argument]` error.
   <img src="/img/docs/grok-build-marketplace.png" width="1200" height="214" loading="lazy" alt="AutoMem and AutoMem (remote) side by side in Grok Build. The remote plugin on the right is already connected." />

2. Choose **AutoMem (remote)** for an [MCP bridge with OAuth](/docs/getting-started/choose-your-connection/#turn-on-oauth). Open **Configure**. Fill in **Remote MCP URL** with your bridge's HTTPS address ending in `/mcp`, even if the form calls it optional. Leave **Remote MCP token** (or **API token**) empty and click **Save**.
   <img src="/img/docs/grok-build-remote.png" width="560" height="400" loading="lazy" alt="AutoMem (remote) configuration with https://memory.example.com/mcp entered and the token field empty for OAuth" />

3. Under **Customize → AutoMem (remote) → memory**, sign in. On your bridge’s page, choose **Read and write** if you want to save memories. Enter your [API token](#find-your-api-token) and select **Connect**.
4. Ask a new Agent chat to recall a memory. If you also use Grok Bot, [sign in to the synced plugin there](/docs/platforms/grok/#sign-in-to-the-synced-plugin).

For local Docker or a hosted API without a bridge, choose **AutoMem** instead and enter the [API URL and key](#the-plugins-form). Skip the OAuth steps. Neither marketplace plugin needs a second install from the terminal.

### Method 1: Guided Installer — Plugin Mode (Recommended)

The guided installer defaults to `--cursor-mode plugin`, which copies the bundled AutoMem plugin into `~/.cursor/plugins/local/automem`:

```bash
npx @verygoodplugins/mcp-automem install
```

Answer **Yes** when it asks to install the Cursor plugin. If it doesn't find Cursor, answer **y** to "Connect any other AI tools too?" and pick **Grok Build desktop app (formerly Cursor)** from the list. If it finds no tools at all, the list comes up by itself. The installer copies the plugin (MCP server, Cursor-native `sessionStart` recall hook, and always-on rule) from `plugins/automem/`. To update this copy, run `npx @verygoodplugins/mcp-automem@latest install` again. The installer refuses to replace a symlink at that path, or a directory there that is not the AutoMem plugin.

The installer also saves your connection in the plugin. What is left to do is in [Finish setup after the installer](#finish-setup-after-the-installer).

With full access, Cursor gets all six tools, `delete_memory` included. The plugin asks Cursor to leave `delete_memory` out, but Cursor 3.36.4 lists and enables it anyway. Switch it off in Cursor if you don't want the model to use it.

:::note[Avoiding double-registration]
If the installer finds a file-mode install alongside the plugin (an AutoMem entry in `~/.cursor/mcp.json` or the marked `.cursor/rules/automem.mdc`), it offers to remove the file install to avoid loading AutoMem twice. For a local connection, `--yes` warns instead. When switching to or from a bridge, `--yes` can remove the other installer-managed setup. It flags changed project files for manual cleanup. Remove a project-level `.cursor/mcp.json` AutoMem entry by hand — no installer writes it.
:::

### Method 2: Guided Installer — Files Mode

Pass `--cursor-mode files` to use the classic file-based approach instead:

```bash
npx @verygoodplugins/mcp-automem install --cursor-mode files
```

This writes the same files as the standalone `cursor` command (see below). If the AutoMem plugin is already installed, an interactive run offers to remove it; a local-only `--yes` run leaves it and warns.

### Method 3: Standalone CLI Installer — Files Mode

The `cursor` command installs all three file-mode components directly for the current project:

```bash
# Install with auto-detected project name
npx @verygoodplugins/mcp-automem cursor

# Specify project name manually
npx @verygoodplugins/mcp-automem cursor --name my-project

# Preview changes without writing
npx @verygoodplugins/mcp-automem cursor --dry-run

# Skip interactive prompts (for CI)
npx @verygoodplugins/mcp-automem cursor --yes
```

**CLI options:**

| Flag | Description | Default |
|------|-------------|---------|
| `--name <project>` | Project name for memory tags | Auto-detected from `package.json`, git remote, or directory name |
| `--dir <path>` | Custom target directory for the rule file | `.cursor/rules` |
| `--endpoint <url>` | AutoMem service URL | From env, existing config, or default local URL |
| `--api-key <key>` | AutoMem API key | From env or existing config |
| `--dry-run` | Preview changes without writing files | Off |
| `--yes` / `-y` | Skip interactive prompts | Off |
| `--quiet` | Suppress output | Off |

The installer:
1. Detects project name from `package.json`, git remote, or directory name
2. Checks version of any existing `.mdc` file and prompts for update if a newer version is available
3. Detects your MCP server name from `~/.cursor/mcp.json` (looks for `memory`, `automem`, or any server with AutoMem signatures) and uses `memory` when it finds none
4. Generates `.cursor/rules/automem.mdc` with your project name and correct tool prefix
5. Generates `.cursor/hooks/automem-session-start.mjs` with the two-phase recall context for this project
6. Writes `.cursor/hooks.json` to register the `automem-session-start.mjs` script as a Cursor `sessionStart` hook
7. Writes or updates `~/.cursor/mcp.json` with the AutoMem server entry (`AUTOMEM_API_URL`, `AUTOMEM_API_KEY`; file is created with `600` permissions to protect credentials)
8. Creates a `.bak` backup before overwriting any existing file

If it finds an unrelated server entry under the AutoMem server name in `~/.cursor/mcp.json`, the installer refuses and prompts you to rename that server first.

### Method 4: One-Click Deeplink (MCP server only)

Use Cursor's deeplink URL scheme to install the MCP server in one click:

```
cursor://anysphere.cursor-deeplink/mcp/install?name=memory&config=eyJ...
```

The link uses the default local URL and empty key fields. Set `AUTOMEM_API_KEY` in the [MCP configuration](#mcp-server-configuration) before using it. Never put a real key in a deeplink. Find the current deeplink in the [AutoMem README](https://github.com/verygoodplugins/mcp-automem).

:::note
The deeplink only configures `~/.cursor/mcp.json`. You still need to run the CLI installer (Methods 2–3) to add the `.mdc` rule file and session-start hook.
:::

---

## MCP Server Configuration

Manually edit or create `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "memory": {
      "command": "npx",
      "args": ["-y", "@verygoodplugins/mcp-automem"],
      "env": {
        "AUTOMEM_API_URL": "http://127.0.0.1:8001",
        "AUTOMEM_API_KEY": "your-token-here"
      }
    }
  }
}
```

For local development with the source checkout’s Docker Compose defaults (the token is `test-token` unless you set `AUTOMEM_API_TOKEN`):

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

### Tool Naming Convention

Cursor exposes MCP tools with underscore-delimited prefixes: `mcp_<server>_<tool>`. The server name is sanitized — hyphens become underscores.

| Server name in config | Tool prefix | Example tool |
|----------------------|-------------|-------------|
| `memory` | `mcp_memory_` | `mcp_memory_recall_memory` |
| `auto-mem` | `mcp_auto_mem_` | `mcp_auto_mem_recall_memory` |

The CLI installer detects the server name and generates the `.mdc` file with the matching prefix. When it builds the prefix, it replaces every character other than an ASCII letter, digit, or underscore with an underscore. If it finds no AutoMem server in `~/.cursor/mcp.json`, it falls back to the server name `memory`, so the rules use `mcp_memory_*` tool names by default.

---

## Rule File Structure

In files mode, `.cursor/rules/automem.mdc` is created with `alwaysApply: true` so Cursor applies the rules to all conversations in the project.

### Two-Phase Recall and Three Storage Triggers

The rule file prescribes two recalls at the start of a session, followed by three mid-conversation storage triggers. It has no end-of-conversation summary step.

**Session start: two recalls, issued in parallel**

Preferences and task context are independent recalls, so the rule file has Cursor issue both in a single message. The defaults are `limit: 20` for preferences, `limit: 30` for task context, and a 90-day task window.

1. **Preferences**: `tags: ["preference"]`, `limit: 20`, `sort: "updated_desc"`
2. **Task context**: one semantic query built from the proper nouns, product names, people, tools, and specific topics in the user's message, gated on the project tag unless the name collides with a common topic word (see Tagging Conventions), with `time_query: "last 90 days"` and `limit: 30`. The optional `language` and `active_path` parameters boost results and do not gate them.

Skip the task-context recall for pure syntax questions, trivial edits, one-off calculations, direct factual queries about current files, and casual openings.

Debug recall is separate and runs only when Cursor is investigating a concrete symptom: the error message or symptom as the query, `limit: 20`, and no tag gate, because bugfix and solution tagging is incomplete and a hard gate hides fixes stored elsewhere in the corpus. The rule file also says not to re-recall mid-conversation unless the topic shifts, a new proper noun enters, or debugging starts.

When the task-context recall misses:
- **Too broad** — add a tag gate (a stable category or the unambiguous project slug) and tighten the query to the real nouns
- **Empty** — drop the time window first, then broaden the query
- **Sparse under a tag gate** — drop the gate and rely on the semantic query alone, since older memories can use `project/<slug>` prefixes
- **Need graph traversal** — use `expand_relations: true`, adding `expand_respect_tags: true` only when traversal must stay inside the tag gate

**During the conversation: three storage triggers**

The rule file stores only durable decisions, corrections, explicit preferences, bug-fix root causes, and articulated reusable patterns. Its mid-conversation triggers are these three, and only these three:

| Trigger | Store as | Importance | Then associate with |
|---------|----------|-----------|---------------------|
| User correction or override ("actually", "no, I prefer", "stop doing X") | `Preference`, tag `correction`, confidence 0.95 | 0.9 | The prior memory, via `INVALIDATED_BY` |
| Decision stabilizes after at least one round of discussion ("let's go with X", "ship it") | `Decision` | 0.85–0.9 | Alternatives that came up, via `PREFERS_OVER` |
| Pattern the user articulated, not one inferred ("I always do X", "every time") | `Pattern` | 0.8 | Concrete examples, via `EXEMPLIFIES` |

A bug-fix root cause is stored as an `Insight` (importance 0.75, confidence 0.85) tagged `bugfix` and `solution`, then associated with the bug report through `LEADS_TO`.

Every store follows the same four steps:
1. Recall related memories (`limit: 5`)
2. Store the memory
3. Recall a distinctive phrase from the content to verify it was saved, and retry the store once if it is missing, because `store_memory` can silently fail
4. Associate it with the related memory from step 1 when one exists

**No end-of-conversation summary**

The rule file's storage discipline says never to store session summaries, progress reports, confirmations, speculative context, or attentiveness notes, and never to store secrets, credentials, tokens, or PII. It has no wrap-up step at the end of the conversation.

---

## Available MCP Tools

All six AutoMem tools are available via the `mcp_memory_*` prefix (assuming server named `memory`):

**`store_memory`** — Save memories with structured metadata
- `content` (required): 150–300 char target, 500 max (auto-summarized), 2000 hard limit
- `type` (optional): Decision, Pattern, Insight, Preference, Style, Habit, Context
- `confidence` (optional): 0.0–1.0 (default 0.9 if type provided)
- `tags` (optional): Array for categorization
- `importance` (optional): 0.0–1.0 (default 0.5)
- `t_valid` / `t_invalid` (optional): ISO 8601 timestamps for when the memory becomes valid and when it expires (single-memory mode only)
- `metadata` (optional): Custom structured data

**`recall_memory`** — Hybrid search
- Basic: `query`, `queries`, `tags`, `limit`
- Ordering: `sort` (`score`, `time_desc`, `time_asc`, `updated_desc`, or `updated_asc`; use `time_*` for chronological recaps)
- Time filters: `time_query`, `start`, `end`
- Tag matching: `tag_mode` (any/all), `tag_match` (exact/prefix)
- Graph expansion: `expand_entities`, `expand_relations`, `auto_decompose`
- Expansion filters: `expand_min_importance`, `expand_min_strength` (v0.8.0+)
- Expansion scope: `expand_respect_tags` (ranked mode only). When true, graph and entity expansion stays within the original tag scope; when false, expansion may include related context outside the tags
- Context hints: `language`, `active_path`, `context_types`, `priority_ids`

**`associate_memories`** — Create typed relationships between memories
- 11 authorable types: `RELATES_TO`, `LEADS_TO`, `EVOLVED_INTO`, `DERIVED_FROM`, `EXEMPLIFIES`, `CONTRADICTS`, `REINFORCES`, `INVALIDATED_BY`, `OCCURRED_BEFORE`, `PART_OF`, `PREFERS_OVER`
- Recall results may also surface system-generated `SIMILAR_TO`, `PRECEDED_BY`, and `DISCOVERED` relations, but those are not valid inputs to `associate_memories`
- `strength`: 0.0–1.0 association weight

**`update_memory`** — Modify existing memory fields

**`delete_memory`** — Remove memory by ID

**`check_database_health`** — Verify FalkorDB and Qdrant connections

---

## Tagging Conventions

Use bare tags only. The rule file says to use `automem`, not `project/automem`, and to avoid `lang/` prefixes, platform tags (so no `cursor` tag), and date-stamped tags (so no `YYYY-MM`). `entity:*:*` tags are injected by the server.

The rule file treats tags as a hard gate on recall: memories without a matching tag are excluded before scoring. It therefore gates on stable categories and the project name rather than guessed topic tags.

**Project-specific memories** (code, architecture, decisions):
1. **Category tag**: a stable category such as `preference`, `bugfix`, `solution`, or `correction`
2. **Project tag**: your project name (`{{PROJECT_NAME}}` in the rule template), detected from `package.json`, the git remote, or the directory name, or set with `--name`
3. **Language tag**: for example `typescript` or `python`

```json
["decision", "my-app", "typescript"]
```

**Cross-project memories** (preferences, style): the session-start preferences recall is gated on `preference` alone and is not scoped to a project, so the most recently updated `preference`-tagged memories (up to 20) surface in any project.

Notes on the rule file's recall behavior:
- When the project name collides with a common topic word (`api`, `app`, `test`, `video`), the rule file drops the project tag gate on recall and relies on the semantic query alone
- A language tag is not a gate: at recall time the rule file passes the language as the optional `language` parameter, which boosts results and does not gate them
- For facts with a shelf life, set `t_valid` and `t_invalid` instead of encoding a date in a tag

---

## Content Size Governance

| Limit | Size | Behavior |
|-------|------|---------|
| Target | 150–300 chars | Optimal for embedding quality |
| Soft limit | 500 chars | Auto-summarized by backend (requires `OPENAI_API_KEY`) |
| Hard limit | 2000 chars | Rejected by MCP server |

**Format:** `"Brief title. Context and details. Impact/outcome."`

If more detail is needed:
- Split into multiple atomic memories
- Use `metadata` for structured data (files, error signatures)
- Create associations between related memories

---

## Global User Rules (Optional)

For memory-first behavior across **all** Cursor projects, add rules to **Cursor Settings > General > Rules for AI** instead of per-project `.mdc` files.

:::note
Keep global rules thin and cross-project. Use them for a short memory policy baseline only; put operational behavior, tagging conventions, and tool usage patterns in the project-level `.cursor/rules/automem.mdc` file installed by `npx @verygoodplugins/mcp-automem cursor`.
:::

---

## Error Handling

The rule file prescribes graceful degradation:
- **Recall fails or empty** — Continue without historical context. Do not announce failure.
- **Store fails** — Complete the task normally. Memory is an enhancement, not a requirement.
- **Service unavailable** — Focus on solving the immediate problem.

---

## Troubleshooting

### Tools not available in Cursor

In plugin mode, check [the connection in Customize](#finish-setup-after-the-installer) first. The checks below apply to **files mode**.

1. Check that `~/.cursor/mcp.json` exists and is valid JSON
2. Restart Cursor after editing `mcp.json`
3. Verify the server name in `mcp.json` matches the prefix in `.cursor/rules/automem.mdc`
4. Run `npx @verygoodplugins/mcp-automem cursor` again to regenerate the rule file with the detected server name

### Rule file not updating

The installer creates a backup at `automem.mdc.bak` before overwriting. If you need to force update:

```bash
npx @verygoodplugins/mcp-automem cursor --yes
```

### Memory not recalling project context

Ensure memories are tagged with the project name. Check by running a recall query in Cursor:
```
Recall memories tagged with [your-project-name]
```

If empty, memories may have been stored without the project tag. Update the `.mdc` rule file to use the correct project name and re-run the installer.
