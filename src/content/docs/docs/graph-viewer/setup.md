---
title: Graph Viewer Setup
description: Install, configure, and connect the AutoMem Graph Viewer to your API instance.
sidebar:
  order: 2
---

Already running AutoMem with Docker? Start the published viewer image in a separate container. The viewer is a separate app from the FalkorDB browser on port 3000.

```bash
docker run --rm -p 127.0.0.1:3001:3000 ghcr.io/verygoodplugins/automem-graph-viewer:stable
```

Open `http://localhost:3001` and [connect to your API](#connecting-to-automem). The following requirements and build steps apply if you want to run the viewer from source.

## Requirements

- Node.js 20+
- npm 10+
- A running AutoMem API instance with a valid API token

---

## Quick Start

```bash
git clone https://github.com/verygoodplugins/automem-graph-viewer.git
cd automem-graph-viewer
npm ci
npm run dev
```

The dev server starts at `http://localhost:5173` (Vite default) with hot module replacement. API requests are proxied to the target in `VITE_API_TARGET` (see below).

For local dev against the AutoMem Docker stack, point the proxy at your API:

```bash
VITE_API_TARGET=http://localhost:8001 npm run dev
```

For a production build:

```bash
npm run build
npm run start
```

The production server (`server.mjs`) serves the built static files on `http://localhost:3000`.

Optional: `npm run dev:all` starts both the Vite dev server and the iPhone hand-tracking bridge for local LiDAR gesture testing.

---

## Environment Variables

Copy `.env.example` to `.env` and configure:

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_API_TARGET` | `http://localhost:8001` | AutoMem API URL for the Vite dev proxy. **Dev only** — do not set on production Railway viewer services. |
| `VITE_BASE_PATH` | `/` | Base path prefix when hosting under a subpath. Keep `/` for standalone viewer deployments. Use `/viewer/` only if you serve the built assets yourself from the AutoMem API origin under that subpath; AutoMem's own `/viewer` route does not serve them. |

:::caution[Obsolete variables]
`VITE_ENABLE_HAND_CONTROLS` is no longer used — hand gesture controls are toggled from the toolbar at runtime. `VITE_BASE` is not a supported variable; use `VITE_BASE_PATH` instead.
:::

For iPhone LiDAR hand-tracking during local dev, optionally set `VITE_HAND_BRIDGE_URL` (see `.env.example`). The bridge autostarts with `npm run dev:all`.

---

## Connecting to AutoMem

The graph viewer needs two things: the URL of your AutoMem API and its API token. Without a token it shows a connect form that asks for both and remembers them in this browser (`automem_server` and `automem_token` in `localStorage`). **Settings → Connection** shows the server in use, and **Disconnect** forgets both.

<img src="/img/docs/graph-viewer-connect.png" width="460" height="472" alt="The Graph Viewer connect form with a Server URL field set to http://localhost:8001, an API Token field and a Connect button" />

For a local Docker install, replace any prefilled hosted address in **Server URL** with your API URL, usually `http://localhost:8001`. The guided installer saves the port (`AUTOMEM_API_HOST_PORT`) and key (`AUTOMEM_API_TOKEN`) in `~/.automem/server/.env` by default. Enter that key under **API Token**. The viewer uses the REST API directly, so leave off `/mcp` and keep your admin token private. If you started Vite with `npm run dev`, you can leave its local proxy address in place.

A token can come from several places (checked in priority order):

1. **URL query parameter** — `?token=your-token` (also accepts `?api_token=your-token` as an alias)
2. **URL hash** — `#token=your-token` (also accepts `#api_token=your-token`; the fragment stays out of the viewer host’s HTTP request, and the viewer sends the token in an API header)
3. **localStorage** — The viewer stores the token in `automem_token` after first entry via the connect form (**TokenPrompt**)

Prefer the hash in links. A query parameter reaches the server that hosts the viewer and can end up in its logs.

### Links That Name a Server

A link can carry the server as well, with `?server=`:

```
https://<viewer-domain>/?server=https://your-automem.example.com#token=your-token
```

- The viewer uses `server` only together with a token from the same link. It has to be a full `http://` or `https://` URL. If it is not, the link's token is ignored too.
- A link with a `server` but no token does not change the connection. The viewer keeps using the server and token saved in this browser. If there are none, it shows the connect form, which names the link's server so you can enter it yourself.
- A link with a token and no `server` uses that token on the server already in use.
- What a link brings is not saved in the browser’s localStorage. The address itself can remain in browser history. Keep links containing a token private.

### Opening the Viewer from AutoMem

AutoMem's `/viewer` path is a compatibility redirect, not a copy of the viewer ([`viewer.py`](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/viewer.py#L94-L106)). When `GRAPH_VIEWER_URL` is set to your deployed viewer, `GET /viewer/` returns a small page that sends the browser there. It keeps the query string and the `#token=` hash, and adds `?server=<automem-origin>` when the URL has no `server` parameter. Asset-style paths such as `/viewer/assets/app.js` get a `302` redirect to the same path on the viewer. If `GRAPH_VIEWER_URL` is not set, `/viewer` answers `503`. The route exists while `ENABLE_GRAPH_VIEWER` is enabled, which is the default, and it skips the API-token guard.

A link like `https://your-automem.example.com/viewer/#token=xxx` therefore lands on the standalone viewer with both the server and the token, and works right away. Without the `#token=` part, the viewer opens with the connection saved in this browser, or with the connect form.

### Embedded Mode

The viewer treats itself as embedded when its own page path starts with `/viewer` ([`client.ts`](https://github.com/verygoodplugins/automem-graph-viewer/blob/cff4f74d310d66090ff355738ccef020502246ee/src/api/client.ts#L15-L17)). The check looks at the path only, so it applies wherever the built assets are served under `/viewer/` (built with `VITE_BASE_PATH=/viewer/`), for example from the AutoMem API origin. In embedded mode it uses relative API URLs, unless a link brings both a `?server=` and a token. A saved server is not used. The token comes from the same places as above, for example `/viewer/#token=xxx`. The connect form shows the page's own origin as the server, and you only enter the token. AutoMem does not serve those assets itself, so this is not the default hosted setup.

### Standalone Mode

When running the viewer separately from AutoMem, tell it where the API is:

- **Dev**: Set `VITE_API_TARGET` in `.env` to your AutoMem URL. Vite proxies API requests. On `localhost` the connect form already points at the dev server, unless this browser has another server saved, so you only enter the token.
- **Production**: Enter the server URL and the token in the connect form, or open a [link that carries both](#links-that-name-a-server). AutoMem's `/viewer` bootstrap adds `server=<automem-origin>` to its links automatically.

To switch to another server, choose **Settings → Connection → Disconnect** and connect again. If `VIEWER_ALLOWED_ORIGINS` is set on the API, it has to include the viewer's origin (see [Deployment](/docs/graph-viewer/deployment/#railway)), or the browser blocks the connection.

---

## API Endpoints Used

The viewer consumes these AutoMem API endpoints:

| Endpoint | Purpose |
|----------|---------|
| `GET /graph/snapshot` | Bounded graph overview (nodes + edges) |
| `GET /graph/neighbors/:id` | Neighbors of a specific node (expansion, off-graph search results, and the missing memories of an opened recall) |
| `GET /graph/stats` | Graph statistics (counts, types, relationship breakdown) |
| `GET /recall` | Whole-store semantic search for the search triage surface |
| `GET /stream` | Server-Sent Events activity stream (stores, recalls, links, updates) |
| `GET /health` | Service health check |

All requests (except `/health`) require the `X-API-Key: <token>` header.

Additional endpoints supported:

| Endpoint | Purpose |
|----------|---------|
| `PATCH /memory/:id` | Update memory fields |
| `DELETE /memory/:id` | Delete a memory |
