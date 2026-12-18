# Erlang review — issue #8403

Branch: fix/issue-8403-pipeline-security · Base: origin/main · Commits: 483347bfb8, c558ffa039, 0fec7dbf08

## Summary

Machine analysis found **16** finding(s) (5 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 36 analyzed
- In-diff: 7 finding(s); preexisting: 9
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: system/src/test/java/com/percussion/services/pipeline/PSPipelineBinaryAdapterTest.java:79 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 79)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: system/src/test/java/com/percussion/services/pipeline/PSPipelineBinaryAdapterTest.java:81 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 81)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:4021 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSaveSecurity` cognitive=24 (max 15), cyclomatic=24 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1228 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `populateTrustedContext` cognitive=16 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:3990 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `toSecuritySettings` cognitive=18 (max 15), cyclomatic=10 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 6 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:4149 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validatedNotifier` cognitive=20 (max 15), cyclomatic=19 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 7 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSClassicPipelineImporter.java:178 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mapAppAcl` cognitive=16 (max 15), cyclomatic=7 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 8 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java:349 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `execute` cognitive=29 (max 15), cyclomatic=24 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 9 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java:522 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `collectAclEntry` cognitive=16 (max 15), cyclomatic=7 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 10 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java:680 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `scalarStringList` cognitive=30 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 11 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/model/PipelineExecuteRequest.java:246 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `equals` cognitive=4 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (5)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1520` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:2131` -- *Justification*: : adjudicated intentional (issue #6759, (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java:86` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java:96` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java:1528` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)

</details>


### LLM review (agy / gemini-pro-orchestrator-neon) — round 1

Review of `git diff origin/main...HEAD` (commit `483347bfb8`, #8403):

### Findings

1. **`[BLOCK]` [PipelinesAdaptor.java:1090-1123](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L1090-L1123) — `enforceActiveGate` fails open for non-admin callers, hidden apps, and runtime lookup errors**
   - `enforceActiveGate` calls `summaryLoader.apply(tok)` with the caller's token. In production ([PipelinesAdaptor.java:262](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L262)), `summaryLoader` delegates to `PSServerXmlObjectStore.getApplicationSummaryObjects(tok, false)` ([PSServerXmlObjectStore.java:2842-2879](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/system/src/main/java/com/percussion/design/objectstore/server/PSServerXmlObjectStore.java#L2842-L2879)), which skips every hidden app and every app where the caller is neither server admin nor granted `DESIGN_READ`.
   - When `findSummaryByName(safeApp, sums)` returns `null` (line 1104-1106), `enforceActiveGate` returns early without checking `summary.isEnabled()` or `lifecycleOps.isActive(...)`. Any non-admin data caller (e.g., granted only `AACE_DATA_QUERY`) therefore bypasses the activation gate and can execute a **stopped** classic application (and, combined with finding #2, a disabled one).
   - Lines 1117-1122 also catch `RuntimeException` and log a warning instead of failing closed with `503`.

2. **`[BLOCK]` [PSPipelineRuntimeService.java:434-436](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L434-L436) & [PipelinesAdaptor.java:4532-4574](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L4532-L4574) — Native IR `app.enabled` goes stale when toggled via `PUT /enabled`, permanently locking out re-enabled apps**
   - `enforceApplicationSecurity` now rejects execution with `503` whenever `document.getApp().isEnabled()` is `false`.
   - If a classic application is created disabled (the default in `createApplication`) or temporarily disabled when any native IR write (`putSecurity`, `putTracing`, resource persist) imports it via `PSClassicPipelineImporter.mapAppMeta` ([PSClassicPipelineImporter.java:162](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/system/services/src/com/percussion/services/pipeline/PSClassicPipelineImporter.java#L162)), the saved native IR records `"enabled": false`.
   - `PipelinesAdaptor.setApplicationEnabled` only updates the classic `PSApplication` via `persistOps.saveEnabledFlag` and never syncs `doc.getApp().setEnabled(enabled)` in native IR. Once saved while disabled, enabling and starting the app leaves `doc.getApp().isEnabled() == false`, causing `execute` and `testInvoke` to fail with `503` indefinitely. Conversely, disabling an app leaves native IR `enabled: true` (allowing non-admin callers to bypass via finding #1).

3. **`[BLOCK]` [PipelinesAdaptor.java:4351-4369](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L4351-L4369) & [PSPipelineRuntimeService.java:313-328](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L313-L328) — Binary retrieve endpoint bypasses activation gate, ACL, and encryptor policy**
   - [rest.md:2762](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/product-docs/8.2/developer/rest.md#L2762) documents that `QUERY` or binary retrieve requires data query ACL permission, and `requiredDataAccessBit` ([PSPipelineRuntimeService.java:598](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L598)) checks `isBinaryResource(resource)`.
   - However, `GET /services/pipelines/{app}/resources/{resource}/binary` (`PipelinesAdaptor.retrieveBinary` → `PSPipelineRuntimeService.retrieveBinary`) never calls `enforceActiveGate(safeApp)`, never builds trusted user/transport context, and never runs `enforceApplicationSecurity`. Disabled/stopped, ACL-restricted, or TLS-required apps still serve binary fixture bytes over plaintext HTTP to any caller.

4. **`[NON-BLOCKING]` [PipelinesAdaptor.java:3905-3907](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L3905-L3907) — Null-check bug on `doc.getApp()`**
   - `if (doc.getApp() == null || StringUtils.isBlank(doc.getApp().getName())) { doc.getApp().setName(name); }` would throw a `NullPointerException` if `doc.getApp()` were ever `null` (currently unreachable on concrete `PipelineIrDocument` instances because `setApp(null)` substitutes a new `PipelineAppMeta`, but fragile against mocks/subclasses). Initialize `doc.setApp(new PipelineAppMeta())` before dereferencing or drop the dead null branch.

5. **`[NON-BLOCKING]` [PipelinesAdaptor.java:4055-4057](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L4055-L4057) — ACL entry uniqueness ignores principal `type`**
   - `validatedAclEntry` keys uniqueness on `name.toLowerCase(Locale.ROOT)` alone, whereas classic `PSAclHandler` ([PSAclHandler.java:350-392](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/system/src/main/java/com/percussion/security/PSAclHandler.java#L350-L392)) namespaces `USER`, `GROUP`, and `ROLE` in separate maps. Keying uniqueness by `(type, name.toLowerCase(Locale.ROOT))` would preserve round-trip compatibility when a classic app has a user and a role with the same name.


### LLM review (agy / gemini-pro-orchestrator-neon) — round 2

### Review Findings (`git diff origin/main...HEAD`)

#### `[BLOCK]`

1. **[PipelinesAdaptor.java:1116-1122](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L1116-L1122)** — `enforceActiveGate` turns unknown applications and native-only IR applications into HTTP **503** on live requests.
   - Under any live HTTP request (`PSSecurityFilter.getCurrentRequest() != null`), when `findSummaryByName(safeApp, sums)` returns `null`, `enforceActiveGate` unconditionally falls through to `if (!lifecycleOps.isActive(safeApp))` (`PSServer.isApplicationActive(safeApp)`) and throws `503 Service Unavailable` (`ERR_APP_NOT_ACTIVE`).
   - **Broken contract #1 (404 → 503):** Calling `execute`, `testInvoke`, or `retrieveBinary` with a nonexistent application name now returns **503** before reaching the IR/runtime lookup that maps missing apps to **404**.
   - **Broken contract #2 (native-only IR apps blocked):** Native-only IR applications stored under `ObjectStore/pipeline-ir/` without a running classic `PSApplication` in `PSServer` have `summary == null` and `PSServer.isApplicationActive(safeApp) == false`, so they are always rejected with **503** — directly contradicting the Javadoc at lines 1087–1088 ("Native-only IR apps (not in the catalog) are gated by `PipelineAppMeta.enabled` in the runtime service").
   - **Missing regression test:** Existing 404 / native-only tests in `PipelinesAdaptorTest` run with `PSSecurityFilter.getCurrentRequest() == null` (short-circuiting at line 1098), so this path is untested under an active `PSRequest`.

#### `[NON-BLOCKING]`

1. **[PipelineDetailPanel.tsx:7260-7262](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L7260-L7262)** — The **Save security settings** button sets `disabled={fieldsLocked || securityBusy}` but styles with `securityBusy ? disabledPrimary : primaryButton`, so it keeps the enabled primary styling while locked (`fieldsLocked && !securityBusy`).
2. **[rest.md:2739](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/product-docs/8.2/developer/rest.md#L2739)** — Doc table says ACL entries require `unique names`, whereas `PipelinesAdaptor.validatedAclEntry` enforces uniqueness per `(type, name)` (`ACL entry names must be unique per type`).


### LLM review (agy / gemini-pro-orchestrator-neon) — round 3 (final)

No `[BLOCK]` findings — **no actionable regressions**.

### `[NON-BLOCKING]` findings

- [PipelineDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L7227-L7229) (`WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:7229`): The save button sets `disabled={fieldsLocked || securityBusy}`, while its style only checks `securityBusy ? disabledPrimary : primaryButton` instead of `fieldsLocked || securityBusy ? disabledPrimary : primaryButton` (minor visual styling nit).
- [PipelinesAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L4036) (`projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:4036`): Minor Javadoc punctuation typo (`on failure?` → `on failure.`).
- [PSPipelineRuntimeService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a3-20261218/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L534-L542) (`system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java:534-542`): `collectAclEntry` matches `ROLE`/`GROUP` entries without gating on `authenticated`. Through `PipelinesAdaptor.populateTrustedContext`, unauthenticated callers always have empty roles/groups so this is not reachable over REST, though guarding `authenticated && containsIgnoreCase(...)` would make direct in-JVM callers equally defensive.

### Summary of checks
- **Runtime & adaptor security gates**: `enforceApplicationSecurity` (activation, TLS/key-strength encryptor, classic `PSAclHandler`-aligned ACL evaluation) runs before hooks, webhooks, cache, and adapters for both `execute` and `retrieveBinary`; `PipelinesAdaptor` overwrites client `secureTransport`/`tlsKeyBits` from the live servlet request/CGI, syncs native IR `enabled` in `setApplicationEnabled`, and handles non-admin/hidden/native-only/missing apps cleanly in `enforceActiveGate`.
- **Change-class completeness & repo gates**: REST DTOs + `TestPipelinesAdaptor` stub, unit/JSON/importer/runtime/adaptor/Vitest/TMX/Playwright tests, `product-docs/8.2/` updates, cross-platform path handling (`Paths.get(...)`), and `Copyright (c) 2026 Intersoft Data Labs, Inc.` headers on all new source files are in place.

