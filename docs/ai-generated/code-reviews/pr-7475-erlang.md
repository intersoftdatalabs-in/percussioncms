# Erlang independent review — PR #7475 (fix(qa): seed + green the US3 aggregate DTS interaction matrix)

Status: LGTM (clean; Codex confirms no actionable regressions). Checks green — approve and merge.

- Persona: erlang 0.1.1 (`PATTERNS.md` loaded). Review-only; no fixes authored.
- Scope: base `origin/main`, head `5752309ca3059f253f9d88b0bd0e14f6f417f2d`. Files: 9 analyzed.
- Command: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (no Ollama, operator direction 2026-11-22; no `--models`, no `--require-llm`).
- Leftover pass: re-review on the current head (single commit on origin/main). Cycle `stonemonkey-20261130T195543Z`.

## Static gate

Machine analysis found **17** finding(s) (17 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

- Base: origin/main, Head: HEAD, Files: 9 analyzed
- In-diff: 2 finding(s); preexisting: 15
- Persona: erlang 0.1.1

Recommendation: approve. Blocking bugs: 0. May commit/push: yes.

Both in-diff suppressed rows were independently verified as adjudicated false positives:

- `secrets.heuristic` on `docker/scripts/perc-devctl.py:5005` — the flagged line carries the literal placeholder `DTS_FIXTURE_PASSWORD=<membership-password>`, never a credential value (in-source suppression cites #7420, precedent #6568/#6341; rule id correct).
- `secrets.heuristic` on `docker/scripts/test_qa_seed_widget_fixtures.py:557` — test-only placeholder assertion against the redacted `SECRET` constant, never a live credential (cites #7420, precedent #6341; rule id correct).

The 15 preexisting rows (help-text vocabulary, container-internal paths in mocked fixtures, JSON wire-literal escapes) carry issue-backed justifications and are untouched by this diff.

## Independent diff pass (0 in-diff bugs)

- `_InteractionSeedFlow` (`qa_seed_widget_fixtures.py`): poll vote rides `pollSubmits` (saving `pollResults` answers ERROR on the live service), forms submit rides the widget shape (`perc_formName` + `perc_hostUrl`, 302-to-success.html asserted), best-effort admin delete precedes member register so a wedged fixture address cannot stick at `MEMBER_EXISTS`, descriptor PUT retries 3×, index rows delete-then-post with double-slash entry URLs. Every phase funnels transport failures into `_SeedAbort` with named details — no false-green paths; `execute()` always cleans the staging dir and returns a verify result.
- Credential hygiene: `resolve_membership_password` (explicit flag → env → fresh `Qa-<digits>!x9` random via `secrets.randbelow`); delivery credential resolved once in `cmd_qa_seed_widget_fixtures` so both flows provision and seed with the same password; plan/describe outputs carry only the redacted email and fixture names (pinned by redaction tests). Unverified TLS is confined to the QA-cell HTTPS origin with the documented trust-posture comment.
- `resolve_qa_dts_https_base` order (env → `docker port` → newest qa-up log → preferred env/freeport) is pinned by 5 unit tests including the last-valid-port parser rule (99999 rejected); port parsing range-validates 1–65535.
- Aggregate spec + helper: vote/submit shapes match the seeder contracts; feed/metadata criteria use the extractor's `site = '...'` equality (colon form 302s); forms summaries leg rides published DTS HTTPS + delivery auth with a named skip when the origin/credential is absent; error pages echoing the fixture name cannot verify (2xx status gates before the body match, with a dedicated regression test).
- Parity guard pins seeder constants against the helper's `fixtureDefault` strings so the two cannot drift.
- Change-class closure complete: seeder + `perc-devctl` driver wiring + 44 seeder tests + 5 HTTPS-resolution tests + helper unit tests + spec/helper updates + product-docs runbook (flags, env, 6/6 evidence row).
- Cross-platform: `Path` joins throughout, no hardcoded OS separators in new code; no secrets committed (cell defaults mirror the preexisting forms-confirmation-matrix peer shape).

## Codex review

No actionable regressions. Quote: "No actionable regressions were identified. All 44 seeder tests, five HTTPS-resolution tests, and the interaction-helper unit test passed. Live Docker/Playwright verification was not rerun."

## CI snapshot (at review time)

CodeQL pass, Analyze (javascript-typescript) pass, Analyze (java-kotlin) skipping (no Java changes), Detect language changes pass, QA wiring pass, product-docs build smoke pass, python-build-scripts ubuntu+windows pass, signed-commits ubuntu+windows pass; H2 live skipped (expected skip). 0 failed, 0 pending — green.

## Residuals

- Filed this run: none. All machine rows are adjudicated suppressions; no preexisting bug/complexity rows in touched files; Codex clean.

## Close evidence — issue #7420

- All dynamic-widget interactions green against DTS cell: 6/6 pass live, CMS-only re-run 6 skipped exit 0, deep family 18/18 no regressions, no-credential run 4 pass + 2 named skips. OK.
- Surface spec updated; zero console errors; server.log 0 ERROR/FATAL (API-only specs, no page context; 0 new DTS ERROR in the green window). OK.
- C1 build evidence in PR body: system 3266 green, perc-qa-automation green, npm unit 780/780, pytest 44/44 + 5/5, product-docs smoke 60 pages OK. OK (quantitative).

## Verdict

LGTM (clean) — approve and squash-merge. No BLOCK findings.
