# Erlang review — PR #7542: fix(WebUI): legacy template-variant read surface (#7494)

- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md`)
- Mode: independent reviewer (not the Work implementer). Static gate re-run from
  this review on the PR head (`mkd-code-review --machine-only`); no Ollama, no
  `--require-llm`; LLM stage skipped per host direction (not a block: in-diff
  machine findings are 0).
- Labels: operator:opencode, operator:night-issue-prs, model:muse-spark-1.3-contributor

## Scope

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7542
- Files (19–20): `rest` resource + `ITemplatesAdaptor` + `TemplateSummary.variant`,
  sitemanage `TemplateAdaptor` + `ApiUtils`, `TestTemplatesAdaptor` stub,
  Mockito/Spring tests both sides, WebUI catalog filter + badge + client,
  Vitest ×2, Playwright surface spec, product-docs ×2, live proof PNG.

## Evidence check (C1–C3/C5)

- modules_built: [rest, sitemanage, WebUI] — present
- build_evidence: per PR body — present
- downstream_checked: additive DTO field + additive GET endpoint; no
  signature/shape changes; `TestTemplatesAdaptor` stub updated — acceptable
- product-docs checkbox: checked (`admin/developer-templates.md`,
  `developer/rest.md`) — present
- C5: H2 QA cell green (surface spec 1 passed + 3 panel regressions, live
  proof PNG, zero server ERROR/FATAL) — present

## Static gate (this review, sanitized)

Machine analysis: 1 finding, **0 in-diff blocking bugs** (1 preexisting).
Recommendation: approve.

Preexisting row, adjudicated below — not a blocker, no residual filed:

- `paths.hardcoded_sep` on
  `rest/.../templates/TemplatesResource.java:540` — the flagged line is the
  preexisting `exportTemplate` `Content-Disposition: attachment; filename=…`
  header concatenation, untouched by this PR (only hunk in the file is the new
  `/variants` endpoint at ~L95). An HTTP header value is not a filesystem
  path; portable-path APIs do not apply. Genuine false positive — recorded
  here, no tech-debt issue (filing debt on an FP would be noise).

## Independent pass (this review)

- Read the `TemplatesResource.java` hunk in full: purely additive
  `GET /variants` endpoint, null-safe (`Optional…orElse(List.of())`),
  exception mapping mirrors the file's existing convention. No URL/path joins
  in new code.
- Change-class closure complete: resource + adaptor interface + sitemanage
  impl + test stub + both-side tests + WebUI client/panel + Vitest + Playwright
  + product-docs + live proof. No missing companions.
- No suppression comments added; none needed.

### Codex review

No actionable defects were identified against the supplied merge base. Both
focused frontend test files passed (15 tests); full Maven builds and live-CMS
integration tests were not run. (No in-diff `[P0]`/`[P1]` findings.)

## Verdict

**approve.** No in-diff bugs; closure complete; evidence complete. May merge
once required checks are green.
