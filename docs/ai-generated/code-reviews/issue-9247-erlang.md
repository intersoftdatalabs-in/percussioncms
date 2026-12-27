# Erlang review: issue #9247 adjudicate & restore 14 disabled unit tests in modules/utils

**Branch:** `fix/issue-9247-adjudicate-disabled-utils-tests`
**Date:** 2026-12-27
**Reviewer persona:** Erlang (strict, independent of implementer)
**Recommendation:** approve
**Gate:** May commit/push: **yes**

## Static analysis (mkd-code-review --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 14 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review

Codex review unavailable (usage limit); fell back to `agy --mode plan --model gemini-helium-low`.

### LLM review (agy / gemini-helium-low)

Review of `git diff origin/main...HEAD` (`71af78102c`, 14 files in `modules/utils`): **no actionable regressions**.

### Summary of verified changes
- **Production fixes**
  - [PSAbstractXmlConnectors.java](modules/utils/src/main/java/com/percussion/utils/container/PSAbstractXmlConnectors.java#L167-L171): Replaces `newServiceEl.appendChild(newconnector.toXml(properties))` (which threw `WRONG_DOCUMENT_ERR`) with `PSXmlDocumentBuilder.copyTree(...)` into `newDoc`.
  - [PSXmlValidator.java](modules/utils/src/main/java/com/percussion/xml/PSXmlValidator.java#L67-L74): Passes the XSD as a try-with-resources stream-backed `InputSource` with `setSystemId(SchemaFile.toURI().toString())`, avoiding Xerces resolving a URL string through the hardened no-op entity resolver.
- **Test restorations (12 files)**
  - System properties (`rxdeploydir`, `user.dir`, `user.home`) and `PSEncryptor` / `PathUtils` static state are properly isolated and restored in `@AfterEach`.
  - Temp files use `@TempDir` and portable `Path.resolve(...)` APIs; streams use try-with-resources and explicit `StandardCharsets.UTF_8`.
  - Assertions were strengthened from stdout/broken checks (reference-equality on `byte[]`, `assertEquals` on DOM nodes, swallowed `IllegalArgumentException`) to real behavioral checks.
