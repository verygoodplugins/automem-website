import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const wranglerPath = 'wrangler.toml';
const pagesBuildOutputPattern = /^pages_build_output_dir\s*=\s*".*"\n/m;

// Bundling EmDash 1.x needs more than Node's default heap of about 4 GB, and
// Cloudflare's builder (8 GB) runs this script without NODE_OPTIONS set.
const inheritedNodeOptions = process.env.NODE_OPTIONS ?? '';
const nodeOptions = /--max[-_]old[-_]space[-_]size/.test(inheritedNodeOptions)
  ? inheritedNodeOptions
  : `${inheritedNodeOptions} --max-old-space-size=6144`.trim();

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
