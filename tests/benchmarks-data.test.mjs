import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { publishedBenchmarkRows } from "../src/lib/benchmarks.mjs";

const data = JSON.parse(await readFile("src/data/benchmarks.json", "utf8"));
const runs = [...data.canonicalClaims, ...data.canaryClaims];
const counts = (value) => value.match(/\((\d+)\/(\d+)\)/).slice(1).map(Number);

test("full-run category counts add up to the headline score", () => {
  for (const claim of data.canonicalClaims) {
    const rows = claim.categoryBreakdown.map((row) => counts(row.value));
    const sum = (index) => rows.reduce((total, row) => total + row[index], 0);

    assert.deepEqual([sum(0), sum(1)], counts(claim.score), claim.benchmark);
    assert.equal(sum(1), claim.questions, claim.benchmark);
  }
});

test("every score with a count shows the matching percentage", () => {
  const values = runs.flatMap((claim) => [claim.score, ...(claim.categoryBreakdown ?? []).map((row) => row.value)]);

  for (const value of values) {
    const [correct, total] = counts(value);
    assert.ok(value.startsWith(`${((100 * correct) / total).toFixed(2)}%`), value);
  }
});

test("internal runs name their date, embedder, answerer and judge", () => {
  for (const claim of runs) {
    assert.match(claim.runDate, /^\d{4}-\d{2}-\d{2}$/, claim.benchmark);
    assert.ok(claim.embedder && claim.judgeModel, `${claim.benchmark} ${claim.scope}`);
  }
  for (const claim of data.canonicalClaims) assert.ok(claim.answerModel, claim.benchmark);
});

// automem benchmarks/EXPERIMENT_LOG.md, 2026-11-14: the harness supplies gold evidence for each question.
test("internal LoCoMo scores are labelled as a diagnostic, not accuracy", () => {
  const locomo = runs.filter((claim) => claim.benchmark === "LoCoMo");

  assert.equal(locomo.length, 2);
  for (const claim of locomo) {
    assert.equal(claim.status, "diagnostic");
    assert.match(claim.scoreNote, /not QA accuracy/);
  }
});

test("the comparison table uses AutoMem's neutral scores, not its own-harness ones", () => {
  const row = publishedBenchmarkRows.find((entry) => entry.system === "AutoMem");
  const neutral = (name) => data.ambSubmission.core3.find((entry) => entry.benchmark === name).score;

  assert.equal(row.locomo, neutral("LoCoMo"));
  assert.equal(row.longMemEval, neutral("LongMemEval"));
});

// automem benchmarks/EXPERIMENT_LOG.md: "Do not describe AutoMem as ahead of Honcho on every BEAM tier."
test("no page claims AutoMem beats Honcho on every BEAM tier", async () => {
  const files = ["src/data/benchmarks.json", "src/lib/benchmarks.mjs", "src/pages/benchmarks.astro", "src/pages/index.astro"];

  for (const file of files) {
    const text = (await readFile(file, "utf8")).replace(/\s+/g, " ");
    assert.doesNotMatch(text, /(above|ahead of|beats) Honcho (at every|everywhere|on every)/i, file);
  }
});

test("only BEAM gaps larger than AutoMem's confidence interval are marked as real", () => {
  for (const row of data.ambSubmission.beam.rows) {
    const interval = row.automemDetail.match(/^\+\/-([\d.]+)/)?.[1];
    const expected = !interval
      ? "no confidence interval"
      : Number(row.deltaVsHoncho) > Number(interval)
        ? "outside 95% CI"
        : "inside 95% CI";
    assert.equal(row.deltaNote, expected, row.tier);
  }
});
