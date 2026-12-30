# Erlang pre-commit review — #9167 assertProposedWidgetNamesUnique extraction

**Status: cli-unavailable, manual review**
**Gate verdict: APPROVE (LGTM for commit of this exact diff) — no [BLOCK] findings**

## Scope

- Worktree branch: `refactor/9167-assert-proposed-names`, base `origin/main` (`7245fe6a9e`); the change is uncommitted.
- Diff reviewed: only `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java` (+69/−32, `git diff --stat origin/main`; `git diff --check` clean). No other tracked or untracked production/test changes at review start.
- Persona/CLI: the canonical Erlang persona install and `mkd-code-review` are not present on this host (`mkd-code-review` not on PATH; persona file absent from all canonical install locations). Per the Erlang failure-mode rule and the established #9167 slice precedents in this directory, this is a manual review against the in-repo canonical agent pointer (`modules/ai-shared-develop/src/main/resources/agents/erlang-code-review.md`), the strict gate (block only on real in-diff bugs, missing behavioral tests for new/changed logic, or non-portable path/file I/O), and a line-by-line parity check against `origin/main`. No CLI stdout existed, so there was nothing to pipe through `scripts/sanitize-erlang-review.py`; this report contains no raw CLI output, home paths, or provider identifiers.
- Independent LLM review (`codex` / `agy` fallback): unavailable on this host (neither binary on PATH; no login attempted). Recorded, not blocking this pre-commit verdict when the manual gate is clean.
- Reviewer did **not** rerun builds/tests per the spawning instruction: the focused `PageAdaptorLayoutStyleOverridesTest` run by the implementer was still in progress in the background. This verdict covers the code; commit/PR evidence must still include that run finishing green.

## What changed

`PageAdaptor.assertProposedWidgetNamesUnique` (origin/main cognitive complexity 43 vs max 20) is decomposed — nothing else in the file moves:

- Parent (`PageAdaptor.java:478–493`): branches-null early return (:480–482), per-rename loop (:483), `proposed = rename[1].trim().toLowerCase()` (:484), fresh `HashSet` per rename (:485), branch+template sum (:486–488), and the `matches > 1` throw (:489–491) all stay in the parent.
- `widgetNameMatches(item, proposed)` (:499–502): `proposed.equals(StringUtils.defaultString(item.getName().orElse("")).trim().toLowerCase())`, shared by both passes.
- `countBranchWidgetNameMatches(psPage, proposed, branchWidgetIds)` (:508–515): iterates `psPage.getRegionBranches().getRegionWidgetAssociations()` in order, summing per-association counts.
- `countAssocWidgetNameMatches(assoc, proposed, branchWidgetIds)` (:518–536): null-`widgetItems` early return (:521–523), null-item skip (:525–527), non-blank id collection (:528–530), shared match test (:531–533).
- `countTemplateWidgetNameMatches(regionMap, proposed, branchWidgetIds)` (:542–561): TEMPLATE-owner + non-null-instances guard (:546–549), null-instance/item and branch-id skips (:551–554), shared match test (:555–557).

## Independent parity verification (reviewer-run, diff-vs-origin)

Every focus item from the review request was checked against the `origin/main` body, not taken on trust:

- **`branchWidgetIds` populated before the template pass, fresh per rename:** the set is created inside the rename loop (`PageAdaptor.java:485`) and the **same reference** is passed first to `countBranchWidgetNameMatches` — whose `countAssocWidgetNameMatches` adds every non-blank branch id during the branch scan (:528–530) — and only then to `countTemplateWidgetNameMatches` (:487–488). Java evaluates the `+` operands left-to-right, so the template pass always sees the fully populated set. The set is discarded at the end of each rename iteration, exactly as in origin; no stale ids can leak into the next rename's template pass.
- **Null-id `contains()` semantics preserved:** branch ids enter the set only under `StringUtils.isNotBlank(item.getId())` (:528), identical to origin, so `null`/blank ids are never elements. The template guard `item == null || branchWidgetIds.contains(item.getId())` (:552) is byte-identical to origin: a template item with a `null` or blank id gets `contains(...) == false` on this never-null-bearing `HashSet` and is therefore **not** skipped — its name is still compared, as before. A template item whose id equals a non-blank branch id is skipped regardless of name, as before.
- **`getName().orElse(...)` expression verbatim, NPE surface identical:** `PageAdaptor.java:500–501` is character-identical to both origin call sites, including `proposed.equals(...)` receiver order, `defaultString`, `.orElse("")`, and default-locale `trim().toLowerCase()`. Evaluation order relative to the id collection is also preserved: in the branch pass the id is added (:528–530) **before** `widgetNameMatches` dereferences `item.getName()` (:531), as in origin; in the template pass the branch-id check (:552) precedes the name dereference (:555), as in origin. A null `Optional` from `getName()`, a null association, null `regionMap`, or null merged region therefore throws NPE at the same stage of the scan as on origin (only the stack-frame location moves into the helpers, which is inherent to any extraction and not a behavioral contract).
- **Message uses untrimmed `rename[1]`, not `proposed`:** `PageAdaptor.java:490` — `"Widget name '" + rename[1] + "' is already in use"`, identical to origin. The trimmed/lowercased `proposed` (:484) is used only for comparison.
- **Iteration orders and call counts unchanged:** associations (:511), widget items (:524), `regionMap.values()` (:545), and widget instances (:550) are traversed in the same sequences with no streams, sorting, or parallelism introduced. Getter call counts are preserved (`getWidgetItems()` twice per association — null check + loop; `getRegionBranches()` once per rename in the branch helper plus the parent guard; `item.getId()` in the same branches; `instance.getItem()` once per instance at :551).
- **No early exit added:** both passes still scan fully before the `matches > 1` check (:489), so a late-scan NPE still preempts the duplicate-name `RuntimeException`, and a `>1` count accumulated in the branches does not suppress the template scan — identical to origin. The branches-null early return (:480–482) still precedes any `rename[1]` dereference.
- **Complexity goal achieved by construction (manual estimate; CLI unavailable):** parent ≈ if + for + nested if; `widgetNameMatches` 0; `countBranch…` 1 loop; `countAssoc…` ≈ 5; `countTemplate…` ≈ 7 — all well under the max-20 cognitive budget that origin's 43 breached. Tool-verified numbers remain a PR-stage `mkd-code-review` step for the host.

## Hard-gate scans

- **Behavioral tests:** no new test in this diff, and none is required for a verbatim extraction of unchanged logic — the deleted lines are the moved lines. The existing suite pins this method's behavior through the public adaptor entry: `updatePageLayoutStyleOverrides_rejectsRenameToExistingWidgetName` (`PageAdaptorLayoutStyleOverridesTest.java:666–691`, branch-vs-branch collision, `already in use` message, `never save`) and `updatePageLayoutStyleOverrides_rejectsRenameToTemplateWidgetName` (:694–722, branch+template collision, the #9488 codex-round-3 case), plus rename-success paths (:1111, :1159). The branch-id dedup line (:552) is byte-identical to origin, so a dedicated new test would test unchanged code, not new logic. Reviewer did not rerun the suite (implementer's focused run in progress per instruction); its green completion is part of the commit/PR evidence.
- **Cross-platform paths:** no filesystem/path code in the diff. PASS.
- **Copyright header:** existing file edited in-body only; the legacy pre-2023 header (`PageAdaptor.java:1–16`) is untouched, correctly not rebranded. PASS.
- **Change-class closure:** private static helper extraction inside an existing apibridge adaptor — no new bean, REST surface, interface, config key, WebUI, or packaging companions. Product docs: N/A (explicit pure-refactor exemption; no operator-visible behavior change — message text, threshold, and matching semantics are unchanged). No rule/instruction files touched, no suppressions added, no secrets.
- **Concurrency:** helpers are stateless; the only mutable state is the per-rename local set, same as origin. PASS.

## Findings

### [BLOCK] — none

### Non-blocking — preserved preexisting surfaces (explicitly out of scope for this slice)

- The verbatim `item.getName().orElse("")` dereference (`PageAdaptor.java:501`) keeps origin's NPE surface if `getName()` ever returns a null `Optional`, and both `toLowerCase()` calls keep the default locale. These are preexisting characteristics of the extracted expression, preserved deliberately for behavior parity; any hardening (null-safe name access, `Locale.ROOT`) would be a behavior-changing follow-up, not part of a complexity extraction. Recorded here so they are not mistaken for new in-diff defects.
- Only observable delta of the extraction itself: exception stack frames now point into the helper methods (:499–561) instead of the parent. No test or caller inspects stack traces for this private method.

## Verdict

**APPROVE.** The extraction is behavior-identical to `origin/main` on every dimension checked — set freshness and population order, null/blank-id `contains()` semantics, the verbatim name-match expression and its NPE timing, the untrimmed `rename[1]` in the exception message, iteration order, and full-scan-before-throw control flow — and it removes the cognitive-complexity breach by decomposition. Commit of this exact diff is cleared, subject to the implementer's in-progress `PageAdaptorLayoutStyleOverridesTest` run completing green as PR evidence (reviewer did not rerun it, per instruction).

Reviewer made no production-code edits, no commit, and no push. Worktree kept as-is (implementer's task worktree; uncommitted change under review).
