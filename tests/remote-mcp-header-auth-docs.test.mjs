import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// The MCP bridge (mcp-sse-server) takes the client's token in a request header.
// The released bridge still reads a token from the query string, and it falls back to
// its own AUTOMEM_API_TOKEN, which serves requests that carry no token at all
// (mcp-sse-server/server.js getAuthToken() and the /mcp and /mcp/sse handlers).
// No page may tell a reader to rely on either.

const docsRoot = new URL('../src/content/docs/docs/', import.meta.url);

async function readDoc(relativePath) {
  return readFile(fileURLToPath(new URL(relativePath, docsRoot)), 'utf8');
}

async function listDocs(dir = docsRoot) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const url = new URL(entry.isDirectory() ? `${entry.name}/` : entry.name, dir);
    if (entry.isDirectory()) files.push(...(await listDocs(url)));
    else if (/\.mdx?$/u.test(entry.name)) files.push(url);
  }
  return files;
}

// Text of a "## Heading" section, up to the next horizontal rule.
function section(page, heading) {
  const start = page.indexOf(`\n## ${heading}\n`);
  assert.notEqual(start, -1, `expected a "${heading}" section`);
  const rest = page.slice(start + 1);
  const end = rest.indexOf('\n---\n');
  return end === -1 ? rest : rest.slice(0, end);
}

function between(page, startMarker, endMarker) {
  const start = page.indexOf(startMarker);
  assert.notEqual(start, -1, `expected to find ${startMarker}`);
  const end = page.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(end, -1, `expected to find ${endMarker} after ${startMarker}`);
  return page.slice(start, end);
}

// Heading text to URL fragment, the way the docs site slugs headings.
function slug(heading) {
  return heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s/gu, '-');
}

// A bridge URL with a credential in its query string. `/mcp/messages?sessionId=` is
// the SSE transport's own parameter and is not a credential.
const BRIDGE_URL_TOKEN =
  /\/mcp(?:\/sse)?\?[^\s`"')>]*(?:api_token|api_key|apiKey|access_token|token)=/u;

const bridgePlatformPages = ['platforms/chatgpt.md', 'platforms/claude-web.md', 'platforms/elevenlabs.md'];

test('no docs page puts a token in a bridge URL', async () => {
  assert.match('https://x.example/mcp?api_token=T', BRIDGE_URL_TOKEN);
  assert.match('https://x.example/mcp/sse?foo=1&apiKey=T', BRIDGE_URL_TOKEN);
  assert.doesNotMatch('/mcp/messages?sessionId=<id>', BRIDGE_URL_TOKEN);

  for (const file of await listDocs()) {
    assert.doesNotMatch(await readFile(file, 'utf8'), BRIDGE_URL_TOKEN, fileURLToPath(file));
  }
});

test('bridge setup never lists AUTOMEM_API_TOKEN as a variable to set on the bridge', async () => {
  for (const path of bridgePlatformPages) {
    const deploy = section(await readDoc(path), 'Deploy the MCP Bridge');

    assert.doesNotMatch(deploy, /^\| `AUTOMEM_API_TOKEN` \|/mu, path);
    assert.doesNotMatch(deploy, /Required environment variables/u, path);
    assert.match(deploy, /Leave `?AUTOMEM_API_TOKEN`? off the MCP bridge/u, path);
    assert.match(deploy, /\/docs\/reference\/authentication\/#close-an-open-mcp-bridge/u, path);
  }

  // The Railway template sets the variable, so the steps remove it before the
  // bridge gets a public domain.
  for (const path of ['platforms/chatgpt.md', 'platforms/claude-web.md']) {
    const deploy = section(await readDoc(path), 'Deploy the MCP Bridge');
    const remove = deploy.indexOf('delete `AUTOMEM_API_TOKEN`');
    const publish = deploy.indexOf('Generate Domain');
    assert.ok(remove !== -1 && remove < publish, `${path}: remove the token before generating a domain`);
  }

  const railway = await readDoc('deployment/railway.md');
  const bridgeRows = railway.match(/^\| `AUTOMEM_API_TOKEN` \| No \| None \| Leave unset on the bridge\./gmu) ?? [];
  assert.equal(bridgeRows.length, 2, 'both mcp-sse-server variable tables must say to leave it unset');
  assert.doesNotMatch(railway, /^\| `AUTOMEM_API_TOKEN` \| Yes \| None \| Copy from `memory-service` \|$/mu);
  assert.match(railway, /If you give the bridge a health check, use `\/health`/u);
  // Template users read the quick start, not the manual steps.
  const quickStart = between(railway, '\n## Quick Start: One-Click Template\n', '\n## Manual Deployment\n');
  assert.match(quickStart, /:::danger\[Remove AUTOMEM_API_TOKEN from the bridge after a template deploy\]/u);
  assert.match(quickStart, /\/docs\/reference\/authentication\/#close-an-open-mcp-bridge/u);
});

test('authentication page says how to check for and close an open bridge', async () => {
  const page = await readDoc('reference/authentication.md');
  const close = between(
    page,
    '\n### Close an open MCP bridge\n',
    '\n### If your connector URL still has a token in it\n',
  );

  assert.match(close, /A request that carries no token at all is served with it/u);
  assert.match(close, /The Railway template sets the variable on the bridge/u);
  assert.match(close, /`401` is the right answer\. `200` means the bridge is open/u);
  assert.match(close, /it has to be `\/health`/u);
  assert.match(close, /`\/ready` answers `503` on a bridge older than v0\.17\.0/u);
  assert.match(close, /Remove `AUTOMEM_API_TOKEN` from the bridge service\. Keep it on the memory service/u);
  assert.match(close, /reports `upstream: unconfigured`/u);

  // The probe has to arrive with no credential, or it proves nothing.
  const probe = close.match(/```bash\n([\s\S]*?)\n```/u);
  assert.ok(probe, 'expected the no-token curl probe');
  assert.match(probe[1], /-X POST https:\/\/your-mcp-bridge\.up\.railway\.app\/mcp \\/u);
  assert.doesNotMatch(probe[1], /Authorization|X-API-Key|X-API-Token|\?/u);
});

test('links to the bridge sections resolve to headings on the authentication page', async () => {
  const page = await readDoc('reference/authentication.md');
  const anchors = new Set([...page.matchAll(/^#{2,4} (.+)$/gmu)].map(([, heading]) => slug(heading)));

  let checked = 0;
  for (const file of await listDocs()) {
    const text = await readFile(file, 'utf8');
    for (const [, anchor] of text.matchAll(/\]\(\/docs\/reference\/authentication\/#([^)\s]+)\)/gu)) {
      assert.ok(anchors.has(anchor), `${fileURLToPath(file)} links to a missing anchor: #${anchor}`);
      checked += 1;
    }
  }
  assert.ok(checked >= 8, `expected links into the authentication page, found ${checked}`);
});

test('Claude.ai page connects with the plain /mcp URL and a header', async () => {
  const page = await readDoc('platforms/claude-web.md');
  const connect = section(page, 'Connect Claude.ai Web');
  const auth = section(page, 'Authentication Options');

  assert.match(connect, /Enter `https:\/\/your-mcp-bridge\.up\.railway\.app\/mcp` as the server URL\. Nothing goes after `\/mcp`/u);
  assert.match(connect, /send it as `Authorization: Bearer`/u);
  // With OAuth selected Claude reserves the Authorization header, so the fallback names the mode.
  assert.match(connect, /choose \*\*No sign-in\*\* and add a header named `authorization` under \*\*Request headers\*\*/u);
  assert.match(connect, /`https:\/\/your-mcp-bridge\.up\.railway\.app\/mcp\/sse` takes the same header/u);
  // The last setup step has to exercise the token, which a health check does not.
  // A recall only proves that on a bridge that rejects requests with no token,
  // so the step leans on the no-token check and on Claude having made the call.
  assert.match(connect, /check that it called `recall_memory`/u);
  assert.match(
    connect,
    /If the \[no-token check\]\(\/docs\/reference\/authentication\/#close-an-open-mcp-bridge\) answered `401`, a recall that works proves your token is arriving\. A health check doesn't/u,
  );
  assert.doesNotMatch(connect, /A recall proves the token works/u);

  assert.match(auth, /^- `Authorization: Bearer YOUR_AUTOMEM_TOKEN`$/mu);
  assert.match(auth, /^- `X-API-Key: YOUR_AUTOMEM_TOKEN`$/mu);
  assert.match(auth, /Never put the token in the URL/u);
  // URL parameters may appear only as something older bridges read, never as an option.
  assert.match(auth, /Bridges older than v0\.17\.0 also read `\?api_key=`[^\n]*The query parameters put your token in logs/u);
  assert.doesNotMatch(page, /URL-based \(simpler\)|supports both header-based and URL-based authentication/u);
});

test('ChatGPT page connects with OAuth and says which release that needs', async () => {
  const page = await readDoc('platforms/chatgpt.md');
  const connect = section(page, 'Connect ChatGPT');

  // OAuth arrived in v0.17.0, so the steps cannot stand without the version they need.
  assert.match(page, /:::note\[Needs AutoMem v0\.17\.0 or later\]/u);
  assert.match(connect, /\(\/docs\/getting-started\/choose-your-connection\/#turn-on-oauth\)/u);
  assert.match(
    await readDoc('getting-started/choose-your-connection.md'),
    /Set it as `MCP_OAUTH_SECRET` on the bridge service/u,
  );
  assert.match(connect, /server URL `https:\/\/your-mcp-bridge\.up\.railway\.app\/mcp`\. Nothing goes after `\/mcp`/u);
  assert.match(connect, /Set \*\*Authentication\*\* to \*\*OAuth\*\*/u);
  assert.match(connect, /### If you already connected ChatGPT with a token in the URL\n/u);
  assert.match(connect, /Remove the connector from ChatGPT\. It can't be moved to a header/u);
  assert.doesNotMatch(page, /requires URL-based token authentication|making URL-based auth unavoidable/u);

  for (const file of await listDocs()) {
    assert.doesNotMatch(
      await readFile(file, 'utf8'),
      /can't connect safely (?:yet|until)|waits? for OAuth/u,
      fileURLToPath(file),
    );
  }
});

test('ElevenLabs page offers header authentication only', async () => {
  const page = await readDoc('platforms/elevenlabs.md');
  const connect = section(page, 'Connect ElevenLabs Agent');

  assert.match(connect, /\*\*Custom Header Value:\*\* `Bearer YOUR_AUTOMEM_TOKEN`/u);
  assert.match(connect, /Never put the token in the server URL/u);
  assert.doesNotMatch(page, /Option 2: URL-Based Authentication|For URL auth:/u);
  assert.doesNotMatch(page, /header or URL auth|URL auth only/u);
});

test('Copilot remote MCP examples send the token in a header from a COPILOT_MCP_ secret', async () => {
  const page = await readDoc('platforms/github-copilot.md');
  const remote = between(page, '\n### Using Remote MCP (HTTP/SSE)\n', '\n---\n');
  const configs = [...remote.matchAll(/```json\n([\s\S]*?)\n```/gu)].map(([, json]) => JSON.parse(json));

  assert.deepEqual(
    configs.map(({ mcpServers }) => [mcpServers.memory.type, mcpServers.memory.url]),
    [
      ['http', 'https://your-mcp-bridge.up.railway.app/mcp'],
      ['sse', 'https://your-mcp-bridge.up.railway.app/mcp/sse'],
    ],
  );
  for (const { mcpServers } of configs) {
    assert.deepEqual(mcpServers.memory.headers, { Authorization: '$COPILOT_MCP_AUTOMEM_AUTH_HEADER' });
    assert.deepEqual(mcpServers.memory.tools, ['recall_memory', 'check_database_health']);
  }
  assert.match(remote, /secret named `COPILOT_MCP_AUTOMEM_AUTH_HEADER` that holds the full header value/u);
  assert.doesNotMatch(page, /URL-encoded in the query parameter/u);
});

test('bridge architecture page warns about the environment fallback instead of recommending it', async () => {
  const page = await readDoc('architecture/mcp-bridge.md');
  const warning = page.match(/:::danger\[Leave AUTOMEM_API_TOKEN off the MCP bridge\]\n([\s\S]*?)\n:::/u);

  assert.ok(warning, 'expected the fallback warning');
  // v0.17.0 removed the fallback, so the warning has to say which bridges have it.
  assert.match(warning[1], /A bridge older than v0\.17\.0 falls back to `AUTOMEM_API_TOKEN`/u);
  assert.match(page, /From v0\.17\.0 the bridge ignores a token in the URL\. A request with no token in a header gets `401`/u);
  assert.match(warning[1], /a request with no token at all is served with the bridge's own token/u);
  assert.match(warning[1], /\/docs\/reference\/authentication\/#close-an-open-mcp-bridge/u);
  assert.doesNotMatch(page, /Update `AUTOMEM_API_TOKEN` in both mcp-sse-server and memory-service/u);
  assert.doesNotMatch(page, /Prefer header-based auth \(`Authorization: Bearer`\) when platform supports it/u);
});
