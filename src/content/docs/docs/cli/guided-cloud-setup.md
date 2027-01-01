---
title: Guided Cloud Setup
description: Stand up a hosted AutoMem backend from the terminal — InstaPods or Railway — with provider-specific credential setup.
sidebar:
  order: 3
---

The [guided installer](/docs/getting-started/quick-start/) can help you provision a hosted AutoMem backend and then configure your selected agents. This page covers the **In the cloud** path in depth: how each provider flow works, what the installer captures, and how to script the supported options.

Reach it by running the installer and choosing **In the cloud** at the first prompt:

```bash
curl -fsSL get.automem.ai | sh
# or, if Node 20.19+ is already installed:
npx @verygoodplugins/mcp-automem install
```

```text
?  Where should AutoMem keep your memories?
   On this computer (recommended)
❯  In the cloud (optional)
   On a server I already have
```

Choose **In the cloud** for always-on memory that follows you across devices and machines. For an on-machine stack instead, see [Quick Start](/docs/getting-started/quick-start/) and [Docker & Local Dev](/docs/getting-started/docker/).

---

## Pick a provider

After you choose **In the cloud**, the installer asks how to set it up:

![The AutoMem installer asking "How do you want to set up your hosted AutoMem?", with InstaPods, Railway (guided), and an existing-URL option](/img/docs/installer-cloud-provider.png)

| Provider | How it deploys | Credential flow |
|---|---|---|
| **InstaPods** | Opens the setup page | Paste the endpoint and key you receive |
| **Railway (guided)** | Signs in with the `railway` CLI and creates a fresh AutoMem deployment | The installer reads the endpoint and key after the deployment is available |
| **Other** | Uses an AutoMem instance you already run | Paste its endpoint and key |

### InstaPods

1. The installer opens the [InstaPods AutoMem setup page](/docs/deployment/instapods/). Complete the provider setup there.
2. Return when you have the API URL and key.
3. Paste them at the prompt — the installer does not read InstaPods credentials automatically:

```text
?  AutoMem API URL  ›  https://your-automem.instapods.app
?  AutoMem API key (leave blank only for AutoMem 0.16.3 or older)  ›  ••••••••
```

The installer checks `/health` and a recall before writing your client configuration.

### Railway (guided)

1. The installer uses the `railway` CLI and its authenticated session to create a fresh AutoMem deployment.
2. It waits for the deployment's generated domain, reads the AutoMem API token, and verifies the endpoint before it configures agents.
3. If the terminal deployment fails, the installer can open the browser deployment page and use `railway link` to read the new credentials. If the guided flow cannot complete, provide the endpoint and key manually instead.

### Existing Railway deployments

Railway (guided) does not discover or reuse an existing Railway deployment in this release. If you already run AutoMem on Railway, choose **Other** and paste its endpoint and key; that connects the installer without provisioning another deployment.

---

## What the installer captures

Review the plan before provisioning a new server. Use `--dry-run` to preview without deploying.

- **Local MCP or API connection.** After verifying the endpoint and key, the installer saves `AUTOMEM_API_URL` and `AUTOMEM_API_KEY` in the current directory’s `.env`. A blank key isn't written. A current server rejects the recall with `401`, so enter the server's `AUTOMEM_API_TOKEN` to finish.
- **MCP bridge.** If Railway reports a bridge address, the installer can offer it to compatible clients. For OAuth, follow the client sign-in steps and enter the key on your own bridge's page. If every selected client uses the bridge, the installer skips the project `.env`. See [Choose Your Connection](/docs/getting-started/choose-your-connection/).

---

## Customize and script it

Use these supported flags and environment variables to pre-answer the installer:

```bash
# Deploy to a hosted provider, fully interactive
curl -fsSL get.automem.ai | AUTOMEM_INSTALL_TARGET=cloud sh

# Pick the provider up front
curl -fsSL get.automem.ai | \
  AUTOMEM_INSTALL_TARGET=cloud \
  AUTOMEM_CLOUD_PROVIDER=instapods sh

# I already deployed — capture an endpoint without provisioning
curl -fsSL get.automem.ai | \
  AUTOMEM_INSTALL_TARGET=existing \
  AUTOMEM_API_URL=https://memory.example \
  AUTOMEM_API_KEY="$AUTOMEM_API_KEY" \
  AUTOMEM_YES=1 sh

# Preview the whole plan, write nothing
curl -fsSL get.automem.ai | AUTOMEM_DRY_RUN=1 sh
```

The same flags work on the npm package, e.g. `npx @verygoodplugins/mcp-automem install --target cloud --cloud-provider railway`.

| Flag | Environment variable | Purpose |
|---|---|---|
| `--target` | `AUTOMEM_INSTALL_TARGET` | `cloud`, `local`, or `existing` |
| `--cloud-provider` | `AUTOMEM_CLOUD_PROVIDER` | `instapods`, `railway`, or `other` |
| `--endpoint` | `AUTOMEM_API_URL` | AutoMem HTTP API endpoint (for `existing`/`other`) |
| `--api-key` | `AUTOMEM_API_KEY` | The server's `AUTOMEM_API_TOKEN` |
| `--clients` | `AUTOMEM_CLIENTS` | Agents to wire after deploy: `codex,claude-code,cursor,openclaw,hermes,grok` |
| `--no-agent-install` | `AUTOMEM_NO_AGENT_INSTALL=1` | Provision the endpoint only; skip agents |
| `--yes` / `-y` | `AUTOMEM_YES=1` | Apply the reviewed plan without prompting |
| `--dry-run` | `AUTOMEM_DRY_RUN=1` | Print the plan, write nothing |

:::note[Headless and CI]
Without a TTY, the installer prints the plan and stops unless you explicitly pass `--yes` or set `AUTOMEM_YES=1`. Only `CI`, `CODEX`, and `CLAUDE_CODE` suppress the installer animation. `GITHUB_ACTIONS` is not a separate approval or animation trigger.

For CI, use `--target existing` with an endpoint and key rather than provisioning inside the pipeline.
:::

---

## Verify

Confirm the hosted backend is healthy:

```bash
curl https://your-automem-url/health
```

```json
{
  "status": "healthy",
  "falkordb": "connected",
  "qdrant": "connected",
  "memory_count": 0,
  "enrichment": { "status": "running", "queue_depth": 0 }
}
```

If Qdrant is unavailable, health reports `"qdrant": "disconnected"` and the top-level `"status": "degraded"`. See [Health](/docs/reference/api/health/) for the full field reference and [Quick Start](/docs/getting-started/quick-start/#try-it) for a first end-to-end memory test.

`/health` skips the API token check, so it does not prove that your key is accepted. When the installer has a key, its verify step also sends an authenticated `GET /recall?limit=1` request after the health check. You can run the same probe yourself. A `401 Unauthorized` response means the key was rejected:

```bash
curl -i "https://your-automem-url/recall?limit=1" \
  -H "Authorization: Bearer YOUR_AUTOMEM_API_TOKEN"
```

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Railway guided setup does not complete | The CLI flow could not finish in this environment | Choose **Other** and paste the endpoint + key for an existing AutoMem deployment |
| `Authenticated recall probe failed with HTTP 401` | The key was rejected. `/health` skips the token check, so only the authenticated recall probe returns this. On a fresh InstaPods or Railway deploy the installer retries the probe. A persistent failure ends with "AutoMem deployed, but `<endpoint>` isn't ready yet." Follow the printed retry command to use that deployment | Re-check the key the provider issued; provide it without a `Bearer` prefix |
| You already run AutoMem on Railway | Railway (guided) creates a fresh deployment in this release | Choose **Other** and paste the existing endpoint + key |

---

## Next steps

- **Connect more agents** — [Platform Installers](/docs/cli/platform-installers/) and the [Platform Guides](/docs/platforms/claude-desktop/).
- **Deep deployment docs** — [InstaPods](/docs/deployment/instapods/) and [Railway](/docs/deployment/railway/).
- **Production hardening** — [Backup & Recovery](/docs/operations/backup/) and [Health Monitoring](/docs/operations/health/).

---

## Release scope

The installer behavior on this page is validated against [mcp-automem 0.21.0](https://github.com/verygoodplugins/mcp-automem/tree/371bbefa84935daced05c380583f017fc7fd6e98). The health-response vocabulary is validated against [AutoMem 0.18.0](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/api/health.py).
