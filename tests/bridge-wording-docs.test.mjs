import assert from 'node:assert/strict';
import test from 'node:test';
import { anchorsOf, listDocs, readDoc } from './helpers/doc-pages.mjs';

// In these pages "sidecar" is the metadata sidecar, a recall channel, not the MCP bridge.
const METADATA_SIDECAR_PAGES = new Set([
  'architecture/overview.md', 'core-concepts/hybrid-search.md', 'core-concepts/recall-tuning.md',
  'development/changelog.md', 'getting-started/environment-variables.md',
  'reference/api/recall-operations.md', 'reference/configuration.md', 'whats-new.md',
]);

test('docs call the remote service the MCP bridge', async () => {
  for (const { path, text } of await listDocs()) {
    if (METADATA_SIDECAR_PAGES.has(path)) continue;
    assert.doesNotMatch(text.replace(/<span id="[^"]+"><\/span>/gu, ''), /sidecar/iu, path);
  }
});

// Links from other sites and bookmarks use the left side, our own links the right side.
const DEPLOY = ['deploy-the-mcp-sidecar', 'deploy-the-mcp-bridge'];
const RENAMED = {
  'platforms/chatgpt.md': DEPLOY, 'platforms/claude-web.md': DEPLOY, 'platforms/elevenlabs.md': DEPLOY,
  'platforms/grok.md': ['remote-mcp-sidecar', 'remote-mcp-bridge'],
  'reference/authentication.md': ['close-an-open-sidecar', 'close-an-open-mcp-bridge'],
};

test('renamed headings keep their old anchors, and our links into those pages resolve', async () => {
  const targets = new Map();
  for (const [path, ids] of Object.entries(RENAMED)) {
    const found = anchorsOf(await readDoc(path));
    for (const id of ids) assert.ok(found.has(id), `${path} has no #${id}`);
    targets.set(`/docs/${path.replace(/\.md$/u, '')}/`, found);
  }
  for (const { path, text } of await listDocs()) {
    for (const [, page, id] of text.matchAll(/\]\((\/docs\/[a-z0-9/-]+\/)#([^)\s]+)\)/gu)) {
      if (targets.has(page)) assert.ok(targets.get(page).has(id), `${path} links to ${page}#${id}`);
    }
  }
});
