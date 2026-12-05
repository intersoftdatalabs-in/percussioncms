<!--
Copyright (c) 2026 Intersoft Data Labs, Inc.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

See the License for the specific language governing permissions and
limitations under the License.
-->

# Erlang review — PR #7680 (Docker images to Java 25 LTS base, #7676)

Independent review (Erlang persona, separate from the Work implementer).
Cycle: stonemonkey-20261205T025611Z. Base: `origin/main`. Head: `9737f8f079`
(`work-7676-docker-java25`). Parent epic: #7663 (Java 25).

Tool: `mkd-code-review analyze --pack percussion --format markdown --gate advisory
--git-base origin/main --machine-only` (no Ollama per operator direction
2026-11-22; no paid fallbacks). Sanitized via
`scripts/sanitize-erlang-review.py` before filing.

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Manual verification (Erlang, same checkout)

- **Diff read in full** (`gh pr diff 7680`): 4 files — `docker/cms/Dockerfile`,
  `docker/matrix/Dockerfile`, `product-docs/8.2/admin/server-ops.md`,
  `docs/ai-generated/code-reviews/issue-7676-erlang.md` (pre-push record).
  Both Dockerfiles move `FROM eclipse-temurin:21-jre-jammy` to
  `eclipse-temurin:25-jre-jammy`; `JDK_JAVA_OPTIONS=-XX:-UseBASE64Intrinsics`
  retained; header/CVE comments updated to the 25 baseline (`25.0.5.1+`).
- **No stale base tag**: repo-wide grep for `temurin:21` / `21-jre-jammy`
  returns nothing. Remaining `21.x` mentions in `server-ops.md` (CVE range
  `21.0.0–21.0.13`, host-JDK `21.0.13.1+` guidance) are preexisting,
  out-of-diff, and factually still correct for host installs — not stale.
- **`Dockerfile.systemd`**: unchanged and correct — derives
  `FROM percussion-matrix-cell:local`, so it inherits the Java 25 base.
- **Behavioral evidence** (substitutes for unit tests on this Dockerfile-only
  change class): PR-body build evidence records matrix image built from these
  Dockerfiles, in-container `java -version` → Temurin `25.0.5.1+2`,
  `JDK_JAVA_OPTIONS` accepted, H2 qa-up + qa-health `RESULT:OK`,
  golden Playwright 2 passed, `server.log` 0 ERROR/FATAL; plus
  `system clean install` on JDK 25 (3283 tests green). The one red herring
  (first `qa-up` hitting `UnsupportedClassVersionError` on a Java 21 image)
  was a shared-tag collision with a sibling seat, not this diff — rebuilt
  from this branch and green.
- **Change-class closure**: product-docs companion present (container row in
  `server-ops.md` updated in the same PR). No Maven module touched, so no
  per-seat suite gate applies. No new operator procedure (same images, newer
  JRE) — checklist satisfied. Installer/perc-doctor Java 25 enforcement
  explicitly deferred to slice-2b (#7677); 3-OS/DB-matrix/DCE stay human
  gates on #7667. No scope creep demanded here.
- **Copyright headers**: the one new file (`issue-7676-erlang.md`) carries
  the 2026 Intersoft header — gate met.
- **Cross-platform**: Dockerfiles use portable `apt-get` + `WORKDIR` +
  absolute container paths only; no host path joins. Product-docs edit is
  prose. Nothing Windows/Unix-sensitive.
- **Security**: no secrets, no new sinks, no suppressed findings in diff.
  CodeQL gate job green (language analyzers correctly skipped — no
  Java/JS paths changed).

### Codex review

`timeout 900 codex review --base origin/main -c model_reasoning_effort=medium`
(read-only LLM reviewer, same checkout; sanitized):

> No actionable regressions were identified. Both Docker images consistently
> move to Java 25 while retaining the existing JVM mitigation. Static analysis
> passed; container builds and runtime smoke tests were not independently run.

Note: Codex reviews the diff only — container builds and runtime smoke tests
WERE run for this change and are recorded in the PR body build evidence
(matrix image verified Temurin 25.0.5.1+2, H2 qa-up + qa-health + golden
Playwright green, server.log 0 ERROR/FATAL). No in-diff `[P0]`/`[P1]`
findings; nothing blocking.

## Verdict

**LGTM / approve.** Zero in-diff machine findings, zero in-diff Codex
P0/P1, all CI checks green. Dual-model approval recorded
(Erlang LGTM + Codex zero in-diff P0/P1), authorizing squash-merge of this
own-model Work PR per operator direction 2026-12-02. No residuals:
machine reported no preexisting bug/complexity rows in the touched files.
