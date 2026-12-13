<!--
Copyright (c) 2026 Intersoft Data Labs, Inc.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

See the License for the specific language governing permissions and
limitations under the License.
-->

# Pre-push local code review — issue #8111 (parent #4530)

Branch `fix/issue-8111-detail-sort-filter` vs `origin/main`.
Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (no Ollama; `--machine-only`) plus independent LLM review (`agy --mode plan`, read-only).

Review history on this branch: three earlier LLM rounds each raised real in-diff BLOCKs (operator-precedence `undefined` filter option; folder-switch stale-param fetch/double-fetch; vacuous page-1 assertions; unscoped lou backfill; `{chimen}` placeholder translation; missed export-csv Playwright mock; missing a11y gate on new empty states). All were fixed and re-reviewed; the final round below is clean (0 BLOCK).

## Static gate (mkd-code-review, machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 8 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review (agy / gemini-pro-orchestrator-neon)

**no actionable regressions** (0 `[BLOCK]` findings).

### Verification Summary
- **Server contract (`PSPathService` / `IPSListViewHelper`)**: Sort keys in [DetailList.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/DetailList.tsx#L238-L256) (`sys_title`, `sys_contenttypename`, `sys_contentlastmodifieddate`, `sys_workflow`), `sortOrder` (`asc`/`desc`), and `type`/`category` query params match `PSPathService.findChildren`, `PSDispatchingPathService.filterByCategoryAndType`, and `IPSListViewHelper`.
- **State & edge cases**: Folder switches clear `page`, `sort`, and `filter` without leaking previous server params or skipping fetches when only client-only state is active ([DetailList.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/DetailList.tsx#L1017-L1042)); both client-empty and server-empty filter states are handled with a clear path out; `visibleChildren` is wired consistently across rows, multi-select, drag-and-drop, keyboard navigation, and CSV export.
- **Companions & tests**:
  - All 203 `contentExplorer` Vitest suites (2,501 tests, including [DetailList.quickFilter.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/DetailList.quickFilter.test.tsx), [DetailList.sort.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/DetailList.sort.test.tsx), and [DetailList.csvExport.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/DetailList.csvExport.test.tsx)) pass.
  - Playwright companions ([explorer-detail-sort.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-qa-automation/frontend/tests/explorer-detail-sort.spec.js), [explorer-detail-export-csv.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-qa-automation/frontend/tests/explorer-detail-export-csv.spec.js)) and product docs ([content-explorer.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/product-docs/8.2/admin/content-explorer.md#L1245-L1266)) are updated in-diff.
  - [CmsUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx#L29621-L29654) parses as valid XML with no duplicate `tuid` entries, and the new test file carries the required 2026 Intersoft Data Labs Apache 2.0 header.

### Non-blocking notes
- `[NON-BLOCKING]` [CmsUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx#L29633-L29654): Includes 11 drag-and-drop/upload `tuid` entries unrelated to `#8111` (likely backfilled to satisfy TMX completeness checks); valid and non-duplicate, just slightly out-of-scope for the sort/filter slice.

## Disposition

- Static gate: 0 findings, 0 blocking bugs — PASS.
- LLM review: 0 `[BLOCK]` findings — PASS. The single `[NON-BLOCKING]` note (11 #8110 TMX keys) is intentional: it repairs the red `PSExplorerMessagesTmxParityTest` gate on `main` tracked by #8134, which this PR closes with parity-green evidence.
