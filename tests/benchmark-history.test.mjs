import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { snapshot } from '../scripts/import-benchmark-history.mjs';

const file = readFileSync(new URL('../src/data/benchmark-history.json', import.meta.url), 'utf8');
const data = JSON.parse(file);

test('the public history round trips with sources and a trace for each milestone', () => {
  assert.equal(snapshot(data), file);
  assert(!data.events.some(e => e.id === 'disk'));
  const routing = data.lineages.find(f => f.steps.some(s => s.id === 'gateway'));
  assert(routing.steps.some(s => s.parent === 'gateway' && s.status === 'stopped' && s.why));
});

test('reject private exports, untrusted links and broken ancestry before writing', () => {
  for (const change of [
    d => d.lab = {},
    d => d.events[0].local = true,
    d => d.events[0].refs[0][1] = 'https://example.org/private',
    d => d.lineages[0].steps[0].parent = 'missing',
    d => d.lineages.pop(),
    d => d.events.find(e => e.id === 'parallel').metrics.pop(),
    d => d.events.find(e => e.id === 'batch').metrics[0][2] = 'unknown',
    d => d.events.find(e => e.id === 'amb').metrics.reverse(),
  ]) {
    const input = structuredClone(data);
    change(input);
    assert.throws(() => snapshot(input));
  }
});
