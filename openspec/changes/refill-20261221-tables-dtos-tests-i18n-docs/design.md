# Design: OpenSpec Backlog Refill (`2026-12-21`, Batch 2)

Each slice is scoped as a self-contained vertical PR with exact `file:line` targets on `origin/main` @ `fa185706d8`, matching unit/integration/Playwright verification commands, and explicit `product-docs` expectations.

## Slice Grouping & Rationale

| Theme | Issues | Epic | Primary Modules | Verification Layer |
|---|---|---|---|---|
| `UI-TABLE-01` Publishing residual | `#8821` | `#4530` | `WebUI`, `modules/perc-qa-automation` | Vitest + `publishing*` Playwright on H2 |
| Developer `DesignGap[]` client DTO alignment | `#8822` | `#1690` | `WebUI` | `git grep` + `WebUI` Maven/Vitest |
| Hardcoded `aria-label`/`placeholder` i18n | `#8823`, `#8824` | `#4530`, `#1690` | `WebUI`, `modules/perc-i18n` | `perc-i18n` clean install + Vitest |
| WebUI Vitest gap closure (36 components) | `#8825`–`#8828` | `#4530` | `WebUI` | `WebUI` Maven/Vitest |
| Playwright depth & `test.skip` hygiene | `#8829` | `#4530` | `modules/perc-qa-automation` | Targeted Playwright specs on H2 |
| Product docs & tracker hygiene | `#8830`, `#8831` | `#4530`, `#1690` | `product-docs/8.2/`, `docs/`, `specs/` | `scripts/ci-smoke-product-docs.sh` |
| `CmsUi.tmx` 21-locale non-en backfill | `#8832`, `#8833` | `#4530` | `modules/perc-i18n` | `perc-i18n` clean install + parity tests |

## Key Design Decisions

1. **Follow `#8652` contract for `#8822`:** Reuse the exact `{ code, message }` `DesignGap` type already adopted by all 20 backend DTOs in `rest/src/main/` rather than introducing any adapter layer.
2. **Distinguish prose from technical syntax in `#8823`/`#8824`:** `aria-label` strings and prose placeholders (`"Enter fully-qualified class name"`, `"Site, server, job, status"`) MUST move to TMX; syntax examples (`Java/global/...`, git URL, `_config.yaml`, `qty > 5`, `admin@example.com`, `AUTH`, `section-1`) may stay literal if explicitly documented as non-translatable technical examples.
3. **Chunked Vitest closure (`#8825`–`#8828`):** Split the 36 untested `*Dialog/*Panel/*Editor.tsx` components by UI area (`design/` 8, `editor/` 8, `publishing/` 11, `contentExplorer/` 7 + `workflowAdmin/` 2) so each PR stays reviewable and easy to verify. `admin/` and `developer/` are already at 100% exact-file coverage.
4. **Ship-matrix TMX completeness (`#8832`, `#8833`):** Every backfilled namespace includes all 21 ship-matrix non-en locales (`ar, bn, de, es, fr, he, hi, it, ja-jp, lou, nb, nl, pl, pt, ru, sv, te, tr, uk, zh-cn, zh-tw`) and a new/extended parity test following `PSExplorerBatchHelperKeysTmxTest.java:69-72`.
5. **No production edits in this refill draft:** Only OpenSpec planning/audit Markdown is drafted; implementation happens in per-issue PRs.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
