# Erlang pre-commit review — #9167 `PageAdaptor.getRegionInfo` extraction

Status: cli-unavailable, manual review
Persona: erlang (canonical XDG install `~/.agents/skills/erlang/` is not present on
this host; reviewed per the in-worktree pointer stubs
`modules/ai-shared-develop/src/main/resources/agents/erlang-code-review.md` and
`.../skills/erlang-review/SKILL.md`, plus the manual-review path those stubs and the
Erlang spec prescribe for a missing CLI)
Scope: worktree `.kilo/worktrees/9167-get-region`, branch
`refactor/9167-get-region-info`, base `origin/main` @ `07f0afeefc`
Diff: 1 file — `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java`
(137 insertions / 86 deletions, uncommitted). No other files modified.
Tooling: `mkd-code-review` verified absent from PATH on this host — no machine
findings exist to adjudicate; findings below are from line-by-line comparison of the
new code against `origin/main`'s `getRegionInfo`. No Ollama/model stage was run or
started. The PR-stage independent LLM step (codex/agy) is deferred to PR review;
this is the pre-commit slice. No builds were run by the reviewer (focused tests
`PageAdaptorGetBodyTest` + `PageAdaptorLayoutStyleOverridesTest` are running in the
implementer's background job).

## Verdict

**PASS — LGTM (manual), conditional on the implementer's focused tests passing.**
No in-diff BLOCK findings. The refactor is a faithful verbatim extraction: every
moved statement, guard, ordering, and exception translation in the original
`getRegionInfo` (origin lines 747–889) is preserved in either the retained parent
loop or one of the six helpers. Gate lifts only when the running focused tests are
green (they are also the compile proof for the new `throws` plumbing); a red run
requires re-review of whatever it surfaces.

## Extraction-by-extraction fidelity

File:line are the new file; `(orig N)` is the `origin/main` line the code came from.

1. **`emptyTemplateWidgetIdSet(template)`** — `PageAdaptor.java:800-807`, called at
   `:761` before the region loop. The `getEmptyTemplateWidgets(template)` call
   (static import, `:20`), `HashSet` construction, and id-collection loop are
   verbatim (orig 761–765). Static helper calling a static-imported method compiles
   in static context. Return type stays concrete `HashSet<String>`; the one consumer
   takes `Set<String>` (`:847`) — no behavior change.
2. **`applyMergedRegionCssClass(itemRegion, mergedRegion)`** — `:814-819`, called at
   `:775` (after `setType`, before read-only computation — same position as orig
   782–785). Original-region null check and blank→`null` assignment verbatim
   (orig 782–784); the #9488 rationale comment moved into the helper Javadoc intact.
3. **`isReadOnlyTemplateRegion(mergedRegion)`** — `:825-837`, called at `:777`.
   `TEMPLATE` owner gate, the two local re-reads (`getSubRegions()`,
   `getWidgetInstances()`), and the combined
   `(non-empty subRegions) || (non-empty widgetInstances)` condition are verbatim
   (orig 789–798), with `return true/false` replacing the flag assignment. The
   subRegions disjunct is dead after the caller's leaf guard (`:767-769` continues
   on non-empty subRegions) — it was equally redundant inline (orig 794), and
   preserving it verbatim is the correct call for a no-behavior-change slice.
4. **`newRegionWidget(baseUri, widget, assetRels, emptyIds, readOnlyRegion)`** —
   `:843-882`, called at `:790-793`. Identity/inspector block verbatim (orig
   812–828): `ApiUtils.orNull(widget.getName())`, `setId/setName/setType(getDefinitionId())`,
   `getDescription().orElse(null)`, properties/cssProperties set only when non-empty
   via the existing static `widgetPropertyRows` (`:358`). `SCOPE_LOCAL` default
   (`:868`, orig 832) and the editable rule
   `emptyTemplateWidgetIds.contains(id) || !readOnlyRegion` (`:872-876`, orig
   836–840) verbatim, including the original comment. The caller passes
   `assetWidgets.get(widget.getId())` (`:792`) in place of orig's post-add
   `assetWidgets.get(id)` (orig 830) — a pure map lookup, unobservable.
5. **`attachWidgetAsset(baseUri, itemWidget, assetRels)`** — `:888-919`. Null
   `assetRels` early-returns (`:890-892`) ≡ orig's `if (assetRels != null) {…}`
   wrapper (orig 842). New `Asset` is created and set on the widget (`:894-895`)
   **before** the scope overwrite (`:899`) and before the shared branch replaces it
   via `setAsset(assetAdaptor.getSharedAsset(...))` (`:907`) — exactly orig
   844–857, including the evaluate-argument-before-setter semantics if
   `getSharedAsset` throws. `LocalContent` name check (`:897`, orig 847), locator
   revision −1 mutation (`:901-902`, orig 851–852) before `idMapper.getString`
   (`:904`, orig 854), and the local-load catch
   `PSAssetServiceException → BackendException(e.getMessage(), e)` (`:910-914`,
   orig 860–864) are verbatim. Null loaded asset leaves the fresh empty `Asset`
   attached with no fields — same as orig 865.
6. **`populateLocalAssetFields(asset, assetItem)`** — `:925-940`. `AssetFieldList`
   created and set on the asset before iterating (orig 867–870); field filter
   `!startsWith("sys_") && !equals("revision") && !startsWith("jcr:")` and null-safe
   `toString()` value conversion verbatim (orig 874–878). `field.getKey()` is
   re-read for the `AssetField` exactly as before.

Retained in the parent, unchanged: `existingPage` computation (`:750`), tree
construction (`:755-756`), the `psPage.getId() == null` asset-map ternary
(`:758-759`), the subRegions leaf `continue` guard (`:767-769`), region
creation/name/type ordering (`:770-774`), `setEditable(!readOnlyRegion)` before
widget population (`:783`), and the null-`existingRegionWidgets` guard (`:787`).
No import-block changes; every referenced type was already imported for the
original inline code. No path/file-I/O, separator, or cross-platform surface in
the diff (`sys_`/`jcr:` are field-name prefixes, not paths). No new source files,
so copyright-header rules are not engaged. Pure refactor → product-docs gate N/A.

## `throws` surface verified

`IAssetAdaptor.getSharedAsset(URI, String)` is implemented at
`AssetAdaptor.java:217-218` declaring `throws BackendException, PSDataServiceException`.
`attachWidgetAsset` (`:888-889`) and `newRegionWidget` (`:843-849`) declare exactly
that pair — identical to the parent `getRegionInfo` declaration (`:747-748`). No
new checked exception is introduced or swallowed; the one exception translation
(`assetService.load` → `BackendException`) stayed inside `attachWidgetAsset`.

## Add-ordering on the exception path (assessed, non-blocking)

Orig added the widget to `regionWidgets` (orig 829) before scope/editable/asset
work; the extraction adds the returned widget after `newRegionWidget` completes
(`:790-793`). On a throw mid-attach the two versions differ in whether the
partially-built widget sits in the list. This is unobservable through every
reachable caller: `getRegionInfo` is called at `:339` (no catch; `return page`
follows), `:1952` (catch `PSDataServiceException` → rethrow `BackendException`,
`:1955-1956`), and `:2375` (catch `PSDataServiceException` → rethrow, `:2376-2378`;
`overrides.setBody(...)` at `:2379` is unreachable on throw). In all three the
half-built `page`/`regionDocument` is discarded. Runtime exceptions (e.g. NPE from
a null `assetRel.getConfig()`) propagate identically. Recorded for completeness;
not a regression.

## Cognitive-complexity goal

Manual count only (no CLI measurement available): the parent now carries a loop, a
leaf `continue`, a null guard, and a widget loop plus the id ternary — the nested
branches (CSS null check, TEMPLATE/emptiness test, editable disjunction, asset
null/local/shared branching, field filtering) now live one-per-helper, each with
≤2 decision points. Structurally consistent with bringing `getRegionInfo` from
cognitive 59 under the max-20 threshold; the machine number must be confirmed when
the CLI is next available (residual note below, not a merge gate for this slice).

## Non-blocking notes

- `existingPage` (`:750`) is assigned and never read — preexisting dead local,
  identical at orig 750, untouched by this diff. Leave for a dedicated cleanup;
  removing it inside a verbatim-extraction slice would muddy the diff.
- The redundant subRegions re-read inside `isReadOnlyTemplateRegion` (see §3) is
  preserved deliberately; a future simplification may drop the dead disjunct.
- Test evidence: existing suites already cover the moved branches —
  `PageAdaptorGetBodyTest` (static-mocked `getUsedPageAssets`/`getEmptyTemplateWidgets`
  feeding `getRegionInfo`, `:200-205`), `PageAdaptorLayoutStyleOverridesTest`
  (region CSS class `:542-654`, read-only/editable `:357-362`, `:499`, `:532`;
  inspector fields in the same test). No new tests are required for a verbatim
  extraction with this coverage; the running focused run is the gate evidence.
  (`PageAdaptorWidgetAssetsTest` covers promote/detach, not this path — not needed.)

## Residuals

No machine-sourced residual rows exist (CLI absent), so no residual issues were
filed from this review. One forward note for the issue owner: re-measure
`getRegionInfo` cognitive complexity with `mkd-code-review` when available to
confirm the ≤20 target, and close #9167's residual tracking accordingly.

## Findings summary

- BLOCK: none.
- NON-BLOCKING: dead `existingPage` local (`PageAdaptor.java:750`, preexisting);
  add-ordering difference on exception path (`:790-793`, unobservable — see above);
  redundant subRegions disjunct preserved verbatim (`:831`).
