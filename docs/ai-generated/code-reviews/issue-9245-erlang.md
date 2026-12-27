# Issue #9245 — Pre-push local code review (Erlang static gate + Codex LLM review)

## Static gate — mkd-code-review (machine-only, advisory)

## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 11 analyzed
- In-diff: 1 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/design/PageTemplateLayoutEditor.tsx:739 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `handleRegionKeyDown` cognitive=28 (max 20), cyclomatic=27 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/design/pageTemplateLayoutModel.ts:280 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `attributeValue` cognitive=40 (max 20), cyclomatic=23 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.


### Codex review (final round 6, `codex review --base origin/main`, reasoning medium)

The resize controls can report widths that differ from published rendering for legacy inline widths and floated token-less regions. The three focused Vitest files passed all 82 tests, but these cases are not covered.

Full review comments:

- [P2] Check inline width overrides before treating a resize as a no-op — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261227T064038Z/WebUI/src/main/ts/design/pageTemplateLayoutModel.ts:509-512
  For legacy markup such as `class="hspan_12" style="width:80px"`, resizing to 12 returns the original region without removing the overriding inline width. The canvas and keyboard handlers also suppress this request, so pressing End leaves an 80px published region while reporting 12 columns. Only skip the edit when both the span and the effective width already match; apply the same condition in the UI guards.

- [P2] Distinguish automatic width from full width for floated regions — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261227T064038Z/WebUI/src/main/ts/design/pageTemplateLayoutModel.ts:480-487
  For a region inside a horizontal split, removing its span and inline width does not make it full width: the shipped `.perc-horizontal > .perc-region { float: left }` rule makes an auto-width region shrink to fit its contents. Choosing “Full width (no span)” can therefore collapse a published region while the slider reports 12 columns. Either enforce full-width rendering for this option or present the token-less state as automatic width rather than equating it with 12 columns.


### Review rounds log

- Round 1 (4x [P2]): rendered widths missing for most spans in default theme;
  drag increments measured against full width instead of rendered box;
  span regex matched outside the class attribute; "Full width (no span)"
  select option was a no-op. Fixes: commits f407c5f916 (drag scaling,
  class-scoped tokens, full-width reset) + residual #9287 for theme widths.
- Round 2 ([P1] theme widths escalated; [P2] data-class matcher): theme.css
  now defines hspan_1..hspan_12 in all four blocks (#9287 closed as
  implemented there); quote-aware attribute scanner. Commit 326b6853cb.
- Round 3 (2x [P2]): `>` inside quoted values truncated tag-end search;
  unquoted class values broken by appending tokens. Commit 9f43b0c72a.
- Round 4 (2x [P2]): inline `width:` overrode span class on resize;
  nested preview percentages compounded. Commit 625092e6a7.
- Round 5 (2x [P2]): full-width reset left inline width; nested drag
  preview rescaled at drag start. Commit 7fe318462e (pixel-tracked previews).
- Round 6 (2x [P2], above): same-span resize skips inline-width cleanup;
  floated token-less regions shrink-to-fit instead of full width.
  Deferred at host converge instruction (Erlang 0-blocking x6 rounds);
  filed as residual #9290. Phase 10 Erlang re-review remains the
  independent gate.
- Static Erlang (`mkd-code-review --machine-only`): approve, 0 blocking
  bugs in every round; two non-blocking complexity suggestions
  (preexisting handleRegionKeyDown; in-diff attributeValue scanner).
