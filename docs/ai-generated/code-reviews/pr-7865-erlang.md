# Erlang review — PR #7865 (issue #7864, installer Java 25 floor fixture parity)

Status: independent Erlang review (own-model Work PR — dual-model trigger applies).
Reviewer ran `mkd-code-review analyze --pack percussion --gate advisory
--git-base origin/main --machine-only` from the PR head checkout plus a
fresh `codex review --base origin/main` re-run (Codex verdict below is the
reviewer's own run, not the Work seat's summary).

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review (reviewer re-run, 2026-12-07)

No actionable regressions were identified in the fixture updates or added
structural tests. Maven tests and Windows execution were not performed.

Zero in-diff P0/P1. Dual-model leg satisfied (Erlang LGTM + Codex clean).

## Reviewer notes (manual gates)

- Cross-platform: `.bat` edit mirrors the sibling shell fixture's version
  map 1:1 (8/17/21/22/25/26, default 25); uses only pre-existing
  `findstr` idioms, CRLF/ASCII preserved. New Java test code uses
  `Path.of`/`Files.readString` — portable. No lockstep gap: the shell
  fixture already sat at the 25 floor; this PR brings the bat to parity.
- Tests: the two new tests are structural (fixture-content pins), which is
  the correct companion here — the `.bat` cannot execute on Linux CI, and
  they mirror the existing `batScriptIsAsciiSafe` structural precedent.
  Behavioral exercise of the resolver paths already exists
  (`ResolveJavaHomeBehaviorTest` 13/0, `ResolveJavaHomeScriptTest` 15/0
  per the PR's build evidence; full `perc-jetty` clean install 76/0).
- Copyright: no new source files; fixture/test edits only — header gate N/A.
- Product docs: N/A (test-fixture/test-only, no operator-visible change).
- Checks at review time: CodeQL, signed-commits (ubuntu+windows), language
  detection all green; `MERGEABLE`.
