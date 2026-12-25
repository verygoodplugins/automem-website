// Fails the build when a prerendered page isn't a real page. Astro writes out
// whatever a page's response contains, error or not, and the static file is
// then served with status 200.

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const migrationMessage = 'Database migrations are required.';

export function findBrokenPages(dir) {
  const pages = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile() && file.name.endsWith('.html'))
    .map((file) => join(file.parentPath, file.name));

  const broken = pages.filter((page) => {
    const html = readFileSync(page, 'utf-8');
    return html.includes(migrationMessage) || !/^\s*<!doctype html/i.test(html);
  });

  return { total: pages.length, broken: broken.map((page) => relative(dir, page)).sort() };
}

export function checkPrerendered(dir) {
  const { total, broken } = findBrokenPages(dir);
  if (total === 0) {
    throw new Error(`[check-prerendered] No HTML pages found in ${dir}`);
  }
  if (broken.length > 0) {
    const shown = broken.slice(0, 5).join(', ');
    throw new Error(
      `[check-prerendered] ${broken.length} of ${total} static pages contain an error instead of the page: ${shown}${broken.length > 5 ? ', ...' : ''}`,
    );
  }
  console.log(`[check-prerendered] ${total} static pages look right`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkPrerendered(process.argv[2] ?? 'dist/client');
}
