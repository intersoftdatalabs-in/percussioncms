# Erlang pre-commit review — #9167 `ScimProvisioningAdaptor.patchUser` extraction

**Status: cli-unavailable, manual review**
**Gate verdict: APPROVE (LGTM for commit of this exact diff) — no [BLOCK] findings.** Approval is conditioned on the implementer's in-flight focused test (`ScimProvisioningAdaptorTest`) completing green before commit, with no further edits to the diff after this review. Tests were not rerun by the reviewer (host instruction: implementer is running them).

## Scope

- Worktree branch: `refactor/9167-patch-user`, base `origin/main` (change uncommitted).
- Diff reviewed: `projects/sitemanage/src/main/java/com/percussion/apibridge/ScimProvisioningAdaptor.java` only (+89/−63, single modified file per `git status`): the per-op PATCH dispatch formerly inline in the `patchUser` loop (lines 464–531 at base) is extracted to `applyUserPatchOp` (lines 504–568), returning a new private `PatchOutcome` record (lines 489–497). `patchUser` itself is now the loop + accumulation fold (lines 456–482). Compared line-by-line against the `origin/main` body of `patchUser`.
- Persona/CLI: the `mkd-code-review` CLI is not on PATH on this host and the canonical `~/.agents/skills/erlang/` install (ERLANG.md/PATTERNS.md) is absent, so per the Erlang failure-mode rule this is a manual review against the in-repo pointer (`modules/ai-shared-develop/src/main/resources/agents/erlang-code-review.md`), the strict gate (block only on real in-diff bugs, missing/vacuous behavioral tests, or non-portable path/file I/O), and the #9167 manual-review precedents in this directory (e.g. `9167-first-unquoted-delimiter-erlang.md`). No CLI stdout existed, so there was nothing to pipe through `scripts/sanitize-erlang-review.py`; this report contains no raw CLI output, home paths, or provider identifiers.
- Independent LLM review (`codex` / `agy` fallback, §4a): unavailable on this host (neither binary on PATH). Recorded, not blocking this pre-commit verdict; PR-stage dual approval remains the host's step.

## Equivalence proof (reviewer-derived, not taken on trust)

The switch cases, guards, error messages, and mutations in `applyUserPatchOp` are textually verbatim from the base loop body (verified by diff inspection); the only structural changes are (a) `continue` → `return PatchOutcome…`, (b) the two `newPassword` assignments → `PatchOutcome.password(…)` returns, and (c) the caller-side `if (outcome.passwordTouched()) newPassword = outcome.newPassword();` fold (lines 468–470). Per-branch equivalence:

| Path | Base (`origin/main` loop body) | New (lines 506–567) | Same |
|------|-------------------------------|---------------------|------|
| Pathless (`patch.path().isEmpty()`) | `applyPathlessUserPatch(...)`; assign only if non-null; `continue` | Same call (line 509–510); non-null → `password(...)`, null → `none()` (line 511) | yes |
| Whole-enterprise URN path | `applyWholeEnterprisePatch(..., false)`; `continue` | Same call (line 515); `return none()` (line 516) | yes |
| `active` / `displayname` / `name` / `externalid` / `username` / enterprise-scalar / `manager` / `emails` / `groups` cases | Guard then mutate `working`; fall through loop iteration | Identical guard/mutation text; fall through to `return none()` (line 567) | yes |
| `password` case | Guard (`remove` → throw), then `newPassword = requirePasswordValue(op.getValue())` | Identical guards; `return PatchOutcome.password(requirePasswordValue(op.getValue()))` (line 563) | yes |
| `default` | `invalidPath("Unsupported user PATCH path: " + patch.path())` | Identical throw (line 565) | yes |

Arrow-switch cases do not fall through, and the `return` in the `password` case evaluates `requirePasswordValue(...)` before returning — the same evaluation point as the base assignment. The `username` case still reads `existing.getName()` (line 549), now via the `existing` parameter passed unchanged from the caller; the pathless call still passes `existing.getName()` evaluated in the caller frame (line 510). No argument, receiver, or ordering changed.

### Password accumulation semantics (the `passwordTouched` flag)

Claimed invariant, verified: the accumulator obeys the same recurrence in both versions — `newPassword_i = touched_i ? value_i : newPassword_{i-1}`, starting from `null` (line 464), applied exactly once after the loop iff non-null (lines 477–479).

- **Pathless non-null overwrite:** base assigned `newPassword = pathlessPassword` only when non-null, overwriting any earlier password op. New: line 511 returns `password(pathlessPassword)` only in the non-null branch, and the caller assigns unconditionally on `touched` — identical overwrite. Pathless null → `none()` → accumulator preserved — identical to the base null-guard. (Inside `applyPathlessUserPatch`, lines 1045/1084/1089, its own accumulator is assigned only via `requirePasswordValue`, so its non-null return is always a real password; untouched by this diff.)
- **`password` op assigning even if the helper returned null:** verified unreachable — and harmless if it were reachable. `requirePasswordValue` (lines 998–1004) never returns null: `requireScalarString(null, …)` yields null (line 1012–1014) but `StringUtils.isBlank(null)` is true, so it throws `invalidValue("password value is required")`; blank strings throw the same; Map/Collection values throw in `requireScalarString` (lines 1015–1017). Every successful return is a non-blank string. Moreover, even hypothetically, the caller assigns `outcome.newPassword()` unconditionally when `touched` is true (lines 468–470), mirroring the base unconditional assignment — so semantics match in both the reachable and hypothetical cases.
- **All other ops** (including the whole-enterprise URN op and every non-password switch case) return `none()` and preserve the accumulator — identical to base `continue`/fall-through.

## Exception propagation and ordering

- `validatedPatchOperation(op)` remains in the caller, evaluated before `applyUserPatchOp(...)` on every iteration (lines 466–467) — including for a null op, which still fails 400 `invalidValue` before any dispatch (pinned by `patchUserNullOperationIs400Not500`, test line 1068). The helper receives the already-validated `PatchOperation`; validation is not repeated or reordered.
- Within the helper, the guard order is preserved exactly: pathless → whole-enterprise URN → `parsePatchTarget` → switch. No `try`/catch was added anywhere; a `ScimException` from any helper propagates straight out of `patchUser`, so `replaceUser`/`applyPassword` are not reached — identical to base. Mutations already applied to the working copy in earlier ops are likewise discarded (no persistence call) in both versions.
- **Monitor scope unchanged:** `synchronized (mutationMonitor("user", id))` at line 457 still wraps load, precondition check, the whole loop (hence every helper call, same thread), `replaceUser`, and `applyPassword`. `applyUserPatchOp` acquires no monitor of its own. The atomicity comment at lines 472–475 remains accurate.

## Record visibility / API surface

`PatchOutcome` is a `private record` nested in the adaptor (line 489), mirroring the existing private `PatchOperation` (line 801) and `PatchTarget` (line 809) records in the same class. Nested records are implicitly static; the `none()`/`password()` factories are declared inside the private record and are effectively private. No public or package-visible surface changes; `applyUserPatchOp` is a private instance method (line 504) with exactly one call site. No bean wiring, REST contract, or cross-module type is touched.

## Cognitive-complexity plausibility

The base row is documented in `docs/ai-generated/code-reviews/issue-9315-erlang.md:53`: `patchUser` cognitive=29, cyclomatic=15 (max 20). Directionally the reduction for the named method is credible and large: `patchUser` now contains only the empty-ops guard, the `for` loop, the `passwordTouched` fold, and the post-loop null guard — a Sonar-style estimate of ~5–6, well under max 20. The extracted helper genuinely loses complexity rather than merely relocating it: every branch drops one nesting level (the loop) worth ~1 point each across ~8 guarded branches, and the base nested `if (pathlessPassword != null)` guard becomes a ternary return. A Sonar-style estimate for `applyUserPatchOp` lands in the high teens — plausibly at or just under max 20, but this is **unverified** because the CLI is absent on this host (see Suggestion 1). The Javadoc at lines 499–502 claims only the historical value ("formerly … cognitive 29"), which is accurate, and asserts no new measured number — no doc overclaim.

## Tests / hard-gate scans

- **Behavioral tests:** no new tests, correctly for a pure verbatim-move refactor whose behavior is pinned by existing tests through the public `patchUser` surface. `ScimProvisioningAdaptorTest.patchUserActiveFalseBumpsAndPasswordApplies` (lines 1043–1056) pins the load-bearing accumulation case — a non-password op followed by a `password` op in one call, with the password applied (asserted via the `passwords` map) after the replace fold; `patchUserNullOperationIs400Not500` (lines 1068–1074) pins validate-before-dispatch; the bogus-path `invalidPath` assertion (lines 1062–1064) pins the `default` case; dozens of further `patchUser` call sites (lines 782–2364) pin pathless, enterprise, manager, emails, and groups cases through both old `continue` paths. These are behavioral assertions, not source grepping. The implementer's focused run of `ScimProvisioningAdaptorTest` was in flight at review time and was not rerun per host instruction; approval above is conditioned on it finishing green.
- **Credential leak surface:** no logging or auditing added; the password value still flows only into `applyPassword` after the replace (lines 477–479) and is never in the returned `ScimUser`. AUDIT redaction behavior untouched.
- **Cross-platform paths:** no filesystem/path code in the diff (SCIM logical paths only). PASS.
- **Change-class closure:** pure internal refactor of a private dispatch — no new beans, REST surface, WebUI, config keys, packaging, or product-docs companions required (pure-refactor exemption). No rule/instruction files touched, no suppressions added, no new production source files (copyright gate N/A).

## Findings

### [BLOCK] — none

No in-diff bugs. Behavior is identical to `origin/main` for every op kind and every multi-op password-accumulation sequence, by the per-branch table and recurrence above; exception order, monitor scope, and error messages are unchanged; the new record is private with a single call site.

### Suggestion 1 (non-blocking) — helper cognitive value not re-measured

`ScimProvisioningAdaptor.java:504` — `patchUser` plausibly drops from 29 to ~6, but the extracted `applyUserPatchOp` is estimated only in the high teens and has not been measured with the CLI absent. The host should re-measure at the PR gate / cycle-verify; if the helper exceeds max 20 it becomes a `complexity.cognitive` suggestion (p8 residual candidate, e.g. splitting the `password`/`username` guards), not a behavior defect, and does not retroactively block this diff.

### Suggestion 2 (non-blocking) — pin the accumulation sequence directly

`ScimProvisioningAdaptorTest.java:1043` region — existing tests pin each branch, but no current test asserts the specific sequence *password op → pathless op with no password* (or *pathless-with-password → later non-password op*) in a single call, which is exactly the sequence the `passwordTouched` flag exists to protect against a future simplification to unconditional assignment. Worth adding as hardening in a follow-up; not blocking, because equivalence here is proven by construction and each branch is already pinned.

### Nit — line length

`ScimProvisioningAdaptor.java:511` — the ternary return is 102 columns, over the 100-column format width. Spotless is explicitly optional (not a pre-PR gate) per root `AGENTS.md`, so this is recorded as a nit only; wrap it if/when formatting is applied.

## Verdict

**APPROVE.** The extraction is behavior-identical to `origin/main` — verbatim switch/guards/messages, validated-before-dispatch order and `synchronized` scope unchanged in the caller, and the `passwordTouched` fold reproduces the base accumulation recurrence exactly (including the unreachable-but-harmless null-password case, since `requirePasswordValue` at lines 998–1004 can never return null). The cognitive reduction of the named `patchUser` row (29 → ~6 estimated) is plausible, with re-measurement of the helper deferred to the host (Suggestion 1). This verdict covers the pre-commit gate for the exact uncommitted diff reviewed, conditioned on the implementer's running focused test (`ScimProvisioningAdaptorTest`) reporting green before commit and no further edits after this review.

Reviewer made no production-code edits, no commit, and no push, and ran no builds. Worktree kept as-is (implementer's task worktree).
