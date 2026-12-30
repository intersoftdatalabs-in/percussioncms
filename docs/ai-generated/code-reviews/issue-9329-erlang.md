# Issue #9329 — pre-push local code review (night-issue-prs Work seat)

## Erlang (mkd-code-review, machine-only)

## Summary

Machine analysis found **2** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 8 analyzed
- In-diff: 1 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: deployer/src/test/java/com/percussion/deployer/objectstore/PSArchiveTest.java:221 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 221)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `modules/perc-distribution-tree/src/test/java/com/percussion/distribution/gcm/BundledGcmNativesLockstepTest.java:129` -- *Justification*: : adjudicated intentional (issue #9329) — the needle is matched (via in_source_mkd)

</details>

### Codex review

No actionable defects were identified in the changes. Calendar tests passed; independent execution of the template-dispatch tests was blocked by the environment's JVM agent-attachment restrictions.

LLM stage of mkd-code-review skipped (machine_only_mode, no Ollama per operator direction); Codex run separately above. Round 1 Codex found two [P2] defects in the feeds probe (elapsed measured before body drain; stale endpoint path/media type vs PSFeedService#getFeed); both fixed and re-reviewed clean. One in-diff paths.hardcoded_sep finding in BundledGcmNativesLockstepTest is suppressed in-source (ANT file-content needle always uses '/'; not a filesystem join) and recorded above; the remaining paths.hardcoded_sep row is preexisting (PSArchiveTest:221).
