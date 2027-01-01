---
title: OpenAI Codex
description: AutoMem integration with OpenAI Codex via TOML config.
sidebar:
  order: 4
---

The guided installer connects Codex on this computer to AutoMem. Run `npx @verygoodplugins/mcp-automem@latest install --clients codex` from your project. The [marketplace plugin](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/plugins/automem/README.md#codex-and-grok-build) adds memory instructions and skills only. You still need a working MCP connection.

The integration consists of two components:
1. **MCP server configuration** in `~/.codex/config.toml`. The [ChatGPT desktop app](/docs/platforms/chatgpt/#chatgpt-desktop) and the Codex IDE extension read the same file
2. **Memory rules** in `AGENTS.md` (project-specific or global)

---

## Finish setup after the installer

### MCP bridge with OAuth

This needs `mcp-automem` 0.20.0 or later and a bridge with [OAuth turned on](/docs/getting-started/choose-your-connection/#turn-on-oauth).

1. Sign in from a terminal:

   ```bash
   codex mcp login memory
   ```

2. On the page that opens, choose **Read and write**, paste your [AutoMem API token](#find-your-api-token) and select **Connect**. With **Read only**, Codex can't store memories.
3. Start a new Codex session and ask: "What do you remember about me?"

It works when Codex calls `recall_memory` without an authentication error. An empty answer is fine on a new server.

To move from a local connection to a bridge, run the installer again:

```bash
npx @verygoodplugins/mcp-automem@latest install --target existing \
  --clients codex --mcp-url https://your-mcp-bridge.up.railway.app/mcp
```

### Local connection

The installer has saved your API URL and API key in `~/.codex/automem/connection.json`, so there is no sign-in. Start a new Codex session and ask the same question. To change the URL or key, run the installer again.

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
graph TB
    subgraph "Codex Execution Modes"
        CLI["Codex CLI — Terminal commands"]
        IDE["Codex IDE Extension — Editor integration"]
    end

    subgraph "Configuration Layer"
        TOML["~/.codex/config.toml — MCP server definition"]
        AGENTS["AGENTS.md — Memory rules template"]
        ENV["~/.codex/automem/connection.json"]
    end

    subgraph "MCP Server Process"
        NPX["npx -y @verygoodplugins/mcp-automem"]
        STDIO["StdioServerTransport"]
        TOOLS["MCP Tools Registry"]
    end

    subgraph "Backend Service"
        CLIENT["AutoMemClient"]
        API["AutoMem HTTP API :8001"]
    end

    CLI --> TOML
    IDE --> TOML

    TOML --> NPX
    AGENTS -.->|"Instructions"| CLI
    AGENTS -.->|"Instructions"| IDE
    ENV -.->|"Read by"| NPX

    NPX --> STDIO
    STDIO --> TOOLS
    TOOLS --> CLIENT
    CLIENT --> API
```

**Guided install with a local MCP server**
1. Codex reads `~/.codex/config.toml` for MCP server definitions
2. Codex launches the MCP server with the saved connection file. With an MCP bridge, it connects directly to the configured URL and skips the local process.
3. Server exposes tools via stdio transport
4. Codex reads `AGENTS.md` for memory usage instructions
5. AI follows instructions to call memory tools proactively

---

## Installation

### Prerequisites

| Requirement | Details |
|-------------|---------|
| Codex CLI | `npm install -g @openai/codex` or `brew install codex` |
| Authentication | [ChatGPT sign-in or an OpenAI API key](https://developers.openai.com/codex/auth/) for local work, separate from your AutoMem credentials |
| AutoMem service | Running at `http://127.0.0.1:8001` or cloud URL |
| Node.js | Required if using `npx` invocation |

### Step 1: Install Codex CLI

```bash
npm install -g @openai/codex
# or
brew install codex
```

Authenticate on first run:

```bash
codex  # Opens browser for authentication
```

### Step 2: Configure MCP Server

If you used the installer, skip to [Finish setup](#finish-setup-after-the-installer). The command in Step 3 also handles the local MCP entry for you. To do it by hand, edit or create `~/.codex/config.toml`:

```toml
[mcp_servers.memory]
command = "npx"
args = ["-y", "@verygoodplugins/mcp-automem"]

[mcp_servers.memory.env]
AUTOMEM_API_URL = "http://127.0.0.1:8001"
AUTOMEM_API_KEY = "test-token"  # Docker Compose default; use your own token if you set one
```

**For cloud/Railway deployment:**

```toml
[mcp_servers.memory]
command = "npx"
args = ["-y", "@verygoodplugins/mcp-automem"]

[mcp_servers.memory.env]
AUTOMEM_API_URL = "https://your-automem-service.up.railway.app"
AUTOMEM_API_KEY = "your-api-token-here"
```

**Using a local build (development):**

```toml
[mcp_servers.memory]
command = "node"
args = ["/path/to/mcp-automem/dist/index.js"]

[mcp_servers.memory.env]
AUTOMEM_API_URL = "http://127.0.0.1:8001"
AUTOMEM_API_KEY = "test-token"
```

:::note
The `[mcp_servers.memory]` section name determines the tool prefix: `mcp__memory__*`. Changing it to `[mcp_servers.automem]` would change the prefix to `mcp__automem__*`.
:::

### Step 3: Add Memory Rules (Recommended)

Run the CLI installer to generate `AGENTS.md` with AutoMem memory rules:

```bash
# Auto-detect project name
npx @verygoodplugins/mcp-automem codex

# Specify project name
npx @verygoodplugins/mcp-automem codex --name my-project

# Preview without writing
npx @verygoodplugins/mcp-automem codex --dry-run
```

This detects your project name and writes the AutoMem rules block into `AGENTS.md` in the current directory. The block sits between `<!-- BEGIN AUTOMEM CODEX RULES -->` and `<!-- END AUTOMEM CODEX RULES -->` markers: a new file gets just the block, a file without markers gets the block appended, and a file with one marker pair has that block replaced in place. Any other marker layout is refused with an error instead of being rewritten. The command also adds the `memory` server to `~/.codex/config.toml` and saves the API URL and key in `~/.codex/automem/connection.json`. It leaves a `memory` server that isn't AutoMem's alone and reports the conflict.

### Step 4: Restart Codex

```bash
codex  # Restart to load new MCP server configuration
```

---

## TOML Configuration Details

```mermaid
graph TB
    subgraph "~/.codex/config.toml"
        ROOT["[mcp_servers.memory] — Server definition"]
        CMD["command = 'npx'"]
        ARGS["args = ['-y', '@verygoodplugins/mcp-automem']"]
        ENV_SECTION["[mcp_servers.memory.env] — Environment variables"]
        ENDPOINT["AUTOMEM_API_URL = 'http://...'"]
        KEY["AUTOMEM_API_KEY = '...'"]
    end

    ROOT --> CMD
    ROOT --> ARGS
    ROOT --> ENV_SECTION
    ENV_SECTION --> ENDPOINT
    ENV_SECTION --> KEY
```

**TOML vs JSON differences:**
- TOML uses `[section.subsection]` syntax for nesting
- String values use double or single quotes
- Arrays use square brackets with comma separation
- No trailing commas allowed
- Comments use `#` prefix

**Environment variable resolution order:**
1. Inline `[mcp_servers.memory.env]` section in `config.toml` (highest priority)
2. `.env` file in current working directory
3. Shell environment variables (lowest priority)

**Server naming and tool prefixes:**

| Config section | Tool prefix |
|----------------|------------|
| `[mcp_servers.memory]` | `mcp__memory__store_memory`, `mcp__memory__recall_memory` |
| `[mcp_servers.automem]` | `mcp__automem__store_memory`, `mcp__automem__recall_memory` |

The `AGENTS.md` template assumes the server is named `memory`. If you use a different name, update the tool prefixes in `AGENTS.md` accordingly.

---

## AGENTS.md Rule System

The `codex` CLI command generates an `AGENTS.md` section from `templates/codex/memory-rules.md`. The template has one placeholder:
- `{{PROJECT_NAME}}` → the `--name` value, otherwise detected from `package.json`, the git remote, or the directory name

### Memory Operation Patterns

**1. Task Start Recall (two phases, issued in parallel)**

Run at the start of a session. Preferences and task context are independent recalls, so the rules issue both in a single message. The defaults are `limit: 20` for preferences, `limit: 30` for task context, and a 90-day task window. The preferences query:

```
recall_memory(
  tags: ["preference"],
  limit: 20,
  sort: "updated_desc"
)
```

The task-context query is one semantic query built from the proper nouns, products, files, error strings, tools, and specific topics in the user's message:

```
recall_memory(
  query: "<proper nouns, product names, people, tools, specific topics from the user's message>",
  tags: ["{{PROJECT_NAME}}"],  // drop if the name collides with a common word
  time_query: "last 90 days",
  limit: 30,
  language: "<typescript|python|go|rust|...>"  // optional ranker
)
```

**2. During-Task Storage**

Memory types and when to use them:

| Type | Use Case |
|------|---------|
| `Decision` | Strategic or technical decisions |
| `Pattern` | Recurring approaches, best practices |
| `Insight` | Key learnings, problem resolutions |
| `Preference` | User/team preferences |
| `Style` | Code style or formatting |
| `Habit` | Regular behaviors or workflows |
| `Context` | General information (default) |

**3. Content Size Guidelines**

| Size | Behavior |
|------|---------|
| Target: 150–300 chars | Optimal for semantic search quality |
| Maximum: 500 chars | Auto-summarized by backend if exceeded |
| Hard limit: 2000 chars | Rejected with error |

**Recommended structure:** `"Brief title. Context and details. Impact/outcome."`

---

## Advanced Recall Features

### Multi-Hop Reasoning (Entity Expansion)

```
recall_memory(
  query: "Amanda's preferences",
  expand_entities: true,
  auto_decompose: true,
  limit: 20
)
```

How it works:
1. Seed query finds: "Amanda's sister is Rachel"
2. Entity extractor identifies `Rachel` as a person entity
3. Supplementary query runs: memories about `Rachel`
4. Results are merged and deduplicated

### Graph Expansion with Filtering

```
recall_memory(
  query: "authentication patterns",
  expand_relations: true,
  expand_min_importance: 0.6,
  expand_min_strength: 0.5,
  limit: 20
)
```

- `expand_min_importance`: Threshold for expanded memory inclusion (0–1)
- `expand_min_strength`: Threshold for following relationships (0–1)
- Prevents low-quality memories from polluting results

### Context-Aware Coding Recall

```
recall_memory(
  query: "TypeScript patterns",
  language: "typescript",
  context_types: ["Style", "Pattern"],
  active_path: "src/auth.ts"
)
```

- `language`: Programming language hint
- `context_types`: Priority memory types to boost
- `context_tags`: Priority tags to boost in results
- `active_path`: Current file path for language auto-detection

---

## Usage Across Execution Modes

### CLI Mode

- Reads global instructions and the project’s `AGENTS.md` files.
- Uses the connection in the selected Codex home (`$CODEX_HOME` or `~/.codex`).

### IDE Mode

Start a new session in your workspace after the installer updates the MCP configuration. Ask Codex to call `recall_memory` to confirm that the connection is working.

### Cloud Agent Mode

Your local config and `localhost` server are specific to your machine. A separate environment needs its own connection to an AutoMem service it can reach. Memories are shared only when both connections use the same service.

---

## Tagging Convention

Use bare tags only. The generated rules say to use `automem`, not `project/automem`, and to avoid `lang/` prefixes, platform tags (such as `codex`), and date-stamped tags (such as `YYYY-MM`). `entity:*:*` tags are injected by the server.

The generated rules treat tags as a hard gate on recall: memories without a matching tag are excluded before scoring. The rules therefore use stable categories and the project name instead of guessed topic tags:

1. **Category tag**: a stable category such as `preference`, `bugfix`, `solution`, or `correction`
2. **Project identifier**: your project name (`{{PROJECT_NAME}}` in the rules template)
3. **Language tag**: for example `typescript` or `python`

**Example:**
```json
["bugfix", "my-app", "typescript"]
```

Why this structure:
- A category tag is a stable gate that recall can rely on
- The project tag enables cross-session filtering. When the name collides with a common topic word (`api`, `app`, `test`, `video`), the rules drop the project tag gate on recall and rely on the semantic query alone
- A language tag is not a gate: at recall time the rules pass the language as the optional `language` parameter, which boosts memories carrying that language tag without excluding the rest
- For facts with a shelf life, set `t_valid` and `t_invalid` instead of encoding a date in a tag

---

## Importance Scoring Guidelines

| Score Range | Use Case | Examples |
|-------------|---------|---------|
| 0.9–1.0 | Critical decisions | Architecture choices, breaking changes |
| 0.7–0.9 | Important patterns | Bug fixes, reusable patterns |
| 0.5–0.7 | Standard notes | Minor features, config changes |
| 0.3–0.5 | Minor notes | Small fixes, temporary workarounds |

Memories with `importance < 0.3` naturally decay in retrieval ranking. Time decay is applied: recent memories are boosted, old memories penalized.

---

## Cross-Platform Memory Sync

Memories stored via Codex are accessible from Cursor, Claude Code, and Claude Desktop — they all connect to the same AutoMem service.

**Requirement:** Use consistent project names and tags across platforms.

**Tag strategy for cross-platform recall:**
- Store the same bare project tag on every platform
- Do not add a platform tag (`codex`, `cursor`, `claude-code`). The generated rules ban platform tags, and memories are not partitioned by platform
- Use `tag_mode: "any"` (default) for cross-platform queries

---

## CLI Command Reference

| Flag | Description | Default |
|------|-------------|---------|
| `--dir <path>` | Codex home directory | `$CODEX_HOME` or `~/.codex` |
| `--endpoint <url>` | AutoMem API URL for a local MCP server | Environment, saved connection or local default |
| `--api-key <key>` | AutoMem API key | Environment or saved key for the same endpoint |
| `--name <name>` | Project name | Detected from `package.json`, the git remote, or the directory name |
| `--dry-run` | Preview without writing | `false` |
| `--rules <path>` | Target rules file path | `./AGENTS.md` |
| `--quiet` | Suppress output | `false` |

---

## Troubleshooting

### Tools not available

**Symptom:** Codex doesn't recognize memory tools; error: "Unknown tool: mcp__memory__recall_memory"

1. Verify `~/.codex/config.toml` exists and has the `[mcp_servers.memory]` section
2. Check that `npx` is in your PATH: `which npx`
3. Test the MCP server directly: `npx -y @verygoodplugins/mcp-automem --version`
4. Restart Codex after config changes

### Service unreachable

**Symptom:** "ECONNREFUSED" or "Connection timeout"

```bash
# Test local service
curl http://127.0.0.1:8001/health

# Test cloud service
curl https://your-automem.up.railway.app/health
```

`/health` skips the API token check, so these commands only show whether the service is reachable. They succeed even if `AUTOMEM_API_KEY` is wrong. To test the key, send it to an endpoint that checks it: `curl -i -H "Authorization: Bearer $KEY" "https://your-automem.up.railway.app/recall?limit=1"`. A `401 Unauthorized` response means the service rejected the key.

For cloud agent mode, ensure `AUTOMEM_API_URL` points to a publicly accessible URL.

### AGENTS.md rules not followed

**Symptom:** Codex doesn't recall memory automatically; doesn't store decisions.

1. Verify `AGENTS.md` exists in the project root (or `~/.codex/AGENTS.md` for global rules)
2. Check that the AutoMem section is present in `AGENTS.md`
3. Re-run the installer: `npx @verygoodplugins/mcp-automem codex`
4. Verify tool names in `AGENTS.md` match the prefix in `config.toml`

### Verification steps

```bash
# 1. Check config file
cat ~/.codex/config.toml

# 2. Test MCP server launches
npx -y @verygoodplugins/mcp-automem

# 3. Test AutoMem service
curl http://127.0.0.1:8001/health

# 4. Test memory operation in Codex
codex
# Then: "Store a test memory: AutoMem integration is working"
# Then: "What do you know about AutoMem integration?"
```
