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
| Claude Desktop | Yes, with [one extra step](#using-claude-desktop) at the end. |
| ChatGPT or Claude on the web or your phone | No. They need [AutoMem in the cloud](/docs/getting-started/choose-your-connection/). |

Using something else? [See every app](/docs/getting-started/choose-your-connection/#what-each-host-supports).

<span id="connect-your-agent"></span>

## Set it up

Install these three tools first, if you don't have them:

- [Node.js](https://nodejs.org/) runs the installer. Get the version marked **LTS**, even if you have an older one.
- [Git](https://git-scm.com/downloads) downloads AutoMem.
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) runs AutoMem, separate from the rest of your computer. It's free for personal use. Open it before you continue.

### 1. Run the installer

Open **Terminal** on a Mac, or **Command Prompt** on Windows. Paste this and press Enter:

```bash
npx @verygoodplugins/mcp-automem install
```

Working on a project? Open the terminal in its folder first. The installer saves your settings there, and for Codex also its memory instructions. The `.env` file holds your private key, so don't share it. If the project uses Git, add `.env` to its `.gitignore` file before your next commit.

### 2. Choose where to keep your memories

Press Enter to pick **On this computer**. The installer then suggests a folder for its files. Press Enter again to accept it.

![The installer asking "Where should AutoMem keep your memories?" with "On this computer (recommended)" selected](/img/docs/installer-target-select.png)

### 3. Choose your apps

The installer finds the apps you have and asks about each one. Say yes to the ones you want to share a memory. If one is missing, say yes to **Connect any other AI tools too?** and pick it there. In a list, press Space to select and Enter to continue.

Only using Claude Desktop? The installer doesn't ask about it. Say no to the other apps. If you get a list instead, select nothing, press Enter, then type `y` at **Continue anyway?**

![The installer after asking about Codex, Claude Code and Grok Build desktop, each answered Yes. Its list of other apps is open, with OpenClaw selected above Hermes and Grok Build CLI](/img/docs/installer-local-agents.png)

### 4. Check the plan

The plan shows which apps it will connect and which files it will change. You can skip the technical details. Nothing changes until you approve it: type `y` and press Enter. Pressing Enter on its own cancels.

The first start can take several minutes, because AutoMem is being built and downloaded.

![The installer's plan for this computer, ending with the question "Apply this AutoMem install plan?"](/img/docs/installer-local-plan.png)

### 5. Finish up

If the installer lists a last step for one of your apps, do that first. It then offers a welcome chat. Pick **Not now** to try the test below first.

Quit your AI app completely and open it again.

### Using Claude Desktop?

[Install the AutoMem extension](/docs/platforms/claude-desktop/#method-1-one-click-mcpb-install). It asks for an API key. To see yours on a Mac, run this in Terminal:

```bash
grep AUTOMEM_API_TOKEN ~/.automem/server/.env
```

On Windows, run this in Command Prompt:

```bat
findstr AUTOMEM_API_TOKEN "%USERPROFILE%\.automem\server\.env"
```

Copy the part after the `=`. Treat it like a password.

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

**✓ First memory recalled.** You're set up when the new chat uses AutoMem and answers **Lantern**. Look for a step called `recall_memory` or **Called memory**.

</div>

## If something didn't work

- **It answered without using AutoMem.** Many apps also keep notes of their own. Ask again and start with "Use AutoMem". If there's still no AutoMem step, check your app's settings as described below.
- **The answer is empty.** Wait a few seconds and ask again. New memories take a moment to become searchable.
- **Your app doesn't know AutoMem.** Quit it completely and reopen it. In your app's settings, look for a server called **memory** or **AutoMem** and check that it's turned on.
- **The installer stopped.** Make sure Docker is open, then run the same command again. It asks the same questions, and it keeps your memories and your key.

Still stuck? See [more checks](/docs/cli/setup/#verify-it-worked) or [ask on Discord](https://automem.ai/discord).

<span id="choose-how-embeddings-run"></span>

## What next?

- **Add another app.** Run the installer again. Every app you connect shares the same memory.
- **Use AutoMem on your phone or the web.** That needs a cloud server, such as [InstaPods](https://instapods.com/apps/automem/?ref=jack) or [Railway](/docs/deployment/railway/). [See your options](/docs/getting-started/choose-your-connection/).
- **Change the model behind search.** AutoMem picks one for you. Want [a different one](/docs/architecture/embeddings/#choose-how-embeddings-run)? Switch before you save much, because changing it later means rebuilding the search.
- **See every installer option.** Read the [installer walkthrough](/docs/cli/setup/#walk-through-the-installer-prompt-by-prompt).
