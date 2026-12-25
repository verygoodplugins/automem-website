#!/usr/bin/env node
/**
 * Link checker script - runs after build to verify all links work
 *
 * Serves the build locally and crawls it with linkinator, starting at the home page.
 * Exit code 1 if any broken links found.
 */

import { LinkChecker } from 'linkinator';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import net from 'net';
import fs from 'fs';
import { constants } from 'os';
import { spawn } from 'child_process';
import { setTimeout as sleep } from 'timers/promises';

const __dirname = dirname(fileURLToPath(import.meta.url));

export function getServeDir(projectRoot = join(__dirname, '..')) {
  const distDir = join(projectRoot, 'dist');
  const cloudflareClientDir = join(distDir, 'client');

  // Don't look for index.html here: the home page is rendered on request, so
  // the build never writes one. It always writes the worker.
  if (fs.existsSync(join(cloudflareClientDir, '_worker.js'))) {
    return cloudflareClientDir;
  }

  return distDir;
}

export function getServeCommand(serveDir, port) {
  if (fs.existsSync(join(serveDir, '_worker.js'))) {
    return {
      label: 'Cloudflare Pages worker',
      command: 'npx',
      args: ['wrangler', 'pages', 'dev', serveDir, '--port', String(port)],
    };
  }

  return {
    label: 'static files',
    command: 'npx',
    args: ['serve', serveDir, '-l', String(port)],
  };
}

function isPortInUse(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect(port, host);
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
  });
}

// Find an available port. The crawl uses `localhost`, which can mean IPv4 or
// IPv6, so a server on either one would answer in place of ours.
export async function findPort(startPort = 3456) {
  for (let port = startPort; ; port++) {
    const inUse = await Promise.all([
      isPortInUse(port, '127.0.0.1'),
      isPortInUse(port, '::1'),
    ]);
    if (!inUse.includes(true)) return port;
  }
}

function startServer({ command, args }, cwd) {
  const server = spawn(command, args, {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    // npx starts wrangler, which starts more processes. Giving them their own
    // process group lets stopServer() stop all of them. Ctrl-C no longer
    // reaches them either, so main() handles the signals.
    detached: true,
  });

  server.recentOutput = '';
  const collect = (chunk) => {
    server.recentOutput = (server.recentOutput + chunk).slice(-2000);
    if (process.env.CHECK_LINKS_DEBUG) process.stdout.write(chunk);
  };
  server.stdout.on('data', collect);
  server.stderr.on('data', collect);
  server.on('error', (err) => {
    server.spawnError = err;
  });

  return server;
}

// Signal 0 sends nothing and only tests whether the group still exists.
function signalGroup(pid, signal) {
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    return false;
  }
}

async function stopServer(server) {
  if (!server?.pid) return;

  for (const signal of ['SIGTERM', 'SIGKILL']) {
    signalGroup(server.pid, signal);
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      if (!signalGroup(server.pid, 0)) return;
      await sleep(50);
    }
  }
  console.error(`⚠️  Could not stop the server (process group ${server.pid})`);
}

// Wait for the server to answer, with any status: a page or file that fails is
// a result to report, not a server that is still starting.
async function waitForServer(server, port, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (server.spawnError) throw server.spawnError;
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error(`The server exited before it was ready:\n${server.recentOutput}`);
    }
    try {
      const response = await fetch(`http://localhost:${port}/favicon.svg`, {
        signal: AbortSignal.timeout(5000),
      });
      await response.body?.cancel();
      return;
    } catch {
      // Not listening yet.
    }
    await sleep(250);
  }
  throw new Error(`The server did not answer within ${timeoutMs / 1000}s:\n${server.recentOutput}`);
}

// The crawl starts at the home page, so without it nothing else is checked.
async function checkHomePage(port) {
  const response = await fetch(`http://localhost:${port}/`, {
    signal: AbortSignal.timeout(30000),
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(
      `The home page returned HTTP ${response.status}: ${body.trim().slice(0, 200)}\n` +
      'The crawl starts there, so no links were checked.',
    );
  }
}

async function main() {
  const projectRoot = join(__dirname, '..');
  const serveDir = getServeDir(projectRoot);

  // Check if dist exists
  if (!fs.existsSync(serveDir)) {
    console.error('❌ dist/ directory not found. Run `npm run build` first.');
    process.exit(1);
  }

  let server;
  let interrupted = false;
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, async () => {
      if (interrupted) return;
      interrupted = true;
      await stopServer(server);
      process.exit(128 + constants.signals[signal]);
    });
  }

  const port = await findPort(Number(process.env.CHECK_LINKS_PORT) || undefined);
  const serveCommand = getServeCommand(serveDir, port);
  console.log(`🚀 Starting server on port ${port}...`);
  console.log(`📁 Serving ${serveDir} via ${serveCommand.label}`);

  try {
    // Cloudflare adapter builds need the Pages worker for dynamic routes;
    // static builds can use serve directly.
    server = startServer(serveCommand, projectRoot);
    await waitForServer(server, port);
    await checkHomePage(port);
    console.log(`🔍 Checking links on http://localhost:${port}...`);

    const checker = new LinkChecker();
    const brokenLinks = [];
    
    checker.on('link', (result) => {
      if (result.state === 'BROKEN' && !interrupted) {
        brokenLinks.push(result);
        console.log(`[${result.status || 'ERR'}] ${result.url}`);
        console.log(`       └─ from: ${result.parent}`);
      }
    });

    const result = await checker.check({
      path: `http://localhost:${port}`,
      recurse: true,
      linksToSkip: [
        'railway.com',
        'api.pirsch.io', 
        'echodash.com',  // Bot protection returns 403
        'github.com',    // GitHub edit/source links often rate-limit CI
        'automem.ai',    // Canonical/OG URLs point at production before deploy
        'localhost:4321', // Dev server references
        'localhost:4322',
        'localhost:4323',
      ],
      concurrency: 10,
      timeout: 10000,
    });
    if (interrupted) return;

    console.log(`\n📊 Scanned ${result.links.length} links`);
    console.log(`   ✅ Passed: ${result.passed}`);
    
    if (brokenLinks.length > 0) {
      // Sorted, because the crawl finds links in a different order each time.
      const uniqueLinks = new Set(brokenLinks.map((link) => `[${link.status || 'ERR'}] ${link.url}`));
      console.log(`   ❌ Broken: ${uniqueLinks.size}`);
      console.log('\nBroken links found:');
      for (const link of [...uniqueLinks].sort()) console.log(`   ${link}`);
      // Not process.exit(): that would skip the cleanup below.
      process.exitCode = 1;
      return;
    }

    console.log('\n✅ All links are valid!');
  } catch (err) {
    // Stopping the server makes requests in progress fail; that isn't an error.
    if (!interrupted) throw err;
  } finally {
    await stopServer(server);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`❌ ${err.message}`);
    process.exit(1);
  });
}
