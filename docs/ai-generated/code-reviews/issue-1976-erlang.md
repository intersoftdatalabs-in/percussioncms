# Pre-push local code review (Erlang) — issue 1976 slice 4

## Summary

Manual Erlang review (the `mkd-code-review` CLI and the canonical persona install are
absent on this host, so the manual path was used; no independent LLM pass was available
in the reviewer environment). Three rounds on the uncommitted worktree diff
(branch `bugfix/1976-replace-initd-with-systemd`, base `origin/main` 800f2be0f6):

- **Round 1 — BLOCK (1 hard gate).** B1: systemd availability was checked *after*
  legacy migration and helper/defaults writes, so a non-systemd host would lose its
  working legacy service and then abort.
- **Round 2 — BLOCK (1 residual hard gate).** B1 cleared (check moved to install-branch
  top, before all mutations, with a fail-closed namespace-soak leg). R1: the early
  check also gated the CMS-only `cleanupJBoss` action, which installs nothing.
- **Round 3 — LGTM.** No residual hard-gate findings; 0 blocking, 1 non-blocking
  follow-up (below), 9 cleared items across rounds.

## Gate

- Blocking bugs remaining: **0**
- May commit/push: **yes**

## Findings and resolutions

### B1 (critical, round 1 → cleared round 2)
`use_systemd_install()` exited when systemd was absent, but ran after
`migrateLegacyInitdInstall` and `installInitScriptAndDefaults` in
`install-jetty-service.sh` and both DTS scripts. **Fix:** call it at the start of the
install branch in all three installers, before migration, helper/defaults writes and
tree chown; regression leg in `scripts/linux-service-namespace-soak.sh` (remove
`/run/systemd/system` → install exits 1 with `systemd is required`, seeded legacy
helper/defaults/rc links untouched), asserted via `*-nosystemd.log` evidence in
`LinuxServiceNamespaceSoakTest` / `DtsLinuxServiceNamespaceSoakTest`.

### R1 (medium, round 2 → cleared round 3)
The top-of-branch check also gated `cleanupJBoss`. **Fix:**
`if [ "$cleanupJBoss" != "true" ]; then use_systemd_install; fi` in
`install-jetty-service.sh` only (DTS has no `cleanupJBoss`).

### N1/N5 (round 1 → addressed round 2)
Migration now ownership-checks the legacy default file (`JETTY_BASE` /
`CATALINA_HOME` must match this install tree, else uninstall-first refusal), logs the
legacy base, refuses migration if stopping the legacy service fails or it is still
running after stop, and clears stale pid/state files. Soak/QA seeds use the true
install-tree bases. Round 2 added the wrong-tree refusal soak leg (seeded foreign
base → refused, legacy untouched) asserted via `*-wrongtree.log`; README migration
sections document the same-tree requirement and the no-base-recorded trade-off (R5).

### N2/R3 (stale soak docs → addressed)
`scripts/README.md`, `docker/README.md`, `modules/perc-qa-automation/README.md`,
`docker/scripts/perc-devctl.py` (docstring + dry-run plan),
`docker/scripts/qa_service_lifecycle.py` layout-check docstring and the Python test
comment now describe `--initd` rejection, the fail-closed leg and seeded legacy
migration instead of the old `--initd`-only legs.

### N4 (dead flag → addressed)
`FORCE_SYSTEMD` removed from all three installers; `--systemd` is an accepted no-op
arm documented in usage/comments (systemd is required regardless).

### Follow-up (non-blocking, deferred by design)
`modules/perc-jetty/AGENTS.md:14` still says init.d is the fallback (`--initd`).
Rule files require explicit human review before commit (root `AGENTS.md` hard gate),
so the line is intentionally **not** edited in this change; it needs a human-approved
follow-up after #1976 lands. The classic PSServiceWrapper installer
(`system/release/installer/Linux/`) is likewise out of scope for this slice and
remains a follow-up.

## Verification referenced by this review

- `bash -n` OK: `install-jetty-service.sh`, `DTSProductionService.sh`,
  `DTSStagingService.sh`, `scripts/linux-service-namespace-soak.sh`.
- `python docker/scripts/test_qa_service_lifecycle.py`: 53 tests OK (round-2 reviewer
  also re-ran: 53 OK).
- Tiered Maven (JDK 25): `modules/perc-jetty` BUILD SUCCESS (24 tests, 0 failures,
  3 skipped — Linux-only soaks + packaged-zip assumption on Windows);
  `delivery-tier-distribution` BUILD SUCCESS (18 tests, 0 failures, 1 skipped —
  Linux-only soak). `perc-distribution-tree` test class verified 3/3 via a direct
  JUnit Platform run (standalone module build requires reactor WebUI upstream —
  pre-existing, unrelated to this test-only change).
- Product-docs smoke (`scripts/ci-smoke-product-docs.bat`): OK, 65 pages built.
