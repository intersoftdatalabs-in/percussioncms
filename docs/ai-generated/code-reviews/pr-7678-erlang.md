# Erlang review — PR #7678 (Node 26 LTS centralize, issue #7674)

**Date:** 2026-12-05
**Scope:** Slice 1 of #7664 (Node.js 26 LTS toolchain epic): centralize Node/npm
version declaration; `pom.xml` + `WebUI/pom.xml` +
`modules/{perc-common-ui-bundle,perc-openapi-webapp,perc-qa-automation}/pom.xml`
+ `product-docs/8.2/developer/build-source.md` vs `origin/main`.
**Memory patterns hit:** none (pom-only change; no path/I/O, no secrets, no
shared-context beans, no rule-file edits).
**Persona:** erlang 0.1.1 · Engine: `mkd-code-review 0.6.0` (`--machine-only`;
no Ollama per operator direction) · Second model: Codex CLI (`gpt-6.1-sol`,
read-only `codex review --base origin/main`).

## Verdict

**LGTM — approve. May commit/push: yes. No in-diff bugs; merge authorized
under the dual-model trigger** (Erlang LGTM + Codex zero in-diff P0/P1 +
green checks on a pom-only + docs change).

## Summary (machine)

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped
(machine_only_mode)

## Scope (machine)

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
- Persona: erlang 0.1.1

## Recommendation (machine)

approve

## Gate (machine)

- Blocking bugs: 0
- May commit/push: yes

## Issues (machine)

_No issues._

### Codex review

All four frontend modules correctly inherit the centralized Node.js and npm
versions. No actionable regressions were identified; full Maven builds could
not be verified because dependency downloads were unavailable.

Codex verdict: **no in-diff P0/P1** (zero actionable findings). Note: Codex's
"builds could not be verified" is sandbox-local only — per-seat
`clean install` evidence for two of the four touched modules on the new
toolchain (Node v26.14.0 + npm 12.2.3) is recorded in the PR body
(`perc-common-ui-bundle`: vitest 12 files / 189 tests passed;
`perc-openapi-webapp`: BUILD SUCCESS).

## Manual verification (Erlang, independent)

- **Property closure:** root `pom.xml` defines `<node.version>v26.14.0</node.version>`
  and `<npm.version>12.2.3</npm.version>`; all four module poms reference
  `${node.version}` / `${npm.version}` for both `<nodeVersion>` and
  `<npmVersion>`. `grep` over the checkout confirms **no** remaining hardcoded
  `v22.22.0` nodeVersion and no other `<nodeVersion>` outside these four files.
- **Plugin compat:** `frontend-maven-plugin` stays at 2.0.2 (root
  pluginManagement; `perc-qa-automation` keeps its explicit matching pin).
  The npm 12.2.3 pin is the required companion: plugin-default npm 11.x
  crashes on Node 26 (`minipass-flush: Class extends value ...`), reproduced
  pre-pin per the PR body.
- **Change-class completeness:** pom-only + docs. No Java/API surface, no
  WebUI screen change → no Playwright companion (C5 n/a), no Spring-context
  impact, no downstream module checkouts needed. Tiered verification
  (affected-scope per-seat) satisfied by the two module `clean install`
  builds; full suites re-prove at cycle-verify.
- **Product-docs gate:** satisfied — `product-docs/8.2/developer/build-source.md`
  updated to Node.js 26 LTS with the centralization pointer.
- **Copyright headers:** n/a — no new source files (the one new file is this
  workflow's own review record under `docs/ai-generated/`, matching the
  established no-header convention there).
- **Cross-platform:** no filesystem path logic touched; `${user.home}/.m2/frontend`
  install directory unchanged; Windows/macOS Node binaries verified present
  on nodejs.org dist (slice-2 CI exercises them live).
- **Preexisting residuals:** machine reported 0 total findings, so there are
  no preexisting bug/complexity rows in touched files to file — residuals
  correctly empty (no evaporation; nothing to dedupe).

## Checks (at review time)

All green / skipped-neutral, no failures: CodeQL Advanced (Detect language
changes, Analyze java-kotlin, CodeQL gate), H2 QA Playwright wiring dry-run,
product-docs build smoke, signed-commits (ubuntu + windows). JS/TS analysis
and live Playwright skipped per path filters — expected for this diff shape.

## Merge

Dual-model approval recorded (Erlang LGTM + Codex zero in-diff P0/P1) with
green checks → squash-merge authorized, including own-model
(`model:muse-spark-1.3-contributor`) Work PR rule.
