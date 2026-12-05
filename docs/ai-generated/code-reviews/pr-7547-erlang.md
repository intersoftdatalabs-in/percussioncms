# Erlang review — PR #7547: fix(WebUI): reduce EditorHost create-error complexity (#7538)

- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md`)
- Mode: independent reviewer (not the Work implementer). Static gate re-run from
  this review on the PR head (`mkd-code-review --machine-only`); no Ollama, no
  `--require-llm`; LLM stage skipped per host direction (not a block: in-diff
  machine findings are 0).
- Labels: operator:opencode, operator:night-issue-prs, model:muse-spark-1.3-contributor

## Scope

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7547
- Files (4): `editorCreate.ts` (+`editorCreateErrorKey`,
  +`validateEditorCreateInput`), `EditorHost.tsx` (host thinned to one call
  site), `editorCreate.test.ts` (9 tests), issue-7538 review note.

## Evidence check (C1–C3/C5)

- modules_built: [WebUI] — present
- build_evidence: per PR body — present
- downstream_checked: none (new exports in an existing editor module; no
  public API / reverse-dep signature change; `editorRelatedQuickAdd`
  untouched) — acceptable
- product-docs: N/A (pure refactor, no user-visible/operator change) — accepted

## Static gate (this review, sanitized)

Machine analysis: 1 finding, **0 in-diff blocking bugs** (1 preexisting).
Recommendation: approve.

Preexisting row (in PR-touched file, out-of-diff hunk — deduped, not filed):

- `complexity.cognitive` on `WebUI/src/main/ts/editor/EditorHost.tsx:4781`,
  function `setRecycleBusy` (cognitive=17/max 15, cyclomatic=9/max 15). The
  enclosing `continueRecycle` flow predates this PR; this PR's EditorHost
  hunks start ~L4799 (create-error thinning only). Out of scope here.
  **Dedupe hit:** already tracked as open residual issue #7548 (filed from
  PR #7547's own gate pass) — reuse-and-link, no duplicate filed.

## Independent pass (this review)

- Read the `editorCreate.ts` hunk: `editorCreateErrorKey` maps the existing
  reason union to the existing message keys; `validateEditorCreateInput`
  runs the same guard chain (promote mode → incomplete request → NUL name →
  NUL folder) in the same order with the same keys. No behavior change
  credibly holds; host keeps one `ok` branch.
- No suppression comments added; none needed.

### Codex review

No actionable defects. The refactor preserves validation order, request
construction, and error-message mapping without identifiable regressions.
All 9 focused editorCreate tests passed; a full Maven build was not run.
(No in-diff `[P0]`/`[P1]` findings.)

## Verdict

**approve.** No in-diff bugs; preexisting complexity row already tracked as
#7548. May merge once required checks are green.
