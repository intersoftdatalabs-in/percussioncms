## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 18 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/test/java/com/percussion/category/web/service/PSJerseyRestClient.java:112 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 112)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: projects/sitemanage/src/test/java/com/percussion/dashboardmanagement/web/service/PSGadgetUserServiceTest.java:149 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 149)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

codex review: unavailable (usage limit reached); fell back to agy in read-only plan mode.

```text
no actionable regressions

Reviewed `git diff origin/main...HEAD` (commit `a6eeb30d60`, 18 files in `projects/sitemanage/`: 3 small fixes + 16 adjudicated/restored `@Disabled` test classes):
- `projects/sitemanage/src/main/java/com/percussion/activity/service/impl/PSTrafficDataHandler.java`: properly unwraps `Optional` fields (`granularity`, `trafficRequested`) before populating the lookup map.
- `projects/sitemanage/src/test/java/com/percussion/category/web/service/PSJerseyRestClient.java`: lazily initializes the JAX-RS `Client` behind a `synchronized` accessor so loading the class doesn't require a provider on the classpath.
- `projects/sitemanage/src/test/java/com/percussion/user/web/service/PSUserServiceRestClient.java`: calls `super.delete(...)` in `clearHomepageOverride` to avoid double-prefixing the path.
- Restored test classes are hermetic (loopback `HttpServer`, fixture/unit coverage) with no remaining `@Disabled` placeholders, empty tests, or cross-platform path portability issues.
```
