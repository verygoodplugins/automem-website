---
title: Graph Viewer
description: Interactive 3D view of your AutoMem memory graph. Explore memories, relationships and clusters, and watch your agents recall and store memories live.
sidebar:
  order: 1
---

:::note[Source repository]
[verygoodplugins/automem-graph-viewer](https://github.com/verygoodplugins/automem-graph-viewer) — standalone React/Vite frontend that connects to any AutoMem API instance.
:::

The AutoMem Graph Viewer is a standalone web application that renders your memory graph as an interactive 3D layout. It connects to the AutoMem API to fetch a bounded graph overview and lets you visually explore memories, relationships, clusters, and temporal patterns. While it is open, it also shows what your agents do: recalls, new memories, and new links light up on the graph as they happen.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="/img/docs/graph-viewer-live-still.png" />
  <img src="/img/docs/graph-viewer-live.webp" width="1000" height="647" alt="The memory graph grouped by entity. A live recall dims it and lights up the eight memories it returned, with their names. Then a new link is drawn between two of them" />
</picture>

An agent recalls something and the memories it got back light up. Then it links two of them. Both show in the [Activity list](#live-activity) as they happen. The memories in the pictures on this page are made up.

The `automem` API keeps a [`/viewer` compatibility route](https://github.com/verygoodplugins/automem/blob/060b28054e47e3a667b3563a4fed99484739a370/automem/api/viewer.py#L94-L113) that forwards the browser to the standalone viewer, so users can reach it from a running AutoMem instance. It needs `GRAPH_VIEWER_URL` set to your deployed viewer (without it, `/viewer` answers 503) and is registered while `ENABLE_GRAPH_VIEWER` is enabled, which is the default. The route itself skips the API-token guard, but the viewer's own API calls do not: they need your `AUTOMEM_API_TOKEN`. From v0.17.0 the API answers `503` to them if the server has no token set.

![AutoMem Graph Viewer overview: memories in clusters joined by a few links, with the live Activity list, the legend, and the minimap](/img/docs/graph-viewer-overview.png)

---

## Key Features

### 3D Graph Canvas

The core visualization uses [React Three Fiber](https://docs.pmnd.rs/react-three-fiber) with [d3-force-3d](https://github.com/vasturiano/d3-force-3d) to render memory nodes and relationship edges in a physics-based 3D layout. Nodes are colored by memory type. Node **size** reflects connections: how many other loaded memories it links to (`lib/connectionScale.ts`), so the hubs of a store stand out larger and isolated memories appear smaller. `PRECEDED_BY` links are excluded from the count because they mark temporal order, not meaningful connections. Importance is shown through light, not size. Edges reflect relationship types (`RELATES_TO`, `LEADS_TO`, `EVOLVED_INTO`, etc.) with distinct visual styles from the canonical palette. Machine-made (inferred) link types — `SIMILAR_TO`, `PRECEDED_BY`, `DISCOVERED` — use muted earth tones and each have their own toggle in Settings → Relationships, so they can be hidden without affecting authored links.

The **StatsBar** uses honest scope language throughout the app:

| Label | Meaning |
|-------|---------|
| **In view** | Memories loaded into the 3D scene (bounded overview + any expansions) |
| **In store** | Total memories on the server |

The overview loads the most important memories first, up to 2,000 nodes by default. That default is a client-side limit (`DEFAULT_OVERVIEW_SIZE`), set by what the browser's main-thread physics simulation can handle. **Memories to show** under Settings → Filters offers 500, 1,000, 2,000, 5,000, 10,000, and All (up to 50,000 — the most the server returns for one snapshot). Above 3,000 nodes the layout steps more slowly and estimates repulsion more coarsely (`LARGE_LAYOUT` mode in `useForceLayout`), so the page stays responsive while it settles. The viewer remembers your choice in this browser. For any other size, open it with `?cap=5000` in the URL, which counts for that visit only, or set `localStorage.automem_snapshot_cap = '5000'`, which stays. The URL parameter wins over `localStorage`. A value that is non-numeric or below 1 is ignored, and without a usable one the viewer loads 2,000. A size that is not one of the presets shows up as an extra **Memories to show** button. Completeness comes from exploration, not loading the entire corpus at once.

The **Forces** section of the Settings panel has five sliders, plus Reheat and Reset buttons:

| Setting | `ForceConfig` field | Effect | Range | Default |
|---------|---------------------|--------|-------|---------|
| Center Force | `centerStrength` | Keeps the graph centered on the origin | 0.01 to 0.2 | 0.05 |
| Repel Force | `chargeStrength` | Repulsion between nodes | -200 to -20 | -100 |
| Link Force | `linkStrength` | How strongly each edge holds its preferred length, scaled by each relationship's own strength | 0.1 to 1 | 0.5 |
| Link Distance | `linkDistance` | Preferred edge length (weaker relationships sit farther apart) | 20 to 100 | 50 |
| Collision Radius | `collisionRadius` | Collision radius around each node, as a multiple of the node's own radius | 1 to 4 | 2 |

### Expandable Graph

The `useExpandableGraph` hook maintains a live, growing graph on top of the immutable snapshot. A dashed ring with **+N more** around the selected memory means it has neighbors that are not in view.

Selecting a memory fetches its neighbors (`GET /graph/neighbors/:id`). Click **Expand into graph** in the Inspector to merge them into the scene. The rest of the graph dims and the memories light up one after another with their names, each as its link reaches it. A neighbor found by similar meaning may have no link to draw, and then it just lights up. Once the layout has settled, the memories you were looking at stay where they are and the new ones are placed around them. The message that announces an expansion has an **Undo** button, which takes that one expansion back.

### Inspector Panel

Click any node to open the Inspector, which shows full memory details: content, type, confidence, tags, importance, timestamps, metadata, and connected relationships. You can edit importance, delete memories, expand neighborhoods, and start pathfinding from here. The panel is resizable via drag handles.

Selecting a memory also sends a ripple along its links, up to three hops out. The links it followed stay lit while the memory is selected. The ripple shows what is connected to what. It is not how recall ranks results.

![Selected memory with its links lit three hops out, and the Inspector showing why the search recalled it](/img/docs/graph-viewer-inspector.png)

When a node was returned by a search, the Inspector shows a **Why it was recalled** section (`RecallBreakdown`). It answers two questions: how the memory got into the results list (which retrieval channel found it), and what its score is made of (the signals and their weights). The score bar is split into three tones — match signals, memory signals, and boosts. When the server's weights cannot be reproduced from the response, the section shows the raw signals instead of a weighted breakdown.

### Search & Triage

- **SearchBar** — Debounced search box with recent-search history. Text runs a whole-store semantic search via `/recall`. Tags picked in the tag cloud (`T`) filter the loaded graph in the browser instead.
- **SearchResultsList** — A triage surface over `/recall` results: sort by relevance, recency, or importance; filter by memory type; load off-graph matches into the scene with a **+ load** affordance. Clicking a result flies to an in-graph node or injects an off-graph one. A row with a score shows it as a bar, split the same way as in **Why it was recalled** when that breakdown is available. A row without one shows its importance.

While a search is active, the results that are in view stay lit and the rest of the graph dims. When the results arrive, up to 12 of the best ones in view flash once in the order the server ranked them (not if your system asks for reduced motion).

![Search results with a score bar for each memory, and the matching memories lit in the graph](/img/docs/graph-viewer-search.png)

### Live Activity

The **LiveActivityPanel** subscribes to the AutoMem activity stream (`GET /stream`, Server-Sent Events) and shows what the store is doing in real time. The ticker appears in the top-left and lists stores, recalls, associations, updates, deletes, and consolidations as they happen, newest first.

Events that name memories also play on the graph. The rest of the scene dims for a few seconds and the memories the event is about light up: the ones a recall returned, a new memory as it grows in, or both ends of a new link while the link draws itself. If your system asks for reduced motion, the light only fades in and out: no dots travel and a new link appears all at once. A new memory still grows in.

New memories join the graph as they happen, as long as they pass the type and minimum importance filters and the graph has not grown well past the size you chose to load (or past 2,000, if that is more). New links between memories in view always join. A recall lights only memories that are already in view and never loads any by itself. A deleted memory stays in view, and an updated one keeps its old look, until the overview reloads.

:::note
Lighting up a recall needs AutoMem v0.18.0 or later on the server. Older servers don't say which memories a recall returned, so it is only listed.
:::

The show stays out of your way. Live events don't dim the scene over a search or a path. While you work with a selected memory or an opened recall, new recalls are only listed, and the memories of other events flash where they are. Once you leave the viewer alone for ten seconds, events take the scene again.

The ticker:

- **Masked by default.** Memory text and search queries show as grey bars to protect privacy on shared screens. **Show text** (the eye icon) reveals them, and also puts names on the memories that live events light up. The viewer remembers this for the server you are on until you hide the text again or disconnect. Any other server starts masked.
- **Pause.** Freezes the ticker and whatever live animation is playing in the scene. The newest 200 events that arrive while paused are held. On resume what they changed reaches the graph, but they don't dim the scene. The ticker lists the 30 newest events.
- **Collapsible.** The list collapses but the status indicator stays visible.
- **Details on hover.** Hover a row to see what the event carries, such as the start of a recall's query, its limit, its first tags, and the text of its memories. The private parts only appear while text is shown.
- **Clickable rows.** A recall row opens that recall on the graph: its returned memories light up with their names (while text is revealed), the rest of the scene dims, and a `RecallCaption` bar shows how many are in view, how many are hidden by filters, and how many are not loaded. The server names the first 25 results of a recall, so a larger one is counted and shown up to there. A **Load** button fetches missing ones via `GET /graph/neighbors/:id` without marking them as accessed. Closing the recall, starting a search or path, or pressing Escape (with nothing selected) returns the scene. A row that names a single memory in the graph selects that node. Click a row again to let go of it.

The stream uses a `fetch` body reader with the `X-API-Key` header (not `EventSource`), so the token is never exposed in the URL. AutoMem [v0.18.0](https://github.com/verygoodplugins/automem/blob/d8cdaa09a8577a0112b926a04e6376194d4383ab/automem/api/stream.py#L99-L106) opens the stream immediately. Earlier versions could take up to 30 seconds on a quiet store.

**Glow grammar.** The **Legend** in the top-right corner is the written form of the scene's visual rules:

| Channel | Meaning |
|---------|---------|
| Size | Connections: how many other loaded memories it links to |
| Glow | Importance in view |
| Flash | Active or found just now (stored, linked, updated, a hop ripple, or the best results of your search arriving) |
| Bright pulse | Direction of travel along a link |
| Dimmed | Outside the current search, live event, filter, or selection |

Size is spent only on connections, and brightness only on importance and activity. Neither may change without also updating the Legend.

### Timeline & Time Travel

The **TimelineBar** lets you scrub through your memory graph's history, or play it back at 0.5x to 4x, to see how the graph evolved over time (`useTimeTravel`). It works on the memories in view, not the whole store, and shows how many of them existed at that date.

### Pathfinding

Select a memory, press `P` (or start from the Inspector), then click a second one. The viewer highlights the cheapest path between them (`usePathfinding`): each link costs 1 minus its strength, so a few strong links beat many or weak ones. The **PathfindingOverlay** shows its number of hops and average strength. If the viewer finds other routes, you can step through them.

Paths use only loaded memories and the relationship types that are shown, so hiding a type in Settings can reroute one. If no path turns up, expand both memories to look further.

### Cluster Detection

Clustering modes group the graph spatially for legibility. Pick one under Settings → Clustering:

| Mode | Groups by |
|------|-----------|
| **None** | No grouping |
| **By Type** (default) | Memory type (Decision, Pattern, Insight, etc.) |
| **By Tags** | Primary (first) tag |
| **Semantic** | Memories connected by strong links (strength 0.5 or more) |
| **By Entity** | Referenced entities (people, places, etc.) |

The animation at the top of this page groups by entity, and the overview picture below it uses Semantic. This is By Type:

![Settings panel with the importance range, how many memories to show, and the cluster modes, next to a graph grouped by type](/img/docs/graph-viewer-settings.png)

The `useClusterDetection` hook drives **ClusterBoundaries** and **ClusterLabels** around grouped subgraphs. The same section can turn both off, and **Cluster Strength** sets how tightly the groups pull together.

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

- Hold an open hand up to the camera, palm facing it and fingers spread, for a moment to take control
- Pinch over a memory to select it
- Make a fist to grab the graph and move it, nearer and farther too
- Pinch with both hands to pan, zoom, and rotate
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
│   ├── NodeLabels.tsx         # Names of the selected, hovered, and nearby memories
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
│   ├── useLiveSpotlight.ts    # When a live event may dim the scene and light its memories
│   ├── useOpenRecall.ts       # Opened recall from ticker row: lights results, loads missing
│   ├── useTimeTravel.ts       # Temporal navigation
│   ├── usePathfinding.ts      # Shortest-path algorithm
│   ├── useClusterDetection.ts # Spatial clustering
│   ├── usePersistentState.ts  # Settings persisted to localStorage
│   └── ...
└── lib/
    ├── types.ts               # TypeScript type definitions
    ├── activity.ts            # Module-singleton activity bus (fires/pulses)
    ├── choreography.ts        # Stages the ripple, expansions, and live events on the bus
    ├── connectionScale.ts     # Connection-based size scale (hubs vs isolated)
    ├── importanceScale.ts     # Importance-based glow
    ├── placeNewcomers.ts      # Finds spots for memories that join a settled layout
    ├── connection.ts          # Which server and token to use (link or saved)
    ├── edgeStyles.ts          # Relationship visual styles + isRelationVisible
    ├── recallExplain.ts       # Score/signal breakdown from /recall response
    ├── streamEvents.ts        # ActivityItem and ActivityKind types
    ├── palette.ts             # Canonical type/edge colors
    └── sounds.ts              # UI sound effects
```

The app is a single-page React application built with Vite and TanStack Query. Settings (forces, display, clustering, relationships) persist via `usePersistentState`. The API client handles authentication and communicates with the AutoMem REST API.
