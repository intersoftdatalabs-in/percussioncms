#!/usr/bin/env python3
"""Seed gitignored AGENTS.local.md files into a git worktree.

Root (and nested module) ``AGENTS.local.md`` files are gitignored, so
``git worktree add`` and ``git reset --hard`` never carry them over.
Night-issue-prs lane/shard worktrees used to miss the operator's GH
identity and signing settings unless a post-checkout hook was installed.
This helper copies those files one way, primary → worktree, so a runner
on another machine only needs its own ``AGENTS.local.md`` in the primary
checkout — no git hook required.

## Behavioral Notes

- Cross-platform Python 3.9+ per ``scripts/README.md`` (spec 994). No
  ``shell=True``, ``os.system``, or hardcoded path separators.
- Primary checkout is ``dirname(git rev-parse --path-format=absolute
  --git-common-dir)`` when that path ends in ``.git``.
- Copies every ``AGENTS.local.md`` under the primary (root and nested),
  skipping ``.git``, other worktrees checked out inside the primary, and
  common generated directories.
- One way only: never copies back. Default is seed-if-missing (does not
  overwrite). ``overwrite=True`` refreshes from the primary, which is
  what the night launcher uses on each sync.
- Missing source is a silent no-op. Never prints file contents — only
  relative paths and worktree/primary locations.
- ``--check`` seeds if missing, then exits 2 if the primary still has a
  file the worktree does not, so a seat can stop before committing.
- ``--m2`` (opt-in, #6709) also creates the per-worktree Maven local
  repository (``<worktree>/tmp/m2-worktree/repository``) via the canonical
  ``docker/scripts/maven_local_repo.py`` helper and prints the ``MAVEN_ARGS``
  export line that isolates the seat's SNAPSHOT builds. Lane/shard seats
  never inherit the launcher's ``MAVEN_ARGS``/``NIGHT_M2_REPO``, so without
  this step a seat's ``mvnw clean install`` writes straight into the shared
  ``~/.m2`` and poisons sibling cells. Seeding is marker-guarded and
  idempotent; ``--no-m2-seed`` creates the directory without copying.

- ``--verify-uc`` (opt-in, PRISM Step 4) checks the vendored Universal
  Code embed signature against ``.hashseal/allowed_signers`` using
  ``hashseal check --require-signature``. Exits 3 if the embed, signer
  key, or ``hashseal`` binary is missing, times out, or fails
  verification.

## Usage

    python3 scripts/night-seed-worktree.py <worktree>
    python3 scripts/night-seed-worktree.py --check <worktree>
    python3 scripts/night-seed-worktree.py --overwrite <worktree>
    python3 scripts/night-seed-worktree.py --m2 <worktree>
    python3 scripts/night-seed-worktree.py --verify-uc <worktree>
    eval "$(python3 scripts/night-seed-worktree.py --m2 <worktree>)"
"""
from __future__ import annotations

import argparse
import importlib.util
import os
import shlex
import shutil
import subprocess
import sys
from pathlib import Path

AGENTS_LOCAL_NAME = "AGENTS.local.md"

# Directories that are never a source of operator overrides and are
# expensive to walk in this monorepo.
_SKIP_DIRS = frozenset(
    {
        ".git",
        "node_modules",
        "target",
        "__pycache__",
        ".venv",
        "venv",
        "dist",
        "build",
        ".tox",
        ".m2",
        "tmp",
        "scratch",
    }
)

# --check: primary has AGENTS.local.md but the worktree still does not.
EXIT_CHECK_FAILED = 2

# --verify-uc: Universal Code embed seal verification failed (PRISM Step 4).
UC_EMBED_RELPATH = Path("docs") / "policies" / "UC-EMBED-v1.0.2.md"
UC_ALLOWED_SIGNERS_RELPATH = Path(".hashseal") / "allowed_signers"
EXIT_UC_SEAL_FAILED = 3


def verify_uc_seal(worktree: Path, hashseal_bin: str = "hashseal") -> tuple[bool, str]:
    """Verify the vendored Universal Code embed seal against the pinned signer key.

    Runs ``hashseal check --require-signature --allowed-signers ... <embed>``
    inside ``worktree`` with ``shell=False``. Returns ``(ok, message)``.
    """
    worktree = Path(worktree)
    embed = worktree / UC_EMBED_RELPATH
    signers = worktree / UC_ALLOWED_SIGNERS_RELPATH
    if not embed.is_file():
        return False, f"missing Universal Code embed: {UC_EMBED_RELPATH.as_posix()}"
    if not signers.is_file():
        return False, f"missing allowed signers file: {UC_ALLOWED_SIGNERS_RELPATH.as_posix()}"

    cmd = [
        hashseal_bin,
        "check",
        "--require-signature",
        "--allowed-signers",
        str(UC_ALLOWED_SIGNERS_RELPATH),
        str(UC_EMBED_RELPATH),
    ]
    try:
        completed = subprocess.run(
            cmd,
            cwd=str(worktree),
            shell=False,
            check=False,
            timeout=30,
            capture_output=True,
            text=True,
        )
    except FileNotFoundError:
        return False, f"hashseal binary not found: {hashseal_bin}"
    except subprocess.TimeoutExpired:
        return False, "hashseal check timed out after 30s"

    stdout = completed.stdout.strip()
    stderr = completed.stderr.strip()
    if completed.returncode != 0:
        detail = stderr or stdout or f"exit code {completed.returncode}"
        return False, f"hashseal check failed: {detail}"
    return True, stdout or "HashSeal check passed"


def resolve_primary_checkout(repo: Path) -> Path:
    """Return the primary checkout that owns this repo or worktree.

    Uses ``git rev-parse --path-format=absolute --git-common-dir``. When
    the common dir is ``<primary>/.git``, the parent is the checkout.
    """
    repo = Path(repo)
    completed = subprocess.run(
        ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
        cwd=str(repo),
        shell=False,
        check=True,
        timeout=30,
        capture_output=True,
        text=True,
    )
    common = Path(completed.stdout.strip())
    if not common.is_absolute():
        common = (repo / common).resolve()
    if common.name == ".git":
        return common.parent
    return common


def iter_agents_local(primary: Path) -> list[Path]:
    """Relative paths of ``AGENTS.local.md`` under the primary checkout."""
    primary = Path(primary)
    if not primary.is_dir():
        return []
    found: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(primary, followlinks=False):
        current = Path(dirpath)
        dirnames[:] = [
            name
            for name in dirnames
            if name not in _SKIP_DIRS and not (current / name / ".git").is_file()
        ]
        if AGENTS_LOCAL_NAME in filenames:
            path = current / AGENTS_LOCAL_NAME
            if path.is_file():
                found.append(path.relative_to(primary))
    found.sort()
    return found


def seed_agents_local(
    worktree: Path,
    *,
    primary: Path | None = None,
    overwrite: bool = False,
) -> list[Path]:
    """Copy ``AGENTS.local.md`` files one way, primary → worktree.

    Returns the relative paths that were copied. Existing destinations are
    left alone unless ``overwrite`` is true. Never copies back, never
    prints file contents. No-op when the primary has no such files.
    """
    worktree = Path(worktree)
    if primary is None:
        primary = resolve_primary_checkout(worktree)
    else:
        primary = Path(primary)

    copied: list[Path] = []
    for rel in iter_agents_local(primary):
        source = primary / rel
        dest = worktree / rel
        if dest.exists() and not overwrite:
            continue
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, dest)
        copied.append(rel)
    return copied


def missing_agents_local(worktree: Path, primary: Path) -> list[Path]:
    """Relative paths present in the primary but still absent in the worktree."""
    missing: list[Path] = []
    for rel in iter_agents_local(primary):
        if not (Path(worktree) / rel).is_file():
            missing.append(rel)
    return missing


def _rel_display(rel: Path) -> str:
    return rel.as_posix()


# Per-worktree Maven isolation for lane/shard seats (#6709).
#
# The night launcher wires ``MAVEN_ARGS``/``NIGHT_M2_REPO`` only into the
# environment of the run it launches. Lane/shard seats created with plain
# ``git worktree add`` never inherit those variables, so their ``mvn``
# writes into the shared ``~/.m2`` by default. Reuse the canonical
# ``docker/scripts/maven_local_repo.py`` helper (importlib from the file
# location, same pattern as ``scripts/opencode-night-issue-prs.py``: no
# ``sys.path`` pollution, Windows-safe) instead of duplicating layout,
# marker, or copy logic.
_M2_HELPER_REL = Path("docker") / "scripts" / "maven_local_repo.py"


def _load_maven_local_repo():
    """Load the canonical Maven-local-repo helper for this checkout."""
    helper = Path(__file__).resolve().parent.parent / _M2_HELPER_REL
    spec = importlib.util.spec_from_file_location("maven_local_repo", helper)
    if spec is None or spec.loader is None:
        raise FileNotFoundError(f"cannot load Maven helper at {helper}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def ensure_git_exclude(worktree: Path, pattern: str) -> None:
    """Ensure ``pattern`` is listed in ``<git-common-dir>/info/exclude`` (idempotent).

    No-op if ``worktree`` is not a git repository/worktree.
    """
    worktree = Path(worktree)
    try:
        completed = subprocess.run(
            ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
            cwd=str(worktree),
            shell=False,
            check=True,
            timeout=30,
            capture_output=True,
            text=True,
        )
    except (OSError, subprocess.SubprocessError):
        return
    common = Path(completed.stdout.strip())
    if not common.is_absolute():
        common = (worktree / common).resolve()
    exclude = common / "info" / "exclude"
    exclude.parent.mkdir(parents=True, exist_ok=True)
    existing = exclude.read_text(encoding="utf-8") if exclude.is_file() else ""
    lines = [line.strip() for line in existing.splitlines()]
    if pattern in lines:
        return
    prefix = "" if not existing or existing.endswith("\n") else "\n"
    exclude.write_text(f"{existing}{prefix}{pattern}\n", encoding="utf-8")


def write_worktree_maven_config(worktree: Path, repo: Path) -> Path:
    """Write ``<worktree>/.mvn/maven.config`` pointing at ``repo`` and git-exclude it.

    Maven reads ``.mvn/maven.config`` natively per working directory, so child
    lane worktrees never inherit the host's ``MAVEN_ARGS``.
    """
    worktree = Path(worktree)
    maven_repos = _load_maven_local_repo()
    config = worktree / ".mvn" / "maven.config"
    config.parent.mkdir(parents=True, exist_ok=True)
    config.write_text(f"{maven_repos.repo_local_flag(repo)}\n", encoding="utf-8")
    ensure_git_exclude(worktree, ".mvn/maven.config")
    return config


def ensure_worktree_m2(
    worktree: Path,
    *,
    seed_from: Path | None = None,
    seed: bool = True,
) -> tuple[Path, str]:
    """Create/seed the per-worktree Maven repo; return (repo, export line).

    Writes ``<worktree>/.mvn/maven.config`` (git-excluded) so Maven isolates
    into ``repo`` automatically without ``MAVEN_ARGS`` env inheritance, and
    still returns the POSIX export line for backwards compatibility.
    """
    maven_repos = _load_maven_local_repo()
    repo = Path(maven_repos.worktree_local_repository(worktree))
    repo.mkdir(parents=True, exist_ok=True)
    if seed:
        source = (
            Path(seed_from)
            if seed_from is not None
            else maven_repos.resolve_m2_repository(worktree)
        )
        maven_repos.ensure_worktree_repository(worktree, source)
    write_worktree_maven_config(worktree, repo)
    flag = maven_repos.repo_local_flag(repo)
    return repo, f"export MAVEN_ARGS=${{MAVEN_ARGS:+$MAVEN_ARGS }}{shlex.quote(flag)}"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="night-seed-worktree.py",
        description=(
            "Copy gitignored AGENTS.local.md from the primary checkout "
            "into a git worktree (one way). Never prints file contents."
        ),
    )
    parser.add_argument(
        "worktree",
        type=Path,
        help="Worktree path to seed (must already exist).",
    )
    parser.add_argument(
        "--primary",
        type=Path,
        default=None,
        help="Override the primary checkout (default: git-common-dir parent).",
    )
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Refresh existing copies from the primary (launcher sync).",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help=(
            "Seed if missing, then exit 2 if the primary still has "
            "AGENTS.local.md that the worktree does not."
        ),
    )
    parser.add_argument(
        "--m2",
        action="store_true",
        help=(
            "Also create (and seed once) the per-worktree Maven local "
            "repository (#6709) and print the MAVEN_ARGS export line that "
            "isolates this seat's SNAPSHOT builds from sibling worktrees."
        ),
    )
    parser.add_argument(
        "--m2-seed-from",
        type=Path,
        default=None,
        help=(
            "Shared repository to seed third-party artifacts from "
            "(default: the currently resolved local repository)."
        ),
    )
    parser.add_argument(
        "--no-m2-seed",
        action="store_true",
        help="Create the per-worktree repository without copying artifacts.",
    )
    parser.add_argument(
        "--verify-uc",
        action="store_true",
        help=(
            "Verify the vendored Universal Code embed signature against "
            ".hashseal/allowed_signers (PRISM Step 4); exits 3 on failure."
        ),
    )
    args = parser.parse_args(argv)

    worktree = args.worktree
    if not worktree.exists():
        print(f"night-seed-worktree: worktree does not exist: {worktree}", file=sys.stderr)
        return 1

    try:
        primary = args.primary if args.primary is not None else resolve_primary_checkout(worktree)
    except (OSError, subprocess.SubprocessError) as exc:
        print(f"night-seed-worktree: cannot resolve primary checkout: {exc}", file=sys.stderr)
        return 1

    try:
        copied = seed_agents_local(worktree, primary=primary, overwrite=args.overwrite)
    except OSError as exc:
        print(f"night-seed-worktree: copy failed: {exc}", file=sys.stderr)
        return 1

    sources = iter_agents_local(primary)
    if copied:
        for rel in copied:
            print(f"seeded: {_rel_display(rel)}")
    elif not sources:
        print(f"night-seed-worktree: no {AGENTS_LOCAL_NAME} in primary {primary}")
    else:
        print(
            f"night-seed-worktree: already present "
            f"({len(sources)} file(s)) in {worktree}"
        )

    if args.check:
        missing = missing_agents_local(worktree, primary)
        if missing:
            names = ", ".join(_rel_display(rel) for rel in missing)
            print(
                f"night-seed-worktree: STOP — primary has {AGENTS_LOCAL_NAME} "
                f"but worktree is still missing: {names}",
                file=sys.stderr,
            )
            return EXIT_CHECK_FAILED
    if args.verify_uc:
        ok, message = verify_uc_seal(worktree)
        if not ok:
            print(
                f"night-seed-worktree: STOP — Universal Code seal check failed: {message}",
                file=sys.stderr,
            )
            return EXIT_UC_SEAL_FAILED
        print(f"night-seed-worktree: {message}")
    if args.m2:
        try:
            repo, export = ensure_worktree_m2(
                worktree,
                seed_from=args.m2_seed_from,
                seed=not args.no_m2_seed,
            )
        except OSError as exc:
            print(f"night-seed-worktree: per-worktree Maven repo failed: {exc}", file=sys.stderr)
            return 1
        print(export)
        print(f"Per-worktree Maven local repo: {repo}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
