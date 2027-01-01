---
title: Claude Code
description: MCP config and hooks for memory in Claude Code.
sidebar:
  order: 3
---

Claude Code integration provides persistent memory through a direct MCP connection plus instruction-based memory rules. Hooks prompt recall at session start and observe `store_memory` calls; durable facts are stored by the model per the shared memory policy, not by mechanical capture hooks. CLAUDE.md rules guide when and how to use the memory tools.

:::tip[Plugin is the recommended path again]
The v0.14 deprecation of the Claude Code **plugin** was **reversed** in June 2026 — the plugin is once again the recommended install path (enable-time config prompts, marketplace updates, atomic uninstall). The `npx @verygoodplugins/mcp-automem claude-code` CLI installer is the supported **settings-level** alternative and the migration/cleanup path for older installs. Nothing is scheduled for removal. See the upstream [DEPRECATION.md](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/DEPRECATION.md).
:::

**Two installation paths:**
1. **Plugin installation** (recommended) — native Claude Code plugin via `/plugin marketplace add` + `/plugin install`
2. **CLI installation** (settings-level alternative) — `npx @verygoodplugins/mcp-automem claude-code`

From a terminal, `npx @verygoodplugins/mcp-automem install` (or `curl -fsSL get.automem.ai | sh`) is the guided installer on current npm. When you select Claude Code, it installs the plugin above. To write `~/.claude` directly instead, add `--claude-code-mode settings`. `setup` is an alias of `install`. The `claude-code` command is the settings-level writer, not a second guided installer.

---

## Finish setup after the installer

### MCP bridge with OAuth

This needs `mcp-automem` 0.20.0 or later and a bridge with [OAuth turned on](/docs/getting-started/choose-your-connection/#turn-on-oauth).

1. Sign in from a terminal:

   ```bash
   claude mcp login plugin:automem-remote:memory
   ```

   If you installed with `--claude-code-mode settings`, run `claude mcp login memory` instead. You can also sign in inside Claude Code: open `/mcp` and choose `memory`.
2. On the page that opens, choose **Read and write**, paste your [AutoMem API token](#find-your-api-token) and select **Connect**. With **Read only**, Claude Code can't store memories.

   <img src="/img/docs/mcp-bridge-sign-in.png" width="460" height="582" alt="The Connect to AutoMem page for Claude Code, with a field for the AutoMem API token, Read and write selected, and a Connect button" />
3. Restart Claude Code and ask: "What do you remember about me?"

It works when Claude Code calls `recall_memory` without an authentication error. An empty answer is fine on a new server.

**Also want memory in Claude on the web or your phone?** After an OAuth install, `mcp-automem` 0.21.0 or later can offer a link to [add the Claude connector](/docs/platforms/claude-web/#connect-claudeai-web). It fills in the name and public HTTPS bridge URL. Sign in there separately. The installer skips the link if it detects an existing connector for that bridge, or if the bridge's address is a local name or an IP address.

To move from a local connection to a bridge, run the installer again:

```bash
npx @verygoodplugins/mcp-automem@latest install --target existing \
  --clients claude-code --mcp-url https://your-mcp-bridge.up.railway.app/mcp
```

It checks the bridge, shows what it will change, and waits for your yes:

<video controls muted playsinline preload="none" width="1200" height="740" style="width: 100%; height: auto" poster="/img/docs/installer-remote-still.png" src="/img/docs/installer-remote.mp4" aria-label="Recording of the installer. It checks the MCP bridge, lists one stage that installs the automem-remote plugin with OAuth sign-in, and asks whether to apply the plan"></video>

### Local connection

**Plugin:** the installer has saved your API URL and API key, so there is no sign-in. Restart Claude Code and ask the same question. To change them, run `/plugin configure automem@verygoodplugins-mcp-automem` in Claude Code.

Before `mcp-automem` 0.20.0, the plugin doesn't get the token. Run that command first and enter your [API token](#find-your-api-token) as the API key.

**Settings mode:** if the installer says "Add MCP server to ~/.claude.json", add [this `memory` entry](#step-1-add-the-mcp-server-to-claudejson) with your own API URL and [API token](#find-your-api-token). Then restart Claude Code and ask the question.

### Find your API token

It is the `AUTOMEM_API_TOKEN` of your AutoMem server. The sign-in page and the **API key** field both take this value.

- **Railway:** open the `automem` service, then **Variables**.
- **Docker, set up by the installer:** look in `~/.automem/server/.env`.
- **Downloaded Compose file:** use the key you set in `.env` beside `compose.yaml`. Only the source checkout defaults to `test-token`.
- **InstaPods:** it is the key in the email you got.

Never put the token in a URL. If you don't know which connection you have, see [Choose Your Connection](/docs/getting-started/choose-your-connection/).

---

## Installation

### Method 1: Plugin Installation (Recommended)

Start `claude` in a terminal and enter these in that session:

```text
/plugin marketplace add verygoodplugins/mcp-automem
/plugin install automem@verygoodplugins-mcp-automem
```

At the normal shell prompt they fail with `no such file or directory: /plugin`. To stay in the shell, use the guided installer, `npx @verygoodplugins/mcp-automem@latest install`, which installs the plugin and saves your URL and API key. Or run the same two steps by hand:

```bash
claude plugin marketplace add verygoodplugins/mcp-automem
claude plugin install automem@verygoodplugins-mcp-automem
```

The `claude plugin` commands don't ask for your URL and key. Enter them with `/plugin configure automem@verygoodplugins-mcp-automem` in a `claude` session.

**Using Claude Code in the Claude desktop app?** Install the plugin from a terminal in one of these ways, then start a new session in the app. Its local sessions read the same settings, so the plugin loads there too. All of these ways need the `claude` command. If your terminal can't find it, [install Claude Code](https://code.claude.com/docs/en/setup) first. For chats in Claude Desktop, see [Claude Desktop](/docs/platforms/claude-desktop/) instead.

This installs the plugin to `~/.claude/plugins/automem@marketplace-name/` with the following structure:

```
~/.claude/plugins/automem@marketplace-name/
├── .claude-plugin/
│   └── plugin.json          # Plugin metadata
├── .mcp.json                # MCP server configuration
├── commands/
│   ├── memory-health.md
│   ├── memory-recall.md
│   └── memory-store.md
├── hooks/
│   └── hooks.json           # SessionStart + PostToolUse hook config
├── scripts/
│   ├── session-start.sh     # Session initialization script
│   ├── stop-nudge.sh        # Stop nudge script (not registered by hooks.json)
│   └── track-store.sh       # PostToolUse store tracker
└── skills/
    └── memory-management/
        ├── SKILL.md
        └── patterns.md
```

The plugin registers three slash commands and configures the MCP server automatically. Its `hooks.json` registers two hooks: SessionStart (the recall prompt) and PostToolUse (tracks `store_memory` calls). `stop-nudge.sh` ships with the plugin, but `hooks.json` does not register a Stop hook.

:::note
The plugin bundles the MCP server, hooks, and skill. Prefer to manage `~/.claude/settings.json` yourself? Use the CLI installer in Method 2. To move an existing settings-level install onto the plugin, see the [migration guide](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/DEPRECATION.md).
:::

### Update the plugin

Claude Code leaves auto-update off for marketplaces like ours, so the plugin stays on the version you installed. To turn it on, run `/plugin` in Claude Code, open the **Marketplaces** tab, select `verygoodplugins-mcp-automem` and turn on auto-update. **Update marketplace** in the same menu updates the plugin once.

![The Marketplaces tab of /plugin with verygoodplugins-mcp-automem open. Its menu offers "Turn off auto-update", and the line below says auto-update is on](/img/docs/claude-code-auto-update.png)

When it is on, the menu offers **Turn off auto-update**, as above.

To update once from a terminal:

```bash
claude plugin marketplace update verygoodplugins-mcp-automem
claude plugin update automem@verygoodplugins-mcp-automem
```

For the remote plugin, put `automem-remote` in the second command. A session that is already open keeps the old version until you run `/reload-plugins`.

### MCP bridge: the `automem-remote` plugin

`automem` runs a local server. `automem-remote` has the same hooks, skill and commands, but connects to your [MCP bridge](/docs/architecture/mcp-bridge/). It needs `mcp-automem` 0.20.0 or later. The installer sets it up when you pass `--mcp-url`. By hand:

1. In a `claude` session, not at the shell prompt, run:

   ```text
   /plugin marketplace add verygoodplugins/mcp-automem
   /plugin install automem-remote@verygoodplugins-mcp-automem
   ```

2. Enter `https://your-mcp-bridge.up.railway.app/mcp` as **Remote MCP URL**, with your own bridge's address. Leave **Remote MCP token** empty to sign in with OAuth.
3. If you have the local plugin, turn it off. With both on, every memory tool appears twice.

   ```bash
   claude plugin disable automem@verygoodplugins-mcp-automem
   ```

4. [Sign in](#mcp-bridge-with-oauth).

### Already have the Claude.ai connector?

A [custom connector](/docs/platforms/claude-web/) you added on Claude.ai loads in Claude Code too, when you're signed in there with the same Claude account. It doesn't load when Claude Code runs on an API key or a provider such as Amazon Bedrock.

The connector brings the memory tools and nothing else. The hooks, skill and commands come from a plugin, and which one you pick decides whether the tools double up:

- **`automem-remote` with the same bridge URL:** a terminal session uses the plugin's server and hides the connector. `claude -p`, the Agent SDK and VS Code use the connector instead, so one signed in as **Read only** can't store memories there. Claude's docs don't cover the desktop app's Code tab, so you may see both there.
- **The local `automem` plugin:** to Claude Code this is a different server, so every memory tool appears twice. Switch to `automem-remote` to keep one connection, or turn the connector off.

To turn the connector off in a terminal session, use `/mcp`, which covers the current project only. In the desktop app, click **Customize** or **Plugins** in the sidebar and open **Connectors**. Disconnecting it there affects Claude on the web and your phone too, because the connector belongs to your account.

No connector yet? [Add one from the terminal](/docs/platforms/claude-web/#add-it-from-claude-code) and it works in Claude Desktop and on your phone as well.

### Method 2: CLI Installation (settings-level alternative)

#### Step 1: Add the MCP server to `~/.claude.json`

This entry is for a local connection. Replace the URL and key with your own, and keep any other servers in the file. For an MCP bridge, skip it and run the installer with `--claude-code-mode settings` and `--mcp-url`, which adds the server for you.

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

#### Step 2: Install hooks and merge settings

Run the CLI installer to install hook scripts and merge permissions:

```bash
# Default: SessionStart recall + PostToolUse store tracking (silent session end)
npx @verygoodplugins/mcp-automem claude-code

# Opt in to the visible Stop storage nudge at session end
npx @verygoodplugins/mcp-automem claude-code --profile nudged
```

This installs the following hook scripts into `~/.claude/hooks/`:

- `automem-session-start.sh` — recalls context at session start
- `automem-track-store.sh` — observes `store_memory` calls (PostToolUse)
- `automem-stop-nudge.sh` — optional LLM-judged storage nudge (registered only with `--profile nudged`)

Re-running the installer removes retired hooks from older installs (`capture-*.sh`, `session-memory.sh`, queue machinery, and their support files).

It also merges the following into `permissions.allow` (assuming server named `"memory"`):

```json
{
  "permissions": {
    "allow": [
      "mcp__memory__store_memory",
      "mcp__memory__recall_memory",
      "mcp__memory__associate_memories",
      "mcp__memory__update_memory",
      "mcp__memory__delete_memory",
      "mcp__memory__check_database_health"
    ]
  }
}
```

These settings-level permissions include deletion for a local server named `memory`. Remove the `delete_memory` line from the allow list if you want Claude to ask first. The guided plugin setup leaves deletion out of its automatic approvals.

#### Step 3: Add memory rules to CLAUDE.md

Append the memory rules template to `~/.claude/CLAUDE.md`:

```bash
# The CLI installer prints the rules — append them manually, or:
npx @verygoodplugins/mcp-automem claude-code
# Then follow the instructions to append to ~/.claude/CLAUDE.md
```

#### Step 4: Restart Claude Code

```bash
claude  # Restart to pick up new MCP server and permissions
```

---

## Tool Naming

The server name in `~/.claude.json` determines the tool prefix format: `mcp__<server_name>__<tool_name>`.

With server named `"memory"`:
- `mcp__memory__store_memory`
- `mcp__memory__recall_memory`
- `mcp__memory__associate_memories`
- `mcp__memory__update_memory`
- `mcp__memory__delete_memory`
- `mcp__memory__check_database_health`

Plugin installations may use a different server name (e.g., `plugin_automem_memory`). Use Claude Code's tool list as the source of truth for exact names, then update the `CLAUDE.md` rules to match.

---

## Memory Rules System

The `~/.claude/CLAUDE.md` file instructs Claude when and how to use memory tools. The rules define a two-phase recall strategy:

### Two-Phase Recall at Session Start

**Phase 1 — Tag-only preference recall:**
```
recall_memory({
  tags: ["preference"],
  limit: 20,
  sort: "updated_desc"
})
```
Preferences are stable knowledge that doesn't expire. The call has no query and no time filter, so it returns clean results without semantic noise, and `sort: "updated_desc"` puts the freshest preferences first.

**Phase 2 — Semantic + time-limited recent work:**
```
recall_memory({
  query: "<proper nouns, specific tools, exact topics from the user's message>",
  tags: ["<project-slug>"],
  time_query: "last 90 days",
  limit: 30
})
```
Recent work is dynamic and time-sensitive. Semantic search finds relevant context even with different terminology. Build the one `query` from the specific things the user named, and gate with the working-directory project slug only when it is unambiguous. Drop the `tags` line when the slug collides with a common topic word such as `video` or `test`.

:::tip
The two recalls are independent, so issue them in parallel in a single message. Keep them as separate calls: Phase 1 is tag-only with no query or time filter, and Phase 2 is one semantic query. Use `queries[]` with `auto_decompose` only for genuinely multi-topic questions.
:::

### Storage Patterns by Type

| Type | Importance | Use Case | Example |
|------|-----------|---------|---------|
| `Preference` | 0.9 | User preferences, explicit choices | "User prefers early returns over nested conditionals" |
| `Decision` | 0.9 | Architectural decisions, library choices | "Chose Redis for caching due to performance needs" |
| `Insight` | 0.8 | Bug root causes, key learnings | "Auth failing on null input. Root: missing validation" |
| `Pattern` | 0.8 | Reusable approaches, best practices | "Using early returns for validation in all API routes" |
| `Style` | 0.7 | Code style, formatting preferences | "Using 2-space indents with Prettier, enforced via pre-commit" |
| `Context` | 0.5–0.7 | General information, feature notes | "Added JWT auth with refresh token rotation" |
| `Habit` | 0.6 | Regular workflows, behaviors | "Run tests before committing" |

### Content Size Governance

| Limit | Action | Purpose |
|-------|--------|---------|
| Target: 150–300 chars | None | Optimal for embedding quality |
| Soft limit: 500 chars | Auto-summarize (backend) | Prevent degradation |
| Hard limit: 2000 chars | Reject immediately | Database protection |

**Format guideline:** `"Brief title. Context and details. Impact/outcome."`

If more detail is needed: split into multiple atomic memories, use `metadata` for structured data, create associations between related memories.

### Relationship Types (14 types)

| Type | Use Case |
|------|---------|
| `LEADS_TO` | Bug → Solution, Problem → Fix |
| `REINFORCES` | Supporting evidence, validation |
| `CONTRADICTS` | Conflicting approaches, alternatives |
| `EVOLVED_INTO` | Knowledge progression, iterations |
| `INVALIDATED_BY` | Outdated info → current approach |
| `DERIVED_FROM` | Source relationships, origins |
| `RELATES_TO` | General connections |
| `PREFERS_OVER` | User/team preferences |
| `EXEMPLIFIES` | Pattern examples |
| `OCCURRED_BEFORE` | Temporal sequence |
| `PART_OF` | Hierarchical structure |
| `SIMILAR_TO` | Semantic similarity *(system-generated, enrichment)* |
| `PRECEDED_BY` | Prior in time *(system-generated, enrichment)* |
| `DISCOVERED` | Heuristic edge with `kind` property *(system-generated, consolidation)* |

> The last 3 types are **system-generated** — created automatically by enrichment and consolidation. Only the 11 authorable types above them can be used in `associate_memories`.

**Association triggers:**

| Memory Type | Trigger | Association |
|-------------|---------|-------------|
| User correction | Search for what's being corrected | `INVALIDATED_BY` |
| Bug fix | Link to original bug discovery | `LEADS_TO` |
| Decision | Link to alternatives considered | `PREFERS_OVER` |
| Evolution | When knowledge supersedes old | `EVOLVED_INTO` |

---

## Plugin Commands

When installed via plugin, these slash commands are available:

### `/memory-health`

Checks AutoMem service health and connectivity:
- Calls `check_database_health()`
- Reports FalkorDB and Qdrant connection status
- Validates `AUTOMEM_API_URL` configuration

```
✓ FalkorDB: Connected
✓ Qdrant: Connected
✓ AutoMem service: Healthy
```

### `/memory-recall`

Intelligent context-aware recall:
- Analyzes current working directory
- Examines recently opened files
- Executes parallel recall strategies
- Presents relevant memories with relationships

### `/memory-store`

Store a decision, insight, or pattern:
- Prompts for memory content
- Suggests tags based on context
- Applies appropriate importance score
- Creates associations with related memories

---

## Tagging Strategy

Use bare tags only. Do not add a platform tag (such as `claude-code`) or date tags, and do not author `entity:*:*` tags, which the server injects. The plugin skill, `/memory-store` command and [Claude Code rules template](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/templates/CLAUDE_MD_MEMORY_RULES.md) all follow this convention.

1. One category tag when applicable: `preference`, `decision`, `pattern`, `bugfix`, `solution`, `milestone`, `deployment`, `build`, or `test`
2. The bare project slug when the memory is project-specific (omit it when the slug collides with a common topic word)
3. A language or component/domain tag only when it improves recall

**Examples:** `["decision", "my-app"]`, `["decision", "my-app", "typescript"]`, `["bugfix", "solution", "my-app", "auth"]`

Tags are a hard gate at recall time (memories without a matching tag are excluded before scoring), so do not gate recall on guessed topic tags; put those nouns in the query. For facts with a shelf life, such as a current deployment URL or an incident window, set `t_valid` (and `t_invalid` when known) on `store_memory` instead of encoding a date in a tag.

---

## Migration from Legacy Hook Installs

If you have a pre-v0.15.0 hooks-based setup, re-run the current installer to clean up retired machinery:

```bash
# Re-run to strip retired hooks, scripts, and hook-era permission grants
npx @verygoodplugins/mcp-automem claude-code

# Verify tools appear
claude --list-tools | grep memory
```

**Retired components** (removed automatically on re-run):

| Component | Path | Why retired |
|-----------|------|-------------|
| Mechanical capture hooks | `capture-build-result.sh`, `capture-test-pattern.sh`, `capture-deployment.sh` | Templated one-liners were corpus noise; storage is LLM-judged |
| Session-summary Stop hook | `session-memory.sh`, `process-session-memory.py`, `memory-filters.json` | Replaced by opt-in `automem-stop-nudge.sh` |
| Queue Stop machinery | `queue-cleanup.sh`, `mcp-automem queue` drainer | Nothing writes to the queue once capture hooks are gone |
| Python/jq permission grants | `Bash(python*)`, `Bash(jq:*)` in settings | Only existed for the retired queue/session chain |

The plugin path bundles the current SessionStart + PostToolUse hooks and does not register a Stop hook by default.

---

## Best Practices

**When to use memory:**
- Session start: Always recall context for project-related work
- Before decisions: Check for existing patterns and preferences
- After significant work: Store decisions, insights, patterns
- During debugging: Search for similar past issues
- User corrections: Always store style corrections

**When to skip memory:**
- Trivial questions about syntax
- Simple file operations
- Basic factual queries
- Already well-documented information

**Good memory content:**
- "Chose PostgreSQL over MongoDB. Need ACID for transactions. Impact: Data consistency guaranteed."
- "Login failing on special chars. Root: missing sanitization. Added validator. Files: auth/login.ts"
- "Early returns for validation. Reduces nesting, improves readability. Applied in all API routes."

**Poor memory content:**
- "Fixed typo" (too vague, no context)
- "Updated config" (what config? why?)
- "Changed authentication system from basic auth to JWT..." (too long, should be split)

---

## Troubleshooting

### Tool names not found

**Symptom:** `mcp__memory__*` tools not available.

- Check the server name in `~/.claude.json` — it determines the prefix
- Plugin installations use different server names (e.g., `plugin_automem_memory`)
- Use Claude Code's tool list as source of truth for exact names
- Update `CLAUDE.md` rules to match your actual tool names

### Service unreachable

**Symptom:** `/memory-health` fails, `recall_memory` returns errors.

```bash
# Check service is running
curl http://127.0.0.1:8001/health

# For cloud deployments
curl https://your-automem.example.com/health
```

`/health` skips the API token check, so these commands only show whether the service is reachable. They succeed even if `AUTOMEM_API_KEY` is wrong. To test the key, send it to an endpoint that checks it: `curl -i -H "Authorization: Bearer $KEY" "https://your-automem.example.com/recall?limit=1"`. A `401 Unauthorized` response means the service rejected the key.

### Memories not storing

- Check AutoMem service logs for errors
- Verify `AUTOMEM_API_KEY` is set to the server's `AUTOMEM_API_TOKEN`. Local servers need it too
- Check content size — hard limit is 2000 chars
- Ensure service has write permissions to database directories

### Recall returns empty results

- Ensure memories are tagged with project name
- Try broader queries with fewer filters
- Remove `time_query` for older memories
- Use `tag_mode: "any"` instead of `"all"`
