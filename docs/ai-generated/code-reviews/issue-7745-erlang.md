## Summary

Machine analysis found **7** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
- In-diff: 0 finding(s); preexisting: 7
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: system/src/main/java/com/percussion/server/PSServer.java:1265 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1265)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: system/src/main/java/com/percussion/server/PSServer.java:1302 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1302)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: system/src/main/java/com/percussion/server/PSServer.java:1731 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1731)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: system/src/main/java/com/percussion/server/PSServer.java:1758 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1758)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 5 -- Severity: bug

- File: system/src/main/java/com/percussion/server/PSServer.java:1759 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1759)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 6 -- Severity: suggestion

- File: system/src/main/java/com/percussion/server/PSServer.java:394 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `init` cognitive=24 (max 15), cyclomatic=20 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 7 -- Severity: suggestion

- File: system/src/main/java/com/percussion/server/PSServer.java:3964 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `configurationUpdated` cognitive=18 (max 15), cyclomatic=18 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

The new tests can alter JVM-wide security state on supported JDK 21 configurations. The intentional security fallback also lacks the required operator-facing documentation.

Full review comments:

- [P2] Isolate tests that install a real SecurityManager — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261206-b/system/src/test/java/com/percussion/server/PSServerSandboxSecurityTest.java:36-37
  On JDK 21 with `-Djava.security.manager=allow`, this test installs a JVM-wide SecurityManager without restoring it. Subsequent tests can fail with access denials, and even removing the manager can be denied by the default policy. The new extension test also incorrectly expects installation to throw in this environment. Run these scenarios in isolated subprocesses with explicit runtime settings, distinguishing supported installation from unsupported-runtime fallback. JDK 21 is the required baseline ([system/AGENTS.md:57](system/AGENTS.md#L57)).

- [P2] Document the unsandboxed startup behavior for operators — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261206-b/system/src/main/java/com/percussion/server/PSServer.java:627-632
  When SecurityManager installation is unsupported, startup now continues without sandbox restrictions even when the configured setting requests them. No `product-docs/` update accompanies this operator-visible security change; a runtime warning and JavaDoc are not sufficient preparation for an upgrade. Document the affected runtimes, ignored setting, and extension trust implications under `product-docs/8.2/`, as required by [AGENTS.md:239–246](AGENTS.md#L239-L246).

### Dispositions (author)

- [P2] test isolation: not applied. Premise is stale — `system/AGENTS.md:57` still cites JDK 21, but slice-1 (#7669) moved the toolchain to 25 and the root-pom enforcer requires JDK 25+, so the suite only runs where `setSecurityManager` unconditionally throws and no JVM-wide state can be installed. No subprocess isolation needed; stock Surefire passes no `-Djava.security.manager=allow`.
- [P2] product-docs: accepted as residual. Operator-docs for the epic (including the sandbox warning) are owned by seated follow-on slice-2b (#7746, "remaining product-docs"); adding `product-docs/8.2` pages here would split that scope. Interim coverage: loud startup warning + helper JavaDoc.
