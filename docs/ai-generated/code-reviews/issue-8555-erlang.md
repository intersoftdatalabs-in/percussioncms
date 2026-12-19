# Erlang pre-push review — issue #8555

Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (LLM stage skipped by `--machine-only`; no Ollama). Sanitized via `scripts/sanitize-erlang-review.py`.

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

### LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed `git diff origin/main...HEAD` (`d30a65b9ca`) across [PSTemplateDao.java](projects/sitemanage/src/main/java/com/percussion/pagemanagement/dao/impl/PSTemplateDao.java) and [PSTemplateThumbPathTest.java](projects/sitemanage/src/test/java/com/percussion/pagemanagement/dao/impl/PSTemplateThumbPathTest.java) against [AGENTS.md](AGENTS.md) and [projects/sitemanage/AGENTS.md](projects/sitemanage/AGENTS.md):

**no actionable regressions**

Verification summary:
- **Path portability & suppression**: `joinTemplateImageLogicalPath` cleanly isolates the `/` servlet-root URL join with a properly formatted and justified `mkd-code-review[paths.hardcoded_sep]` suppression ([PSTemplateDao.java](projects/sitemanage/src/main/java/com/percussion/pagemanagement/dao/impl/PSTemplateDao.java#L991-L994)), while `resolveTemplateImageFile` and `getImgPath` probe disk via portable NIO `Path`/`Files` APIs ([PSTemplateDao.java](projects/sitemanage/src/main/java/com/percussion/pagemanagement/dao/impl/PSTemplateDao.java#L1007-L1032)).
- **Behavioral tests & cleanup**: [PSTemplateThumbPathTest.java](projects/sitemanage/src/test/java/com/percussion/pagemanagement/dao/impl/PSTemplateThumbPathTest.java) covers logical-path joining, portable `Path` resolution, all three `getTemplateThumbPath` lookup fallbacks (site name, `<id>-template`, `AnySite` + notification), and miss/null/blank cases using `@TempDir`, `Path` assertions, and `@AfterEach` restoration of `PSServer.setRxDir`.
- **Repo gates**: New test file carries the `2026 Intersoft Data Labs, Inc.` Apache 2.0 header; internal portability fix with no operator/UI/API surface change is exempt from `product-docs/`.
