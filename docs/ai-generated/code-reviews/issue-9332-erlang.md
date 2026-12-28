# Pre-push local code review — issue #9332

Preserve OIDC discovery auth-method provenance across ordinary Admin UI saves (follow-up to
#9273 / PR #9313). Reviewed on branch `fix/issue-9273-oidc-discovery-refresh` head
`1877786fc2`.

## Erlang machine-only gate

`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`
(LLM stage skipped in machine mode; no local model server used).

**Verdict: approve** — 0 blocking bugs, 1 in-diff suggestion (pre-existing
`complexity.cognitive` on `refreshOidcDiscovery`, unchanged by this follow-up; non-blocking
maintainability follow-up).

```markdown
## Summary

Machine analysis found **3** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 18 analyzed
- In-diff: 1 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java:986 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `refreshOidcDiscovery` cognitive=35 (max 20), cyclomatic=27 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:309` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:318` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>
```

### Codex review

`codex review --base origin/main -c model_reasoning_effort=medium` on `1877786fc2`:

```text
No actionable regressions were identified relative to the supplied merge base. Both focused frontend suites passed all 61 tests; Maven and live-CMS verification were not run.
```

No `[P0]`/`[P1]`/`[P2]` findings in the diff; focused frontend suites (`SsoIdpSection`,
`ssoIdpApi`: 61 tests) green. Local verification performed by the seat: Maven affected-scope
`rest` (22) + `projects/sitemanage` (63) tests, Vitest 61, C5 Tier F Playwright on the warm
H2 cell (3/3 incl. the new #9332 save-round-trip case).
