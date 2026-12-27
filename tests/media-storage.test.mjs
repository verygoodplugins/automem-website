import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { parse as parseToml } from 'smol-toml';

const root = fileURLToPath(new URL('..', import.meta.url));
const wrangler = parseToml(await readFile(join(root, 'wrangler.toml'), 'utf8'));
const productionBuckets = wrangler.r2_buckets ?? [];
const previewBuckets = wrangler.env?.preview?.r2_buckets ?? [];

// Runs the real scripts/bundle-worker.mjs against a stub Astro build, starting
// from the top-level bindings the way the Cloudflare adapter generates them.
async function bundleWorker(branch) {
  const cwd = await mkdtemp(join(tmpdir(), 'bundle-worker-'));
  try {
    await mkdir(join(cwd, 'dist/server'), { recursive: true });
    await mkdir(join(cwd, 'dist/client'), { recursive: true });
    await cp(join(root, 'wrangler.toml'), join(cwd, 'wrangler.toml'));
    await writeFile(join(cwd, 'dist/server/entry.mjs'), 'export default {};\n');
    await writeFile(
      join(cwd, 'dist/server/wrangler.json'),
      JSON.stringify({ name: wrangler.name, r2_buckets: productionBuckets }),
    );

    await promisify(execFile)(process.execPath, [join(root, 'scripts/bundle-worker.mjs')], {
      cwd,
      env: { ...process.env, CF_PAGES_BRANCH: branch },
    });

    return {
      config: JSON.parse(await readFile(join(cwd, 'dist/server/wrangler.json'), 'utf8')),
      routes: JSON.parse(await readFile(join(cwd, 'dist/client/_routes.json'), 'utf8')),
    };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

test('builds store CMS media in a bound R2 bucket, and dev uses the local disk', async () => {
  const config = await readFile(join(root, 'astro.config.mjs'), 'utf8');
  const storage = config.match(
    /storage:\s*isBuilding\s*\?\s*r2\(\{\s*binding:\s*'(\w+)'\s*\}\)\s*:\s*local\(/,
  );

  assert.ok(storage, 'storage should be r2() for builds and local() in dev');
  assert.deepEqual(productionBuckets.map((bucket) => bucket.binding), [storage[1]]);
  assert.deepEqual(previewBuckets.map((bucket) => bucket.binding), [storage[1]]);
});

test('preview builds never bind the production media bucket', async () => {
  const [preview, production] = await Promise.all([bundleWorker('some-branch'), bundleWorker('main')]);

  assert.equal(production.config.r2_buckets?.length, 1);
  assert.deepEqual(production.config.r2_buckets, productionBuckets);
  assert.deepEqual(preview.config.r2_buckets, previewBuckets);
  assert.notEqual(
    preview.config.r2_buckets[0].bucket_name,
    production.config.r2_buckets[0].bucket_name,
  );
});

test('Pages sends media and resized image requests to the worker', async () => {
  const { routes } = await bundleWorker('main');

  // Uploads are served from /_emdash/api/media/file/*. EmDash 1.x also rewrites
  // sized images on public pages to /_image, which 404s unless Pages routes it.
  assert.ok(routes.include.includes('/_emdash/*'));
  assert.ok(routes.include.includes('/_image'));
});

test('Pages sends the CMS blog sitemap to the worker and serves the static ones itself', async () => {
  const { routes } = await bundleWorker('main');

  assert.ok(routes.include.includes('/sitemap-posts.xml'));
  assert.ok(!routes.include.some((route) => /^\/sitemap-(\*|index|0)/.test(route)));
});
