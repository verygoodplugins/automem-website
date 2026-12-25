import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { findPort, getServeCommand, getServeDir } from '../scripts/check-links.js';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

// Stands in for the real server, like `npx wrangler pages dev` does: a launcher
// that ignores signals and starts the process that really holds the port.
const fakeNpx = `#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
if (process.env.FAKE_SERVER_MODE === 'crash') {
  console.error('fake server could not start');
  process.exit(3);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => {});
const server = spawn(process.execPath, [process.env.FAKE_SERVER, ...process.argv.slice(2)], { stdio: 'inherit' });
writeFileSync(process.env.FAKE_PIDS, JSON.stringify([process.pid, server.pid]));
`;

const fakeServer = `import http from 'node:http';
const args = process.argv.slice(2);
const port = Number(args[args.findIndex((arg) => arg === '--port' || arg === '-l') + 1]);
const mode = process.env.FAKE_SERVER_MODE;
const pages = {
  '/': '<a href="/ok">ok</a>' + (mode === 'broken' ? '<a href="/missing">missing</a>' : '') + (mode === 'slow' ? '<a href="/slow">slow</a>' : '') + (mode === 'favicon-500' ? '<link rel="icon" href="/favicon.svg">' : ''),
  '/ok': '<p>ok</p>',
};
http.createServer((request, response) => {
  if (request.url === '/slow') { console.log('SLOW_REQUEST'); return; }
  if (request.url === '/' && mode === 'home-503') {
    response.writeHead(503, { 'content-type': 'text/plain' });
    response.end('Database migrations are required.');
    return;
  }
  if (request.url === '/favicon.svg' && mode === 'favicon-500') {
    response.writeHead(500).end();
    return;
  }
  const body = pages[request.url];
  response.writeHead(body ? 200 : 404, { 'content-type': 'text/html' });
  response.end(body ?? 'not found');
}).listen(port);
`;

function makeProject(t) {
  // The script compares its own path with argv, so avoid macOS's /var symlink.
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'automem-link-check-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function canConnect(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect(port, host, () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
  });
}

// Lets the system pick, so test runs at the same time don't share a port.
async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

// Runs the real script in a throwaway project whose `npx` is the fake above.
async function runChecker(t, mode, { onOutput } = {}) {
  const root = makeProject(t);
  const pidsFile = join(root, 'pids.json');
  const startPort = await freePort();
  mkdirSync(join(root, 'scripts'));
  mkdirSync(join(root, 'bin'));
  mkdirSync(join(root, 'dist', 'client'), { recursive: true });
  writeFileSync(join(root, 'package.json'), '{"type":"module"}');
  writeFileSync(join(root, 'dist', 'client', '_worker.js'), '');
  writeFileSync(join(root, 'fake-server.mjs'), fakeServer);
  writeFileSync(join(root, 'bin', 'npx'), fakeNpx);
  chmodSync(join(root, 'bin', 'npx'), 0o755);
  copyFileSync(join(repoRoot, 'scripts', 'check-links.js'), join(root, 'scripts', 'check-links.js'));
  symlinkSync(join(repoRoot, 'node_modules'), join(root, 'node_modules'), 'dir');

  const checker = spawn(process.execPath, [join(root, 'scripts', 'check-links.js')], {
    cwd: root,
    env: {
      ...process.env,
      PATH: `${join(root, 'bin')}${delimiter}${process.env.PATH}`,
      CHECK_LINKS_DEBUG: '1',
      CHECK_LINKS_PORT: String(startPort),
      FAKE_SERVER: join(root, 'fake-server.mjs'),
      FAKE_SERVER_MODE: mode,
      FAKE_PIDS: pidsFile,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let output = '';
  const collect = (chunk) => {
    output += chunk;
    onOutput?.(output, checker);
  };
  checker.stdout.on('data', collect);
  checker.stderr.on('data', collect);

  // 'exit', not 'close': a leaked server keeps the output pipes open.
  const started = Date.now();
  const code = await new Promise((resolve) => checker.on('exit', resolve));
  const seconds = (Date.now() - started) / 1000;

  const port = Number(output.match(/Starting server on port (\d+)/)?.[1]);
  assert.ok(port >= startPort, `started on port ${port}, not from ${startPort}`);
  const pids = mode === 'crash' ? [] : JSON.parse(readFileSync(pidsFile, 'utf8'));
  const leftRunning = pids.filter(isRunning);
  const portInUse = await canConnect(port, '127.0.0.1') || await canConnect(port, '::1');
  for (const pid of leftRunning) process.kill(pid, 'SIGKILL');
  checker.stdout.destroy();
  checker.stderr.destroy();

  return { code, output, seconds, leftRunning, portInUse };
}

function assertServerStopped(result) {
  assert.deepEqual(result.leftRunning, [], 'server processes left running');
  assert.equal(result.portInUse, false, 'port still in use');
}

test('getServeDir uses the Cloudflare output when the home page is not prerendered', (t) => {
  const root = makeProject(t);
  mkdirSync(join(root, 'dist', 'client'), { recursive: true });
  writeFileSync(join(root, 'dist', 'client', '_worker.js'), '');

  assert.equal(getServeDir(root), join(root, 'dist', 'client'));
});

test('getServeDir falls back to dist for non-Cloudflare builds', (t) => {
  const root = makeProject(t);
  mkdirSync(join(root, 'dist'), { recursive: true });

  assert.equal(getServeDir(root), join(root, 'dist'));
});

test('getServeCommand uses wrangler for built Pages workers', (t) => {
  const serveDir = join(makeProject(t), 'dist', 'client');
  mkdirSync(serveDir, { recursive: true });
  writeFileSync(join(serveDir, '_worker.js'), '');

  assert.deepEqual(getServeCommand(serveDir, 3456), {
    label: 'Cloudflare Pages worker',
    command: 'npx',
    args: ['wrangler', 'pages', 'dev', serveDir, '--port', '3456'],
  });
});

test('getServeCommand uses static serve when no worker exists', (t) => {
  const serveDir = join(makeProject(t), 'dist');
  mkdirSync(serveDir, { recursive: true });

  assert.deepEqual(getServeCommand(serveDir, 3456), {
    label: 'static files',
    command: 'npx',
    args: ['serve', serveDir, '-l', '3456'],
  });
});

for (const host of ['127.0.0.1', '0.0.0.0']) {
  test(`findPort skips a port that a server on ${host} already uses`, async (t) => {
    const server = http.createServer((request, response) => response.end());
    await new Promise((resolve) => server.listen(0, host, resolve));
    t.after(() => server.close());
    const { port } = server.address();

    assert.notEqual(await findPort(port), port);
  });
}

test('the server is stopped after a run without broken links', async (t) => {
  const result = await runChecker(t, 'ok');

  assert.equal(result.code, 0, result.output);
  assertServerStopped(result);
});

test('the server is stopped after a run with broken links', async (t) => {
  const result = await runChecker(t, 'broken');

  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /\[404\] http:\/\/localhost:\d+\/missing/);
  assertServerStopped(result);
});

for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) {
  test(`the server is stopped when ${signal} interrupts a run`, async (t) => {
    let sent = false;
    // Only the checker gets the signal, so it has to stop the server itself.
    const result = await runChecker(t, 'slow', {
      onOutput(output, checker) {
        if (sent || !output.includes('SLOW_REQUEST')) return;
        sent = true;
        checker.kill(signal);
      },
    });

    assert.equal(sent, true, result.output);
    assert.doesNotMatch(result.output, /All links are valid/);
    assertServerStopped(result);
    assert.equal(result.code, code, result.output);
  });
}

test('a server that cannot start is reported at once with its own error', async (t) => {
  const result = await runChecker(t, 'crash');

  assert.equal(result.code, 1);
  assert.match(result.output, /exited before it was ready/);
  assert.match(result.output, /fake server could not start/);
  assert.ok(result.seconds < 10, `took ${result.seconds}s`);
});

test('a home page that fails is reported with its status and message', async (t) => {
  const result = await runChecker(t, 'home-503');

  assert.equal(result.code, 1);
  assert.match(result.output, /home page returned HTTP 503: Database migrations are required\./i);
  assert.ok(result.seconds < 10, `took ${result.seconds}s`);
  assertServerStopped(result);
});

test('a failing static file is reported as a broken link, not as a server problem', async (t) => {
  const result = await runChecker(t, 'favicon-500');

  assert.equal(result.code, 1);
  assert.match(result.output, /\[500\] http:\/\/localhost:\d+\/favicon\.svg/);
  assert.ok(result.seconds < 10, `took ${result.seconds}s`);
  assertServerStopped(result);
});
