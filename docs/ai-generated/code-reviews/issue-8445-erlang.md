# Pre-push code review — issue #8445

Branch: `fix/issue-8445-sitemanage-hardcoded-sep` (code commit `de0477b28c`).

Adjudication summary: all 23 preexisting `paths.hardcoded_sep` rows batched in #8445
were verified. 20 are CMS repository / folder / finder / display logical path joins or
prefixes where `"/"` is the canonical separator on every platform (NIO `Path` or
`File.separator` would corrupt the CMS logical path contract), and 3 are escaped double
quotes inside validation/authorization error messages (not path separators). No
executable code was changed; each row carries an inline
`// mkd-code-review[paths.hardcoded_sep]` suppression citing #8445 and precedents
#6257/#8113/#7615/#8153.

## Static review (`mkd-code-review --machine-only`)

## Summary

Machine analysis found **30** finding(s) (25 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 23 finding(s); preexisting: 7
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:437 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `extractSubPagesFolders` cognitive=24 (max 15), cyclomatic=9 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:672 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `modifyExistingFolder` cognitive=18 (max 15), cyclomatic=14 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2042 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `purgeRecycledItem` cognitive=21 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2116 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `deleteFolderItem` cognitive=18 (max 15), cyclomatic=18 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2186 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `createFolder` cognitive=21 (max 15), cyclomatic=22 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (25)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:354` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:467` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:706` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:893` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:911` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:932` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:935` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:1401` -- *Justification*: : adjudicated FP (issue #8445) — escaped (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2077` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2160` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2164` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2200` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2319` -- *Justification*: : adjudicated intentional (issue #6257) — (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2607` -- *Justification*: : adjudicated intentional (issue #8113, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:324` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:385` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:399` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:417` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:551` -- *Justification*: : adjudicated FP (issue #8445) — escaped double (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:1172` -- *Justification*: : adjudicated FP (issue #8445) — escaped (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2043` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2048` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2729` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2775` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2887` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)

</details>

## Suppression ledger (23 rows)

| Original row (issue #8445) | Adjudication |
|----------------------------|--------------|
| `PSSiteSectionService.java:322` | CMS folder logical path join (`req.getFolderPath() + "/" + folder.getName()`), not an OS path. |
| `PSSiteSectionService.java:380` | `contentSrv.getIdByPath(sourcePath + "/" + pageName)` — CMS repository logical path consumed by `getIdByPath()`. |
| `PSSiteSectionService.java:392` | `sourcePath = parentPath + "/" + folderName` — CMS repository logical path join after move. |
| `PSSiteSectionService.java:407` | `contentSrv.getIdByPath(sourcePath + "/" + filename)` — CMS repository logical path. |
| `PSSiteSectionService.java:539` | Escaped double quote in the validation error text `"cannot find site with name: \"" ...` — not a path separator (rule FP). |
| `PSSiteSectionService.java:1158` | Escaped double quote in the authorization error text — not a path separator (rule FP). |
| `PSSiteSectionService.java:2027` | Display-title breadcrumb string in `buildDisplayTitlePath()`, not an OS path. |
| `PSSiteSectionService.java:2030` | Display-title breadcrumb string in `buildDisplayTitlePath()`, not an OS path. |
| `PSSiteSectionService.java:2709` | `contentSrv.getIdByPath(itemPaths[0] + '/' + newFolderName)` — CMS repository logical path. |
| `PSSiteSectionService.java:2752` | `contentSrv.getIdByPath(req.getFolderPath() + '/' + pageUrlIdentifier)` — CMS repository logical path. |
| `PSSiteSectionService.java:2861` | `contentSrv.getIdByPath(sourcePath + "/" + req.getPageName())` — CMS repository logical path. |
| `FolderAdaptor.java:352` | Leading `"/"` normalizes the CMS repository logical path (`target.pathUtilsPath`). |
| `FolderAdaptor.java:463` | `UrlParts` consumes `pathUtilsPath + "/" + name` — CMS repository logical path. |
| `FolderAdaptor.java:700` | Leading `"/"` normalizes the CMS repository logical path. |
| `FolderAdaptor.java:885` | `StringUtils.substringBeforeLast(folderPath, "/" + folderName)` — CMS repository logical path. |
| `FolderAdaptor.java:901` | `PSPage.setFolderPath("/" + folderPath)` — CMS repository logical path. |
| `FolderAdaptor.java:920` | `PSCreateSectionFromFolderRequest.setParentFolderPath("/" + parentFolderPath)` — CMS repository logical path. |
| `FolderAdaptor.java:921` | `PSCreateSectionFromFolderRequest.setSourceFolderPath("/" + folderPath)` — CMS repository logical path. |
| `FolderAdaptor.java:1385` | Escaped double quote in the authorization error text — not a path separator (rule FP). |
| `FolderAdaptor.java:2059` | `/Recycling` finder path trailing-slash normalization — CMS repository logical path. |
| `FolderAdaptor.java:2140` | Leading `"/"` normalization of the CMS repository parent path. |
| `FolderAdaptor.java:2142` | Leading `"/"` normalization of the CMS repository parent path. |
| `FolderAdaptor.java:2176` | `finderParent` leading `"/"` normalization — CMS repository logical path. |

### LLM review (agy / gemini-pro-orchestrator-neon)

no actionable regressions

Reviewed `git diff origin/main...HEAD` (`de0477b28c`, 2 files, 50 comment-only insertions, zero executable code changes):

- [FolderAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-c/projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java): 12 `mkd-code-review[paths.hardcoded_sep]` inline suppressions verified — 11 are CMS repository logical paths (`UrlParts`, `PSPage.setFolderPath`, `PSCreateSectionFromFolderRequest`, `/Recycling/` finder path, `//` folder path normalization) and 1 (`L1397-L1399`) is an escaped `\"` quote in an authorization error message.
- [PSSiteSectionService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-185537-c/projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java): 11 `mkd-code-review[paths.hardcoded_sep]` inline suppressions verified — 7 are CMS repository logical paths (`contentSrv.getIdByPath`, `folderHelper.moveItem`), 2 (`L2040-L2047`) are display-title breadcrumb joins in `buildDisplayTitlePath`, and 2 (`L547-L549`, `L1168-L1170`) are escaped `\"` quotes in validation/authorization error messages.

All suppressions use the correct rule ID (`paths.hardcoded_sep`), are placed immediately above their target lines, cite issue `#8445` (and precedents where applicable), and match the underlying code reality per `AGENTS.md` (*Review finding suppressions & false positives*). No behavioral, test, or `product-docs/` gaps.
