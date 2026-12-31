## Summary

Machine analysis found **3** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 17 analyzed
- In-diff: 3 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `projects/sitemanage/src/main/java/com/percussion/apibridge/AuthReadinessExportFormatter.java:70` -- *Justification*: : false positive (#9566) — this literal is the (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/AuthReadinessExportTest.java:88` -- *Justification*: : false positive (#9566) — test (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/AuthReadinessExportTest.java:221` -- *Justification*: : false positive (#9566) — redaction (via in_source_mkd)

</details>

### Suppression ledger (verified false positives, #9566)

- `projects/sitemanage/src/main/java/com/percussion/apibridge/AuthReadinessExportFormatter.java:70` — inline `// mkd-code-review[secrets.heuristic]`: the literal is the PEM private-key *redaction pattern* (matches `-----BEGIN ... PRIVATE KEY-----` blocks so they can be masked), not key material.
- `projects/sitemanage/src/test/java/com/percussion/apibridge/AuthReadinessExportTest.java:88` and `:221` — inline `// mkd-code-review[secrets.heuristic]`: dummy fixture values that prove the exporter masks PEM private-key blocks and credential assignments.
- No `// codeql[...]` suppressions and no `.mkd-code-review.toml`/CodeQL config changes in this PR.

### Codex review

No actionable regressions were identified in the changes against the specified merge base. The focused frontend API and panel suites passed all 36 tests; backend builds and live-CMS tests were not rerun.

