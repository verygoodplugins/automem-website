import assert from 'node:assert/strict';
import test from 'node:test';

import { anchorsOf, readDoc } from './helpers/doc-pages.mjs';

// The mcp-automem installer ends with the steps that are left and a link to one of these
// pages (CLIENT_GUIDES in src/cli/clients.ts). The sign-in steps match signInStep() in
// src/cli/connection-input.ts.
const SIGN_IN = {
  'claude-code': ['claude mcp login plugin:automem-remote:memory', 'claude mcp login memory'],
  codex: ['codex mcp login memory'],
  cursor: ['Customize → Automem → memory', 'Settings → Tools & MCPs → memory'],
  'github-copilot': ['/mcp auth automem'],
  grok: ['run `/mcps`, select `memory` and press `i`'],
  hermes: ['hermes mcp login automem'],
};
const page = (name) => readDoc(`platforms/${name}.md`);

function finish(text, name) {
  const headings = [...text.matchAll(/^## (.+)$/gmu)];
  assert.equal(headings[0]?.[1], 'Finish setup after the installer', `${name}: it is the first section`);
  return text.slice(headings[0].index, headings[1].index);
}

for (const name of [...Object.keys(SIGN_IN), 'openclaw']) {
  test(`${name}: the page opens with the steps that finish the setup`, async () => {
    const text = await page(name);
    const body = finish(text, name);
    assert.ok(body.includes('ask: "What do you remember about me?"'), 'the closing check');
    assert.match(body, /without an authentication error/u);
    assert.match(body, /^### Find your API token$/mu);
    assert.match(body, /`AUTOMEM_API_TOKEN` of your AutoMem server/u);
    assert.match(body, /Never put the token in a URL/u);
    const anchors = anchorsOf(text);
    for (const [, id] of body.matchAll(/\]\(#([^)\s]+)\)/gu)) assert.ok(anchors.has(id), `no #${id}`);
  });
}

for (const [name, steps] of Object.entries(SIGN_IN)) {
  test(`${name}: the sign-in step is the one the installer prints`, async () => {
    const body = finish(await page(name), name);
    for (const step of steps) assert.ok(body.includes(step), step);
    assert.match(body, /`?mcp-automem`? 0\.20\.0/u);
    assert.match(body, /choose \*\*Read and write\*\*/u);
    assert.match(body, /^### Local connection$/mu);
  });
}

// A tool that is already running takes up the sign-in when it restarts.
for (const [name, restart] of [['hermes', 'Restart Hermes'], ['claude-code', 'Restart Claude Code']]) {
  test(`${name}: the restart comes after the sign-in`, async () => {
    const body = finish(await page(name), name);
    const signIn = body.indexOf('select **Connect**');
    assert.ok(signIn > -1 && body.indexOf(restart) > signIn);
  });
}

test('OpenClaw gets a local connection only', async () => {
  const body = finish(await page('openclaw'), 'openclaw');
  assert.match(body, /don't connect it to an MCP bridge, so there is no sign-in/u);
  assert.doesNotMatch(body, /--mcp-url|Read and write/u);
});

test('Cursor: no restart, no promise to hide delete_memory, and both ways to keep one copy', async () => {
  const text = await page('cursor');
  for (const path of ['platforms/cursor.md', 'cli/platform-installers.md']) {
    assert.doesNotMatch(await readDoc(path), /fully restart Cursor|exposes five tools/iu, path);
  }
  assert.match(text, /all six tools, `delete_memory` included/u);
  assert.match(text, /\| \*\*Remote MCP URL(?: \(required\))?\*\* \|/u);
  assert.match(finish(text, 'cursor'), /claude plugin disable automem@verygoodplugins-mcp-automem --scope user/u);
  // A blank marketplace form uses the connection of the Local copy, so the order matters.
  const keep = text.slice(text.indexOf('**To keep the marketplace copy:**'));
  assert.ok(keep.indexOf('fill in [its form]') < keep.indexOf('Disable the Local copy'));
  // The form names the bridge but does not sign in to it.
  assert.ok(keep.indexOf('Disable the Local copy') < keep.indexOf('[sign in](#mcp-bridge-with-oauth)'));
});

test('Claude Code: the ~/.claude.json entry has its own heading, linked from the top', async () => {
  const text = await page('claude-code');
  assert.match(text, /^#### Step 1: Add the MCP server to `~\/\.claude\.json`$/mu);
  assert.match(finish(text, 'claude-code'), /\(#step-1-add-the-mcp-server-to-claudejson\)/u);
  // Up to 0.19 the installer does not save the token in the plugin.
  assert.match(finish(text, 'claude-code'), /Before `mcp-automem` 0\.20\.0, the plugin doesn't get the token/u);
});
