# Pre-push local code review: issue #8399

Machine gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory
--git-base origin/main --machine-only`): **0 blocking bugs**, recommendation approve.
LLM stage skipped by operator direction (no local Ollama; `--machine-only`).

## Suppression ledger (verified false positives)

Three `paths.hardcoded_sep` findings in
`projects/sitemanage/src/test/java/com/percussion/publishingdesign/data/PSEditionTaskSummaryJacksonTest.java`
(lines 42, 43, 104 in the analyzed diff) are suppressed inline with
`// mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8399) - slashes are
JSON content, not OS paths.` The flagged lines are JSON string continuations; the slashes they
guard are JSON syntax and the CMS extension-name separator (`Java/global/percussion/task/...`),
never filesystem paths. No production code is suppressed. (The same extension-name lines also
carry the suppression for the follow-up analyzer pass.)

## Preexisting (not in-diff, recorded only)

- `complexity.cognitive` suggestions on `unwrapContentList`, `associateContentList`, and
  `applyEditionFields` predate this change; left for their own slices.

## Independent LLM review (agy / gemini-pro-orchestrator-neon)

Round 1 `[BLOCK]`s (detached-instance double-save / equals-based list removal in task phase
moves, masking test, stale task form on edition switch) were fixed and covered by
distinct-instance unit tests. Round 2 `[BLOCK]`s (`pubServerId`/`taskId` hostId stripping via
`getUUID()`) were fixed by serializing `longValue()` with non-zero-hostId unit pins; its
non-blocking notes (docs typo, reorder by task id, delete in-use 409, servers-load stale guard,
detached JSDoc) were also addressed. Round-2 output verbatim (sanitized):

## Summary

Machine analysis found **6** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 74 analyzed
- In-diff: 3 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/api/publishing/designApi.ts:578 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `unwrapContentList` cognitive=14 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/publishingdesign/impl/PSPublishingDesignRestService.java:1409 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `associateContentList` cognitive=16 (max 15), cyclomatic=15 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/publishingdesign/impl/PSPublishingDesignRestService.java:2405 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `applyEditionFields` cognitive=19 (max 15), cyclomatic=18 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/publishingdesign/data/PSEditionTaskSummaryJacksonTest.java:42` -- *Justification*: : adjudicated intentional (issue #8399) - slashes are JSON content, not OS paths. (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/publishingdesign/data/PSEditionTaskSummaryJacksonTest.java:43` -- *Justification*: : adjudicated intentional (issue #8399) - slashes are JSON content, not OS paths. (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/publishingdesign/data/PSEditionTaskSummaryJacksonTest.java:104` -- *Justification*: : adjudicated intentional (issue #8399) - slashes are JSON content, not OS paths. (via in_source_mkd)

</details>

### Codex review

Unused - agy available; no codex fallback needed.

### LLM review (agy / gemini-pro-orchestrator-neon) - round 2 verbatim

Review of `git diff origin/main...HEAD` (commit `e6c946a19f`, `#8399`) per repo `AGENTS.md`:

### Findings

1. **`[BLOCK]` [PSPublishingDesignRestService.java:2654](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261218/projects/sitemanage/src/main/java/com/percussion/publishingdesign/impl/PSPublishingDesignRestService.java#L2653-L2655) — `pubServerId` wire mismatch & data corruption on non-zero `hostId` installs**
   - `toEditionSummary` serializes `edition.getPubServerId()` with `.getUUID()` (32-bit UUID only), whereas `PSPubServerDao.createServer` stores `PSGuid.longValue()` (64-bit `hostid << 40 | type << 32 | uuid` when `hostId != 0`) and `PSPubServerService` returns `pubServer.getServerId()` (`longValue()`) to `listEditionPublishServers`.
   - On H2 dev (`hostId == 0`), `PSGuid.longValue()` returns `getUUID()`, so this passes locally; on any install with `hostId != 0`, `edition.pubServerId` will not match any option in `<select data-testid="edition-pub-server">` ([EditionEditor.tsx:830-833](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261218/WebUI/src/main/ts/publishing/design/EditionEditor.tsx#L830-L833)), and saving any other edit sends the stripped 32-bit UUID back to `applyEditionFields`, which constructs a `hostId = 0` GUID and overwrites `RXEDITION.PUBSERVER` with the wrong PK (breaking `PSPubServerDao.findPubServer`).
   - **Fix:** Serialize `String.valueOf(edition.getPubServerId().longValue())` (backward-compatible when `hostId == 0`, preserves full PK when `hostId != 0`) and add a unit test with a non-zero `hostId` `PSGuid`.

2. **`[BLOCK]` [PSPublishingDesignRestService.java:1930](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261218/projects/sitemanage/src/main/java/com/percussion/publishingdesign/impl/PSPublishingDesignRestService.java#L1929-L1931) — `taskId` stripped to `getUUID()` breaks `PUT`/`DELETE`/reorder on non-zero `hostId` installs**
   - `PSPublisherService.createEditionTask()` assigns `gmgr.createGuid(PSTypeEnum.EDITION_TASK_DEF)` (carrying the server's `hostId`), `PSEditionTaskDef.setTaskId` stores `longValue()`, and `PSPublisherService.findEditionTaskById` looks up by `getSession().get(PSEditionTaskDef.class, id.longValue())`.
   - Returning `task.getTaskId().getUUID()` strips `hostId`, so subsequent `PUT`/`DELETE`/`PUT .../sequence` requests construct a `hostId = 0` GUID in `requireEditionTask` and 404 on any install with `hostId != 0`.
   - **Fix:** Serialize `String.valueOf(task.getTaskId().longValue())` and cover a non-zero `hostId` task round-trip in [PSPublishingDesignRestServiceTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261218/projects/sitemanage/src/test/java/com/percussion/publishingdesign/impl/PSPublishingDesignRestServiceTest.java).

3. **`[NON-BLOCKING]` [editionSaveErrors.ts:171-198](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261218/WebUI/src/main/ts/publishing/editionSaveErrors.ts#L171-L198) — Detached JSDoc comment**
   - `mapEditionTaskError` was inserted between `mapEditionContentListReorderError`'s JSDoc (lines 171–176) and its function declaration (line 198).

4. **`[NON-BLOCKING]` [EditionEditor.tsx:155-175](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261218/WebUI/src/main/ts/publishing/design/EditionEditor.tsx#L155-L175) — Missing stale-response guard on `listEditionPublishServers`**
   - Unlike `reloadTasks` (which uses `taskLoadGen`), the `siteId` effect does not cancel/ignore an in-flight `listEditionPublishServers(siteId)` response if `siteId` changes before it settles.

### Checked & Clear
- Task phase canonical renumbering and detached-instance handling (`loadedTask`, single-save `moveEditionTaskToPhase`, `rejectEditionInUse` on delete/reorder).
- JAXB/Jackson `editionTask` root wrap and `params: { entry: [{ key, value }] }` codec in [designApi.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261218/WebUI/src/main/ts/api/publishing/designApi.ts).
- Copyright headers, i18n keys (`message.ts` ↔ `CmsUi.tmx` + `PSPublishEditionTaskKeysTmxTest`), Vitest unit/component tests, Playwright spec ([designEditionTasks.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261218/modules/perc-qa-automation/frontend/tests/publishing/designEditionTasks.spec.js)), and product documentation ([publishing.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261218/product-docs/8.2/admin/publishing.md)).
