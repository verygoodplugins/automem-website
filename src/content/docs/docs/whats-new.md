---
title: What's New
description: Highlights from the latest AutoMem server, MCP client and Graph Viewer releases.
sidebar:
  order: 1
---

The [guided installer](/docs/getting-started/quick-start/) now starts with Docker on your computer. If you already have an AutoMem server, you can connect to it instead. Check [Choose your connection](/docs/getting-started/choose-your-connection/) to see whether you need the API address or the MCP bridge address.

## mcp-automem 0.21.0 and 0.20.0

Released December 30 and December 26, 2026.

- **Guided setup.** The installer detects your AI tools. With `--yes` and no client list, it configures only the default clients it finds. See [Platform Installers](/docs/cli/platform-installers/).
- **Remote sign-in.** For a bridge with OAuth enabled, give the installer the HTTPS address ending in `/mcp`. Finish signing in from each client. After a Claude Code OAuth install, the installer can also offer a [Claude.ai connector](/docs/platforms/claude-web/) link.
- **Grok Build desktop app (formerly Cursor).** The marketplace has separate **AutoMem** and **AutoMem (remote)** plugins. The remote plugin syncs to [Grok Bot](/docs/platforms/grok/#grok-bot). Sign in there too and enter your AutoMem key on the bridge's authorization page. The [desktop app](/docs/platforms/cursor/) and the [Grok Build CLI](/docs/platforms/grok/) have separate installers.
- **Claude Code.** Choose `automem` for the local MCP server or `automem-remote` for the bridge. Both plugins include hooks and memory commands. To get new versions automatically, [enable auto-update for the marketplace](/docs/platforms/claude-code/#update-the-plugin).
- **Hermes.** The installer writes memory rules to `SOUL.md` and uses the `mcp__automem__` tool prefix in MCP mode. See [Hermes](/docs/platforms/hermes/).

## AutoMem server 0.18.0

Released December 26, 2026. If you're upgrading from before 0.17.0, check the [upgrade notes](#upgrade-notes) first.

- The [MCP bridge](/docs/architecture/mcp-bridge/) serves the same six tools as the local MCP server. The tools available to each client depend on the access you grant.
- [Health checks](/docs/reference/api/health/) can report the configured bridge address. [Recall](/docs/core-concepts/recall-tuning/) returns the active score weights, and live recall events now include result IDs.
- [Consolidation](/docs/core-concepts/consolidation/) dry runs leave decay scores unchanged. Docker Compose now enforces the FalkorDB password when you set one.

## Graph Viewer 0.7.0

Released December 26, 2026. With server 0.18.0, the [Graph Viewer](/docs/graph-viewer/overview/) highlights visible memories returned by a live recall. You can also choose how many memories to load. Nodes with more links appear larger.

For the full history, see the [Changelog](/docs/development/changelog/) and the release notes for [AutoMem](https://github.com/verygoodplugins/automem/releases), [mcp-automem](https://github.com/verygoodplugins/mcp-automem/releases) and [Graph Viewer](https://github.com/verygoodplugins/automem-graph-viewer/releases).

---

## AutoMem server 0.17.0

### OAuth sign-in for remote clients

The MCP bridge can now act as its own sign-in server, so ChatGPT and Claude.ai can connect with OAuth instead of a token in the address. You approve each app on a page your server hosts, and you can limit an app to reading. See [MCP Bridge](/docs/architecture/mcp-bridge/) and [ChatGPT](/docs/platforms/chatgpt/).

### Tokens in URLs no longer work on the bridge

The bridge ignores `?api_token=` and similar parameters on every endpoint. Clients send the token in a header or sign in with OAuth. See [Authentication](/docs/reference/authentication/).

### Search the original text of summarized memories

When the server shortens a long memory, recall now searches the text you sent as well as the summary. See [Original-Text Search](/docs/reference/api/recall-operations/#original-text-search).

### Recall returns what you asked for

- `limit` now covers the whole response, including memories added by expansion
- Related memories that are out of date show only their ID. With `expand_respect_tags=true`, so do those outside your tag filter
- If FalkorDB fails while recall looks for a newer version of a memory, recall returns `503` instead of a memory that may be out of date

See [Recall Operations](/docs/reference/api/recall-operations/).

### Background work retries

Failed enrichment jobs and failed embeddings are retried. Editing a memory's content clears the details taken from the old text and enriches it again. See [Background Processing](/docs/architecture/background-processing/).

### Safer recovery

`recover_from_qdrant.py` adds the memories missing from FalkorDB and no longer clears the graph first. See [Backup & Recovery](/docs/operations/backup/).

### Voyage query embeddings

With Voyage, recall queries are now embedded as queries by default. You don't need to re-embed anything. See [Embedding Generation](/docs/architecture/embeddings/).

## AutoMem server 0.16.3 and 0.16.2 (patches)

- **Local databases stay local** (0.16.3): Docker Compose publishes the FalkorDB and Qdrant ports on `127.0.0.1` by default. See [Docker Compose](/docs/deployment/docker/).
- **Fewer failed OpenAI calls** (0.16.2): when the OpenAI quota runs out, enrichment pauses its calls for a while. See [Enrichment Pipeline](/docs/architecture/enrichment/).
- **Live events** (0.16.2): `GET /stream` reports stores, recalls, edits, deletes, and associations. Before, it sent only enrichment and consolidation events.
- **Lower memory use** (0.16.2): new Qdrant collections keep their data on disk.
- **Backups of large graphs** (0.16.2): the export reads the graph in pages by node ID. See [Backup & Recovery](/docs/operations/backup/).

## AutoMem server 0.16.0

### Recall ranking overhaul

The ranking release reworks how recall scores and orders results — the theme is *correctness over knobs*: fewer hand-tuned weights, more principled scoring.

- **Date-aware ranking & latest-fact selection** — recent facts are prioritized while older context stays reachable, and superseded facts give way to the latest answer. See [Recall Operations](/docs/reference/api/recall-operations/) and [Hybrid Search](/docs/core-concepts/hybrid-search/).
- **Configurable recency** — the recency decay window and curve are now tunable, alongside an optional relative-recency re-rank. See the [Recall Tuning](/docs/core-concepts/recall-tuning/) guide.
- **Tag-score cap** — the tag-score denominator can be capped to remove query-length bias (opt-in). See [Recall Tuning](/docs/core-concepts/recall-tuning/).
- **Relevance gate** — query-independent scoring is gated on topical evidence within the tag scope, cutting low-signal matches. See [Recall Tuning](/docs/core-concepts/recall-tuning/).
- **`state_mode=current|history`** — recall can now return only current memories or include superseded/invalidated ones for audit timelines. See [Recall Operations](/docs/reference/api/recall-operations/).
- **Metadata sidecar search** and metadata + `updated_at` surfaced in the detailed recall format.

### Bulk memory associations

A single API call can now create or update many memory relationships at once — far faster for batch graph building. See [Relationship Operations](/docs/reference/api/relationships/).

### Admin backup endpoint

A new admin endpoint exports your memories for backup and recovery. See [Admin Operations](/docs/reference/api/admin/) and [Backup & Recovery](/docs/operations/backup/).

### Consolidation: entity dedup & identity synthesis

Consolidation gained entity deduplication and identity synthesis, plus hardened entity cleanup/repair tooling, so the graph collapses duplicate people/tools/entities more reliably. See [Consolidation & Decay](/docs/core-concepts/consolidation/).

### Enrichment metrics

`/enrichment/status` now exposes the classification **fallback-rate** so you can see how often enrichment falls back from the LLM classifier. See [Enrichment Pipeline](/docs/architecture/enrichment/) and [Health & Analytics](/docs/reference/api/health/).

### Recall Quality Lab

A new contributor/maintainer harness tunes recall scoring against a **clone of real data** instead of guesswork — generate a test set with known answers, then measure Recall@K / MRR / NDCG with a statistical comparison to tell a real improvement from noise. It is not required to run AutoMem. See [Hybrid Search](/docs/core-concepts/hybrid-search/) and [Research & Motivation](/docs/research/).

## AutoMem server 0.16.1 (patch)

A stability follow-up to the 0.16.0 ranking overhaul:

- **Confirmed graph writes** — memory-graph writes now require confirmation rather than assuming success.
- **Placeholder-fallback rejection** — the API rejects problematic placeholder values instead of silently accepting them.
- **Vector candidate fetching optimized** and context-tag candidate retrieval widened, with metadata sidecar budgets preserved. See [Recall Tuning](/docs/core-concepts/recall-tuning/).
- **`MetaPattern` artifacts excluded from drift accounting** — consolidation summaries no longer trigger false positives in `/admin/sync` drift checks. See [Recall Tuning](/docs/core-concepts/recall-tuning/#internal-artifact-types).

---

## mcp-automem 0.16.0 to 0.19.3

- **More clients:** installers for the Grok Build CLI, GitHub Copilot CLI, and VS Code, and a fuller Grok Build desktop app (formerly Cursor) setup that can install as a plugin. See [Platform Installers](/docs/cli/platform-installers/).
- **Easier setup:** the guided installer has clearer steps, finds a local Docker server on a changed port, and recovers when a port is taken. See [Guided Cloud Setup](/docs/cli/guided-cloud-setup/).
- **Recall responses:** previews of long memories, a size limit on the whole response, and errors that the client can recognize as errors.

---

## mcp-automem 0.15.0

### Two new install paths

- **Hermes Agent** — AutoMem now installs into the Hermes terminal agent as MCP tools, a native memory provider, or both. See the [Hermes guide](/docs/platforms/hermes/).
- **Guided cloud installer** — the installer can stand up a hosted backend (InstaPods or Railway) and capture the endpoint + token for you. See [Guided Cloud Setup](/docs/cli/guided-cloud-setup/).

### Plugin-first Claude Code

`claude-code` now installs as a Claude Code **plugin** that bundles the MCP server + hooks, replacing the manual settings-level wiring (still available as an option). Legacy hook entries are auto-migrated on re-run. New versions install themselves once you [turn on auto-update](/docs/platforms/claude-code/#update-the-plugin). See the [Claude Code guide](/docs/platforms/claude-code/).

### Smarter storage hooks

The Stop hook now uses an **LLM-judged storage nudge** instead of mechanically capturing build/test/deploy output — durable facts are stored by the model per the shared memory policy. See [Memory Rules & Patterns](/docs/best-practices/memory-rules/).

### Supersede memory mode

`store_memory` can supersede an existing memory — store a correction and invalidate the old fact in one step. See [Memory Operations](/docs/reference/api/memory-operations/).

### Leaner recall responses

Summary-first, token-aware budgeted recall formats keep responses well under the response-size cap so recalls don't flood an agent's context. See [Recall Operations](/docs/reference/api/recall-operations/).

---

## Upgrade notes

### Upgrading the server to 0.17.0

| Change | Impact | What to do |
|---|---|---|
| The API needs `AUTOMEM_API_TOKEN` | Without it, API requests and `/health` return `503`, and a Railway deployment fails its health check | Set the token before you upgrade. See [Authentication](/docs/reference/authentication/#503-api-token-not-configured) |
| The bridge ignores tokens in URLs | Connectors that use `?api_token=` get `401` | Move the token to a header, or sign in with OAuth. See [Authentication](/docs/reference/authentication/) |
| The bridge has no default token | Clients that sent no token and relied on the bridge's own `AUTOMEM_API_TOKEN` get `401` | Give each client a token or use OAuth |
| The bridge checks the hostname | A bridge behind a custom domain or a proxy returns `403 Invalid Host`. `localhost` and its Railway domains keep working | Set `MCP_ALLOWED_HOSTS` to the hostname before you upgrade. See [MCP Bridge](/docs/architecture/mcp-bridge/#host-and-origin-checks) |
| `limit` includes expanded memories | Recall with expansion can return fewer memories | Raise `limit` if you need more |
| Original-text search starts empty | Memories stored before the upgrade are not in the new index | Optional: run the [backfill script](/docs/reference/api/recall-operations/#original-text-search) |
| `VECTOR_SIZE_AUTODETECT=false` is strict | The server stops at startup if `VECTOR_SIZE` doesn't match the collection | Fix the mismatch first. See [Troubleshooting](/docs/operations/troubleshooting/) |
| Docker Compose pins FalkorDB to `v4.20.7` | Earlier files used `latest`, which has been FalkorDB 6 since 2026-09-29. FalkorDB 4.x may not start on data written by 6 | Check which version you run and set the image to match before you upgrade. See [Docker Compose](/docs/deployment/docker/#service-details) |
| Railway config files removed | The repository no longer has `railway.json` or `railway.toml` | If you deploy from a fork, set the build and health check in Railway. See [Railway](/docs/deployment/railway/) |

### Earlier changes

| Change | Impact | What to do |
|---|---|---|
| `AUTOMEM_ENDPOINT` → `AUTOMEM_API_URL` | The endpoint variable was renamed (the old name still works as a fallback) | Prefer `AUTOMEM_API_URL` in new configs. See [Environment Variables](/docs/getting-started/environment-variables/). |
| Installer permission scope tightened | The installer now merges only the six `mcp__memory__*` entries instead of granting broad Bash/file-tool permissions; re-running removes the four hook-era grants | Re-run the installer to adopt the narrower permission set |
| Hooks no longer auto-capture results | Build/test/deploy output is no longer mechanically stored; the model stores durable facts instead | No action required; expect fewer, higher-signal memories |

---

## Next steps

- **Install or upgrade** — [Quick Start](/docs/getting-started/quick-start/) (`curl -fsSL get.automem.ai | sh`).
- **Connect another client** — [Platform Installers](/docs/cli/platform-installers/).
- **Hosted backend** — [Guided Cloud Setup](/docs/cli/guided-cloud-setup/).
