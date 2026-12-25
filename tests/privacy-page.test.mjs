import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

async function sources(dir = 'src/') {
  const out = [];
  for (const entry of await readdir(new URL(dir, root), { withFileTypes: true })) {
    const path = `${dir}${entry.name}`;
    if (entry.isDirectory()) out.push(...(await sources(`${path}/`)));
    else if (/\.(?:astro|tsx?|mjs)$/u.test(entry.name)) out.push({ path, text: await read(path) });
  }
  return out;
}

test('analytics and signup claims match what the site loads', async () => {
  const page = await read('src/pages/privacy.astro');
  const files = await sources();
  assert.doesNotMatch(await read('astro.config.mjs'), /pirsch/iu);
  assert.match(page, /Pirsch/u);
  assert.match(page, /The documentation pages don't load it/u);
  // Pirsch gets the whole address unless its script is told to drop the query,
  // and the search page reads its words from ?q=.
  const dropsQuery = /data-disable-query/u.test(await read('src/layouts/Layout.astro'));
  assert.match(await read('src/pages/search.astro'), /\.get\('q'\)/u);
  assert.equal(/sends those words to Pirsch too/u.test(page), !dropsQuery);
  assert.ok(!files.some(({ text }) => /import EmailSignup/u.test(text)));
  assert.match(page, /No page on this site shows a signup form today/u);
  // A new third-party script has to be added to the privacy page first.
  const hosts = files.flatMap(({ text }) =>
    [...text.matchAll(/(?:<script[^>]*\ssrc=|\.src = )["']https:\/\/([^/"']+)/gu)].map(([, host]) => host));
  assert.deepEqual([...new Set(hosts)].sort(), ['api.pirsch.io', 'challenges.cloudflare.com']);
});

test('the privacy page covers the product and claims nothing the code cannot back', async () => {
  const page = await read('src/pages/privacy.astro');
  for (const text of ['only to the AutoMem address you configure', 'The installer is different',
    'Very Good Plugins does not run a hosted memory service', 'embedding',
    'offers a welcome tour', 'FalkorDB and Qdrant', 'not only the search vectors', 'such as Ollama',
    'https://github.com/verygoodplugins/mcp-automem/issues']) assert.ok(page.includes(text), text);
  // functions/lib/tokens.js can't verify a token for an address with a dot in it,
  // so the page must not promise that unsubscribe links work.
  assert.doesNotMatch(page, /unsubscribe link/iu);
  assert.doesNotMatch(page, /GDPR|CCPA|HIPAA|SOC ?2|no cookies|never share|end-to-end encrypt/iu);
});

test('the footer links the privacy page whatever the CMS menu holds', async () => {
  const footer = await read('src/components/SiteFooter.astro');
  assert.match(footer, /const PRIVACY_HREF = '\/privacy\/';/u);
  assert.match(footer, /\[\.\.\.menuItems, \{ href: PRIVACY_HREF, label: 'Privacy' \}\]/u);
});
