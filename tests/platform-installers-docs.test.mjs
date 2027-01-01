import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { pinnedShaPattern } from './helpers/source-pins.mjs';

const defaultPagePath = fileURLToPath(
  new URL('../src/content/docs/docs/cli/platform-installers.md', import.meta.url),
);
const pagePath = process.env.PLATFORM_INSTALLERS_DOCS_PAGE_PATH || defaultPagePath;
const releaseSha = pinnedShaPattern('mcp-automem');

async function readPage() {
  return readFile(pagePath, 'utf8');
}

test('platform installers overview includes Copilot and current generated outputs', async () => {
  const page = await readPage();

  // The command never wrote the project's .github/ or .vscode/ files.
  const copilot = page.split('\n').find((line) => line.startsWith('| `copilot` |')) ?? '';
  assert.match(copilot, /`~\/\.copilot\/copilot-instructions\.md` \(CLI\)/);
  assert.match(copilot, /`~\/\.copilot\/instructions\/automem\.instructions\.md` \(VS Code\)/);
  assert.match(copilot, /VS Code: `\.vscode\/mcp\.json` \(manual\)/);
  assert.match(page, /\| `codex` \| .*`~\/\.codex\/config\.toml`.* \(automatic\) \|/);
  assert.ok(page.includes('~/.hermes/SOUL.md'));
  assert.ok(page.includes('mcp__automem__*'));
  assert.ok(page.includes('~/.grok/config.toml'));
  assert.match(page, /"memory"/);
  assert.match(page, /"args": \["-y", "@verygoodplugins\/mcp-automem@latest"\]/);
  assert.match(page, /Cursor can receive `AUTOMEM_API_URL` and `AUTOMEM_API_KEY` from the MCP config `env` block/);
});

test('platform installers claude desktop instructions link is release pinned', async () => {
  const page = await readPage();

  assert.match(
    page,
    new RegExp(
      String.raw`\[` + '`' + String.raw`templates\/CLAUDE_DESKTOP_INSTRUCTIONS\.md` + '`' + String.raw`\]\(https:\/\/github\.com\/verygoodplugins\/mcp-automem\/blob\/${releaseSha}\/templates\/CLAUDE_DESKTOP_INSTRUCTIONS\.md\)`,
      'u',
    ),
  );
  assert.doesNotMatch(page, /https:\/\/github\.com\/verygoodplugins\/mcp-automem\/blob\/main\/templates\/CLAUDE_DESKTOP_INSTRUCTIONS\.md/u);
});

test('platform installers claude code section describes hooks and retired scripts accurately', async () => {
  const page = await readPage();

  assert.match(page, /Hook scripts in `~\/\.claude\/hooks\/`/);
  assert.match(page, /removes retired hook-era files from older installs/);
  assert.doesNotMatch(page, /~\/\.claude\/scripts\//);
});

test('cloud platforms get the MCP endpoint of the bridge, not its bare domain', async () => {
  const page = await readPage();

  // The bridge serves MCP at /mcp and has no handler for /.
  assert.match(page, /the `\/mcp` URL of your deployed bridge:\n\n```\nhttps:\/\/your-mcp-bridge\.up\.railway\.app\/mcp\n```/u);
  // /mcp is Streamable HTTP only. A client that speaks the legacy SSE transport needs /mcp/sse.
  assert.match(page, /legacy SSE transport uses `https:\/\/your-mcp-bridge\.up\.railway\.app\/mcp\/sse` instead/u);
});
