---
title: Graph Viewer Deployment
description: Deploy the AutoMem Graph Viewer via Docker, Railway, or as a standalone static site.
sidebar:
  order: 3
---

## Production Server

The graph viewer ships with `server.mjs` — a lightweight Node.js HTTP server that serves the Vite-built static files from `dist/`. It handles:

- Content-type detection for all common web assets
- Immutable cache headers (`max-age=31536000`) on `/assets/*` (Vite hashed filenames)
- `no-cache` for HTML and non-hashed files
- SPA fallback — unknown routes serve `index.html` for client-side routing. Missing files under `/assets/` return 404
- HEAD request support
- Path traversal protection

The server listens on `0.0.0.0:3000` by default. Override with `HOST` and `PORT` environment variables.

---

## Docker

The included multi-stage `Dockerfile` builds and serves the viewer:

```dockerfile
FROM node:20-slim AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-slim
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.mjs ./
COPY --from=builder /app/package*.json ./
ENV HOST=0.0.0.0
EXPOSE 3000
CMD ["node", "server.mjs"]
```

Build and run:

```bash
docker build -t automem-graph-viewer .
docker run --rm -p 127.0.0.1:3001:3000 automem-graph-viewer
```

:::caution[Runtime API configuration]
The viewer stores browser-side API config (`automem_server`, `automem_token`) — not build-time env vars. After deployment, users enter the AutoMem API URL and token in the viewer's connect form, or open a link that [carries both](/docs/graph-viewer/setup/#links-that-name-a-server). AutoMem's `/viewer` redirect adds the server to its links. Do not bake `VITE_API_TARGET` into production images expecting runtime changes; it is a dev-proxy setting only.
:::

Open `http://localhost:3001`. The example maps host port `3001` to the viewer’s container port `3000` so the FalkorDB browser can keep its default host port `3000`.

---

## Railway

**Recommended: deploy the published image.** Point your Railway service at the public GHCR image instead of building from source:

```
ghcr.io/verygoodplugins/automem-graph-viewer:stable
```

This avoids spending Railway compute rebuilding the frontend on every deploy. The viewer service typically needs no custom environment variables in production.

After the viewer's domain is created, set these variables on the **`automem` API service** (not the viewer service) so browser traffic can reach it:

```bash
GRAPH_VIEWER_URL=https://<viewer-domain>
VIEWER_ALLOWED_ORIGINS=https://<viewer-domain>
```

Browser-to-API traffic must use the API's public domain — Railway private domains aren't reachable from user browsers. The viewer itself stores only browser-side config (server URL, token) and should never receive database credentials.

### Recommended Railway layout

| Service | Source | Public? | Notes |
|---------|--------|---------|-------|
| `automem` | `ghcr.io/verygoodplugins/automem:stable` | Yes | Auth, API routes, data access, `/viewer/*` bootstrap |
| `automem-graph-viewer` | `ghcr.io/verygoodplugins/automem-graph-viewer:stable` | Yes | Static React/Three.js UI; no DB secrets |
| `mcp-automem` | `ghcr.io/verygoodplugins/mcp-automem:stable` | Yes | Remote MCP bridge for hosted clients |
| `falkordb` | `falkordb/falkordb:v4.20.7` | No | Private graph database. Don't use `latest`. If it already holds data, keep the version that wrote it: see [Docker](/docs/deployment/docker/#service-details) |
| `qdrant` | `qdrant/qdrant:v1.11.3` or Qdrant Cloud | No/External | Vector store |

Keep the standalone viewer service served at `/`. Only set `VITE_BASE_PATH=/viewer/` when the built assets are actually served from the AutoMem API origin under `/viewer/`.

**Service settings.** The repository has no Railway config file, so set these on the viewer service in Railway, for image and source deploys alike:

| Setting | Value | Notes |
|---------|-------|-------|
| Healthcheck path | `/` | Railway doesn't run a health check until you set one |
| Restart policy | On Failure | Railway's default, with 10 retries, is fine |
| Config File path | Empty | If an older source-linked service still points to `/railway.toml`, clear it before deploying a commit without that file, or the build fails |

**Source-linked deploys.** Railway detects the `Dockerfile` at the repo root, the same one used to publish the GHCR image, and builds from it. v0.6.0 removed the `railway.toml` from the repository. If you are upgrading a source-linked service that was pinned to v0.5.0 or earlier and had a `railway.toml` in effect, those overrides disappear once the service deploys from a commit that lacks the file.

To deploy from source:

1. Push the repository to GitHub
2. Connect it to a Railway project
3. Railway builds the Dockerfile and deploys automatically on push

The `PORT` environment variable is set automatically by Railway. After deployment, open the viewer and enter the API server URL and token in its connect form.

---

## Static Hosting

Since the viewer is a static SPA after build, you can also host it on any static file server (Nginx, Cloudflare Pages, Vercel, etc.):

```bash
npm run build
# Upload dist/ to your hosting provider
```

Requirements for the hosting provider:
- Serve `index.html` for all unknown routes (SPA fallback)
- Set appropriate cache headers on `/assets/*`

Users enter the AutoMem API URL and token in the connect form, or open a link that [carries both](/docs/graph-viewer/setup/#links-that-name-a-server). If `VIEWER_ALLOWED_ORIGINS` is set on the `automem` API service, add the viewer's origin to it.
