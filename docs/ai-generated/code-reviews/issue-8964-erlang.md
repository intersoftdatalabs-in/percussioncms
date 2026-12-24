# Erlang review — fix/issue-8964-region-dnd-widget-palette (#8964)

**Date:** 2026-12-24  
**Scope:** Spec 998 Phase 2 (T007–T008) — CM1 page-template layout region
drag-and-drop canvas, region-tree keyboard equivalents, searchable widget
palette, and contextual widget properties drawer (`WebUI/src/main/ts/design/`,
`WebUI/src/test/ts/design/`, Playwright surface spec, product docs, Spec 998
tasks).  
**Memory patterns hit:** missing behavioral tests; duplicate-name validation
consistency; drag payload validation; cross-platform paths (N/A — TS UI only).

## Static gate (mkd-code-review --machine-only)

```markdown
## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 15 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._
```

## LLM review

### Codex review

LLM review (codex/agy): codex unavailable (`You've hit your usage limit` —
reported by `codex review --base origin/main`); fell back to `agy`.

### LLM review (agy / gemini-helium-low)

```text
no actionable regressions

Reviewed `git diff origin/main...HEAD` (commit `b31952e618`, 15 files, `+3374 / -16`) against repo AGENTS.md:

- Model & validation (WebUI/src/main/ts/design/pageTemplateLayoutModel.ts): Immutable region/widget mutation helpers and two-pass duplicate widget name counting (flagging all duplicates).
- Drag-and-drop & UI (WebUI/src/main/ts/design/layoutDragDrop.ts, LayoutCanvas.tsx, WidgetPalette.tsx, WidgetPropertiesDrawer.tsx, PageTemplateLayoutEditor.tsx): Scoped custom MIME payloads with strict runtime validation, keyboard equivalents for all canvas mutations, stale-selection cleanup on mutation, and read-only disabling. No XSS sinks or OS path-portability issues.
- Companions: Behavioral Vitest suites added across all 5 design test files, Playwright E2E spec extended, and product-docs/8.2/admin/design-templates.md updated for product docs.
```

## Gate

| Check | Result |
|-------|--------|
| Static findings (in-diff) | 0 |
| Blocking bugs | 0 |
| Behavioral unit tests | Vitest 49/49 affected (5 files); design dir 256/256 (28 files) |
| LLM review | Codex unavailable (usage limit); agy: no actionable regressions |
| Cross-platform paths | N/A (browser/TS only; no filesystem path joins added) |
| May commit/push | **yes** |

## Test evidence

- `cd WebUI/src/main/frontend && npx vitest run ../../test/ts/design/{PageTemplateLayoutEditor.test.tsx,pageTemplateLayoutModel.test.ts,layoutDragDrop.test.ts,WidgetPalette.test.tsx,WidgetPropertiesDrawer.test.tsx}` → Test Files 5 passed, Tests 49 passed
- `cd WebUI/src/main/frontend && npx vitest run ../../test/ts/design` → Test Files 28 passed, Tests 256 passed
- `cd WebUI/src/main/frontend && node ./node_modules/typescript7/bin/tsc --noEmit` → exit 0
- `cd WebUI && ../mvnw clean process-resources` (JDK 25) → BUILD SUCCESS
- C5 Tier L: qa-up H2 cell healthy (HTTP 200), qa-deploy-webui, detached StopJetty/StartJetty, qa-health 200, surface Playwright `tests/design-page-template-layout.spec.js` → 2 passed; zero JS console errors; zero `server.log` ERROR/FATAL.
