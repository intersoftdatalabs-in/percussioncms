# Erlang pre-commit review — #9167 `PageAdaptor.updateLocalAsset` decomposition

**Status: cli-unavailable, manual review**
**Gate verdict: APPROVE (LGTM for commit of this exact diff) — no [BLOCK] findings.**
Contingent only on the implementer's already-running focused test pair
(`PageAdaptorWidgetAssetsTest` + `PageAdaptorGetBodyTest`) finishing green; this
reviewer did not rerun builds per dispatch instructions. If that run fails, any
fix it forces needs a fresh look at the changed lines.

## Scope

- Worktree branch: `refactor/9167-update-local-asset`, base `origin/main`
  (`6b3c713114`); the change is uncommitted.
- Diff reviewed: `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java`
  only (+105/−68). No other tracked file is modified.
- Persona/tooling: the canonical Erlang persona install and the `mkd-code-review`
  CLI are absent on this host (`mkd-code-review` not on PATH; the
  `~/.agents/skills/erlang/` / `~/.claude/skills/erlang/` persona paths and the
  XDG install do not exist here), so per the Erlang failure-mode rule and the
  #9167 manual-review precedents in this directory this is a manual review
  against the in-repo pointer
  (`modules/ai-shared-develop/src/main/resources/agents/erlang-code-review.md`,
  `.../skills/erlang-review/SKILL.md`) and the strict gate: block only on real
  in-diff bugs, missing behavioral tests for new/changed non-trivial logic, or
  non-portable path/file I/O. No CLI stdout existed, so there was nothing to
  pipe through `scripts/sanitize-erlang-review.py`; this report contains no raw
  CLI output, home paths, or provider identifiers.
- Independent LLM review (`codex` primary, `agy` fallback): unavailable on this
  host (neither binary on PATH). Recorded, not blocking this pre-commit verdict
  when the manual gate is clean — the host PR-stage gate owns that step.

## What changed

`updateLocalAsset` (cognitive 31, max 20) is slimmed to a dispatcher
(`PageAdaptor.java:1553–1572`) over five verbatim extractions of the original
blocks:

| New helper | Lines | Origin in the old method |
|---|---|---|
| `localAssetFields(Asset)` (static) | 1575–1585 | field-map build (skip null-named fields) |
| `resolveNewLocalAssetGuid(...)` | 1592–1608 | `assetRels == null` branch head: clone, else orphan/create |
| `associateOrphanedOrNewLocalAsset(...)` | 1615–1657 | orphan loop + `!foundOrphan` create fallback |
| `updateExistingLocalAsset(...)` | 1660–1672 | existing-asset branch |
| `checkInLocalAsset(guidString)` | 1675–1683 | trailing non-null check-in |

Signature and `throws BackendException` of `updateLocalAsset` are unchanged;
its call site is untouched. No imports were added or removed (all types used —
`HashMap`, `Iterator`, `Set` — were already in use in this method).

## Parity audit (each block compared statement-by-statement vs `origin/main`)

1. **Early return ≡ wrapper:** old code wrapped the whole body in
   `if (asset.getFields() != null) { ... }` with `guidString` pre-initialized to
   `null`. New code returns at `PageAdaptor.java:1563–1565` when fields are
   null and otherwise proceeds — identical reachability for every branch and
   for the trailing check-in (which was inside the same wrapper).
   `getFields()` is a plain field getter (`rest/.../assets/Asset.java:96–98`),
   and the call count is preserved exactly: one null-check call plus one
   iteration call on the non-null path in both versions (old loop also
   re-called `asset.getFields()`), one call on the null path in both.
   `asset == null` NPEs at the same first dereference in both.
2. **Fields built before dispatch, as before:** `localAssetFields` is invoked
   at :1566 before the clone/orphan/existing branch, so the clone path still
   builds (and discards) the map exactly as the original did. Null-named
   fields are still skipped (:1580–1582); an all-null-name or empty list still
   yields an empty, non-null map, so downstream `putAll(fields)` behavior is
   unchanged.
3. **Branch selection:** the ternary at :1567–1570 evaluates only the chosen
   helper, mirroring the old `if (assetRels == null) ... else ...`. Argument
   values are pure loads; `id` is threaded unchanged through
   `resolveNewLocalAssetGuid` (:1607) into `associateOrphanedOrNewLocalAsset`
   and finally into `createAndAssociateLocalAsset(page.getId(), id,
   widget.getType(), fields)` (:1654) — same slot as the original fallback call.
4. **Clone short-circuit:** `resolveNewLocalAssetGuid` returns the clone guid
   when non-null (:1603–1606) and otherwise delegates — the old
   `if (guidString == null) { orphan...create... }` inverted, with identical
   fall-through. `cloneDuplicatedLocalAsset` itself is untouched.
5. **Orphan loop does not break after first match:** the `while` at :1626–1651
   has no `break`/`return` inside the match block; every matching orphan is
   processed in iteration order, and `guidString` ends as the *last* processed
   orphan's saved id (:1642 orphan id → load → `putAll` → save → :1646 saved
   id) — exactly the old flow. `foundOrphan` is set before the `try` (:1631),
   and the `!foundOrphan` create fallback now sits inside the helper after the
   loop (:1653–1655), which is the same point relative to the loop as before;
   if a mid-loop `BackendException` is thrown, neither version reaches the
   fallback or the check-in.
6. **`Long.parseLong(widget.getId())` position preserved:** the
   `PSAssetWidgetRelationship` is still constructed at :1632–1638, *before*
   the `try` at :1639, inside the name+type match (`StringUtils.equals` on
   both, :1629–1630). A non-numeric/null widget id therefore still throws
   unwrapped `NumberFormatException`/`NullPointerException` at the same point,
   after any earlier orphans were already processed — not converted to
   `BackendException`, and not moved.
7. **Exception boundaries per branch:** orphan branch still catches only
   `PSDataServiceException` around create+load+putAll+save (:1647–1649);
   existing branch still catches
   `PSItemWorkflowServiceException | PSDataServiceException` around
   getString/load/**checkOut**/putAll/save in the same order (:1662–1671 —
   load-before-checkOut quirk retained, correctly not "fixed" in a refactor);
   check-in still catches only the workflow exception (:1679–1681); the create
   fallback (:1654) and `getOrphanedAssetsSummaries` (:1621–1622) remain
   outside any new `try`, as before. All rethrows are still
   `new BackendException(e.getMessage(), e)`. Runtime exceptions from
   `savedAsset.getId()`/`assetItem.getFields()` (null save result/fields) pass
   through unwrapped in both versions — they occur inside the same `try`
   scopes with catch types that never matched them.
8. **Check-in exactly once, after all branches, only when non-null:**
   `checkInLocalAsset(guidString)` at :1571 runs after the ternary on every
   non-throwing path (clone guid, last orphan saved id, created id — including
   `createAndAssociateLocalAsset`'s documented `null` return when no asset type
   resolves, `PageAdaptor.java:2367–2371` — and existing saved id), and its
   internal null guard (:1676) reproduces the old `if (guidString != null)`.
   Any helper `BackendException` still skips check-in, as before.
9. **Static vs instance:** `localAssetFields` touches only its parameter and a
   local map — no `assetService`/`itemWorkflowService`/`idMapper` state — so
   `static` is correct. The other four helpers use those injected instance
   collaborators and correctly stay instance methods.

## Cognitive complexity (manual estimate; CLI absent)

`updateLocalAsset` ≈ 2 (null-if + ternary); `localAssetFields` ≈ 3;
`resolveNewLocalAssetGuid` ≈ 1; `associateOrphanedOrNewLocalAsset` ≈ 6–7
(loop + nested match + `&&` + catch + fallback-if);
`updateExistingLocalAsset` ≈ 1–2; `checkInLocalAsset` ≈ 2. Every method is far
under the max-20 threshold that the monolith (31) violated. The machine
re-measurement remains the host's PR-stage step; the decomposition margin is
wide enough that no plausible counting variant fails.

## Hard-gate scans

- **Bugs:** none found — see the parity audit; this is a pure extraction with
  statement order, try scopes, and argument slots preserved.
- **Behavioral tests:** no new logic is introduced, so no new tests are owed
  for the extraction itself; existing coverage of the touched paths lives in
  `PageAdaptorLayoutStyleOverridesTest` (the #9370 duplicate-clone paths into
  this method, incl. orphan-summary stubbing at its :1353) and the
  widget-assets/get-body suites. The implementer's focused pair
  (`PageAdaptorWidgetAssetsTest` + `PageAdaptorGetBodyTest`) was still running
  at review time and was **not** rerun here per instructions — hence the
  contingency in the verdict line. Nothing in the diff is test-only or
  source-grepping; no existing test was modified or weakened.
- **Cross-platform paths:** no filesystem/path code in the diff. PASS.
- **Copyright header:** no new source files. PASS.
- **Change-class closure:** internal refactor of private methods in one
  apibridge class — no new beans, REST surface, WebUI, config keys, packaging,
  or Spring-context wiring. Product docs N/A under the pure-refactor exemption
  (no operator-visible behavior change). No rule/instruction files touched, no
  suppressions added, no secrets.
- `git diff --check` clean (no trailing whitespace); longest touched line is
  96 chars (pre-existing catch line, unchanged).

## Findings

### [BLOCK] — none

### [NON-BLOCKING] nit — double blank line after `checkInLocalAsset`

`PageAdaptor.java:1684–1685` — two consecutive blank lines between
`checkInLocalAsset` and `updateSharedAsset` (carried over from the old
method's trailing blank line before `updateSharedAsset`). Cosmetic only;
`git diff --check` does not flag it and Spotless is not a gate. Tidy
opportunistically, do not churn the diff for it alone. (The blank line inside
the orphan `while` at :1627 is likewise preserved verbatim from the original.)

## Verdict

**APPROVE.** The decomposition is behavior-identical on every path audited:
early-return equivalence, fields-before-dispatch, ternary branch selection,
clone short-circuit, multi-orphan processing with last-saved-id guid flow,
`foundOrphan` create fallback placement, per-branch exception types and try
boundaries, unwrapped `Long.parseLong(widget.getId())` position, and
check-in-only-when-non-null after all branches. Manual cognitive estimates put
every extracted method well under the threshold. Approval is contingent on the
implementer's background focused-test run completing green (not rerun here, per
instructions); any code change forced by that run reopens this verdict for the
touched lines only.

Reviewer made no production-code edits, no commit, no push, and ran no builds.
Worktree kept as-is (implementer's task worktree; this report is the only file
added). Worktree removed: no — kept, implementer's uncommitted change under review.
