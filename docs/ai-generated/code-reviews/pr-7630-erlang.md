# Erlang independent review — PR #7630

- PR: #7630 `fix/issue-7621-pagelinkitem-complexity` → `main` (fixes #7621)
- Verdict: **approve** (dual-model: Erlang LGTM + Codex zero in-diff P0/P1)
- Static gate: `mkd-code-review analyze --pack percussion --gate advisory
  --git-base origin/main --machine-only` → 0 blocking bugs
- Codex review: no actionable regressions (zero in-diff P0/P1)
- Checks: CodeQL pass, Analyze (java-kotlin) pass, signed-commits pass
- Persona: erlang 0.1.1 (machine-only; no Ollama; no paid providers)

## Manual verification (reviewer-added context)

1. **Behavior preservation (branch-by-branch):**
   - `isSelfReference` returns true exactly when the original two `continue`
     guards fired (`owner.getGUID() == null || relationship == null ||
     relationship.getDependent() == null`, then UUID-vs-dependent-id
     equality). Identical skip semantics.
   - `resolvePagePath` reproduces the original `findPaths` + `paths.get(0) +
     "/" + owner.getName()` / `owner.getName()` fallback, including the
     `defaultString != null` gate. `paths.size() > 0` → `!paths.isEmpty()`
     is equivalent.
   - `toLinkedItem` reproduces the original `relationship == null ? null :
     relationship.getGuid().toString()` third argument. Note the `null`
     branch is dead in both versions (a null relationship already
     `continue`s via the self-reference guard) — preserved as-is, harmless.
   - `resolvePagePath` dereferences `owner.getGUID()` only after the
     self-reference guard has excluded null GUIDs. No new NPE surface.
2. **Moved `paths.hardcoded_sep` suppression:** the inline
   `// mkd-code-review[paths.hardcoded_sep]` comment moved with the sink
   into `resolvePagePath`, cites adjudicating issue #7615, names the CMS
   logical-folder-path rationale, and sits on the exact sink line.
   Correct rule id, justification matches code reality. Gate-exempt per
   the suppression policy.
3. **Helper complexity:** the three helpers are single-purpose, low-branch
   guards; no new cognitive-complexity hotspot is introduced (machine
   report lists zero active issues, and this PR itself resolves the
   residual cognitive=18 finding from #7618).
4. **Tests:** pure extraction refactor, no behavior change; no new tests
   required. Existing coverage:
   `PSItemServiceOrphanedManagedLinksTest` exercises `PSPageLinkedToItem`;
   author ran FULL per-seat sitemanage suite (4508 tests, 0 failures).
5. **Change-class closure:** sitemanage-private-method refactor only; no
   public/protected signature changes, no DI/context additions, no UI,
   no product-docs surface. Closure complete.
6. **Residuals:** zero qualifying preexisting rows (all 6 machine rows are
   suppressed in-diff/preexisting `paths.hardcoded_sep` with valid
   adjudication; no complexity/cognitive warnings in touched files).
   No residual issues filed.

## Pre-push local code review

## Summary

Machine analysis found **6** finding(s) (6 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 1 finding(s); preexisting: 5
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (6)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2281` -- *Justification*: : adjudicated intentional (issue #7615) — (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2410` -- *Justification*: : adjudicated intentional (issue (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2412` -- *Justification*: : same adjudication as above (issue #7615). (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2419` -- *Justification*: : adjudicated intentional (issue (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2421` -- *Justification*: : same adjudication as above (issue (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2430` -- *Justification*: : adjudicated intentional (issue (via in_source_mkd)

</details>

### Codex review

The helper extraction preserves the existing filtering, path resolution, and linked-item construction behavior. No actionable regressions were found. Tests were not run.

Codex verdict: zero in-diff P0/P1 — Codex approval recorded (dual-model approval: Erlang LGTM + Codex clean).
