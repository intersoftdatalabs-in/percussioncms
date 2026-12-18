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

---

## Residual round — PSCommentsService rows (reopened #8445, cycle `stonemonkey-20261217T221040Z`)

Branch: `fix/issue-8445-comments-hardcoded-sep` (code commit `12492d93b0`).

PR #8452 (merged, `47e70159a9`) adjudicated the original 23 rows (11 in
`PSSiteSectionService.java`, 12 new + 2 preexisting = 14 in `FolderAdaptor.java`).
The 2 rows appended by the #8450 Erlang review in `PSCommentsService.java` remained
live on `main` (issue deliberately reopened after the #8452 auto-close). A live
targeted scan on `main` before this change (`mkd-code-review analyze --pack percussion
--machine-only PSCommentsService.java`) showed exactly those 2
`paths.hardcoded_sep` rows and no others in the file; both are adjudicated here.

| Row (pre-change line) | Sink | Disposition |
|---|---|---|
| `PSCommentsService.java:197` (now :201) | `pagePath = "/" + pagePath` — leading-slash normalization of the JAX-RS `{pagePath:.*}` URL param (`getCommentsOnPage`), sent as JSON `"pagepath"` to the delivery comments service, which compares it as a string against stored page paths. Never an OS filesystem path. | Verified FP — inline `// mkd-code-review[paths.hardcoded_sep]` suppression citing #8445, precedent #8452/#6257/#8113/#7615 (cf. AGENTS examples #5898/#5910). |
| `PSCommentsService.java:345` (now :352) | `COMMENT_GET_DEFAULT_MODERATION_STATE_PATH + "/" + site` — delivery-service URL action path passed via `PSDeliveryActionOptions` to `PSDeliveryClient.processUrl`, which builds the final HTTP URL. `/` is canonical in a URL. | Verified FP — inline `// mkd-code-review[paths.hardcoded_sep]` suppression citing #8445, precedent #8452/#6257/#8113/#7615 (cf. AGENTS examples #5898/#5910). |

Suppression record (AGENTS.md, *Review finding suppressions & false positives*):
both annotations use the correct rule id, sit immediately above their target lines,
cite the adjudicating issue #8445 and verified-closed precedents, and match the code
reality verified above. No `// codeql[...]` sink annotations were added (following
the #8452 precedent), so no row in
`docs/ai-generated/tasks/gh-codeql-alerts/suppressions.md` is required. No executable
code changed (7 comment-insertion lines); no `product-docs/` companion (comment-only,
no behavior/API/config change).

### Static review (`mkd-code-review --machine-only`, sanitized)

## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 1 analyzed
- In-diff: 2 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/comments/service/impl/PSCommentsService.java:201` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/comments/service/impl/PSCommentsService.java:352` -- *Justification*: : adjudicated intentional (issue #8445, (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

`no actionable regressions`

### Verification Summary

- **Diff scope**: Comment-only change (`+7` lines) in [PSCommentsService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/projects/sitemanage/src/main/java/com/percussion/comments/service/impl/PSCommentsService.java#L197-L201) and [PSCommentsService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/projects/sitemanage/src/main/java/com/percussion/comments/service/impl/PSCommentsService.java#L349-L352); no executable code, contracts, or behavior changed.
- **Suppression verification** (per `AGENTS.md` § *Review finding suppressions & false positives*):
  - **Line 201** (`pagePath = "/" + pagePath;`): Verified false positive — normalizes the JAX-RS `{pagePath:.*}` URL parameter before sending it as the JSON `"pagepath"` field to the delivery comments service; never touches the OS filesystem. Inline `// mkd-code-review[paths.hardcoded_sep]` cites `#8445` and precedents `#8452/#6257/#8113/#7615`.
  - **Line 352** (`COMMENT_GET_DEFAULT_MODERATION_STATE_PATH + "/" + site`): Verified false positive — builds the HTTP GET URL action (`/perc-comments-services/comment/defaultModerationState/<site>`) passed to `PSDeliveryActionOptions` / `PSDeliveryClient`; never an OS filesystem path. Inline `// mkd-code-review[paths.hardcoded_sep]` cites `#8445` and precedents `#8452/#6257/#8113/#7615`.
  - Confirmed via `mkd-code-review analyze --format json` on `PSCommentsService.java`: both findings are matched as `in_source_mkd` suppressions (`blocking_bugs: 0`, `may_commit_push: true`, `recommendation: "approve"`).
- **Companion gates**: No `// codeql[...]` annotations added (`suppressions.md` update not required); no behavioral or product-facing changes (no new unit tests or `product-docs/` updates required). Record both suppressions in the Erlang report under `docs/ai-generated/code-reviews/` and the PR body's **Pre-push local code review** section before push/PR.
