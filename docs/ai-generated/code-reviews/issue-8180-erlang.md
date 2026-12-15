# Erlang review — #8180 System Def conditional stylesheets & redirects (CD-16)

## Static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 21 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed `git diff origin/main...HEAD` (commit `a51147ac08`, 21 files) against root [AGENTS.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/AGENTS.md) and the module `AGENTS.md` files (`rest/`, `projects/sitemanage/`, `WebUI/`).

**Verdict:** no actionable regressions (`[BLOCK]` findings: 0).

### Non-blocking notes

- **[NON-BLOCKING]** [SystemDefConditionalEditor.tsx:237-249](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/SystemDefConditionalEditor.tsx#L237-L249) — When multiple handlers have their **Conditionals** panels expanded at the same time (rendered sequentially below the handler table in [SystemDefPanel.tsx:1299-1315](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/SystemDefPanel.tsx#L1299-L1315) and [SystemDefPanel.tsx:1507-1523](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/SystemDefPanel.tsx#L1507-L1523)), `handlerName` is only used in input `aria-label`s rather than a visible panel heading, making it harder to tell which expanded panel belongs to which handler.
- **[NON-BLOCKING]** [SystemDefConditionalEditor.tsx:315-325](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/SystemDefConditionalEditor.tsx#L315-L325) — The clause operator field is a free-text `<input>` with client-side validation only checking non-empty (`conditionalsValid`); adding a `<datalist>` or `<select>` for the 14 supported `PSConditional` operators would prevent avoidable 400 round-trips on typos.

### Gate checklist verified
- **REST & Adaptor contract:** `null` vs `[]` semantics for `conditionals` are preserved cleanly on [SystemDefCommandHandlerStylesheet.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/main/java/com/percussion/rest/systemdef/SystemDefCommandHandlerStylesheet.java) and [SystemDefCommandHandlerRedirect.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/main/java/com/percussion/rest/systemdef/SystemDefCommandHandlerRedirect.java); validation in [SystemDefAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/SystemDefAdaptor.java) runs before acquiring the design lock and safely reuses unchanged conditionals verbatim.
- **Tests:** Behavioral unit tests cover `rest` ([SystemDefResourceTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/test/java/com/percussion/rest/systemdef/SystemDefResourceTest.java)), `sitemanage` ([SystemDefAdaptorTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/test/java/com/percussion/apibridge/SystemDefAdaptorTest.java)), WebUI API/component ([systemDefApi.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/test/ts/api/developer/systemDefApi.test.ts), [SystemDefPanel.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/test/ts/developer/SystemDefPanel.test.tsx)), and Playwright E2E ([developer-system-def-conditionals.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-qa-automation/frontend/tests/developer-system-def-conditionals.spec.js)).
- **Docs, headers, & portability:** `product-docs/8.2/` admin and REST docs updated with stable frontmatter `id`s; new files carry `Copyright (c) 2026 Intersoft Data Labs, Inc.`; no non-portable OS path/file I/O introduced.

### Pre-push fixes

- Earlier agy pass flagged two [BLOCK] findings (handler baseline matched by array index in SystemDefPanel; setConditionals(null) coercing null to empty) plus non-blocking notes; fixed and re-reviewed to no actionable regressions.
- Also guarded conditional redirect converter reuse for non-text first parameters before applying updates, consumed duplicate existing conditionals once, cleared values for nullary operators (IS NULL / IS NOT NULL), and added the matching adaptor/DTO tests and Playwright empty-panel guard.
