# Pre-push local code review — issue #8501 (register nb locale: TMX headers, RXLOCALE/RXLOCALEFORMAT, PSLocaleFormatDefaults, WebUI)

## Summary

Machine analysis found **2** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 12 analyzed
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

- File: system/src/main/java/com/percussion/search/lucene/analyzer/PSLocaleSpecificLuceneAnalyzer.java:109 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `getAnalyzer` cognitive=1 (max 15), cyclomatic=38 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `modules/perc-qa-automation/frontend/tests/bugs/issue-8501-nb-locale.spec.js:83` -- *Justification*: : adjudicated FP (issue #8501, precedent #5946) - DOM label selector for perc-login-password, not credential material. (via in_source_mkd)

</details>

*Machine-only mode (local Ollama disabled per operator direction 2026-11-22; skipped LLM stage does not block when machine findings are 0 in-diff).*

### LLM review (agy / gemini-pro-orchestrator-neon)

no actionable regressions

### Summary of checks against `AGENTS.md`
- **TMX headers & runtime reachability**: [CmsUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx#L67-L75), [DeveloperUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-i18n/src/main/resources/i18n/DeveloperUi.tmx#L52), and [SystemResources.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-i18n/src/main/resources/i18n/SystemResources.tmx#L53) declare `nb` (and `CmsUi.tmx` declares `he`/`he-il` for #8506); [PSNorwegianBokmalLocaleTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-i18n/src/test/java/com/percussion/i18n/PSNorwegianBokmalLocaleTest.java) and [PSTmxCatalogIntegrityTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-i18n/src/test/java/com/percussion/i18n/PSTmxCatalogIntegrityTest.java) pass (`8/8` tests).
- **Installer seed & defaults parity**: [cmsTableData.xml](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/data/cmsTableData.xml#L12628-L12638) adds unique `LOCALEID=63` (`ISBASE=1`, `STATUS=1`, `CONTENTUSABLE=0`) and matching `RXLOCALEFORMAT` row (`&#160;` NBSP grouping separator, `NOK`, `Europe/Oslo`), mirrored in [PSLocaleFormatDefaults.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/src/main/java/com/percussion/i18n/PSLocaleFormatDefaults.java#L631-L646) and [PSLocaleSpecificLuceneAnalyzer.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/src/main/java/com/percussion/search/lucene/analyzer/PSLocaleSpecificLuceneAnalyzer.java#L169-L171). Verified `RxLocaleSeedNorwegianTest`, `RxLocaleSeedContentUsableTest`, and `InstallerXmlWellFormedTest` (`7/7` pass), plus `PSLocaleFormatResolverTest` and `PSLocaleSpecificLuceneAnalyzerNorwegianTest` (`13/13` pass).
- **WebUI, QA & docs**: [localeLabels.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/login/localeLabels.ts#L85) and [localeLabels.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/test/ts/login/localeLabels.test.ts) pass (`20/20` Vitest tests); [issue-8501-nb-locale.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-qa-automation/frontend/tests/bugs/issue-8501-nb-locale.spec.js) has a properly justified `mkd-code-review[secrets.heuristic]` suppression and console-clean gate; [developer-locales.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/product-docs/8.2/admin/developer-locales.md#L53-L56) satisfies the product-docs gate with stable frontmatter `id`; all new files carry 2026 Intersoft Data Labs Apache-2.0 headers and portable `Path` usage; no agent rule files were modified.
