## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
- In-diff: 1 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/RoleAdaptor.java:706 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `browseRoles` cognitive=31 (max 20), cyclomatic=17 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

Codex review: unavailable (usage limit reached; no login attempted). Fell back to agy (gemini-helium-low), plan mode.

### LLM review (agy / gemini-helium-low)

Round 1: [BLOCK] URLDecoder double-decode of an already-decoded % pattern threw IllegalArgumentException — fixed (Charset overload + verbatim fallback, then %XX-gated decode) with pinning tests. Round 2: no [BLOCK]; two [NON-BLOCKING] decode edges — closed by the %XX gate. Round 3 (final diff):

Reviewed `git diff origin/main...HEAD` (7 files, 390 insertions, 7 deletions).

### Findings

- **[NON-BLOCKING]** [RolesResource.java](rest/src/main/java/com/percussion/rest/roles/RolesResource.java#L396-L417) — `decodeFindRolesPattern` uses a `%XX` hex heuristic to decide whether to call `URLDecoder.decode`. If a container delivers an already-decoded pattern that happens to contain `%` followed by two hex digits (e.g. `%ab%` or `%25`), it will be decoded a second time and any `+` in that same pattern will be converted to a space. This is inherent to heuristic decoding without knowing the container's decoding state, and the test suite explicitly covers the common `%thor%` / `a+b%` cases.

No `[BLOCK]` findings. Product documentation ([rest.md](product-docs/8.2/developer/rest.md#L875)), `IRoleAdaptor` contract Javadoc, `RoleAdaptor.likeMatches` (iterative, `Locale.ROOT`, no ReDoS), and unit tests ([RolesResourceFindRolesTest.java](rest/src/test/java/com/percussion/rest/roles/RolesResourceFindRolesTest.java), [RoleAdaptorFindRolesTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/RoleAdaptorFindRolesTest.java)) are all in good shape.
