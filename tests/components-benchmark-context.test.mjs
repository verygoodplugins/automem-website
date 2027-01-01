import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const overviewPath = fileURLToPath(
  new URL('../src/content/docs/docs/architecture/components.md', import.meta.url),
);

test('overview frames internal benchmark figures as baselines, not cross-system claims', async () => {
  const overview = await readFile(overviewPath, 'utf8');

  assert.doesNotMatch(overview, /current canonical benchmark claims/i);
  assert.match(overview, /85\.40%[\s\S]*internal engineering baseline/i);
  // v0.17.0 docs/TESTING.md: the internal LoCoMo score is a diagnostic, not to be cited as accuracy.
  assert.doesNotMatch(overview, /84\.74%|85\.10%/);
  assert.match(overview, /neutral Agent Memory Benchmark/i);
  assert.match(overview, /\[Benchmarks\]\(\/benchmarks\/\)/);
});
