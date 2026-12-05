# Erlang review — PR #7447: fix(WebUI): name single-item Explorer takedown row (#7434)

- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md`)
- Mode: independent reviewer (not the Work implementer). Machine gate taken from the
  PR-body static report (mkd-code-review --machine-only, 0 findings); independent
  manual pass over the full diff below.
- Labels: operator:opencode, operator:night-issue-prs, model:muse-spark-1.3-contributor

## Scope

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7447
- Files (9): WebUI TakedownConfirmDialog.tsx + messages.ts + Vitest,
  CmsUi.tmx (en-us-only, 2 keys), explorer-takedown.spec.js, product-docs cell,
  issue-7434 review + 2 live-proof PNGs

## Evidence check (C1–C3/C5)

- modules_built: [WebUI, perc-i18n] — present
- build_evidence: perc-i18n BUILD SUCCESS (82 tests), WebUI BUILD SUCCESS
  (Java 84 + full Vitest 10409 passed), `tsc` implied clean; no new warnings — present
- downstream_checked: none (additive TMX + TSX copy; no signature/final change) — acceptable
- product-docs checkbox: checked (`product-docs/8.2/admin/content-explorer.md` Take Down
  cell documents named confirm + stay-published note) — present
- C5 live proof: H2 QA cell healthy before/after hot-deploy; surface specs 6 + 3 passed;
  zero JS console errors; server.log clean of takedown-caused errors (54 ERROR lines
  are the spec's own mocked-row artifact, documented); screenshots attached — present
- Conclusion: evidence complete.

## Static gate (from PR body, sanitized)

Machine analysis: 0 findings, 0 blocking bugs. Recommendation: approve.

### Codex review

No actionable regressions. Focused TakedownConfirmDialog suite 5/5 passed.

## Independent pass (this review)

Diff read in full. Verified:

- `singleLabel` guarded by `!multi && items.length > 0`; `{name}` substituted via
  split/join (no regex-injection surface) with `"item"` fallback when the label is empty.
- Linked section gate (`linkedPaths.length > 0`) untouched; the new stay-published
  note renders inside that gated block only — the new no-links unit case asserts
  both the linked list and the note are absent. Matches the acceptance bar.
- Legacy `window.confirm` fallback (`CONFIRM_TAKEDOWN` via `formatTakedownConfirmBody`)
  intentionally untouched and documented as out of scope.
- i18n: 2 new keys en-us-only per #7434 comment / #6996 nightly-refresh precedent;
  consistent with the established pattern, CI green.
- Change-class closure complete: component + messages + TMX + Vitest (named body,
  linked note, no-links case) + Playwright (named body, linked note, screenshot) +
  product-docs + review/proof artifacts.
- No path/file-IO, no secrets, no rule files.

Findings: no bugs. No suggestions. No nits worth recording.

Preexisting/complexity in touched files: none observed; open-residual dedupe shows
no issue naming these files. Residuals filed: none.

## Verdict

**LGTM — approve. May merge (checks green).**

> Co-Authored by OpenCode 2.4.2 using muse-spark-1.3-contributor with agent night-issue-prs.
