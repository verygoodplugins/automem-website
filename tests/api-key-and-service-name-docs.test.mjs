import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const docsRoot = fileURLToPath(new URL('../src/content/docs/docs/', import.meta.url));

async function readAllDocs() {
  const names = await readdir(docsRoot, { recursive: true });
  const pages = names.filter((name) => /\.mdx?$/u.test(name));
  assert.ok(pages.length > 40, 'expected to find the docs pages');
  return Promise.all(
    pages.map(async (name) => [name, await readFile(path.join(docsRoot, name), 'utf8')]),
  );
}

function mermaidBlocks(page) {
  return [...page.matchAll(/```mermaid\n([\s\S]*?)\n```/gu)].map(([, block]) => block);
}

// AutoMem v0.17.0 answers 503 when it has no token and 401 when a request has none
// (automem/api/auth_helpers.py), so every client needs the key, local ones included.
test('no variable table marks AUTOMEM_API_KEY as optional', async () => {
  let rows = 0;
  for (const [name, page] of await readAllDocs()) {
    for (const [row] of page.matchAll(/^\| `AUTOMEM_API_KEY` \|.*$/gmu)) {
      rows += 1;
      assert.doesNotMatch(row, /\| No \||_optional_|authenticated (?:instances|deployments|endpoints)/u, `${name}: ${row}`);
    }
    assert.doesNotMatch(
      page,
      /`AUTOMEM_API_KEY`[^\n]*(?:if (?:the|your) endpoint needs one|if using (?:authentication|cloud deployment))/u,
      `${name} says the key is only needed sometimes`,
    );
  }
  assert.ok(rows >= 6, `expected the AUTOMEM_API_KEY rows, found ${rows}`);
});

// mcp-automem src/env.ts accepts either name, so a setup that uses only the older one works.
test('the client variable tables ask for one key under either name', async () => {
  for (const name of ['cli/config-tools.md', 'reference/configuration.md', 'getting-started/environment-variables.md']) {
    const page = await readFile(path.join(docsRoot, name), 'utf8');
    assert.match(page, /^\| `AUTOMEM_API_KEY` \| Yes, or `AUTOMEM_API_TOKEN` \|/mu, name);
    assert.match(page, /^\| `AUTOMEM_API_TOKEN` \| Only without `AUTOMEM_API_KEY` \|/mu, name);
  }
});

// The installer skips a blank key (src/cli/install.ts), and /health passes without one.
test('installer pages say what a blank API key does', async () => {
  for (const name of ['cli/setup.md', 'cli/guided-cloud-setup.md']) {
    const page = await readFile(path.join(docsRoot, name), 'utf8');
    assert.match(page, /blank[^\n]*isn't written[^\n]*`401`/u, name);
    assert.match(page, /AutoMem API key \(leave blank only for AutoMem 0\.16\.3 or older\)/u, name);
  }
});

// The Railway template and AutoMem v0.17.0's own guides name the API service `automem`.
// Only the notes for people who followed the older manual setup may use the old name.
test('Railway examples use the service name that the template creates', async () => {
  const allowed = [
    '<span id="memory-service-variables"></span>',
    ':::note[If your API service is called memory-service]',
    'Earlier versions of this page used that name for the manual setup.',
    'If yours has another name, such as `memory-service`,',
  ];
  let examples = 0;
  for (const [name, page] of await readAllDocs()) {
    examples += page.match(/http:\/\/automem\.railway\.internal:8001/gu)?.length ?? 0;
    for (const line of page.split('\n')) {
      if (!line.includes('memory-service') || line.includes('automem-ai-memory-service')) continue;
      assert.ok(allowed.some((text) => line.includes(text)), `${name}: ${line}`);
    }
  }
  assert.ok(examples >= 8, `expected the internal URL examples, found ${examples}`);
});

test('the Railway guide tells people with the old service name to keep it', async () => {
  const page = await readFile(path.join(docsRoot, 'deployment/railway.md'), 'utf8');
  const note = page.match(/:::note\[If your API service is called memory-service\]\n([\s\S]*?)\n:::/u);

  assert.ok(note, 'expected the note for the old service name');
  assert.match(note[1], /You don't need to rename the service\./u);
  assert.match(note[1], /`http:\/\/memory-service\.railway\.internal:8001`/u);
  assert.match(page, /Name it `automem`, as the template does\./u);
});

// ChatGPT on the web can't start a local server, and the API doesn't speak MCP.
test('overview diagrams send AI apps through the local server or the bridge', async () => {
  const page = await readFile(path.join(docsRoot, 'architecture/components.md'), 'utf8');
  const [components, position] = mermaidBlocks(page);

  assert.match(position, /CGP -->\|[^|]*\| BRIDGE$/mu);
  assert.match(position, /BRIDGE -->\|[^|]*\| API$/mu);
  assert.doesNotMatch(position, /CGP -->\|[^|]*\| API$/mu);

  assert.match(components, /AITools -->\|"MCP \(stdio\)"\| LocalMCP$/mu);
  assert.match(components, /LocalMCP -->\|[^|]*\| FlaskAPI$/mu);
  assert.doesNotMatch(components, /AITools -->\|[^|]*\| FlaskAPI$/mu);
});
