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

// What the reader sees, without tags, anchors and link addresses.
const visible = (page) => body(page).replace(/<[^>]+>/gu, '').replace(/\]\([^)]*\)/gu, ']');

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
  assert.doesNotMatch(visible(page), TECHNICAL);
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

const QUICK_START = 'getting-started/quick-start.md';

test('Quick Start asks for no technical choices', async () => {
  const page = await readDoc(QUICK_START);

  assert.doesNotMatch(visible(page), TECHNICAL);
  // npm's PowerShell script is blocked on a new Windows PC. Command Prompt isn't.
  assert.match(page, /\*\*Command Prompt\*\* on Windows/u);
  assert.doesNotMatch(page, /PowerShell/u);
  // One way to install. The other routes live on their own pages.
  assert.equal(body(page).match(/npx @verygoodplugins\/mcp-automem/gu)?.length, 1);
  assert.doesNotMatch(page, /curl|--target/u);
});

test('Quick Start offers the AI route first, then says which apps it fits', async () => {
  const page = body(await readDoc(QUICK_START));
  const prompt = page.indexOf('https://automem.ai/skill.md');
  const apps = page.indexOf('## Will it work with my app?');
  const install = page.indexOf('npx @verygoodplugins/mcp-automem install');

  assert.ok(prompt > 0 && prompt < apps && apps < install, 'expected the prompt, the apps, then the steps');
  const section = page.slice(apps, page.indexOf('\n## ', apps + 1));
  // The installer asks about Codex, and its settings are what ChatGPT desktop reads.
  assert.match(section, /^\| ChatGPT desktop \|.*\*\*Codex\*\*.*\|$/mu);
  assert.match(section, /^\| Claude Desktop \|.*#using-claude-desktop.*\|$/mu);
  // It isn't one of the installer's choices, and its extension asks for the key.
  assert.match(page, /### Using Claude Desktop\?\n\n\[.+\]\(\/docs\/platforms\/claude-desktop\/#.+\)[\s\S]+AUTOMEM_API_TOKEN/u);
  assert.match(section, /^\| ChatGPT or Claude on the web or your phone \| No.*\/docs\/getting-started\/choose-your-connection\/.*\|$/mu);
});

test('Quick Start says what to install first and that the first start is slow', async () => {
  const page = await readDoc(QUICK_START);

  // The installer can add Docker on a Mac only when Homebrew is there.
  for (const need of ['https://nodejs.org/', 'https://git-scm.com/downloads', 'https://www.docker.com/products/docker-desktop/']) assert.ok(page.includes(need), need);
  assert.match(page, /first start .*several minutes/iu);
  // The local route asks for a folder right after "On this computer".
  assert.match(page, /suggests a folder for its files\. Press Enter again/u);
  // The installer writes the key into the project folder and doesn't touch .gitignore.
  assert.match(page, /add `\.env` to its `\.gitignore`/u);
  // An app can answer from its own notes, so the answer alone proves nothing.
  assert.match(page, /uses AutoMem and answers \*\*Lantern\*\*.*`recall_memory`/u);
  // The approval question defaults to No.
  assert.match(page, /type `y` and press Enter/u);
});

test('saved links into Quick Start still land', async () => {
  const anchors = anchorsOf(await readDoc(QUICK_START));
  for (const id of ['connect-your-agent', 'verify-it-worked', 'try-it-end-to-end', 'setup-paths', 'choose-how-embeddings-run']) {
    assert.ok(anchors.has(id), id);
  }
});

test('the route picker and the embeddings note sit on the pages that explain them', async () => {
  const wrapper = await repo('src/components/starlight/MarkdownContent.astro');

  assert.doesNotMatch(wrapper, /quick-start'/u);
  assert.match(wrapper, /isConnection = id === 'docs\/getting-started\/choose-your-connection'/u);
  assert.match(wrapper, /\{isConnection && <SetupPicker \/>\}/u);
  assert.match(wrapper, /isEmbeddings = id === 'docs\/architecture\/embeddings'/u);
  assert.match(wrapper, /\{isEmbeddings && \(\s*<aside id="choose-how-embeddings-run"[\s\S]+<MemoryTrace \/>/u);
  // The graphic shows without a click.
  assert.doesNotMatch(wrapper, /<details/u);
  // This check also works for a connection that can only read, which the Quick Start test doesn't.
  assert.match(await repo('src/components/SetupPicker.astro'), /href: '\/docs\/getting-started\/choose-your-connection\/#check-that-it-works'/u);
  assert.ok(anchorsOf(await readDoc('getting-started/choose-your-connection.md')).has('check-that-it-works'));
  assert.doesNotMatch(await readDoc('architecture/embeddings.md'), /quick-start\/#choose-how-embeddings-run/u);
});

test('the AI install file covers a local install, with approval before changes', async () => {
  const skill = await repo('public/skill.md');
  const local = skill.slice(skill.indexOf('## Local Install'), skill.indexOf('## Other Setups'));

  assert.match(local, /--target local --clients codex,claude-code --dry-run/u);
  assert.match(local, /replace `--dry-run` with\s+`--yes`/u);
  assert.match(local, /ask for approval\. Then replace/u);
  assert.match(local, /only use Claude Desktop[\s\S]+--no-agent-install/u);
  // A local install next to a cloud server would start a second, empty memory.
  assert.match(local, /^First ask whether they already use AutoMem/mu);
  assert.match(local, /called `recall_memory`/u);
  assert.match(local, /--install-docker/u);
  assert.match(local, /ChatGPT desktop[\s\S]*`codex`/u);
  assert.match(local, /plain words/u);
});

test('links from the start pages land on a real page and section', async () => {
  for (const source of ['overview.md', QUICK_START]) {
    const own = anchorsOf(await readDoc(source));
    for (const [, anchor] of (await readDoc(source)).matchAll(/\]\(#([^)]+)\)/gu)) assert.ok(own.has(anchor), `${source}#${anchor}`);
    for (const [, path, , anchor] of (await readDoc(source)).matchAll(/\]\(\/docs\/([^)#]+)\/(#([^)]+))?\)/gu)) {
      const target = await readDoc(`${path}.md`);
      // This id comes from the note in MarkdownContent.astro, not from the page.
      if (!anchor || anchor === 'choose-how-embeddings-run') continue;
      assert.ok(anchorsOf(target).has(anchor), `${source} links to ${path}#${anchor}`);
    }
  }
});
