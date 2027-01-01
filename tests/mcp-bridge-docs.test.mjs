import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { isPinnedSha } from './helpers/source-pins.mjs';

const defaultPagePath = fileURLToPath(
  new URL('../src/content/docs/docs/architecture/mcp-bridge.md', import.meta.url),
);
const pagePath = process.env.MCP_BRIDGE_DOCS_PAGE_PATH || defaultPagePath;

async function readResultFormatting() {
  const page = await readFile(pagePath, 'utf8');
  const resultFormatting = page.match(/### Result Formatting\n([\s\S]*?)\n---/);

  assert.ok(resultFormatting, 'expected a Result Formatting section');
  return resultFormatting[1];
}

test('MCP bridge result-formatting links use a recorded mcp-automem release pin', async () => {
  const section = await readResultFormatting();
  const sourceLinks = [
    ...section.matchAll(/https:\/\/github\.com\/verygoodplugins\/mcp-automem\/blob\/([^/]+)\/src\/recall-memory\.ts#L\d+-L\d+/g),
  ];

  assert.ok(sourceLinks.length >= 2, 'expected pinned recall-memory.ts source links');
  assert.ok(
    sourceLinks.every(([, sha]) => isPinnedSha('mcp-automem', sha)),
    'result-formatting links must use a recorded mcp-automem release pin',
  );
});

test('MCP bridge documents compact Created output and its timing rationale', async () => {
  const section = await readResultFormatting();

  assert.match(section, /compact[\s\S]*`Created:`[\s\S]*timestamp[\s\S]*created_at/i);
  // renderTextBlock() in v0.17.0: "ID:" on one line, "Created: … Updated: …" on the next.
  assert.match(section, /a line with the `ID:` and a line with `Created:` and `Updated:`/i);
  // The items format carries no date.
  assert.match(section, /`items` shows only the ID and the content/i);
  assert.match(section, /relative language[\s\S]*current moment/i);
});

test('MCP bridge documents the detailed fields', async () => {
  const section = await readResultFormatting();

  // renderDetailedBlock() in v0.17.0 labels the date "Created:", not "Timestamp:".
  assert.match(section, /\*\*Detailed \(`detailed`\):\*\*[^\n]*`Created:`, `Updated:`/i);
  assert.doesNotMatch(section, /`Timestamp:`/);
});

test('MCP bridge documents json output and the response budget', async () => {
  const section = await readResultFormatting();

  assert.match(section, /\*\*Full \(`json`\):\*\* Returns each result with its full content/i);
  // buildRecallMemoryResponse() step 3: an oversized first json result is shown compact.
  assert.match(section, /it comes back as a preview and `truncation\.compacted_results` is `1`/i);
  // Since v0.17.0 json goes through the renderer and its budget instead of passing the API response on.
  assert.match(section, /cut content off after 400 characters/i);
  assert.match(section, /stays within about 18,000 tokens in every format/i);
  assert.match(section, /Bridges older than v0\.17\.0 return the API's own response for `json`/i);
});
