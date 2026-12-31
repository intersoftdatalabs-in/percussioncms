## Summary

Machine analysis found **1** finding(s), **1** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 9 analyzed
- In-diff: 1 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

request-changes

## Gate

- Blocking bugs: 1
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1343 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=1350 (max 20), cyclomatic=1266 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Adjudication notes (Work seat 13)

- **Erlang static gate (final round):** advisory gate reports `May commit/push: yes`. The single in-diff finding is `complexity.cognitive` on the pre-existing `AssemblyHost` mega-component (cognitive=1350 in the final round; the same metric read 1208 on `origin/main` lineage in the merged #9571/#9573 reports, which record it identically). Extracting the host is out of scope for this slice; slices' new logic lives in the pure `pageTemplateSwitch.ts` module and the separate dialog component. WebUI-wide complexity remains tracked upstream (#9385) — no duplicate residual filed.
- **Codex rounds 1–6:** each round's `[P2]` findings were real in-diff defects and were fixed with regression tests before re-review: cancel-during-load loader clear + fresh preview-location fetch (r1); menu-ID fallback removal, settled-overrides confirmation gate, lifecycle/schedule serialization (r2); source-unknown override warning, effect-owned preview outcome propagation, stale preview-error clear (r3); slot-canvas refresh leg with failure propagation (r4); identity-based preview resolution (no first-match on duplicate labels) + schedule-handler lock participation (r5); site-qualified folder reconstruction + stale-`templateid` patch after a failed fields reload (r6).
- **Codex round 7:** timed out at 900s with no stdout (`timeout_20m_codex_review`); the contracted `agy` (`gemini-helium-low`) fallback reviewed the final diff and reported no actionable regressions (below).

### Codex review (round 1 findings, fixed in-branch)

Cancellation can permanently disable template switching, and the post-switch preview refresh can reuse a revision-pinned URL. The two focused Vitest files pass, but do not cover these scenarios.

Full review comments:

- [P2] Clear the opening loader when cancelling the dialog — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261230T205404Z/WebUI/src/main/ts/assembly/AssemblyHost.tsx:7951-7956
  If the user cancels while the initial target-region request is pending, cancellation increments `pageTemplateSwitchGenRef` but never clears `pageTemplateSwitchLoading`. The opening handler's `finally` then considers itself stale and skips clearing that flag. Consequently, the Change page template button remains disabled even after the request settles, preventing another attempt until navigation or reload. Clear the opening loader on cancellation.

- [P2] Refresh the preview location even when its template ID is unchanged — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261230T205404Z/WebUI/src/main/ts/assembly/AssemblyHost.tsx:8119-8122
  When the persisted target has no matching preview-menu entry, or maps to the already-selected preview template, `setTemplateId` does not trigger the preview-loading effect. Bumping `previewReloadTick` only remounts the existing URL, which `AssemblyAdaptor.buildPreviewUrl` pins to `sys_revision`. If the template write advances the page revision, this reloads the old revision while the fields and overrides show the new state. Fetch a fresh preview location after the PUT regardless of whether the numeric preview template changes, as the revision-write refresh already does.

### LLM review (agy / gemini-helium-low, round 7 fallback after Codex timeout)

no actionable regressions

Reviewed `git diff origin/main...HEAD` (7 commits, 11 files changed: `+3184 / -15`) across production code, tests, i18n, and product docs:

- **Persisted switch logic & guards** ([pageTemplateSwitch.ts](WebUI/src/main/ts/assembly/pageTemplateSwitch.ts), [PageTemplateSwitchDialog.tsx](WebUI/src/main/ts/assembly/PageTemplateSwitchDialog.tsx), [AssemblyHost.tsx](WebUI/src/main/ts/assembly/AssemblyHost.tsx)): generation and lock refs properly guard async opens/warns/confirms and serialize against lifecycle and schedule writes; `sourceKnown: false` distinguishes unreadable overrides from empty overrides; site-qualified CMS folder path reconstruction uses logical separators (not OS paths); failed reload after a committed PUT patches local `templateid` to avoid silently reverting on a subsequent save; preview/canvas refresh outcomes propagate accurately.
- **Companions**: unit tests (`pageTemplateSwitch.test.ts`, `AssemblyHost.pageTemplateSwitch.test.tsx`), Playwright coverage (`assembly-editor-modes.spec.js`), 21-locale TMX segments and key test (`CmsUi.tmx`, `PSAssemblyPageTemplateSwitchKeysTmxTest.java`), and operator documentation ([active-assembly.md](product-docs/8.2/admin/active-assembly.md)) are all present.
- **Rule files**: none modified.
