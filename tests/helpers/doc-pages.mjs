import { readdir, readFile } from 'node:fs/promises';

const docsRoot = new URL('../../src/content/docs/docs/', import.meta.url);

export async function readDoc(path) {
  return readFile(new URL(path, docsRoot), 'utf8');
}

// Every docs page as { path, text }, with the path relative to the docs root.
export async function listDocs(dir = '') {
  const pages = [];
  for (const entry of await readdir(new URL(dir, docsRoot), { withFileTypes: true })) {
    const path = `${dir}${entry.name}`;
    if (entry.isDirectory()) pages.push(...(await listDocs(`${path}/`)));
    else if (/\.mdx?$/u.test(entry.name)) pages.push({ path, text: await readDoc(path) });
  }
  return pages;
}

// Anchors a page offers: its headings, slugged the way Starlight does, plus explicit ids.
export function anchorsOf(text) {
  const fromHeadings = [...text.matchAll(/^#{2,4} (.+)$/gmu)].map(([, heading]) =>
    heading
      .toLowerCase()
      .replace(/[^\p{L}\p{N} -]/gu, '')
      .trim()
      .replace(/ /gu, '-'),
  );
  const fromIds = [...text.matchAll(/id="([^"]+)"/gu)].map(([, id]) => id);
  return new Set([...fromHeadings, ...fromIds]);
}
