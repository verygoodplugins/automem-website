---
title: Grok
description: Add AutoMem memory to Grok Build, Grok Bot and grok.com.
sidebar:
  order: 8
---

Grok is more than one product, and each connects to AutoMem its own way.

| Product | How it connects | Credentials | Tools |
|---|---|---|---|
| [Grok Build](#grok-build), xAI's CLI | Local stdio server, or the MCP bridge. Both are registered in `~/.grok/config.toml` | API key in the config file, or OAuth sign-in | All six, or two with **Read only** |
| [Grok Bot](#grok-bot), desktop and mobile | The AutoMem plugin, which runs the same server on the cloud Bot computer | API key in the plugin's form | Five, and [maybe `delete_memory`](#delete_memory-on-grok-bot) |
| [grok.com, or Grok Bot again](#remote-mcp-bridge) | The remote MCP bridge at `/mcp` | OAuth sign-in | All six, or two with **Read only** |

---

## Finish setup after the installer

The installer sets up [Grok Build](#grok-build), xAI's CLI. For the other two, go to [Grok Bot](#grok-bot) or [grok.com](#remote-mcp-bridge).

### MCP bridge with OAuth

This needs `mcp-automem` 0.20.0 or later and a bridge with [OAuth turned on](/docs/getting-started/choose-your-connection/#turn-on-oauth).

1. Start a new Grok session, run `/mcps`, select `memory` and press `i`.
2. On the page that opens, choose **Read and write**, paste your [AutoMem API token](#find-your-api-token) and select **Connect**. With **Read only**, Grok can't store memories.
3. Start another new session and ask: "What do you remember about me?"

It works when Grok calls `recall_memory` without an authentication error. An empty answer is fine on a new server.

To move from a local connection to a bridge, run the installer again:

```bash
npx @verygoodplugins/mcp-automem@latest install --target existing \
  --clients grok --mcp-url https://your-mcp-bridge.up.railway.app/mcp
```

### Local connection

The installer has saved your API URL and API key in `~/.grok/config.toml`, so there is no sign-in. Start a new Grok session and ask the same question. To change the URL or key, run the installer again.

### Find your API token

It is the `AUTOMEM_API_TOKEN` of your AutoMem server. The sign-in page and the **API key** field both take this value.

- **Railway:** open the `automem` service, then **Variables**.
- **Docker, set up by the installer:** look in `~/.automem/server/.env`.
- **Docker Compose, started by hand:** it is `test-token` unless you set your own.
- **InstaPods:** it is the key in the email you got.

Never put the token in a URL. If you don't know which connection you have, see [Choose Your Connection](/docs/getting-started/choose-your-connection/).

---

## Grok Build

Grok Build loads MCP servers from `~/.grok/config.toml` first, then from any Claude and Cursor configs on the machine. AutoMem needs the native entry. An imported one can start the server without its `AUTOMEM_*` environment. The server then falls back to `http://127.0.0.1:8001`, and every call fails with `Mcp error: -32603: fetch failed`.

### Install

```bash
# Guided installer, pointed at a service you already run
npx @verygoodplugins/mcp-automem@latest install --target existing --clients grok \
  --endpoint https://your-automem.up.railway.app --api-key "$AUTOMEM_API_KEY"

# Or the Grok command by itself
npx @verygoodplugins/mcp-automem@latest grok \
  --endpoint https://your-automem.up.railway.app --api-key "$AUTOMEM_API_KEY"
```

Without `--target existing` the guided installer asks where AutoMem should run, and its first choice is a new hosted service. Without `--clients` it lists every agent and ticks the ones it finds, Grok included when `~/.grok` exists.

The `grok` command sets up a local connection only. Both commands above write two things:

- `[mcp_servers.memory]` in `~/.grok/config.toml`, with `AUTOMEM_API_URL`, `AUTOMEM_API_KEY` and `AUTOMEM_PROCESS_TAG=grok:memory` in its `env` table
- An AutoMem rules block in `~/.grok/AGENTS.md`, which Grok loads in every session

**Options of the `grok` command:**

| Flag | What it sets | When omitted |
|---|---|---|
| `--endpoint <url>` | AutoMem API URL | `AUTOMEM_API_URL` or `AUTOMEM_ENDPOINT`, then the URL already in `config.toml`, then `http://127.0.0.1:8001` |
| `--api-key <token>` | AutoMem API key | `AUTOMEM_API_KEY` or `AUTOMEM_API_TOKEN`, unless the URL variable beside it points at a different service. Then the key already in `config.toml`, if the URL hasn't changed |
| `--rules <path>` | Rules file to update | `AGENTS.md` in the Grok home |
| `--dir <path>` | Grok home | `$GROK_HOME`, then `~/.grok` |
| `--dry-run` | Reports whether the entry would be added, updated or left alone | Writes for real |

Pass the key that belongs to the endpoint you pass. A key given with `--api-key` is used as it is, so an old one in your shell would go to the new service. Without the flag, the installer skips a shell key whose URL variable names a different service, and it reuses the key in `config.toml` only when the URL hasn't changed.

The installer edits only the `[mcp_servers.memory]` table, so the rest of `config.toml` keeps its comments and formatting. If it can't edit the table in place it says so and rewrites the whole file. Each change saves a backup first. It won't replace a `memory` server that isn't AutoMem's.

To set it up by hand, copy [`templates/grok/config.toml`](https://github.com/verygoodplugins/mcp-automem/blob/da55f06c1d10b063ee688f6c715770cd04edb945/templates/grok/config.toml).

:::caution
If `disabled_mcp_servers` in `config.toml` lists `"memory"`, Grok ignores the entry. The installer warns when it sees that. Take the name out of the list.
:::

### Verify

```bash
grok mcp list
# memory: npx -y @verygoodplugins/mcp-automem@latest
```

Start a new Grok session, because a running one keeps its old MCP process. The tools show up as `memory__recall_memory`, `memory__store_memory` and so on. Find them with `search_tool` and call them with `use_tool`.

### Uninstall

```bash
npx @verygoodplugins/mcp-automem@latest uninstall grok

# Preview without changing files
npx @verygoodplugins/mcp-automem@latest uninstall grok --dry-run
```

This removes the AutoMem-owned `mcp_servers.memory` entry and the rules block from `~/.grok/AGENTS.md`, or from the file you pass with `--rules`. A `memory` server that isn't AutoMem's is left alone.

### Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `fetch failed` or `ECONNREFUSED 127.0.0.1:8001` | The server came from a Claude or Cursor import, which dropped the `AUTOMEM_*` environment | Run the `grok` command so the native entry in `config.toml` wins |
| Works after a change in the `/mcps` screen, fails in the next session | That screen only changes the running session | Write the entry to `config.toml` with the `grok` command or `grok mcp add` |
| `grok mcp list` is empty but the tools still appear | Only the imported entry is loaded | Add the native `[mcp_servers.memory]` table so the environment is explicit |

---

## Grok Bot

Grok Bot is a separate product from Grok Build. Its desktop and mobile apps share account-level connections and one cloud Bot computer. A command-based MCP server runs on that computer, not on your phone or your Mac, so one install gives you memory on every device.

`localhost` on the Bot computer isn't your machine. Use an HTTPS AutoMem URL that the cloud can reach, such as a Railway deployment.

### Install the plugin

1. Open **Settings → Plugins** on desktop or mobile, search for **AutoMem** and choose **Add**. The plugin installs for the whole account.
2. In its form, enter **AutoMem API URL** and **AutoMem API key**. The URL is the base URL of the AutoMem API, such as `https://your-automem.up.railway.app`. It is not the bridge's `/mcp` URL. The key is the `AUTOMEM_API_TOKEN` of your memory service. From v0.17.0 the API refuses every memory request without it.
3. In a new conversation, ask the Bot to check AutoMem database health and to recall a memory. The health check passes without a key, so the recall is what proves the key works. An installed badge proves neither.

The plugin also adds a memory skill, an always-on memory rule and a session-start hook. The Bot computer needs Node.js to run the server.

These labels were checked against Grok Bot's docs on 2026-11-03. The mobile form hasn't been checked in a signed-in account.

<span id="five-tools-not-six"></span>

### `delete_memory` on Grok Bot

The plugin's tool list [leaves out `delete_memory`](https://github.com/verygoodplugins/mcp-automem/blob/da55f06c1d10b063ee688f6c715770cd04edb945/plugins/automem/.cursor-plugin/plugin.json#L55-L61). A Bot that reads mail and web pages can be steered by what it reads, and deleting by tag has no dry run.

That list is a request, not a block. Cursor's desktop app reads the same list and shows the tool anyway, and nobody has checked what Grok Bot does. If you see `delete_memory` there, switch it off or keep its permission prompt on. Fix a wrong memory with `update_memory`.

### If AutoMem isn't in the catalog

Ask the Bot to add it as a custom server:

```text
Add AutoMem as a command-based MCP server on your Bot computer using
`npx -y @verygoodplugins/mcp-automem@latest`. Ask me for the service URL and
API key using the secure configuration or secret form, pass them to the process as
AUTOMEM_API_URL and AUTOMEM_API_KEY, and check database health. Do not ask
me to paste the key into chat.
```

Then ask it to recall a memory. Database health passes without a key, so the recall is the real test.

That connects the memory tools without the plugin's skill, rule and hook. A custom server also exposes `delete_memory`.

### An entry that says "Deprecated Claude Code plugin"

That's an older copy of the plugin's metadata, which Grok Bot can keep after the plugin itself was updated. Reinstalling the same copy changes nothing. Use a catalog refresh or update if your app has one. Before you replace the plugin with a custom server, remove it through **Your plugins → AutoMem → … → Uninstall**, so the server isn't registered twice. Uninstalling removes the connection, not your memories.

---

<span id="remote-mcp-sidecar"></span>

## Remote MCP bridge

grok.com and Grok Bot can both connect to the [remote MCP bridge](/docs/architecture/mcp-bridge/) instead. Neither has a field for a request header, so they sign in with OAuth. That takes a bridge on [AutoMem v0.17.0](https://github.com/verygoodplugins/automem/releases/tag/v0.17.0) or later, with OAuth turned on.

Grok Bot OAuth through the `automem-remote` Cursor marketplace plugin has been confirmed: install **AutoMem (remote)** in Cursor with its bridge URL and a blank token, sign in with OAuth there, and the plugin syncs to Grok Bot as an HTTP connector. Grok Bot then needs its own OAuth sign-in on its connect card. `delete_memory` is exposed on Grok Bot (the plugin's tool list is not enforced there). Header auth on Grok Bot remains unverified.

The steps below cover adding the bridge as a custom connector directly on grok.com or as a custom MCP server on Grok Bot. That approach has not been separately verified.

1. Turn on OAuth. It stays off until the bridge has `MCP_OAUTH_SECRET` and a public address. The steps are in [Turn on OAuth](/docs/getting-started/choose-your-connection/#turn-on-oauth).
2. Add the server.
   - **grok.com:** open **Connectors**, select **New Connector**, then **Custom**, and enter `https://your-mcp-bridge.up.railway.app/mcp`.
   - **Grok Bot:** ask the bot to add a custom MCP server with that URL. It shows a connect card. Open it.
3. On the AutoMem page that opens, choose **Read and write** or **Read only**, paste your AutoMem API token and select **Connect**.

Your own bridge serves that page. Grok gets tokens the bridge issued and never sees the API token.

**Read only** leaves Grok with `recall_memory` and `check_database_health`. There's no setting in between. **Read and write** includes `delete_memory`. To change the choice, remove the connector and sign in again. To end a connection from the bridge's side, see [OAuth sign-in](/docs/architecture/mcp-bridge/#oauth-sign-in).

:::caution
If Grok connects without sending you to a sign-in page, stop. The bridge is answering requests that carry no token. [Close it](/docs/reference/authentication/#close-an-open-mcp-bridge) first.
:::

Two URLs are easy to mix up. The plugin's **AutoMem API URL** field takes the base URL of the AutoMem API. A connector takes the bridge's URL, which ends in `/mcp`.

The xAI API's remote MCP tool is different again. It takes a static header, so pass the token in the tool's `authorization` field.

### Verify

Ask Grok:

```text
Check the health of the AutoMem service
```

Then ask what it remembers about you, and check that it called `recall_memory`.

### Troubleshooting

- **The sign-in page never opens.** Look for `oauth_enabled` in the bridge's log. Without it, OAuth is off or the bridge is older than v0.17.0.
- **The sign-in page rejects your token.** It isn't the current `AUTOMEM_API_TOKEN` of the memory service.
- **`403 Invalid Host`.** The bridge doesn't know its own domain yet. See [403 Invalid Host](/docs/platforms/chatgpt/#403-invalid-host) on the ChatGPT page.
- **Grok asks you to sign in again.** The API token was rotated, `MCP_OAUTH_SECRET` changed, or the connection went unused for 90 days.

---

## Related

- [ChatGPT](/docs/platforms/chatgpt/) signs in to the same bridge with OAuth
- [Claude.ai and mobile](/docs/platforms/claude-web/) can use OAuth or a request header
- [Authentication](/docs/reference/authentication/) covers the API token and how to rotate it
- The [guided installer](/docs/getting-started/quick-start/) sets up Grok Build next to your other agents
