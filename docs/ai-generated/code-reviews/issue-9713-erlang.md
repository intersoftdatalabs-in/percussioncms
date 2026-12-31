# Pre-push local code review — issue #9713

Branch: `fix/issue-9713-explorer-sort-pagesize-selectall` — head `d11bc18571`, base `origin/main`.

## Erlang static gate (mkd-code-review --machine-only, final head)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 14 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Codex review — round 1 (head `0b25c2f4b8`)

```text
View retry handling loses the page-1 reset after a failed sort or page-size change. The three focused result-control test files passed all 12 tests, but do not cover this failure path.

Review comment:

- [P2] Preserve the reset offset when retrying a failed view sort — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261231T060344Z/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx:3354-3357
  If a user is viewing page 2 or later and a sort or page-size change fails, `runSelectedView` retains the previous page's offset in `viewRun.startIndex`. `handleRetryView` then uses that retained offset with the newly selected sort/page size, rather than retrying the failed page-1 request. For example, changing the sort from offset 51 and clicking Retry requests offset 51 in the new ordering, skipping its first page. Track the attempted request offset separately from the retained rows' offset so Retry preserves the requested page-1 reset.
```

Round-1 P2 fixed in `850c534354` (track failed request offset as `retryStartIndex`; Retry re-issues page 1 with the new sort/page size).

## Codex review — round 2 (head `850c534354`)

```text
Failed view-control resets leave navigation using incompatible retained offsets and new criteria. The three focused result-control test files passed, and TypeScript checking passed.

Review comment:

- [P2] Disable retained-page navigation after a failed criteria reset — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261231T060344Z/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx:5529-5534
  If changing the view sort or page size fails, the retained rows keep their old `startIndex`, but these handlers use the newly selected page size and sort. For example, after displaying offset 51 at size 50, a failed change to size 100 leaves Next requesting offset 151 under the new criteria, skipping the initial results. Disable paging until the reset succeeds, or retain the successful request's criteria alongside its rows.
```

Round-2 P2 fixed in `d11bc18571` (disable Next/Previous while an error shows retained rows; restrict `handleViewPage` to ready runs).

## LLM review (agy / gemini-helium-low) — round 3 (head `d11bc18571`; codex usage-limited)

```text
no actionable regressions

Reviewed `git diff origin/main...HEAD` (3 commits on `fix/issue-9713-explorer-sort-pagesize-selectall`, 17 files changed, +1994/-27) per repo `AGENTS.md`:

- **Source changes** ([ContentExplorerShell.tsx](WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx), [SearchPanel.tsx](WebUI/src/main/ts/contentExplorer/SearchPanel.tsx), [ViewResultsPanel.tsx](WebUI/src/main/ts/contentExplorer/ViewResultsPanel.tsx), [resultSortControls.tsx](WebUI/src/main/ts/contentExplorer/resultSortControls.tsx), [viewSearchResultRows.tsx](WebUI/src/main/ts/contentExplorer/viewSearchResultRows.tsx), [messages.ts](WebUI/src/main/ts/contentExplorer/messages.ts)): Sort/page-size normalization, blank sort omitting `sortColumn`/`sortOrder`, retry using `retryStartIndex`, paging disabled when `viewRun.kind !== "ready"`, and select-all checkbox indeterminate/toggle handling are all sound.
- **Companions**: i18n keys in [CmsUi.tmx](modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx), product docs in [content-explorer.md](product-docs/8.2/admin/content-explorer.md), unit tests, and Playwright coverage (including updated selectors for the new select-all checkbox) are all present and aligned.
- **Portability / security**: No OS path/file I/O changes or security defects introduced.
```
