// Manual update: run automem-evals/experiments/benchmark_history/build.py without
// --local, then pass the HTML file here. Import data only, never the generator's HTML/JS.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const charts = JSON.parse(readFileSync(new URL('../src/data/benchmark-series.json', import.meta.url), 'utf8'));

export function snapshot({events, lineages, ...extra}) {
  assert.deepEqual(Object.keys(extra), [], 'Expected a public export without lab data');
  const ids = new Set(events.map(e => e.id));
  const owners = new Set();
  assert.equal(ids.size, events.length);
  function check(item, fields) {
    for (const key of Object.keys(item)) assert(fields.split(' ').includes(key), 'Unexpected field ' + key);
    assert.match(item.id, /^[a-z][a-z0-9-]*$/);
    for (const [, href] of item.refs ?? []) {
      assert.match(href, /^https:\/\/(github\.com\/verygoodplugins\/(automem|automem-evals|mcp-automem)\/(pull|issues|blob)\/|automem\.ai\/benchmarks\/$)/);
    }
  }
  for (const [i, e] of events.entries()) {
    check(e, 'id date lane status title label why scope refs metrics related beamRanges');
    assert(['core', 'answers', 'recall', 'graph', 'lifecycle', 'mcp'].includes(e.lane));
    assert(['merged', 'open', 'measured', 'stopped'].includes(e.status));
    assert(e.refs.length && e.related.every(id => ids.has(id)));
    assert(i === 0 || events[i - 1].date <= e.date);
  }
  for (const [key, chart] of Object.entries(charts)) {
    for (const [index, {id, label}] of chart.rows.entries()) {
      const metrics = events.find(e => e.id === id)?.metrics ?? [];
      for (const name of key === 'answers' ? [label, 'Recall@5'] : [label]) {
        const matches = metrics.filter(m => m[0] === name);
        assert.equal(matches.length, 1, 'Expected one ' + id + ' metric named ' + name);
        if (key === 'beam') assert.equal(metrics[index][0], label, 'Keep BEAM intervals aligned');
        const [, a, b] = matches[0];
        const numeric = /^\d+(?:,\d{3})*(?:\.\d+)?(?:%| ms| s|\/[1-9]\d*(?:,\d{3})*)?$/;
        assert.match(b, numeric);
        if (key !== 'answers' && key !== 'beam') assert.match(a, numeric);
      }
    }
  }
  for (const family of lineages) {
    check(family, 'id title caption steps unit');
    const seen = new Set();
    for (const s of family.steps) {
      check(s, 'id event label role score delta result parent date status why refs');
      assert(ids.has(s.event) && !seen.has(s.id) && (!s.parent || seen.has(s.parent)));
      if (s.id === s.event) {
        assert(!owners.has(s.event));
        owners.add(s.event);
      } else assert(!ids.has(s.id) && s.why && s.refs?.length);
      seen.add(s.id);
    }
    assert(family.steps.every(s => seen.has(s.event)));
  }
  assert.deepEqual(owners, ids, 'Every milestone needs a trace');
  assert.equal(new Set(lineages.map(f => f.id)).size, lineages.length);
  const lines = rows => rows.map(row => '    ' + JSON.stringify(row)).join(',\n');
  return '{\n  "events": [\n' + lines(events) + '\n  ],\n  "lineages": [\n' + lines(lineages) + '\n  ]\n}\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const html = readFileSync(process.argv[2], 'utf8');
  const data = html.match(/<script type="application\/json" id="ah-data">([^<]+)<\/script>/);
  assert(data, 'Expected an AutoMem benchmark history export');
  writeFileSync(new URL('../src/data/benchmark-history.json', import.meta.url), snapshot(JSON.parse(data[1])));
}
