# Erlang independent review — PR #7478 (fix(pipelines): persist updater key columns with fail-closed validation)

Status: LGTM (clean; Codex [P1] dedupes to open #7477, [P2] dedupes to open #7481). Checks green — approve and merge.

- Persona: erlang 0.1.1 (`PATTERNS.md` loaded). Review-only; no fixes authored.
- Scope: base `origin/main`, head `2bae9d867bebca6abbc14a124159b8b560a0412b`. Files: 25 analyzed.
- Command: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (no Ollama, operator direction 2026-11-22; no `--models`, no `--require-llm`).
- Leftover pass: head unchanged since the prior review; static gate re-run + Codex re-run to confirm. Cycle `stonemonkey-20261130T195543Z`.

## Static gate

Machine analysis found **1** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

- Base: origin/main, Head: HEAD, Files: 25 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1

Recommendation: approve. Blocking bugs: 0. May commit/push: yes.

The single suppressed row (`paths.hardcoded_sep` on preexisting `PipelinesResource.java:1269`) carries an issue-backed justification (#6759) and is untouched by this diff. The `PipelineUpdaterJsonTest` JSON wire literal carries a correct in-source suppression (escapes, not a path).

## Independent diff pass (0 in-diff bugs)

- Fail-closed validation (`PipelinesAdaptor.requireValidKeyColumns`): blank entries, case-insensitive duplicates (bare-name comparison), unknown keys, and keys on resources with no mapped backend columns are all 400 with `ir.save` never reached — each pinned by an adaptor test asserting 400 + `verify(ir, never()).save(any())`. Classic `ALIAS.COLUMN` backends normalize to bare names on both sides, so classic-imported keys save cleanly (pinned by bare-key accept + cross-qualification reject tests).
- `bareColumnName` is null-safe (`trim` of `""`, `lastSegment` fallback returns the trimmed input, never null); a degenerate `"."` entry falls through to the unknown-key 400. `getKeyColumns()` never returns null (field initialized, setter null→empty), so `raw.size()` cannot NPE.
- `toUpdaterStageIr`/`fromUpdaterStageIr` round-trip order; `UpdaterStageIr` defensive-copies; `equals`/`hashCode` extended. Classic import records only `isKey` columns, skips malformed entries without failing the import (pinned by ordered-keys fixture + JSON round-trip test).
- Transaction scope (absorbed #7458, same parent #1690): `PUT …/transactionMode` is admin-gated, null-body → 400 naming the body, `requireWriteFields` at the resource plus `requireKnownTransactionMode` at the adaptor (case/whitespace normalized, closed `none|row|all`), and `requireUpdateKindForTransactionMode` rejects non-update kinds with 400 before any `ir.save`. REST-layer null-mode NPE audit: both `mode.trim()` sites are dominated by a null/blank guard (`requireWriteFields` throws on null/empty first; `mode.trim()` in the unknown message is reached only when normalized is non-empty). `TestPipelinesAdaptor` stub extended for the new interface method (shared-context closure holds).
- `unwrapPipelineMapper` singular-echo normalization is preexisting (used by `dataSets`/`resources` peers), pinned by a new single-row-object test; no contract change for list shapes.
- WebUI: updater editor prefills from stored IR, echoes saved keys, surfaces 400s inline; tx-scope editor mirrors the contract. Client blank-token filtering means the server blank-400 is unreachable from this UI — valid saved state in all cases (see Codex [P2] → #7481).
- Change-class closure complete: rest DTOs + resource + adaptor interface + sitemanage impl + test stub + classic importer + WebUI API/types/panel/messages + 13 WebUI tests + 7 adaptor tests + wire-shape tests + 2 Playwright specs + proof PNGs + product-docs (endpoint table + behavior paragraphs).
- Copyright headers correct on all new files (2026 Intersoft); no rule/instruction files; no secrets (passwords travel via operator env/flags, never printed — pinned by redaction tests).

## Codex review

One [P1] + one [P2], both deduped to already-open issues (non-blocking for this persist+validate slice).

- [P1] Persisted updater keys not yet consumed by execution — `system/services/src/com/percussion/services/pipeline/model/UpdaterStageIr.java:80-87`: execution resolves keys from `PipelineExecuteRequest` only. Already tracked as #7477 (execute-fallback slice, out of this persist+validate slice by design; issue open). Deduped, not refiled.
- [P2] Client blank-token shaping vs advertised blank-400 — `WebUI/src/main/ts/developer/PipelineDetailPanel.tsx`: entering `sku,,name` or `,` filters empty tokens client-side. Already tracked as #7481 (p8). Deduped, not refiled.

<details>
<summary>Full sanitized Codex output</summary>

The new persisted row-identity configuration is not consumed by execution, and the editor silently removes invalid blank entries instead of rejecting them.

- [P1] Apply persisted updater keys during mutation planning — `system/services/src/com/percussion/services/pipeline/model/UpdaterStageIr.java:80-87`
- [P2] Reject blank key entries instead of silently removing them — `WebUI/src/main/ts/developer/PipelineDetailPanel.tsx`

</details>

## CI snapshot (at review time)

CodeQL pass, Analyze (java-kotlin) pass, Analyze (javascript-typescript) pass, Detect language changes pass, QA wiring pass, product-docs build smoke pass, signed-commits ubuntu+windows pass; H2 live skipped (expected skip). 0 failed, 0 pending — green.

## Residuals

- Filed this run: none. Codex findings dedupe to #7477 (execute fallback) and #7481 (p8).
- Deduped (already open): #7477, #7481.

## Close evidence — issue #7458 (this PR's `Fixes` target)

- REST + sitemanage + SPA vertical: PUT key-columns + PUT transactionMode ends, adaptor impls, SPA editors. OK.
- Unit tests + module C1 green: rest 1931, sitemanage 4534, WebUI vitest 10446 + surefire 84, system 3268. OK (quantitative).
- Playwright H2 surface: updater-keys 1 passed + tx-scope 1 passed, zero console errors, `server.log` 0 ERROR/FATAL. OK.
- Product-docs note: `developer-pipelines.md` update-policy + transaction-scope paragraphs. OK.
- Erlang + Codex clean: this report (0 blocking; Codex deduped). OK.
- Note: the body line "`Fixes #7457` … do not merge until #7464/#7465/#7477 residuals land … (issue #7457 stays open)" governs #7457's close behavior, not this PR's mergeability — GitHub confirms only #7458 is a closing reference, #7464/#7465/#7477 are open future slices by design, and #7457 stays open after merge as intended.

## Verdict

LGTM (clean) — approve and squash-merge. No BLOCK findings.
