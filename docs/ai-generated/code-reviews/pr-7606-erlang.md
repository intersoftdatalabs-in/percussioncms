# Erlang this-run review — PR #7606 (fix(perc-toolkit): keep empty crop control empty across redraw, #7598)

- Persona: erlang 0.1.1 | Engine: full manual diff review + seat `mkd-code-review --machine-only` (0 findings) + recorded Codex review + node-harness/Maven evidence in body
- Cycle: stonemonkey-20261202T171044Z | Reviewer model: muse-spark-1.3-contributor | Date: 2026-12-02

## Verdict: LGTM (approve) — merge HELD: `Analyze (java-kotlin)` still pending

## Scope

- `modules/perc-toolkit/src/main/resources/InstallDir/rx_resources/js/cropper_custom.js`: explicit-selection gate (`cropper_selection_active` per control; `autoCrop: json_values != null`; `cropstart` activation; empty-rectangle guard; `activate_cropper()` for the manual-input path). Vendored `cropper.min.js` untouched.
- `modules/perc-toolkit/scripts/verify-cropper-contract.cjs`: +6 checks (38 total).
- `ImageCropSelectionContractLockTest.java`: new `glueKeepsEmptyControlEmptyAcrossRedraw` lock test.

## Checks performed

- Static gate (seat, recorded in body): 0 findings, 0 blocking bugs, approve.
- Dual-model trigger: Codex review recorded (`No actionable regressions…; 38 crop-contract checks passed`) and the in-diff Codex P2 noted in the body was addressed. Zero in-diff P0/P1 confirmed.
- Independent diff review (this run): the root-cause analysis is sound — `readyFired` only guards pre-ready events, so a post-ready resize redraw re-emitting `crop` would post the default rect; `autoCrop:false` alone would not suffice (verified against the cropperjs 1.6.2 `resize → renderCanvas → output` chain cited in the body). The activation gate is the actual fix; `setData`-before-`crop()` ordering in the manual path is correct; the empty-rect guard covers selection-less `cropstart` sources (click, pinch-zoom). A pinch-zoom activating the gate without a box is inert — subsequent crop events carry no positive rect until a real selection exists. Not a finding.
- Change-class closure: complete — glue fix + executable harness (+6) + ported Java lock test + repro script (tip posts, fixed code leaves field empty). C5 live proof correctly N/A (installer editor crop round-trip needs a full CMS install + browser; same bar as #7591) with the node harness driving the real glue as the behavioral proof. Product-docs N/A is correct (restores documented behavior, no operator-facing change).
- Portability scan at PR head: clean (no OS-specific roots or separator joins; JS payload path).
- `gh pr checks`: **not fully green** — `Analyze (java-kotlin)` pending at review time (JS/TS passed, signed-commits ×2 passed). Build evidence in body is otherwise consistent (module `clean install`, 23 tests, no new warnings).

## Findings

- In-diff bugs: **0**.
- Residuals filed: none.

## Merge

NOT merged by this run — held for `Analyze (java-kotlin)` to complete. Approve recorded; host may merge on green (LGTM + recorded Codex zero in-diff P0/P1 already hold).
