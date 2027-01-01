// The "Memory Lab" colors for docs code blocks, in a dark and a light version.
// Expressive Code switches between them with the site theme, so these are fixed
// values. The --lab-* tokens they match live in src/styles/global.css.

const dark = {
  name: 'memory-lab',
  type: 'dark',
  background: '#0F161E', // --lab-panel
  bar: '#0B1016',        // --lab-surface
  border: '#2D3744',     // --lab-border
  lineNumber: '#465260', // --lab-line
  shadow: 'rgba(0, 0, 0, 0.85)',
  text: '#EFF4F9',       // --lab-text
  punctuation: '#C7D0DB',
  comment: '#9EA9B8',    // --lab-muted
  value: '#4FDF69',      // --lab-success
  named: '#AE66FF',      // --lab-secondary
  keyword: '#F9CF2C',    // --lab-accent
  invalid: '#EF4444',    // --lab-error
};

const light = {
  name: 'memory-lab-light',
  type: 'light',
  background: '#FFFFFF', // --lab-surface
  bar: '#EEF2F7',        // --lab-panel
  border: '#BFC8D5',     // --lab-border
  lineNumber: '#707C8C', // --lab-line
  shadow: 'rgba(14, 20, 28, 0.18)',
  text: '#0E141C',       // --lab-text
  punctuation: '#3C4858',
  comment: '#556274',    // --lab-muted
  value: '#147A37',      // --lab-success, darker so it reads on white
  named: '#743AC6',      // --lab-secondary
  keyword: '#955C00',    // --lab-accent-text
  invalid: '#DC2626',    // --lab-error
};

// Default text stays neutral, so blocks read as terminal output, not a rainbow.
const theme = (c) => ({
  name: c.name,
  type: c.type,
  colors: {
    'editor.background': c.background,
    'editor.foreground': c.text,
    'editor.selectionBackground': `${c.named}40`,
    'editorLineNumber.foreground': c.lineNumber,
  },
  tokenColors: [
    {
      scope: ['comment', 'punctuation.definition.comment', 'string.comment'],
      settings: { foreground: c.comment, fontStyle: 'italic' },
    },
    {
      scope: [
        'string', 'string.quoted', 'string.template',
        'constant.other.symbol', 'meta.attribute-selector',
      ],
      settings: { foreground: c.value },
    },
    {
      scope: [
        'constant.numeric', 'constant.language', 'constant.language.boolean',
        'constant.language.null', 'constant.language.undefined',
        'support.constant',
      ],
      settings: { foreground: c.value }, // values read like strings
    },
    {
      scope: [
        'entity.name.function', 'support.function', 'meta.function-call.generic',
        'variable.function', 'entity.name.tag', 'support.type.property-name.json',
        'meta.object-literal.key', 'entity.name.type', 'support.type',
        'support.class', 'entity.name.class',
      ],
      settings: { foreground: c.named }, // named things
    },
    {
      scope: [
        'keyword', 'keyword.control', 'keyword.operator', 'storage',
        'storage.type', 'storage.modifier', 'variable.language',
        'constant.other.option', 'punctuation.definition.parameters',
        'support.type.property-name', 'keyword.other',
      ],
      settings: { foreground: c.keyword }, // commands, keywords and flags
    },
    {
      scope: [
        'variable', 'variable.other', 'variable.parameter',
        'meta.definition.variable', 'entity.name.variable',
      ],
      settings: { foreground: c.text },
    },
    {
      scope: ['punctuation', 'meta.brace', 'meta.delimiter'],
      settings: { foreground: c.punctuation },
    },
    {
      scope: ['invalid', 'invalid.illegal'],
      settings: { foreground: c.invalid },
    },
  ],
});

export const codeThemes = [theme(dark), theme(light)];

// Expressive Code reads a pair as [dark, light].
const pair = (key) => [dark[key], light[key]];

export const codeStyles = {
  borderRadius: '8px',
  borderColor: pair('border'),
  codeBackground: pair('background'),
  frames: {
    editorBackground: pair('background'),
    terminalBackground: pair('background'),
    editorTabBarBackground: pair('bar'),
    editorActiveTabBackground: pair('background'),
    terminalTitlebarBackground: pair('bar'),
    frameBoxShadowCssValue: [dark, light].map(({ shadow }) => `4px 4px 0 0 ${shadow}`), // brand hard shadow
  },
};
