import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { pinnedShaPattern } from './helpers/source-pins.mjs';

const pagePath = fileURLToPath(
  new URL('../src/content/docs/docs/reference/configuration.md', import.meta.url),
);
const automemReleaseSha = pinnedShaPattern('automem');
const mcpReleaseSha = pinnedShaPattern('mcp-automem');

async function readPage() {
  return readFile(pagePath, 'utf8');
}

test('configuration reference matches the audited AutoMem and MCP release behavior', async () => {
  const page = await readPage();

  assert.match(page, new RegExp(automemReleaseSha, 'u'));
  assert.match(page, new RegExp(mcpReleaseSha, 'u'));

  assert.match(page, /AutoMem defaults `PORT` to `8001` when unset/i);
  assert.match(page, /platform(?:-set)? non-`8001` `PORT` can conflict with callers using `:8001`/i);
  assert.doesNotMatch(page, /Flask defaults to port 5000 if unset/i);
  assert.doesNotMatch(page, /Railway requires `PORT=8001` explicitly set/i);

  assert.match(
    page,
    /Voyage\s*→\s*OpenAI\s*→\s*Ollama \(when configured\)\s*→\s*FastEmbed\s*→\s*placeholder/i,
  );
  assert.doesNotMatch(page, /then local\/Ollama, then placeholder/i);

  assert.match(page, /missing_ids\s*=\s*falkor_ids\s*-\s*qdrant_ids/i);
  assert.match(page, /queues every missing ID/i);
  assert.doesNotMatch(page, /drift exceeds 5%/i);

  assert.match(
    page,
    /1\.\s*`AUTOMEM_API_KEY`[\s\S]*2\.\s*`AUTOMEM_API_TOKEN`[\s\S]*3\.\s*`CLAUDE_PLUGIN_OPTION_API_KEY` \(or `CLAUDE_PLUGIN_OPTION_api_key`\)[\s\S]*4\.\s*`CLAUDE_PLUGIN_OPTION_API_TOKEN` \(or `CLAUDE_PLUGIN_OPTION_api_token`\)/i,
  );
  assert.match(page, /API key lookup[\s\S]*?CLAUDE_PLUGIN_OPTION_api_key[\s\S]*?CLAUDE_PLUGIN_OPTION_api_token/);
  assert.doesNotMatch(page, /claude_plugin_option_api_(?:key|token)/);
  assert.match(page, /AUTOMEM_CONNECTION_FILE[\s\S]*?URL and key are used together/);
  assert.match(page, /A key saved with a plugin URL is withheld if another URL wins/);
  assert.match(page, /### MCP Bridge Address[\s\S]*?AUTOMEM_MCP_URL[\s\S]*?mcp_url/);
  assert.match(page, /AUTOMEM_API_TOKEN` \| Required for the service \| `503`/);
  assert.match(page, /ADMIN_API_TOKEN` \| Required for admin operations \| `403`/);
  assert.doesNotMatch(page, /^\| `(?:GRAPH_NAME|COLLECTION_NAME|MEMORY_TYPES|RELATIONSHIP_TYPES|ALLOWED_RELATIONS)` \|/m);

  assert.match(page, /Lowercase `memory` maps to `Context`, while `Memory` is stored as supplied/);
  assert.match(page, /\[mcp_servers\.memory\]/);
  assert.match(page, /\[mcp_servers\.memory\.env\]/);
  assert.doesNotMatch(page, /\[mcp\.servers\.automem\]/);
});
