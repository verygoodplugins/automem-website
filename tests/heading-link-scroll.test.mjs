import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { scrollToHeadingAfterDiagrams } from '../src/lib/heading-link-scroll.mjs';

// A page with diagrams around one heading. `above` and `below` count diagrams.
function fakePage({ hash = '#setup', type = 'navigate', above = 2, below = 0 } = {}) {
  const scrolls = [];
  const listeners = new Map();
  const heading = { id: 'setup', scrollIntoView: (options) => scrolls.push(options) };
  const diagrams = Array.from({ length: above + below }, (_, index) => {
    const attributes = new Set();
    return {
      attributes,
      hasAttribute: (name) => attributes.has(name),
      compareDocumentPosition: () => (index < above ? 4 : 2),
    };
  });
  let notify = null;
  let timeout = null;
  let frames = [];
  const win = {
    location: { hash },
    performance: { getEntriesByType: () => [{ type }] },
    document: {
      getElementById: (id) => (id === heading.id ? heading : null),
      querySelectorAll: () => diagrams,
    },
    MutationObserver: class {
      constructor(callback) { notify = callback; }
      observe() {}
      disconnect() { notify = null; }
    },
    setTimeout: (callback) => { timeout = callback; return 1; },
    clearTimeout: () => { timeout = null; },
    requestAnimationFrame: (callback) => frames.push(callback),
    addEventListener: (name, callback) => listeners.set(name, callback),
    removeEventListener: (name) => listeners.delete(name),
  };
  return {
    win,
    scrolls,
    listeners,
    render: (index) => { diagrams[index].attributes.add('data-processed'); notify?.(); },
    fire: (name) => listeners.get(name)?.(),
    expire: () => timeout?.(),
    nextFrame: () => {
      const callbacks = frames;
      frames = [];
      callbacks.forEach((callback) => callback());
    },
  };
}

test('scrolls to the heading after the last diagram above it renders', () => {
  const page = fakePage({ above: 2, below: 1 });
  scrollToHeadingAfterDiagrams(page.win);
  page.render(0);
  assert.equal(page.scrolls.length, 0);
  page.render(1);
  assert.deepEqual(page.scrolls, [{ behavior: 'instant' }]);
  assert.equal(page.listeners.size, 0, 'expected the input listeners to be removed');
  page.render(1); // a theme change renders the diagrams again
  assert.equal(page.scrolls.length, 1);
});

test('scrolls again two frames later, in case a smooth scroll was still running', () => {
  const page = fakePage();
  scrollToHeadingAfterDiagrams(page.win);
  page.render(0);
  page.render(1);
  page.nextFrame();
  assert.equal(page.scrolls.length, 1);
  page.nextFrame();
  assert.deepEqual(page.scrolls, [{ behavior: 'instant' }, { behavior: 'instant' }]);
  page.nextFrame();
  assert.equal(page.scrolls.length, 2, 'expected no further scrolling');
});

test('scrolls straight away when the diagrams have already rendered', () => {
  const page = fakePage();
  page.render(0);
  page.render(1);
  scrollToHeadingAfterDiagrams(page.win);
  assert.equal(page.scrolls.length, 1);
});

for (const input of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
  test(`leaves the page alone after ${input}`, () => {
    const page = fakePage();
    scrollToHeadingAfterDiagrams(page.win);
    page.fire(input);
    page.render(0);
    page.render(1);
    assert.equal(page.scrolls.length, 0);
  });
}

test('gives up when the diagrams take too long', () => {
  const page = fakePage();
  scrollToHeadingAfterDiagrams(page.win);
  page.expire();
  page.render(0);
  page.render(1);
  assert.equal(page.scrolls.length, 0);
});

test('does nothing without a heading to reach or a diagram above it', () => {
  const cases = [
    { hash: '' },
    { hash: '#missing' },
    { hash: '#%E0%A4%A' },
    { above: 0, below: 2 },
    { type: 'reload' },
    { type: 'back_forward' },
  ];
  for (const options of cases) {
    const page = fakePage(options);
    scrollToHeadingAfterDiagrams(page.win);
    assert.equal(page.listeners.size, 0, JSON.stringify(options));
    assert.equal(page.scrolls.length, 0, JSON.stringify(options));
  }
});

test('every docs page runs it', async () => {
  const wrapper = await readFile(
    new URL('../src/components/starlight/MarkdownContent.astro', import.meta.url),
    'utf8',
  );
  assert.match(wrapper, /scrollToHeadingAfterDiagrams\(window\)/);
});
