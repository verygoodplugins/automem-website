---
title: Context Engineering
description: Design prompts that leverage persistent memory effectively.
sidebar:
  order: 2
---

This page covers advanced usage patterns and customization techniques for developers who want to extend mcp-automem or deeply customize its behavior with a focus on context engineering — designing prompts and integration patterns that leverage persistent memory effectively.

For basic setup and configuration, see [Getting Started](/docs/getting-started/introduction/). For platform-specific integration guides, see the [Platform Integration Guides](/docs/platforms/claude-desktop/). For standard memory operations, see the [Memory Operations](/docs/reference/api/memory-operations/) reference.

---

## Memory Content Size Governance

The system implements two-tier content size limits to prevent embedding quality degradation.

**Implementation** in [`src/mcp-surface.ts:898-934`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/mcp-surface.ts#L898-L934) within the `store_memory` tool handler:

- **Target**: 150–300 characters (optimal for embeddings)
- **Soft limit**: 500 characters (passes with warning)
- **Hard limit**: 2000 characters (immediate rejection)

**Rationale**: Vector embeddings lose quality with overly long text. The 500-character soft limit signals to the backend that summarization may be beneficial, while the 2000-character hard limit prevents storage of entire code files or documentation.

:::caution
In single-memory mode, exceeding the soft limit (500 chars) causes the server to issue a warning and may trigger backend summarization. Exceeding the hard limit (2000 chars) causes immediate rejection — the memory will not be stored at all.

These checks run only in single-memory mode. In batch mode (`memories: [...]`) the client does not check content length; it only requires each item's `content` to be non-empty. The AutoMem service applies its own limits (by default it rejects the request if any item is over 2000 characters and may summarize items over 500).
:::

---

## Importance Level Guidelines and Memory Types

### Memory Type Classification

The system supports seven memory types with distinct semantic meanings:

| Type | Usage | Importance Range | Example |
|---|---|---|---|
| `Decision` | Strategic/technical decisions | 0.85–0.95 | "Chose PostgreSQL over MongoDB for ACID compliance" |
| `Pattern` | Recurring approaches | 0.70–0.85 | "Using early returns for validation reduces nesting" |
| `Insight` | Key learnings, resolutions | 0.75–0.85 | "Auth timeout caused by missing retry logic" |
| `Preference` | User/team preferences | 0.75–0.90 | "User prefers 2-space indents with single quotes" |
| `Style` | Code style, formatting | 0.60–0.80 | "Always wrap database calls with timeout logging" |
| `Habit` | Regular behaviors | 0.50–0.70 | "Deploy to staging before production" |
| `Context` | General information | 0.50–0.70 | "Added JWT authentication system" |

**Type vs Importance**: Use `context_types` to boost a type such as `Decision`. To filter strictly, give the memories a `decision` tag and search by that tag. `importance` affects ranking and decay. Corrections to AI outputs should always use `importance: 0.9` as they represent strong style signals.

### Importance Scoring Strategy

**Philosophy**: High importance scores (0.9+) are reserved for memories that should persist indefinitely and rank highly in recall. Medium scores (0.7–0.8) indicate useful patterns that should survive for months. Low scores (< 0.3) signal the memory system to let them naturally decay.

---

## Tagging Conventions and Namespaces

### Project-Specific vs Personal Tagging

**Rationale**: Project tags (`my-app`, `authentication`, etc.) enable precise filtering for technical work. For a preference that applies across projects, use the bare tag `preference` and omit the project tag.

**Tag matching modes**:
- `tag_mode: "any"` (default) — Matches memories with ANY of the provided tags (OR logic)
- `tag_mode: "all"` — Requires ALL tags to be present (AND logic)
- `tag_match: "prefix"` (default for ranked recall) — Matches a tag and every tag below it. The service splits stored tags on `:` and `/`, so `tags: ["entity:people"]` matches `entity:people:alice`. There is no `*` wildcard. Use it for the server-injected `entity:*` tags, not for your own namespaces.

---

## Relationship Types and Association Patterns

### 11 Authorable Relationship Types

The `associate_memories` tool supports 11 authorable relationship types defined in the AutoMem service:

| Type | Semantic Meaning | Strength Range | Use Case |
|---|---|---|---|
| `RELATES_TO` | General connection | 0.5–0.8 | Default association for related concepts |
| `LEADS_TO` | Causal progression | 0.7–0.9 | Bug → Solution, Problem → Fix |
| `OCCURRED_BEFORE` | Temporal sequence | 0.6–0.8 | Sequential work, chronology |
| `PREFERS_OVER` | Explicit preference | 0.8–0.95 | "Chose A instead of B" decisions |
| `EXEMPLIFIES` | Concrete example | 0.7–0.9 | Implementation example → Pattern |
| `CONTRADICTS` | Conflicting info | 0.7–0.9 | New approach vs old approach |
| `REINFORCES` | Supporting evidence | 0.7–0.9 | Validation, confirmation |
| `INVALIDATED_BY` | Superseded info | 0.8–0.95 | Old memory → Correction |
| `EVOLVED_INTO` | Knowledge progression | 0.8–0.95 | Decision update, iteration |
| `DERIVED_FROM` | Source relationship | 0.7–0.9 | Implementation → Original decision |
| `PART_OF` | Hierarchical structure | 0.6–0.8 | Component → System |

### Association Creation Patterns

**Pattern: User Corrections**

```json
// 1. Store correction with high importance
store_memory({
  content: "User prefers snake_case for Python variable names",
  type: "Preference",
  importance: 0.9,
  tags: ["my-project", "preference", "python"]
})

// 2. Find old preference
recall_memory({ query: "Python variable naming style", tags: ["preference"] })

// 3. Link to superseded memory
associate_memories({
  memory1_id: "<old_id>",
  memory2_id: "<new_id>",
  type: "INVALIDATED_BY",
  strength: 0.9
})
```

**Pattern: Bug Fixes**

```json
// Link the bug report to its fix to build a problem-solution chain
associate_memories({
  memory1_id: "<bug_memory_id>",
  memory2_id: "<fix_memory_id>",
  type: "LEADS_TO",
  strength: 0.85
})
```

**Pattern: Architecture Decisions**

```json
// Link decision to alternatives considered
associate_memories({
  memory1_id: "<chosen_option_id>",
  memory2_id: "<rejected_option_id>",
  type: "PREFERS_OVER",
  strength: 0.9
})
```

---

## Advanced Recall Strategies

### Multi-hop Reasoning with Entity Expansion

Entity expansion enables multi-hop graph traversal for complex queries:

**API parameters** (exposed in [`src/mcp-surface.ts:348-389`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/mcp-surface.ts#L348-L389)):

- `expand_entities: true` — Enable multi-hop entity expansion
- `expand_relations: true` — Follow graph relationships from seed results
- `expand_min_importance: 0.5` — Filter expanded results by importance threshold
- `expand_min_strength: 0.3` — Only follow associations above strength threshold
- `expansion_limit: 25` — Max expanded memories to consider, counted separately for relation and entity expansion. From v0.17.0 `limit` (default 5) caps the total returned, expanded memories included
- `relation_limit: 5` — Max relationships to follow per seed result

```json
{
  "query": "authentication issues we've had",
  "expand_entities": true,
  "expand_relations": true,
  "expand_min_importance": 0.5,
  "expansion_limit": 20,
  "limit": 20
}
```

### Context-Aware Coding Recall

Context hints boost relevant memories for coding tasks:

```json
{
  "query": "error handling patterns",
  "language": "python",
  "context_types": ["Pattern", "Insight"],
  "tags": ["my-service", "backend"]
}
```

**Backend behavior**: The language and type hints boost matching memories. `tags` filters the initial results before scoring. The example accepts either tag, so add `tag_mode: "all"` to require both.

### Parallel Recall for Comprehensive Context

Execute multiple recall strategies simultaneously:

```json
// Phase 1: stable preferences
recall_memory({ tags: ["preference"], limit: 10 })

// Phase 2: project context (semantic + temporal)
recall_memory({
  queries: ["current task", "recent decisions"],
  tags: ["my-project"],
  time_query: "last 14 days",
  limit: 15
})
```

**Optimization**: Pass `queries` to run several searches in one call. [`AutoMemClient.recallMemory()`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/automem-client.ts#L843-L845) sends each entry as a repeated `queries` parameter, and the AutoMem service [runs the queries, then merges and deduplicates the results](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/recall.py#L2418-L2428) server-side (`dedup_removed` in the response counts the duplicates dropped).

---

## Template System for Custom Integrations

### Variable Resolution

In the installer, `cursor` means the Grok Build desktop app (formerly Cursor) and `grok` means the Grok Build CLI. The templates use these variables.

| Variable | Resolution | Example Value |
|---|---|---|
| `{{PROJECT_NAME}}` | From package.json, git remote, or directory name | `my-api-service` |
| `{{MCP_TOOL_PREFIX}}` | Cursor installer only: `mcp_<server name>_`, with non-identifier characters in the server name replaced by `_` | `mcp_memory_` |
| `{{MCP_SERVER_NAME}}` | Cursor installer only: the AutoMem server name found in `~/.cursor/mcp.json`, or `memory` if none is found | `memory` |
| `{{HERMES_MODE_RULES}}` | Hermes installer only: the rules section for the install mode (`--mode mcp`, `provider`, or `both`; default `mcp`), rendered by `renderHermesModeRules()` | `## MCP-only mode` section |

**Implementation**: Template substitution is host-specific. The Codex, Grok, Hermes, and Cursor installers share [`replaceTemplateVars()`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/cli/host-toolkit.ts#L796-L803) in `src/cli/host-toolkit.ts`. A handler substitutes only the variables it passes: Codex passes `{{PROJECT_NAME}}` alone ([`src/cli/codex.ts:138-140`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/cli/codex.ts#L138-L140)), the Hermes installer also passes `{{HERMES_MODE_RULES}}` ([`src/cli/hermes.ts:453-456`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/cli/hermes.ts#L453-L456)), and the Cursor installer also passes `{{MCP_TOOL_PREFIX}}` and `{{MCP_SERVER_NAME}}` ([`src/cli/cursor.ts:56-60`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/cli/cursor.ts#L56-L60)).

### Building a New Platform Integration

To add support for a new MCP-compatible platform:

1. **Create template directory**: `templates/[platform-name]/`
2. **Add configuration template**: Platform-specific MCP server config format
3. **Create rule/instruction file**: Memory-first instructions adapted to platform conventions
4. **Implement CLI command**: Add installer in `src/cli/[platform].ts`, register the client in `src/cli/clients.ts` (`AGENT_CLIENTS`; the CLI's known commands and the uninstall platforms are derived from it), add its dispatch branch in `src/index.ts`, and wire it into the guided installer in `src/cli/install.ts`
5. **Update documentation**: Add section to `INSTALLATION.md`

**Example structure**:

```
templates/myplatform/
├── README.md                    # Setup guide
├── config.template              # MCP server config
└── memory-rules.template        # Platform instructions
```

**Template best practices** based on existing templates:

1. **Include version comment** — `<!-- automem-template-version: 1.0.0 -->` enables migration detection
2. **Use platform-specific tool naming** — Show exact tool prefix format (e.g., `mcp__memory__` vs `mcp_memory_`)
3. **Provide concrete examples** — Don't just describe tools, show actual usage with project variables
4. **Explain importance scoring** — Critical: 0.9+, Important: 0.7–0.9, Standard: 0.5–0.7
5. **Document tagging conventions** — Bare tags for project name, category, and language; no platform or date-stamped tags
6. **Include content size guidelines** — Target 150–300 chars, max 500 chars, hard limit 2000 chars
7. **Show relationship types** — Explain all 11 association types with examples
8. **Add troubleshooting hints** — What to do if recall fails, service unreachable, etc.

---

## Non-MCP and Multi-Mode Integrations

### OpenClaw Integration Approaches

OpenClaw now supports three integration modes: **plugin** (recommended), **MCP** via mcporter, and **legacy skill** using direct curl. The plugin mode uses a native OpenClaw plugin with typed AutoMem tools and a built-in auto-recall hook. MCP mode routes through mcporter for the same typed tools. The legacy skill mode still uses direct HTTP calls via curl.

**Why multiple modes**: OpenClaw's architecture makes both native plugins and skill files viable. The plugin approach is simplest for new installs, while MCP mode suits users who prefer the mcporter tool layer. Legacy curl mode remains available for backward compatibility.

**Benefits of plugin mode over curl**:
- Typed tool interface instead of raw HTTP construction
- Built-in auto-recall with configurable exposure (`dm-only`, `all`, `off`)
- No dependency on bash/curl availability
- Cleaner error handling through the plugin system

### AutoMemClient HTTP Implementation

The `AutoMemClient` class in `src/automem-client.ts` calls the REST API. A [remote MCP client](/docs/getting-started/choose-your-connection/) connects to the bridge at `/mcp` instead.

**Key features**:
- **Authentication**: Adds `Authorization: Bearer` header from `AUTOMEM_API_KEY`
- **Timeout**: 25-second request timeout to prevent hung connections
- **Retry logic**: Exponential backoff (500ms, 1s, 2s) for transient failures
- **Error handling**: Structured error responses with HTTP status codes

**HTTP Endpoint Reference**

| Method | Endpoint | Request Body | Response | Client Method |
|---|---|---|---|---|
| POST | `/memory` | `{content, tags, importance, embedding?, metadata?, timestamp?}` | `{status, memory_id, stored_at, type, confidence, qdrant, ...}` | `storeMemory()` |
| POST | `/memory/batch` | `{memories: [...]}` | `{status, ...}` | `storeMemory({ memories })` |
| GET | `/recall?query=...` | N/A (query params) | `{results[], count, dedup_removed?, ...}` | `recallMemory()` |
| POST | `/associate` | `{memory1_id, memory2_id, type, strength}` | `{status, message, relation_type, strength, ...}` | `associateMemories()` |
| PATCH | `/memory/:id` | `{content?, tags?, importance?, metadata?, ...}` | `{status, memory_id}` | `updateMemory()` |
| DELETE | `/memory/:id` | N/A | `{status, memory_id}` | `deleteMemory()` |
| GET | `/memory/by-tag?tags=...` | N/A | `{memories[], count, limit, offset, has_more, ...}` | `recallMemory({ tags, exhaustive: true })` |
| GET | `/health` | N/A | `{status, falkordb, qdrant, graph, timestamp}` | `checkHealth()` |

**Query parameter encoding**:
- Arrays (`tags`, `queries`) use repeated parameters: `?tags=project&tags=auth`
- Single values use standard encoding: `?query=decisions&limit=10`
- Boolean flags: `?expand_entities=true&expand_relations=false`
- Embedding vectors: comma-separated floats `?embedding=0.1,0.2,0.3,...`

---

## Configuration Resolution Priority

For a local MCP process, the host passes environment variables and the entry point loads the project’s `.env`. A configured `AUTOMEM_CONNECTION_FILE` takes precedence and supplies the URL and key together. Grok Build desktop can also fall back to the connection saved by the installer.

Without a connection file, the [URL resolver](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/env.ts#L87-L104) checks `AUTOMEM_API_URL`, the Claude plugin's saved URL, then the legacy `AUTOMEM_ENDPOINT`. The default is `http://127.0.0.1:8001`. A key saved with a plugin URL stays with that URL.

**Environment variables**:
- `AUTOMEM_API_URL` — AutoMem service URL
- `AUTOMEM_API_KEY` or `AUTOMEM_API_TOKEN` — Authentication token (both accepted)

**Manual stdio configurations** (the [guided installer](/docs/cli/platform-installers/) uses plugins by default for Claude Code and Grok Build desktop)
- **Cursor**: `~/.cursor/mcp.json` with `env` object
- **Claude Desktop**: `claude_desktop_config.json` with `env` object
- **Claude Code**: `~/.claude.json` with MCP server env
- **Codex**: `~/.codex/config.toml` with `[mcp_servers.memory.env]` section

---

## MCP Protocol Implementation Details

The MCP server is created by [`createAutoMemMcpServer()`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/mcp-surface.ts#L875-L892) in `src/mcp-surface.ts` using the `@modelcontextprotocol/sdk` library. `src/index.ts` is the CLI and stdio entry point: it creates that server and connects the stdio transport.

**Tool registration** in the `tools` array starting at [`src/mcp-surface.ts:84`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/src/mcp-surface.ts#L84):
- Each tool defines `inputSchema` (JSON Schema for parameters)
- Each tool defines `outputSchema` (JSON Schema for response)
- Tools include `annotations` for MCP hints:
  - `readOnlyHint`: Tool doesn't modify state
  - `destructiveHint`: Tool may perform destructive updates (meaningful only when `readOnlyHint` is false)
  - `idempotentHint`: Repeated calls safe

**Tool Annotations**

| Field | Meaning | Example Usage |
|---|---|---|
| `readOnlyHint` | Tool doesn't modify state | `recall_memory`, `check_database_health` |
| `destructiveHint` | Tool may perform destructive updates (meaningful only when `readOnlyHint` is false) | `delete_memory` |
| `idempotentHint` | Multiple calls with same args produce same result | `update_memory`, `associate_memories` |
| `openWorldHint` | Results may reference external entities | `false` on every tool (memory IDs are self-contained) |

**Important implementation details**:
1. **Server mode detection** — Empty `process.argv[2]` triggers server mode
2. **Console redirection** — All `console.log` calls redirected to stderr to prevent stdout pollution
3. **Quiet dotenv** — Environment loading silenced to prevent debug output
4. **EPIPE handling** — Graceful exit on broken pipe (platform disconnects)
5. **Process tagging** — Optional `AUTOMEM_PROCESS_TAG` for safe process management

---

## Best Practices for Custom Integrations

### 1. Configuration Management

Use environment variables for credentials. Support multiple configuration sources (priority order):

1. Command-line arguments (highest priority)
2. Environment variables
3. Configuration files (`.env`, platform-specific)
4. Defaults (lowest priority)

### 2. Error Handling

Handle service unavailability gracefully:

```typescript
try {
  const results = await client.recallMemory({ query: "current task" });
  // use results
} catch (error) {
  console.error("Memory recall failed, continuing without context:", error);
  // proceed without memory context
}
```

Respect retry logic — `AutoMemClient` already retries 5xx errors. Don't add another retry layer on top.

### 3. Content Guidelines

Enforce size limits in your integration:
- Target: 150–300 characters
- Soft limit: 500 characters (warn user)
- Hard limit: 2000 characters (reject before calling API)

Recommend tagging conventions:
- Include a project identifier for project-specific memories
- Do not add date-stamped tags (such as `2025-01`); use the `timestamp` field, or `t_valid` and `t_invalid` for facts with a shelf life
- Use bare tags with no namespace prefixes: `auth`, not `project/auth` or `auth/login`
- Include type tags: `decision`, `pattern`, `bugfix`, `preference`

### 4. Recall Optimization

**Start simple, expand as needed:**

```json
// Simple: start with just project tag
recall_memory({ tags: ["my-project"], limit: 10 })

// If insufficient, add semantic search
recall_memory({ query: "auth issues", tags: ["my-project"], limit: 10 })

// If still insufficient, add graph expansion
recall_memory({ query: "auth issues", expand_entities: true, expansion_limit: 20, limit: 20 })
```

### 5. Testing Custom Integrations

**Health check on startup:**

```typescript
const health = await client.checkHealth();
if (health.status !== "healthy") {
  console.warn("AutoMem service degraded:", health);
}
```

**Test memory round-trip:**

```typescript
const stored = await client.storeMemory({ content: "test memory", tags: ["test"], importance: 0.5 });
if (!stored.memory_id) throw new Error("Missing memory ID");
try {
  const recalled = await client.recallMemory({ memory_id: stored.memory_id });
  assert(recalled.results.some(r => r.id === stored.memory_id));
} finally {
  await client.deleteMemory({ memory_id: stored.memory_id });
}
```

---

## Migration from Existing Systems

### From Manual Memory Management

If your platform currently uses manual note-taking or file-based memory:

1. **Export existing content** as JSON objects matching `{content, tags, importance}` schema
2. **Batch import** via sequential `storeMemory()` calls with appropriate types and importance scores
3. **Create associations** for related memories to preserve knowledge graph structure

### From Other MCP Memory Servers

If migrating from a different MCP memory implementation:

**Common tool name mappings:**
- `remember` → `store_memory`
- `search` or `find` → `recall_memory`
- `forget` → `delete_memory`
- `link` or `relate` → `associate_memories`

---

## Troubleshooting

### Common Integration Issues

| Issue | Symptoms | Solution |
|---|---|---|
| **Server not starting** | Platform shows "MCP server failed to start" | Check `AUTOMEM_API_URL` in server env config. Verify no CLI arguments passed (would trigger CLI mode instead of server mode). |
| **Tools not appearing** | Platform doesn't list memory tools | Verify server name in platform config. Check if platform requires tool allowlist. Restart platform after config changes. |
| **Authentication failures** | 401/403 errors | Set `AUTOMEM_API_KEY` in server environment variables, not client-side. Verify API key format matches backend requirements. |
| **Recall returns empty** | Queries return 0 results despite stored memories | Check tags match exactly. Verify time filters aren't too restrictive. Try query without tags first. Check backend health. |
| **Content too large errors** | Store operations rejected | Enforce 500-char soft limit, 2000-char hard limit before calling API. Split long content into multiple memories with associations. |
| **Timeout errors** | Operations fail after ~25 seconds | Reduce `limit` parameter in recall queries. Check backend performance. Consider `recall_memory({ tags: [...], exhaustive: true })` (paginated tag enumeration) instead of semantic search for simple tag queries. |

### Debugging Techniques

**Enable debug logging:**

```bash
AUTOMEM_LOG_LEVEL=debug npx @verygoodplugins/mcp-automem
```

mcp-automem reads `AUTOMEM_LOG_LEVEL`, not `DEBUG`. At `debug` it adds only an `AutoMem MCP server running` line on stderr at startup, plus the process title when `AUTOMEM_PROCESS_TAG` is set. It does not trace individual requests.

**Test backend directly:**

```bash
curl -i -H "Authorization: Bearer $AUTOMEM_API_KEY" "$AUTOMEM_API_URL/recall?limit=1"
```

A `401 Unauthorized` response means the service rejected the key. Do not use `/health` for this: it skips the API token check, so it only shows that the service is reachable.

**Preview what the Cursor installer writes:**

```bash
npx @verygoodplugins/mcp-automem cursor --dry-run
```

`--dry-run` prints a `[DRY RUN] Would write: <path>` line for each file and writes nothing. It does not print the rendered templates, and there is no `--verbose` flag (the installer ignores unknown flags). To check variable substitution, run the installer and open the generated `.cursor/rules/automem.mdc`.
