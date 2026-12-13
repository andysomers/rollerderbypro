// ESLint for the Angular app. Run: scripts/lint.sh (or `npm run lint`).
import eslint from '@eslint/js';
import angular from 'angular-eslint';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'coverage/', '.angular/', 'scripts/'] },
  {
    files: ['**/*.ts'],
    extends: [eslint.configs.recommended, ...tseslint.configs.recommended, ...angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    rules: {
      // Deliberately off: the components use the default change detection (Eager) and mutate fields
      // outside Angular events (dialog callbacks, timers). Moving to OnPush needs a per-component
      // review, e.g. ColorsComponent no longer shows a newly added colour under OnPush.
      '@angular-eslint/prefer-on-push-component-change-detection': 'off',
    },
  },
  {
    // Specs mock services and fake DOM events with loose types.
    files: ['**/*.spec.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
  {
    files: ['**/*.html'],
    extends: [...angular.configs.templateRecommended],
  },
);
