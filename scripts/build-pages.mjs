import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { getHeapStatistics } from 'node:v8';
import { checkPrerendered } from './check-prerendered.mjs';

const wranglerPath = 'wrangler.toml';
const pagesBuildOutputPattern = /^pages_build_output_dir\s*=\s*".*"\n/m;

// Bundling EmDash 1.x takes a lot of memory. Cloudflare's builder sets its own
// 4 GB heap in NODE_OPTIONS, so raise any smaller limit instead of only filling
// in a missing one. When the flag appears twice, Node uses the last one.
const minHeapMb = 6144;
const heapMb = Math.round(getHeapStatistics().heap_size_limit / 2 ** 20);
const inheritedNodeOptions = process.env.NODE_OPTIONS ?? '';
const nodeOptions = heapMb < minHeapMb
  ? `${inheritedNodeOptions} --max-old-space-size=${minHeapMb}`.trim()
  : inheritedNodeOptions;
console.log(`[build-pages] Node heap limit: ${heapMb} MB${heapMb < minHeapMb ? `, raised to ${minHeapMb} MB for astro build` : ''}`);

const originalToml = readFileSync(wranglerPath, 'utf-8');
const sanitizedToml = originalToml.replace(pagesBuildOutputPattern, '');
const strippedPagesOutputDir = sanitizedToml !== originalToml;

try {
  if (strippedPagesOutputDir) {
    writeFileSync(wranglerPath, sanitizedToml);
    console.log('[build-pages] Temporarily removed pages_build_output_dir from wrangler.toml');
  }

  execFileSync('astro', ['build'], {
    stdio: 'inherit',
    env: { ...process.env, NODE_OPTIONS: nodeOptions },
  });

  checkPrerendered('dist/client');

  execFileSync('node', ['scripts/bundle-worker.mjs'], {
    stdio: 'inherit',
    env: process.env,
  });
} finally {
  if (strippedPagesOutputDir) {
    writeFileSync(wranglerPath, originalToml);
    console.log('[build-pages] Restored pages_build_output_dir in wrangler.toml');
  }
}
