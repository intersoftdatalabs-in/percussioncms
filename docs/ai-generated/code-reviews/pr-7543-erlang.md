# Erlang review — PR #7543: fix(WebUI): unsaved-changes review drawer (#7524)

- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md`)
- Mode: independent reviewer (not the Work implementer). Static gate re-run from
  this review on the PR head (`mkd-code-review --machine-only`); no Ollama, no
  `--require-llm`; LLM stage skipped per host direction (not a block: in-diff
  machine findings are 0).
- Labels: operator:opencode, operator:night-issue-prs, model:muse-spark-1.3-contributor

## Scope

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7543
- Files (8–9): `editorReviewDrawer.ts` (new), `EditorHost.tsx` drawer markup +
  open/close/revert, `messages.ts`, CSS module, Vitest ×2, Playwright spec,
  product-docs row.

## Evidence check (C1–C3/C5)

- modules_built: [WebUI] — present
- build_evidence: per PR body (WebUI standalone clean install green) — present
- downstream_checked: none (TS-only editor addition; no Java/public-API shape
  change; no reverse-deps) — acceptable
- product-docs checkbox: checked (Review-unsaved-changes row in
  `admin/content-explorer.md`) — present
- C5 Tier L: H2 QA cell surface spec 2 passed, zero console/page errors, zero
  server ERROR/FATAL — present

## Static gate (this review, sanitized)

Machine analysis: **0 findings, 0 blocking bugs**. Recommendation: approve.

## Independent pass (this review)

- Verified the two Codex P2 locations against the diff (genuine, see below);
  `bulk-revert` carries `disabled={saving}` (~L6479) while the per-field
  `editor-review-revert-*` buttons (~L6562+) do not; `useDialogEscape(reviewOpen,
  false, …)` (~L1572) restores only an attached opener.
- No portable-path/file-I/O surface in this diff (drawer renders names and
  staged `File.name` summaries only; no binary bytes to the DOM).
- No suppression comments added; none needed.

### Codex review

Two `[P2]` findings (recorded, non-blocking); 17 focused tests passed:

- [P2] Disable per-field reverts while saving —
  `WebUI/src/main/ts/editor/EditorHost.tsx:6570-6573`. Save captures the
  draft + pending binaries first, so a mid-save revert is silently
  overwritten by the success response. Fix: `disabled={saving}` + guard
  `revertReviewField`. → Follow-up issue #7549 (p8).
- [P2] Restore focus to a fallback after reverting every field —
  `WebUI/src/main/ts/editor/EditorHost.tsx:4280-4283`. Reverting the last
  field unmounts the Review-changes opener; closing the drawer then drops
  focus to body. Fix: stable fallback (Save / first editable field) for
  Close + Escape. → Follow-up issue #7550 (p8).

(No in-diff `[P0]`/`[P1]` findings.)

## Verdict

**approve.** No in-diff bugs; P2 leftovers tracked as #7549/#7550, not merge
blockers. May merge once required checks are green.
