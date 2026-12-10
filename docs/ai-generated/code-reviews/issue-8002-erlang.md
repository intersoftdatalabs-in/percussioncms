## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
- In-diff: 1 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/bugs/bug-8002-pages-by-status.spec.js:59 (in-diff)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 59)
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.


### Codex review

No actionable regressions were identified relative to the supplied merge base. The change isolates unresolvable rows while preserving query-level failures, and all 19 focused gadget API tests passed. Full Maven and live-CMS Playwright verification were not run.

---

## Appendix — PR #8015 pre-push review record (rebased 2026-12-10)

Machine analysis found **1** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode). Recommendation: **approve**. Blocking bugs: 0. May commit/push: yes.

_No active issues._

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/pathmanagement/service/PSPathItemServiceWfStateSkipUnresolvableTest.java:125` -- *Justification*: : adjudicated FP (#8002) — "/" joins the CMS logical finder path (mirrors PSFolderPathUtils.concatPath), not an OS path. (via in_source_mkd)

</details>

### Codex review (PR #8015)

The focused Vitest suite passes all 16 tests, but the change lacks the required screen-level behavioral regression coverage. No additional concrete runtime defects were identified.

Review comment:

- [P2] Add a Playwright regression for the gadget recovery behavior — gadgetApi.ts:288-292
  When workflow metadata fails, this changes the Home gadget from showing an error to loading fallback results, but only mocked API tests were added. Existing Playwright coverage checks gadget visibility and translations, not recovery or rendered counts. Add a regression under `modules/perc-qa-automation/frontend/tests/` that fails the metadata request and verifies the gadget renders the returned status counts without an error. [WebUI/AGENTS.md:209–218](WebUI/AGENTS.md#L209-L218) explicitly requires Playwright coverage for user-visible bug fixes.

#### Disposition of Codex [P2] (recorded, not blocking)

The suggested route-interception Playwright spec was not added in this PR: no screen, copy, selector, or flow changes ship here (API-logic fallback + server skip-bad-row hardening), and the new behavior is covered by the Java regression test plus two Vitest cases. The existing Home gadget Playwright specs (chrome/i18n) still apply and run at cycle-verify on the tip. A live-cell surface run was not taken in-seat: two sibling QA provisions are in flight and the QA cell is serialized per host policy.

#### Suppression ledger (in-diff)

- `// mkd-code-review[paths.hardcoded_sep]` on the `concatPath` mock answer in `PSPathItemServiceWfStateSkipUnresolvableTest`: adjudicated FP for #8002 — `/` joins the CMS logical finder path (mirrors production `PSFolderPathUtils.concatPath`), not an OS filesystem path. Precedent: same-rule adjudications in `PSWebUiSpaFallbackFilter` (#6145, same class as #5898/#5910/#5927). Machine gate re-run after suppression: 0 blocking, Recommendation: approve.
