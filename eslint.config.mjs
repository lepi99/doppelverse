import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  // functions/ has its own CommonJS config and lint script.
  { ignores: ['.next/**', 'out/**', 'node_modules/**', 'functions/**', 'public/**', 'coverage/**'] },
  js.configs.recommended,
  {
    files: ['src/**/*.{js,jsx}', 'pages/**/*.{js,jsx}'],
    plugins: { react, 'react-hooks': reactHooks },
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      // __app_id is an optional global injected by some hosting environments (read behind a typeof check).
      globals: { ...globals.browser, ...globals.node, __app_id: 'readonly' },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    settings: { react: { version: 'detect' } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Marks components used in JSX as used so no-unused-vars stays accurate.
      'react/jsx-uses-vars': 'error',
      'react/jsx-uses-react': 'off',
      // Next's automatic JSX runtime makes `import React` unnecessary but harmless.
      'no-unused-vars': ['error', { args: 'after-used', ignoreRestSiblings: true, varsIgnorePattern: '^React$' }],
    },
  },
  {
    files: ['scripts/**/*.mjs', 'tests/**/*.js', '*.config.{js,mjs}', 'next.config.js', 'pages/_document.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: globals.node,
    },
  },
  {
    files: ['next.config.js'],
    languageOptions: { sourceType: 'commonjs' },
  },
  {
    files: ['**/*.test.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];
