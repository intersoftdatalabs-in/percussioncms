# Erlang review — #9167 `mergeUserInfoClaims` decomposition (manual)

Status: cli-unavailable, manual review

- Reviewer persona: Erlang (independent of the implementer). Canonical pointer stubs
  read in the worktree: `modules/ai-shared-develop/src/main/resources/agents/erlang-code-review.md`,
  `modules/ai-shared-develop/src/main/resources/skills/erlang-review/SKILL.md`, and the in-repo
  `.../skills/erlang-review/patterns.md`. The canonical `~/.local/share/mkd/agents/erlang/ERLANG.md`
  install (and the `~/.claude/skills/erlang/` mirror) is absent on this host, and
  `mkd-code-review` is not on PATH (verified) — recorded as manual review per the persona
  failure mode; no Ollama was started or referenced.
- Scope: worktree `.kilo/worktrees/9167-merge-userinfo`, branch `refactor/9167-merge-userinfo`,
  base `origin/main`, uncommitted working-tree diff — exactly one file:
  `projects/sitemanage/src/main/java/com/percussion/apibridge/SsoOidcLoginService.java`
  (82 insertions, 40 deletions; `git diff --check` clean).
- Issue row: #9167, `SsoOidcLoginService.mergeUserInfoClaims` cognitive complexity 30, decomposed
  into `collectUserInfoEmailBinding` + private record `UserInfoEmailBinding`,
  `shouldSkipUserInfoField`, and `emailVerifiedMayMerge`, claiming behavior identical to the
  pre-diff inline guards including the #9274 bound-pair email/email_verified rules.
- Builds/tests: **not rerun by this review** (dispatch instruction). The focused
  `SsoOidcLoginServiceTest` run is owned by the implementer and was in flight; this verdict is
  conditional on that run being green before commit.

## Verdict

**PASS — Erlang LGTM (manual), no in-diff BLOCK findings.** One non-blocking documentation
finding (§Findings). The decomposition is behavior-identical on every path checked below.

## Equivalence proof (diff vs `HEAD` baseline)

### 1. `collectUserInfoEmailBinding` snapshot — verbatim

`SsoOidcLoginService.java:949-977` reproduces the pre-diff pre-loop block statement-for-statement:
same `LinkedHashSet` seeding order (`effectiveEmailClaim(cfg.getEmailClaim())` then
`DEFAULT_EMAIL_CLAIM`, :951-953), same `LinkedHashMap` construction, same per-name loop
(:956-963: `hasUsableClaimValue` gate then `claimAsString` put for retained; unconditional
`textOrNull` put for UserInfo — null values preserved), and same
`retainedEmailVerifiedTrue` / `userInfoEmailVerifiedTrue` derivations (:964-970). It is invoked
exactly once, before the merge loop (:1032), matching the original snapshot-before-loop timing.
Call counts of `effectiveEmailClaim`, `claimAsString`, `textOrNull` are unchanged.

### 2. Guard order in `shouldSkipUserInfoField` — preserved

`SsoOidcLoginService.java:988-1004` evaluates, in the former inline order: reserved claims
(:990) → `email_verified` bound-pair rule (:993) → unbound-verified email-fill guard (:996-1002,
predicate operands in original order, original inline comment retained at :1000) →
already-present values via `hasUsableClaimValue(claims.getClaims(), name)` (:1003). Each original
`continue` maps to `return true` at the same decision point, and the caller still does
`if (shouldSkipUserInfoField(...)) continue;` (:1037) before the unchanged
`userInfoClaimValue(...)` extraction (:1040), null-skip (:1041-1043), builder fill (:1044-1045),
and log tail (:1047-1054). Short-circuit sequencing is identical: later guards (including the
`hasUsableClaimValue` call) are reached only when all earlier guards pass, exactly as the
original `continue` chain behaved — including for an `email_verified`-named field, where the
email-fill guard is still evaluated after the bound-pair rule passes.

### 3. `emailVerifiedMayMerge` — De Morgan equivalence, incl. empty-stream edge

`SsoOidcLoginService.java:1007-1021`.

- Non-empty retained branch (:1008-1017): predicate is verbatim —
  `retained.getValue() != null && userInfoEmails.get(key) != null &&
  retained.getValue().trim().equalsIgnoreCase(userInfoEmails.get(key).trim())` under
  `allMatch`, with the same `&&` short-circuit order guarding both dereferences. Original
  skipped when `!allMatch(...)`; new code returns `allMatch(...)` as may-merge and skips on
  `!mayMerge` (:993) — exact negation equivalence.
- Empty-retained else branch (:1020): original skipped iff
  `values.stream().allMatch(v -> v == null)`; new returns
  `values.stream().anyMatch(v -> v != null)`. By De Morgan, `¬∀v(v==null) ≡ ∃v(v!=null)`, and
  "may merge" is precisely the original non-skip condition. Edge cases line up one-for-one:
  all-null (incl. single `[null]`) → skip in both; any non-null → proceed in both; empty stream
  → original `allMatch` vacuously true ⇒ skip, new `anyMatch` false ⇒ skip. The empty case is
  in fact unreachable in production (the collector always inserts ≥1 entry because
  `DEFAULT_EMAIL_CLAIM` is always added, :951-963), but the equivalence holds even hypothetically.
  Stream prefix examined before short-circuit is the same in both forms; predicates are pure.

### 4. Evaluation order / side effects — none introduced

All extracted predicates are pure reads (`contains`, `get`, `trim`, `equalsIgnoreCase`,
`hasUsableClaimValue` at :1197-1214 and `textOrNull` at :1367-1373 are read-only helpers,
unchanged). The binding maps/sets are built in the collector and never mutated afterward; the
merge loop mutates only the separate `JWTClaimsSet.Builder` (:1033), so repeated
`shouldSkipUserInfoField` calls see a stable snapshot, as with the original locals. No logging,
I/O, or claim-value exposure was added (values still never reach logs, :1048).

### 5. Record visibility — correctly encapsulated

`UserInfoEmailBinding` is a `private record` nested in the service (:936-941; implicitly
static). Its only construction and uses are the private collector and the two private
predicates in the same class; nothing leaks into any API. The mutable `Set`/`Map` components are
safe here precisely because visibility is private and all consumers are read-only — and a
defensive `Map.copyOf`/`Set.copyOf` would be wrong, as `userInfoEmails` legitimately holds null
values. Advisory only: the generated record `toString()` would expose addresses, so the binding
must never be logged (it is not).

## Findings

- **[BLOCK] None.** No in-diff correctness, security (#9274 bound-pair), null-dereference,
  ordering, or side-effect defect found.
- **[NON-BLOCKING] `SsoOidcLoginService.java:926-941` — stacked Javadocs.** The block at
  :926-930 ("Merges subject-verified UserInfo claims into the ID-token claims (#9274)…") is the
  former Javadoc of `mergeUserInfoClaims`, left behind when the record was inserted between it
  and the method; it now sits directly above `UserInfoEmailBinding` (whose own Javadoc is
  :931-935), while `mergeUserInfoClaims` itself (:1023) carries only the retained inline
  bound-pair comment (:1025-1031). Runtime impact: none. Generated Javadoc may misattach the
  merge description to the record and leave the method undocumented. Recommend moving the
  :926-930 block to above `mergeUserInfoClaims` opportunistically; not a gate blocker.
- Note (no action): the #9274 bound-pair rationale is now restated at :979-987 and retained at
  :1025-1031. Harmless duplication from preserving the original warning at its original site.

## Gate checklist

- Behavioral test companion: pure refactor, no new logic — the existing `SsoOidcLoginServiceTest`
  UserInfo-fallback (#9274) cases are the regression net and exercise both `emailVerifiedMayMerge`
  branches and both guard directions (fill-on-match, different-address rejection, mirror
  unbound-flag, pair-merges-when-verified, `usernameClaim=email` standard-claim path;
  test file from §1250 onward). No new test required for a behavior-identical extraction; the
  implementer's focused run (in flight, not rerun here) must be green before commit.
- Cross-platform paths/IO: not touched — N/A, no finding.
- Product docs: pure refactor with no behavior change — N/A per AGENTS.md exceptions.
- Secrets/logging: unchanged; no claim values logged.
- Rule/instruction files: untouched by the diff.
- Preexisting machine findings: none recorded (CLI unavailable on host; no residual rows from
  this manual pass). `bugs_found` (in-diff) = 0.
