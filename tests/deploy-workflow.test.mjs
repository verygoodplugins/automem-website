import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { parse as parseToml } from 'smol-toml';

const workflowPath = fileURLToPath(
  new URL('../.github/workflows/deploy.yml', import.meta.url),
);

test('Pages deploy avoids the incompatible project config', async () => {
  const workflow = await readFile(workflowPath, 'utf8');

  assert.match(
    workflow,
    /command:\s*--cwd \/tmp pages deploy \$\{\{ github\.workspace \}\}\/dist\/client /,
  );
  assert.doesNotMatch(workflow, /wranglerVersion:/);
});

test('the CMS database is migrated after the build and before the deploy', async () => {
  const workflow = yaml.load(await readFile(workflowPath, 'utf8'));
  const { steps } = workflow.jobs.deploy;
  const build = steps.findIndex((step) => step.run === 'npm run build');
  const migrate = steps.findIndex((step) => step.run?.startsWith('npx emdash migrate '));
  const deploy = steps.findIndex((step) => step.uses?.startsWith('cloudflare/wrangler-action@'));

  assert.ok(build >= 0 && build < migrate && migrate < deploy);
  assert.match(
    steps[migrate].run,
    /^npx emdash migrate --d1 automem-emdash --expected-target-fingerprint [a-f0-9]{64}$/,
  );
  assert.equal(steps[migrate]['continue-on-error'], undefined);
  assert.equal(workflow.jobs.deploy.if, "github.ref == 'refs/heads/main'");
  assert.equal(workflow.concurrency['cancel-in-progress'], false);
});

test('page requests never migrate the production CMS database', async () => {
  const root = new URL('../', import.meta.url);
  const astroConfig = await readFile(new URL('astro.config.mjs', root), 'utf8');
  const wrangler = parseToml(await readFile(new URL('wrangler.toml', root), 'utf8'));

  assert.match(astroConfig, /migrations: \{ runtime: 'check', dev: 'auto' \}/);
  assert.equal(wrangler.vars?.EMDASH_MIGRATIONS_MODE, undefined);
  assert.equal(wrangler.env.production.vars.EMDASH_MIGRATIONS_MODE, undefined);
  assert.equal(wrangler.env.preview.vars.EMDASH_MIGRATIONS_MODE, 'auto');
});
