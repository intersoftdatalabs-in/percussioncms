# Pre-push local code review — issue #9273

OIDC discovery auto-import / refresh endpoint and Admin UI (parent #8977).

## Erlang machine-only gate

```markdown
## Summary

Machine analysis found **3** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 17 analyzed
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

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java:981 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `refreshOidcDiscovery` cognitive=30 (max 20), cyclomatic=25 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Suppressed Findings (2)

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:309` -- adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:318` -- adjudicated false positive (#8978) — expected (via in_source_mkd)
```

### Codex review

Final pass (`codex review --base origin/main -c model_reasoning_effort=medium`) on HEAD `2856b78bc1`:

```text
No actionable regressions were identified in the changes. The two focused frontend suites passed all 57 tests; full Maven and live-CMS verification were not run.
```

Earlier Codex rounds on this branch found real in-diff issues that were fixed before this final pass (each with regression tests):

1. Backend: reject (409) when the stored issuer changes while the discovery fetch is in flight; compare issuer path/query case-sensitively (`issuersMatch`), scheme/host/port case-insensitively.
2. Admin UI: require unsaved issuer edits to be saved before discovery; do not merge results when the issuer changes mid-request (case-sensitive path guard).
3. Admin UI: disable Save while discovery is in flight (and discovery while saving) and guard `onSave`, preventing lost updates.
4. Admin UI: guard discovery failure handlers with the captured editor sequence so a late failure cannot surface in a newer editor session.
5. Admin UI: render discovery status only through localized TMX strings (raw server API `messages` are no longer shown).
6. Admin UI: preserve unsaved explicit `client_secret_basic`/`client_secret_post` choices on merge, but apply the discovered method when Automatic is selected.
7. Admin UI: track the in-flight provider id independently of the active editor and block reopening that provider until refresh completes.
