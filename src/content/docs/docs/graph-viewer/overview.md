---
title: Graph Viewer
description: Interactive 3D visualization of your AutoMem memory graph — explore nodes, relationships, clusters, and temporal patterns.
sidebar:
  order: 1
---

:::note[Source repository]
[verygoodplugins/automem-graph-viewer](https://github.com/verygoodplugins/automem-graph-viewer) — standalone React/Vite frontend that connects to any AutoMem API instance.
:::

The AutoMem Graph Viewer is a standalone web application that renders your memory graph as an interactive 3D layout. It connects to the AutoMem API to fetch a bounded graph overview and lets you visually explore memories, relationships, clusters, and temporal patterns.

The `automem` API keeps a [`/viewer` compatibility route](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/viewer.py#L94-L113) that forwards the browser to the standalone viewer, so users can reach it from a running AutoMem instance. It needs `GRAPH_VIEWER_URL` set to your deployed viewer (without it, `/viewer` answers 503) and is registered while `ENABLE_GRAPH_VIEWER` is enabled, which is the default. The route itself skips the API-token guard, but the viewer's own API calls do not: they need your `AUTOMEM_API_TOKEN`. From v0.17.0 the API answers `503` to them if the server has no token set.

![AutoMem Graph Viewer overview with 3D memory graph, search bar, stats, minimap, and timeline controls](/img/docs/graph-viewer-overview.png)

| Whole-store search | Memory inspector |
|---|---|
| ![Search results sidebar with relevance sorting and off-graph load affordances](/img/docs/graph-viewer-search.png) | ![Selected memory inspector with tags, metadata, relationships, and expand-into-graph controls](/img/docs/graph-viewer-inspector.png) |

![Graph settings drawer showing clustering mode controls and display options](/img/docs/graph-viewer-settings-clustering.png)

---

## Key Features

### 3D Graph Canvas

The core visualization uses [React Three Fiber](https://docs.pmnd.rs/react-three-fiber) with [d3-force-3d](https://github.com/vasturiano/d3-force-3d) to render memory nodes and relationship edges in a physics-based 3D layout. Nodes are colored by memory type. Node **size** reflects connections: how many other loaded memories it links to (`lib/connectionScale.ts`), so the hubs of a store stand out larger and isolated memories appear smaller. `PRECEDED_BY` links are excluded from the count because they mark temporal order, not meaningful connections. Importance is shown through light, not size. Edges reflect relationship types (`RELATES_TO`, `LEADS_TO`, `EVOLVED_INTO`, etc.) with distinct visual styles from the canonical palette. Machine-made (inferred) link types — `SIMILAR_TO`, `PRECEDED_BY`, `DISCOVERED` — use muted earth tones and have their own toggle in Settings → Relationships, so they can be hidden without affecting authored links.

The **StatsBar** uses honest scope language throughout the app:

| Label | Meaning |
|-------|---------|
| **In view** | Memories loaded into the 3D scene (bounded overview + any expansions) |
| **In store** | Total memories on the server |

The overview loads the most important memories first, up to 2,000 nodes by default. That default is a client-side limit (`DEFAULT_OVERVIEW_SIZE`), set by what the browser's main-thread physics simulation can handle. **Memories to show** under Settings → Filters offers 500, 1,000, 2,000, 5,000, 10,000, and All (up to 50,000 — the most the server returns for one snapshot). Above 3,000 nodes the layout steps more slowly and estimates repulsion more coarsely (`LARGE_LAYOUT` mode in `useForceLayout`), so the page stays responsive while it settles. To set any size for one visit, open the viewer with `?cap=5000` in the URL or set `localStorage.automem_snapshot_cap = '5000'`. The URL parameter wins over `localStorage`, a value that is non-numeric or below 1 falls back to 2,000, and an override that is not one of the presets shows up as an extra **Memories to show** button. Completeness comes from exploration, not loading the entire corpus at once.

The **Forces** section of the Settings panel has five sliders, plus Reheat and Reset buttons:

| Setting | `ForceConfig` field | Effect | Range | Default |
|---------|---------------------|--------|-------|---------|
| Center Force | `centerStrength` | Keeps the graph centered on the origin | 0.01 to 0.2 | 0.05 |
| Repel Force | `chargeStrength` | Repulsion between nodes | -200 to -20 | -100 |
| Link Force | `linkStrength` | How strongly each edge holds its preferred length, scaled by each relationship's own strength | 0.1 to 1 | 0.5 |
| Link Distance | `linkDistance` | Preferred edge length (weaker relationships sit farther apart) | 20 to 100 | 50 |
| Collision Radius | `collisionRadius` | Collision radius around each node, as a multiple of the node's own radius | 1 to 4 | 2 |

### Expandable Graph

The `useExpandableGraph` hook maintains a live, growing graph on top of the immutable snapshot. Click **Expand into graph** in the Inspector to fetch a node's neighborhood via `/graph/neighbors` and merge it into the scene. New nodes get a transient arrival glow and frontier ring on the selected node; the most recent expansion can be undone with a single-level undo.

### Inspector Panel

Click any node to open the Inspector, which shows full memory details: content, type, confidence, tags, importance, timestamps, metadata, and connected relationships. You can edit importance, delete memories, expand neighborhoods, and start pathfinding from here. The panel is resizable via drag handles.

When a node was returned by a search, the Inspector shows a **Why it was recalled** section (`RecallBreakdown`). It answers two questions: how the memory got into the results list (which retrieval channel found it), and what its score is made of (the signals and their weights). The score bar is split into three tones — match signals, memory signals, and boosts. When the server's weights cannot be reproduced from the response, the section shows the raw signals instead of a weighted breakdown.

### Search & Triage

- **SearchBar** — Debounced search box with recent-search history. Tag-only queries filter the loaded graph client-side; text queries call whole-store semantic search via `/recall`.
- **SearchResultsList** — A triage surface over `/recall` results: sort by relevance, recency, or importance; filter by memory type; load off-graph matches into the scene with a **+ load** affordance. Clicking a result flies to an in-graph node or injects an off-graph one.

### Live Activity

The **LiveActivityPanel** subscribes to the AutoMem activity stream (`GET /stream`, Server-Sent Events) and shows what the store is doing in real time. The ticker appears in the top-left and lists stores, recalls, associations, updates, deletes, and consolidations as they happen, newest first.

- **Masked by default** — memory text and search queries show as grey bars to protect privacy on shared screens. Toggle the eye icon to reveal them for the current session only (never persisted).
- **Pause** — freezes the ticker and the scene's activity glows. Events that arrive while paused are held and replayed on resume.
- **Collapsible** — the list height collapses but the status indicator stays visible.
- **Clickable rows** — a recall row opens that recall on the graph: its returned memories light up with their names (while text is revealed), the rest of the scene dims, and a `RecallCaption` bar shows how many are in view, how many are hidden by filters, and how many are not loaded. A **Load** button fetches missing ones via `GET /graph/neighbors` without marking them as accessed. Closing the recall, starting a search or path, or pressing Escape (with nothing selected) returns the scene. A row that names a single memory in the graph selects that node.

The stream uses a `fetch` body reader with the `X-API-Key` header (not `EventSource`), so the token is never exposed in the URL. On a quiet store it may take up to 30 seconds for the connection to fully open.

**Glow grammar.** The **Legend** in the top-right corner is the written form of the scene's visual rules:

| Channel | Meaning |
|---------|---------|
| Size | Connections: how many other loaded memories it links to |
| Glow | Importance in view |
| Flash | Active or found just now (stored, linked, updated, a hop ripple, or the best results of your search arriving) |
| Bright pulse | Direction of travel along a link |
| Dimmed | Outside the current search, filter, or selection |

Size is spent only on connections, and brightness only on importance and activity. Neither may change without also updating the Legend.

### Timeline & Time Travel

The **TimelineBar** lets you scrub through your memory graph's history. The `useTimeTravel` hook maintains temporal state so you can see how the graph evolved over time.

### Pathfinding

Select two nodes and the **PathfindingOverlay** computes and highlights the shortest path between them through the relationship graph, using the `usePathfinding` hook.

### Cluster Detection

Clustering modes group the graph spatially for legibility:

| Mode | Groups by |
|------|-----------|
| **By Type** | Memory type (Decision, Pattern, Insight, etc.) |
| **Tags** | Primary tag |
| **Semantic** | Strongly-connected relationship clusters |
| **By Entity** | Referenced entities (people, places, etc.) |

The `useClusterDetection` hook drives **ClusterBoundaries** and **ClusterLabels** around grouped subgraphs.

### Navigation

- **Breadcrumbs** — Back/forward through your node selection history (`useBreadcrumbs`)
- **MiniMap** — Viewport overview with zoom indicator
- **Keyboard navigation** via `useKeyboardNavigation`. Press `?` for the in-app shortcuts panel, which lists:

| Key | Action |
|-----|--------|
| `↑` `↓` `←` `→` | Navigate between nodes |
| `Shift` + `↑` `↓` | Navigate in the Z axis |
| `]` | Next node |
| `[` | Previous node |
| `Esc` | Deselect, or cancel pathfinding |
| `P` | Find a path from the selected node |
| `R` | Reheat the simulation |
| `Shift` + `R` | Reset the view |
| `,` | Toggle settings |
| `L` | Toggle labels |
| `?` | Show the shortcuts panel |

Other keys work outside that panel's list. `/` or `Cmd`/`Ctrl` + `K` focuses the search box (the **SearchBar** handles both, and neither fires while you are typing in a text field). `T` toggles the tag cloud. `Cmd`/`Ctrl` + `[` and `Cmd`/`Ctrl` + `]` step back and forward through the breadcrumbs. While time travel is active, `Space` plays or pauses the timeline and `←` `→` step it (hold `Shift` to jump to the start or end).

### Hand Tracking Controls

Hand gesture controls are available from the hand icon in the toolbar (no environment variable required). When enabled:

- Pinch to select nodes
- Grab to pan/rotate the view
- Two-hand gestures for zoom and rotation
- Optional iPhone LiDAR hand-tracking bridge for local dev (`npm run dev:all`)

This feature is experimental and requires camera permission.

---

## Architecture

```
src/
├── App.tsx                    # Main app shell, state orchestration
├── api/
│   ├── client.ts              # AutoMem API client (auth, fetch)
│   └── stream.ts              # SSE stream reader (fetch-based, not EventSource)
├── components/                # UI components
│   ├── GraphCanvas.tsx        # React Three Fiber 3D renderer
│   ├── Inspector.tsx          # Node detail panel + expand/delete
│   ├── RecallBreakdown.tsx    # "Why it was recalled" score breakdown
│   ├── SearchBar.tsx          # Search box (in-graph filter + /recall)
│   ├── SearchResultsList.tsx  # /recall triage surface
│   ├── LiveActivityPanel.tsx  # Live stream panel (owns useLiveActivity)
│   ├── ActivityTicker.tsx     # Scrolling ticker rows, pause/reveal/collapse
│   ├── ActivityPulses.tsx     # Travelling dots along edges from activity bus
│   ├── RecallCaption.tsx      # Caption and load button for an opened recall
│   ├── RecallTitles.tsx       # Names of memories lit by live events and opened recalls
│   ├── Legend.tsx             # Glow-grammar key (top-right)
│   ├── TimelineBar.tsx        # Temporal scrubber
│   ├── PathfindingOverlay.tsx # Shortest-path visualization
│   ├── ClusterBoundaries.tsx  # Cluster boundary rendering
│   ├── ClusterLabels.tsx      # Cluster name labels
│   ├── StatsBar.tsx           # In-view vs in-store statistics
│   ├── MiniMap.tsx            # Overview minimap
│   ├── Breadcrumbs.tsx        # Selection history navigation
│   ├── TokenPrompt.tsx        # API token entry UI
│   └── settings/              # Force/display/cluster config
├── hooks/                     # React hooks (data, navigation, gestures)
│   ├── useGraphData.ts        # TanStack Query graph/recall fetches
│   ├── useExpandableGraph.ts  # Merge-on-expand graph model
│   ├── useAuth.ts             # Token management
│   ├── useForceLayout.ts      # Physics simulation config
│   ├── useLiveActivity.ts     # Stream subscription, ticker items, graph append
│   ├── useOpenRecall.ts       # Opened recall from ticker row: lights results, loads missing
│   ├── useTimeTravel.ts       # Temporal navigation
│   ├── usePathfinding.ts      # Shortest-path algorithm
│   ├── useClusterDetection.ts # Spatial clustering
│   ├── usePersistentState.ts  # Settings persisted to localStorage
│   └── ...
└── lib/
    ├── types.ts               # TypeScript type definitions
    ├── activity.ts            # Module-singleton activity bus (fires/pulses)
    ├── connectionScale.ts     # Connection-based size scale (hubs vs isolated)
    ├── edgeStyles.ts          # Relationship visual styles + isRelationVisible
    ├── recallExplain.ts       # Score/signal breakdown from /recall response
    ├── streamEvents.ts        # ActivityItem and ActivityKind types
    ├── palette.ts             # Canonical type/edge colors
    └── sounds.ts              # UI sound effects
```

The app is a single-page React application built with Vite and TanStack Query. Settings (forces, display, clustering, relationships) persist via `usePersistentState`. The API client handles authentication and communicates with the AutoMem REST API.
