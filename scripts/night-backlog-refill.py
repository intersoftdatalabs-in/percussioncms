#!/usr/bin/env python3
# Copyright (c) 2026 Intersoft Data Labs, Inc.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

"""Low-water-mark OpenSpec backlog refill runner via `agy` (with `codex` fallback)."""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Callable

DEFAULT_REPO = "intersoftdatalabs-in/percussioncms"
DEFAULT_LOW_WATER = 12
DEFAULT_TARGET = 24
DEFAULT_MAX_ISSUES = 18
DEFAULT_COOLDOWN_SECS = 21600
DEFAULT_MODEL = "gemini-helium-medium"
DEFAULT_EFFORT = ""
DEFAULT_CODEX_MODEL = ""
DEFAULT_CODEX_REASONING_EFFORT = "medium"
DEFAULT_CODEX_SANDBOX = "danger-full-access"
DEFAULT_TIMEOUT_SECS = 1800
DEFAULT_PRINT_TIMEOUT = "25m"
DEFAULT_EXPECTED_GH_ACCOUNT = "natechadwick-intsof"

SKIP_LABELS = frozenset(
    {
        "blocked",
        "in progress",
        "in-progress",
        "not safe for agents",
        "migrated",
        "epic",
    }
)

# Debt-class issues never count toward the refill low-water mark: every
# Work seat files p7/p8 `Residual:` tech-debt issues, and counting them
# suppressed the refill indefinitely (observed 2026-12-19/20: actionable
# 16-21, always above low-water, while only ~4 product slices were open).
DEBT_LABELS = frozenset({"tech-debt"})
DEBT_PRIORITY_LABELS = frozenset({"p7", "p8"})

EPIC_TITLE_RE = re.compile(
    r"(?:\bepic\b|post-p0\s+follow-ons|next\s+product\s+increments)",
    re.IGNORECASE,
)

AGY_RUNNER_FOOTER = (
    "`> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.`"
)
CODEX_RUNNER_FOOTER = "`> Co-Authored by Codex CLI with agent night-backlog-refill.`"


def _label_names(issue: dict[str, Any]) -> set[str]:
    out: set[str] = set()
    for lbl in issue.get("labels") or []:
        if isinstance(lbl, dict):
            name = lbl.get("name")
        else:
            name = str(lbl)
        if name:
            out.add(name.strip().lower())
    return out


def is_epic_issue(issue: dict[str, Any]) -> bool:
    """Return True if an open issue represents a non-blocked epic/tracker."""
    labels = _label_names(issue)
    if "blocked" in labels or "migrated" in labels:
        return False
    if "epic" in labels:
        return True
    title = str(issue.get("title") or "")
    return bool(EPIC_TITLE_RE.search(title))


def is_actionable_issue(issue: dict[str, Any]) -> bool:
    """Return True if an open issue is eligible for immediate agent pickup."""
    labels = _label_names(issue)
    if labels & SKIP_LABELS:
        return False
    if issue.get("assignees"):
        return False
    title = str(issue.get("title") or "")
    if EPIC_TITLE_RE.search(title):
        return False
    return True


def is_debt_issue(issue: dict[str, Any]) -> bool:
    """Return True if an issue is tech-debt class (`tech-debt` label or p7/p8)."""
    labels = _label_names(issue)
    return bool(labels & DEBT_LABELS or labels & DEBT_PRIORITY_LABELS)


def is_product_actionable_issue(issue: dict[str, Any]) -> bool:
    """Return True if an issue is actionable PRODUCT work (counts for refill)."""
    return is_actionable_issue(issue) and not is_debt_issue(issue)


def compute_refill_deficit(
    actionable_count: int,
    low_water: int,
    target: int,
    max_issues: int,
) -> int:
    """Return how many new FAT issues to file, or 0 if above low-water."""
    if actionable_count >= low_water:
        return 0
    needed = max(0, target - actionable_count)
    return min(max(0, max_issues), needed)


def is_in_cooldown(
    state_file: Path,
    cooldown_secs: int,
    now: float | None = None,
) -> tuple[bool, int]:
    """Check whether a recent refill run is still within cooldown."""
    if cooldown_secs <= 0 or not state_file.is_file():
        return False, 0
    try:
        raw = state_file.read_text(encoding="utf-8").strip()
        last = int(float(raw))
    except (OSError, ValueError):
        return False, 0
    current = time.time() if now is None else now
    elapsed = int(current - last)
    if elapsed < 0:
        return False, 0
    remaining = cooldown_secs - elapsed
    if remaining > 0:
        return True, remaining
    return False, 0


def verify_gh_active_account(output: str, expected_account: str) -> bool:
    """Verify expected_account has `Active account: true` in untruncated gh output."""
    if not output or not expected_account:
        return False
    account_re = re.compile(r"Logged in to [^\s]+ account (\S+)")
    active_re = re.compile(r"Active account:\s*(true|false)", re.IGNORECASE)
    current_account: str | None = None
    for line in output.splitlines():
        acc_match = account_re.search(line)
        if acc_match:
            current_account = acc_match.group(1).strip()
            continue
        act_match = active_re.search(line)
        if act_match and current_account == expected_account:
            return act_match.group(1).lower() == "true"
    return False


def build_refill_prompt(
    repo: str,
    deficit: int,
    epics: list[dict[str, Any]],
    actionable_count: int,
    *,
    runner: str = "agy",
) -> str:
    """Build the self-contained OpenSpec backlog refill prompt."""
    epic_lines = "\n".join(
        f"- #{e['number']}: {e.get('title', '')}" for e in epics[:20]
    ) or "- (none listed — audit specs/*/tasks.md and docs/ai-generated/tasks/#000-unified-ui-plan/)"

    footer = (
        CODEX_RUNNER_FOOTER if runner == "codex" else AGY_RUNNER_FOOTER
    )

    return (
        f"You are running an automated OpenSpec backlog refill for `{repo}`.\n"
        f"Current actionable product backlog: {actionable_count}. "
        f"Target refill count: up to {deficit} FAT vertical-slice GitHub issues.\n\n"
        f"Open non-blocked epics/trackers:\n{epic_lines}\n\n"
        "Instructions (strictly follow AGENTS.md and AGENTS.local.md):\n"
        "1. Verify `gh auth status --no-refresh` untruncated shows `natechadwick-intsof` active. "
        "Never run auth write/switch/login/token commands.\n"
        "2. Fan out parallel `research` subagents to audit the open epics above, `specs/*/tasks.md`, "
        "prior committed refill drafts under `openspec/changes/refill-*/` (reconcile their `tasks.md` "
        "items against `origin/main` — shipped items are dedupe evidence, never re-file them), "
        "and modernization trackers (`docs/ai-generated/tasks/#000-unified-ui-plan/`) against `origin/main` "
        "using `git ls-files`, `git grep`, and `file:line` checks.\n"
        "3. Deduplicate every candidate against BOTH open AND recently closed issues/PRs. "
        "If a bullet under `## Planned children` in a parent epic is already shipped on `main`, strike it through.\n"
        "4. Draft an OpenSpec change under `openspec/changes/refill-<YYYYMMDD>-<slug>/` "
        "(`proposal.md`, `design.md`, `tasks.md`) grouping real remaining gaps into FAT vertical slices "
        "(backend + UI + unit/Playwright tests + `product-docs` check), plus `analysis.md` in the same "
        "directory capturing the audit trail a future refill needs: per-epic findings, every candidate "
        "slice considered with its dedupe verdict (filed as #N / excluded as existing #N / already "
        "shipped at file:line), verified counts (e.g. TMX key tallies), and intentionally deferred "
        "items. Write `analysis.md` for a future auditor with no other context — it is committed with "
        "the draft and is the next run's starting point. "
        "Do NOT edit production source files. Do NOT commit or push anything yourself: leave the draft "
        "files uncommitted in the working tree — the host script checks them in on a `docs/refill-*` "
        "branch and opens the PR.\n"
        f"5. File up to {deficit} FAT GitHub issues via `gh issue create --repo {repo}` "
        "(`--milestone 8.2`, unassigned, unblocked, `p2`, labeled `backlog-refill`), citing `Parent: #<epic>`, "
        "exact `file:line` scope, acceptance criteria, verification commands, and ending with:\n"
        f"{footer}\n"
        "6. If zero genuine gaps remain, print `backlog_exhausted` instead of inventing filler. "
        "In your final summary, always name the draft directory (or `backlog_exhausted`) and every "
        "filed issue number.\n"
    )


def build_codex_command(
    prompt: str,
    model: str = DEFAULT_CODEX_MODEL,
    reasoning_effort: str = DEFAULT_CODEX_REASONING_EFFORT,
    sandbox: str = DEFAULT_CODEX_SANDBOX,
) -> list[str]:
    """Construct the non-interactive `codex exec` fallback invocation."""
    cmd = ["codex", "exec", "--sandbox", sandbox]
    if model:
        cmd.extend(["--model", model])
    if reasoning_effort:
        cmd.extend(["-c", f"model_reasoning_effort={reasoning_effort}"])
    cmd.append(prompt)
    return cmd


def build_agy_command(
    prompt: str,
    model: str = DEFAULT_MODEL,
    effort: str = DEFAULT_EFFORT,
    print_timeout: str = DEFAULT_PRINT_TIMEOUT,
) -> list[str]:
    """Construct the non-interactive `agy` CLI invocation."""
    cmd = [
        "agy",
        "--mode",
        "auto",
        "--model",
        model,
    ]
    if effort:
        cmd.extend(["--effort", effort])
    cmd.extend(
        [
            "--print-timeout",
            print_timeout,
            "--output-format",
            "text",
            f"--print={prompt}",
        ]
    )
    return cmd


def _default_state_dir() -> Path:
    xdg = os.environ.get("XDG_CACHE_HOME")
    base = Path(xdg) if xdg else Path.home() / ".cache"
    return Path(os.environ.get("NIGHT_LOOP_STATE_DIR") or (base / "night-issue-prs"))


def _default_worktree() -> Path:
    env_wt = os.environ.get("NIGHT_WORKTREE_PATH")
    if env_wt:
        return Path(env_wt)
    return Path.home() / ".opencode" / "worktrees" / "intersoft-workspace-percussioncms" / "night-issue-prs"


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        return default


AGY_QUOTA_MARKER_FILENAME = "agy-quota.json"
AGY_QUOTA_SKIP_RC = 75  # synthetic exit code: agy skipped, quota cooldown active
_AGY_QUOTA_RE = re.compile(r"Individual quota reached|RESOURCE_EXHAUSTED", re.IGNORECASE)
_AGY_RESET_RE = re.compile(r"Resets in\s+(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+)s)?", re.IGNORECASE)
AGY_QUOTA_DEFAULT_COOLDOWN_SECS = 3600


def parse_agy_quota_reset_secs(text: str) -> int | None:
    """Return seconds until agy quota resets if `text` shows a usage-limit error.

    Matches the `agy` print-mode error ``Individual quota reached ... Resets in
    8h10m40s`` (HTTP 429 / RESOURCE_EXHAUSTED). Returns ``None`` when the text is
    not a quota error, or a default cooldown when no reset time is present.
    """
    if not _AGY_QUOTA_RE.search(text):
        return None
    match = _AGY_RESET_RE.search(text)
    if match and any(match.groups()):
        hours, minutes, seconds = (int(g or 0) for g in match.groups())
        return max(hours * 3600 + minutes * 60 + seconds, 1)
    return AGY_QUOTA_DEFAULT_COOLDOWN_SECS


def agy_quota_cooldown_remaining(marker: Path, now: float) -> int:
    """Seconds left on the agy quota cooldown marker (0 when absent/expired/corrupt)."""
    try:
        reset_at = float(json.loads(marker.read_text(encoding="utf-8"))["reset_at"])
    except (OSError, ValueError, KeyError, TypeError):
        return 0
    return max(int(reset_at - now), 0)


def write_agy_quota_marker(marker: Path, reset_secs: int, now: float) -> None:
    """Record that agy hit its usage limit until ``now + reset_secs``."""
    marker.write_text(json.dumps({"reset_at": now + reset_secs, "written_at": now}) + "\n", encoding="utf-8")


def _run_cli_subprocess(
    cmd: list[str],
    run_cwd: Path,
    t_secs: int,
    lf: Path,
    *,
    label: str,
    deficit: int,
    now_fn: Callable[[], float],
) -> int:
    with lf.open("a", encoding="utf-8") as fh:
        fh.write(f"\n=== night-backlog-refill ({label}) start {int(now_fn())} deficit={deficit} ===\n")
        fh.flush()
        try:
            proc = subprocess.run(
                cmd,
                cwd=str(run_cwd),
                stdout=fh,
                stderr=subprocess.STDOUT,
                timeout=t_secs,
                check=False,
            )
            return proc.returncode
        except FileNotFoundError:
            fh.write(f"\n=== night-backlog-refill ({label}) command not found: {cmd[0]} ===\n")
            return 127
        except subprocess.TimeoutExpired:
            fh.write(f"\n=== night-backlog-refill ({label}) timeout after {t_secs}s ===\n")
            return 124


RunCommand = Callable[[list[str], Path], tuple[int, str, str]]


_SPEC_PR_COMMAND_TIMEOUT_SECS = 120


def _default_run_command(cmd: list[str], cwd: Path) -> tuple[int, str, str]:
    try:
        proc = subprocess.run(
            cmd,
            cwd=str(cwd),
            capture_output=True,
            text=True,
            check=False,
            timeout=_SPEC_PR_COMMAND_TIMEOUT_SECS,
        )
        return proc.returncode, proc.stdout or "", proc.stderr or ""
    except FileNotFoundError as exc:
        return 127, "", f"{cmd[0]}: {exc}"
    except subprocess.TimeoutExpired:
        return 124, "", f"timeout after {_SPEC_PR_COMMAND_TIMEOUT_SECS}s: {' '.join(cmd[:3])}"


def parse_refill_draft_paths(porcelain_z: str) -> list[str]:
    """Extract uncommitted `openspec/changes/refill-*/` paths from `git status -z` output.

    `-z` output is NUL-separated with no path quoting (plain porcelain
    C-quotes spaced/non-ASCII paths, which would drop them) and uses `/`
    separators on every platform. Rename/copy entries carry the destination
    path first, followed by a bare source-path token that must be consumed
    as part of the previous entry.
    """
    out: list[str] = []
    expect_source = False
    for token in porcelain_z.split("\0"):
        if not token:
            continue
        if expect_source:
            expect_source = False
            continue
        if len(token) < 4 or token[2] != " ":
            continue
        status = token[:2]
        path = token[3:]
        if "R" in status or "C" in status:
            expect_source = True
        parts = path.split("/")
        if (
            len(parts) >= 3
            and parts[0] == "openspec"
            and parts[1] == "changes"
            and parts[2].startswith("refill-")
            and path not in out
        ):
            out.append(path)
    return out


def _spec_pr_draft_names(drafts: list[str]) -> list[str]:
    return sorted({p.split("/")[2] for p in drafts})


def _spec_pr_base_branch(names: list[str], date: str) -> str:
    return f"docs/refill-{date}" if len(names) > 1 else f"docs/{names[0]}"


def _original_head_target(run: RunCommand, cwd: Path) -> str:
    """Return the pre-run branch name, or the detached HEAD oid, or "" if neither resolves."""
    rc, out, _ = run(["git", "symbolic-ref", "--short", "-q", "HEAD"], cwd)
    branch = out.strip() if rc == 0 else ""
    if branch:
        return branch
    oid_rc, oid_out, _ = run(["git", "rev-parse", "HEAD"], cwd)
    return oid_out.strip() if oid_rc == 0 else ""


def _restore_head(run: RunCommand, cwd: Path, target: str) -> str:
    """Return HEAD to `target`. Returns an error string, "" on success or when no target."""
    if not target:
        return ""
    rc, _, err = run(["git", "checkout", target], cwd)
    return err.strip()[-500:] if rc != 0 else ""


def _spec_pr_failure(
    run: RunCommand,
    cwd: Path,
    target: str,
    branch: str,
    names: list[str],
    step: str,
    error: str,
    *,
    committed: bool,
) -> dict[str, Any]:
    """Build a failed check-in result, restoring the original HEAD pre-commit.

    Once the draft is committed on the docs branch, checking the original
    branch back out would remove it from the working tree (surviving only
    on the local branch with no recovery path), so post-commit failures
    stay on the branch and name it for recovery.
    """
    result: dict[str, Any] = {
        "status": "failed",
        "step": step,
        "branch": branch,
        "drafts": names,
        "error": error.strip()[-500:],
    }
    if not committed:
        restore_err = _restore_head(run, cwd, target)
        if restore_err:
            result["restore_error"] = restore_err
    return result


def _spec_pr_branch_taken(run: RunCommand, cwd: Path, candidate: str) -> bool:
    rc, _, _ = run(["git", "rev-parse", "--verify", f"refs/heads/{candidate}"], cwd)
    if rc == 0:
        return True
    # A pruned local branch may still exist on the remote (push would be
    # rejected non-fast-forward); probe origin authoritatively.
    rc, out, _ = run(["git", "ls-remote", "--heads", "origin", candidate], cwd)
    return rc == 0 and bool(out.strip())


def _choose_unique_spec_branch(run: RunCommand, cwd: Path, base: str) -> str | None:
    """Return `base` or the first free `base-<n>` suffix (attempts 2..10), else None."""
    for attempt in range(10):
        candidate = base if attempt == 0 else f"{base}-{attempt + 1}"
        if not _spec_pr_branch_taken(run, cwd, candidate):
            return candidate
    return None


def _spec_pr_commit_texts(runner: str, names: list[str]) -> tuple[str, str, str]:
    """Return (footer, title, commit_body) for the spec-draft commit."""
    footer = (CODEX_RUNNER_FOOTER if runner == "codex" else AGY_RUNNER_FOOTER).strip("`")
    title = f"docs(openspec): backlog-refill draft {', '.join(names)}"
    commit_body = (
        "OpenSpec draft and audit analysis generated by an automated "
        f"night-backlog-refill run (runner: {runner}). Docs-only: no production "
        "source or rule files changed. Future refill runs reconcile these "
        "drafts (including analysis.md) against main before filing new slices."
    )
    return footer, title, commit_body


def _spec_pr_body(runner: str, footer: str, drafts: list[str]) -> str:
    """Build the `gh pr create` body for the spec-draft PR."""
    draft_list = "\n".join(f"- `{p}`" for p in drafts)
    return (
        "Automated OpenSpec backlog-refill draft generated by "
        f"`scripts/night-backlog-refill.py` (runner: {runner}).\n\n"
        "Docs-only: no production source or rule files changed.\n\n"
        "Draft files:\n"
        f"{draft_list}\n\n"
        "`analysis.md` records the audit trail (per-epic findings, dedupe "
        "verdicts, verified counts); the next refill run reconciles it "
        "against `main` before filing new slices.\n\n"
        f"{footer}\n"
    )


def commit_and_open_spec_pr(
    *,
    cwd: Path,
    repo: str,
    runner: str,
    now_fn: Callable[[], float] = time.time,
    run_command: RunCommand | None = None,
) -> dict[str, Any]:
    """Check in any new refill OpenSpec draft(s) in `cwd` and open a docs PR for them.

    The runner agent only drafts files (proposal/design/tasks + analysis.md);
    check-in is host-owned and deterministic: branch `docs/<draft-name>`,
    commit only the `openspec/changes/refill-*/` paths, push, `gh pr create`.
    Returns a status dict: `created` (with url/branch), `no_drafts`, or
    `failed` (with step/error) — a failed check-in must never fail silently,
    because the draft is the next refill's dedupe/reconciliation baseline.
    """
    run = run_command or _default_run_command
    rc, out, err = run(
        ["git", "status", "--porcelain=v1", "-z", "--untracked-files=all", "--", "openspec/changes"],
        cwd,
    )
    if rc != 0:
        return {"status": "failed", "step": "git_status", "error": err.strip()[-500:]}

    drafts = parse_refill_draft_paths(out)
    if not drafts:
        return {"status": "no_drafts"}

    names = _spec_pr_draft_names(drafts)
    date = time.strftime("%Y%m%d", time.gmtime(now_fn()))
    base_branch = _spec_pr_base_branch(names, date)
    target = _original_head_target(run, cwd)
    branch = _choose_unique_spec_branch(run, cwd, base_branch)
    if branch is None:
        return {
            "status": "failed",
            "step": "branch_unique",
            "branch": base_branch,
            "drafts": names,
            "error": "no unique docs branch name available (local and origin probed)",
        }

    footer, title, commit_body = _spec_pr_commit_texts(runner, names)

    rc, _, err = run(["git", "checkout", "-b", branch], cwd)
    if rc != 0:
        return _spec_pr_failure(
            run, cwd, target, branch, names, "checkout_branch", err, committed=False
        )
    rc, _, err = run(["git", "add", "--", *drafts], cwd)
    if rc != 0:
        return _spec_pr_failure(run, cwd, target, branch, names, "git_add", err, committed=False)
    # `--only` commits exactly the draft paths from the index/worktree,
    # never unrelated pre-staged files swept in by a bare `git commit`.
    rc, _, err = run(
        ["git", "commit", "--only", "-m", title, "-m", commit_body, "-m", footer, "--", *drafts],
        cwd,
    )
    if rc != 0:
        return _spec_pr_failure(
            run, cwd, target, branch, names, "git_commit", err, committed=False
        )
    rc, _, err = run(["git", "push", "-u", "origin", branch], cwd)
    if rc != 0:
        return _spec_pr_failure(run, cwd, target, branch, names, "git_push", err, committed=True)

    pr_body = _spec_pr_body(runner, footer, drafts)
    rc, out, err = run(
        [
            "gh", "pr", "create", "--repo", repo, "--base", "main",
            "--head", branch, "--title", title, "--body", pr_body,
        ],
        cwd,
    )
    if rc != 0:
        return _spec_pr_failure(run, cwd, target, branch, names, "pr_create", err, committed=True)

    urls = [line.strip() for line in out.splitlines() if line.strip().startswith("http")]
    url = urls[-1] if urls else out.strip()
    restore_err = _restore_head(run, cwd, target)
    result: dict[str, Any] = {"status": "created", "branch": branch, "url": url, "drafts": names}
    if restore_err:
        result["restore_error"] = restore_err
    return result


def _default_auth_output() -> str:
    proc = subprocess.run(
        ["gh", "auth", "status", "--no-refresh"],
        capture_output=True,
        text=True,
        check=False,
    )
    return f"{proc.stdout}\n{proc.stderr}"


def _default_fetch_open_issues(repo: str) -> list[dict[str, Any]]:
    proc = subprocess.run(
        [
            "gh",
            "issue",
            "list",
            "--repo",
            repo,
            "--state",
            "open",
            "--limit",
            "200",
            "--json",
            "number,title,labels,assignees",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(proc.stdout or "[]")


def _classify_open_issues(
    issues: list[dict[str, Any]],
    *,
    low_water: int,
    target: int,
    max_issues: int,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], int]:
    """Split open issues into product-actionable, all-actionable, epics, and deficit."""
    actionable_all = [i for i in issues if is_actionable_issue(i)]
    actionable = [i for i in actionable_all if not is_debt_issue(i)]
    epics = [i for i in issues if is_epic_issue(i)]
    deficit = compute_refill_deficit(len(actionable), low_water, target, max_issues)
    return actionable, actionable_all, epics, deficit


def _actionable_counts(
    actionable: list[dict[str, Any]],
    actionable_all: list[dict[str, Any]],
) -> dict[str, int]:
    """Auditable product/debt/total actionable breakdown shared by every payload."""
    return {
        "actionable_count": len(actionable),
        "actionable_debt_count": len(actionable_all) - len(actionable),
        "actionable_total_count": len(actionable_all),
    }


def _resolve_run_cwd(worktree: Path) -> Path:
    return worktree if worktree.is_dir() else Path(__file__).resolve().parent.parent


def _stamp_cooldown(state_file: Path, now_fn: Callable[[], float]) -> None:
    state_file.write_text(f"{int(now_fn())}\n", encoding="utf-8")


def _dry_run_payload(
    *,
    deficit: int,
    epics: list[dict[str, Any]],
    actionable: list[dict[str, Any]],
    actionable_all: list[dict[str, Any]],
    low_water: int,
    target: int,
    cwd: Path,
    cmd: list[str],
    enable_codex_fallback: bool,
    codex_model: str,
    codex_effort: str,
    codex_sandbox: str,
) -> dict[str, Any]:
    """Build the `dry_run_would_refill` payload (no state dir created, nothing run)."""
    payload: dict[str, Any] = {
        "status": "dry_run_would_refill",
        **_actionable_counts(actionable, actionable_all),
        "low_water": low_water,
        "target": target,
        "deficit": deficit,
        "epics": [e["number"] for e in epics],
        "cwd": str(cwd),
        "agy_cmd_preview": cmd[:-1] + ["--print=<prompt>"],
    }
    if enable_codex_fallback:
        codex_preview_cmd = build_codex_command(
            "<prompt>",
            model=codex_model,
            reasoning_effort=codex_effort,
            sandbox=codex_sandbox,
        )
        payload["codex_cmd_preview"] = codex_preview_cmd[:-1] + ["<prompt>"]
    return payload


def _cli_runner(
    label: str,
    deficit: int,
    now_fn: Callable[[], float],
) -> Callable[[list[str], Path, int, Path], int]:
    return lambda c, run_cwd, t_secs, lf: _run_cli_subprocess(
        c,
        run_cwd,
        t_secs,
        lf,
        label=label,
        deficit=deficit,
        now_fn=now_fn,
    )


def _resolve_runners(
    invoke_agy: Callable[[list[str], Path, int, Path], int] | None,
    invoke_codex: Callable[[list[str], Path, int, Path], int] | None,
    *,
    deficit: int,
    now_fn: Callable[[], float],
) -> tuple[
    Callable[[list[str], Path, int, Path], int],
    Callable[[list[str], Path, int, Path], int],
]:
    """Resolve CLI runners: injected callables win; agy-only injection reuses agy for codex."""
    if invoke_agy is None:
        codex_runner = (
            invoke_codex
            if invoke_codex is not None
            else _cli_runner("codex", deficit, now_fn)
        )
        return _cli_runner("agy", deficit, now_fn), codex_runner
    codex_runner = invoke_codex if invoke_codex is not None else invoke_agy
    return invoke_agy, codex_runner


def _run_agy_with_quota(
    *,
    state_dir: Path,
    log_file: Path,
    cmd: list[str],
    cwd: Path,
    timeout_secs: int,
    agy_runner: Callable[[list[str], Path, int, Path], int],
    now_fn: Callable[[], float],
) -> tuple[int, int]:
    """Run agy unless the quota marker is active; record a quota error from new log output.

    Returns `(agy_rc, quota_remaining_at_start)`. On quota-marker cooldown the
    synthetic `AGY_QUOTA_SKIP_RC` is returned without invoking the runner.
    """
    quota_marker = state_dir / AGY_QUOTA_MARKER_FILENAME
    quota_remaining = agy_quota_cooldown_remaining(quota_marker, now_fn())
    if quota_remaining > 0:
        # agy usage limit known-exhausted: skip it and go straight to the fallback.
        return AGY_QUOTA_SKIP_RC, quota_remaining
    log_offset = log_file.stat().st_size if log_file.exists() else 0
    agy_rc = agy_runner(cmd, cwd, timeout_secs, log_file)
    if agy_rc != 0 and log_file.exists():
        with log_file.open("r", encoding="utf-8", errors="replace") as fh:
            fh.seek(log_offset)
            reset_secs = parse_agy_quota_reset_secs(fh.read())
        if reset_secs is not None:
            write_agy_quota_marker(quota_marker, reset_secs, now_fn())
    return agy_rc, quota_remaining


def _agy_success_result(
    *,
    cwd: Path,
    repo: str,
    state_file: Path,
    log_file: Path,
    actionable: list[dict[str, Any]],
    actionable_all: list[dict[str, Any]],
    deficit: int,
    model: str,
    effort: str,
    run_command: RunCommand | None,
    now_fn: Callable[[], float],
) -> tuple[int, dict[str, Any]]:
    """Finish a successful agy run: check in the spec draft, stamp cooldown unless it failed."""
    spec_pr = commit_and_open_spec_pr(
        cwd=cwd, repo=repo, runner="agy", now_fn=now_fn, run_command=run_command
    )
    payload: dict[str, Any] = {
        "status": "refill_completed",
        "runner": "agy",
        "spec_pr_status": spec_pr["status"],
        "spec_pr_url": spec_pr.get("url", ""),
        "spec_pr_branch": spec_pr.get("branch", ""),
        "spec_pr_error": spec_pr.get("error", ""),
        "fallback_used": False,
        "exit_code": 0,
        **_actionable_counts(actionable, actionable_all),
        "deficit": deficit,
        "model": model,
        "effort": effort,
        "log_file": str(log_file),
    }
    if spec_pr["status"] == "failed":
        # Issues were filed, but the spec/analysis check-in failed: do
        # not stamp the cooldown (next run retries the check-in) and do
        # not report a false green.
        payload["status"] = "refill_completed_spec_pr_failed"
        return 1, payload
    _stamp_cooldown(state_file, now_fn)
    return 0, payload


def _codex_fallback_result(
    *,
    repo: str,
    deficit: int,
    epics: list[dict[str, Any]],
    actionable: list[dict[str, Any]],
    actionable_all: list[dict[str, Any]],
    cwd: Path,
    timeout_secs: int,
    log_file: Path,
    state_file: Path,
    agy_rc: int,
    agy_quota_remaining: int,
    codex_model: str,
    codex_effort: str,
    codex_sandbox: str,
    codex_runner: Callable[[list[str], Path, int, Path], int],
    run_command: RunCommand | None,
    now_fn: Callable[[], float],
) -> tuple[int, dict[str, Any]]:
    """Run the codex fallback after an agy failure/skip and build its payload."""
    codex_prompt = build_refill_prompt(repo, deficit, epics, len(actionable), runner="codex")
    codex_cmd = build_codex_command(
        codex_prompt,
        model=codex_model,
        reasoning_effort=codex_effort,
        sandbox=codex_sandbox,
    )
    codex_rc = codex_runner(codex_cmd, cwd, timeout_secs, log_file)
    spec_pr: dict[str, Any] = {"status": "skipped_refill_failed"}
    if codex_rc == 0:
        spec_pr = commit_and_open_spec_pr(
            cwd=cwd, repo=repo, runner="codex", now_fn=now_fn, run_command=run_command
        )
    payload: dict[str, Any] = {
        "status": "refill_completed" if codex_rc == 0 else "refill_failed",
        "runner": "codex",
        "spec_pr_status": spec_pr["status"],
        "spec_pr_url": spec_pr.get("url", ""),
        "spec_pr_branch": spec_pr.get("branch", ""),
        "spec_pr_error": spec_pr.get("error", ""),
        "fallback_used": True,
        "agy_exit_code": agy_rc,
        "agy_skipped_quota": agy_quota_remaining > 0,
        "exit_code": codex_rc,
        **_actionable_counts(actionable, actionable_all),
        "deficit": deficit,
        "model": codex_model or "codex-default",
        "effort": codex_effort,
        "log_file": str(log_file),
    }
    if codex_rc == 0 and spec_pr["status"] == "failed":
        payload["status"] = "refill_completed_spec_pr_failed"
        return 1, payload
    if codex_rc == 0:
        _stamp_cooldown(state_file, now_fn)
    return (0 if codex_rc == 0 else codex_rc), payload


def run_refill(
    *,
    repo: str,
    low_water: int,
    target: int,
    max_issues: int,
    cooldown_secs: int,
    state_dir: Path,
    worktree: Path,
    model: str,
    effort: str,
    timeout_secs: int,
    expected_gh_account: str,
    codex_model: str = DEFAULT_CODEX_MODEL,
    codex_effort: str = DEFAULT_CODEX_REASONING_EFFORT,
    codex_sandbox: str = DEFAULT_CODEX_SANDBOX,
    enable_codex_fallback: bool = True,
    dry_run: bool = False,
    force: bool = False,
    get_auth_output: Callable[[], str] | None = None,
    fetch_open_issues: Callable[[str], list[dict[str, Any]]] | None = None,
    invoke_agy: Callable[[list[str], Path, int, Path], int] | None = None,
    invoke_codex: Callable[[list[str], Path, int, Path], int] | None = None,
    run_command: RunCommand | None = None,
    now_fn: Callable[[], float] = time.time,
) -> tuple[int, dict[str, Any]]:
    """Evaluate low-water-mark, cooldown, and auth; run `agy` (with `codex` fallback) if needed."""
    if get_auth_output is None:
        get_auth_output = _default_auth_output

    auth_out = get_auth_output()
    if not verify_gh_active_account(auth_out, expected_gh_account):
        return 2, {
            "status": "auth_blocked",
            "expected_account": expected_gh_account,
        }

    state_file = state_dir / "night-refill.state"
    log_file = state_dir / "night-refill.log"

    if not force:
        in_cd, remaining = is_in_cooldown(state_file, cooldown_secs, now=now_fn())
        if in_cd:
            return 0, {
                "status": "skipped_cooldown",
                "remaining_secs": remaining,
            }

    if fetch_open_issues is None:
        fetch_open_issues = _default_fetch_open_issues

    issues = fetch_open_issues(repo)
    actionable, actionable_all, epics, deficit = _classify_open_issues(
        issues, low_water=low_water, target=target, max_issues=max_issues
    )

    if deficit <= 0:
        return 0, {
            "status": "above_low_water",
            **_actionable_counts(actionable, actionable_all),
            "low_water": low_water,
            "open_issues": len(issues),
        }

    prompt = build_refill_prompt(repo, deficit, epics, len(actionable), runner="agy")
    cmd = build_agy_command(prompt, model=model, effort=effort)
    cwd = _resolve_run_cwd(worktree)

    if dry_run:
        return 0, _dry_run_payload(
            deficit=deficit,
            epics=epics,
            actionable=actionable,
            actionable_all=actionable_all,
            low_water=low_water,
            target=target,
            cwd=cwd,
            cmd=cmd,
            enable_codex_fallback=enable_codex_fallback,
            codex_model=codex_model,
            codex_effort=codex_effort,
            codex_sandbox=codex_sandbox,
        )

    state_dir.mkdir(parents=True, exist_ok=True)

    agy_runner, codex_runner = _resolve_runners(
        invoke_agy, invoke_codex, deficit=deficit, now_fn=now_fn
    )
    agy_rc, agy_quota_remaining = _run_agy_with_quota(
        state_dir=state_dir,
        log_file=log_file,
        cmd=cmd,
        cwd=cwd,
        timeout_secs=timeout_secs,
        agy_runner=agy_runner,
        now_fn=now_fn,
    )
    if agy_rc == 0:
        return _agy_success_result(
            cwd=cwd,
            repo=repo,
            state_file=state_file,
            log_file=log_file,
            actionable=actionable,
            actionable_all=actionable_all,
            deficit=deficit,
            model=model,
            effort=effort,
            run_command=run_command,
            now_fn=now_fn,
        )

    if enable_codex_fallback:
        return _codex_fallback_result(
            repo=repo,
            deficit=deficit,
            epics=epics,
            actionable=actionable,
            actionable_all=actionable_all,
            cwd=cwd,
            timeout_secs=timeout_secs,
            log_file=log_file,
            state_file=state_file,
            agy_rc=agy_rc,
            agy_quota_remaining=agy_quota_remaining,
            codex_model=codex_model,
            codex_effort=codex_effort,
            codex_sandbox=codex_sandbox,
            codex_runner=codex_runner,
            run_command=run_command,
            now_fn=now_fn,
        )

    return agy_rc, {
        "status": "refill_failed",
        "runner": "agy",
        "spec_pr_status": "skipped_refill_failed",
        "fallback_used": False,
        "exit_code": agy_rc,
        **_actionable_counts(actionable, actionable_all),
        "deficit": deficit,
        "model": model,
        "effort": effort,
        "log_file": str(log_file),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Trigger agy OpenSpec backlog refill when actionable issues fall below low-water mark."
    )
    parser.add_argument("--repo", default=os.environ.get("NIGHT_REPO", DEFAULT_REPO))
    parser.add_argument("--low-water", type=int, default=_env_int("NIGHT_REFILL_LOW_WATER", DEFAULT_LOW_WATER))
    parser.add_argument("--target", type=int, default=_env_int("NIGHT_REFILL_TARGET", DEFAULT_TARGET))
    parser.add_argument("--max-issues", type=int, default=_env_int("NIGHT_REFILL_MAX_ISSUES", DEFAULT_MAX_ISSUES))
    parser.add_argument("--cooldown-secs", type=int, default=_env_int("NIGHT_REFILL_COOLDOWN_SECS", DEFAULT_COOLDOWN_SECS))
    parser.add_argument("--state-dir", type=Path, default=_default_state_dir())
    parser.add_argument("--worktree", type=Path, default=_default_worktree())
    parser.add_argument("--model", default=os.environ.get("NIGHT_REFILL_MODEL", DEFAULT_MODEL))
    parser.add_argument("--effort", default=os.environ.get("NIGHT_REFILL_EFFORT", DEFAULT_EFFORT))
    parser.add_argument("--codex-model", default=os.environ.get("NIGHT_REFILL_CODEX_MODEL", DEFAULT_CODEX_MODEL))
    parser.add_argument(
        "--codex-effort",
        default=os.environ.get("NIGHT_REFILL_CODEX_EFFORT", DEFAULT_CODEX_REASONING_EFFORT),
    )
    parser.add_argument(
        "--codex-sandbox",
        default=os.environ.get("NIGHT_REFILL_CODEX_SANDBOX", DEFAULT_CODEX_SANDBOX),
    )
    parser.add_argument("--no-codex-fallback", action="store_true")
    parser.add_argument("--timeout-secs", type=int, default=_env_int("NIGHT_REFILL_TIMEOUT_SECS", DEFAULT_TIMEOUT_SECS))
    parser.add_argument(
        "--expected-gh-account",
        default=os.environ.get("NIGHT_EXPECTED_GH_ACCOUNT", DEFAULT_EXPECTED_GH_ACCOUNT),
    )
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args(argv)

    rc, payload = run_refill(
        repo=args.repo,
        low_water=args.low_water,
        target=args.target,
        max_issues=args.max_issues,
        cooldown_secs=args.cooldown_secs,
        state_dir=args.state_dir,
        worktree=args.worktree,
        model=args.model,
        effort=args.effort,
        codex_model=args.codex_model,
        codex_effort=args.codex_effort,
        codex_sandbox=args.codex_sandbox,
        enable_codex_fallback=not args.no_codex_fallback,
        timeout_secs=args.timeout_secs,
        expected_gh_account=args.expected_gh_account,
        dry_run=args.dry_run,
        force=args.force,
    )
    print(json.dumps(payload, indent=2))
    return rc


if __name__ == "__main__":
    sys.exit(main())
