import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { isPinnedSha } from './helpers/source-pins.mjs';

const pagePath = fileURLToPath(
  new URL('../src/content/docs/docs/graph-viewer/overview.md', import.meta.url),
);

async function readPage() {
  return readFile(pagePath, 'utf8');
}

function section(page, startHeading, endHeading) {
  const start = page.indexOf(startHeading);
  const end = page.indexOf(endHeading, start + startHeading.length);

  assert.notEqual(start, -1, `expected a "${startHeading}" heading`);
  assert.notEqual(end, -1, `expected a "${endHeading}" heading after "${startHeading}"`);

  return page.slice(start, end);
}

function tableRows(markdown) {
  return markdown
    .split('\n')
    .filter((line) => line.startsWith('|') && !/^\|[-| ]+\|$/u.test(line))
    .map((line) =>
      line
        .slice(1, -1)
        .split('|')
        .map((cell) => cell.trim()),
    );
}

test('/viewer route links use the current validated AutoMem revision', async () => {
  const page = await readPage();
  const links = [
    ...page.matchAll(/https:\/\/github\.com\/verygoodplugins\/automem\/blob\/([^/]+)\/([^)#\s]+)/g),
  ];

  assert.ok(links.length >= 1, 'expected a source link for the /viewer compatibility route');
  assert.ok(
    links.some(([, , file]) => file === 'automem/api/viewer.py'),
    'expected the /viewer route to link to automem/api/viewer.py',
  );
  assert.ok(
    links.every(([, sha]) => isPinnedSha('automem', sha)),
    'AutoMem source links must use a validated AutoMem revision',
  );

  const viewerLinks = [
    ...page.matchAll(
      /https:\/\/github\.com\/verygoodplugins\/automem-graph-viewer\/blob\/([^/]+)\//g,
    ),
  ];
  assert.ok(
    viewerLinks.every(([, sha]) => isPinnedSha('automem-graph-viewer', sha)),
    'graph-viewer source links must use a validated graph-viewer revision',
  );
});

test('/viewer is described as a configured redirect, not a bundled viewer', async () => {
  const page = await readPage();
  const intro = section(page, 'The AutoMem Graph Viewer is a standalone', '![AutoMem Graph Viewer overview');

  assert.match(intro, /needs `GRAPH_VIEWER_URL`/);
  assert.match(intro, /without it, `\/viewer` answers 503/);
  assert.match(intro, /`ENABLE_GRAPH_VIEWER` is enabled, which is the default/);
  assert.match(intro, /skips the API-token guard, but the viewer's own API calls do not/);
  assert.match(intro, /they need your `AUTOMEM_API_TOKEN`\. From v0\.17\.0 the API answers `503` to them if the server has no token set/);
  assert.doesNotMatch(intro, /directly from a running AutoMem instance/);
  assert.doesNotMatch(intro, /compatibility routes that redirect into the graph viewer/);
});

test('overview size documents the client-side cap and its hidden override', async () => {
  const page = await readPage();
  const canvas = section(page, '### 3D Graph Canvas', '### Expandable Graph');

  assert.match(canvas, /loads the most important memories first, up to 2,000 nodes by default/);
  // DEFAULT_OVERVIEW_SIZE replaced MAX_SNAPSHOT as of automem-graph-viewer v0.7.0
  // (src/api/client.ts exports DEFAULT_OVERVIEW_SIZE = 2000)
  assert.match(canvas, /client-side limit \(`DEFAULT_OVERVIEW_SIZE`\)/);
  // Settings now offers 500, 1 000, 2 000, 5 000, 10 000, and All (up to 50 000)
  // (src/components/settings/SettingsPanel.tsx: OVERVIEW_SIZES = [500,1000,DEFAULT_OVERVIEW_SIZE,5000,10000,MAX_OVERVIEW_SIZE])
  assert.match(canvas, /\*\*Memories to show\*\* under Settings → Filters offers 500, 1,000, 2,000, 5,000, 10,000, and All/);
  assert.match(canvas, /`\?cap=5000`/);
  assert.match(canvas, /`localStorage\.automem_snapshot_cap = '5000'`/);
  assert.match(canvas, /URL parameter wins over `localStorage`/);
  // A bad ?cap= falls through to the saved size, and only then to the default (initialOverviewSize).
  assert.match(canvas, /non-numeric or below 1 is ignored, and without a usable one the viewer loads 2,000/);
  assert.match(canvas, /counts for that visit only/);
  assert.match(canvas, /not one of the presets shows up as an extra \*\*Memories to show\*\* button/);
  assert.doesNotMatch(canvas, /\(default 2,000 nodes\)/);
});

test('force settings list all five controls with their real names, ranges, and defaults', async () => {
  const page = await readPage();
  const canvas = section(page, '### 3D Graph Canvas', '### Expandable Graph');
  const forcesStart = canvas.indexOf('The **Forces** section of the Settings panel');
  assert.notEqual(forcesStart, -1, 'expected the Forces settings table');
  const forces = canvas.slice(forcesStart);
  const rows = tableRows(forces).slice(1);

  assert.match(canvas, /has five sliders, plus Reheat and Reset buttons/);
  assert.deepEqual(
    rows.map(([label, field, , range, fallback]) => [label, field, range, fallback]),
    [
      ['Center Force', '`centerStrength`', '0.01 to 0.2', '0.05'],
      ['Repel Force', '`chargeStrength`', '-200 to -20', '-100'],
      ['Link Force', '`linkStrength`', '0.1 to 1', '0.5'],
      ['Link Distance', '`linkDistance`', '20 to 100', '50'],
      ['Collision Radius', '`collisionRadius`', '1 to 4', '2'],
    ],
  );

  const effects = Object.fromEntries(rows.map(([label, , effect]) => [label, effect]));
  assert.equal(effects['Center Force'], 'Keeps the graph centered on the origin');
  assert.equal(
    effects['Link Force'],
    "How strongly each edge holds its preferred length, scaled by each relationship's own strength",
  );

  for (const wrong of [
    /Center gravity/i,
    /Pull toward the origin/,
    /pull their endpoints together/,
    /Charge strength/,
    /Minimum node spacing/,
    /-200 to -50/,
  ]) {
    assert.doesNotMatch(canvas, wrong);
  }
});

test('keyboard navigation lists the real shortcut map and credits search focus to the search bar', async () => {
  const page = await readPage();
  const navigation = section(page, '### Navigation', '### Hand Tracking Controls');
  const rows = tableRows(navigation).slice(1);

  assert.deepEqual(rows, [
    ['`↑` `↓` `←` `→`', 'Navigate between nodes'],
    ['`Shift` + `↑` `↓`', 'Navigate in the Z axis'],
    ['`]`', 'Next node'],
    ['`[`', 'Previous node'],
    ['`Esc`', 'Deselect, or cancel pathfinding'],
    ['`P`', 'Find a path from the selected node'],
    ['`R`', 'Reheat the simulation'],
    ['`Shift` + `R`', 'Reset the view'],
    ['`,`', 'Toggle settings'],
    ['`L`', 'Toggle labels'],
    ['`?`', 'Show the shortcuts panel'],
  ]);

  // `Enter` is not a node-select shortcut; it only picks a recent search inside the search box.
  assert.doesNotMatch(navigation, /\bEnter\b/);
  assert.doesNotMatch(navigation, /arrow keys to traverse nodes/);

  // `/` is a real shortcut, owned by the SearchBar rather than useKeyboardNavigation.
  assert.match(navigation, /`\/` or `Cmd`\/`Ctrl` \+ `K` focuses the search box/);
  assert.match(navigation, /\*\*SearchBar\*\* handles both/);
  assert.match(navigation, /`T` toggles the tag cloud/);
  assert.match(navigation, /`Cmd`\/`Ctrl` \+ `\[` and `Cmd`\/`Ctrl` \+ `\]`/);
  assert.match(navigation, /While time travel is active, `Space`/);
});

// Checked against automem-graph-viewer v0.7.0: useAuth.ts (SHOW_TEXT_KEY),
// useLiveActivity.ts (MAX_HELD, MAX_ITEMS), useLiveSpotlight.ts (WATCHED_AFTER_MS)
// and activity.ts (reducedMotion). The 25 is RECALL_EVENT_ID_CAP in AutoMem v0.18.0.
test('live activity describes the show on the graph and how long text stays revealed', async () => {
  const page = await readPage();
  const live = section(page, '### Live Activity', '### Timeline & Time Travel');

  assert.match(live, /remembers this for the server you are on until you hide the text again or disconnect/);
  assert.doesNotMatch(live, /never persisted|current session only/);
  assert.match(live, /needs AutoMem v0\.18\.0 or later/);
  assert.match(live, /never loads any by itself/);
  assert.match(live, /don't dim the scene over a search or a path/);
  assert.match(live, /alone for ten seconds/);
  assert.match(live, /newest 200 events that arrive while paused are held/);
  assert.match(live, /On resume what they changed reaches the graph, but they don't dim the scene/);
  assert.match(live, /ticker lists the 30 newest events/);
  assert.match(live, /names the first 25 results of a recall/);
  assert.match(live, /A new memory still grows in/);
  assert.match(live, /\| Dimmed \| Outside the current search, live event, filter, or selection \|/);
});

test('cluster modes use the labels from the Settings panel', async () => {
  const page = await readPage();
  const clusters = section(page, '### Cluster Detection', '### Navigation');

  assert.deepEqual(
    tableRows(clusters)
      .slice(1)
      .map(([mode]) => mode),
    ['**None**', '**By Type** (default)', '**By Tags**', '**Semantic**', '**By Entity**'],
  );
});

test('graph viewer pictures exist, are all used, and the animation has a still for reduced motion', async () => {
  const page = await readPage();
  const setup = await readFile(new URL('../src/content/docs/docs/graph-viewer/setup.md', import.meta.url), 'utf8');
  const used = new Set([...(page + setup).matchAll(/\/img\/docs\/(graph-viewer-[\w-]+\.\w+)/g)].map(([, name]) => name));
  const files = (await readdir(new URL('../public/img/docs/', import.meta.url))).filter((name) =>
    name.startsWith('graph-viewer-'),
  );

  assert.deepEqual([...used].sort(), files.sort());
  assert.match(
    page,
    /<source media="\(prefers-reduced-motion: reduce\)" srcset="\/img\/docs\/graph-viewer-live-still\.png" \/>\s*<img src="\/img\/docs\/graph-viewer-live\.webp"[^>]* alt="[^"]+"/,
  );
});
