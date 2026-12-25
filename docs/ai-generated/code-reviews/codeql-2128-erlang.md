# Erlang Review — CodeQL #2128 (`fix/codeql-2128-unvalidated-url-redirection`)

**Date:** 2026-12-25
**Verdict: APPROVE — no blocking findings.**
**Scope:** uncommitted diff vs `origin/main@73635b889f`, 6 files, +86/−10. Read-only review; no files edited, no commit/push/merge by the reviewer.

Machine gate: `mkd-code-review analyze --pack percussion --machine-only --git-base origin/main` → 0 findings, 0 blocking bugs, 6 files analyzed, persona erlang 0.1.1. `verify-suppressions.py` → PASS (133 rows). `git diff --check` clean.

## Gates checked

**Correctness/security — pass, no off-origin bypass found.** Traced `PSSsoSamlAuthServlet.java:525-555` against `PSRedirectValidation` (`validateInternalRedirectUrl:143`, `rebuildValidatedRedirect:248`, `decodeOverEncodedRedirect:318`):

- Encoded/protocol-relative: `%2f%2f`, `/%2f%2fevil`, `%5c`, leading `//`/`///` all decode-then-reject (`startsWith("//")`); backslash forms (`/\evil`, `\evil`, `\/evil`, `\\evil`) are `\`→`/` normalized *before* validation, so they collapse to `//…` and reject.
- Controls/whitespace: literal and encoded (`%09`, `%0a`) tab/CR/LF/space are rejected by `hasControlOrSpace` (`:547`, ≤0x20 + 0x7f) after decoding; leading/trailing whitespace is already trimmed. WHATWG tab/newline stripping cannot resurrect a `//`.
- Schemes: anything not starting with a single `/` (`https:`, `data:`, `javascript:`, bare `%2f%2f`) fails `validateInternalRedirectUrl`.
- Traversal: `%2e%2e`, `.%2e`, `..%5c`, `..;` all decode/normalize to a literal `..` and reject; malformed escapes (`%zz`, `%u…`) make `URI.create` in rebuild throw → `null` → fixed fallback. Length cap (2048) retained.
- ctxPath prefixing: unchanged logic (`ctxPath + rebuilt` / `ctxPath + "/login"`); `rebuilt` is guaranteed single-`/`-prefixed by the validator and `ctxPath` is container-supplied, so the prefix cannot be pivoted into a protocol-relative target. Fixed `/login` fallback on every rejection path.

**Behavior regression vs old logic — pass (fail-closed narrowing noted below).** Legitimate internal paths are preserved verbatim (`/cm/app/spa.jsp?entry=home|profile`, pre-existing test `:504` + new `:544`), absolute RelayState still lands on `/login`, `/../secret` still rejects.

**Tests — pass, genuinely discriminating.** `PSSsoSamlAuthServletTest.sloReturnTargetRejectsEncodedBackslashAndControlObfuscation` (`:519-548`) is behavioral (mock request → exact target string), not source-grep. Six of nine hostile cases (`/\evil`, `/%5c…`, `/%2f%2f…`, `/\t//…`, `/%09/…`, `/%2e%2e/secret`) would have been *honored* by the old `startsWith` logic and fail pre-fix; the rest pin pre-existing rejections.

**Cross-platform — pass.** `/` here is the HTTP URL namespace, not an OS path; backslash replacement is URL normalization, not filesystem joining. No `File`/`Path` misuse, no Unix-only test assumptions.

**Suppression/model/config compliance — pass.**

- Exactly one ledger row (`suppressions.md:200`, `#2128`); long justification lives there, Java line carries only the short `// codeql[java/unvalidated-url-redirection]` on the exact sink line (`PSSsoSamlAuthServlet.java:515`).
- Query-filter extends the existing `java/unvalidated-url-redirection` exclude (not a new parallel entry) with a reason citing the alert, runtime fix, model barrier, and tests (`codeql-config.yml:362-380`) — mirrors the whole-file precedent for `PSLoginServlet`/`PSSecurityFilter` and #2125/#2126 in this same file.
- Model entry (`redirect-validation.model.yml:43-56`) mirrors the existing `PSRedirectValidation` barrier rows; signature `(jakarta.servlet.http.HttpServletRequest)` matches the method; pack bumped 0.0.12→0.0.13 per playbook; all three YAML files parse. The "GHA does not load local packs" caveat is documented consistently.
- Scope: only the runtime fix, regression test, and required CodeQL closure companions. No agent-rule files, no unrelated edits, no new files (no header obligations).

## Non-blocking observations (do not gate this slice)

1. **nit** — `suppressions.md:200` cites sink line `513`; the sink is now at `:515` (513 was the pre-fix line). Ledger text only — safe to correct without touching the sink line. *(Fixed in-slice: ledger now cites 515.)*
2. **suggestion (pre-existing peer-helper limit, not introduced here)** — `decodeOverEncodedRedirect` caps at 3 rounds, so ≥4-layer-encoded `%2e%2e` survives as `%2e%2e` in the Location (browsers treat `%2e` segments as dot-segments → same-origin context escape; `%2f` residuals cannot pivot the host). Same accepted limit in the sanctioned helper used by `PSLoginServlet`/`PSSecurityFilter`; not an off-origin CWE-601 bypass. A future `PSRedirectValidation` hardening (decode-until-stable or reject residual `%2e/%2f/%5c`) would be the right home, with its own tests.
3. **suggestion** — legitimate RelayState values carrying encoded spaces/query escapes (e.g. `%20` path segments, `%26` in query values) now fail closed to `/login` or get decoded, where the old code preserved them verbatim. Acceptable for a post-logout return target and consistent with peer decode-then-validate behavior; worth a sentence in the PR body, not a code change.

**Explicitly: no blocking findings. Recommendation: approve — may commit/push once the parent's concurrent build is green.** (Parent full `system` clean install: BUILD SUCCESS, 3967 tests, 0 failures.)
