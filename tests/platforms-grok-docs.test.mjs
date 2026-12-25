import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { isPinnedSha } from './helpers/source-pins.mjs';

// Grok reaches AutoMem three ways: the Grok Build CLI (local stdio), the Grok Bot plugin
// (stdio on the cloud Bot computer) and the remote MCP sidecar with OAuth (grok.com and
// Grok Bot). The page has to keep them apart, because their URLs, credentials and tool
// sets differ.
const docsRoot = new URL('../src/content/docs/docs/', import.meta.url);

async function readDoc(path) {
  return readFile(new URL(path, docsRoot), 'utf8');
}

async function readRepoFile(path) {
  return readFile(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8');
}

function section(page, heading, nextHeading) {
  const start = page.indexOf(`\n${heading}\n`);
  assert.notEqual(start, -1, `expected the "${heading}" section`);
  const end = nextHeading ? page.indexOf(`\n${nextHeading}\n`, start + 1) : page.length;
  assert.notEqual(end, -1, `expected "${nextHeading}" after "${heading}"`);
  return page.slice(start, end);
}

// Anchors a page offers: its headings, slugged the way Starlight does, plus explicit ids.
function anchors(page) {
  const fromHeadings = [...page.matchAll(/^#{2,4} (.+)$/gmu)].map(([, text]) =>
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N} -]/gu, '')
      .trim()
      .replace(/ /gu, '-'),
  );
  const fromIds = [...page.matchAll(/id="([^"]+)"/gu)].map(([, id]) => id);
  return new Set([...fromHeadings, ...fromIds]);
}

// Same rule as the source repos' docs-dispatch workflow: a pattern ending in "/**"
// matches by prefix, anything else has to equal the path.
function affectedDocs(entries, changedFiles) {
  const matches = (file, pattern) =>
    pattern.endsWith('/**') ? file.startsWith(pattern.slice(0, -2)) : file === pattern;
  return new Set(
    Object.entries(entries)
      .filter(([pattern]) => changedFiles.some((file) => matches(file, pattern)))
      .flatMap(([, slugs]) => slugs),
  );
}

test('the Grok page keeps its three routes in separate sections', async () => {
  const page = await readDoc('platforms/grok.md');

  assert.match(page, /^title: Grok$/mu);
  for (const heading of ['## Grok Build', '## Grok Bot', '## Remote MCP sidecar']) {
    assert.match(page, new RegExp(`^${heading}$`, 'mu'), heading);
  }
  // The table at the top is how a reader picks a route.
  assert.match(page, /\[Grok Build\]\(#grok-build\)/u);
  assert.match(page, /\[Grok Bot\]\(#grok-bot\)/u);
  assert.match(page, /\(#remote-mcp-sidecar\)/u);
});

test('Grok Build is set up through the native config, not a Claude or Cursor import', async () => {
  const build = section(await readDoc('platforms/grok.md'), '## Grok Build', '## Grok Bot');

  // Without --target the guided installer asks where AutoMem should run and offers a new hosted service first.
  assert.match(build, /npx @verygoodplugins\/mcp-automem@latest install --target existing --clients grok/u);
  assert.match(build, /npx @verygoodplugins\/mcp-automem@latest grok \\/u);
  assert.match(build, /`\[mcp_servers\.memory\]` in `~\/\.grok\/config\.toml`/u);
  assert.match(build, /`AUTOMEM_PROCESS_TAG=grok:memory`/u);
  assert.match(build, /`~\/\.grok\/AGENTS\.md`/u);
  assert.match(build, /`\$GROK_HOME`/u);
  assert.match(build, /Pass the key that belongs to the endpoint you pass\./u);
  assert.match(build, /`disabled_mcp_servers`/u);
  assert.match(build, /`Mcp error: -32603: fetch failed`/u);
  assert.match(build, /npx @verygoodplugins\/mcp-automem@latest uninstall grok$/mu);
});

test('the Grok Bot plugin takes the API URL and ships without delete_memory', async () => {
  const bot = section(await readDoc('platforms/grok.md'), '## Grok Bot', '## Remote MCP sidecar');

  assert.match(bot, /\*\*AutoMem API URL\*\*/u);
  assert.match(bot, /It is not the sidecar's `\/mcp` URL\./u);
  // A current API refuses memory requests without a token, so the key is not optional.
  assert.match(bot, /The key is the `AUTOMEM_API_TOKEN` of your memory service\./u);
  assert.doesNotMatch(bot, /if your service (?:needs|requires) one/u);
  assert.match(bot, /`localhost` on the Bot computer isn't your machine/u);
  assert.match(bot, /^### Five tools, not six$/mu);
  assert.match(bot, /leaves out `delete_memory`/u);
  assert.match(bot, /`update_memory`/u);
  // A custom server has no manifest to filter its tools, and the page has to say so.
  assert.match(bot, /A custom server also exposes `delete_memory`/u);
});

test('the sidecar route signs in with OAuth and never puts a token in the URL', async () => {
  const page = await readDoc('platforms/grok.md');
  const remote = section(page, '## Remote MCP sidecar', '## Related');

  assert.match(remote, /they sign in with OAuth/u);
  assert.match(remote, /`MCP_OAUTH_SECRET`/u);
  assert.match(remote, /releases\/tag\/v0\.17\.0/u);
  assert.match(remote, /\(\/docs\/platforms\/chatgpt\/#turn-on-oauth\)/u);
  assert.match(remote, /`https:\/\/your-mcp-bridge\.up\.railway\.app\/mcp`/u);
  assert.match(remote, /\*\*Read and write\*\* or \*\*Read only\*\*/u);
  assert.match(remote, /`recall_memory` and `check_database_health`/u);
  assert.match(remote, /\(\/docs\/reference\/authentication\/#close-an-open-sidecar\)/u);

  assert.doesNotMatch(page, /\/mcp(?:\/sse)?\?[a-z_]*(?:token|key)=/iu);
  assert.doesNotMatch(page, /[?&](?:api_token|api_key|apiKey|access_token)=/u);
});

test('every in-site anchor the Grok page links to exists', async () => {
  const page = await readDoc('platforms/grok.md');
  const links = [...page.matchAll(/\]\((\/docs\/[a-z0-9/-]+\/)?#([a-z0-9-]+)\)/gu)];
  assert.ok(links.length >= 6, 'expected the page to link to anchors');

  for (const [, target, anchor] of links) {
    const path = target ? `${target.slice('/docs/'.length, -1)}.md` : 'platforms/grok.md';
    assert.ok(anchors(await readDoc(path)).has(anchor), `${path} has no #${anchor}`);
  }
});

test('Grok page source links use a published mcp-automem release', async () => {
  const page = await readDoc('platforms/grok.md');
  const links = [
    ...page.matchAll(
      /https:\/\/github\.com\/verygoodplugins\/mcp-automem\/blob\/([^/]+)\/([^\s)#]+)/gu,
    ),
  ];
  const files = links.map(([, , file]) => file);

  assert.ok(files.includes('templates/grok/config.toml'));
  assert.ok(files.includes('plugins/automem/.cursor-plugin/plugin.json'));
  assert.ok(
    links.every(([, sha]) => isPinnedSha('mcp-automem', sha)),
    'Grok page source links must use a pinned mcp-automem revision',
  );
});

test('the sidebar and both platform lists link the Grok page', async () => {
  const config = await readRepoFile('astro.config.mjs');
  assert.match(config, /\{ label: 'Grok', slug: 'docs\/platforms\/grok' \}/u);

  const introduction = await readDoc('getting-started/introduction.md');
  assert.match(introduction, /^- \[Grok Build\]\(\/docs\/platforms\/grok\/\)$/mu);
  assert.match(introduction, /\[Grok\]\(\/docs\/platforms\/grok\/#remote-mcp-sidecar\)/u);

  const overview = await readDoc('overview.md');
  assert.match(overview, /- \*\*\[Grok Build\]\(\/docs\/platforms\/grok\/\)\*\*: `~\/\.grok\/config\.toml`/u);
  assert.match(overview, /- \*\*\[Grok\]\(\/docs\/platforms\/grok\/#remote-mcp-sidecar\)\*\*/u);
});

test('changes to the Grok installer, template and plugin manifest flag the Grok page', async () => {
  const map = JSON.parse(await readRepoFile('scripts/file-doc-map.json'));
  const sources = [
    'src/cli/grok.ts',
    'src/cli/grok-config.ts',
    // Shared flags and the rule that pairs a key with its endpoint, the guided installer, the uninstaller.
    'src/cli/host-toolkit.ts',
    'src/cli/install.ts',
    'src/cli/uninstall.ts',
    'templates/grok/config.toml',
    'templates/grok/memory-rules.md',
    'plugins/automem/.cursor-plugin/plugin.json',
    // The Grok Bot steps come from the install guide and nowhere else.
    'INSTALLATION.md',
  ];

  for (const file of sources) {
    assert.ok(
      affectedDocs(map['mcp-automem'], [file]).has('platforms/grok'),
      `${file} should flag platforms/grok`,
    );
  }
  // The wider patterns keep flagging what they flagged before.
  assert.ok(affectedDocs(map['mcp-automem'], ['templates/grok/config.toml']).has('cli/config-tools'));
  assert.ok(
    affectedDocs(map['mcp-automem'], ['plugins/automem/.cursor-plugin/plugin.json']).has(
      'platforms/claude-code',
    ),
  );
});
