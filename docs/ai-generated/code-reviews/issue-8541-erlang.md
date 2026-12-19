# Pre-push Erlang review — issue #8541

Branch: `fix/issue-8541-legacy-dojo-ps-retirement` (base `origin/main`)
Tool: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (LLM stage skipped by operator direction; independent agy review below)

## Machine findings (sanitized)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 17 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: system/services/src/com/percussion/services/aaclient/PSActionBar.java:298 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `buildWorkflowActionDivs` cognitive=31 (max 15), cyclomatic=8 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

## LLM review (agy / gemini-pro-orchestrator-neon)

Round 1 found two BLOCKs (single-quote attribute injection risk in the
PsAaPage div; vacuous alert-flag assertion in the XSS spec) — both fixed.
Round 2 found one BLOCK (missing behavioral test for the new escaping
helper) — fixed by extracting `buildPageDecorationDiv` with
`PSAssemblyServletPageDecorationTest`. Round 3 verdict:

Reviewed `git diff origin/main...HEAD` (7 commits, 87 files changed: 462 insertions, 20,082 deletions) against repo `AGENTS.md`:

**no actionable regressions**

Verification summary:
- **Dangling references**: Confirmed zero remaining live code/test references to the deleted `ps/**`, `sos/**`, `sys_aaPage{Header,ActionBar,Footer}.html`, `html/tests/*`, `js/editorinline.js`, `minuetPublishTemplates/*.jsp`, `compat.test.js`, or removed `PSAAStubUtil` methods (`PSAAStubUtil.reset()` remains used in [PSAssemblyServlet.java](system/services/src/com/percussion/services/assembly/impl/PSAssemblyServlet.java#L121)).
- **Security & escaping**:
  - All three `importTemplate.jsp` mirrors ([WebUI/src/main/webapp/cm/app/importTemplate.jsp](WebUI/src/main/webapp/cm/app/importTemplate.jsp#L63), [WebUI/src/main/webapp/cm/pages/app/importTemplate.jsp](WebUI/src/main/webapp/cm/pages/app/importTemplate.jsp#L63), [WebUI/war/app/importTemplate.jsp](WebUI/war/app/importTemplate.jsp#L63)) null-guard and HTML-escape `message` with `StringEscapeUtils.escapeHtml4`.
  - [PSAssemblyServlet.java](system/services/src/com/percussion/services/assembly/impl/PSAssemblyServlet.java#L394-L400) escapes `psAaLabel` with `escapeHtml4` plus `'` → `&#39;` for its single-quoted attribute context (null-safe).
- **Tests, portability & headers**:
  - Behavioral coverage is non-vacuous in [PSAssemblyServletPageDecorationTest.java](system/src/test/java/com/percussion/services/assembly/impl/PSAssemblyServletPageDecorationTest.java) and [classic-import-template-xss.spec.js](modules/perc-qa-automation/frontend/tests/classic-import-template-xss.spec.js), complemented by retirement guards in [PSLegacyUiRetirementTest.java](system/src/test/java/com/percussion/server/sys_resources/PSLegacyUiRetirementTest.java) and [retired-dojo-ps-runtime.test.ts](WebUI/src/test/ts/scripts/retired-dojo-ps-runtime.test.ts).
  - Path resolution in tests uses portable segment/path APIs, and all newly added files carry 2026 Intersoft Data Labs Apache 2.0 headers.

## Suppression adjudications in this diff

- `paths.hardcoded_sep` on the preexisting `../sys_resources/images/aa/page_0.gif`
  browser-URL literal in `PSAssemblyServlet`: verified false positive (URL
  paths always use `/`). Resolved fix-first by removing the dead icon link
  (its AA handler was retired) rather than suppressing. A follow-on FP on the
  escaped-quote PsAaPage concatenation was likewise resolved fix-first by
  switching to HTML-equivalent single-quoted attributes with full label
  escaping (`escapeHtml4` + `'` -> `&#39;`).
