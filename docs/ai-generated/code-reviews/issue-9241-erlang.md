# Issue #9241 pre-push local code review (Erlang)

## Round 2 (final) — mkd-code-review machine gate

## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 21 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:309` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:318` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

### Codex review (round 2)

No actionable defects were identified in the changes. All 38 SsoIdpSection tests passed; REST test execution was blocked by the environment's JVM agent-attachment restriction.

## Round 1 — findings fixed in follow-up commit 14c538101f

### Codex review (round 1)

The username override can bypass the existing verified-email account-selection safeguard. The preview also retains stale successful results after failures and exposes untranslated explanatory text. All 37 focused SsoIdpSection tests passed, but they do not cover these cases.

Full review comments:

- [P1] Preserve email verification when overriding the username claim — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261227T143140Z/projects/sitemanage/src/main/java/com/percussion/apibridge/SsoOidcClaimResolution.java:88-91
  When an administrator sets `usernameClaim` to `email` (or the configured email claim), this branch accepts that address without checking `email_verified`. For example, claims containing `email: "admin@example.com"` and `email_verified: false` resolve to that account instead of falling through to `sub`. Since `mapClaims` accepts existing users with roles, an IdP allowing self-asserted, unverified addresses can consequently authenticate someone as an existing CMS user. Apply the verified-email guard when the username override selects an email claim, or reject that configuration.

- [P2] Clear the previous result before rerunning the preview — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261227T143140Z/WebUI/src/main/ts/admin/sso/SsoIdpSection.tsx:642-645
  After a successful preview, rerunning with valid JSON that the server rejects, such as an invalid claim-name override, leaves the previous successful result visible alongside the new error. The displayed username and granted roles then describe the previous inputs, not the failed preview. Clear `previewResult` when starting a new request so failed reruns cannot retain an obsolete success result.

- [P2] Localize the preview explanations and summary messages — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261227T143140Z/WebUI/src/main/ts/admin/sso/SsoIdpSection.tsx:1512-1515
  For non-English sessions, the preview still renders its summary messages and unmatched-mapping explanations in English: the server constructs fixed English strings and these elements display them directly. Even every successful preview includes the untranslated dry-run notice. Return reason/message codes with parameters and render them through TMX `message()` helpers, as required by [WebUI/AGENTS.md:147](WebUI/AGENTS.md#L147); include the `outcome.reason` rendering in the same correction.

## Round 3 (final, after live-C5 wire-format fixes)

### mkd-code-review machine gate

## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 23 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:309` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:318` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

### Codex review (round 3)

No actionable defects were identified in the changes relative to the supplied merge base. All 50 focused frontend tests passed; Java builds and live-CMS tests were not rerun.
