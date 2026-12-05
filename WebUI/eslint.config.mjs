/**
 * ESLint flat config (ESLint 10+) for the WebUI module package root.
 *
 * Lints product React/TypeScript under src/main/ts. Maven's frontend-maven-plugin
 * uses src/main/frontend as workingDirectory; that tree has no separate flat
 * config (ESLint flat config cannot match files outside its base path, so a
 * twin could never lint ../ts) — its `npm run lint` delegates here via
 * `npm --prefix .. run lint`.
 *
 * Parser: typescript-eslint `recommended` (syntactic; no projectService yet).
 * typescript-eslint stable still peers `typescript >=4.8.4 <6.1.0`, so this tree
 * carries TypeScript side-by-side (issue #1794): `typescript@^6` (classic API,
 * satisfies the parser peer) plus product `tsc` unchanged at `typescript7`
 * (`npm:typescript@^7.0.2` — same compiler version as before; `build:modern`
 * invokes it via `node ./node_modules/typescript7/bin/tsc`). No beta/nightly
 * toolchain: the TS 7.1 `tsgo` projectService backend (typescript-eslint#12803)
 * stays EXPERIMENTAL and beta-only, so type-aware ruleset tightening is
 * deferred to a follow-up once it stabilizes (typescript-eslint#10940).
 *
 * Baseline tightening vs the Babel era (issue #1593): the old `no-unused-vars`
 * off-switch is gone — `@typescript-eslint/no-unused-vars` (from `recommended`,
 * error) understands `import type` and the automatic JSX runtime, so genuinely
 * unused imports/vars now fail the run instead of being silenced.
 *
 * Run: npm run lint  (from WebUI/)
 */
import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/target/**",
      "**/war/**",
      "**/vendor/**",
      "**/dist/**",
      // Legacy jQuery / residual JS — not part of the modern TS product surface
      "src/main/webapp/**",
      "src/test/js/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/main/ts/**/*.{ts,tsx}"],
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      // Hooks correctness (rules-of-hooks) is always on; newer stylistic
      // react-hooks rules stay at the previous baseline.
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      // Common data-fetch-on-mount pattern; react-hooks v7 flags as error.
      "react-hooks/set-state-in-effect": "off",
      // Pervasive pre-existing `any` (27 sites): surface as warnings while
      // the tree migrates to precise types; error would block the lint gate
      // on debt this PR does not own. Tighten to error in a follow-up.
      // `preserve-caught-error` is warn (not error): attaching `{ cause }`
      // needs `lib: ES2022` (`ErrorOptions`), while both tsconfigs still pin
      // `lib: ES2020`. Revisit together with a lib bump, not in this slice.
      "preserve-caught-error": "warn",
      "@typescript-eslint/no-explicit-any": "warn",
      // `no-unused-vars` (from `recommended`) understands `import type` and
      // the automatic JSX runtime; `ignoreRestSiblings` additionally blesses
      // the intentional omit-idiom (`{ clientKey: _k, ...rest }`).
      "@typescript-eslint/no-unused-vars": [
        "error",
        { ignoreRestSiblings: true },
      ],
      "prefer-const": "warn",
      "no-empty": ["error", { allowEmptyCatch: true }],
      // TS enums / namespaces and ambient declarations can look like
      // redeclares; TypeScript itself reports real conflicts via tsc.
      "no-redeclare": "off",
      // TypeScript / bundler resolve modules; tsc reports genuinely
      // unresolvable names, so the untyped core rule stays off.
      "no-undef": "off",
      // Regex safety rules: keep as warn for intentional control-char sanitizers
      "no-control-regex": "warn",
      "no-useless-escape": "warn",
      "no-useless-assignment": "warn",
    },
  },
);
