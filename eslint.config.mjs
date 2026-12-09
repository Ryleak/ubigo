import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import astro from 'eslint-plugin-astro';
import globals from 'globals';

export default [
  {
    ignores: [
      '**/dist/**',
      '**/.astro/**',
      '**/node_modules/**',
      'playwright-report/**',
      'test-results/**',
      // Kaynak sitelerden alınmış ağsız test girdileri; çalıştırılmaz, yalnız veri olarak okunur.
      'pipeline/fixtures/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...astro.configs.recommended,
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      // Zero-compromise XSS & injection guardrails (AGENTS.md)
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      'no-restricted-properties': [
        'error',
        {
          property: 'innerHTML',
          message: 'innerHTML is forbidden in Ubigo. Render text nodes only.',
        },
        {
          property: 'outerHTML',
          message: 'outerHTML is forbidden in Ubigo. Render text nodes only.',
        },
        {
          property: 'insertAdjacentHTML',
          message: 'insertAdjacentHTML is forbidden in Ubigo.',
        },
        {
          object: 'document',
          property: 'write',
          message: 'document.write is forbidden in Ubigo.',
        },
        {
          object: 'document',
          property: 'writeln',
          message: 'document.writeln is forbidden in Ubigo.',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXAttribute[name.name="dangerouslySetInnerHTML"]',
          message: 'dangerouslySetInnerHTML is forbidden in Ubigo.',
        },
      ],
    },
  },
  {
    files: ['**/*.astro'],
    rules: {
      'astro/no-set-html-directive': 'error',
      'astro/no-set-text-directive': 'error',
    },
  },
];
