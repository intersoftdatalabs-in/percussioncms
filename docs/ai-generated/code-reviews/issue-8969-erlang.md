# Erlang review — issue #8969 (Spec 998 Phase 4: shared vs. local assets)
Pre-push local code review run by the Work seat (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`), sanitized via `scripts/sanitize-erlang-review.py`. Machine-only mode: the LLM stage was skipped by design (no local Ollama per operator direction); the independent LLM review below ran via the agy fallback after `codex` hit its usage limit.
## Pre-push local code review
## Summary

Machine analysis found **5** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 28 analyzed
- In-diff: 1 finding(s); preexisting: 4
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/assetmanagement/service/impl/PSAssetService.java:1155 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1155)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/assetmanagement/service/impl/PSAssetService.java:2088 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2088)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:1154` -- *Justification*: : adjudicated intentional (issue #9066, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:1463` -- *Justification*: : adjudicated intentional (issue #8969, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:1814` -- *Justification*: : adjudicated intentional (issue #9066, same as (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)
Codex primary unavailable: usage limit reached (recorded, not blocking per work.md 6a). Fallback `agy --mode plan --model gemini-helium-low` result:
No `[BLOCK]` issues found in `git diff origin/main...HEAD`. The backend REST endpoints (`promote`, `detach`, `usage`), `PSAssetService.detachSharedContent`, frontend asset scope/drag/drop/usage UI, Spring test stub (`PageTestAdaptor`), unit/Playwright tests, i18n TMX parity, and `product-docs/8.2/admin/active-assembly.md` all follow the repo conventions.

### [NON-BLOCKING]
- `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:1547` — `usagePageLabels` does not guard `owner != null` inside the loop over `impact.getOwnerPages()`, whereas the sibling `usageTemplateLabels` at line 1562 checks `if (owner != null && ...)`. Adding a matching null check keeps both helpers consistent.
- `WebUI/src/main/ts/assembly/pageLayoutOverrides.ts:237` — `(folderPath && isSharedAssetPath(folderPath)) || isSharedAssetPath(...)` relies on `&&` precedence over `||`; parenthesizing the left branch would make intent clearer.

No actionable regressions.
