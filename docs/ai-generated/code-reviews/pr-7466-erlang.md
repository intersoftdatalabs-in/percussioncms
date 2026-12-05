# Erlang independent review — PR #7466 (fix(qa): US1 live-detail leg binding creation pins to the server)

Status: LGTM (clean, one Codex [P2] recorded non-blocking). No approve/merge: own-model PR per run hard ban — left open for morning human.

- Persona: erlang 0.1.1 (`PATTERNS.md` loaded). Review-only; no fixes authored.
- Scope: base `origin/main`, head `e85cd1e92a3e58b9b02af90c8f2fe5b164288b8d`. Files: 9 analyzed (schema + helper + live spec + unit + package.json + example JSON + product-docs + review-evidence md).
- Command: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (no Ollama, operator direction 2026-11-22; no `--models`, no `--require-llm`).

## Static gate

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode). Recommendation: approve. Blocking bugs: 0.

## Independent diff pass (0 in-diff bugs)

- The stubbed `content-create-matrix.spec.js` proves the New-item + editor UI flow against stubs, so a server-side field rename would stay green. The new `content-create-live-matrix.spec.js` closes that gap: per pinned type it reads the REAL `GET /Rhythmyx/services/contenttypes/{name}` detail and asserts the pinned round-trip/negative fields exist as required `sys_EditBox` controls. First live run exposed 18 drifted pins, re-pinned to the live-required `sys_title` — the exact regression class this leg exists to catch.
- Failure paths are behavioral, not structural: unit suite (8/8) covers detail normalization, per-type cross-checks, and row build/validate with no live CMS; the spec asserts HTTP 2xx plus empty `problems` per type.
- Change-class closure complete: helper + spec + unit + `test:unit` registration in `package.json` + schema `liveDetail` case/enum + example JSON + product-docs section with run commands and the named-skip contract. No prod surface (QA-only change).
- Cross-platform: `path.join(__dirname, …)` for schema/results paths; URL built with trailing-slash trim + `encodeURIComponent`; auth via the pre-existing helper (no new secrets). License headers: new files carry 2026 Intersoft Apache headers.
- No suppressed findings; no rule/instruction files in the diff.

## Codex review

One [P2], recorded non-blocking (run still fails red on a detail failure; results JSON is evidence, not the gate; the worker-restart scenario needs a crash, not a plain assertion failure — and the behavior is disclosed in the spec's own `afterAll` comment):

- `[P2] Preserve matrix outcomes across worker restarts` — `modules/perc-qa-automation/frontend/tests/content-create-live-matrix.spec.js:133-136`: `caseOutcomes` is worker-local, so a worker replacement loses earlier outcomes and failed cases record as `skip` in the results JSON. Recorded as a suggestion; not filed (in-diff, by-design, disclosed in code).

## CI snapshot

CodeQL success, CodeQL neutral, Analyze (javascript-typescript) success, QA wiring success, Detect language changes success, signed-commits ubuntu+windows success, product-docs build smoke success; H2 live + Analyze (java-kotlin) skipped (no Java prod changes). 0 failed.

## Residuals

None filed. No preexisting/complexity machine rows in touched files (nothing to dedupe). The Codex [P2] above is recorded, not filed.

## Verdict

LGTM (clean) — comment only, no approval, no merge, no thread resolution (host follow-up owns threads).
