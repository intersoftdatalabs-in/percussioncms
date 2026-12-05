# Erlang review — PR #7591: fix(perc-toolkit): replace EOL Jcrop 0.9.12 with cropperjs 1.6.2 (#7575)

- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md`)
- Mode: independent reviewer (not the Work implementer). Static gate re-run from
  this review on the PR head (`mkd-code-review --machine-only`); no Ollama, no
  `--require-llm`; LLM stage skipped per host direction (not a block: in-diff
  machine findings are 0).
- Labels: operator:opencode, operator:night-issue-prs, model:muse-spark-1.3-contributor

## Scope

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7591
- Files (18): vendored `cropper.min.js` + `cropper.min.css` added, EOL
  `jquery.Jcrop.min.js` + `Jcrop.gif` removed, `cropper_custom.js` rewritten
  (first-party glue preserving the frozen `{x,y,w,h[,resize_w,resize_h]}`
  server contract), `rx_ImageCroppingControl.xsl` (+6/−), contract-lock test
  `ImageCropSelectionContractLockTest` updated, `InstallerPayloadVendoredJsAuditTest`
  updated, new `scripts/verify-cropper-contract.cjs` (32 checks), product-docs
  `developer-ce-controls.md`, plus the Work self-review
  `docs/ai-generated/code-reviews/issue-7575-erlang.md`.

## Evidence check (C1–C3/C5)

- modules_built: [perc-toolkit] — present
- build_evidence: `clean install` affected scope BUILD SUCCESS, Tests run: 22,
  Failures: 0 (JDK 21); `node scripts/verify-cropper-contract.cjs` → 32
  checks passed — present. Full module suite at cycle-verify per tier note.
- downstream_checked: server contract keys unchanged (translation at the
  `JSON.stringify` boundary); viewMode 1 keeps selections in-bounds for
  `BufferedImage.getSubimage()` — acceptable
- product-docs checkbox: CE controls page — present
- C5: contract script + lock test as executable proof (no new UI screen) —
  present

## Static gate (this review, sanitized)

Machine analysis: **0** findings, **0** blocking bugs. LLM skipped (machine_only_mode).
Recommendation: approve.

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 14 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Independent pass (this review)

- Read `cropper_custom.js` in full: the `crop` handler suppresses the init
  auto-crop box while `!readyFired && json_values == null` and restores stored
  selections in `ready`; width/height→w/h translation rounds the bottom-right
  endpoint so edge selections never exceed the image boundary. Coordinate math
  is sound for the reviewed paths.
- Change-class closure complete for a vendored-lib replacement: lib add/remove
  lockstep + glue rewrite + XSL wiring + contract-lock test + payload audit
  test + verify script + product-docs. No REST/Java companions (client-only
  surface, server contract frozen).
- One edge noted below (Codex P2) — recorded, not blocking.

### Codex review

Empty controls can acquire an unintended crop during responsive redraws. The stubbed contract checks do not exercise this library-driven behavior.

Review comment:

- [P2] Preserve empty selection through responsive redraws — `modules/perc-toolkit/src/main/resources/InstallDir/rx_resources/js/cropper_custom.js:80-84`
  For an empty control, this suppresses initialization events but leaves Cropper's default auto-crop active. After `ready`, resizing the browser so the container changes size triggers Cropper's responsive redraw and another `crop` event, which writes the default rectangle into the hidden field without any selection by the user. Saving can therefore submit an unintended crop. Disable auto-cropping for empty controls and explicitly activate cropping when restoring a selection or accepting manual input; add a regression test for resizing before any user selection.

Erlang verdict on Codex P2: genuine edge (verified: post-`ready` `crop`
events pass the guard on empty controls, and the slot field is written by
`on_change_update`), but suggestion-grade — requires resize-before-selection
on an empty control; recoverable (user can re-crop). Recorded, not blocking.
Filed as residual
https://github.com/intersoftdatalabs-in/percussioncms/issues/7598 (tech-debt,
p8). No `[P0]`/`[P1]` findings.

## Verdict

- **LGTM** — static gate clean (0 in-diff machine findings), Codex clean
  except one recorded P2 (residual #7598). No approve/merge by this review:
  own-model PR (model:muse-spark-1.3-contributor), per host direction all
  findings go to report only — hand-off to host for merge decision.
- Residuals: https://github.com/intersoftdatalabs-in/percussioncms/issues/7598
