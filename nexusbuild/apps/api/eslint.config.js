const base = require("@nexusbuild/config-eslint");

module.exports = [
  ...base,
  {
    files: ["src/**/*.ts"],
    rules: {
      // Nest's DI relies on decorator metadata that ESLint reads as unused params.
      "@typescript-eslint/no-empty-object-type": "off",
    },
  },
];
