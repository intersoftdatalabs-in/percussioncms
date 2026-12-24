#!/usr/bin/env python3
"""Launch the opencode night-issue-prs workflow.

Resolves the dedicated worktree, sets the NIGHT_* env vars that the
`.opencode/plugins/night/index.ts` plugin reads, and runs `opencode run`
against the `night-worker` host agent. Mirrors
`.grok/workflows/night-issue-prs.rhai` v2.2.5 — see
`.grok/workflows/README.md` for the canonical phase list and hard gates.
Decision-front script ranks the queue; empty leftover Erlang / cluster skips
from 2.1.0; TypeSafe pre-screen remains (fail-open). Work implementers run the
Erlang skill CLI before opening a PR; host/peer phases still spawn the
`erlang-review` subagent.

## Behavioral Notes

- Cross-platform Python 3.9+ per `scripts/README.md` "Conventions" (spec 994
  FR-001). No `shell=True`, `os.system`, or hardcoded path separators
  (FR-007, FR-008).
- Worktree default: `<home>/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs`
  Override with `--worktree PATH` or `NIGHT_WORKTREE_PATH` env var.
- Idempotent: if the worktree is missing, creates the sync branch from
  `origin/<base_branch>` and adds a worktree at the default path. Existing
  worktrees are reused and switched back to the sync branch (a prior
  run may have left a feature branch checked out); uncommitted state is
  stashed with a labeled entry first, never discarded and never carried
  onto the sync branch. Untracked files the sync ref already tracks (a
  prior run's untracked report that has since landed on the base branch)
  are moved aside to `<worktree>/tmp/night-sync-backup/<UTC stamp>/`
  before checkout, so the sync restores the tracked version instead of
  aborting with "untracked working tree files would be overwritten". A path
  that exists but is no longer a registered worktree (orphaned husk, lost
  `.git`) is moved aside to `<parent>/<name>-orphan-<UTC stamp>/` before
  `worktree add` — unless live nested worktrees sit inside, in which case
  the run fails loudly instead of touching them.
- Stale-worktree cleanup (HARD GATE, on by default): runs
  `scripts/prune-stale-worktrees.py --apply --force
  --delete-local-branches` after sync AND after the run (even on failure),
  removing worktrees whose branches have MERGED/CLOSED PRs and pruning
  metadata left by out-of-band deletions. Disable with `--no-cleanup`.
- Scratch lives under the worktree's `scratch/` directory (path-portable via
  `pathlib.Path`); never writes to `%TEMP%` / `$TMPDIR`.
- V2 `opencode run` has no `--command` flag. The launcher inlines the
  `.opencode/commands/<name>.md` body, substitutes `$ARGUMENTS` with a JSON
  payload, and passes the result as the message positional. The command name
  stays configurable with `--command` so the template remains the single
  source of truth.
- Runs with `--standalone` so the private server inherits the NIGHT_* env
  vars. A shared background service may have been started without them.
- Per-worktree Maven isolation (#6707, on by default): the launcher
  prepends `-Dmaven.repo.local=<worktree>/tmp/m2-worktree/repository` to
  `MAVEN_ARGS` and records the effective path in `NIGHT_M2_REPO`, so night
  agents never overwrite the shared `~/.m2` SNAPSHOTs another cell boots.
  An explicit `-Dmaven.repo.local` already present in `MAVEN_ARGS` keeps
  winning (Maven last-wins); `--no-m2-isolate` opts out entirely.
- Per-worktree Maven seed-once (#6739, on by default): after creating the
  directory, the launcher seeds third-party (non-`SNAPSHOT`) artifacts from
  the resolved shared repository exactly once (marker-guarded, idempotent),
  so the first worktree build does not re-download the internet. Project
  `SNAPSHOT`s are never copied — they are rebuilt in place, which is the
  isolation this exists for. `--no-m2-seed` skips seeding; `--m2-seed-from`
  overrides the source. Seeding is best-effort (warns, never aborts launch)
  and never runs under `--dry-run`.
- The `--dry-run` flag prints the resolved command without invoking `opencode`.
  Use it for cron wiring validation.
- GitHub account pre-flight (on by default): before sync/cleanup/opencode,
  the launcher (not the model) verifies the active `gh` account and runs
  `gh auth switch -u <account>` when it differs, then re-verifies. Models
  remain forbidden from auth writes (see `AGENTS.local.md`); this script is
  the human-owned, non-model entry point, so unattended cycles cannot stall
  on a flipped active account (2026-12-23 incident). Target account:
  `--gh-account` > `$NIGHT_GH_ACCOUNT` > `$NIGHT_EXPECTED_GH_ACCOUNT` >
  `natechadwick-intsof`; host scoped via `--gh-host` > `$NIGHT_GH_HOST` >
  `github.com`. Opt out with
  `--no-gh-auth-switch` (skips the pre-flight entirely). Failure to reach the
  target account aborts with exit 2 before any `opencode` invocation.
  `--ensure-gh-account-only` runs just the pre-flight (exit 0/2);
  `night-loop-iteration.sh` calls it before backlog refill. Never runs
  under `--dry-run` (the resolved account/switch decision is only logged).

## Usage

    python3 scripts/opencode-night-issue-prs.py [--max-issues N] [--base-branch BR]
                                                [--worktree PATH] [--report-path PATH]
                                                [--max-prs N] [--max-parallel-work N]
                                                [--include-pr-followup | --no-include-pr-followup]
                                                [--model MODEL] [--command NAME | --prompt TEXT]
                                                [--sync-from-local] [--no-worktree-create]
                                                [--m2-isolate | --no-m2-isolate]
                                                [--dry-run] [-v]

## Examples

    # Live overnight: 3 unassigned issues, default worktree, default command
    python3 scripts/opencode-night-issue-prs.py --max-issues 3

    # PR-followup-only night (no new work)
    python3 scripts/opencode-night-issue-prs.py --max-issues 1 \\
        --max-prs 8 --no-include-pr-followup

    # Dry run (cron validation)
    python3 scripts/opencode-night-issue-prs.py --dry-run --max-issues 5

    # Dev testing without pushing local commits first
    python3 scripts/opencode-night-issue-prs.py --sync-from-local --max-issues 1

    # Verbose logging via short flag
    python3 scripts/opencode-night-issue-prs.py -v --dry-run

    # Override the command template with a custom prompt (debugging)
    python3 scripts/opencode-night-issue-prs.py --prompt "echo hello"

## Cron wiring (Linux / macOS)

    # /etc/cron.d/percussioncms-night-issue-prs  (or user crontab)
    NIGHT_WORKTREE_PATH=/home/ci/.opencode/worktrees/percussioncms/night-issue-prs
    0 1 * * * cd /path/to/percussioncms && python3 scripts/opencode-night-issue-prs.py \\
        --max-issues 3 --base-branch main \\
        >> /var/log/percussioncms-night.log 2>&1

## Task Scheduler wiring (Windows)

    schtasks /create /tn "percussioncms-night" /tr \\
        "cmd /c cd /d C:\\path\\to\\percussioncms && python scripts\\opencode-night-issue-prs.py --max-issues 3" \\  # mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #6924, precedent #6779/#6781) — Windows-only Task Scheduler doc example, never an OS path join.
        /sc daily /st 01:00
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import logging
import os
import re
import shlex
import shutil
import signal
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

REPO_SLUG = "intersoft-workspace-percussioncms"
COMPONENT = "night-issue-prs"
DEFAULT_BASE_BRANCH = "main"
DEFAULT_GH_ACCOUNT = "natechadwick-intsof"
GH_ACCOUNT_ENV = "NIGHT_GH_ACCOUNT"
GH_ACCOUNT_EXPECTED_ENV = "NIGHT_EXPECTED_GH_ACCOUNT"
DEFAULT_GH_HOST = "github.com"
GH_HOST_ENV = "NIGHT_GH_HOST"
AGENT_NAME = "night-worker"
COMMAND_DIR = Path(".opencode") / "commands"
ARGUMENTS_PLACEHOLDER = "$ARGUMENTS"
PRIMARY_WORK_MODEL_ID = "muse-ember-1.1"
FALLBACK_WORK_MODEL_ID = "muse-ember-1.1"
DEEPSEEK_WORK_MODEL_ID = "deepseek-v4.1-flash"
MUSE_EMBER_MODEL_ID = "muse-ember-1.1"
ICEMAN_FALLBACK_MODEL_ID = "iceman-contributor-free"
BEAM_FALLBACK_MODEL_ID = "beam-contributor"
SUBQ_FALLBACK_MODEL_ID = "subq-savant-1.4-free"
QUOTA_MARKER_FILENAME = "google-ai-plan-quota.json"
MUSE_QUOTA_MARKER_FILENAME = "muse-ember-quota.json"

# Free-model fallback chain for opencode-go review/orchestration agents.
# Mirrors `.opencode/plugins/night/index.ts` (`FREE_MODEL_FALLBACK_CHAIN`).
# Order: Muse Ember -> Beam Contributor -> Iceman Contributor -> SubQ Savant -> DeepSeek.
FREE_MODEL_CHAIN_IDS: list[str] = [
    MUSE_EMBER_MODEL_ID,
    BEAM_FALLBACK_MODEL_ID,
    ICEMAN_FALLBACK_MODEL_ID,
    SUBQ_FALLBACK_MODEL_ID,
    DEEPSEEK_WORK_MODEL_ID,
]

# Chain-pinned orchestration agents (primary model is a chain entry).
FREE_MODEL_CHAIN_AGENTS: list[str] = [
    "night-worker",
    "triage",
    "preflight",
    "reconcile",
    "peer-pr-review",
    "erlang-review",
    "cycle-verify",
]


def free_model_chain(env: Optional[dict] = None) -> list[str]:
    """Return the free-model chain, honoring NIGHT_FREE_MODEL_CHAIN csv."""
    src = env if env is not None else os.environ
    raw = src.get("NIGHT_FREE_MODEL_CHAIN", "")
    if raw:
        ids = [s.strip() for s in raw.split(",") if s.strip()]
        if ids:
            return ids
    return list(FREE_MODEL_CHAIN_IDS)


def next_free_model(current_id: str, env: Optional[dict] = None) -> Optional[str]:
    """Next chain entry after current_id, or None when exhausted."""
    chain = free_model_chain(env)
    if current_id not in chain:
        return chain[0] if chain else None
    idx = chain.index(current_id)
    return chain[idx + 1] if idx + 1 < len(chain) else None


def free_model_config_override(model_id: str) -> dict[str, dict[str, dict[str, str]]]:
    """OPENCODE_CONFIG_CONTENT agents override pinning chain agents to model_id."""
    spec: dict[str, str] = {"providerID": "opencode-go", "model": model_id}
    if model_id in (SUBQ_FALLBACK_MODEL_ID, DEEPSEEK_WORK_MODEL_ID):
        spec["variant"] = "high"
    return {agent: {"model": dict(spec)} for agent in FREE_MODEL_CHAIN_AGENTS}

# Per-agent OpenCode config overrides when google-ai-plan quota is met or
# unavailable. Matches `.opencode/plugins/night/index.ts`
# (`GOOGLE_PLAN_FALLBACK_MODELS`).
GOOGLE_PLAN_FALLBACK_AGENTS: dict[str, dict[str, dict[str, str]]] = {
    "work": {"model": {"providerID": "opencode-go", "model": FALLBACK_WORK_MODEL_ID}},
    "work-deepseek": {"model": {"providerID": "opencode-go", "model": DEEPSEEK_WORK_MODEL_ID, "variant": "high"}},
    "security-audit": {"model": {"providerID": "opencode-go", "model": FALLBACK_WORK_MODEL_ID}},
    "pr-follow-up": {"model": {"providerID": "opencode-go", "model": FALLBACK_WORK_MODEL_ID}},
    "pr-cluster": {"model": {"providerID": "opencode-go", "model": FALLBACK_WORK_MODEL_ID}},
    "erlang-fix": {"model": {"providerID": "opencode-go", "model": FALLBACK_WORK_MODEL_ID}},
    "triage": {"model": {"providerID": "opencode-go", "model": BEAM_FALLBACK_MODEL_ID}},
}

# Per-agent OpenCode config overrides when opencode-go/muse-ember-1.1
# hits quota or unavailability. Matches `.opencode/plugins/night/index.ts`.
MUSE_FALLBACK_AGENTS: dict[str, dict[str, dict[str, str]]] = free_model_config_override(BEAM_FALLBACK_MODEL_ID)

# Per-worktree Maven local repository segment (#6707). The layout mirrors
# docker/scripts/maven_local_repo.worktree_local_repository so the launcher
# and the QA helpers resolve the same directory by construction. Seeding
# itself is delegated to that canonical helper (#6739) — no layout, marker,
# or copy logic is duplicated here.
_M2_WORKTREE_DIRNAME = "m2-worktree"
_M2_HELPER_REL = Path("docker") / "scripts" / "maven_local_repo.py"
_REPO_LOCAL_RE = re.compile(r"""-Dmaven\.repo\.local=(?:"([^"]*)"|'([^']*)'|(\S+))""")

LOGGER = logging.getLogger(__name__)


class LauncherError(RuntimeError):
    """Raised when the launcher cannot build a valid opencode invocation."""


def default_worktree_path() -> Path:
    return Path.home() / ".opencode" / "worktrees" / REPO_SLUG / COMPONENT


def resolve_worktree(args: argparse.Namespace) -> Path:
    raw = args.worktree or os.environ.get("NIGHT_WORKTREE_PATH", "")
    return Path(raw).expanduser() if raw else default_worktree_path()


def resolve_base_branch(args: argparse.Namespace) -> str:
    return args.base_branch or os.environ.get("NIGHT_BASE_BRANCH", DEFAULT_BASE_BRANCH)


def resolve_report_path(args: argparse.Namespace, worktree: Path) -> Path:
    if args.report_path:
        return Path(args.report_path).expanduser()
    env = os.environ.get("NIGHT_REPORT_PATH", "")
    if env:
        return Path(env).expanduser()
    return worktree / "scratch" / "night-report.md"


def worktree_exists(worktree: Path) -> bool:
    """Return True when `worktree` looks like a registered git worktree.

    In a git worktree, the inner `.git` is a **file** (`gitdir: <main>/.git/worktrees/<name>`),
    not a directory. The presence of that file is sufficient evidence that git has
    registered the path as a worktree. A stale `.git` file (orphaned from a removed
    worktree) is the operator's problem to clean up via
    `scripts/prune-stale-worktrees.py`, not this launcher.
    """
    return (worktree / ".git").exists()


def move_aside_untracked_checkout_conflicts(worktree: Path, sync_ref: str) -> list[str]:
    """Move aside untracked files that `git checkout <sync_ref>` would refuse to overwrite.

    A `git stash push` without `-u` leaves untracked files in place, so a
    report generated untracked by a previous run (e.g.
    `docs/ai-generated/code-reviews/pr-7384-erlang.md`) aborts every later
    sync with "untracked working tree files would be overwritten by
    checkout" once the base branch carries that same path — the launcher
    then exits non-zero without doing any work, forever. Before checkout,
    list untracked files, keep only the ones `sync_ref` already tracks, and
    move those aside under `<worktree>/tmp/night-sync-backup/<UTC stamp>/`
    (gitignored `tmp/`, so the backup never pollutes `git status`);
    checkout then restores the authoritative tracked version. Untracked
    files `sync_ref` does not track cannot block checkout and are left
    alone. Nothing is deleted: the moved-aside copies stay on disk under
    `tmp/` until the worktree is removed.

    Best-effort: git failures warn and return what moved so far; per-file
    errors are logged and skipped so one unreadable file cannot block the
    sync. Returns the moved relative paths (POSIX form) for logging.
    """
    try:
        untracked = subprocess.run(
            ["git", "ls-files", "--others", "--exclude-standard", "-z"],
            cwd=worktree,
            shell=False,
            check=False,
            timeout=60,
            capture_output=True,
            text=True,
        )
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        # ValueError covers undecodable filenames (text-mode decode errors).
        LOGGER.warning("untracked-conflict scan skipped (ls-files failed): %s", exc)
        return []
    if untracked.returncode != 0:
        LOGGER.warning(
            "untracked-conflict scan skipped (ls-files exited %d): %s",
            untracked.returncode,
            (untracked.stderr or "").strip(),
        )
        return []
    candidates = [p for p in untracked.stdout.split("\0") if p]
    if not candidates:
        return []
    candidate_set = set(candidates)
    try:
        tracked = subprocess.run(
            ["git", "ls-tree", "-r", "--name-only", "-z", sync_ref, "--", *candidates],
            cwd=worktree,
            shell=False,
            check=False,
            timeout=60,
            capture_output=True,
            text=True,
        )
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        # ValueError covers undecodable filenames (text-mode decode errors):
        # never let one odd name abort the sync (same stall class as #7384).
        LOGGER.warning("untracked-conflict scan skipped (ls-tree failed): %s", exc)
        return []
    if tracked.returncode != 0:
        LOGGER.warning(
            "untracked-conflict scan skipped (ls-tree %s exited %d): %s",
            sync_ref,
            tracked.returncode,
            (tracked.stderr or "").strip(),
        )
        return []
    # Keep only paths we actually listed as untracked: through a symlinked
    # directory `ls-tree` can return a descendant (newdir/data.txt) for an
    # untracked symlink (newdir), and moving that would touch files outside
    # the worktree. Anything outside the untracked set is not ours to move.
    conflicts = [p for p in tracked.stdout.split("\0") if p in candidate_set]
    if not conflicts:
        return []
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup_root = worktree / "tmp" / "night-sync-backup" / stamp
    moved: list[str] = []
    for rel in conflicts:
        src = worktree / rel
        if not src.is_file():
            continue
        dst = backup_root / rel
        try:
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(src), str(dst))
        except OSError as exc:
            LOGGER.warning("could not move aside checkout conflict %s: %s", rel, exc)
            continue
        LOGGER.warning("moved aside untracked checkout conflict %s -> %s", rel, dst)
        moved.append(Path(rel).as_posix())
    return moved


def _nested_worktree_paths(repo_root: Path) -> list[Path] | None:
    """Return registered worktree paths, or None when the inventory fails."""
    try:
        listed = subprocess.run(
            ["git", "worktree", "list", "--porcelain"],
            cwd=repo_root,
            shell=False,
            check=False,
            timeout=60,
            capture_output=True,
            text=True,
        )
    except (OSError, subprocess.SubprocessError, ValueError):
        return None
    if listed.returncode != 0:
        return None
    paths: list[Path] = []
    for line in listed.stdout.splitlines():
        if line.startswith("worktree "):
            paths.append(Path(line[len("worktree "):].strip()))
    return paths


def reclaim_orphaned_worktree_path(worktree: Path, repo_root: Path) -> Path | None:
    """Move aside a path that exists but is not a registered git worktree.

    A worktree directory can lose its `.git` registration (observed
    2026-11-28: the night husk kept files but no `.git`, so every cycle fell
    through to `git worktree add` and died with "already exists"). Moving the
    husk aside lets `worktree add` recreate the worktree fresh instead of
    stalling forever.

    Refuses with `LauncherError` when a live nested worktree sits inside the
    husk (e.g. an Erlang review checkout under `tmp/` for an open PR) or when
    the worktree inventory itself fails — moving those aside could destroy
    someone else's running work, so a human must intervene. Also raises
    `LauncherError` when the move fails (e.g. files owned by another user);
    the message says who must clean up. Returns the backup path, or None
    when nothing was there to reclaim.
    """
    if not worktree.exists() or worktree_exists(worktree):
        return None
    inventory = _nested_worktree_paths(repo_root)
    if inventory is None:
        raise LauncherError(
            f"worktree path {worktree} is not registered and the worktree "
            "inventory failed; refusing to move it aside without knowing "
            "what lives inside"
        )
    room = worktree.resolve()
    nested = [p for p in inventory if room in p.resolve().parents]
    if nested:
        raise LauncherError(
            f"worktree path {worktree} is not registered but contains live "
            f"nested worktree(s) {[str(p) for p in nested]}; refusing to move "
            "aside — relocate them with `git worktree move` first"
        )
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup = worktree.parent / f"{worktree.name}-orphan-{stamp}"
    try:
        shutil.move(str(worktree), str(backup))
    except (OSError, shutil.Error) as exc:
        raise LauncherError(
            f"could not move aside orphaned worktree path {worktree} "
            f"(may contain files owned by another user): {exc}"
        ) from exc
    LOGGER.warning("moved aside orphaned worktree path %s -> %s", worktree, backup)
    return backup


def ensure_worktree(worktree: Path, base_branch: str, repo_root: Path, sync_from_local: bool = False) -> None:
    """Sync the worktree to the configured base branch ref.

    Always fetches the latest remote (when syncing from origin), then:

    - **First run** (worktree missing): `git worktree add -B <branch> <ref>`
      creates the branch and the worktree atomically. A path that exists
      but is no longer a registered worktree (orphaned husk, lost `.git`)
      is moved aside first — unless live nested worktrees sit inside, in
      which case sync fails loudly instead of touching them; see
      `reclaim_orphaned_worktree_path`.
    - **Subsequent runs** (worktree exists): `git checkout -B <branch>
      <ref>` switches the worktree back to the sync branch and hard-resets
      it. A bare `git reset --hard <ref>` is NOT enough: a previous run may
      have left the worktree sitting on a feature branch (e.g. a Work agent
      branched inside the dedicated worktree), and resetting without
      switching would move that feature branch pointer instead of the sync
      branch. Never use `git branch -f`; git refuses to force-update a
      branch that is currently checked out by a worktree.

    Uncommitted state is stashed with a labeled entry first — never
    discarded, never carried onto the sync branch. Untracked files that the
    sync ref already tracks (a previous run's untracked report that has since
    landed on the base branch) are moved aside under
    `<worktree>/tmp/night-sync-backup/<UTC stamp>/` before checkout, so the
    sync restores the authoritative tracked version instead of aborting with
    "untracked working tree files would be overwritten"; see
    `move_aside_untracked_checkout_conflicts`.

    After either path, root and nested `AGENTS.local.md` files (gitignored,
    so never carried by git itself) are copied into the worktree one way;
    see `propagate_agents_local`.

    Default sync ref is `origin/<base_branch>` (production-safe). Pass
    `sync_from_local=True` to sync to local `<base_branch>` instead — for
    dev testing without pushing commits first.

    No-op when the worktree is missing AND `--no-worktree-create` is set
    (handled by the caller).
    """
    sync_ref = base_branch if sync_from_local else f"origin/{base_branch}"

    if not sync_from_local:
        fetch_cmd = ["git", "fetch", "origin", base_branch]
        LOGGER.info("fetching base branch: %s", shlex.join(fetch_cmd))
        subprocess.run(
            fetch_cmd,
            cwd=repo_root,
            shell=False,
            check=True,
            timeout=120,
        )

    if worktree_exists(worktree):
        # A prior run may have left the worktree on a feature branch AND/OR
        # with uncommitted changes (an interrupted run, or a live session).
        # Preserve work first: stash dirty state with a labeled entry so
        # nothing is destroyed or carried onto the sync branch. Then
        # `checkout -B` both switches back to the sync branch (undoing any
        # feature branch a prior run left checked out) and resets it to
        # sync_ref. A bare `git reset --hard <ref>` is NOT enough: it would
        # move the feature branch pointer instead of the sync branch.
        # Never use `git branch -f`; git refuses to force-update a branch
        # that is currently checked out by a worktree.
        status = subprocess.run(
            ["git", "status", "--porcelain"],
            cwd=worktree,
            shell=False,
            check=False,
            timeout=60,
            capture_output=True,
            text=True,
        )
        if status.returncode == 0 and status.stdout.strip():
            stash_cmd = [
                "git", "stash", "push", "-m",
                f"night-issue-prs auto-stash before sync to {sync_ref}",
            ]
            LOGGER.info("stashing uncommitted worktree state: %s", shlex.join(stash_cmd))
            subprocess.run(
                stash_cmd,
                cwd=worktree,
                shell=False,
                check=True,
                timeout=120,
            )
        checkout_cmd = ["git", "checkout", "-B", COMPONENT, sync_ref]
        LOGGER.info("syncing worktree to %s: %s", sync_ref, shlex.join(checkout_cmd))
        moved = move_aside_untracked_checkout_conflicts(worktree, sync_ref)
        if moved:
            LOGGER.info(
                "moved %d untracked checkout conflict(s) aside before sync",
                len(moved),
            )
        subprocess.run(
            checkout_cmd,
            cwd=worktree,
            shell=False,
            check=True,
            timeout=60,
        )
        propagate_agents_local(repo_root, worktree)
        return

    worktree.parent.mkdir(parents=True, exist_ok=True)
    if worktree.exists() and not worktree_exists(worktree):
        # Orphaned husk: the path exists but git no longer knows it as a
        # worktree (lost `.git`), so `worktree add` below would die with
        # "already exists" every cycle. Reclaim it (refuses when live nested
        # worktrees sit inside) and recreate fresh.
        reclaimed = reclaim_orphaned_worktree_path(worktree, repo_root)
        if reclaimed is not None:
            LOGGER.info("reclaimed orphaned worktree path -> %s", reclaimed)
            # The husk may have left a stale admin registration behind (lost
            # `.git` but still listed); prune it so `worktree add` below does
            # not fail with "already used by worktree". Best-effort: a prune
            # failure still leaves `add` to raise the authoritative error.
            pruned = subprocess.run(
                ["git", "worktree", "prune"],
                cwd=repo_root,
                shell=False,
                check=False,
                timeout=60,
                capture_output=True,
                text=True,
            )
            if pruned.returncode != 0:
                LOGGER.warning(
                    "worktree prune exited %d: %s",
                    pruned.returncode,
                    (pruned.stderr or "").strip(),
                )
    add_cmd = ["git", "worktree", "add", "-B", COMPONENT, str(worktree), sync_ref]
    LOGGER.info("adding worktree: %s", shlex.join(add_cmd))
    subprocess.run(
        add_cmd,
        cwd=repo_root,
        shell=False,
        check=True,
        timeout=300,
    )
    propagate_agents_local(repo_root, worktree)


def run_worktree_cleanup(repo_root: Path, *, include_no_pr: bool = False) -> None:
    """Remove stale agent worktrees (HARD GATE, best-effort, never raises).

    Runs ``scripts/prune-stale-worktrees.py --apply --force
    --delete-local-branches`` so worktrees whose branches have MERGED/CLOSED
    PRs are removed and their local branches deleted. Also repairs stale
    metadata left by out-of-band deletions (``git worktree prune``).

    Open-PR, locked, main, and current-directory worktrees are always kept
    by the prune script. Failures (missing ``gh``, no network, git errors)
    are logged and swallowed: cleanup must never fail a night run.
    """
    script = repo_root / "scripts" / "prune-stale-worktrees.py"
    if not script.is_file():
        LOGGER.warning("worktree cleanup skipped: %s not found", script)
        return
    cmd = [
        sys.executable,
        str(script),
        "--apply",
        "--force",
        "--delete-local-branches",
    ]
    if include_no_pr:
        cmd.append("--include-no-pr")
    LOGGER.info("running worktree cleanup: %s", shlex.join(cmd))
    try:
        completed = subprocess.run(
            cmd,
            cwd=repo_root,
            shell=False,
            check=False,
            timeout=300,
            capture_output=True,
            text=True,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        LOGGER.warning("worktree cleanup failed to start: %s", exc)
        return
    if completed.stdout.strip():
        LOGGER.info("worktree cleanup output:\n%s", completed.stdout.strip())
    if completed.returncode != 0:
        LOGGER.warning(
            "worktree cleanup exited %d: %s",
            completed.returncode,
            (completed.stderr or "").strip(),
        )


_GH_ACCOUNT_LINE_RE = re.compile(r"Logged in to \S+ account (\S+)")


def resolve_gh_account(args: argparse.Namespace, env: Optional[dict] = None) -> str:
    """Resolve the required active `gh` account for the pre-flight.

    Precedence: ``--gh-account`` > ``$NIGHT_GH_ACCOUNT`` >
    ``$NIGHT_EXPECTED_GH_ACCOUNT`` (the name night-backlog-refill.py
    already uses, so one override covers the whole iteration) >
    ``DEFAULT_GH_ACCOUNT``. Blank/whitespace values fall through.
    Other runners (their own `AGENTS.local.md`) override via flag/env
    instead of editing this file.
    """
    src = env if env is not None else os.environ
    return (
        (getattr(args, "gh_account", "") or "").strip()
        or (src.get(GH_ACCOUNT_ENV, "") or "").strip()
        or (src.get(GH_ACCOUNT_EXPECTED_ENV, "") or "").strip()
        or DEFAULT_GH_ACCOUNT
    )


def resolve_gh_host(args: argparse.Namespace, env: Optional[dict] = None) -> str:
    """Resolve the GitHub host the pre-flight is scoped to.

    Precedence: ``--gh-host`` > ``$NIGHT_GH_HOST`` > ``DEFAULT_GH_HOST``.
    Both `gh auth status` and `gh auth switch` are pinned to this host so
    a multi-host setup can never read/switch the wrong host's account.
    """
    src = env if env is not None else os.environ
    return (
        (getattr(args, "gh_host", "") or "").strip()
        or (src.get(GH_HOST_ENV, "") or "").strip()
        or DEFAULT_GH_HOST
    )


def parse_active_gh_account(status_text: str) -> Optional[str]:
    """Return the active account from `gh auth status --no-refresh` output.

    Output lists one block per account ("Logged in to ... account X"
    followed by "- Active account: true/false"); the first block marked
    active wins. Pure text parsing of the full captured output — the
    `head`/`tail` truncation hazard documented for interactive checks
    does not apply because nothing is truncated here.
    """
    current: Optional[str] = None
    for line in status_text.splitlines():
        match = _GH_ACCOUNT_LINE_RE.search(line)
        if match:
            current = match.group(1)
        elif current and "Active account:" in line and line.rstrip().endswith("true"):
            return current
    return None


def _active_gh_account(host: str = DEFAULT_GH_HOST) -> Optional[str]:
    """Query the active `gh` account on `host` (read-only); None if unknown."""
    try:
        completed = subprocess.run(
            ["gh", "auth", "status", "--no-refresh", "--hostname", host],
            shell=False,
            check=False,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=60,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    # Parse regardless of exit code: `gh auth status` exits 1 when ANY
    # account/host has auth issues while still printing every block — on a
    # multi-account host an unhealthy inactive account must not mask which
    # account is active. Identity, not credential health, is the question
    # here; later gh writes surface health failures visibly.
    # `gh auth status` writes to stderr on some versions, stdout on others;
    # combine only for parsing — this text is never logged (it can carry
    # masked-token lines and must stay out of logs/tool output).
    return parse_active_gh_account(f"{completed.stdout or ''}\n{completed.stderr or ''}")


def ensure_gh_account(
    expected_account: str,
    *,
    allow_switch: bool = True,
    host: str = DEFAULT_GH_HOST,
) -> bool:
    """Ensure the active `gh` account is `expected_account`; switch if needed.

    This runs in the launcher process, before any model is spawned — the
    model-facing `AGENTS.local.md` ban on agent-run `gh auth switch` is
    untouched. Returns True when the pre-flight passes or is opted out
    (`allow_switch=False` skips entirely); False when the target account
    cannot be reached, in which case the caller must not launch opencode.
    Command output is never logged (only account names and exit codes).
    """
    expected = (expected_account or "").strip()
    if not allow_switch:
        LOGGER.info("gh auth pre-flight skipped (--no-gh-auth-switch)")
        return True
    if not expected:
        LOGGER.info("gh auth pre-flight skipped (no target account configured)")
        return True
    if shutil.which("gh") is None:
        LOGGER.error(
            "gh auth pre-flight failed: `gh` not found on PATH; "
            "install/authenticate gh for account %s or pass --no-gh-auth-switch",
            expected,
        )
        return False
    active = _active_gh_account(host)
    if active is not None and active.casefold() == expected.casefold():
        LOGGER.info("gh auth pre-flight: active account is %s", expected)
        return True
    if active:
        LOGGER.warning(
            "gh auth pre-flight: active gh account is %s, expected %s — switching",
            active,
            expected,
        )
    else:
        LOGGER.warning(
            "gh auth pre-flight: could not determine active gh account "
            "(expected %s) — attempting switch",
            expected,
        )
    try:
        completed = subprocess.run(
            ["gh", "auth", "switch", "--hostname", host, "-u", expected],
            shell=False,
            check=False,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=60,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        LOGGER.error("gh auth pre-flight: `gh auth switch` could not run: %s", exc)
        return False
    if completed.returncode != 0:
        LOGGER.error(
            "gh auth pre-flight: `gh auth switch -u %s` exited %d "
            "(account not configured for this host?) — refusing to launch",
            expected,
            completed.returncode,
        )
        return False
    active_after = _active_gh_account(host)
    if active_after is None or active_after.casefold() != expected.casefold():
        LOGGER.error(
            "gh auth pre-flight: after switch active account is %s, expected %s "
            "— refusing to launch",
            active_after or "<unknown>",
            expected,
        )
        return False
    LOGGER.info("gh auth pre-flight: switched active gh account to %s", expected)
    return True


def _load_seed_helper():
    """Load scripts/night-seed-worktree.py (hyphenated filename)."""
    path = Path(__file__).resolve().parent / "night-seed-worktree.py"
    spec = importlib.util.spec_from_file_location("night_seed_worktree", path)
    if spec is None or spec.loader is None:
        raise ImportError(f"cannot load {path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def propagate_agents_local(repo_root: Path, worktree: Path) -> None:
    """Copy `AGENTS.local.md` into the worktree (one way, best effort).

    Root and nested module `AGENTS.local.md` files are gitignored, so
    `git worktree add` and `git reset --hard` never carry them over —
    without this copy, agents running in the worktree miss the
    personal/operator overrides. The copy runs on every sync so edits in
    the primary checkout propagate (`overwrite=True`); never copy back
    (worktree edits must not clobber the primary file). Missing source is
    a silent no-op. See `scripts/night-seed-worktree.py`.
    """
    try:
        helper = _load_seed_helper()
        copied = helper.seed_agents_local(
            Path(worktree), primary=Path(repo_root), overwrite=True
        )
    except OSError as exc:
        LOGGER.warning("could not propagate AGENTS.local.md: %s", exc)
        return
    if copied:
        names = ", ".join(rel.as_posix() for rel in copied)
        LOGGER.info("propagated AGENTS.local.md (%s) to %s", names, worktree)


def verify_worktree_uc_seal(worktree: Path) -> bool:
    """Verify the vendored Universal Code embed seal in ``worktree`` (PRISM Step 4).

    Delegates to ``scripts/night-seed-worktree.py`` ``verify_uc_seal``.
    Returns True if verification passed, False otherwise.
    """
    try:
        helper = _load_seed_helper()
        ok, message = helper.verify_uc_seal(Path(worktree))
    except (ImportError, OSError) as exc:
        LOGGER.error("could not verify Universal Code seal in %s: %s", worktree, exc)
        return False
    if not ok:
        LOGGER.error("Universal Code seal check failed in %s: %s", worktree, message)
        return False
    LOGGER.info("Universal Code seal verified in %s: %s", worktree, message)
    return True


def build_workflow_args(args: argparse.Namespace) -> str:
    """Serialize workflow args as a JSON object for the agent to parse.

    The agent prompt template (`night-issue-prs.md`) reads these from
    `$ARGUMENTS` and parses either JSON or positional text.
    """
    payload = {
        "max_issues": args.max_issues,
        "base_branch": args.base_branch,
        "max_prs": args.max_prs,
        "max_parallel_work": getattr(args, "max_parallel_work", 2),
        "include_pr_followup": bool(args.include_pr_followup),
        "low_priority_quota_pct": getattr(args, "low_priority_quota_pct", 20),
        "min_debt_slots": getattr(args, "min_debt_slots", 0),
        "max_erlang_residuals": getattr(args, "max_erlang_residuals", 100),
        "labels": getattr(args, "labels", ""),
    }
    return json.dumps(payload)


def strip_frontmatter(text: str) -> str:
    """Return the Markdown body with a leading YAML frontmatter block removed.

    Command templates carry `description:` / `agent:` frontmatter that is only
    meaningful to opencode's command loader. The launcher inlines the body as a
    plain message, so the block is dropped instead of being sent to the model.
    Line endings are normalized to `\n` so the prompt is identical on every OS.
    """
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        return text
    for index in range(1, len(lines)):
        if lines[index].strip() == "---":
            body = "\n".join(lines[index + 1 :]).strip("\n")
            return f"{body}\n" if body else body
    return text


def command_template_path(command: str, repo_root: Path | None = None) -> Path:
    root = repo_root or Path(__file__).resolve().parent.parent
    return root / COMMAND_DIR / f"{command}.md"


def load_command_template(command: str, repo_root: Path | None = None) -> str:
    """Read the body of `.opencode/commands/<command>.md`.

    V2 `opencode run` has no `--command` flag, so the launcher supplies the
    command body inline. Fail loudly when the template is missing or has no
    `$ARGUMENTS` placeholder — silently running a partially-substituted prompt
    would let an unattended night run ignore `--max-issues` / `--base-branch`.
    """
    path = command_template_path(command, repo_root)
    if not path.is_file():
        raise LauncherError(f"command template not found: {path} (use --prompt to bypass the template)")
    body = strip_frontmatter(path.read_text(encoding="utf-8"))
    if ARGUMENTS_PLACEHOLDER not in body:
        raise LauncherError(f"command template has no {ARGUMENTS_PLACEHOLDER} placeholder: {path}")
    return body


def build_workflow_prompt(args: argparse.Namespace, repo_root: Path | None = None) -> str:
    """Inline the command template with `$ARGUMENTS` replaced by the JSON payload."""
    template = load_command_template(args.command, repo_root)
    return template.replace(ARGUMENTS_PLACEHOLDER, build_workflow_args(args))


def build_opencode_command(args: argparse.Namespace, repo_root: Path | None = None) -> list[str]:
    """Build the `opencode run` command.

    Two modes:

    1. **Default** — inline the `night-issue-prs` command template and send the
       rendered text as the message positional. V2 has no `--command` flag, so
       the template's `agent: night-worker` frontmatter cannot select the agent;
       pass `--agent` explicitly.
    2. **Override** — if `--prompt` is set, bypass the command template and send
       the prompt directly as the message positional.

    `--standalone` runs a private server so the `NIGHT_*` env vars exported by
    `build_env` reach the plugin and the bash tool. A shared background service
    may have been started without them.

    `--prompt` is a top-level opencode option that the `run` subcommand does not
    consume, so it is NOT used here.
    """
    cmd = ["opencode", "--standalone", "run", "--auto", "--agent", AGENT_NAME]
    if args.model:
        cmd.extend(["--model", args.model])

    if args.prompt:
        cmd.append(args.prompt)
    else:
        cmd.append(build_workflow_prompt(args, repo_root))
    return cmd


def quota_marker_path(worktree: Path) -> Path:
    """Return the path to the google-ai-plan quota-cooldown marker file."""
    return worktree / "scratch" / QUOTA_MARKER_FILENAME


def muse_quota_marker_path(worktree: Path) -> Path:
    """Return the path to the muse-ember-1.1 cooldown marker file."""
    return worktree / "scratch" / MUSE_QUOTA_MARKER_FILENAME


def _marker_cooldown_active(marker: Path, now_ms: int | None = None) -> bool:
    if not marker.is_file():
        return False
    try:
        data = json.loads(marker.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    if not isinstance(data, dict):
        return False
    cooldown_until = data.get("cooldown_until")
    if not isinstance(cooldown_until, (int, float)) or isinstance(cooldown_until, bool):
        return False
    current_ms = int(datetime.now(timezone.utc).timestamp() * 1000) if now_ms is None else now_ms
    return cooldown_until > current_ms


def google_quota_cooldown_active(worktree: Path, now_ms: int | None = None) -> bool:
    """Return True when the worktree holds an unexpired google-ai-plan cooldown."""
    return _marker_cooldown_active(quota_marker_path(worktree), now_ms=now_ms)


def muse_quota_cooldown_active(worktree: Path, now_ms: int | None = None) -> bool:
    """Return True when the worktree holds an unexpired muse-ember-1.1 cooldown."""
    return _marker_cooldown_active(muse_quota_marker_path(worktree), now_ms=now_ms)


def build_env(
    args: argparse.Namespace,
    worktree: Path,
    base_branch: str,
    report: Path,
    *,
    fallback_to_muse: bool = False,
    fallback_muse_to_beam: bool = False,
) -> dict[str, str]:
    env = os.environ.copy()
    env["NIGHT_WORKTREE_PATH"] = str(worktree)
    env["NIGHT_BASE_BRANCH"] = base_branch
    env["NIGHT_REPORT_PATH"] = str(report)
    env["NIGHT_OPERATOR"] = "opencode"
    env["NIGHT_MAX_PARALLEL_WORK"] = str(getattr(args, "max_parallel_work", 2))
    env.setdefault("NIGHT_FREE_MODEL_CHAIN", ",".join(free_model_chain(env)))
    env.setdefault("NIGHT_CODING_TOOL", "OpenCode")
    if fallback_to_muse:
        env["NIGHT_GOOGLE_PLAN_FALLBACK"] = "1"
        env["NIGHT_WORK_MODEL_ID"] = FALLBACK_WORK_MODEL_ID
    else:
        env.setdefault("NIGHT_GOOGLE_PLAN_FALLBACK", "0")
        env.setdefault("NIGHT_WORK_MODEL_ID", PRIMARY_WORK_MODEL_ID)
    if fallback_muse_to_beam:
        env["NIGHT_MUSE_FALLBACK"] = "1"
    else:
        env.setdefault("NIGHT_MUSE_FALLBACK", "0")
    if getattr(args, "m2_isolate", True):
        # Per-worktree Maven local repo (#6707): record NIGHT_M2_REPO for
        # observability, but do NOT inject -Dmaven.repo.local into MAVEN_ARGS
        # on the host opencode process — child lane worktrees inherit host env
        # and would write their SNAPSHOTs into the host's repo. Instead, main()
        # writes <worktree>/.mvn/maven.config (git-excluded), which Maven and
        # maven_local_repo.py resolve per worktree cwd.
        repo = worktree_maven_repo(worktree)
        existing = env.get("MAVEN_ARGS", "")
        explicit = last_repo_local_value(existing)
        env["NIGHT_M2_REPO"] = (
            str(Path(os.path.expanduser(explicit))) if explicit else str(repo)
        )
    # Keep PWD in sync with cwd so subprocess shells (and opencode's bash
    # tool) resolve relative paths from the worktree, not from wherever
    # this launcher was invoked. Windows MSYS / Git-Bash may re-derive
    # PWD from the actual cwd on each bash invocation, so this is a
    # best-effort sync for POSIX shells and most modern Windows tools.
    env["PWD"] = str(worktree)
    keep_mcp = getattr(args, "keep_mcp", False)
    fallback_agents: dict[str, dict[str, dict[str, str]]] = {}
    if fallback_to_muse:
        fallback_agents.update(GOOGLE_PLAN_FALLBACK_AGENTS)
    if fallback_muse_to_beam:
        fallback_agents.update(MUSE_FALLBACK_AGENTS)

    if "OPENCODE_CONFIG_CONTENT" not in env:
        config_override: dict[str, object] = {}
        if not keep_mcp:
            # Enable background compaction in unattended runs unless the operator
            # already supplied OPENCODE_CONFIG_CONTENT or passed --keep-mcp.
            config_override["compaction"] = {"background": True}
        if fallback_agents:
            config_override["agents"] = fallback_agents
        if config_override:
            env["OPENCODE_CONFIG_CONTENT"] = json.dumps(config_override)
    elif fallback_agents:
        try:
            caller_cfg = json.loads(env["OPENCODE_CONFIG_CONTENT"])
        except ValueError:
            caller_cfg = None
        if isinstance(caller_cfg, dict) and "agents" not in caller_cfg:
            caller_cfg["agents"] = fallback_agents
            env["OPENCODE_CONFIG_CONTENT"] = json.dumps(caller_cfg)
    return env


def worktree_maven_repo(worktree: Path) -> Path:
    """Return the per-worktree Maven local repository for a checkout (#6707).

    Portable: built with ``pathlib`` joins only, never string separators.
    Distinct for every worktree because ``worktree`` differs per worktree.
    The directory lives under ``<worktree>/tmp`` (gitignored repo temp dir
    per root AGENTS.md) so it vanishes with the worktree and never pollutes
    ``git status``. Layout matches
    ``docker/scripts/maven_local_repo.worktree_local_repository`` (which
    also resolves, so the two agree even across symlinked ``/tmp``).
    """
    return Path(worktree).resolve() / "tmp" / _M2_WORKTREE_DIRNAME / "repository"


def maven_repo_local_flag(repo: Path) -> str:
    """Format ``-Dmaven.repo.local=...`` for ``MAVEN_ARGS`` / ``MAVEN_OPTS``.

    Values containing whitespace are wrapped in double quotes because the
    ``mvn`` launcher whitespace-splits those variables; quoting matches the
    canonical ``docker/scripts/maven_local_repo.repo_local_flag``.
    """
    text = str(repo)
    if any(ch.isspace() for ch in text):
        text = f'"{text}"'
    return f"-Dmaven.repo.local={text}"


def last_repo_local_value(text: str) -> str | None:
    """Return the last ``-Dmaven.repo.local=`` value in ``text`` (Maven: last wins)."""
    if not text:
        return None
    value = None
    for match in _REPO_LOCAL_RE.finditer(text):
        value = next(g for g in match.groups() if g is not None)
    return value


def ensure_night_m2_repo(worktree: Path) -> Path:
    """Create the per-worktree Maven local repository directory (#6707).

    Creates the parent chain only — never copies or downloads artifacts, so
    the launcher stays fast and side-effect-light. Third-party warm-start
    is a separate, marker-guarded step: see seed_worktree_m2_repo (#6739).
    Idempotent: safe to call on every run.
    """
    repo = worktree_maven_repo(worktree)
    repo.mkdir(parents=True, exist_ok=True)
    return repo


def _load_maven_local_repo():
    """Load the canonical ``docker/scripts/maven_local_repo.py`` helper (#6739).

    ``importlib`` from the file location (resolved from this file's checkout
    root): no ``sys.path`` pollution, no subprocess, Windows-safe. The
    launcher reuses ``resolve_m2_repository`` (shared-source resolution) and
    ``ensure_worktree_repository`` (seed-once copy + marker) instead of
    duplicating layout or copy logic.
    """
    helper = Path(__file__).resolve().parent.parent / _M2_HELPER_REL
    spec = importlib.util.spec_from_file_location("maven_local_repo", helper)
    if spec is None or spec.loader is None:
        raise LauncherError(f"cannot load Maven helper at {helper}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def seed_worktree_m2_repo(
    worktree: Path,
    *,
    seed_from: Optional[Path] = None,
    env: Optional[dict] = None,
) -> Path:
    """Seed third-party artifacts into the per-worktree repo, once (#6739).

    Copies non-``SNAPSHOT`` artifacts from ``seed_from`` (default: the shared
    local repository resolved the way ``mvn`` would from the launcher's own
    environment — before the worktree flag is applied) into
    ``worktree_maven_repo(worktree)``. Project ``SNAPSHOT`` jars are never
    copied; they are rebuilt in place by the worktree's own ``clean
    install``. A marker records the seed source, so a second call with the
    same source is a no-op (idempotent across runs).

    Best-effort by design: any failure is logged as a warning and the
    worktree repo path is still returned — a cold (unseeded) repo only costs
    the first build its downloads, and must never abort the night run.
    """
    repo = worktree_maven_repo(worktree)
    repo.mkdir(parents=True, exist_ok=True)
    try:
        helper = _load_maven_local_repo()
        source = (
            Path(seed_from)
            if seed_from is not None
            else helper.resolve_m2_repository(worktree, env=dict(os.environ) if env is None else env)
        )
        helper.ensure_worktree_repository(worktree, source)
        LOGGER.info("per-worktree Maven repo seeded from %s", source)
    except Exception as exc:  # noqa: BLE001 — warm-start must never abort launch
        LOGGER.warning("per-worktree Maven repo seed skipped: %s", exc)
    return repo


def should_seed_worktree_repo(args: argparse.Namespace, env: dict, m2_repo: Path) -> bool:
    """Decide whether the launcher seeds the per-worktree repo this run (#6739).

    Seeds only when isolation is on, seeding is on (``--m2-seed``), and the
    agent will actually build into the worktree repo — i.e. ``NIGHT_M2_REPO``
    (Maven last-wins over the prepended flag) still points at it. An
    explicit operator ``-Dmaven.repo.local`` redirects builds elsewhere, so
    seeding the worktree repo would be wasted I/O.
    """
    return (
        bool(getattr(args, "m2_isolate", True))
        and bool(getattr(args, "m2_seed", True))
        and env.get("NIGHT_M2_REPO", "") == str(m2_repo)
    )


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="opencode-night-issue-prs",
        description="Launch the opencode night-issue-prs workflow.",
    )
    parser.add_argument("--max-issues", type=int, default=3, help="Max items fully processed (default: 3).")
    parser.add_argument("--base-branch", default=DEFAULT_BASE_BRANCH, help=f"PR base branch (default: {DEFAULT_BASE_BRANCH}).")
    parser.add_argument("--worktree", default="", help="Override worktree path (default: ~/.opencode/worktrees/<repo>/night-issue-prs).")
    parser.add_argument("--report-path", default="", help="Override night-report.md path (default: <worktree>/scratch/night-report.md).")
    parser.add_argument("--max-prs", type=int, default=6, help="Max open PRs per follow-up pass (default: 6).")
    parser.add_argument(
        "--max-parallel-work",
        type=int,
        default=2,
        help=(
            "Max concurrent Work agents (default: 2 = parallel module-disjoint "
            "shards, serialized QA cell). Pass 1 for sequential solo."
        ),
    )
    parser.add_argument(
        "--low-priority-quota-pct",
        type=int,
        default=20,
        help="Debt tax pct seated on top of max_issues (ceil division; default: 20). Pass 0 for no debt.",
    )
    parser.add_argument(
        "--min-debt-slots",
        type=int,
        default=0,
        help="Explicit tech-debt count floor: guarantees at least N debt seats (default: 0).",
    )
    parser.add_argument(
        "--max-erlang-residuals",
        type=int,
        default=100,
        help="Cap on Erlang preexisting/complexity tech-debt residuals per PR (default: 100).",
    )
    parser.add_argument(
        "--labels",
        default="",
        help="Optional discovery label filter, comma-separated (e.g. 'tech-debt'). Empty = all labels.",
    )
    parser.add_argument(
        "--include-pr-followup",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Run PR follow-up drain (default: true). Pass --no-include-pr-followup to skip.",
    )
    parser.add_argument("--model", default="", help="Override model (provider/model-id format). Empty = project default.")
    parser.add_argument(
        "--command",
        default="night-issue-prs",
        help=(
            "OpenCode command template to inline (default: night-issue-prs). "
            "Reads .opencode/commands/<name>.md and substitutes $ARGUMENTS."
        ),
    )
    parser.add_argument(
        "--prompt",
        default="",
        help=(
            "Override: skip the command template and send this text directly "
            "as the opencode run message. Useful for ad-hoc debugging."
        ),
    )
    parser.add_argument("--dry-run", action="store_true", help="Print the resolved command and exit without invoking opencode.")
    parser.add_argument(
        "--keep-mcp",
        action="store_true",
        help="Skip setting unattended OPENCODE_CONFIG_CONTENT overrides (compaction/MCP).",
    )
    parser.add_argument(
        "--no-worktree-create", action="store_true", help="Skip worktree creation; fail if missing.")
    parser.add_argument(
        "--cleanup",
        action=argparse.BooleanOptionalAction,
        default=True,
        help=(
            "Run stale-worktree cleanup (prune-stale-worktrees.py --apply) "
            "after sync and again after the run, even on failure "
            "(default: true). Pass --no-cleanup to skip."
        ),
    )
    parser.add_argument(
        "--cleanup-include-no-pr",
        action="store_true",
        help="Also remove worktrees whose branch has no linked PR during cleanup.",
    )
    parser.add_argument(
        "--gh-account",
        default="",
        help=(
            "Required active GitHub account for the auth pre-flight "
            f"(default: ${GH_ACCOUNT_ENV} > ${GH_ACCOUNT_EXPECTED_ENV} > "
            f"{DEFAULT_GH_ACCOUNT}). Other runners override with their own account."
        ),
    )
    parser.add_argument(
        "--gh-host",
        default="",
        help=(
            "GitHub host the auth pre-flight is scoped to (status + switch) "
            f"(default: ${GH_HOST_ENV} or {DEFAULT_GH_HOST})."
        ),
    )
    parser.add_argument(
        "--gh-auth-switch",
        action=argparse.BooleanOptionalAction,
        default=True,
        help=(
            "Auth pre-flight (default: true): before launching, switch the "
            "active `gh` account to --gh-account when it differs and verify. "
            "Run by this launcher process only — models must never run "
            "`gh auth switch` themselves. Pass --no-gh-auth-switch to skip "
            "the pre-flight entirely (interactive debugging)."
        ),
    )
    parser.add_argument(
        "--ensure-gh-account-only",
        action="store_true",
        help=(
            "Run only the gh auth pre-flight and exit (0 = target account "
            "active, 2 = could not reach it). Used by "
            "night-loop-iteration.sh before backlog refill so no `gh` "
            "write happens under a flipped active account."
        ),
    )
    parser.add_argument(
        "--sync-from-local",
        action="store_true",
        help=(
            "Sync the worktree to the local <base_branch> instead of "
            "origin/<base_branch>. Useful for dev testing without pushing "
            "commits first. Production runs should leave this off."
        ),
    )
    parser.add_argument(
        "--m2-isolate",
        action=argparse.BooleanOptionalAction,
        default=True,
        help=(
            "Isolate this run's Maven builds into the per-worktree local "
            "repository <worktree>/tmp/m2-worktree/repository via "
            "<worktree>/.mvn/maven.config (default: true; #6707). Without it, "
            "branch-built rest/sitemanage SNAPSHOTs overwrite the shared ~/.m2 "
            "every other cell boots. Pass --no-m2-isolate only when the "
            "operator manages -Dmaven.repo.local explicitly. An explicit "
            "-Dmaven.repo.local already present in MAVEN_ARGS always wins."
        ),
    )
    parser.add_argument(
        "--cycle-timeout-secs",
        type=int,
        default=int(os.environ.get("NIGHT_CYCLE_TIMEOUT_SECS", "14400")),
        help=(
            "Wall-clock timeout in seconds for a single opencode run "
            "(default: NIGHT_CYCLE_TIMEOUT_SECS or 14400 = 4h; 0 = unlimited)."
        ),
    )
    parser.add_argument(
        "--m2-seed",
        action=argparse.BooleanOptionalAction,
        default=True,
        help=(
            "Seed third-party (non-SNAPSHOT) artifacts into the per-worktree "
            "local repository once, from the resolved shared repository "
            "(default: true; #6739). Marker-guarded: repeat runs are a no-op. "
            "Project SNAPSHOTs are never copied. Pass --no-m2-seed on "
            "disk-constrained hosts (first build then downloads everything)."
        ),
    )
    parser.add_argument(
        "--m2-seed-from",
        default="",
        help=(
            "Override the shared repository used as the --m2-seed source "
            "(default: resolved the way mvn would from MAVEN_ARGS / "
            "mavenrc / settings.xml). Only used when the agent builds into "
            "the worktree repo (no explicit -Dmaven.repo.local)."
        ),
    )
    parser.add_argument(
        "--log-level",
        default="INFO",
        choices=["DEBUG", "INFO", "WARNING", "ERROR"],
        help="Logging level (default: INFO).",
    )
    parser.add_argument(
        "-v",
        action="store_const",
        const="DEBUG",
        dest="log_level",
        help="Shortcut for --log-level DEBUG.",
    )
    return parser.parse_args(argv)


def _run_opencode_with_timeout(
    cmd: list[str],
    *,
    cwd: Path,
    env: dict[str, str],
    timeout_secs: int,
) -> int:
    """Run ``opencode`` in its own session and terminate the process group on timeout."""
    timeout = timeout_secs if timeout_secs and timeout_secs > 0 else None
    proc = subprocess.Popen(
        cmd,
        cwd=cwd,
        shell=False,
        env=env,
        start_new_session=(os.name != "nt"),
    )
    try:
        return proc.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        LOGGER.warning(
            "opencode run exceeded cycle timeout (%ds); terminating process group (pid %d)",
            timeout_secs,
            proc.pid,
        )
        if os.name != "nt":
            try:
                os.killpg(proc.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
        else:
            proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            if os.name != "nt":
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            else:
                proc.kill()
            proc.wait()
        return 124


def _run_ensure_gh_account_only(args: argparse.Namespace) -> Optional[int]:
    """Handle ``--ensure-gh-account-only``; return an exit code, or None to continue."""
    if not getattr(args, "ensure_gh_account_only", False):
        return None
    if args.dry_run:
        LOGGER.info(
            "dry-run: gh auth pre-flight would ensure account %s on %s (switch=%s)",
            resolve_gh_account(args),
            resolve_gh_host(args),
            bool(getattr(args, "gh_auth_switch", True)),
        )
        return 0
    ok = ensure_gh_account(
        resolve_gh_account(args),
        allow_switch=bool(getattr(args, "gh_auth_switch", True)),
        host=resolve_gh_host(args),
    )
    return 0 if ok else 2


def _resolve_cooldowns_and_build_env(
    args: argparse.Namespace,
    worktree: Path,
    base_branch: str,
    report: Path,
) -> tuple[dict[str, str], bool, bool]:
    """Detect quota cooldowns, log them, and build the initial child env.

    Returns ``(env, google_cooldown_active, muse_cooldown_active)``. An
    explicit ``--model`` suppresses both cooldowns (short-circuit), exactly
    as the pre-extraction ``main()`` did.
    """
    cooldown_active = (not args.model) and google_quota_cooldown_active(worktree)
    muse_cooldown_active = (not args.model) and muse_quota_cooldown_active(worktree)
    if cooldown_active:
        LOGGER.warning(
            "google-ai-plan quota cooldown active (%s); launching with %s fallback",
            quota_marker_path(worktree),
            FALLBACK_WORK_MODEL_ID,
        )
    if muse_cooldown_active:
        LOGGER.warning(
            "muse-ember-1.1 cooldown active (%s); launching with %s fallback",
            muse_quota_marker_path(worktree),
            BEAM_FALLBACK_MODEL_ID,
        )
    env = build_env(
        args,
        worktree,
        base_branch,
        report,
        fallback_to_muse=cooldown_active,
        fallback_muse_to_beam=muse_cooldown_active,
    )
    return env, bool(cooldown_active), bool(muse_cooldown_active)


def _log_dry_run(
    args: argparse.Namespace,
    cmd: list[str],
    env: dict[str, str],
    worktree: Path,
    base_branch: str,
    report: Path,
) -> None:
    """Log the dry-run report (logging only; creates nothing)."""
    # The final argv entry is the message (inlined template or --prompt text).
    # Log its size instead of the whole body so dry-run output stays readable.
    LOGGER.info(
        "dry-run: would invoke %s <message: %d chars>",
        shlex.join(cmd[:-1]),
        len(cmd[-1]),
    )
    LOGGER.info("dry-run: cwd=%s", worktree)
    LOGGER.info("dry-run: env NIGHT_WORKTREE_PATH=%s NIGHT_BASE_BRANCH=%s NIGHT_REPORT_PATH=%s NIGHT_MAX_PARALLEL_WORK=%s", worktree, base_branch, report, getattr(args, "max_parallel_work", 2))
    LOGGER.info(
        "dry-run: m2 isolation=%s repo=%s MAVEN_ARGS=%s",
        getattr(args, "m2_isolate", True),
        env.get("NIGHT_M2_REPO", "<shared>"),
        env.get("MAVEN_ARGS", "<unchanged>"),
    )
    if not worktree_exists(worktree):
        LOGGER.info("dry-run: worktree does not exist yet; would create from origin/%s", base_branch)
    LOGGER.info(
        "dry-run: gh auth pre-flight would ensure account %s on %s (switch=%s)",
        resolve_gh_account(args),
        resolve_gh_host(args),
        bool(getattr(args, "gh_auth_switch", True)),
    )


def _prepare_worktree(
    args: argparse.Namespace,
    worktree: Path,
    base_branch: str,
    repo_root: Path,
) -> bool:
    """Ensure the worktree exists, or verify it when creation is disabled.

    Returns False (after logging) only for ``--no-worktree-create`` with a
    missing worktree; ``main()`` maps that to exit code 2 as before.
    """
    if args.no_worktree_create:
        if not worktree_exists(worktree):
            LOGGER.error("worktree missing at %s and --no-worktree-create set", worktree)
            return False
        return True
    ensure_worktree(worktree, base_branch, repo_root, sync_from_local=args.sync_from_local)
    return True


def _prepare_m2_isolation(args: argparse.Namespace, env: dict[str, str], worktree: Path) -> None:
    """Create/seed the per-worktree Maven repo unless isolation is disabled."""
    if not getattr(args, "m2_isolate", True):
        LOGGER.info("m2 isolation disabled (--no-m2-isolate); using shared local repo")
        return
    # Create the per-worktree repo dir and write <worktree>/.mvn/maven.config
    # (git-excluded) so Maven resolves this worktree's repo natively by cwd
    # without leaking MAVEN_ARGS into child lane worktrees.
    m2_repo = ensure_night_m2_repo(worktree)
    if not last_repo_local_value(env.get("MAVEN_ARGS", "")):
        try:
            _load_seed_helper().write_worktree_maven_config(worktree, m2_repo)
        except (ImportError, OSError) as exc:
            LOGGER.warning("could not write .mvn/maven.config in %s: %s", worktree, exc)
    LOGGER.info("per-worktree Maven local repo: %s", m2_repo)
    if should_seed_worktree_repo(args, env, m2_repo):
        seed_from = Path(args.m2_seed_from).expanduser() if getattr(args, "m2_seed_from", "") else None
        seed_worktree_m2_repo(worktree, seed_from=seed_from)
    else:
        LOGGER.info(
            "per-worktree Maven repo seed skipped (m2_seed=%s, NIGHT_M2_REPO=%s)",
            getattr(args, "m2_seed", True),
            env.get("NIGHT_M2_REPO", "<shared>"),
        )


def _quota_tripped(
    returncode: int,
    worktree: Path,
    args: argparse.Namespace,
    *,
    cooldown_active: bool,
    muse_cooldown_active: bool,
) -> tuple[bool, bool]:
    """Return ``(google_tripped, muse_tripped)`` for a finished opencode run.

    Only a non-zero, non-timeout (124) exit with no explicit ``--model`` and
    no prior cooldown for that lane, plus a live marker, trips a retry.
    """
    failed = returncode != 0 and returncode != 124 and not args.model
    google_tripped = bool(
        failed and not cooldown_active and google_quota_cooldown_active(worktree)
    )
    muse_tripped = bool(
        failed and not muse_cooldown_active and muse_quota_cooldown_active(worktree)
    )
    return google_tripped, muse_tripped


def _log_quota_retry_warnings(returncode: int, google_tripped: bool, muse_tripped: bool) -> None:
    """Log one warning per tripped quota lane before the single retry."""
    if google_tripped:
        LOGGER.warning(
            "opencode exited %d after google-ai-plan quota exhaustion; retrying once with %s fallback",
            returncode,
            FALLBACK_WORK_MODEL_ID,
        )
    if muse_tripped:
        LOGGER.warning(
            "opencode exited %d after muse-ember-1.1 exhaustion; retrying once with %s fallback",
            returncode,
            BEAM_FALLBACK_MODEL_ID,
        )


def _invoke_with_quota_retry(
    args: argparse.Namespace,
    cmd: list[str],
    env: dict[str, str],
    worktree: Path,
    base_branch: str,
    report: Path,
    *,
    cooldown_active: bool,
    muse_cooldown_active: bool,
    timeout_secs: int,
) -> int:
    """Run opencode once; retry exactly once with fallback env on quota trip."""
    returncode = _run_opencode_with_timeout(
        cmd,
        cwd=worktree,
        env=env,
        timeout_secs=timeout_secs,
    )
    google_tripped, muse_tripped = _quota_tripped(
        returncode,
        worktree,
        args,
        cooldown_active=cooldown_active,
        muse_cooldown_active=muse_cooldown_active,
    )
    if google_tripped or muse_tripped:
        _log_quota_retry_warnings(returncode, google_tripped, muse_tripped)
        fallback_env = build_env(
            args,
            worktree,
            base_branch,
            report,
            fallback_to_muse=cooldown_active or google_tripped,
            fallback_muse_to_beam=muse_cooldown_active or muse_tripped,
        )
        returncode = _run_opencode_with_timeout(
            cmd,
            cwd=worktree,
            env=fallback_env,
            timeout_secs=timeout_secs,
        )
    return returncode


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    logging.basicConfig(
        level=getattr(logging, args.log_level),
        format="%(asctime)s %(levelname)s %(message)s",
    )

    ensure_only_result = _run_ensure_gh_account_only(args)
    if ensure_only_result is not None:
        return ensure_only_result

    repo_root = Path(__file__).resolve().parent.parent
    worktree = resolve_worktree(args)
    base_branch = resolve_base_branch(args)
    report = resolve_report_path(args, worktree)

    LOGGER.info("repo_root=%s worktree=%s base_branch=%s report=%s", repo_root, worktree, base_branch, report)

    env, cooldown_active, muse_cooldown_active = _resolve_cooldowns_and_build_env(
        args, worktree, base_branch, report
    )

    try:
        cmd = build_opencode_command(args, repo_root)
    except LauncherError as exc:
        LOGGER.error("%s", exc)
        return 2

    if args.dry_run:
        _log_dry_run(args, cmd, env, worktree, base_branch, report)
        return 0

    if not ensure_gh_account(
        resolve_gh_account(args),
        allow_switch=bool(getattr(args, "gh_auth_switch", True)),
        host=resolve_gh_host(args),
    ):
        LOGGER.error("gh auth pre-flight failed; not launching opencode")
        return 2

    if not _prepare_worktree(args, worktree, base_branch, repo_root):
        return 2

    if (worktree / ".hashseal" / "allowed_signers").is_file() and not verify_worktree_uc_seal(worktree):
        LOGGER.error("Universal Code seal pre-flight failed; not launching opencode")
        return 2

    if args.cleanup:
        # Start-of-run sweep: remove worktrees left stale by previously
        # merged/closed PRs before the agent starts branching.
        run_worktree_cleanup(repo_root, include_no_pr=args.cleanup_include_no_pr)

    report.parent.mkdir(parents=True, exist_ok=True)

    _prepare_m2_isolation(args, env, worktree)

    LOGGER.info("invoking: %s", shlex.join(cmd))
    timeout_secs = getattr(args, "cycle_timeout_secs", 14400)
    try:
        return _invoke_with_quota_retry(
            args,
            cmd,
            env,
            worktree,
            base_branch,
            report,
            cooldown_active=cooldown_active,
            muse_cooldown_active=muse_cooldown_active,
            timeout_secs=timeout_secs,
        )
    finally:
        if args.cleanup:
            # End-of-run sweep (HARD GATE): runs even when the agent run
            # fails or is interrupted, so merged/closed PR worktrees from
            # this run are never left behind to accumulate on disk.
            run_worktree_cleanup(repo_root, include_no_pr=args.cleanup_include_no_pr)


if __name__ == "__main__":
    sys.exit(main())
