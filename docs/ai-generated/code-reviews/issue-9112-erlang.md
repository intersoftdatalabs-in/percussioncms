# Erlang review — issue #9112 (SsoSingleLogoutService complexity refactor)

Machine-only run (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`); LLM stage skipped per machine-only mode (no local Ollama). Codex review was unavailable (usage limit); the agy fallback below was used instead.

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-helium-low)

Codex (`codex review --base origin/main`) was unavailable (usage limit), so the agy fallback in read-only plan mode was run. Sanitized output:

no actionable regressions

Reviewed `git diff origin/main...HEAD` (`7c8433aff3` — `fix(sitemanage): extract SsoSingleLogoutService complexity helpers (#9112)`):

- [SsoSingleLogoutService.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSingleLogoutService.java): Straightforward helper extractions (`findUsableSamlConfig`, `isUsableSamlConfig`, `resolveIdpPublicKey`, `resolveVerifiedPayload`, `isLogoutRequestRoot`, `hasAllowedSignedInfo`, `isAllowedReference`, `areAllowedTransforms`, and `registerRootId`) preserve existing validation logic. Replacing recursive `registerIds` with `registerRootId` matches `hasAllowedSignedInfo` (which only admits `""` and `"#" + rootId`) and avoids registering non-root `ID` attributes. `isLogoutRequestRoot` also adds a null guard on `root`.
- [SsoSingleLogoutServiceTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/SsoSingleLogoutServiceTest.java): Added 4 focused behavioral tests covering invalid/unknown provider IDs, missing identity (`NameID`/`SessionIndex`), whole-document POST XML signatures, and rejection of POST signatures over a non-root element.

*Note: Tests were not executed as part of this diff-only review.*
