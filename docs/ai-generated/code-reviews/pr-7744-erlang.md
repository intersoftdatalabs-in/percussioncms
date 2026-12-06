# Erlang review — PR #7744: night-loop default 12 + single-cycle lock races

Branch: `chore/night-loop-max-issues-12` → `main`.
Files: `scripts/night-loop-iteration.sh` (new), `scripts/night-loop-tick.sh` (new).
Date: 2026-12-06. Reviewer: Erlang (machine gate) + Codex (LLM leg).

## Machine gate (mkd-code-review, pack percussion, advisory, base origin/main)

Final diff: **0 findings, 0 blocking bugs. Recommendation: approve. Gate: blocking bugs 0, may commit/push yes.**

## Codex rounds (in-diff P0/P1 BLOCK; P2/P3 recorded only)

- **Round 1** (2-file diff, defaults + naive tick): `[P1] Preserve lock ownership during detached startup` (tick.sh mkdir-then-pid race) — **fixed** via synchronous pid publication + `NIGHT_LOOP_LOCK_GRACE_SECS` starting-window. `[P2] x2` (lock under relocatable worktree; unreachable wedge warning) — recorded.
- **Round 2**: `[P1] Keep the lock outside the worktree being initialized`, `[P1] Serialize stale-lock removal with lock acquisition` — **fixed** via worktree-or-fallback resolution + `flock`. `[P2] wedge ordering` — recorded.
- **Round 3**: `[P1] Keep coordination state stable across worktree creation` (fallback flip-flops across bootstrap; mocked repro of two simultaneous launches) — **fixed** via one always-stable coordination dir (`~/.cache/night-issue-prs`, `NIGHT_LOOP_STATE_DIR` override) + live-legacy-lock honor + dead-legacy drain. `[P2] wedge ordering` — recorded (pre-existing).
- **Round 4 (final)**: **P2-only** — unreachable wedge warning for live pids (pre-existing, recorded); close tick flock fd before launching the iteration (**fixed**: `exec 9>&-` before `mkdir`, fd-inheritance micro-test green).

## Functional evidence (live, no launches except one contained accident)

- `bash -n` clean on both scripts.
- Live lock (running iteration pid 588569, legacy location): skip, exit 0.
- Live stable-dir lock: skip. Starting (fresh pid-less) locks in both locations: skip-as-starting.
- Stale locks (dead pid, old mtime): cleared, then cooldown skip, exit 0.
- Two ticks racing one stale lock: serialized by flock (1 clearer, 1 flock-skip, **0 launches**).
- Legacy drain: dead worktree-scratch lock removed once, live one honored.
- Accident note: one early test pointed the tick at an empty fake worktree without a pre-seeded fallback lock and launched a real iteration, which died on its own in `ensure_worktree` (`night-issue-prs` branch already in use, traceback, trap cleaned its lock). No GitHub writes (died before claims), `/tmp` debris removed, no stray processes. Test procedure fixed to always pre-stamp state.

## Standing P2s (recorded, not blocking)

1. Wedge-detection block unreachable for live pids (early return precedes the log-age check) — pre-existing from the original tick draft; needs the log-age check moved into the live-owner branch.
2. (Fixed post-round-4) tick flock fd inheritance — closed before launch.

## Gate notes

- No Maven module touched (scripts-only) → no `clean install`; no new compiler/surefire warnings possible.
- No `product-docs` update → internal repo automation, no product surface (explicit N/A in PR body).
- New shell scripts carry no Apache header, matching surrounding `scripts/` convention (shebang + purpose comment).
- Commit identity: Nate Chadwick <263952448+natechadwick-intsof@users.noreply.github.com>, GPG-signed.
