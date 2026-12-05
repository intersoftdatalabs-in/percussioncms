## Pre-push local code review

# Erlang review — PR #7600 (independent, sub-agent erlang-review)

- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md`); engine `mkd-code-review 0.6.0`
- Mode: independent reviewer (not the Work implementer). Static gate re-run from the PR head checkout (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`); no Ollama, no `--require-llm`, no provider keys. LLM stage skipped per host direction — disclosed here, not a merge block (in-diff machine findings: 0).
- Labels: operator:opencode, operator:night-issue-prs, model:muse-spark-1.3-contributor
- Verdict: **LGTM** — 0 in-diff real bugs; Codex clean (no P0/P1); 0 unresolved review threads; no required status checks on `main`; both commits GPG-signed.

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 18 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/data/cmsTableDef.xml:1648 (preexisting)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 1648)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

No actionable regressions were identified against the supplied merge base. The persistence, REST wiring, restore safeguards, and accompanying tests appear consistent with the surrounding implementation. Full module builds and test suites were not run during this review.

(Review history, per PR body: four earlier Codex rounds each raised in-diff findings and each was fixed + re-verified — restore child-version reconciliation, after-commit store isolation, design-lock enforcement, stale-head/exact-revision return, dangling-slot rejection, order-insensitive revision match. Full module suites above were run per-seat: system/rest/sitemanage green.)

### Erlang adjudication (this review)

- **Static gate: 1 finding, 0 blocking, 0 in-diff.** The single preexisting `secrets.heuristic` row (`cmsTableDef.xml:1648`) is a verified false positive: the `RESET_REQUEST_PASSWORD_PAGE` column name in installer schema XML, untouched by this diff (this PR's hunk appends the new `PSX_TEMPLATE_VERSIONS` table elsewhere). Same adjudication as the #7594 Erlang review. No residual issue filed — filing tech-debt on a verified FP is noise; recorded here instead.
- **Independent pass (read, not just scanned):**
  - `TemplateVersionResource`: exception→status mapping is complete (`SecurityException`→403, `IllegalArgumentException`→400, `NoSuchElementException`→404, null adaptor→503, generic→500 with log); input validation (`templateId > 0`, `revision >= 1`, non-null restore body). No gaps.
  - `TemplateVersionAdaptor`: restore requires Admin **plus** the design-session lock held by the current user (409 otherwise, same protection as `PUT /templates`); `validateSlotsResolve` rejects restores referencing since-deleted slots with 400 — this is the exact hardening that became residual #7596 on sibling #7594, already handled here; live child versions (bindings/slots) are reconciled so still-present children merge instead of duplicate-inserting; the return value is the content-matched new revision (order-insensitive slot-id comparison), not a possibly stale head.
  - `PSTemplateVersionStore`: `REQUIRES_NEW` writes (a store failure can never poison the save), canonical gap-free per-template revisions (`MAX+1`, unique `(TEMPLATE_ID, REVISION_NO)`), retention via `templateVersionRetentionMax` (default 25, non-positive disables pruning).
  - `PSTemplateVersionRecorder`: persists the snapshot and emits the audit row from the save transaction's after-commit callback (immediate mode when no TX synchronization is active), so a rolled-back save leaves neither version rows nor audit rows.
  - Wiring: `restTemplateVersionResource` registered on the `rest-jax-rs` CXF server in `sitemanage-beans.xml`; `@PSSiteManageBean` present; **no `pom.xml` changes** (no `rest→sitemanage` edge — Maven direction rule holds).
  - Change-class closure (per `rest/AGENTS.md`): resource + adaptor interface + wire DTOs in `rest` ✓, Mockito `TemplateVersionResourceTest` ✓, Spring stub `TestTemplateVersionAdaptor` for the shared `MainTest` context ✓, sitemanage `TemplateVersionAdaptor` + `TemplateVersionAdaptorTest` ✓, schema XML ✓, `product-docs` ✓. No WebUI companion — correctly out of scope (history panel is #7570).
  - Copyright: new Java files carry `Copyright (c) 2026 Intersoft Data Labs, Inc.` + Apache 2.0 block ✓.
- **Nit (non-blocking, not filed):** `TestTemplateVersionAdaptor` is `@Component` without the peer-standard `@Lazy` (`TestSystemDefAdaptor` et al. carry both). Harmless — the stub is stateless with no injected deps, and the `rest` suite (incl. `MainTest` context load) is green. Convention polish only.
- **Sibling-PR note:** #7594 implements the same issue #7569 as a divergent sibling (different table `PSX_TEMPLATE_VERSION`, REST under `/templates/{id}/versions`, edits to existing `TemplatesResource`/`TemplateAdaptor`/`PSAssemblyService`). Same-path new files (`PSTemplateVersionRecord`/`PSTemplateVersionStore` + tests, `cmsTableDef.xml`, `template-versioning.md`) mean only one can merge cleanly. This PR merges first and closes #7569 (its branch commit carries `Fixes #7569`, mirrored into this body); #7594's owner should then rebase-or-close. Full assessment in `scratch/erlang-7600.json` (`duplicate_assessment`).

