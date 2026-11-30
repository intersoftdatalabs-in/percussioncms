## Summary

Machine analysis found **4** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 11 analyzed
- In-diff: 1 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: modules/perc-packages/src/main/java/com/percussion/packages/PSPackageBuilder.java:410 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 410)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: modules/perc-packages/src/main/java/com/percussion/packages/manifest/PSComponentPackageManifestIo.java:152 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `normalizeCollections` cognitive=39 (max 15), cyclomatic=23 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: bug

- File: modules/perc-packages/src/main/java/com/percussion/packages/manifest/PSComponentPackageManifestValidator.java:78 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateCollecting` cognitive=157 (max 15), cyclomatic=65 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: modules/perc-packages/src/main/java/com/percussion/packages/manifest/PSComponentPackageManifest.java:939 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `equals` cognitive=4 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review (post-static-gate LLM reviewer, 2026-11-29)

The six focused tests pass on Linux with JDK 21, but the new parity assertion fails on Windows checkouts using automatic CRLF conversion.

Review comment:

- [P2] Normalize fixture line endings before comparing emitted XML — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/modules/perc-packages/src/test/java/com/percussion/packages/slotxml/PSSlotDefInstallEmitterTest.java:87-89
  On Windows checkouts with `core.autocrlf=true`, the golden `.slotDef` files receive CRLF endings, while `emitSlotDefXml` always emits LF. This assertion therefore fails despite equivalent XML, breaking the module tests on a supported platform. Normalize line endings before comparison, as required by [AGENTS.md:561](AGENTS.md#L561).

Mitigation (this branch): fixed as suggested — the parity test now normalizes
CRLF to LF before comparing (`normalizeLineEndings`, cross-platform AGENTS.md
rule), and `.gitattributes` pins `*.slotDef text eol=lf` (same precedent as
`*.betwixt`) so ship bytes stay LF-only on every platform.
