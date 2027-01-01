---
name: install-automem
description: Install AutoMem locally, on Railway or InstaPods, or against an existing endpoint, then wire MCP clients.
license: MIT
tags: [automem, install, mcp, memory]
---

# Install AutoMem

Use this skill when a user wants AutoMem installed or connected to an agent,
editor, or MCP-compatible client.

## Safety Rules

- Show what it will do before running any command.
- Ask for approval before executing the installer, editing config files, or
  provisioning cloud resources.
- Do not print secrets, API keys, bearer tokens, database URLs, or `.env` file
  contents in chat.
- Treat `https://automem.ai` as the marketing and documentation origin. Live API
  calls must use the user's deployment-specific AutoMem URL and credentials.

## Local Install

Use this path when the user wants AutoMem on this computer, or has no
preference. It is free, and no hosting or model choice is needed.

First ask whether they already use AutoMem, and check whether any of their AI
apps already has an AutoMem server set up. If it is on another address, such as
a cloud server, a local install would start a second, empty memory. Ask whether
they want to keep the server they have. If so, use Other Setups instead.

1. Ask which AI apps they use, then pick the matching names: `claude-code`,
   `codex`, `cursor` (Grok Build desktop), `grok` (Grok Build CLI), `openclaw`,
   `hermes`. For ChatGPT desktop use `codex`, because the two share the same
   settings file. If they only use Claude Desktop, replace
   `--clients …` below with `--no-agent-install`. ChatGPT or Claude on the web or
   a phone can't reach a local install, so point those users to Other Setups.
2. Check for Node.js (20.19, 22.13, or 24 and later), Git and Docker. If Node.js
   or Git is missing, link to https://nodejs.org/ or
   https://git-scm.com/downloads and help the user install it.
3. Ask which folder they work in and run the installer there. It saves a `.env`
   file with the server address and key in that folder, and for Codex an
   `AGENTS.md`. Keep that `.env` out of Git.
4. Preview the plan. This changes nothing:

   ```sh
   npx -y @verygoodplugins/mcp-automem@latest install \
     --target local --clients codex,claude-code --dry-run
   ```

5. Explain the plan in plain words and ask for approval. Then replace `--dry-run` with
   `--yes` and run it again. If Docker is missing, tell the user what Docker is,
   ask before installing it, and add `--install-docker`. On a Mac that needs
   Homebrew, and on Windows it needs winget. Without them, link to
   https://www.docker.com/products/docker-desktop/ instead. The first start can take
   several minutes, because it builds the server and downloads a search model.
6. Claude Desktop needs one more step:
   https://automem.ai/docs/platforms/claude-desktop/#method-1-one-click-mcpb-install
   It asks for the key saved as `AUTOMEM_API_TOKEN` in `~/.automem/server/.env`.
   Tell the user where it is and let them copy it. Don't print it in the chat.
7. Ask the user to quit and reopen their AI app. Then have them save a memory in
   one chat and look it up in a new one, as in the Quick Start. Check that the
   new chat called `recall_memory`. Apps can also answer from their own notes.

## Other Setups

Ask which one fits if it is not already clear:

- InstaPods or Railway, for AutoMem in the cloud:
  https://automem.ai/docs/getting-started/choose-your-connection/
- An AutoMem server that is already running. Have the user run
  `npx @verygoodplugins/mcp-automem install --target existing` in their own
  terminal, so the key never appears in the chat.
- The downloadable prebuilt stack. Start it first, then connect to it as a server
  that is already running:
  https://automem.ai/docs/getting-started/docker/#prebuilt-image

In a terminal, the user can also answer the installer's questions themselves:

```sh
curl -fsSL get.automem.ai | sh
```

Show the plan and the files it may write, and ask for approval before running
it. Afterwards, verify `/health`, then verify authenticated recall when
credentials are available.

For remote OAuth, preview the plan with the user's public bridge address and
an explicit list of the clients they chose. For example, to connect Codex and
Claude Code, use the following command.

```sh
npx @verygoodplugins/mcp-automem@latest install --target existing \
  --mcp-url https://memory.example.com/mcp --clients codex,claude-code --dry-run
```

Show the plan. Only after the user approves it, replace `--dry-run` with
`--yes` and rerun the same command. Without a terminal, omitting `--yes`
leaves the installer in preview mode. Let the user sign in from each client
and enter their API token on their bridge. Verify access with `recall_memory`.
A public health check does not verify the key.

Use `cursor` for Grok Build desktop and `grok` for the CLI. For Grok Bot, [install the remote marketplace plugin in Grok Build desktop](https://automem.ai/docs/platforms/cursor/#install-from-the-marketplace) once and sign in again in Grok Bot.

## Useful Flags

- `AUTOMEM_INSTALL_TARGET=local`
- `AUTOMEM_INSTALL_TARGET=cloud`
- `AUTOMEM_INSTALL_TARGET=existing`
- `AUTOMEM_CLIENTS=codex,claude-code,cursor,grok,openclaw,hermes`
- `AUTOMEM_API_URL=https://memory.example`
- `AUTOMEM_DRY_RUN=1`
- `AUTOMEM_NO_AGENT_INSTALL=1`

## References

- Installer page: https://automem.ai/install
- Quick start: https://automem.ai/docs/getting-started/quick-start/
- Docker setup: https://automem.ai/docs/getting-started/docker/
- CLI setup: https://automem.ai/docs/cli/setup/
- Authentication: https://automem.ai/docs/reference/authentication/
- Direct API vs MCP: https://automem.ai/docs/reference/api/direct-vs-mcp/
