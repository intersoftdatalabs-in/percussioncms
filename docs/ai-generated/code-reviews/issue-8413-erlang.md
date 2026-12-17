# Erlang review — issue #8413

Playwright Journeys B/C/D alignment with tabbed detail chrome + Edit/Save/Cancel lock toolbar, and QA auth cell port auto-detection.

## Pre-push local code review

## Summary

Machine analysis found **7** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
- In-diff: 2 finding(s); preexisting: 5
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/unit/qa-cell-passwords-fail-loud.test.js:104 (preexisting)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 104)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

### Issue 2 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/unit/qa-cell-passwords-fail-loud.test.js:106 (preexisting)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 106)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

### Issue 3 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/unit/qa-cell-passwords-fail-loud.test.js:197 (in-diff)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 197)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

### Issue 4 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/helpers/resolve-cms-env.js:352 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `qaCmsContainerForCmsUrl` cognitive=18 (max 15), cyclomatic=14 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `modules/perc-qa-automation/frontend/tests/helpers/auth.js:615` -- *Justification*: : adjudicated false positive (issue #5946) — runtime credential parameter from env, never a literal secret. (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-qa-automation/frontend/tests/helpers/auth.js:652` -- *Justification*: : adjudicated false positive (issue #5946) — runtime credential parameter from env, never a literal secret. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/helpers/auth.js:489` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #5946) — best-effort listbox dismiss; rejection means already closed. (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

No `[BLOCK]` findings — **no actionable regressions**.

### Minor `[NON-BLOCKING]` notes

- `[NON-BLOCKING]` [auth.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/modules/perc-qa-automation/frontend/tests/helpers/auth.js#L223-L227): The JSDoc comment on `loadQaCellPasswords()` still describes the fallback order as going straight from `PERC_QA_CELL_SUFFIX` to the legacy `perc-matrix-cms-h2` default, without mentioning the new `TEST_CMS_URL` port-matching step (`detectQaCmsCellForCurrentUrl()`).
- `[NON-BLOCKING]` [developer-create-wizard-journeys-bcd.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/modules/perc-qa-automation/frontend/tests/developer-create-wizard-journeys-bcd.spec.js#L786-L787): `expect(await slotBoxes.count()).toBeGreaterThan(0)` is a non-retrying snapshot check (matching the previous `tbody tr` assertion it replaced); `await expect(slotBoxes.first()).toBeVisible()` would be more resilient if slot checkboxes ever render asynchronously after `developer-tpl-slots-table`.

### Verification performed
- Verified all updated `data-testid` selectors (`developer-ct-lock-{icon,edit,save}`, `developer-tpl-lock-{icon,edit,save}`, `developer-tpl-tab-{content-types,slots}`, `developer-tpl-slot-check-*`, `developer-ct-tab-field-config`) against `WebUI/src/main/ts/developer/`.
- Verified `execFileSync` usage, `\r?\n` line splitting, and `windowsHide: true` for cross-platform safety and preserved `#7665` explicit-container fail-loud semantics.
- Ran `npm run test:unit` in `modules/perc-qa-automation/frontend` while commit `b1b10282cc` was checked out: **838/838 passing** (including the new tests in [qa-cell-container.test.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/modules/perc-qa-automation/frontend/tests/unit/qa-cell-container.test.js) and [qa-cell-passwords-fail-loud.test.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/modules/perc-qa-automation/frontend/tests/unit/qa-cell-passwords-fail-loud.test.js)).

> Co-Authored by OpenCode 2.5.1 using deepseek-v4.1-flash with agent night-issue-prs.
