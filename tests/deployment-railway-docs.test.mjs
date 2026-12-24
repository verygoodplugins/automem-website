import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const pagePath = fileURLToPath(
  new URL('../src/content/docs/docs/deployment/railway.md', import.meta.url),
);

async function readRailwayPage() {
  return readFile(pagePath, 'utf8');
}

async function readHealthCheckSequence() {
  const page = await readRailwayPage();
  const section = page.match(/### Health Check Sequence\n([\s\S]*?)\n### IPv6 Dual-Stack Binding/);

  assert.ok(section, 'expected a Health Check Sequence section before the IPv6 section');
  return section[1];
}

test('Railway architecture diagram labels the memory-service runtime as plain Flask', async () => {
  const page = await readRailwayPage();

  assert.match(page, /FlaskApp\["python app\.py<br\/>Flask<br\/>PORT=8001"\]/);
  assert.doesNotMatch(page, /gunicorn/i);
});

test('Railway health check diagram reports failed backends as disconnected and degraded', async () => {
  const sequence = await readHealthCheckSequence();

  assert.match(sequence, /Set falkordb: connected/);
  assert.match(sequence, /Set falkordb: disconnected<br\/>status: degraded/);
  assert.match(sequence, /Set qdrant: connected/);
  assert.match(sequence, /Set qdrant: disconnected<br\/>status: degraded \(continue anyway\)/);
  assert.doesNotMatch(sequence, /Set (?:falkordb|qdrant): unavailable/);
});

test('Railway health check diagram ends in 200 OK without a 503 branch', async () => {
  const page = await readRailwayPage();
  const sequence = await readHealthCheckSequence();

  assert.doesNotMatch(sequence, /503|Service Unavailable/);
  assert.doesNotMatch(page, /503/);
  assert.match(sequence, /API-->>Client: 200 OK<br\/>\{status, falkordb, qdrant,<br\/>memory_count, enrichment\}/);
  // A FalkorDB failure no longer ends the request early, so the diagram must not
  // imply that the FalkorDB memory count still runs when the graph is unavailable.
  assert.match(
    sequence,
    /opt FalkorDB connected\n\s+API->>Falkor: Count memories[^\n]*\n\s+Falkor-->>API: count\n\s+end/,
  );
});

test('Railway health check diagram keeps its alt and opt blocks balanced', async () => {
  const sequence = await readHealthCheckSequence();
  const openers = sequence.match(/^\s*(?:alt|opt)\b/gm) ?? [];
  const closers = sequence.match(/^\s*end\s*$/gm) ?? [];

  assert.equal(openers.length, 3);
  assert.equal(closers.length, openers.length);
});

test('one-click template section lists the template services and their prebuilt images', async () => {
  const page = await readRailwayPage();
  const section = page.match(/## Quick Start: One-Click Template\n([\s\S]*?)\n## Manual Deployment/);

  assert.ok(section, 'expected the One-Click Template section before Manual Deployment');
  for (const [service, image] of [
    ['automem', 'ghcr.io/verygoodplugins/automem:stable'],
    ['falkordb', 'falkordb/falkordb:latest'],
    ['qdrant', 'qdrant/qdrant'],
    ['mcp-automem', 'ghcr.io/verygoodplugins/mcp-automem:stable'],
  ]) {
    assert.ok(section[1].includes(`| \`${service}\` | \`${image}\` |`), `table lists ${service}`);
  }
  assert.doesNotMatch(section[1], /GitHub repo/);
});

test('pages that run falkordb:latest say to keep a 4.x volume on a 4.x image', async () => {
  // railway.md and getting-started/docker.md still reference :latest
  for (const path of ['deployment/railway.md', 'getting-started/docker.md']) {
    const page = await readFile(
      fileURLToPath(new URL(`../src/content/docs/docs/${path}`, import.meta.url)),
      'utf8',
    );

    assert.match(page, /falkordb\/falkordb:latest/, path);
    assert.match(page, /:::caution\[Keep a 4\.x FalkorDB volume on a 4\.x image\]\n[^\n]*`v4\.x` tag/, path);
  }

  // docker-compose.yml pins v4.20.7 since v0.17.0; deployment/docker.md reflects the pinned image
  const dockerPage = await readFile(
    fileURLToPath(new URL('../src/content/docs/docs/deployment/docker.md', import.meta.url)),
    'utf8',
  );
  assert.match(dockerPage, /falkordb\/falkordb:v4\.20\.7/);
  assert.match(dockerPage, /:::caution\[Keep a 4\.x FalkorDB volume on a 4\.x image\]/);
});
