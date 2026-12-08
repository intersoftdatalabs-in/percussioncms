# Erlang review — PR #7882

Status: LGTM (approve)

Stamps: operator opencode / night-issue-prs, model:muse-spark-1.3-contributor, tool OpenCode 2.4.3.
Persona: erlang 0.1.1. Engine: mkd-code-review 0.6.0.
Mode: independent reviewer (did not author the change; no fixes implemented in this turn).

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD (pr-7882, `fix/issue-7873-tiptap-rich-text-not-loading`)
- Files: 7 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion (preexisting, out of scope)

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ContentTypeAdaptor.java:6038 (preexisting)
- Rule: `complexity.cognitive` (arborist-metrics)
- Description: Function `walkDisplayMapper` cognitive=27 (max 15), cyclomatic=12 (max 15)
- Disposition: not touched by this slice; filed as residual #7885 (p8 tech-debt).
  Does not block.

## Manual review (Erlang, independent)

Diff read in full. Change class: shared rich-text gap-fill (issue #7873, p1) —
sitemanage GET-detail control/label backfill + 1-line WebUI control mapping +
Java + Vitest + Playwright companions.

- Root cause and fix are coherent: parent display mapper carries
  access-key-only `PSUISet` rows for shared/system fields; the gap-fill pulls
  control/label/params from the owning shared-group or system definition.
  Codex P2 from the seat's pre-review (unrestricted shared-group lookup) was
  implemented before this review: lookup is restricted to the type's included
  groups (`findIncludedSharedGroup`), with a dedicated regression test
  (`detail_prefersIncludedGroupWhenExcludedGroupDefinesSameField`).
- Safety properties verified by reading: lazy (definitions loaded only when a
  gap row exists, proven by `detail_leavesLocalRowsUntouchedWithoutLoadingSharedDef`);
  best-effort (load failure warns, parent values stand); gated on
  `controlsResolved` (no behavior change when the parent mapper is absent);
  null-guarded inputs throughout. `getSharedFieldName(...)[0]` cannot
  underflow: `String.split` never returns an empty array and blank names are
  rejected in `gapMappingFor`. Case handling: group-name match is
  case-insensitive; field match delegates to the production
  `findFieldByName`, same contract as the legacy merge path.
- WebUI line (`ewebedit` → html) matches the legacy control named in the
  issue; covered by `controlKinds.test.ts`.
- Change-class closure complete: sitemanage full module suite (378/0/0),
  WebUI full Vitest (10908), new SharedControlGapTest (3 tests on real
  FastForward mapper shapes), stub fidelity fix in IncludeFieldTest
  (system mappings carry controls, as production does), route-mocked
  Playwright spec landed (`node --check` clean).
- C1 satisfied at full-suite level (required here: adaptor surface touched).
  Product-docs: N/A with reason (bug fix restoring documented behavior).
  Copyright: no new-source header issues. No path/file I/O, no secrets.

### C5 tier adjudication (strict)

This is a TS+Java UI slice, so live proof was the requirement IF a cell was
provisable. The seat documented two genuine attempts, not a skip: `qa-health`
probe timeout (900s, empty `docker ps`), `qa-up` refused at preflight
(missing WARs in lane-a), isolated-m2 retry still refused at
`matrix-install-smoke` (stale sitemanage vs empty SNAPSHOT chain — a
from-scratch world build while a sibling seat ran cells on the same host).
No warm cell existed to reuse (sibling cells were self-provisioned with
suffixes, serialized). Adjudication: live proof was **attempted and
infra-blocked, not skipped** — not a wrong-tier BLOCK. Sanctioned fallback
applied per WebUI AGENTS.md (spec landed unrun with explicit disclosure for
CI/dev). The riskier half (Java) is covered by full-suite green on real
mapper shapes. Requirement carried forward: cycle-verify MUST run
`tests/bugs/bug-7873-shared-rich-text.spec.js` live on the integration tip
(recorded in scratch/erlang-review.json for the host).

## Residuals

- #7885 (p8, complexity.cognitive `walkDisplayMapper`, preexisting in touched file)

### Codex review

Codex verdict (recorded 2026-12-08, `codex review --base origin/main`):

> No actionable regressions were identified in the changes. Static review and
> JavaScript syntax checks passed; Maven and live-CMS tests were not run.

Zero in-diff [P0]/[P1]. Dual-model leg satisfied (Erlang LGTM + Codex clean).

## Verdict

LGTM. Checks green (no red; BLOCKED state is REVIEW_REQUIRED only, satisfied by
this review). No `blocked` label, no open review threads. Merged via squash.
`Fixes #7873` close claim is supported: shared rich-text controls resolve,
legacy `sys_eWebEditPro` maps to TipTap, control params reach the client.
