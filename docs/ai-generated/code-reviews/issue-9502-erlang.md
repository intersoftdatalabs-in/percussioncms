# Erlang review — issue #9502 (EditorHost translations onCreated guard)

Branch: `fix/issue-9502-editorhost-translations-oncreated-unguarded` vs `origin/main`.

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review

The focused Vitest suite passes all six tests, and no production-code regression was identified. However, the change lacks the explicitly required Playwright regression coverage for its user-visible navigation behavior.

Review comment:

- [P2] Add Playwright coverage for the changed translation navigation — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261229T101922Z/WebUI/src/test/ts/editor/EditorHostTranslations.test.tsx:210-210
  This changes product-screen navigation when a translation create completes after leaving the editor or switching items, but adds only mocked Vitest coverage. [WebUI/AGENTS.md:213–220](WebUI/AGENTS.md#L213-L220) explicitly requires Playwright coverage for navigation changes and user-visible bug fixes. Add a regression spec under `modules/perc-qa-automation/frontend/tests/` that delays the create response, navigates away or switches items, then verifies that completion neither redirects nor prompts to discard the current draft.

**Disposition:** the single Codex [P2] (Playwright coverage for the navigation change) is addressed — `modules/perc-qa-automation/frontend/tests/editor-host-translations-late-create.spec.js` holds the create POST at the route layer, switches items, dirties the new draft, and asserts no navigation/prompt; surface run PASS on an isolated H2 cell (--cell-suffix 9502, qa-health healthy, zero console errors, zero server.log ERROR/FATAL). No [P0]/[P1] findings; static gate approve/0 findings on the final diff.
