import assert from 'node:assert/strict';
import test from 'node:test';

import { anchorsOf, listDocs, readDoc } from './helpers/doc-pages.mjs';

// A Claude.ai connector covers the web, Claude Desktop, mobile and Claude Code. The Claude
// Code plugins add the hooks and the skill. Facts from code.claude.com/docs/en/mcp and
// code.claude.com/docs/en/plugins/install.

test('no page promises that the Claude Code plugin updates itself', async () => {
  for (const { path, text } of await listDocs()) {
    assert.doesNotMatch(text, /auto-updating (?:Claude Code plugin|marketplace)|\*\*auto-updates\*\*|automatic marketplace updates/u, path);
  }
  const page = await readDoc('platforms/claude-code.md');
  assert.match(page, /^### Update the plugin$/mu);
  assert.match(page, /claude plugin update automem@verygoodplugins-mcp-automem/u);
});

test('no page describes setup as a future alias of install', async () => {
  for (const { path, text } of await listDocs()) {
    assert.doesNotMatch(text, /`setup` (?:becomes an alias|is still the older|still uses this flow)/u, path);
  }
});

test('Claude.ai page puts OAuth first and prefills the connector with a plain /mcp URL', async () => {
  const page = await readDoc('platforms/claude-web.md');
  const oauth = page.indexOf('**With OAuth (recommended):**');
  assert.ok(oauth > -1 && oauth < page.indexOf('**With a header:**'));
  // The line break pins that nothing, such as a token, follows /mcp in the link.
  assert.ok(
    page.includes(
      'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=AutoMem&connectorUrl=https%3A%2F%2Fyour-mcp-bridge.up.railway.app%2Fmcp\n',
    ),
  );
  assert.match(page, /^claude mcp add --web AutoMem "https:\/\/your-mcp-bridge\.up\.railway\.app\/mcp"$/mu);
});

test('Claude Code page says what the connector does there', async () => {
  const page = await readDoc('platforms/claude-code.md');
  assert.match(page, /brings the memory tools and nothing else/u);
  assert.match(page, /\*\*The local `automem` plugin:\*\*[^\n]*every memory tool appears twice/u);
});

test('Claude Desktop page offers the connector before the local server', async () => {
  const page = await readDoc('platforms/claude-desktop.md');
  const connector = page.indexOf('\n## Connect with a custom connector\n');
  assert.ok(connector > -1 && connector < page.indexOf('\n## Installation\n'));
});

test('links between the three Claude pages resolve', async () => {
  const names = ['claude-code', 'claude-desktop', 'claude-web'];
  const pages = new Map();
  for (const name of names) pages.set(name, await readDoc(`platforms/${name}.md`));
  let checked = 0;
  for (const { path, text } of await listDocs()) {
    for (const [, name, id] of text.matchAll(/\/docs\/platforms\/(claude-(?:code|desktop|web))\/#([^)\s"]+)/gu)) {
      assert.ok(anchorsOf(pages.get(name)).has(id), `${path} links to a missing anchor: ${name}#${id}`);
      checked += 1;
    }
  }
  assert.ok(checked >= 5, `expected links into the Claude pages, found ${checked}`);
});
