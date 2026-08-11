const tsParser = require("@typescript-eslint/parser");
const tsPlugin = require("@typescript-eslint/eslint-plugin");
const prettier = require("eslint-config-prettier");

/**
 * Shared flat config (ESLint 9+ / 10). Exported as an array so each app can
 * spread it and append its own rules:
 *
 *   const base = require("@nexusbuild/config-eslint");
 *   module.exports = [...base, { rules: { … } }];
 */
module.exports = [
  {
    ignores: ["dist/**", ".next/**", "node_modules/**", "coverage/**", "*.config.js", "*.config.mjs", "next-env.d.ts"],
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 2022,
      sourceType: "module",
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
    },
    rules: {
      ...tsPlugin.configs.recommended.rules,
      ...prettier.rules,
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
];
