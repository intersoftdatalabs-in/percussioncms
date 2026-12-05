# Erlang this-run review — PR #7605 (fix(WebUI): Design history panel for template versions, #7570)

- Persona: erlang 0.1.1 | Engine: full manual diff review + seat `mkd-code-review --machine-only` (0 findings × 11 files) + two recorded Codex rounds + live C5 proof in body
- Cycle: stonemonkey-20261202T171044Z | Reviewer model: muse-spark-1.3-contributor | Date: 2026-12-02
- Parent: #7546. Base REST shape is merged #7600; branch does not build on #7594 (no shared files).

## Verdict: LGTM (approve)

## Scope

- `WebUI/src/main/ts/api/developer/templateVersionsApi.ts` (new, 213 lines): typed client honoring the rest `JacksonContextResolver` WRAP/UNWRAP_ROOT_VALUE contract; envelope-tolerant readers (wrapped preferred, flat accepted).
- `WebUI/src/main/ts/design/TemplateVersionHistoryPanel.tsx` (new, 571 lines): revision list, From/To compare with field-level notes, restore-with-confirm writing a new head revision (append-only), unsaved-edits guard, 403/409 handling, mutual Save/restore busy guards.
- `TemplateSourceEditor.tsx`: panel wiring, post-save `refreshKey`, post-restore refetch + notice, Save disabled during restore.
- Companions: `paths.ts` (`TEMPLATE_VERSIONS`), `messages.ts`, `design/index.ts`, Vitest suites (27 tests), Playwright surface spec, `product-docs/8.2/admin/template-versioning.md`.

## Checks performed

- Static gate (seat, recorded in body): 0 in-diff findings, approve.
- Dual-model trigger: **two** Codex rounds recorded with all findings fixed pre-push — round 1 [P1]+3×[P2] (restore root, compare unwrap, compare defaults, shared busy state), round 2 [P2]+[P3] (notify-after-unlock ordering, i18n count labels); plus three live-found envelope variances (`ArrayList` list, single-string `notes` collapse, `PSTemplateVersion` response root) fixed with live-shape tests. Zero in-diff P0/P1 confirmed.
- Independent diff review (this run): request/response envelope handling matches the documented server contract (server classes `TemplateVersionResource` / `TemplateVersionRestoreRequest` / `TemplateVersionComparison` verified present on main; `lockTemplate`/`unlockTemplate` in `assemblyApi.ts` verified). Restore-then-unlock-then-notify ordering is correct (no resync/unlock overlap). Stale-compare reset on template switch is handled; the residual edge (stale From/To strings when switching to a 0-version template) is inert — the compare UI only renders with ≥2 revisions and defaults recompute on load. Not a finding.
- Change-class closure: complete — API client + panel + editor wiring + Vitest (api + panel) + Playwright surface spec + product-docs admin procedures. Copyright header correct (Intersoft 2026).
- C5 live proof plausibility (Tier L, correct tier for TS-only UI): isolated cell (`PERC_QA_CELL_SUFFIX=b7570`, port 57701 — avoids the shared-port cross-traffic that polluted earlier boots), hot-deployed branch bundle, surface spec **1 passed**, zero JS console errors asserted in-spec, `server.log` 0 ERROR / 0 FATAL on the proof boot. Plausible and sufficient; earlier-boot ERRORs are attributed to out-of-scope code paths on the shared port, which is consistent with the isolation story.
- `gh pr checks`: all pass (QA wiring, product-docs smoke, JS/TS CodeQL, signed-commits ×2).

## Findings

- In-diff bugs: **0**.
- Residuals filed: none (no preexisting machine rows in scope; seat machine run reported zero findings total).

## Merge

Eligible (LGTM + green checks + recorded Codex zero in-diff P0/P1). Merged by this review run; see summary.
