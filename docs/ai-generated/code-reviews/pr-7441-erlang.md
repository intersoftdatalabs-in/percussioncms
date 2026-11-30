# Erlang independent review — PR #7441: fix(perc-packages): reduce manifest Io normalizeCollections complexity (#7422)

Status: LGTM — independent review, static gate clean, Codex clean, checks green.
Erlang version: 0.1.1. Branch: `fix/issue-7422-manifest-io-normalize`. Files in scope: PSComponentPackageManifestIo.java / PSComponentPackageManifestIoParityTest + 2 JSON fixtures.
Closes parent residual #7422 (no-behavior-change residual slice; acceptance criteria met).

## Static gate (`mkd-code-review --machine-only`, no Ollama per operator direction)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._


### Codex review (LLM reviewer, read-only `codex review --base origin/main`)

The extraction preserves collection normalization behavior, including null entries and nested collections. No actionable regressions were found; all 384 module tests passed under JDK 21.

## Independent verification notes (Erlang, third eye)

- Read the full production diff line-by-line against `origin/main`. The refactor is
  semantics-preserving: the seven top-level null guards moved verbatim into
  `ensureTopLevelCollections` (plus `java.util.*` FQN imports, no logic change);
  the template/slot/user-preference loops moved into `normalizeTemplateBindings` /
  `normalizeSlotCollections`+`normalizeSlot` / `normalizeUserPreferenceEnums` with
  `!= null`-guard loops rewritten as equivalent `== null`-early-returns
  (`continue`-on-null slot becomes `return`-on-null in the extracted `normalizeSlot` —
  identical per-element behavior). The old `!= null` collection guards after the
  ensure-block were dead code (ensure-block makes them non-null); the new early
  returns are equally vacuous. No behavior change possible.
- Behavioral tests present and meaningful (not string-grep): 5 parity tests covering
  explicit-null top-level parse, nested-null children + null list entries, `toJson`
  normalize-before-serialize round trip, non-empty preservation incl. null entry,
  and file write/read round trip. Classpath fixtures (peer of existing
  `minimal-component-package.json`); `@TempDir` + `Path.resolve` (portable);
  `\r\n` normalization in the fixture loader (cross-platform checkout safe).
- No new filesystem path joins, no OS-specific assumptions, no secrets.
  New test file carries the 2026 Intersoft Apache header.
- Change-class closure: private-method-only refactor inside a `final` utility class;
  no public API change → no adaptor/doc companions required. Module
  `clean install` evidence in PR body (384 tests green). Product-docs N/A justified.
- Residuals: machine analysis reports 0 findings on all touched files; the only open
  issue on these paths is parent residual #7422, which this PR closes. No new
  tech-debt issues filed; nothing dropped.
