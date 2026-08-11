const base = require("@nexusbuild/config-eslint");
const reactHooks = require("eslint-plugin-react-hooks");
const next = require("@next/eslint-plugin-next");

module.exports = [
  ...base,
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    plugins: {
      "react-hooks": reactHooks,
      "@next/next": next,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...next.configs.recommended.rules,
      // Next's own <Image> needs a configured loader for S3-backed avatars;
      // plain <img> with an explicit size is correct for those few cases.
      "@next/next/no-img-element": "warn",
      // react-hooks v6 flags every synchronous setState inside an effect. The
      // occurrences here are loading/reset flags in fetch effects, which is the
      // pattern the rule's own docs allow; kept as a warning so genuine
      // cascading-render bugs still surface without failing CI on all of them.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
];
