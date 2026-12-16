# Erlang review record — POST /services/searches drops field criteria (#8263)

Date: 2026-12-16. Branch: fix/issue-8263-post-searches-fields.
Scope: `PSUiDesignWs` create-path child repair + H2 tests, `SearchAdaptor` /
`SearchResource` test coverage, Playwright create-then-GET spec, product docs.

## Static gate (branch diff) — PASS

`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`

```
## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._
```

## LLM review (agy / gemini-pro-orchestrator-neon) — PASS

`agy --mode plan --model gemini-pro-orchestrator-neon ...` (read-only re-review
after the first pass's non-blocking notes were addressed).

```
no actionable regressions

Verified the full diff (git diff origin/main...HEAD, 7 files, f84258050d) against repo AGENTS.md:

- PSUiDesignWs.java: ensureSearchRowPersisted(Connection, PSSearch) cleanly handles missing parent insert,
  SEARCHID collision reassignment (re-deriving spec and reconciling children under the reassigned id),
  concurrent insert races, already-landed parent rows, and foreign-owner name matches (skipping child
  reconciliation when persistedId != search.getId()). Parameterized JDBC queries only; no path/portability issues.
- PSUiDesignWsChildRepairTest.java: Behavioral H2 JDBC tests cover fresh insert + fields, parent-already-landed
  child repair, foreign-name isolation, and colliding SEARCHID reassignment + child placement.
- SearchAdaptorWriteTest.java, SearchResourceTest.java, explorer-saved-search-manage.spec.js: Adaptor, REST
  resource, and Playwright E2E coverage align with the persisted POST /services/searches fields contract and
  clean up test data in finally.
- developer-searches.md and rest.md: Product documentation updated in-scope without touching frontmatter ids;
  no agent rule files modified.
```

First-pass non-blocking notes (both addressed): redundant null guard at
`PSUiDesignWs.java` child-repair branch (kept as defensive code) and a missing
collision-reassignment test (added:
`create_ensureSearchRowPersisted_reassignsCollidingIdAndWritesFieldsThere`).
