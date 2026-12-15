# Pre-push local code review — issue #8181

Static gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`): **approve, 0 in-diff findings** (1 preexisting `paths.hardcoded_sep` at `ExtensionAdaptor.java:221` — FQN logical-separator construction, out of scope).

## Static gate (sanitized)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 29 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ExtensionAdaptor.java:221 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 221)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

First pass found 3 [BLOCK] items (Playwright step-0 assertions, custom-handler mid-keystroke unmount, stale hidden-field payload leak); all fixed and re-verified. Re-review verdict:

No actionable regressions (`[BLOCK]` findings: 0).

Reviewed `git diff origin/main...HEAD` (empty) and `git diff --cached` (13 files: `ExtensionAdaptor.java`, `ExtensionsResource.java`, WebUI API/panel/messages, Vitest/JUnit tests, Playwright spec, and `product-docs/8.2/admin/developer-extensions.md`) against `AGENTS.md` and module `AGENTS.md` gates (change-class completeness, product-docs, Playwright companion, copyright headers, cross-platform paths, behavioral tests).

- `[NON-BLOCKING]` [developer-extension-javascript.spec.js:150-219](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat9-20261214/modules/perc-qa-automation/frontend/tests/developer-extension-javascript.spec.js#L150-L219): The create → edit → delete test deletes `extName` inline at the end rather than in a `try`/`finally` block, so a mid-test failure after creation will leave the uniquely named throwaway extension behind in the test CMS.
