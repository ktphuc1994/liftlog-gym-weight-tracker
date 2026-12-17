// Single flat config shared by apps/api and apps/mobile (ESLint 9).
// Lint dependencies live in the root package.json so this file resolves them under pnpm.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import expoConfig from 'eslint-config-expo/flat.js';
import prettier from 'eslint-config-prettier';

export default [
  {
    ignores: [
      '**/dist',
      '**/node_modules',
      'apps/mobile/.expo',
      'apps/mobile/android',
      'apps/mobile/ios',
      '**/coverage',
    ],
  },

  // apps/api: Node, ESM at runtime.
  ...[js.configs.recommended, ...tseslint.configs.recommended].map((config) => ({
    ...config,
    files: ['apps/api/**/*.{ts,js,mjs,cjs}'],
  })),
  {
    files: ['apps/api/**/*.{ts,js,mjs,cjs}'],
    languageOptions: { globals: globals.node },
    rules: {
      // API tests are compiled to CommonJS by @swc/jest; import.meta and top-level await break them.
      'no-restricted-syntax': [
        'error',
        {
          selector: "MetaProperty[meta.name='import']",
          message:
            'import.meta is not allowed in apps/api: tests run as CommonJS via @swc/jest while the runtime is ESM.',
        },
        {
          selector: 'Program > ExpressionStatement > AwaitExpression',
          message:
            'Top-level await is not allowed in apps/api: tests run as CommonJS via @swc/jest. Wrap it in an async function.',
        },
        {
          selector: 'Program > VariableDeclaration > VariableDeclarator > AwaitExpression',
          message:
            'Top-level await is not allowed in apps/api: tests run as CommonJS via @swc/jest. Wrap it in an async function.',
        },
        {
          selector: 'Program > ForOfStatement[await=true]',
          message:
            'Top-level for await is not allowed in apps/api: tests run as CommonJS via @swc/jest. Wrap it in an async function.',
        },
      ],
    },
  },
  {
    files: ['apps/api/src/**/*.ts'],
    rules: {
      'no-console': 'error', // use the logger (request.log / createLogger)
    },
  },

  // apps/mobile: Expo flat config, scoped so it does not leak into apps/api.
  // Some expo entries carry their own global `files` globs (e.g. `**/*.ts`), so every glob is prefixed.
  ...expoConfig.map((config) => ({
    ...config,
    files: (config.files ?? ['**/*.{js,jsx,ts,tsx,mjs,cjs}']).map((glob) =>
      glob.startsWith('**/') ? `apps/mobile/${glob}` : `apps/mobile/**/${glob}`,
    ),
  })),

  // Test and Jest config files.
  {
    files: ['**/*.test.{ts,tsx}'],
    languageOptions: { globals: globals.jest },
  },
  {
    files: ['**/jest.config.*'],
    languageOptions: { globals: globals.node },
  },

  prettier,
];
