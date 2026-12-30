# Erlang pre-commit review — #9167 PageAdaptor.updatePageLayoutStyleOverrides decomposition

**Status: cli-unavailable, manual review**
**Gate verdict (updated after delta re-review): APPROVE (code gate cleared) — no remaining [BLOCK] findings**, conditional on the implementer's in-flight focused `PageAdaptorLayoutStyleOverridesTest` rerun finishing green (this reviewer did not rerun it, per spawn instruction; if that run fails, this verdict is void). The original verdict was BLOCK on the checkout helper's missing checked-exception declaration (Finding 1 below); the implementer applied the prescribed one-line widening and the delta re-review at the end of this report clears it.

## Scope

- Worktree/branch: `refactor/9167-layout-overrides`, base `origin/main` (`7245fe6a9e`); change is uncommitted (single modified file, +119/-52).
- Diff reviewed: only `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java` (`git diff` against the worktree HEAD vs `origin/main`, method-by-method against the origin text).
- Persona: in-repo pointer stubs (`modules/ai-shared-develop/src/main/resources/agents/erlang-code-review.md`, skill stub likewise) read; canonical XDG persona install not present on this host and `mkd-code-review` confirmed absent from PATH, so per the Erlang failure-mode rule this is a manual review against `modules/ai-shared-develop/src/main/resources/skills/erlang-review/patterns.md` and the strict gate: block only on real in-diff bugs, missing behavioral tests, or non-portable path/file I/O. No Ollama/`--require-llm` used; no CLI stdout existed to sanitize. Precedent manual reports in this directory (e.g. `9167-map-claims-erlang.md`) followed the same mode.
- Independent LLM review (`codex` primary / `agy` fallback): unavailable on this host (neither binary on PATH; no login attempted, no auth files read). Recorded; not the basis of this verdict — the BLOCK below is a deterministic in-diff compile defect found by manual signature inspection.
- Builds/tests: **not rerun by this reviewer** (spawn instruction; implementer's focused `PageAdaptorLayoutStyleOverridesTest` run is in flight in the worktree). Note: with the [BLOCK] finding below present, that run cannot reach test execution — it will fail at compile of `PageAdaptor.java`. That failure is expected corroboration, not a new finding.

## [BLOCK] Finding 1 — checkout helper does not declare the checked exception its callee throws (does not compile)

`projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:2030-2032`

```java
private boolean checkoutPageForOverrides(PSPage psPage)
    throws IPSItemWorkflowService.PSItemWorkflowServiceException {
  if (!wfHelper.isCheckedOutToCurrentUser(psPage.getId())) {   // line 2032
```

- `wfHelper` is `IPSWorkflowHelper` (`PageAdaptor.java:40,152`), whose method is declared
  `boolean isCheckedOutToCurrentUser(String id) throws PSValidationException`
  (`projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/IPSWorkflowHelper.java:143`).
- `PSValidationException` is a **checked** exception: `public abstract class PSValidationException extends PSDataServiceException`
  (`modules/perc-exceptions-spring/src/main/java/com/percussion/share/service/exception/PSValidationException.java:37`), and
  `PSDataServiceException extends Exception` (`modules/utils/src/main/java/com/percussion/share/service/exception/PSDataServiceException.java:22`).
- The helper neither declares `PSValidationException` (nor its supertype `PSDataServiceException`)
  nor catches it, so `javac` rejects the file: *unreported exception PSValidationException*.
  (Per review patterns, "changes that prevent compilation are hard bugs." The other declared
  exception is correct: `itemWorkflowService.checkOut` throws only
  `PSItemWorkflowServiceException` — `IPSItemWorkflowService.java:85`.)
- Behavior at stake (why the parent catch must remain the handler): in the origin code this call
  sat inside the method's try, and a `PSValidationException` from `isCheckedOutToCurrentUser`
  was caught by the parent's second catch (`PageAdaptor.java:1970-1971`,
  `catch (PSDataServiceException | IPSItemWorkflowService.PSItemWorkflowServiceException e)`
  → `BackendException(e.getMessage(), e)`) via the supertype, with `checkedOutHere` still
  `false` (no check-in in `finally`).
- **Fix direction (erlang-fix, not done here):** widen the helper's throws clause to include
  `PSDataServiceException` (already imported at `PageAdaptor.java:100`; declaring `PSValidationException`
  instead would also compile and be caught identically, but the supertype mirrors the parent catch):
  `throws PSDataServiceException, IPSItemWorkflowService.PSItemWorkflowServiceException`.
  No parent change needed — the existing catch at `:1970-1971` then converts it exactly as origin did.
  Flag semantics are then identical: if the check itself throws, the assignment at `:1950`
  never completes, `checkedOutHere` remains `false`, no `finally` check-in; if `checkOut`
  throws, same (`return true` at `:2034` is reached only after a successful `checkOut`, as origin's
  `checkedOutHere = true` line was).

## Parity verification (all other steps behavior-identical to origin)

Reviewed against `git show origin/main:...PageAdaptor.java` equivalent method; line refs are to the new file.

1. **Body extraction** (`applyLayoutOverrideBody`, `:1991-2007`; record `:1980-1984`; unpack `:1935-1941`).
   Scratch `Page` + `setBody(overrides.getBody())` still precede the try (`:1994-1996`, as origin);
   the asset snapshot `getUsedPageAssets(psPage, template)` (`:2000`) still runs **before**
   `updateRegionInfo(regionDocument, psPage, template)` (`:2001`) — the #9370 snapshot ordering is preserved.
   `PSDataServiceException -> BackendException(e.getMessage(), e)` catch is verbatim (`:2004-2006`);
   it remains outside the save try, so a body failure still exits before the head application and before any checkout — as origin.
   Callee signatures check out: `getUsedPageAssets` declares no checked exception
   (`PSPreviewPageUtils.java:102`); `updateRegionInfo` throws only `PSDataServiceException` (`PageAdaptor.java:526-527`), which the helper catches.
   Record component order at construction (`:2002-2003`: `regionDocument, preChangeAssetWidgets, outcome.changed, outcome.renames`)
   matches the declaration (`:1980-1984`: `Page, Map<String,PSRelationship>, boolean, List<String[]>`) and every accessor use at `:1937-1940`
   (`regionDocument()`, `preChangeAssetWidgets()`, `changed()`, `relocationRenames()`) — no component swap is possible undetected (types differ per slot).
   The same scratch `regionDocument` instance `updateRegionInfo` mutated is returned, so the later
   `syncNewLayoutOverrideAssets` guard/loop sees origin-identical state; `relocationRenames` is the same `outcome.renames` reference origin assigned. PASS (modulo Finding 1's file-level compile state).

2. **Head extraction** (`applyLayoutOverrideHead`, `:2014-2022`, called unconditionally at `:1942-1943`).
   Condition and setter are verbatim (`getHead() != null && !Objects.equals(getHead(), psPage.getAdditionalHeadContent())` → `setAdditionalHeadContent(getHead())`, return `true` only on set).
   Unconditional evaluation is equivalent: when a body was submitted and `applyLayoutOverrideBody` threw, the method still exits before `:1942` exactly as origin exited before its head block; when body is null, the helper's own null-guard returns `false` with no side effect.
   `changed = changed || headChanged` (`:1943`) yields origin's result in all four combinations (origin assigned `changed = true` only when the head differed). `static` is sound — the helper uses no instance state. PASS.

3. **Checkout flag semantics** (`checkoutPageForOverrides`, `:2030-2037`, called inside the try at `:1950`).
   Apart from Finding 1's missing declaration: returns `true` only after `checkOut` succeeds (`:2033-2034`), `false` when already checked out to the current user (`:2036`) — identical to origin's post-`checkOut` flag assignment. A throwing `checkOut` leaves the `:1950` assignment uncompleted → `checkedOutHere` stays `false` → parent catch converts → `finally` does not check in. Identical to origin. PASS conditional on the Finding 1 fix.

4. **Success-path check-in / no double check-in** (`:1963-1967`, `finally :1972-1976`).
   `checkedOutHere = false` (`:1965`) is assigned after the success `checkIn` and **before** the `return` expression (`:1967`) is evaluated, so on normal return the `finally` sees `false` and does not check in again — origin-identical ordering, including the edge where `buildPageLayoutStyleOverrides` itself throws after the flag is cleared (no `finally` check-in, as origin).
   If the success-path `checkIn` throws, `:1965` is not reached, the flag stays `true`, the parent catch converts, and `finally` retries via `checkInPageOnFailure` — origin-identical. PASS.

5. **New-asset sync extraction** (`syncNewLayoutOverrideAssets`, `:2044-2073`, called inside the try at `:1961-1962` before the success check-in).
   Null guard (`regionDocument != null && regionDocument.getBody() != null`, `:2051`), both loops, the fresh-widget filter (`StringUtils.isBlank(widget.getId()) && widget.getAsset() != null`, `:2057`), region-name copying, and the non-empty `assetRegions` gate (`:2068`) are verbatim.
   `updateAssetInfo(baseUri, assetDocument, effective, template, preChangeAssetWidgets)` (`:2070`) matches origin's argument order and the callee declaration (`PageAdaptor.java:1407-1413`).
   Exception routing preserved: the helper declares `BackendException, PSDataServiceException` exactly as the callee does (`:1413`); a `BackendException` is caught by neither parent catch (`:1968` WebApplicationException-rethrow, `:1970` PSData|PSItemWorkflow — `BackendException extends PSException extends Exception`, not a subclass of either) and propagates **unwrapped**, with `finally` check-in if the flag is set — as origin. A `PSDataServiceException` still hits the parent's second catch → `BackendException(message, cause)` — as origin. PASS.

6. **Failure check-in extraction** (`checkInPageOnFailure`, `:2076-2085`).
   `try checkIn catch (Exception cleanupError) log.warn(...)` with the identical message and arguments (`psPage.getId()`, `cleanupError.getMessage()`) as origin's inline `finally` block; invoked only from `finally` when `checkedOutHere` (`:1973-1975`). Preexisting posture preserved (an `Error` from `checkIn` would still propagate — unchanged, not an in-diff regression). PASS.

7. **Parent remainder** (`:1919-1977`): payload guard (`:1921`), load/permission/conflict/template sequence (`:1926-1929`), `!changed` early return (`:1944-1946`), `save`/`effective` ternary (`:1951-1952`), `syncRelocatedWidgetRelationshipNames(effective, preChangeAssetWidgets, relocationRenames)` (`:1960`), and catch ordering (WebApplicationException rethrow `:1968-1969` before the PSData|PSItemWorkflow multi-catch `:1970-1971`) are all verbatim origin. The #9370 explanatory comment block (`:1953-1959`) retained at the call site accurately covers the two sync calls beneath it; the snapshot comment correctly moved with the body code (`:1997-1999`). No orphaned Javadoc (each helper carries its own). Cognitive load of the parent is now a shallow sequence (guard, two helper calls, one `||`, early return, try with two sync calls); helpers are single-purpose with shallow nesting (`syncNewLayoutOverrideAssets`' nested loops are the deepest, still one concept). Structural reduction achieved; formal recount unavailable in manual mode (see Note 2). PASS.

## Hard-gate scans

- **Behavioral tests:** no *new* test required for a pure, behavior-preserving refactor, and the existing `PageAdaptorLayoutStyleOverridesTest` behaviorally covers the moved branches through the public method (not source-grep): head-only with never-checkout/check-in (`:395`, `:428-429`), reorder+add with check-out/check-in (`:433`, `:472-473`), locked-only body → no save/no checkout (`:514`, `:536-537`), save-failure → `BackendException` + check-in (`:1518-1537`), forbidden (`:1435`) and checkout-conflict (`:1450`) rejections, empty payload (`:1470`), duplicate-clone asset linking (`:1000`, `:1039`, `:1393`), existing-local-asset not rewritten (`:967`). **However**, because of Finding 1 the module does not compile, so the in-flight focused run cannot pass; after the fixes-clause widening, a green rerun of this class is required evidence before commit. Verdict on tests is therefore *blocked-by-evidence until rerun*, subsumed by the BLOCK.
- **Cross-platform paths:** no filesystem/path code in the diff. PASS.
- **Change-class closure:** private internal refactor only — no new beans, no rest↔sitemanage surface change (the record is a `private` nested type; no new imports needed by the fix either), no WebUI/Playwright or product-docs companions (pure-refactor exemption). No rule/instruction files touched. No `mkd-code-review[...]`/CodeQL suppressions added (the preexisting suppression at `:2113` is untouched and outside the diff hunks). PASS.
- **Secrets/logging:** only the verbatim `log.warn` moved; no new data logged. PASS.
- **Copyright:** no new source files; existing header untouched. PASS.

## Notes (non-blocking)

1. **Preexisting coverage gap (preserve-or-improve during the fix pass, not a gate):** no test in `PageAdaptorLayoutStyleOverridesTest` pins the "checkout check itself throws → `BackendException`, no check-in" path or the "`checkOut` throws → no check-in" path for this method (origin was likewise uncovered there; the save-failure test at `:1518` covers the adjacent finally path). Since erlang-fix must touch this helper's signature anyway, a stubbed `wfHelper.isCheckedOutToCurrentUser` throwing a `PSValidationException` subtype (asserting `BackendException` + `never().checkIn(...)`) would lock in exactly the semantics Finding 1's fix restores. Suggested, not gating this slice.
2. **Evidence:** formal cognitive-complexity recount unavailable in manual mode (CLI absent). Recommend the implementer record the recount (or CI metric) with the commit/PR evidence alongside the post-fix green focused-test result, per sibling #9167 slice precedent.

## Residuals

None filed. Manual mode produced no machine finding rows to batch; the single in-diff defect is the [BLOCK] above (in-diff, gates the commit — not a preexisting residual).

**Verdict restated: BLOCK** on `PageAdaptor.java:2030-2032` (undeclared checked `PSValidationException` from `IPSWorkflowHelper.isCheckedOutToCurrentUser`). Everything else in the extraction is parity-verified identical to origin. Required to clear: (a) widen `checkoutPageForOverrides` throws clause as prescribed, (b) focused `PageAdaptorLayoutStyleOverridesTest` rerun green, (c) re-review of that delta.

**Worktree:** kept — `.kilo/worktrees/9167-layout-overrides` is the implementer's live worktree (branch `refactor/9167-layout-overrides`, test run in flight); removal is the implementer's/host's step at commit/merge time, not this reviewer's. This reviewer edited no code, committed nothing, pushed nothing, and ran no builds.

---

## Re-review (delta only) — checkout throws-clause fix

**Updated gate verdict: APPROVE (code gate cleared), conditional on the in-flight focused test rerun finishing green. No remaining [BLOCK] findings.**

Delta reviewed: single line at `PageAdaptor.java:2031` — helper now declared
`throws PSDataServiceException, IPSItemWorkflowService.PSItemWorkflowServiceException`
(was: PSItemWorkflowServiceException only). Helper body (`:2032-2036`), call site, catches,
and the rest of the reviewed diff are unchanged from the BLOCK review above. Verified:

1. **Coverage complete.** `wfHelper.isCheckedOutToCurrentUser` throws checked
   `PSValidationException` (`IPSWorkflowHelper.java:143`), a subtype of `PSDataServiceException`
   (`PSValidationException.java:37` → `PSDataServiceException.java:22`) — covered by the declared
   supertype. `itemWorkflowService.checkOut` throws `PSItemWorkflowServiceException`
   (`IPSItemWorkflowService.java:85`) — declared verbatim. No other checked callees in the helper (`psPage.getId()` throws none). Import for `PSDataServiceException` already present (`PageAdaptor.java:100`); no new import needed.
2. **Parent conversion identical to origin.** Sole call site `checkedOutHere = checkoutPageForOverrides(psPage)` (`:1950`) sits inside the save try (`:1949`); neither exception type is a `WebApplicationException` subclass, so the first catch (`:1968-1969`, rethrow) does not intercept them, and the multi-catch at `:1970` (`PSDataServiceException | IPSItemWorkflowService.PSItemWorkflowServiceException` → `BackendException(e.getMessage(), e)`, `:1971`) converts both — the multi-catch alternatives are unrelated (`PSItemWorkflowServiceException extends Exception` directly, `IPSItemWorkflowService.java:367`), so the clause is legal, and it is byte-identical to origin's catch for the inlined calls. A throwing check or checkout still leaves the `:1950` assignment uncompleted (`checkedOutHere` stays `false`, so `finally` at `:1972-1975` performs no check-in; `BackendException` propagates with cause) — origin semantics exactly. The BLOCK's prescribed behavior is restored.
3. **No other callers.** Grep over `projects/sitemanage/src` for `checkoutPageForOverrides` returns exactly two hits: the declaration (`:2030`) and the sole call (`:1950`), both in `PageAdaptor.java`; the helper is `private`, so no other caller can exist. No test references it directly (tests exercise it through the public method, as before).

Build evidence note: per spawn instruction the fix was applied while the reactor build was still in upstream modules, before sitemanage compile — so this delta has not yet been compile-exercised. This re-review did not rerun builds. The in-flight `PageAdaptorLayoutStyleOverridesTest` rerun is the compile + behavior evidence; if it fails for any reason, this APPROVE is void and the failure must be re-reviewed. Notes 1–2 from the first review (optional checkout-throws test stub; formal cognitive recount in commit evidence) remain non-blocking suggestions, unchanged.
