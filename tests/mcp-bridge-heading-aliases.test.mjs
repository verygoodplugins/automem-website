import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

// These headings were renamed when "sse" and "sidecar" left the bridge's name. Links from other sites
// and bookmarks still use the old anchors, so each one stays in place above its heading.
const ALIASES = {
  'architecture/mcp-bridge.md': {
    'mcp-sse-server-key-components': '### Remote Bridge Key Components',
    'mcp-sse-server-transport-protocols': '## Remote Bridge: Transport Protocols',
    'session-management-mcp-sse-server': '## Session Management (remote bridge)',
    'deployment-integration-mcp-sse-server': '## Deployment Integration (remote bridge)',
  },
  'deployment/railway.md': { 'mcp-sse-server-variables': '### mcp-automem Variables' },
  'development/structure.md': { 'mcp-sse-server--nodejs-sse-bridge': '#### `mcp-sse-server/` — MCP Bridge' },
  'platforms/chatgpt.md': { 'deploy-the-mcp-sidecar': '## Deploy the MCP Bridge' },
  'platforms/claude-web.md': { 'deploy-the-mcp-sidecar': '## Deploy the MCP Bridge' },
  'platforms/elevenlabs.md': { 'deploy-the-mcp-sidecar': '## Deploy the MCP Bridge' },
  'platforms/grok.md': { 'remote-mcp-sidecar': '## Remote MCP bridge' },
  'reference/authentication.md': {
    'sse-bridge-mcp-sse-server': '### MCP Bridge',
    'close-an-open-sidecar': '### Close an open MCP bridge',
  },
};

for (const [page, aliases] of Object.entries(ALIASES)) {
  test(`${page} keeps the anchors of its renamed bridge headings`, async () => {
    const source = await readFile(new URL(`../src/content/docs/docs/${page}`, import.meta.url), 'utf8');
    for (const [id, heading] of Object.entries(aliases)) {
      assert.ok(source.includes(`<span id="${id}"></span>\n\n${heading}\n`), `expected #${id} above "${heading}"`);
    }
  });
}
