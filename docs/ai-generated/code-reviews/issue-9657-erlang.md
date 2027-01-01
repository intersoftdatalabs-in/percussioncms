# #9657 — pre-push local code review

- Branch: `fix/issue-9657-admin-sso-sessions` (base `origin/main` `1dc0344b75`)
- Head reviewed: `78de6c010e` (impl `65fdc6bc93` by seat5 `work@muse-ember-1.1`; P1-fix commits
  `e160194268` + `78de6c010e` by seat8 `work-deepseek@deepseek-v4.1-flash`)
- Tool: `mkd-code-review analyze --pack percussion --git-base origin/main --machine-only`
  (LLM stage skipped per operator direction: no local Ollama) + independent
  `codex review --base origin/main` (primary; `agy` fallback not needed)

## Static gate (`mkd-code-review`, machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 32 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Independent LLM review — Codex (round 3, on final head `78de6c010e`)

Global sign-out can leave remote sessions authenticated through callback races, username-casing differences, or failed pending-login cancellation. The two focused frontend test files passed all 40 tests, but they do not cover these server-side enforcement gaps.

Full review comments:

- [P1] Bind session issuance to the pre-revocation session version — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261231T060344Z/projects/sitemanage/src/main/java/com/percussion/apibridge/AuthReadinessAdaptor.java:774-777
  If an OIDC callback on another node finishes `registerUnlessRevoked` just before this operation removes registrations, it can still be evaluating login policy when the cancellation and version bump complete. It then calls `finalizeAuthenticatedSession`, which reads and stamps the newly bumped version, creating a valid session after the administrator received a successful sign-out response. The tombstones are only checked during registration, and local termination cannot reach the other node. Bind finalization to the handshake's original session generation so this interleaving cannot issue a surviving session.

- [P1] Revoke every casing used by the target account's sessions — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261231T060344Z/projects/sitemanage/src/main/java/com/percussion/apibridge/AuthReadinessAdaptor.java:775-776
  On a case-sensitive database, an SSO session authenticated as `Alice` can survive revocation of the canonical CMS user `alice` on another node. SSO role lookup accepts case-insensitive names and preserves the claim's casing in the authenticated subject, while `findSessionVersion` looks up `PSAccountSecurity` by the exact supplied name. This call therefore bumps `alice` while subsequent requests still resolve the unchanged version for `Alice`; deleting its registration does not invalidate the remote HTTP session. The new pending-transaction cancellation query likewise uses exact-case equality. Normalize account keys consistently or explicitly revoke all captured variants.

- [P2] Surface failures to cancel pending login transactions — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261231T060344Z/projects/sitemanage/src/main/java/com/percussion/apibridge/AuthReadinessAdaptor.java:810-815
  If cancellation fails transiently but the subsequent version bump succeeds, this catch reports zero cancellations and the endpoint still reports successful global sign-out. A pending MFA challenge on another node can then complete: `PSAuthServlet.finalizeMfaSession` neither checks the account tombstone nor compares a pre-challenge session version, and its finalizer stamps the current version. Consequently, the remaining enforcement steps do not provide the fallback claimed here. Propagate cancellation failure rather than reporting complete success, or enforce revocation again during MFA completion.

### Review rounds (disclosed)

| Round | Head | Findings | Disposition |
|-------|------|----------|-------------|
| 1 | `65fdc6bc93` | 2× P1 (in-flight sign-in with no registration row; pending MFA login-tx on another node), 1× P2 (lock ordering) | P1s fixed in `e160194268` (account-scoped revocation tombstones + `cancelPendingLoginTxForUser`); P2 fixed in `78de6c010e` (shared-store steps commit before local session monitors) |
| 2 | `e160194268` | 1× P1 (lock ordering, promoted from round-1 P2), 1× P2 (session user-name casing in listing/removal queries), 1× P1 (session-finalization race) | Lock ordering + query casing fixed in `78de6c010e`; finalization race adjudicated preexisting (#9534) → residual #9727 |
| 3 | `78de6c010e` | 1× P1 (finalization race), 1× P1 (SESSION_VERSION / login-tx key casing), 1× P2 (swallowed pending-tx cancel failure) | Finalization race → residual #9727; SESSION_VERSION/cancel-key casing + cancel failure propagation → residual #9728 |

### Adjudication — why the round-3 P1s are preexisting and do not block this PR

1. **Session-finalization fence.** `origin/main` (`1dc0344b75`) already orders the OIDC callback's
   `registerUnlessRevoked` (`PSSsoAuthServlet.java:1006`) before
   `sessionFinalizer.finalizeSession` (`PSSsoAuthServlet.java:1083`), and
   `PSSecurityFilter.finalizeAuthenticatedSession` stamps the current `SESSION_VERSION` — the
   identical interleaving window exists today for the `#9534` back-channel logout. The remediation
   belongs in `PSSecurityFilter` / MFA finalization (outside this diff) and is tracked in #9727.
2. **SESSION_VERSION / pending-tx key casing.** `PSAuthSecurityDao.findSessionVersion` /
   `incrementSessionVersion` (`PSAuthSecurityDao.java:676+`) predate this change and are shared by
   every `SESSION_VERSION` caller; #9657 uses the same `incrementSessionVersion(cleanTarget)` as
   the sibling admin endpoints. Registration listing/removal was normalized case-insensitively in
   this PR (`78de6c010e`); the version-key normalization and pending-tx cancel failure propagation
   are tracked in #9728.

Gate: **PASS** — 0 static findings; 0 un-fixed in-diff blockers; 2 preexisting residuals filed
(#9727, #9728).

## Reseat re-review (cycle `stonemonkey-20270101T000913Z`, rebase onto `origin/main` `f3b070f89c`)

The prior attempt's branch (`7570846`) was blocked only on C5 cell contention. This reseat
rebased it onto current `main` (resolving unions with merged #9400/#9660/#9706/#9728 work:
kept main's case-insensitive `cancelPendingLoginTxForUser` and dropped the branch duplicate
interface method; parity pins 581/371 → 587/377; i18n cache union-resolved). One in-diff
defect found and fixed during the audit: literal NUL bytes in the panel's SSO-session row
`key` template (file read as binary) → printable `|` separators (`8f019cd57`).

Residual status update since the rounds above: the finalization fence (#9727) and the
`SESSION_VERSION`/pending-tx DAO casing (#9728) have since merged to `main`. The remaining
adaptor-half items are tracked in #9751 (blocked-by this PR): propagate pending-login-tx
cancellation failure instead of reporting success (items 2–3 of #9751 — store/registry
case-insensitive keys — already land in this diff).

### Static gate (rerun on rebased head)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 31 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review

LLM review (codex): unavailable (codex hit its usage limit during review, 2027-01-01; fallback agy used per work contract).

### LLM review (agy / gemini-helium-low)

I reviewed the diff against `origin/main` (`f3b070f89c`).

#### Review summary

**No actionable regressions.** Authorization/guardrails, concurrency/lock ordering,
revocation semantics (subject + account tombstones, case-insensitive matching), and the
frontend wire contract (metadata-only mapping, JAXB unwrap, stale-response guards, step-up
retry, no NUL separators) were checked with no in-diff findings.
