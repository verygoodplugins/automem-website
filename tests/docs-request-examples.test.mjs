import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// Checks on copy-paste examples across every docs page. Each rule covers a
// mistake that shipped before and that readers can't see from the response.

const docsRoot = fileURLToPath(new URL('../src/content/docs/docs/', import.meta.url));

async function readDocs() {
  const names = await readdir(docsRoot, { recursive: true });
  return Promise.all(
    names
      .filter((name) => /\.mdx?$/.test(name))
      .map(async (name) => ({ name, text: await readFile(path.join(docsRoot, name), 'utf8') })),
  );
}

// Walk fences line by line, so a closing fence is never read as an opening one.
function codeBlocks(text) {
  const blocks = [];
  let fence = null;
  let lines = [];
  for (const line of text.split('\n')) {
    const marker = line.match(/^\s*(`{3,})(.*)$/);
    if (marker && fence === null) {
      fence = marker[1];
      lines = [];
    } else if (marker && marker[1].length >= fence.length && marker[2].trim() === '') {
      blocks.push(lines.join('\n'));
      fence = null;
    } else if (fence !== null) {
      lines.push(line);
    }
  }
  return blocks;
}

const curlCommands = (text) =>
  codeBlocks(text)
    .flatMap((block) => block.split(/(?<!\\)\n/))
    .filter((command) => /\bcurl\b/.test(command));

// Drop quoted arguments, so a flag name inside a request body isn't read as a flag.
const withoutQuotes = (command) => command.replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, "''");
const setsJsonType = (command) =>
  /(?:-H|--header)[\s=]*['"]content-type:\s*application\/json/i.test(command) ||
  /\s--json\s/.test(withoutQuotes(command));
const sendsBodyWithoutJsonType = (command) =>
  /\s(?:-d|--data\S*)[\s'"]/.test(command) && !setsJsonType(command);

test('the curl check catches a body sent without a JSON content type', () => {
  const page = (args) => `\`\`\`json\n{}\n\`\`\`\n\n\`\`\`bash\ncurl /memory ${args}\n\`\`\`\n`;
  const caught = (args) => curlCommands(page(args)).filter(sendsBodyWithoutJsonType).length === 1;

  assert.ok(caught(`\\\n  -d "{}"`));
  assert.ok(caught(`-H 'Content-Type: text/plain' -d '{}'`));
  assert.ok(caught(`-d '{"content": "use --json here"}'`));
  assert.ok(!caught(`-H 'Content-Type: application/json' -d '{}'`));
  assert.ok(!caught(`-H "content-type: application/json; charset=utf-8" --data '{}'`));
});

test('curl examples that send a body set the JSON content type', async () => {
  const docs = await readDocs();
  assert.ok(docs.length > 40, 'expected to scan the whole docs tree');
  const bad = docs.flatMap(({ name, text }) =>
    curlCommands(text)
      .filter(sendsBodyWithoutJsonType)
      .map((command) => `${name}: ${command.trim().slice(0, 80)}`),
  );
  assert.deepEqual(bad, []);
});

test('recall URLs use the query parameter, not q', async () => {
  const bad = (await readDocs()).filter(({ text }) => /\/recall\?(?:[^\s"'`]*&)?q=/.test(text));
  assert.deepEqual(bad.map(({ name }) => name), []);
});

test('log samples do not use prefixes the services never write', async () => {
  const bad = (await readDocs()).filter(({ text }) => /^\[(?:AutoMem|consolidation)\] /m.test(text));
  assert.deepEqual(bad.map(({ name }) => name), []);
});

test('context engineering links old to new and problem to fix', async () => {
  const page = await readFile(path.join(docsRoot, 'best-practices/context-engineering.md'), 'utf8');
  const call = (type) =>
    codeBlocks(page)
      .join('\n')
      .match(new RegExp(`memory1_id: "<(\\w+)>",\\s+memory2_id: "<(\\w+)>",\\s+type: "${type}"`))
      ?.slice(1);

  assert.deepEqual(call('INVALIDATED_BY'), ['old_id', 'new_id']);
  assert.deepEqual(call('LEADS_TO'), ['bug_memory_id', 'fix_memory_id']);
  assert.match(page, /^\| `INVALIDATED_BY` \|.*\| Old memory → Correction \|$/m);
  assert.match(page, /^\| `EXEMPLIFIES` \|.*\| Implementation example → Pattern \|$/m);
});
