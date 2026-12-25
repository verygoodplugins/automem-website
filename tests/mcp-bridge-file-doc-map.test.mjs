import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// The remote MCP bridge (automem's mcp-sse-server/) decides how cloud clients connect and
// authenticate. The pages that walk a reader through that have to be flagged when it changes,
// or they keep giving advice the bridge no longer honours.
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const docsRoot = path.join(repoRoot, 'src/content/docs/docs');

const CONNECT_PAGES = [
  'platforms/claude-web',
  'platforms/chatgpt',
  // grok.com and Grok Bot sign in to the bridge with OAuth.
  'platforms/grok',
  'platforms/elevenlabs',
  'platforms/github-copilot',
  'reference/authentication',
  // Its "Remote MCP (Cloud Platforms)" section gives the bridge URL and transports.
  'cli/platform-installers',
];

// Railway repeats the bridge's environment settings and troubleshooting says which credentials
// to rotate, so both follow the bridge as well.
const BRIDGE_PAGES = [...CONNECT_PAGES, 'architecture/mcp-bridge', 'deployment/railway', 'operations/troubleshooting'];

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

test('a change to the bridge server flags every page that tells a reader how to connect to it', async () => {
  const { automem } = await readMap();
  const affected = affectedDocs(automem, ['mcp-sse-server/server.js']);

  for (const slug of BRIDGE_PAGES) {
    assert.ok(affected.includes(slug), `mcp-sse-server/server.js should flag ${slug}`);
  }
});

test('the bridge OAuth module flags the pages whose advice depends on OAuth', async () => {
  const { automem } = await readMap();
  const affected = affectedDocs(automem, ['mcp-sse-server/oauth.js']);

  // ElevenLabs links ChatGPT's status, and Railway is where the bridge's OAuth settings get deployed.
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

test('the remote MCP guide flags the same pages as the bridge server', async () => {
  const { automem } = await readMap();
  const affected = affectedDocs(automem, ['docs/MCP_SSE.md']);

  // The guide and the server describe the same behaviour, so they flag the same pages.
  for (const slug of BRIDGE_PAGES) {
    assert.ok(affected.includes(slug), `docs/MCP_SSE.md should flag ${slug}`);
  }
});

test('a bridge change that is only tests or packaging stays on the bridge page', async () => {
  const { automem } = await readMap();

  for (const file of ['mcp-sse-server/test/server.test.js', 'mcp-sse-server/package-lock.json']) {
    assert.deepEqual(affectedDocs(automem, [file]), ['architecture/mcp-bridge'], file);
  }
});

test('every page the bridge entries point at exists', async () => {
  const { automem } = await readMap();
  const slugs = new Set(
    Object.entries(automem)
      .filter(([pattern]) => pattern.startsWith('mcp-sse-server/') || pattern === 'docs/MCP_SSE.md')
      .flatMap(([, pages]) => pages),
  );

  assert.ok(slugs.size >= 9, `expected the bridge entries to cover at least 9 pages, found ${slugs.size}`);
  for (const slug of slugs) {
    await assert.doesNotReject(access(path.join(docsRoot, `${slug}.md`)), `${slug} has no page`);
  }
});

const GUIDE = 'getting-started/choose-your-connection';
const EXPECTED = {
  'mcp-automem': {
    'src/cli/connection.ts': [GUIDE, 'cli/setup'],
    'src/cli/clients.ts': [GUIDE, 'cli/setup'],
    'src/endpoint-classifier.ts': [GUIDE, 'cli/setup', 'operations/troubleshooting'],
    'src/cli/copilot.ts': ['platforms/github-copilot', 'cli/platform-installers'],
    'src/cli/codex-config.ts': ['platforms/codex'],
    'plugins/automem-remote/.claude-plugin/plugin.json': [GUIDE, 'platforms/claude-code'],
    'plugins/automem/.cursor-plugin/plugin.json': [GUIDE, 'platforms/cursor', 'platforms/grok'],
    '.cursor-plugin/marketplace.json': ['platforms/cursor', 'platforms/grok', 'development/releases'],
    'plugins/automem/.codex-plugin/plugin.json': ['platforms/codex', 'platforms/chatgpt'],
    '.agents/plugins/marketplace.json': ['platforms/codex', 'platforms/chatgpt', 'development/releases'],
    'plugins/automem/.grok-plugin/plugin.json': ['platforms/grok'],
    '.grok-plugin/marketplace.json': ['platforms/grok', 'development/releases'],
    'src/plugin-packages/metadata.ts': ['platforms/claude-code', 'platforms/cursor', 'platforms/codex', 'platforms/grok'],
    'INSTALLATION.md': [GUIDE],
    // The installer's flags and what a run without a terminal does are described in the guide.
    'src/cli/install.ts': [GUIDE],
  },
  automem: {
    'mcp-sse-server/server.js': [GUIDE], 'mcp-sse-server/oauth.js': [GUIDE], 'docs/MCP_SSE.md': [GUIDE],
    // The bridge takes its tools from the npm version pinned here.
    'mcp-sse-server/package.json': [GUIDE, 'architecture/mcp-bridge', 'reference/api/direct-vs-mcp'],
    'docs/MCP_TRANSPORT_PARITY.md': ['architecture/mcp-bridge', 'reference/api/direct-vs-mcp'],
  },
};
test('files that decide how a host connects flag the pages that explain it', async () => {
  const map = await readMap();
  for (const [repo, files] of Object.entries(EXPECTED)) {
    for (const [file, pages] of Object.entries(files)) {
      for (const page of pages) assert.ok(affectedDocs(map[repo], [file]).includes(page), `${file} should flag ${page}`);
    }
  }
});
