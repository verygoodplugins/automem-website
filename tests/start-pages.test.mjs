import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { anchorsOf, listDocs, readDoc } from './helpers/doc-pages.mjs';

// The start pages are for people who have never heard of agent memory. These checks keep
// technical detail on the pages that own it, and keep every page reachable from the sidebar.
const repo = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const body = (page) => page.replace(/^---\n[\s\S]*?\n---\n/u, '');

async function sidebar() {
  const config = await repo('astro.config.mjs');
  const start = config.indexOf('      sidebar: [');
  const end = config.indexOf('\n      ],', start);
  assert.ok(start > 0 && end > start, 'expected the sidebar in astro.config.mjs');
  return config.slice(start, end);
}

test('the sidebar opens with the two start pages and folds the other groups', async () => {
  const text = await sidebar();
  const groups = [...text.matchAll(/^ {10}label: (['"])(.+)\1,\n(?: {10}(collapsed: true|slug: '[^']+'),\n)?/gmu)]
    .map(([, , label, next]) => [label, next ?? 'open']);

  assert.deepEqual(groups, [
    ['Start here', 'open'],
    ['Your apps', 'collapsed: true'],
    ['Hosting', 'collapsed: true'],
    ['Keep it running', 'collapsed: true'],
    ['Concepts', 'collapsed: true'],
    ['Reference', 'collapsed: true'],
    ['How it works inside', 'collapsed: true'],
    ['Graph Viewer', 'collapsed: true'],
    ['Development', 'collapsed: true'],
    ["What's New", "slug: 'docs/whats-new'"],
  ]);
  const slugs = [...text.matchAll(/slug: '([^']+)'/gu)].map(([, slug]) => slug);
  assert.deepEqual(slugs.slice(0, 2), ['docs/overview', 'docs/getting-started/quick-start']);
});

test('every docs page is in the sidebar once', async () => {
  const slugs = [...(await sidebar()).matchAll(/slug: '([^']+)'/gu)].map(([, slug]) => slug);
  const pages = (await listDocs()).map(({ path }) => `docs/${path.replace(/\.mdx?$/u, '')}`);

  assert.deepEqual([...slugs].sort(), pages.sort());
});

test('technical source changes flag the components page, not the friendly overview', async () => {
  const map = await repo('scripts/file-doc-map.json');

  assert.doesNotMatch(map, /"overview"/u);
  assert.match(map, /"docs\/\*\*": \["architecture\/components"\]/u);
});

// Words that belong to the architecture, reference and embeddings pages.
const TECHNICAL = /Flask|FalkorDB|Qdrant|Voyage|FastEmbed|embedding|vector|stdio|endpoint|\.py\b/iu;

test('What is AutoMem? is short, plain and leads to Quick Start', async () => {
  const page = await readDoc('overview.md');
  const words = body(page)
    .replace(/<video[\s\S]*?<\/video>|<img[^>]*>|!\[[^\]]*\]\([^)]*\)/gu, '')
    .replace(/\]\([^)]*\)/gu, ']')
    .split(/\s+/u).filter((word) => /\p{L}/u.test(word)).length;

  assert.match(page, /^title: What is AutoMem\?$/mu);
  assert.ok(words <= 350, `${words} words; the page should stay under 350`);
  assert.doesNotMatch(page, TECHNICAL);
  assert.match(page, /\(\/docs\/getting-started\/quick-start\/\)/u);
  assert.match(page, /\(\/docs\/getting-started\/choose-your-connection\/\)/u);
  // Each picture comes in a dark and a light version, and the reader sees one of them.
  for (const theme of ['dark', 'light']) {
    const hidden = theme === 'dark' ? 'light' : 'dark';
    assert.match(page, new RegExp(`class="${hidden}:sl-hidden"[^>]*shared-memory-${theme}\\.mp4`, 'u'));
    assert.match(page, new RegExp(`class="${hidden}:sl-hidden"[^>]*one-memory-${theme}\\.svg`, 'u'));
  }
});

test('saved links into the old technical overview follow it to its new page', async () => {
  const wrapper = await repo('src/components/starlight/MarkdownContent.astro');
  const anchors = anchorsOf(await readDoc('architecture/components.md'));

  assert.match(wrapper, /isOverview = id === 'docs\/overview'/u);
  assert.match(wrapper, /\{isOverview && \(\s*<script is:inline>[\s\S]+location\.replace\('\/docs\/architecture\/components\/' \+ location\.hash\)/u);
  assert.ok(anchors.has('dual-storage-architecture'));
});

test('What is AutoMem? says which apps need the cloud', async () => {
  const page = await readDoc('overview.md');

  const [local, cloud] = page.match(/^\| \*\*Works with\*\* \|(.+)\|$/mu)[1].split('|');
  // ChatGPT desktop shares ~/.codex/config.toml with Codex, so it works with a local server.
  assert.match(local, /Claude Desktop and ChatGPT desktop/u);
  assert.doesNotMatch(local, /web|phone/u);
  assert.match(cloud, /ChatGPT or Claude on the web or your phone/u);
  assert.match(page, /your AI app still sees/iu);
});
