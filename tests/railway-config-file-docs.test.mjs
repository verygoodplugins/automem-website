import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// Railway deprecated Config as Code (railway.json / railway.toml) and the source repos removed
// those files, so Railway's health check and restart policy are settings on each service.
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const docsRoot = path.join(repoRoot, 'src/content/docs/docs');
const configFile = /railway\.(?:json|toml)/u;

async function readDoc(relativePath) {
  return readFile(path.join(docsRoot, relativePath), 'utf8');
}

test('docs mention Railway config files only to say they are gone or going', async () => {
  const allowed = {
    'deployment/railway.md': /The repo has no `railway\.json` or `railway\.toml`/u,
    'graph-viewer/deployment.md':
      /still points to `\/railway\.toml`, clear it|Release v0\.5\.0 still contains a `railway\.toml`/u,
  };
  // Release notes may record the removal, so they are not scanned.
  const releaseNotes = new Set(['development/changelog.md', 'whats-new.md']);
  const files = (await readdir(docsRoot, { recursive: true })).filter(
    (file) => /\.mdx?$/u.test(file) && !releaseNotes.has(file),
  );
  assert.ok(files.length > 50, 'expected to scan the docs sources');

  const offenders = [];
  for (const file of files) {
    const lines = (await readDoc(file)).split('\n');
    for (const line of lines) {
      if (configFile.test(line) && !allowed[file]?.test(line)) offenders.push(`${file}: ${line}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test('Railway health checks are documented as service settings', async () => {
  const health = await readDoc('operations/health.md');
  const integration = health.match(/#### Integration with Railway\n([\s\S]*?)\n## Memory Analytics/u);
  assert.ok(integration, 'expected the Integration with Railway section');
  assert.match(integration[1], /setting on the Railway service/u);
  assert.match(integration[1], /\| \*\*Healthcheck path\*\* \| `\/health` \|/u);
  assert.doesNotMatch(integration[1], /healthcheckPath/u);
  // Railway's own default is 300 seconds; 100 is the value AutoMem recommends.
  assert.doesNotMatch(health, /100 seconds \(Railway default\)/u);

  const railway = await readDoc('deployment/railway.md');
  assert.match(railway, /\*\*Health Check Configuration\*\*\n\nSet the path and timeout in the service's settings/u);

  const viewer = await readDoc('graph-viewer/deployment.md');
  assert.match(viewer, /\| Healthcheck path \| `\/` \|/u);
  assert.match(viewer, /\| Restart policy \| On Failure \|/u);
  assert.doesNotMatch(viewer, /restartPolicyMaxRetries/u);
});

test('the file-doc map tracks the sources that replaced the Railway config files', async () => {
  const map = JSON.parse(await readFile(path.join(repoRoot, 'scripts/file-doc-map.json'), 'utf8'));

  for (const [repo, entries] of Object.entries(map)) {
    assert.deepEqual(Object.keys(entries).filter((file) => configFile.test(file)), [], repo);
  }
  assert.ok(map.automem['docs/RAILWAY_DEPLOYMENT.md'].includes('deployment/railway'));
  assert.ok(map['automem-graph-viewer']['README.md'].includes('graph-viewer/deployment'));
});
