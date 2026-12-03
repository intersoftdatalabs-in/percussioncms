## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 16 analyzed
- In-diff: 0 finding(s); preexisting: 2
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

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:754` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:1355` -- *Justification*: : adjudicated intentional (issue #6759, (via in_source_mkd)

</details>

### Codex review

The frontend does not handle the verified production response envelope, which also breaks the new live-browser assertion. Snapshot publishing additionally races when concurrent requests share the temporary file.

Full review comments:

- [P2] Unwrap the published snapshot response envelope — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/api/developer/pipelinesApi.ts:294-297
  The production `JacksonContextResolver` enables `WRAP_ROOT_VALUE`, so this endpoint returns `{"PipelineOpenApiPublishResult":{...}}`, not a flat summary. Casting the envelope leaves `fileName` and `resourceCount` undefined: the UI silently substitutes a filename and loses the count, while the new Playwright assertion against `body.fileName` fails on successful responses. Unwrap the DTO root and cover the production envelope in tests.

- [P2] Use a unique temporary file for each publish request — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:591-595
  Concurrent publishes for the same application and format share one temporary filename. Both requests can write it before either moves it, causing one request to publish the other's bytes and the second move to fail with HTTP 500; overlapping writes can also corrupt the snapshot. Use `Files.createTempFile` in the application directory and clean up each request's temporary file independently.

**Mitigations applied on this branch (post-review fixes):**
- Unwrap `{"PipelineOpenApiPublishResult":{…}}` WRAP_ROOT_VALUE envelope in
  `publishPipelineOpenApi` via new `unwrapPipelineOpenApiPublishResult` (peer of
  `unwrapPipelineWebhookHooks`), covered by a new Vitest envelope test.
- Per-request unique scratch file via `Files.createTempFile(appDir, …)` with
  delete-on-failure cleanup (concurrent publishes no longer share one tmp path).
