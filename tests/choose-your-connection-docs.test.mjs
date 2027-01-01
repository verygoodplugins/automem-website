import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { anchorsOf, listDocs, readDoc } from './helpers/doc-pages.mjs';
const PAGE = 'getting-started/choose-your-connection.md';
const repo = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
function section(page, heading) {
  const start = page.indexOf(`\n## ${heading}\n`);
  assert.notEqual(start, -1, `expected "## ${heading}"`);
  const end = page.indexOf('\n## ', start + 1);
  return page.slice(start, end === -1 ? undefined : end);
}
const rows = (text) => [...text.matchAll(/^\| (.+) \|$/gmu)]
  .map(([, r]) => r.split(' | ').map((c) => c.trim())).filter(([c]) => !/^:?-+:?$/u.test(c));
// Yes, No or Unverified for Local, OAuth and header, then the recommended mode for a hosted service.
const EVERY = ['Yes', 'Yes', 'Yes', 'Remote, OAuth'];
const HOSTS = {
  'Claude Code': EVERY, 'Claude Desktop': EVERY, Codex: EVERY, 'Grok Build desktop (formerly Cursor)': EVERY, 'Grok Build CLI': EVERY,
  'Copilot CLI': EVERY, 'Copilot in VS Code': EVERY, Hermes: EVERY, Antigravity: EVERY,
  'Claude.ai and mobile': ['No', 'Yes', 'Yes', 'Remote, OAuth'],
  // OpenAI's docs: the desktop app, Codex CLI and IDE extension share ~/.codex/config.toml.
  'ChatGPT desktop': EVERY,
  'ChatGPT on the web and your phone': ['No', 'Yes', 'No', 'Remote, OAuth'],
  'grok.com': ['No', 'Yes', 'No', 'Remote, OAuth'],
  // OAuth confirmed via the automem-remote plugin syncing from Cursor; header auth unverified.
  'Grok Bot': ['Yes', 'Yes', 'Unverified', 'Remote, OAuth'],
  OpenClaw: ['Yes', 'Yes', 'Yes', 'Local'],
  // It can run the npx server itself, so Local comes first, as everywhere OAuth is not possible.
  'Copilot coding agent': ['Yes', 'No', 'Yes', 'Local'],
  'ElevenLabs Agents': ['No', 'No', 'Yes', 'Remote, header'],
};
test('the host matrix covers every host with the agreed answers', async () => {
  const table = rows(section(await readDoc(PAGE), 'What each host supports'));
  assert.deepEqual(table[0], ['Host', 'Local', 'Remote, OAuth', 'Remote, header', 'Start with']);
  const found = Object.fromEntries(table.slice(1).map(([host, ...cells]) => [
    host.replace(/^\[([^\]]+)\]\([^)]+\)$/u, '$1'),
    [...cells.slice(0, 3).map((cell) => cell.match(/^(?:Yes|No|Unverified)\b/u)?.[0]), cells[3]],
  ]));
  assert.deepEqual(found, HOSTS);
});
const SECTIONS = {
  'Two URLs': ['No field takes both', '| AutoMem API URL | `https://your-automem.up.railway.app` | `AUTOMEM_API_URL` | `AUTOMEM_API_KEY` |',
    '| Remote MCP URL | `https://your-mcp-bridge.up.railway.app/mcp` | `AUTOMEM_MCP_URL` | `AUTOMEM_MCP_TOKEN` |',
    // The installer reads these two from 0.20.0. The plugin's form has the same fields, but an export does not fill them.
    'are for the installer in `mcp-automem` 0.20.0 or later', "The Grok Build desktop marketplace plugin doesn't read these variables from your shell"],
  'Which one to use': ['never picks header mode on its own',
    'A run with `--yes` or without a terminal stays on Local unless you pass a flag',
    // The published installer sets up Local only, and ignores the 0.20.0 flags without an error.
    'Up to `mcp-automem` 0.19, the installer sets up Local only'],
  'Local Docker only': ['has no MCP bridge', 'http://127.0.0.1:8001', 'unless you changed the port', '`test-token`', 'install --target local',
    // The 0.19.3 installer leaves the key out of the Claude Code plugin, and calls then fail with 401.
    'Before `mcp-automem` 0.20.0, the Claude Code plugin', '/plugin configure automem@verygoodplugins-mcp-automem', '`~/.automem/server/.env`'],
  'Turn on OAuth': ['v0.17.0', '`MCP_OAUTH_SECRET`', '`MCP_PUBLIC_URL`', '`oauth_enabled`', '`oauth_disabled`'],
  'Read only or read and write': ['`recall_memory` and `check_database_health`', 'includes `delete_memory`'],
  // A call that comes back 401 is still a call, so the check has to be the answer, not the attempt.
  'Check that it works': ['health check passes with a wrong token', 'without an authentication error'],
  'End a connection': ['(/docs/architecture/mcp-bridge/#oauth-sign-in)'],
};
test('each section says what its reader needs', async () => {
  const page = await readDoc(PAGE);
  for (const [heading, texts] of Object.entries(SECTIONS)) {
    for (const text of texts) assert.ok(section(page, heading).includes(text), `${heading} needs: ${text}`);
  }
  // A reader with local Docker only has nothing to sign in to.
  assert.doesNotMatch(section(page, 'Local Docker only'), /OAuth|MCP_OAUTH_SECRET/u);
});
test('the rules a reader follows by hand come before the ones that need 0.20.0', async () => {
  const body = section(await readDoc(PAGE), 'Which one to use');
  assert.ok(body.indexOf('Local Docker means Local') < body.indexOf('0.20.0'), 'the order comes first');
  assert.ok(body.indexOf('Up to `mcp-automem` 0.19') < body.indexOf('--transport'), 'the published installer comes before the new flags');
});
test('every page the guide names for remote steps has the bridge URL to enter', async () => {
  const body = section(await readDoc(PAGE), 'Which one to use');
  const steps = body.split('\n').find((line) => line.includes('These pages have the steps'));
  const pages = [...steps.matchAll(/\(\/docs\/(platforms\/[a-z-]+)\//gu)].map(([, page]) => page);
  assert.equal(pages.length, 5);
  for (const page of pages) assert.match(await readDoc(`${page}.md`), /your-mcp-bridge[^\s`]*\/mcp/u, page);
});
test('the guide and the Grok page document that Grok Bot OAuth is confirmed via the remote plugin', async () => {
  const grok = await readDoc('platforms/grok.md');
  // automem-remote/README.md confirms OAuth on Grok Bot (src: plugins/automem-remote/README.md@371bbefa)
  assert.match(grok.slice(grok.indexOf('## Remote MCP bridge')), /automem-remote.*Cursor|Grok Bot.*OAuth.*confirmed|confirmed.*Grok Bot/isu);
});
test('everything links here, and the old ChatGPT anchor survives', async () => {
  const url = '/docs/getting-started/choose-your-connection/';
  assert.match(await repo('astro.config.mjs'),
    /label: 'Hosting',\n\s+collapsed: true,\n\s+items: \[\n\s+\{ label: 'Choose Your Connection', slug: 'docs\/getting-started\/choose-your-connection' \}/u);
  assert.ok((await repo('public/llms.txt')).includes(`https://automem.ai${url}`));
  for (const path of ['getting-started/quick-start.md', 'getting-started/introduction.md', 'overview.md', 'architecture/components.md', 'architecture/mcp-bridge.md']) {
    assert.ok((await readDoc(path)).includes(url), path);
  }
  for (const { path, text } of await listDocs()) assert.doesNotMatch(text, /chatgpt\/#turn-on-oauth/u, path);
  assert.ok(anchorsOf(await readDoc('platforms/chatgpt.md')).has('turn-on-oauth'));
});
