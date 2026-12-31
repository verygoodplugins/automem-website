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

test('Railway architecture diagram labels the API runtime as plain Flask', async () => {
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
  // The one 503 from /health is a missing API token (v0.17.0), which fails the deploy's health check.
  assert.match(page, /answers `503 API token not configured` on `\/health` too while the variable is missing/);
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
    ['falkordb', 'falkordb/falkordb:v4.20.7'],
    ['qdrant', 'qdrant/qdrant:v1.11.3'],
    ['mcp-automem', 'ghcr.io/verygoodplugins/mcp-automem:stable'],
  ]) {
    assert.ok(section[1].includes(`| \`${service}\` | \`${image}\` |`), `table lists ${service}`);
  }
  assert.doesNotMatch(section[1], /GitHub repo/);
});

test('Railway page says to keep a 4.x FalkorDB volume on a 4.x image', async () => {
  const page = await readRailwayPage();

  assert.match(page, /falkordb\/falkordb:latest/);
  assert.match(page, /:::caution\[Keep a 4\.x FalkorDB volume on a 4\.x image\]\n[^\n]*`v4\.x` tag/);
});

test('Docker pages say to match the FalkorDB image to the data', async () => {
  for (const path of ['deployment/docker.md', 'getting-started/docker.md']) {
    const page = await readFile(
      fileURLToPath(new URL(`../src/content/docs/docs/${path}`, import.meta.url)),
      'utf8',
    );
    const note = page.match(/:::caution\[Match the FalkorDB image to your data\]\n([\s\S]*?)\n:::/)?.[1] ?? '';

    assert.match(note, /redis-cli MODULE LIST/, path);
    assert.match(note, /- \*\*4\.x:\*\* use a `v4\.x` tag/, path);
    // FalkorDB's 6.x image tags have no "v", unlike its 4.x tags.
    assert.match(note, /- \*\*6\.x:\*\* [^\n]*`falkordb\/falkordb:6\.0\.4`/, path);
  }
});

test('Compose download pins FalkorDB and tells existing users to keep their image', async () => {
  const [compose, page] = await Promise.all([
    readFile(new URL('../public/downloads/compose.yaml', import.meta.url), 'utf8'),
    readFile(new URL('../src/content/docs/docs/getting-started/docker.md', import.meta.url), 'utf8'),
  ]);
  const image = compose.match(/^    image: (falkordb\/falkordb:v\d+\.\d+\.\d+)$/m)?.[1];

  assert.ok(image, 'expected an exact FalkorDB version in the Compose download');
  assert.match(page, /:::caution\[Already running this stack\? Keep your FalkorDB image\]/);
  assert.ok(page.includes(`The file now pins \`${image}\``), 'expected the page to name the pinned image');
  // A plain `docker compose pull` would also move older copies' `latest` FalkorDB image.
  assert.match(page, /run `docker compose pull automem`/);
});

test('Railway enforces the database password and keeps API and bridge settings distinct', async () => {
  const page = await readRailwayPage();
  assert.ok(page.includes('--requirepass ${{FALKOR_PASSWORD}}'));
  assert.ok(page.includes('FALKORDB_PASSWORD=${{falkordb.FALKOR_PASSWORD}}'));
  assert.match(page, /NOAUTH Authentication required/);
  assert.doesNotMatch(page, /do not add .?--requirepass|only work in Railway templates/i);
  assert.ok(page.includes('AUTOMEM_MCP_URL=https://memory.example.com/mcp'));
  assert.match(page, /MCP_PUBLIC_URL.*https:\/\/memory\.example\.com/);
});
