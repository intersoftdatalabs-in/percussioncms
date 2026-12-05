# Erlang review — PR #7455: fix(perc-packages): fleet definition-XML guard build gate (#7452)

- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md`)
- Mode: independent reviewer (not the Work implementer). Machine gate taken from the
  PR-body static report (mkd-code-review --machine-only, 0 blocking, 1 suppressed);
  independent manual pass over the full diff below.
- Labels: operator:opencode, operator:night-issue-prs, model:muse-spark-1.3-contributor

## Scope

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7455
- Files (4): new `PSFleetDefinitionXmlGuard.java`, new
  `PSFleetDefinitionXmlGuardTest.java` (10 tests), product-docs
  `admin/definition-xml-dual-run.md` operator note, issue-7452 review

## Evidence check (C1–C3/C5)

- modules_built: [perc-packages] — present
- build_evidence: `mvnw clean install` BUILD SUCCESS, 416 tests / 0 failures
  (new gate 10/10); no new compiler warnings — present
- downstream_checked: none (new final utility + records; no final/sealed/public
  API changed, no reverse-dep rebuild) — acceptable
- product-docs checkbox: checked (existing page, stable `id` unchanged) — present
- C5: N/A (build-gate change; live proof not applicable; Surefire live-tree
  gate-clean test is the proof) — accepted
- Conclusion: evidence complete.

## Static gate (from PR body, sanitized)

Machine analysis: 1 finding (1 suppressed), 0 blocking bugs. Recommendation: approve.

Suppressed: `paths.hardcoded_sep` on
`PSFleetDefinitionXmlGuardTest.java:231` — adjudicated intentional (issue
#7452): the flagged text is a JSON *content* literal (`{"schemaVersion":...}`)
written via `Files.writeString`, with the file path joined via `Path.resolve`.
Verified in the diff: genuine false positive. Suppression comment carries the
rule id, issue cite, and reason on the lines immediately above the sink —
satisfies the suppression gate (short inline + recorded in the issue-7452
report + PR body section).

### Codex review

No actionable defects. Audited manifest count 77; all 10 tests passed under JDK 21.

## Independent pass (this review)

Diff read in full (574 lines). Verified:

- Guard composes the three per-kind G4 inventories (Widget + Page/Gadget
  ship-path) into one sorted combined report; manifest floor counts
  `component-package.json` whose kind dir is `pages/` or `widgets/` (same
  scope as the #7388 slot sweep; `perc.nav/slots` explicitly excluded and
  documented). Floor constant 77 with "do not lower without ADR" warning.
- `isGateClean` = zero XML AND floor met — cannot pass vacuously on a shrunk
  fleet; the floor-trip temp test proves it.
- Tests: live-tree gate-clean, waiver sets empty x3, red cases for
  Widget/Page/Gadget (staging + install layouts), floor-trip, floor-seeded
  clean tree, non-directory rejection. Exact-field-type usage throughout;
  `@TempDir` isolation; failure messages carry the report summary.
- Portability: all traversal via `Path`/`Files`; `Path.of("src",...)` varargs
  join; `Locale.ROOT` comparator; `System.lineSeparator()` in summary. No
  hardcoded separators in filesystem code (the one machine hit is the JSON
  literal above — FP).
- `main()` CLI uses `System.exit(2/1)` — documented operator entry, acceptable.
- `locatePackagesRoot` prefers module-cwd layout with `alt` fallback, null
  when absent; tests assert non-null with a clear message. No silent pass.
- Copyright headers: both new files carry 2026 Intersoft + Apache block. Correct.
- product-docs: existing page updated, no frontmatter change claimed; CI
  product-docs smoke passed.
- No secrets, no rule files.

Findings: no bugs. No suggestions. No nits worth recording.

Preexisting/complexity in touched files: none (new files + operator doc delta).
Residuals filed: none.

## Verdict

**LGTM — approve. May merge once checks are green.**

> Co-Authored by OpenCode 2.4.2 using muse-spark-1.3-contributor with agent night-issue-prs.
