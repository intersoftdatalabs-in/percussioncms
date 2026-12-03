## Summary

Machine analysis found **9** finding(s) (9 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 8 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (9)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `docs/ai-generated/tasks/gh-codeql-alerts/suppressions.md:169` -- *Justification*: ` with issue + precedent citation on the sink; the `String` field maps a CMS page reference like its `LOGIN_PAGE`/`REGISTRATION_PAGE`/`RESET_PAGE` siblings. Tests: `PSSiteResetPageColumnMappingTest` (column-name pin, String page-path type, getter/setter round-trip, sibling page-column family). | 2026-11-20 | fix/issue-6728-pssite-secret | 2027-11-20 | (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:256` -- *Justification*: : adjudicated FP (issue #7623, precedent #48) - empty installer placeholder default, not a secret. --> (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:260` -- *Justification*: : adjudicated FP (issue #7623, precedent #48) - empty installer placeholder default, not a secret. --> (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:263` -- *Justification*: : adjudicated FP (issue #7623, precedent #48) - empty installer placeholder default, not a secret. --> (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:274` -- *Justification*: : adjudicated FP (issue #7623, precedent #48) - empty installer placeholder default, not a secret. --> (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:280` -- *Justification*: : adjudicated FP (issue #7623, precedent #48) - empty installer placeholder default, not a secret. --> (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:284` -- *Justification*: : adjudicated FP (issue #7623, precedent #48) - empty installer placeholder default, not a secret. --> (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:756` -- *Justification*: : adjudicated FP (issue #7623, precedent #52) - Ant wiring target name, not a secret. --> (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:2074` -- *Justification*: : adjudicated FP (issue #7623, precedent #52) - Ant target name wiring passwordFilter config, not a secret. --> (via in_source_mkd)

</details>

### Codex review

The diff adds false-positive suppression comments and their ledger entry without changing installer behavior. The XML parses successfully, and its non-comment content is unchanged.
