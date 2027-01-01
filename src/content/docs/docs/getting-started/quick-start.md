---
title: Quick Start
description: Set up AutoMem on your computer, connect your AI apps, and watch one remember something in a new chat.
sidebar:
  order: 1
---

Set up AutoMem on your computer, then watch it remember something.

:::tip[Want your AI to do this with you?]
Paste this into Claude Code or Codex, and it can run the steps for you. A chat app can't install anything, but it can guide you.

```text title="Copy this to your AI" wrap
Read https://automem.ai/skill.md and help me install AutoMem on this computer. I'm not technical, so explain each step in plain words and ask me before you change anything.
```
:::

<span id="setup-paths"></span>

## Will it work with my app?

| Your app | Works with this setup? |
|---|---|
| Claude Code, Codex, Grok Build, OpenClaw, Hermes | Yes. The installer connects them for you. |
| ChatGPT desktop | Yes. Say yes to **Codex** in the installer. [They share the same settings](/docs/platforms/chatgpt/#chatgpt-desktop). |
| Claude Desktop | Yes, with [one extra step](/docs/platforms/claude-desktop/#method-1-one-click-mcpb-install) at the end. |
| ChatGPT or Claude on the web or your phone | No. They need [AutoMem in the cloud](/docs/getting-started/choose-your-connection/). |

Using something else? [See every app](/docs/getting-started/choose-your-connection/#what-each-host-supports).

<span id="connect-your-agent"></span>

## Set it up

Install these three tools first, if you don't have them:

- [Node.js](https://nodejs.org/) runs the installer. You need version 20.19, 22.13 or 24 and later.
- [Git](https://git-scm.com/downloads) downloads AutoMem.
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) runs AutoMem, separate from the rest of your computer. It's free for personal use. Open it before you continue.

### 1. Run the installer

Open your terminal: **Terminal** on a Mac, **PowerShell** on Windows. Paste this and press Enter:

```bash
npx @verygoodplugins/mcp-automem install
```

### 2. Choose where to keep your memories

Press Enter to pick **On this computer**. The installer then suggests a folder for its files. Press Enter again to accept it.

![The installer asking "Where should AutoMem keep your memories?" with "On this computer (recommended)" selected](/img/docs/installer-target-select.png)

### 3. Choose your apps

The installer finds the apps you have and asks about each one. Say yes to the ones you want to share a memory. If one is missing, say yes to **Connect any other AI tools too?** and pick it there.

![The installer asking about Codex, Claude Code and Grok Build desktop, each answered Yes, then "Connect any other AI tools too?"](/img/docs/installer-local-agents.png)

### 4. Check the plan

Nothing changes until you approve it. Type `y` and press Enter to go ahead. Pressing Enter on its own cancels.

The first start can take several minutes, because AutoMem is being built and downloaded.

![The installer's plan for this computer, ending with the question "Apply this AutoMem install plan?"](/img/docs/installer-local-plan.png)

When it finishes, quit your AI app completely and open it again.

<span id="verify-it-worked"></span>
<span id="try-it-end-to-end"></span>

## Try it

In your AI app, send:

```text title="Chat 1 · Save a memory"
Use AutoMem to remember that my demo workspace is called Lantern.
```

Then open a **new chat** and send:

```text title="Chat 2 · Recall it"
Use AutoMem to look up the name of my demo workspace.
```

In Claude Code, both chats look like this:

<video controls muted playsinline preload="none" width="1200" height="740" style="width: 100%; height: auto" poster="/img/docs/first-recall-still.png" src="/img/docs/first-recall.mp4" aria-label="Recording of Claude Code. It saves the demo workspace name to AutoMem and shows the store_memory call after Ctrl+O. Then a new session recalls Lantern"></video>

<div class="first-recall-success">

**✓ First memory recalled.** You're set up when the new chat answers **Lantern**.

</div>

## If something didn't work

- **The answer is empty.** Wait a few seconds and ask again. New memories take a moment to become searchable.
- **Your app doesn't know AutoMem.** Quit it completely and reopen it. In your app's settings, check that AutoMem is listed and turned on.
- **The installer stopped.** Make sure Docker is open, then run the same command again. It picks up where it left off and keeps your memories.

Still stuck? See [more checks](/docs/cli/setup/#verify-it-worked) or [ask on Discord](https://automem.ai/discord).

<span id="choose-how-embeddings-run"></span>

## What next?

- **Add another app.** Run the installer again. Every app you connect shares the same memory.
- **Use AutoMem on your phone or the web.** That needs a cloud server, such as [InstaPods](https://instapods.com/apps/automem/?ref=jack) or [Railway](/docs/deployment/railway/). [See your options](/docs/getting-started/choose-your-connection/).
- **Change the model behind search.** AutoMem picks one for you. [See the other choices](/docs/architecture/embeddings/#choose-how-embeddings-run).
- **See every installer option.** Read the [installer walkthrough](/docs/cli/setup/#walk-through-the-installer-prompt-by-prompt).
