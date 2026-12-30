# Erlang review: #9167 PageAdaptor.createNewPage extraction slice

**Status: cli-unavailable, manual review**
**Date:** 2026-12-30
**Scope:** Uncommitted changes vs `origin/main` (`88a382bd9e`) in worktree
`.kilo/worktrees/9167-create-page`, branch `refactor/9167-create-new-page`
**Base:** `origin/main` @ `88a382bd9e`
**Tooling:** `mkd-code-review` CLI absent on host (`where mkd-code-review` → not
found; canonical persona install under `~/.agents/skills/erlang/` also absent,
only the in-repo pointer stub at
`modules/ai-shared-develop/src/main/resources/agents/erlang-code-review.md`
was readable). Manual review per precedent reports in this directory. No
Ollama used or started. Builds/tests were **not** re-run by the reviewer
(focused tests `PageAdaptorLayoutStyleOverridesTest` +
`PageAdaptorWidgetAssetsTest` were running in background under the
implementer); note the compile blockers below mean that run cannot go green
until they are fixed.

## Recommendation

**BLOCK** — do not commit/push until the three compile-blocking findings are
fixed and the focused tests are re-run green. The refactor's semantics are
otherwise verbatim-equivalent (see verification table); all three blockers are
mechanical one-line fixes for `erlang-fix`.

## Gate

- Bugs (in-diff): **3 compile-blocking** — 1 undeclared variable, 2 wrong
  `throws` clauses (checked exception thrown but not declared)
- Missing behavioral tests: n/a to verdict — pure extraction slice, existing
  focused tests named above are the behavioral evidence; they must be re-run
  after the compile fixes (they cannot pass against the current tree)
- Non-portable path/file I/O: none (no path code touched)
- Cognitive complexity (manual estimate, CLI unavailable): parent
  `createNewPage` is now a linear call sequence; each helper is small
  (largest, `applyCalendarAndPageFields`, is a flat branch list). The
  `cognitive=59 (max 20)` finding on the original method is credibly
  discharged structurally; exact tool score unverified (CLI absent).

## Blocking findings

All in `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java`
(line numbers are the new/worktree file).

### B1 — Undeclared variable `currentState` at the setWorkflowState call (compile error)

- **Where:** `PageAdaptor.java:1214` —
  `currentState = setWorkflowState(page.getId(), endState, new ArrayList<>());`
- **Why it blocks:** the only declaration of `currentState` in the original
  `createNewPage` (orig `PageAdaptor.java:1143`) moved into
  `resolveEndState` (`PageAdaptor.java:1225`, local to that helper). The
  parent method no longer declares it, and there is no `currentState` field
  on `PageAdaptor` or its superclass `SiteManageAdaptorBase` (verified by
  grep over both files). Java: `cannot find symbol: variable currentState`.
- **Fix direction (erlang-fix):** preserve the original dead assignment by
  declaring the local in the parent, e.g.
  `String currentState = setWorkflowState(...)` at `:1214` (result was
  unused after this call in the original too — dead assignment preserved
  verbatim is the lowest-risk option), or drop the assignment and keep the
  bare call if the implementer explicitly accepts removing the dead store.

### B2 — `forceCheckoutForUpdate` throws-clause mismatch (compile error)

- **Where:** `PageAdaptor.java:1243-1244` declares
  `throws PSDataServiceException`, but `:1249` throws
  `new BackendException(e.getMessage(), e)`.
- **Why it blocks:** `BackendException extends PSException extends Exception`
  (`rest/.../errors/BackendException.java:25`,
  `modules/utils/.../error/PSException.java:74`), while
  `PSDataServiceException extends Exception` directly
  (`modules/utils/.../PSDataServiceException.java:22`) — siblings, neither
  covers the other. Checked `BackendException` is unreported →
  compile error. (Contrast `saveCreatedPage` at `:1333`, which correctly
  declares `throws BackendException`.)
- **Fix direction:** declare `throws BackendException` (parent
  `createNewPage` already declares both at `:1133-1134`, so no caller change
  needed).

### B3 — `checkInAfterCreate` throws-clause mismatch (compile error)

- **Where:** `PageAdaptor.java:1405` declares
  `throws PSDataServiceException`, but `:1410` throws `BackendException`
  (same sibling-hierarchy problem as B2).
- **Fix direction:** declare `throws BackendException`, as in B2.

## Extraction-by-extraction verification (vs origin/main original)

Original line refs are `origin/main:...PageAdaptor.java`; new refs are the
worktree file. Each extraction was diffed statement-by-statement.

| # | Extraction | New | Original | Verdict |
|---|-----------|-----|----------|---------|
| 1 | `resolveEndState(toPage,newPage,page)` | `:1223-1237` | `:1141-1155` | ✅ Equivalent: `Draft` default, `!newPage` → `getWorkflowState(page)`, submitted state wins iff `StringUtils.isNotEmpty`, `wfInfo == null` ternary preserved (`:1231-1232`). Side effect: removed parent's `currentState` local → B1. |
| 2 | `forceCheckoutForUpdate(page,newPage)` | `:1243-1252` | `:1157-1163` | ⚠️ Body verbatim incl. `!newPage && !isCheckedOutToCurrentUser` short-circuit and catch→`BackendException(e.getMessage(), e)`; **throws clause wrong → B2**. |
| 3 | `applyCodeInfo(page,toPage)` static | `:1255-1271` | `:1174-1188` | ✅ Verbatim: code null guard + per-field null guards. Correctly static (params only). Parent call order preserved (`:1155`, after new-page defaults). |
| 4 | `applySeoInfo(page,toPage)` static | `:1274-1294` | `:1190-1208` | ✅ Verbatim: seo null guard, metaDescription/browserTitle guards, noindex always set when seo present (`(hideSearch != null && hideSearch) ? "true" : "false"`, `:1287`), tags guard. Correctly static. |
| 5 | `resolveTemplateId(page,toPage)` | `:1300-1318` | `:1218-1236` | ✅ Equivalent: name non-null && !isEmpty → `findUserTemplateIdByName` + `idMapper.getString` + `page.setTemplateId` + return (`:1309`); else existing id, empty → `RuntimeException("templateName is required")` verbatim. `throws PSDataServiceException` is correct here: `PSValidationException` and `DataServiceLoadException` both extend `PSDataServiceException`. Parent still loads template after (`:1170`), same order as original. |
| 6 | `snapshotPreChangeAssetWidgets(...)` | `:1324-1330` | `:1254-1257` | ✅ Ternary verbatim (`!newPage && body != null && !body.isEmpty ? getUsedPageAssets : null`), called at same position (`:1186-1187`, before `updateRegionInfo` at `:1188`); big #9370/#9506 comment left in parent (`:1176-1185`) unchanged. Nit: declared `throws PSDataServiceException` is unnecessary (`getUsedPageAssets` declares no checked exceptions) but legal — non-blocking. |
| 7 | `saveCreatedPage(page)` | `:1333-1339` | `:1259-1263` | ✅ Equivalent: try `return pageService.save(page)`, catch `PSDataServiceException` → `BackendException(e.getMessage(), e)` verbatim; correctly declares `throws BackendException`. Parent reassigns `page = saveCreatedPage(page)` (`:1189`) as original. |
| 8 | `applyCalendarAndPageFields(toPage,page)` | `:1346-1402` | `:1286-1340` | ✅ Verbatim incl. find-catch wrap, calendar puts (**quirk preserved**: `page_start_date` formatted from `getEndDate()` at `:1364`, documented in javadoc), override-post-date / categories / summary branches, `isUpdated` save-catch + page-change event. Correctly declares `throws BackendException` only. |
| 9 | `checkInAfterCreate(page)` | `:1405-1413` | `:1344-1350` | ⚠️ Body verbatim: `isCheckedOutToCurrentUser` guard outside the try, catch→`BackendException`; **throws clause wrong → B3**. |

### Parent-body items verified still present, in original order

- New-page/title defaults (`:1150-1153`) ✅
- `folderUrl` construction (`:1146-1147`, after force-checkout, before
  defaults — same relative position as original `:1165-1166`; the local is
  unused in this method in both versions, preexisting) ✅
- `displayName → linkTitle` applied **twice** as in the original: before
  name set (`:1159-1161`, orig `:1210-1212`) **and** after template load
  (`:1172-1174`, orig `:1240-1242`) ✅ both remain
- Name set (`:1163-1165`) ✅; template load (`:1170`, `template = null`
  declaration retained at `:1167`) ✅
- `updateRegionInfo` (`:1188`), `syncRelocatedWidgetRelationshipNames`
  (`:1190`) ✅
- Bookmarked/recent blocks (`:1192-1198`) verbatim ✅ (see preexisting note)
- Asset-info snapshot dispatch (`:1206-1210`) + #9506 comment (`:1202-1205`) ✅
- `setWorkflowState(page.getId(), endState, new ArrayList<>())` call
  (`:1214`) — expression identical; assignment target undeclared → B1 ⚠️
- Method signature unchanged `throws BackendException, PSDataServiceException`
  (`:1133-1134`) ✅ — so B2/B3 fixes need no caller changes

## Preexisting quirks (preserved verbatim — NOT introduced by this slice, do not block)

- `PageAdaptor.java:1196-1198` — recent-users block guard second operand and
  argument read `getBookmarkedUsers()` instead of `getRecentUsers()`
  (identical to original `:1270-1272`). Preexisting; noted per review brief.
  (Latent NPE if `bookmarkedUsers == null && recentUsers != null` — also
  preexisting.)
- `PageAdaptor.java:1364` — `page_start_date` formatted from
  `calInfo.getEndDate()` (identical to original `:1303`). Preexisting quirk,
  intentionally preserved and now documented in the helper javadoc.
- Dead locals in parent: unused `folderUrl` (`:1146`), `template = null`
  before reassignment (`:1167`), dead `currentState` store (`:1214`, once
  B1 is fixed by re-declaring). All preexisting.

## Other gate checks

- Cross-platform paths: no file/path code in diff — clean.
- Copyright headers: no new files; existing header untouched — clean.
- New suppressions (`mkd-code-review[...]` / `codeql[...]`): none added — clean.
- Scope: diff touches only the one named file (136 insertions, 74 deletions);
  no signature/API changes, no new collaborators — no Spring-wiring or
  change-class-companion risk from the extractions themselves.
- Tests: pure-extraction slice; no new tests required **if** semantics stay
  verbatim, but the named focused tests must be re-run green after B1–B3 are
  fixed before commit (current tree does not compile, so no test evidence
  can exist for this exact tree).

## Residuals

No machine findings were produced (CLI absent), so no `(module, rule)`
residual batching applies to this manual pass. The two preexisting quirks
above are recorded here for the host; filing them as tech-debt residuals is
the host's call at PR stage — they are out of scope for this slice and must
not be "fixed" inside it.

## Verdict

**BLOCK** — fix B1 (`PageAdaptor.java:1214`), B2 (`:1243-1249`), B3
(`:1405-1410`), re-run `PageAdaptorLayoutStyleOverridesTest` +
`PageAdaptorWidgetAssetsTest`, then re-review (expected fast-path: diff of
the fix commit only). Everything else in the extraction is
semantics-preserving and ready.

---

## Re-review (delta only, 2026-12-30) — B1–B3 fixes

**Updated gate verdict: APPROVE (LGTM)** on the static/manual gate, pending
only the implementer's in-flight reactor/focused-test rerun going green
(reviewer ran no builds, per brief; the prior background run compiled the
pre-fix tree and proves nothing either way).

Line numbers below are the current worktree file
(`projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java`).

### B1 — resolved ✅

`PageAdaptor.java:1214` now reads
`String currentState = setWorkflowState(page.getId(), endState, new ArrayList<>());`
— the local declaration is restored in the parent, preserving the original
dead assignment/call verbatim. No scope conflict: `resolveEndState`'s own
`currentState` (`:1225`) is a separate method-local.

### B2/B3 — resolved ✅ (superset fix verified correct)

- `forceCheckoutForUpdate` (`:1243-1244`) and `checkInAfterCreate`
  (`:1405-1406`) now declare `throws BackendException, PSDataServiceException`.
- The implementer's rationale is **correct and better than this review's
  original BackendException-only suggestion**: both helpers call
  `wfHelper.isCheckedOutToCurrentUser(String)`, which declares
  `throws PSValidationException`
  (`projects/sitemanage/.../itemmanagement/service/IPSWorkflowHelper.java:143`),
  and `PSValidationException extends PSDataServiceException`. The superset
  clause covers the guard call **and** the `BackendException` thrown in the
  catch (`:1249` / `:1410`). Parent `createNewPage` already declares both
  types (`:1134`), so call sites (`:1144`, `:1216`) compile unchanged.

### Full checked-exception audit of all helpers (static, no build)

| Helper | Declared | Checked exceptions reachable | Verdict |
|--------|----------|------------------------------|---------|
| `resolveEndState` (`:1223`) | none | `getTransitions(String)` declares none (`IPSItemWorkflowService.java:115`); DTO getters/`StringUtils` unchecked | ✅ |
| `forceCheckoutForUpdate` (`:1243`) | `BackendException, PSDataServiceException` | guard `PSValidationException` ≤ `PSDataServiceException` ✅; `forceCheckOut`'s `PSItemWorkflowServiceException` caught ✅; thrown `BackendException` ✅ | ✅ |
| `applyCodeInfo` (`:1255`) / `applySeoInfo` (`:1274`) | none (static) | plain DTO getters + `PSPage` setters only | ✅ |
| `resolveTemplateId` (`:1300`) | `PSDataServiceException` | `findUserTemplateIdByName` throws `PSValidationException` + `DataServiceLoadException`, both ≤ `PSDataServiceException` ✅; `idMapper.getString` declares none | ✅ |
| `snapshotPreChangeAssetWidgets` (`:1324`) | `PSDataServiceException` | `getUsedPageAssets` declares none — declared superset is legal/harmless (preexisting nit, non-blocking) | ✅ |
| `saveCreatedPage` (`:1333`) | `BackendException` | `pageService.save` throws `PSDataServiceException` (`IPSPageService.java:45`), caught locally ✅ | ✅ |
| `applyCalendarAndPageFields` (`:1346`) | `BackendException` | `contentItemDao.find`/`save` throw `PSDataServiceException`, both caught locally ✅; `PSPageChangeHandler.pageChanged` declares none (`PSPageChangeHandler.java:116`) ✅ | ✅ |
| `checkInAfterCreate` (`:1405`) | `BackendException, PSDataServiceException` | as B2 ✅ | ✅ |

Every helper's declared set is a subset of the parent's
`throws BackendException, PSDataServiceException` (`:1134`), so all parent
call sites (`:1142`, `:1144`, `:1155`, `:1157`, `:1168`, `:1187`, `:1189`,
`:1212`, `:1216`) are covered. No other undeclared-variable or uncovered
checked-exception issues found in the new helpers.

### Behavior delta

None. The fix is declaration-only: a restored local declaration (the exact
original dead store) and widened `throws` clauses (zero runtime effect —
the same exceptions propagated from the original inline code under the
parent's identical clause). No statement, order, or expression changed.

### Remaining findings

**None blocking.** Non-blocking carry-overs unchanged from round 1:
`snapshotPreChangeAssetWidgets`' unnecessary `throws PSDataServiceException`
(`:1326`, legal), and the preexisting quirks at `:1196-1198` / `:1364`
(out of scope, do not fix in this slice).

### Gate

- Bugs: none in-diff
- Missing behavioral tests: no — pure extraction; existing focused tests are
  the evidence and must be green on the fixed tree (implementer's rerun)
- Non-portable path I/O: none
- **May commit/push: yes, once the in-flight test rerun on the fixed tree is
  green** (host/implementer owns that evidence; reviewer ran no builds)
