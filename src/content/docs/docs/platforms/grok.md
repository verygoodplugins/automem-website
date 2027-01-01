---
title: Grok
description: Add AutoMem memory to Grok Build, Grok Bot and grok.com.
sidebar:
  order: 8
---

Grok is more than one product, and each connects to AutoMem its own way.

| Product | How it connects | Credentials | Tools |
|---|---|---|---|
| [Grok Build desktop app](/docs/platforms/cursor/) (formerly Cursor) | Guided installer (`--clients cursor`) or marketplace | API key or OAuth | Six, or two with **Read only** |
| [Grok Build](#grok-build) CLI (`grok`) | Native entry in `~/.grok/config.toml` (`--clients grok`) | API key or OAuth | Six, or two with **Read only** |
| [Grok Bot](#grok-bot) | **AutoMem (remote)** syncs from the Grok Build desktop app | Separate OAuth sign-in in Grok Bot | Six, [including delete](#delete_memory-on-grok-bot), or two with **Read only** |
| [grok.com](#remote-mcp-bridge) | Custom connector at `/mcp` | OAuth | Six, or two with **Read only** |

---

## Finish setup after the installer

These steps are for the **Grok Build CLI**. For the editor, [finish setup in the desktop app](/docs/platforms/cursor/#finish-setup-after-the-installer). For Grok Bot, [sign in to the synced plugin](#sign-in-to-the-synced-plugin).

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
- **Downloaded Compose file:** use the key you set in `.env` beside `compose.yaml`. Only the source checkout defaults to `test-token`.
- **InstaPods:** it is the key in the email you got.

Never put the token in a URL. If you don't know which connection you have, see [Choose Your Connection](/docs/getting-started/choose-your-connection/).

---

## Grok Build

The optional [Grok Build CLI plugin](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/plugins/automem/README.md#codex-and-grok-build) adds the memory skill and commands only. Run the installer to connect the memory tools.

The Grok Build CLI loads MCP servers from `~/.grok/config.toml` first, then from any Claude and Cursor configs on the machine. AutoMem needs the native entry. An imported one can start the server without its `AUTOMEM_*` environment. The server then falls back to `http://127.0.0.1:8001`, and every call fails with `Mcp error: -32603: fetch failed`.

### Install

```bash
# Guided installer, pointed at a service you already run
npx @verygoodplugins/mcp-automem@latest install --target existing --clients grok \
  --endpoint https://your-automem.up.railway.app --api-key "$AUTOMEM_API_KEY"

# Or the Grok command by itself
npx @verygoodplugins/mcp-automem@latest grok \
  --endpoint https://your-automem.up.railway.app --api-key "$AUTOMEM_API_KEY"
```

The interactive installer offers **On this computer** (Docker) first. Without `--clients` it asks about each tool it detects, including the Grok Build CLI when `~/.grok` exists. For an unattended install, include `--clients grok` explicitly.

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

To set it up by hand, copy [`templates/grok/config.toml`](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/templates/grok/config.toml).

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

### Sign in to the synced plugin

Install **AutoMem (remote)** once in the **Grok Build desktop app**. The plugin syncs automatically to Grok Bot as an HTTP connector. Your OAuth sign-in stays in Grok Build.

1. [Import the marketplace in Grok Build](/docs/platforms/cursor/#install-from-the-marketplace), enter the bridge URL ending in `/mcp`, leave the token field blank and sign in. If you've already done this, skip to step 2.
2. Open Grok Bot with the same account. On the AutoMem connect card, click to sign in again.
3. On [your bridge's sign-in page](/docs/getting-started/choose-your-connection/#read-only-or-read-and-write), choose **Read and write** to save memories or **Read only** to recall them. Paste your [AutoMem API token](#find-your-api-token) and choose **Connect**. Keep the token out of chat.
4. In a new conversation, ask Grok Bot to recall a memory. Check that `recall_memory` succeeds. An empty result is fine. A health check alone can't verify your key.

When the card says **Connected**, you can skip **Add account**. Use **Manage** to review the existing connection.

<img src="/img/docs/grok-bot-connected.png" width="422" height="131" loading="lazy" alt="AutoMem card in Grok Bot after authorization, showing Connected · 1 account, Add account and Manage" />

This route was verified on desktop with OAuth. Mobile setup, header authentication and the plugin's hooks in Grok Bot haven't been verified.

### Other ways to connect

If you don't have an MCP bridge, the **AutoMem** plugin uses a command-based server. This route hasn't been verified since the marketplace split into two plugins. Look under **Connect apps**. The Bot computer needs Node.js and access to your HTTPS API. `localhost` on the Bot computer isn't your machine.

Enter the base address, such as `https://your-automem.up.railway.app`, in **AutoMem API URL**. It is not the bridge's `/mcp` URL. The key is the `AUTOMEM_API_TOKEN` of your memory service. Enter it in **AutoMem API key**.

<span id="five-tools-not-six"></span>

### `delete_memory` on Grok Bot

Each plugin's tool list ([local](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/plugins/automem/.cursor-plugin/plugin.json#L53-L59), [remote](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/plugins/automem-remote/.cursor-plugin/plugin.json#L47-L53)) leaves out `delete_memory`. That list is a request, not a block. Grok Bot exposes `delete_memory` with **Read and write**. Keep its permission prompt on or switch the tool off. Deleting by tag has no dry run. Fix a wrong memory with `update_memory`.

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

A custom server also exposes `delete_memory` when it runs with your API key.

### An entry that says "Deprecated Claude Code plugin"

That's an older copy of the plugin's metadata, which Grok Bot can keep after the plugin itself was updated. Reinstalling the same copy changes nothing. Use a catalog refresh or update if your app has one. Avoid registering the same server twice. If you already have the synced connector, use [its connect card](#sign-in-to-the-synced-plugin) before trying a custom server.

---

<span id="remote-mcp-sidecar"></span>

## Remote MCP bridge

For a custom connector on grok.com or Grok Bot, use the [remote MCP bridge](/docs/architecture/mcp-bridge/). With the setup below they sign in with OAuth. That takes a bridge on [AutoMem v0.17.0](https://github.com/verygoodplugins/automem/releases/tag/v0.17.0) or later, with OAuth turned on.

For Grok Bot, OAuth is confirmed through [the synced marketplace plugin](#sign-in-to-the-synced-plugin). The custom connector steps below haven't been verified separately.

1. Turn on OAuth. It stays off until the bridge has `MCP_OAUTH_SECRET` and a public address. The steps are in [Turn on OAuth](/docs/getting-started/choose-your-connection/#turn-on-oauth).
2. Add the server.
   - **grok.com:** open **Connectors**, select **New Connector**, then **Custom**, and enter `https://your-mcp-bridge.up.railway.app/mcp`.
   - **Grok Bot:** in **Connect apps**, choose **Add a custom connector**. Enter a name, choose **Remote HTTPS**, enter your bridge URL ending in `/mcp` as **Server URL** and select **Add plugin**. For the verified route, use the [synced plugin](#sign-in-to-the-synced-plugin) instead.
3. On the AutoMem page that opens, choose **Read and write** or **Read only**, paste your AutoMem API token and select **Connect**.

Your own bridge serves that page. Grok gets tokens the bridge issued and never sees the API token.

**Read only** leaves Grok with `recall_memory` and `check_database_health`. There's no setting in between. **Read and write** includes `delete_memory`. To change the choice, remove the connector and sign in again. To end a connection from the bridge's side, see [OAuth sign-in](/docs/architecture/mcp-bridge/#oauth-sign-in).

:::caution
Grok can reuse an existing sign-in. If the connection is unexpected, [check that your bridge rejects requests without a token](/docs/reference/authentication/#close-an-open-mcp-bridge).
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
- The [guided installer](/docs/getting-started/quick-start/) sets up the Grok Build CLI and desktop app separately
