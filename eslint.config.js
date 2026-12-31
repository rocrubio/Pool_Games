import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const pure = ['**/render/**', '**/ui/**', '**/net/**', '**/audio/**', '**/input/**', 'three'];

export default tseslint.config(
  { ignores: ['dist', 'dist-e2e', 'node_modules', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  { rules: { '@typescript-eslint/no-non-null-assertion': 'off' } },
  {
    files: ['src/physics/**', 'src/rules/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: pure }] }] },
  },
);
