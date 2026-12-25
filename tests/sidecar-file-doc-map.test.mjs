import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// The remote MCP sidecar (automem's mcp-sse-server/) decides how cloud clients connect and
// authenticate. The pages that walk a reader through that have to be flagged when it changes,
// or they keep giving advice the sidecar no longer honours.
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const docsRoot = path.join(repoRoot, 'src/content/docs/docs');

const CONNECT_PAGES = [
  'platforms/claude-web',
  'platforms/chatgpt',
  // grok.com and Grok Bot sign in to the sidecar with OAuth.
  'platforms/grok',
  'platforms/elevenlabs',
  'platforms/github-copilot',
  'reference/authentication',
  // Its "Remote MCP (Cloud Platforms)" section gives the sidecar URL and transports.
  'cli/platform-installers',
];

// Railway repeats the bridge's environment settings and troubleshooting says which credentials
// to rotate, so both follow the sidecar as well.
const SIDECAR_PAGES = [...CONNECT_PAGES, 'architecture/mcp-bridge', 'deployment/railway', 'operations/troubleshooting'];

async function readMap() {
  return JSON.parse(await readFile(path.join(repoRoot, 'scripts/file-doc-map.json'), 'utf8'));
}

// Same rule as the "Check file-doc mapping" step of the source repos' docs-dispatch workflow:
// a pattern ending in "/**" matches by prefix, anything else has to equal the path.
function affectedDocs(entries, changedFiles) {
  const matches = (file, pattern) =>
    pattern.endsWith('/**') ? file.startsWith(pattern.slice(0, -2)) : file === pattern;
  const pages = Object.entries(entries)
    .filter(([pattern]) => changedFiles.some((file) => matches(file, pattern)))
    .flatMap(([, slugs]) => slugs);
  return [...new Set(pages)].sort();
}

test('a change to the sidecar server flags every page that tells a reader how to connect to it', async () => {
  const { automem } = await readMap();
  const affected = affectedDocs(automem, ['mcp-sse-server/server.js']);

  for (const slug of SIDECAR_PAGES) {
    assert.ok(affected.includes(slug), `mcp-sse-server/server.js should flag ${slug}`);
  }
});

test('the sidecar OAuth module flags the pages whose advice depends on OAuth', async () => {
  const { automem } = await readMap();
  const affected = affectedDocs(automem, ['mcp-sse-server/oauth.js']);

  // ElevenLabs links ChatGPT's status, and Railway is where the sidecar's OAuth settings get deployed.
  const oauthPages = [
    'platforms/chatgpt',
    'platforms/grok',
    'platforms/claude-web',
    'platforms/elevenlabs',
    'reference/authentication',
    'deployment/railway',
    'architecture/mcp-bridge',
  ];
  for (const slug of oauthPages) {
    assert.ok(affected.includes(slug), `mcp-sse-server/oauth.js should flag ${slug}`);
  }
});

test('the remote MCP guide flags the same pages as the sidecar server', async () => {
  const { automem } = await readMap();
  const affected = affectedDocs(automem, ['docs/MCP_SSE.md']);

  // The guide and the server describe the same behaviour, so they flag the same pages.
  for (const slug of SIDECAR_PAGES) {
    assert.ok(affected.includes(slug), `docs/MCP_SSE.md should flag ${slug}`);
  }
});

test('a sidecar change that is only tests or packaging stays on the bridge page', async () => {
  const { automem } = await readMap();

  for (const file of ['mcp-sse-server/test/server.test.js', 'mcp-sse-server/package-lock.json']) {
    assert.deepEqual(affectedDocs(automem, [file]), ['architecture/mcp-bridge'], file);
  }
});

test('every page the sidecar entries point at exists', async () => {
  const { automem } = await readMap();
  const slugs = new Set(
    Object.entries(automem)
      .filter(([pattern]) => pattern.startsWith('mcp-sse-server/') || pattern === 'docs/MCP_SSE.md')
      .flatMap(([, pages]) => pages),
  );

  assert.ok(slugs.size >= 9, `expected the sidecar entries to cover at least 9 pages, found ${slugs.size}`);
  for (const slug of slugs) {
    await assert.doesNotReject(access(path.join(docsRoot, `${slug}.md`)), `${slug} has no page`);
  }
});
