# Erlang pre-commit review — #9167 mergeEmails decomposition

**Status: cli-unavailable, manual review**
**Gate verdict: APPROVE (LGTM for commit of this exact diff) — no [BLOCK] findings, conditional on the implementer's already-running `ScimProvisioningAdaptorTest` finishing green (see Tests)**

## Scope

- Worktree: `.kilo/worktrees/9167-merge-emails`, branch `refactor/9167-merge-emails`, base `origin/main` (HEAD == `origin/main`; the change under review is the uncommitted working-tree diff).
- Diff reviewed: exactly one production file, `projects/sitemanage/src/main/java/com/percussion/apibridge/ScimProvisioningAdaptor.java` (+45/−22). `mergeEmails` is decomposed into `seedKeptEmails` (:1533), `findKeptEmailByValue` (:1544), and `addOrMergeEmailCandidate` (:1557), under the rewritten `mergeEmails` (:1524) and its Javadoc (:1518-1522). `git diff --check` clean.
- Persona/CLI: the canonical Erlang persona install and the `mkd-code-review` CLI are not present on this host (CLI not on PATH; persona directories absent), so per the Erlang failure-mode rule this is a manual review against the in-repo strict gate and review patterns (`modules/ai-shared-develop/src/main/resources/skills/erlang-review/patterns.md`): block only on real in-diff bugs, missing behavioral tests for new/changed logic, or non-portable path/file I/O. No CLI stdout existed, so there was nothing to pipe through `scripts/sanitize-erlang-review.py`; this report contains no raw CLI output, home paths, or provider identifiers.
- Independent LLM review (`codex` / `agy` fallback): unavailable on this host (neither binary on PATH; no auth files read, no login run). Recorded, not blocking this pre-commit verdict; PR-stage steps remain the host's.
- This review ran no builds and reran no tests, per instruction: the focused `ScimProvisioningAdaptorTest` run was already in progress by the implementer.

## Independent parity verification (reviewer-run, not taken on trust)

Compared the new helpers line-by-line against `origin/main:ScimProvisioningAdaptor.java#mergeEmails`. The operations are the same statements, in the same order, on the same objects; the only structural changes are extraction and an early `return` replacing the `else`:

| Concern | Original (`origin/main`) | New (worktree) | Drift? |
|---|---|---|---|
| Existing seeding | Skip `null` entries and blank values (`email != null && StringUtils.isNotBlank(email.getValue())`), append same object refs in order | `seedKeptEmails` :1535-1538 — verbatim condition and body | None. Blank/null existing filtering identical; candidates are still not blank-filtered (unchanged preexisting behavior) |
| Match search | Linear scan of live `merged`, `kept.getValue().equalsIgnoreCase(candidate.getValue())`, `break` on first hit | `findKeptEmailByValue` :1545-1548 — same receiver/argument pair, first hit returned, scans the same live list (so a later candidate can still match an earlier *appended* candidate, and the mutation lands on that kept object) | None. `String.equalsIgnoreCase(null)` is `false`, so a null candidate value still matches nothing and is appended — exactly as before |
| No-match branch | If candidate primary: `demoteOtherPrimaries(merged, null)`, then `merged.add(candidate)` (same ref, candidate flag untouched) | `addOrMergeEmailCandidate` :1560-1563 — same demote-before-add order, then `return` (correctly skips the type/primary merge below, as the old `else` did) | None |
| Match branch mutation | `match.setType(candidate.getType())` only if candidate type non-blank; if candidate primary: `demoteOtherPrimaries(merged, match)` then `match.setPrimary(Boolean.TRUE)` | :1566-1572 — verbatim, and still mutates the **kept** object only; the candidate object itself is never mutated in either version | None. Demotion exclusion is by reference (`email != keep`, `demoteOtherPrimaries` :1582, unchanged) |
| Iteration order | Existing order, then incoming order; result is the seeded `ArrayList` with kept + appended refs | `mergeEmails` :1525-1528 seeds first, then processes incoming in order, returns the same seeded list | None |
| Null candidate (`candidate == null`) | NPE: inside the search loop at `candidate.getValue()` if `merged` non-empty, else at `else`-branch `candidate.getPrimary()` — in both cases before any mutation for that candidate | NPE at :1558 evaluating `candidate.getValue()` before the search — same exception type, before any demote/add/set mutation for that candidate | None observable. The only difference is evaluation count (once vs per kept element); `ScimEmail` is a plain DTO with side-effect-free getters (`rest/.../scim/ScimEmail.java:38-60`), and both production callers feed it only from `parseEmails` (:2629-2652), which never emits null candidates or null values, so this path is unreachable in production either way |
| Null-valued kept entry | Only reachable via a previously appended null-valued candidate; NPE at `kept.getValue()` when the scan reaches it without an earlier match | Identical: same scan order, same short-circuit on an earlier match, same receiver expression at :1546 | None. Also unreachable via `parseEmails` (values are `String.valueOf` of non-null); preexisting latent behavior, unchanged |
| Null `existing` / `incoming` lists | NPE on the seed loop / at the incoming loop, after seeding but before any candidate mutation | NPE inside `seedKeptEmails` (:1535) / at :1526 — same point relative to all mutations (none yet) | None observable (stack trace aside). Both callers (:1347, :1402) already null-guard `current` and pass non-null `parseEmails` results |

## Cognitive-complexity reduction — plausibility

The claimed reduction (formerly cognitive 22 on `mergeEmails`) is credible by hand-count, and the decomposition is real rather than cosmetic:

- `mergeEmails` (:1524-1530): one loop, no branches → ~1.
- `seedKeptEmails` (:1533-1541): loop + nested `if` + `&&` → ~4.
- `findKeptEmailByValue` (:1544-1551): loop + nested `if` → ~3.
- `addOrMergeEmailCandidate` (:1557-1573): `if (match == null)` + nested primary `if`, then flat type/primary `if`s → ~5.

The win comes from removing the three-level nesting (candidate loop → search loop → match `if`) and the `else` nesting around the match branch (now an early return), not from moving the whole body into one still-hot helper. Every new method sits well under the former score of 22. (Hand-count only — no analyzer was run on this host.)

## Hard-gate scans

- **Behavioral tests:** no test changes in the diff, and none are required for a behavior-identical extraction. The preexisting `ScimProvisioningAdaptorTest.emailsAddMergesInsteadOfOverwritingPrimaryAddress` (`ScimProvisioningAdaptorTest.java:1291-1328`) exercises the decomposition end-to-end through `patchUser`: no-match append of a secondary address, case-insensitive re-add of the existing address with `type`/`primary` (match branch, kept value retained, no duplicate), and no-match primary promotion demoting the previous primary (verified through the persisted `getUser` view). **Not rerun by this reviewer** — the implementer's background run of `ScimProvisioningAdaptorTest` was in progress; this verdict is conditional on it finishing green. If it fails, the gate reopens.
- **Cross-platform paths:** no filesystem/path code in the diff. PASS.
- **Copyright headers:** no new source files; the modified file's header is untouched by the diff. N/A.
- **Change-class closure:** pure internal refactor of a private static helper — no new beans, REST surface, WebUI, config keys, or packaging companions. Product docs: N/A (explicit pure-refactor exemption; no operator-visible behavior change). No rule/instruction files touched. No suppressions added, no secrets, no new shared/static state (helpers are stateless and operate on the caller-passed list, as before).
- **Javadoc accuracy:** :1518-1522 and the helper comments (:1532, :1543, :1553-1555) accurately describe seeding, first-match-wins, and demotion in both paths. PASS.

## Findings

### [BLOCK] — none

No semantic drift found in any of the audited paths: null candidate, null candidate value, null-valued kept entry, candidate-vs-kept mutation, primary demotion in both branches (including demote-before-add / demote-before-`setPrimary` ordering), blank-existing filtering, first-match and iteration order, and list aliasing are all preserved.

### Suggestion (non-blocking) — pin the match-branch mutations with a different type / a demotion-worthy primary

`ScimProvisioningAdaptorTest.java:1304-1313` — the match-branch re-add uses `type: "work"`, identical to the existing entry, and at that point no *other* entry is primary, so neither `match.setType(...)` to a changed value (:1566-1567) nor `demoteOtherPrimaries(merged, match)` sparing only the match while demoting a different primary (:1570) is observably asserted through the `mergeEmails` path (the filtered-promotion test at :1350 exercises the separate `replaceMatchingEmails` overload). Not blocking: both lines are textually identical to `origin/main`, parity here is proven by inspection, and the existing test does execute the branch. Optional follow-up: re-add the matched address with a different `type` and `primary: true` while a second entry is primary, and assert the type change and demotion.

### Preexisting note (non-blocking, unchanged by this diff)

The latent NPEs for a null `incoming` element or a null-valued appended candidate (see parity table) exist identically in `origin/main` and are unreachable through the only callers (`ScimProvisioningAdaptor.java:1347`, `:1402`, both fed by `parseEmails` :2629-2652). Recorded for completeness; no residual issue filed from this manual pass (no CLI machine rows were available to batch).

## Verdict

**APPROVE.** The decomposition is behavior-identical to `origin/main` on every audited path, the cognitive reduction is plausible and structurally genuine, and the existing behavioral test covers the refactored paths through the public `patchUser` surface. This approval covers the exact uncommitted diff reviewed and is conditional on the implementer's in-progress `ScimProvisioningAdaptorTest` run completing green; PR-stage checks and the independent LLM review recorded above remain the host's steps at PR time.

Reviewer made no production-code edits, no commit, no push, and ran no builds/tests. The only file written by this review is this report. Worktree kept as-is (implementer's task worktree; uncommitted change under review).
