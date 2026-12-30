import js from '@eslint/js';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/', '**/.wrangler/', '**/playwright-report/', '**/test-results/'] },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    // The rules engine runs in the browser and the Worker as well as Node.
    files: ['packages/game/src/**/*.ts', 'packages/lab/src/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['node:*'], message: 'The rules engine must run anywhere.' }] },
      ],
    },
  },
  {
    // Pair play is for any game, so it can't know about this one.
    files: ['packages/pair/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [{ group: ['node:*', '@two-down/*'], message: 'Pair play must fit any game.' }],
        },
      ],
    },
  },
  {
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/web/src/**/*.tsx', 'packages/ui/src/**/*.tsx'],
    extends: [jsxA11y.flatConfigs.strict, reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
  },
  {
    // The keyboards and motion are for any game, so what they do comes from the screen.
    files: [
      'apps/web/src/components/Keyboards.tsx',
      'apps/web/src/lib/{motion,hardware-keys,knocking}.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['**/store', '**/screens/*'], message: 'This must fit any game.' }] },
      ],
    },
  },
  {
    // The shared look is for any game, so it can't know about this one.
    files: ['packages/ui/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['@two-down/*'], message: 'The shared look must fit any game.' }] },
      ],
    },
  },
);
