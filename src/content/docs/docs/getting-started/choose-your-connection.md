---
title: Choose Your Connection
description: Pick how your AI app reaches AutoMem. Local, remote with OAuth sign-in, or remote with a header.
sidebar:
  order: 2
---

Every AI app reaches AutoMem in one of three ways. This page helps you pick one, and [What each host supports](#what-each-host-supports) links to the steps for each app.

:::note[Versions]
OAuth sign-in needs [AutoMem v0.17.0](https://github.com/verygoodplugins/automem/releases/tag/v0.17.0) or later on the MCP bridge. Use `mcp-automem` 0.20.0 or later for guided remote setup and 0.21.0 or later for the separate local and remote plugins in the Grok Build marketplace.
:::

---

## Three ways to connect

**Local** runs the `mcp-automem` package on the same machine as the app. The two remote modes connect the app to the [MCP bridge](/docs/architecture/mcp-bridge/), a separate service that you deploy next to AutoMem.

<figure class="am-fig connection-map" role="group" aria-label="The three ways an app reaches AutoMem, and which address each one uses">
<div class="fig-card">
<p class="eyebrow">Local</p>
<div class="flow">
<div class="node"><b>Your app</b><span class="muted">any app that can run npx</span></div>
<span class="arr" aria-hidden="true"></span>
<div class="node"><b>mcp-automem</b><span class="muted">started by the app</span></div>
<span class="arr" aria-hidden="true"></span>
<div class="node api"><b>AutoMem</b><code class="gold">https://your-automem…</code></div>
</div>
<p class="keep"><span>You enter: <b class="gold">AutoMem API URL</b> and API key</span><span>The app keeps: <b>the API key</b></span></p>
<p class="hint muted">With Docker on this computer, the API URL is <code>http://127.0.0.1:8001</code>.</p>
</div>
<div class="fig-card">
<p class="eyebrow">Remote, OAuth</p>
<div class="flow">
<div class="node"><b>Your app</b><span class="muted">you sign in once</span></div>
<span class="arr" aria-hidden="true"></span>
<div class="node mcp"><b>MCP bridge</b><code class="violet">https://…/mcp</code></div>
<span class="arr" aria-hidden="true"></span>
<div class="node"><b>AutoMem</b><span class="muted">the bridge calls it for you</span></div>
</div>
<p class="keep"><span>You enter: <b class="violet">Remote MCP URL</b></span><span>The app keeps: <b>its own sign-in, never your API token</b></span></p>
</div>
<div class="fig-card">
<p class="eyebrow">Remote, header</p>
<div class="flow">
<div class="node"><b>Your app</b><span class="muted">sends the token every time</span></div>
<span class="arr" aria-hidden="true"></span>
<div class="node mcp"><b>MCP bridge</b><code class="violet">https://…/mcp</code></div>
<span class="arr" aria-hidden="true"></span>
<div class="node"><b>AutoMem</b><span class="muted">checks the token</span></div>
</div>
<p class="keep"><span>You enter: <b class="violet">Remote MCP URL</b> and API token</span><span>The app keeps: <b>the API token</b></span></p>
</div>
</figure>

| Mode | What you enter | What the app stores | Use it when |
|---|---|---|---|
| **Local** | The AutoMem API URL and API key | The API key | You run local Docker, or the app can't reach a bridge |
| **Remote, OAuth** | The bridge's `/mcp` URL | Tokens your bridge issues: access for 1 hour, refresh for 90 days | You have a public bridge with OAuth on, and the app can sign in |
| **Remote, header** | The bridge's `/mcp` URL and your API token | The API token, sent as `X-API-Key` or `Authorization: Bearer` | The run has nobody to sign in, or the app has no other remote option |

---

## Two URLs

AutoMem has two addresses, and they are easy to mix up. No field takes both.

| Name | Looks like | Variable | Token variable |
|---|---|---|---|
| AutoMem API URL | `https://your-automem.up.railway.app` | `AUTOMEM_API_URL` | `AUTOMEM_API_KEY` |
| Remote MCP URL | `https://your-mcp-bridge.up.railway.app/mcp` | `AUTOMEM_MCP_URL` | `AUTOMEM_MCP_TOKEN` |

The secret is the same on both sides: the `AUTOMEM_API_TOKEN` of your AutoMem service. Only the address and the variable name differ. Never put the token in a URL.

`AUTOMEM_MCP_URL` and `AUTOMEM_MCP_TOKEN` are for the installer in `mcp-automem` 0.20.0 or later:

- `AUTOMEM_MCP_URL` replaces `--mcp-url` in a run with `--transport remote` or `--auth`.
- `AUTOMEM_MCP_TOKEN` is for `--auth header`. With OAuth you sign in instead.

The Grok Build desktop marketplace plugin doesn't read these variables from your shell. Enter the bridge's URL in [its form](/docs/platforms/cursor/#the-plugins-form). Before 0.20.0, enter the URL and token in the app's own MCP settings.

---

## Which one to use

Pick in this order:

1. **Local Docker means Local.**
2. **A bridge with OAuth on, and an app that can sign in, means Remote, OAuth.**
3. **If your app can run the local MCP server, use Local as the fallback.** For a cloud-only app, [turn on OAuth](#turn-on-oauth) or use a header if the app supports one.

Web and phone apps, such as ChatGPT on the web, grok.com and Claude.ai, can't use Local, so turn on OAuth on your bridge first. Claude.ai can also send a header. An app that can neither sign in nor run `npx`, such as ElevenLabs, needs Remote, header.

Up to `mcp-automem` 0.19, the installer sets up Local only. For a remote mode, add the bridge's `/mcp` URL in the app itself. These pages have the steps: [Claude.ai and Claude Desktop](/docs/platforms/claude-web/), [ChatGPT](/docs/platforms/chatgpt/), [grok.com](/docs/platforms/grok/#remote-mcp-bridge), [ElevenLabs](/docs/platforms/elevenlabs/) and the [Copilot coding agent](/docs/platforms/github-copilot/). For any other app, follow its own documentation for adding a remote MCP server.

From `mcp-automem` 0.20.0, the installer follows the same order. `--transport`, `--auth` and `--mcp-url` set the mode yourself, and a flag always wins. Earlier versions ignore those flags without an error. The installer never picks header mode on its own. A run with `--yes` or without a terminal stays on Local unless you pass a flag.

---

## Local Docker only

The Docker stack on your machine has no MCP bridge, so skip everything on this page about remote modes. Connect each app with:

- **API URL:** `http://127.0.0.1:8001`, unless you changed the port
- **API key:** the `AUTOMEM_API_TOKEN` your stack runs with, normally set in its `.env`. The [downloadable Compose file](/docs/getting-started/docker/#prebuilt-image) requires you to set one. Only the source checkout defaults to `test-token`

The guided installer can start the stack and connect your apps in one go. It generates a token, saves it as `AUTOMEM_API_TOKEN` in `~/.automem/server/.env`, and sets it up in the apps you pick:

```bash
npx @verygoodplugins/mcp-automem@latest install --target local
```

Before `mcp-automem` 0.20.0, the Claude Code plugin doesn't get the token. In Claude Code, run `/plugin configure automem@verygoodplugins-mcp-automem` and enter it as the API key.

Claude Desktop and ChatGPT desktop can reach an address on your machine. Claude and ChatGPT on the web or your phone, and other cloud apps, can't. To use those cloud apps, [deploy AutoMem online](/docs/deployment/railway/) first.

---

## Turn on OAuth

Open the bridge's log and look for `oauth_enabled`. If it's there, OAuth is already on and you can skip these steps. If it isn't, check that the bridge runs AutoMem v0.17.0 or later, because older bridges have no OAuth.

OAuth is off until you set a secret on the bridge.

<figure class="am-fig oauth-log" role="group" aria-label="What each bridge log line means">
<div class="fig-card on">
<p><span class="state">✓ OAuth is on.</span> Skip these steps.</p>
<pre>{"level":"info","msg":"<b>oauth_enabled</b>","issuer":"https://your-mcp-bridge.up.railway.app"}</pre>
</div>
<div class="fig-card partial">
<p><span class="state">! Secret set, no public address.</span> Add a domain (step 3), then redeploy.</p>
<pre>{"level":"warn","msg":"<b>oauth_disabled</b>","reason":"MCP_OAUTH_SECRET is set but there is no public URL; set MCP_PUBLIC_URL or give the service a domain"}</pre>
</div>
<div class="fig-card off">
<p><span class="state">– No oauth line at all.</span> No secret yet (start at step 1), or a bridge older than v0.17.0.</p>
<pre>{"level":"info","msg":"mcp_bridge_listening","port":"8080"}</pre>
</div>
</figure>

1. Generate a secret of at least 32 characters:

   ```bash
   openssl rand -base64 48
   ```

2. Set it as `MCP_OAUTH_SECRET` on the bridge service. Protect it like the API token. Changing it later ends every OAuth connection.
3. Make sure the bridge has a public domain, then redeploy it. On Railway it reads its generated domain at startup, so a domain added later needs another redeploy. With a custom domain, or on any other host, also set `MCP_PUBLIC_URL`, for example `https://memory.example.com`.
4. Check the bridge's log for `oauth_enabled`. `oauth_disabled` means it has no public address yet.

On AutoMem v0.18.0 or later you can also set `AUTOMEM_MCP_URL` on the **API service** to the public HTTPS URL ending in `/mcp`. The installer can then find it in the public `/health` response. This does not enable OAuth by itself.

OAuth doesn't remove the API token. You paste it once per connection, on a page your own bridge serves, and the app never sees it.

---

## Read only or read and write

Check that the bridge address belongs to your deployment and that the app and return address match the sign-in you started. Enter your **AutoMem API token** here. Choose what this app may do, then select **Connect**.

<img src="/img/docs/bridge-oauth-access.png" width="448" height="571" loading="lazy" alt="OAuth page for Example Assistant with an empty AutoMem API token field and the two access choices" />

The screenshot uses a sample app. Your app name and return address will differ. Each sign-in gets its own permissions.

- **Read and write** gives the app all six tools. That includes `delete_memory`.
- **Read only** gives it `recall_memory` and `check_database_health`. It can't store anything.

To change the choice, remove the connection in the app and sign in again. A header has no such choice and always gets full access.

---

## What each host supports

"Start with" is the mode to try first when your AutoMem is deployed online. With [local Docker only](#local-docker-only), use Local.

The table includes manual connections as well as installer options. Use `cursor` for the desktop app and `grok` for the CLI when specifying `--clients`.

| Host | Local | Remote, OAuth | Remote, header | Start with |
|---|---|---|---|---|
| [Claude Code](/docs/platforms/claude-code/) | Yes, `automem` plugin | Yes, `automem-remote` plugin | Yes, `automem-remote` plugin | Remote, OAuth |
| [Claude Desktop](/docs/platforms/claude-desktop/) | Yes, desktop extension | Yes, [custom connector](/docs/platforms/claude-web/) | Yes, [custom connector](/docs/platforms/claude-web/) | Remote, OAuth |
| [Claude.ai and mobile](/docs/platforms/claude-web/) | No | Yes | Yes | Remote, OAuth |
| [Grok Build desktop (formerly Cursor)](/docs/platforms/cursor/) | Yes | Yes | Yes | Remote, OAuth |
| [Codex](/docs/platforms/codex/) | Yes | Yes | Yes | Remote, OAuth |
| [ChatGPT desktop](/docs/platforms/chatgpt/#chatgpt-desktop) | Yes, shares Codex's settings | Yes | Yes | Remote, OAuth |
| [ChatGPT on the web and your phone](/docs/platforms/chatgpt/) | No | Yes | No | Remote, OAuth |
| [Grok Build CLI](/docs/platforms/grok/#grok-build) | Yes | Yes | Yes | Remote, OAuth |
| [grok.com](/docs/platforms/grok/#remote-mcp-bridge) | No | Yes | No | Remote, OAuth |
| [Grok Bot](/docs/platforms/grok/#grok-bot) | Yes, public API URL only | Yes, via `automem-remote` plugin | Unverified | Remote, OAuth |
| [Copilot CLI](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/INSTALLATION.md#github-copilot-cli-and-vs-code) | Yes | Yes | Yes | Remote, OAuth |
| [Copilot in VS Code](https://github.com/verygoodplugins/mcp-automem/blob/371bbefa84935daced05c380583f017fc7fd6e98/INSTALLATION.md#github-copilot-cli-and-vs-code) | Yes | Yes | Yes | Remote, OAuth |
| [Copilot coding agent](/docs/platforms/github-copilot/) | Yes, public API URL only | No | Yes | Local |
| [Hermes](/docs/platforms/hermes/) | Yes | Yes | Yes | Remote, OAuth |
| [Antigravity](/docs/platforms/antigravity/) | Yes | Yes | Yes | Remote, OAuth |
| [OpenClaw](/docs/platforms/openclaw/) | Yes | Yes | Yes | Local |
| [ElevenLabs Agents](/docs/platforms/elevenlabs/) | No | No | Yes | Remote, header |

"Unverified" means nobody has confirmed it with AutoMem yet. For OpenClaw, Antigravity and ChatGPT desktop, the remote "Yes" comes from the vendor's documentation and has not been run against AutoMem. The AutoMem installer and plugin support only Local for OpenClaw. For Grok Bot, [install AutoMem (remote) in Grok Build desktop](/docs/platforms/cursor/#install-from-the-marketplace). The plugin syncs automatically. [Sign in again in Grok Bot](/docs/platforms/grok/#sign-in-to-the-synced-plugin). The older command-based route ran on the Bot computer, but the new local plugin has not been verified there.

"Public API URL only" means the package runs on a cloud machine, so `localhost` there isn't your computer. Give it the public `https://` address of your AutoMem API.

---

## What a v0.17 bridge leaves out

On [AutoMem v0.18.0](/docs/architecture/mcp-bridge/) the bridge uses the packaged tools and supports the features below. Upgrade the bridge itself to get them. Updating a local client leaves your bridge unchanged.

All six tools work over a v0.17 bridge, but its tools don't offer everything the local package does:

- **Replacing a memory with `supersedes_memory_id`.** The bridge drops the field without an error, so the old memory stays current. Store the new memory, then link the old one to it with `INVALIDATED_BY`.
- **Storing several memories in one call.** Store them one at a time.
- **Deleting by tag.** Delete by ID.
- **Extra properties on a link,** such as `reason` or `context`. The tool doesn't list them.
- **`t_valid` and `t_invalid` on `update_memory`.** The tool doesn't list them.

If you can’t upgrade a v0.17 bridge yet, use Local for an app that needs these features.

---

## Check that it works

Ask the app something only your memories can answer, such as "What do you remember about me?", and check that `recall_memory` ran without an authentication error. Finding nothing is fine on a new install.

Don't rely on `check_database_health` for this. A health check passes with a wrong token, because it never tests the token.

An existing OAuth session can reconnect without a prompt. If you weren’t expecting access, [check the bridge with a request that sends no token](/docs/reference/authentication/#close-an-open-mcp-bridge). It should return `401`.

---

## End a connection

Remove AutoMem in the app. That disconnects the app and leaves your memories alone.

To cut off more than one app, change a secret on the server:

- **Every OAuth connection:** change `MCP_OAUTH_SECRET` on the bridge.
- **Every connection of any kind:** rotate `AUTOMEM_API_TOKEN` on the AutoMem service. Local and header connections need the new value. OAuth apps have to sign in again within the hour.

To end one OAuth connection, or all sign-ins before a date, see the table under [OAuth sign-in](/docs/architecture/mcp-bridge/#oauth-sign-in).
