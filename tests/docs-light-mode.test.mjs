import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { codeStyles, codeThemes } from '../src/lib/code-themes.mjs';

const repo = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

test('code blocks follow the site theme and stay readable in both', async () => {
  assert.deepEqual(codeThemes.map(({ type }) => type), ['dark', 'light']);

  for (const { name, colors, tokenColors } of codeThemes) {
    const background = colors['editor.background'];
    for (const color of [colors['editor.foreground'], ...tokenColors.map(({ settings }) => settings.foreground)]) {
      assert.ok(contrast(color, background) >= 4.5, `${name}: ${color} on ${background} is ${contrast(color, background).toFixed(2)}`);
    }
  }
  // An earlier light mode changed the surface but kept the dark theme's text colors.
  assert.deepEqual(codeThemes[0].tokenColors.map(({ scope }) => scope), codeThemes[1].tokenColors.map(({ scope }) => scope));
  assert.deepEqual(codeStyles.codeBackground, codeThemes.map(({ colors }) => colors['editor.background']));

  const config = await repo('astro.config.mjs');
  assert.match(config, /themes: codeThemes,\s+useStarlightDarkModeSwitch: true,\s+styleOverrides: codeStyles,/u);
});

test('the memory trace graphic has its own light colors', async () => {
  const style = (await repo('src/components/MemoryTrace.astro')).match(/<style>([\s\S]+)<\/style>/u)[1];
  const block = (selector) => style.slice(style.indexOf(`${selector} {`)).match(/\{([\s\S]*?)\n {2}\}/u)[1];
  const colors = (css) => Object.fromEntries([...css.matchAll(/--(trace-[\w-]+): (#[0-9a-f]{3,8});/gu)].map(([, name, value]) => [name, value]));
  const dark = colors(block('  .trace'));
  const light = colors(block('  :global(html.light) .trace'));

  assert.ok(Object.keys(dark).length > 10);
  assert.deepEqual(Object.keys(light).sort(), Object.keys(dark).sort());
  // Any other fixed color would stay dark in light mode.
  const rest = style.replace(block('  .trace'), '').replace(block('  :global(html.light) .trace'), '');
  assert.deepEqual(rest.match(/#[0-9a-f]{3,8}\b/gu) ?? [], []);

  for (const [theme, set] of Object.entries({ dark, light })) {
    for (const surface of ['bg', 'bar', 'card', 'inset']) {
      for (const text of ['ink', 'subtle', 'gold', 'violet', 'green']) {
        const ratio = contrast(set[`trace-${text}`], set[`trace-${surface}`]);
        assert.ok(ratio >= 4.5, `${theme}: ${text} on ${surface} is ${ratio.toFixed(2)}`);
      }
    }
    for (const [text, surface] of [['gold', 'pressed'], ['gold', 'play'], ['gold', 'play-hover'], ['violet', 'tag'], ['violet', 'external']]) {
      const ratio = contrast(set[`trace-${text}`], set[`trace-${surface}`]);
      assert.ok(ratio >= 4.5, `${theme}: ${text} on ${surface} is ${ratio.toFixed(2)}`);
    }
    // A step that lights up must stand out from its card and from its own unlit border.
    for (const other of ['card', 'inset', 'bar', 'rule']) {
      const ratio = contrast(set['trace-lit'], set[`trace-${other}`]);
      assert.ok(ratio >= 3, `${theme}: a lit border next to ${other} is ${ratio.toFixed(2)}`);
    }
  }
  // White on near-white hides which button is selected, so light mode outlines it.
  assert.ok(contrast(light['trace-pressed-rule'], light['trace-bg']) >= 3);
  assert.match(style, /button\[aria-pressed="true"\] \{[^}]*border-color: var\(--trace-pressed-rule\);/u);
});
