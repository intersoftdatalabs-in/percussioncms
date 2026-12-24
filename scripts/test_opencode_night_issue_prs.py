#!/usr/bin/env python3
"""Tests for opencode-night-issue-prs.py launcher.

Per spec 994 FR-009: every script in `scripts/` ships with a colocated
pytest module. Tests invoke the script via `subprocess.run([sys.executable,
str(script_path), ...])` per R4.

Run via:

    python3 -m pytest scripts/test_opencode_night_issue_prs.py -v

The script is non-mutating when invoked with `--dry-run`. Tests that
exercise the worktree-create path use `--no-worktree-create` against a
synthetic path so the script never touches git state.

## Behavioral Notes

- Tests do NOT create real worktrees or invoke `opencode` itself. The
  `opencode` binary is not required for the suite to pass.
- All filesystem work happens inside `tmp_path` (pytest fixture).
- Cross-platform: every path uses `pathlib.Path`. No hardcoded separators.
"""
from __future__ import annotations

import importlib.util
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPT_DIR = Path(__file__).resolve().parent
SCRIPT_PATH = SCRIPT_DIR / "opencode-night-issue-prs.py"


def _load_module():
    """Load the launcher as a module so we can unit-test its pure helpers."""
    spec = importlib.util.spec_from_file_location("opencode_night_issue_prs", SCRIPT_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_default_worktree_path_uses_home():
    mod = _load_module()
    path = mod.default_worktree_path()
    assert path == Path.home() / ".opencode" / "worktrees" / mod.REPO_SLUG / mod.COMPONENT
    assert path.is_absolute()


def test_resolve_worktree_precedence(tmp_path, monkeypatch):
    mod = _load_module()
    monkeypatch.delenv("NIGHT_WORKTREE_PATH", raising=False)

    args = type("Args", (), {"worktree": ""})()
    assert mod.resolve_worktree(args) == mod.default_worktree_path()

    monkeypatch.setenv("NIGHT_WORKTREE_PATH", str(tmp_path / "from-env"))
    assert mod.resolve_worktree(args) == tmp_path / "from-env"

    monkeypatch.delenv("NIGHT_WORKTREE_PATH", raising=False)
    args = type("Args", (), {"worktree": str(tmp_path / "from-flag")})()
    assert mod.resolve_worktree(args) == tmp_path / "from-flag"


def test_resolve_base_branch_precedence(monkeypatch):
    mod = _load_module()
    monkeypatch.delenv("NIGHT_BASE_BRANCH", raising=False)
    args = type("Args", (), {"base_branch": ""})()
    assert mod.resolve_base_branch(args) == mod.DEFAULT_BASE_BRANCH

    monkeypatch.setenv("NIGHT_BASE_BRANCH", "release/8.2.x")
    assert mod.resolve_base_branch(args) == "release/8.2.x"

    monkeypatch.delenv("NIGHT_BASE_BRANCH", raising=False)
    args = type("Args", (), {"base_branch": "feature/foo"})()
    assert mod.resolve_base_branch(args) == "feature/foo"


def test_resolve_report_path_precedence(tmp_path, monkeypatch):
    mod = _load_module()
    worktree = tmp_path / "wt"

    monkeypatch.delenv("NIGHT_REPORT_PATH", raising=False)
    args = type("Args", (), {"report_path": ""})()
    assert mod.resolve_report_path(args, worktree) == worktree / "scratch" / "night-report.md"

    monkeypatch.setenv("NIGHT_REPORT_PATH", str(tmp_path / "env-report.md"))
    assert mod.resolve_report_path(args, worktree) == tmp_path / "env-report.md"

    monkeypatch.delenv("NIGHT_REPORT_PATH", raising=False)
    args = type("Args", (), {"report_path": str(tmp_path / "flag-report.md")})()
    assert mod.resolve_report_path(args, worktree) == tmp_path / "flag-report.md"


def test_build_env_sets_all_night_vars(tmp_path, monkeypatch):
    mod = _load_module()
    monkeypatch.delenv("NIGHT_CODING_TOOL", raising=False)
    monkeypatch.delenv("NIGHT_OPERATOR", raising=False)
    monkeypatch.delenv("NIGHT_WORKTREE_PATH", raising=False)
    monkeypatch.delenv("NIGHT_BASE_BRANCH", raising=False)
    monkeypatch.delenv("NIGHT_REPORT_PATH", raising=False)

    worktree = tmp_path / "wt"
    args = type("Args", (), {"worktree": "", "base_branch": "main", "report_path": ""})()
    env = mod.build_env(args, worktree, "main", worktree / "scratch" / "night-report.md")

    assert env["NIGHT_WORKTREE_PATH"] == str(worktree)
    assert env["NIGHT_BASE_BRANCH"] == "main"
    assert env["NIGHT_REPORT_PATH"] == str(worktree / "scratch" / "night-report.md")
    assert env["NIGHT_OPERATOR"] == "opencode"
    assert env["NIGHT_CODING_TOOL"] == "OpenCode"
    # Regression: PWD must match the worktree so opencode's bash tool resolves
    # relative paths from the worktree, not from wherever the launcher ran.
    assert env["PWD"] == str(worktree), f"PWD not synced with worktree; got {env.get('PWD')!r}"


def test_build_env_preserves_caller_night_coding_tool(tmp_path, monkeypatch):
    mod = _load_module()
    monkeypatch.setenv("NIGHT_CODING_TOOL", "OpenCode Custom Build")
    args = type("Args", (), {"worktree": "", "base_branch": "main", "report_path": ""})()
    env = mod.build_env(args, tmp_path / "wt", "main", tmp_path / "report.md")
    assert env["NIGHT_CODING_TOOL"] == "OpenCode Custom Build"


def test_build_env_sets_opencode_config_content_by_default(tmp_path, monkeypatch):
    mod = _load_module()
    monkeypatch.delenv("OPENCODE_CONFIG_CONTENT", raising=False)
    args = type("Args", (), {"worktree": "", "base_branch": "main", "report_path": "", "keep_mcp": False})()
    env = mod.build_env(args, tmp_path / "wt", "main", tmp_path / "report.md")
    cfg = json.loads(env["OPENCODE_CONFIG_CONTENT"])
    assert cfg["compaction"]["background"] is True


def test_build_env_respects_keep_mcp_and_existing_config_content(tmp_path, monkeypatch):
    mod = _load_module()
    monkeypatch.delenv("OPENCODE_CONFIG_CONTENT", raising=False)
    args = type("Args", (), {"worktree": "", "base_branch": "main", "report_path": "", "keep_mcp": True})()
    env = mod.build_env(args, tmp_path / "wt", "main", tmp_path / "report.md")
    assert "OPENCODE_CONFIG_CONTENT" not in env

    monkeypatch.setenv("OPENCODE_CONFIG_CONTENT", '{"custom": true}')
    args2 = type("Args", (), {"worktree": "", "base_branch": "main", "report_path": "", "keep_mcp": False})()
    env2 = mod.build_env(args2, tmp_path / "wt", "main", tmp_path / "report.md")
    assert env2["OPENCODE_CONFIG_CONTENT"] == '{"custom": true}'


def test_build_opencode_command_minimal():
    mod = _load_module()
    args = type("Args", (), {"model": "", "prompt": "", "command": "night-issue-prs", "max_issues": 3, "base_branch": "main", "max_prs": 6, "include_pr_followup": True})()
    cmd = mod.build_opencode_command(args)
    assert cmd[:6] == ["opencode", "--standalone", "run", "--auto", "--agent", "night-worker"]
    assert "--command" not in cmd, "V2 opencode run has no --command flag; the template is inlined"
    message = cmd[-1]
    assert "$ARGUMENTS" not in message, "the launcher must substitute $ARGUMENTS before invoking opencode"
    assert '"max_issues": 3' in message
    assert '"base_branch": "main"' in message
    assert '"max_prs": 6' in message
    assert '"include_pr_followup": true' in message


def test_build_opencode_command_with_model_and_prompt():
    mod = _load_module()
    args = type("Args", (), {"model": "anthropic/claude-sonnet-4-6", "prompt": "do the thing"})()
    cmd = mod.build_opencode_command(args)
    assert "--standalone" in cmd
    assert "--model" in cmd and "anthropic/claude-sonnet-4-6" in cmd
    # Prompt is a positional argument on `opencode run`, NOT a `--prompt` flag.
    # `--prompt` is a top-level opencode option that `run` does not consume.
    assert cmd[-1] == "do the thing"
    assert "--prompt" not in cmd


def test_build_opencode_command_prompt_is_positional():
    mod = _load_module()
    args = type("Args", (), {"model": "", "prompt": "hello world"})()
    cmd = mod.build_opencode_command(args)
    assert cmd[-1] == "hello world", f"prompt should be the last positional arg, got: {cmd}"


def test_minus_v_shortcut_sets_debug_log_level():
    mod = _load_module()
    args = mod.parse_args(["-v"])
    assert args.log_level == "DEBUG"


def test_minus_v_overrides_explicit_log_level():
    mod = _load_module()
    args = mod.parse_args(["--log-level", "WARNING", "-v"])
    assert args.log_level == "DEBUG", "last flag wins; -v should override --log-level WARNING"


def test_build_opencode_command_model_only_skips_prompt_when_empty():
    mod = _load_module()
    args = type("Args", (), {"model": "openai/gpt-5", "prompt": "", "command": "night-issue-prs", "max_issues": 1, "base_branch": "main", "max_prs": 6, "include_pr_followup": False})()
    cmd = mod.build_opencode_command(args)
    assert "--prompt" not in cmd
    assert "openai/gpt-5" in cmd
    assert "--command" not in cmd
    assert cmd[-1].startswith("You are the **host**"), "template body should be the message positional"
    assert '"include_pr_followup": false' in cmd[-1]


def test_build_opencode_command_prompt_override_uses_agent():
    """When --prompt is supplied, --agent is explicit because the command's
    frontmatter is not in play."""
    mod = _load_module()
    args = type("Args", (), {"model": "", "prompt": "custom"})()
    cmd = mod.build_opencode_command(args)
    assert "--command" not in cmd
    assert "--agent" in cmd and mod.AGENT_NAME in cmd
    assert cmd[-1] == "custom"


def test_strip_frontmatter_removes_yaml_block():
    mod = _load_module()
    text = "---\ndescription: x\nagent: y\n---\n\nBody line\n"
    assert mod.strip_frontmatter(text) == "Body line\n"


def test_strip_frontmatter_is_noop_without_block():
    mod = _load_module()
    text = "Body only\n"
    assert mod.strip_frontmatter(text) == text


def test_strip_frontmatter_normalizes_crlf():
    mod = _load_module()
    text = "---\r\ndescription: x\r\n---\r\n\r\nBody line\r\n"
    assert mod.strip_frontmatter(text) == "Body line\n"


def test_load_command_template_strips_frontmatter(tmp_path):
    mod = _load_module()
    commands = tmp_path / ".opencode" / "commands"
    commands.mkdir(parents=True)
    (commands / "night-issue-prs.md").write_text(
        "---\ndescription: test\nagent: night-worker\n---\n\nHost body with $ARGUMENTS.\n",
        encoding="utf-8",
    )
    body = mod.load_command_template("night-issue-prs", tmp_path)
    assert body == "Host body with $ARGUMENTS.\n"


def test_load_command_template_missing_raises(tmp_path):
    mod = _load_module()
    with pytest.raises(mod.LauncherError, match="command template not found"):
        mod.load_command_template("does-not-exist", tmp_path)


def test_load_command_template_requires_arguments_placeholder(tmp_path):
    mod = _load_module()
    commands = tmp_path / ".opencode" / "commands"
    commands.mkdir(parents=True)
    (commands / "night-issue-prs.md").write_text("---\ndescription: x\n---\n\nNo placeholder.\n", encoding="utf-8")
    with pytest.raises(mod.LauncherError, match=r"\$ARGUMENTS"):
        mod.load_command_template("night-issue-prs", tmp_path)


def payload_from_prompt(prompt: str) -> dict:
    """Extract the JSON payload that `build_workflow_prompt` substituted."""
    return json.loads(prompt[len("Args: "):].strip())


def test_build_workflow_prompt_substitutes_json(tmp_path):
    mod = _load_module()
    commands = tmp_path / ".opencode" / "commands"
    commands.mkdir(parents=True)
    (commands / "night-issue-prs.md").write_text(
        "---\ndescription: test\n---\n\nArgs: $ARGUMENTS\n", encoding="utf-8"
    )
    args = type("Args", (), {
        "command": "night-issue-prs",
        "max_issues": 2,
        "base_branch": "main",
        "max_prs": 1,
        "include_pr_followup": False,
    })()
    prompt = mod.build_workflow_prompt(args, tmp_path)
    assert prompt.startswith("Args: {")
    assert payload_from_prompt(prompt) == {
        "max_issues": 2,
        "base_branch": "main",
        "max_prs": 1,
        "max_parallel_work": 2,
        "include_pr_followup": False,
        "low_priority_quota_pct": 20,
        "min_debt_slots": 0,
        "max_erlang_residuals": 100,
        "labels": "",
    }


def test_build_workflow_args_serializes_to_json():
    """The JSON payload must include all four knobs the agent reads from $ARGUMENTS."""
    mod = _load_module()
    args = type("Args", (), {
        "max_issues": 5,
        "base_branch": "release/8.2.x",
        "max_prs": 4,
        "include_pr_followup": True,
    })()
    payload = json.loads(mod.build_workflow_args(args))
    assert payload == {
        "max_issues": 5,
        "base_branch": "release/8.2.x",
        "max_prs": 4,
        "max_parallel_work": 2,
        "include_pr_followup": True,
        "low_priority_quota_pct": 20,
        "min_debt_slots": 0,
        "max_erlang_residuals": 100,
        "labels": "",
    }


def test_build_workflow_args_handles_false_pr_followup():
    mod = _load_module()
    args = type("Args", (), {
        "max_issues": 1,
        "base_branch": "main",
        "max_prs": 6,
        "include_pr_followup": False,
    })()
    payload = json.loads(mod.build_workflow_args(args))
    assert payload["include_pr_followup"] is False


def test_worktree_exists_false_for_plain_directory(tmp_path):
    """A directory with no `.git` is not a worktree."""
    mod = _load_module()
    plain = tmp_path / "plain"
    plain.mkdir()
    assert not mod.worktree_exists(plain)


def test_worktree_exists_true_for_real_worktree(tmp_path):
    """Create a synthetic git worktree and confirm `worktree_exists` returns True."""
    mod = _load_module()
    main = tmp_path / "main"
    main.mkdir()
    subprocess.run(["git", "init", "--bare", str(main / "origin.git")], check=True, shell=False, timeout=30)
    seed = tmp_path / "seed"
    seed.mkdir()
    subprocess.run(["git", "clone", str(main / "origin.git"), str(seed)], check=True, shell=False, timeout=30)
    subprocess.run(["git", "-C", str(seed), "config", "user.email", "ci@example.com"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "config", "user.name", "ci"], check=True, shell=False, timeout=10)
    (seed / "README.md").write_text("hi")
    subprocess.run(["git", "-C", str(seed), "add", "README.md"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "commit", "-m", "init"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "branch", "-M", "main"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "push", "origin", "main"], check=True, shell=False, timeout=30)

    wt = tmp_path / "wt"
    subprocess.run(
        ["git", "-C", str(seed), "worktree", "add", str(wt), "-b", "night-issue-prs-main"],
        check=True,
        shell=False,
        timeout=60,
    )

    # The worktree's inner .git is a FILE, not a directory.
    assert (wt / ".git").is_file()
    assert not (wt / ".git").is_dir()
    assert mod.worktree_exists(wt)


def test_ensure_worktree_no_ops_when_worktree_exists(tmp_path):
    """Regression: Erlang Issue 1. The launcher must NOT call git worktree add
    on a second consecutive run when the worktree already exists."""
    mod = _load_module()
    main = tmp_path / "main"
    main.mkdir()
    subprocess.run(["git", "init", "--bare", str(main / "origin.git")], check=True, shell=False, timeout=30)
    seed = tmp_path / "seed"
    seed.mkdir()
    subprocess.run(["git", "clone", str(main / "origin.git"), str(seed)], check=True, shell=False, timeout=30)
    subprocess.run(["git", "-C", str(seed), "config", "user.email", "ci@example.com"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "config", "user.name", "ci"], check=True, shell=False, timeout=10)
    (seed / "README.md").write_text("hi")
    subprocess.run(["git", "-C", str(seed), "add", "README.md"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "commit", "-m", "init"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "branch", "-M", "main"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "push", "origin", "main"], check=True, shell=False, timeout=30)

    wt = tmp_path / "wt"
    subprocess.run(
        ["git", "-C", str(seed), "worktree", "add", str(wt), "-b", "night-issue-prs-main"],
        check=True,
        shell=False,
        timeout=60,
    )

    # Pre-condition: worktree is registered and exists.
    assert mod.worktree_exists(wt)

    # Second call must hard-reset the worktree to origin/main and not crash.
    mod.ensure_worktree(wt, "main", seed)
    assert mod.worktree_exists(wt)
    head_after = subprocess.run(
        ["git", "-C", str(wt), "rev-parse", "HEAD"],
        check=True, shell=False, timeout=10, capture_output=True, text=True,
    ).stdout.strip()
    head_origin = subprocess.run(
        ["git", "-C", str(seed), "rev-parse", "origin/main"],
        check=True, shell=False, timeout=10, capture_output=True, text=True,
    ).stdout.strip()
    assert head_after == head_origin, "ensure_worktree must reset worktree HEAD to origin/main"


def test_ensure_worktree_resets_to_new_origin_commit(tmp_path):
    """The worktree must follow origin/main across runs: push a 2nd commit
    after the worktree exists, then ensure_worktree must move HEAD to it."""
    mod = _load_module()
    main = tmp_path / "main"
    main.mkdir()
    subprocess.run(["git", "init", "--bare", str(main / "origin.git")], check=True, shell=False, timeout=30)
    seed = tmp_path / "seed"
    seed.mkdir()
    subprocess.run(["git", "clone", str(main / "origin.git"), str(seed)], check=True, shell=False, timeout=30)
    subprocess.run(["git", "-C", str(seed), "config", "user.email", "ci@example.com"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "config", "user.name", "ci"], check=True, shell=False, timeout=10)
    (seed / "README.md").write_text("v1")
    subprocess.run(["git", "-C", str(seed), "add", "README.md"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "commit", "-m", "v1"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "branch", "-M", "main"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "push", "origin", "main"], check=True, shell=False, timeout=30)

    wt = tmp_path / "wt"
    subprocess.run(
        ["git", "-C", str(seed), "worktree", "add", str(wt), "-b", "night-issue-prs-main"],
        check=True, shell=False, timeout=60,
    )

    head_v1 = subprocess.run(["git", "-C", str(wt), "rev-parse", "HEAD"], check=True, shell=False, timeout=10, capture_output=True, text=True).stdout.strip()
    assert (wt / "README.md").read_text() == "v1"

    # Push a new commit to origin/main while the worktree sits idle.
    subprocess.run(["git", "-C", str(seed), "fetch", "origin"], check=True, shell=False, timeout=30)
    (seed / "README.md").write_text("v2")
    subprocess.run(["git", "-C", str(seed), "add", "README.md"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "commit", "-m", "v2"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "branch", "-M", "main"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "push", "origin", "main"], check=True, shell=False, timeout=30)
    head_v2 = subprocess.run(["git", "-C", str(seed), "rev-parse", "origin/main"], check=True, shell=False, timeout=10, capture_output=True, text=True).stdout.strip()
    assert head_v1 != head_v2

    # ensure_worktree must move the worktree HEAD to head_v2.
    mod.ensure_worktree(wt, "main", seed)
    head_after = subprocess.run(["git", "-C", str(wt), "rev-parse", "HEAD"], check=True, shell=False, timeout=10, capture_output=True, text=True).stdout.strip()
    assert head_after == head_v2, f"expected {head_v2}, got {head_after}"
    assert (wt / "README.md").read_text() == "v2"


def test_ensure_worktree_sync_from_local_skips_fetch(monkeypatch, tmp_path):
    """When sync_from_local=True, no `git fetch` subprocess is invoked."""
    mod = _load_module()
    calls: list[list[str]] = []
    real_run = subprocess.run

    def fake_run(cmd, *args, **kwargs):
        calls.append(list(cmd))
        # Pretend the worktree exists so we go down the sync branch.
        if cmd[:2] == ["git", "checkout"]:
            return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")
        return real_run(cmd, *args, **kwargs)

    monkeypatch.setattr(subprocess, "run", fake_run)
    wt = tmp_path / "wt"
    wt.mkdir()
    (wt / ".git").write_text(f"gitdir: {tmp_path / 'fake-gitdir'}")
    mod.ensure_worktree(wt, "main", tmp_path, sync_from_local=True)

    fetch_calls = [c for c in calls if c[:2] == ["git", "fetch"]]
    assert fetch_calls == [], f"sync_from_local must skip fetch, but saw: {fetch_calls}"
    checkout_calls = [c for c in calls if c[:2] == ["git", "checkout"]]
    assert checkout_calls, "expected a checkout -B call"
    assert checkout_calls[0][-1] == "main", f"sync_from_local must sync to local main, got {checkout_calls[0]}"


def test_sync_from_local_cli_flag(monkeypatch):
    mod = _load_module()
    args = mod.parse_args(["--sync-from-local"])
    assert args.sync_from_local is True
    args = mod.parse_args([])
    assert args.sync_from_local is False


def test_dry_run_does_not_create_directories(tmp_path, monkeypatch):
    """Regression: --dry-run must NOT touch the filesystem."""
    mod = _load_module()
    monkeypatch.delenv("NIGHT_WORKTREE_PATH", raising=False)
    monkeypatch.delenv("NIGHT_BASE_BRANCH", raising=False)
    monkeypatch.delenv("NIGHT_REPORT_PATH", raising=False)

    absent_wt = tmp_path / "does-not-exist-yet"
    assert not absent_wt.exists()

    args = mod.parse_args([
        "--worktree", str(absent_wt),
        "--dry-run",
        "--log-level", "INFO",
    ])
    rc = mod.main.__wrapped__ if hasattr(mod.main, "__wrapped__") else mod.main
    # Direct call to main is awkward because it uses sys.argv; we go through subprocess instead.
    completed = subprocess.run(
        [sys.executable, str(SCRIPT_PATH),
         "--worktree", str(absent_wt),
         "--dry-run",
         "--log-level", "WARNING"],
        shell=False,
        check=False,
        timeout=15,
        capture_output=True,
        text=True,
        cwd=str(tmp_path),
        env={**os.environ, "NIGHT_BASE_BRANCH": "main"},
    )
    assert completed.returncode == 0, completed.stderr
    # Worktree directory must NOT have been created.
    assert not absent_wt.exists()
    # scratch/ parent must NOT have been created either.
    assert not (absent_wt / "scratch").exists()


def test_dry_run_inlines_command_template(tmp_path):
    """End-to-end: --dry-run must read the real command template, inline it, and
    never print the full body (only its size)."""
    absent_wt = tmp_path / "dry-run-wt"
    completed = subprocess.run(
        [sys.executable, str(SCRIPT_PATH),
         "--worktree", str(absent_wt),
         "--dry-run",
         "--log-level", "INFO"],
        shell=False,
        check=False,
        timeout=15,
        capture_output=True,
        text=True,
        cwd=str(tmp_path),
        env={**os.environ, "NIGHT_BASE_BRANCH": "main"},
    )
    assert completed.returncode == 0, completed.stderr
    assert "--standalone" in completed.stderr
    assert "--agent night-worker" in completed.stderr
    assert "<message:" in completed.stderr, "dry-run should summarize the message, not print it"
    assert "$ARGUMENTS" not in completed.stderr
    assert not absent_wt.exists()


def test_dry_run_missing_template_fails_cleanly(tmp_path):
    completed = subprocess.run(
        [sys.executable, str(SCRIPT_PATH),
         "--worktree", str(tmp_path / "wt"),
         "--dry-run",
         "--command", "no-such-command",
         "--log-level", "WARNING"],
        shell=False,
        check=False,
        timeout=15,
        capture_output=True,
        text=True,
        cwd=str(tmp_path),
        env={**os.environ, "NIGHT_BASE_BRANCH": "main"},
    )
    assert completed.returncode == 2
    assert "command template not found" in completed.stderr


def test_script_help_works():
    """Smoke: the script's --help should exit 0 with usage text on stderr."""
    completed = subprocess.run(
        [sys.executable, str(SCRIPT_PATH), "--help"],
        shell=False,
        check=False,
        timeout=10,
        capture_output=True,
        text=True,
    )
    assert completed.returncode == 0
    assert "Launch the opencode night-issue-prs workflow" in completed.stdout


def test_no_worktree_create_fails_when_missing(tmp_path, monkeypatch):
    """--no-worktree-create should exit non-zero when the worktree is absent."""
    mod = _load_module()
    monkeypatch.delenv("NIGHT_WORKTREE_PATH", raising=False)
    monkeypatch.delenv("NIGHT_BASE_BRANCH", raising=False)
    monkeypatch.delenv("NIGHT_REPORT_PATH", raising=False)

    absent_wt = tmp_path / "never-created"
    completed = subprocess.run(
        [sys.executable, str(SCRIPT_PATH),
         "--worktree", str(absent_wt),
         "--no-worktree-create",
         "--no-gh-auth-switch",
         "--log-level", "WARNING"],
        shell=False,
        check=False,
        timeout=15,
        capture_output=True,
        text=True,
        cwd=str(tmp_path),
        env={**os.environ, "NIGHT_BASE_BRANCH": "main"},
    )
    assert completed.returncode == 2
    assert b"worktree missing" in completed.stderr.encode() or b"worktree missing" in completed.stdout.encode()


def _seed_repo(tmp_path: Path, name: str = "seed") -> Path:
    """Create a synthetic origin + clone pair; return the clone path."""
    main = tmp_path / "main"
    main.mkdir(exist_ok=True)
    subprocess.run(["git", "init", "--bare", str(main / "origin.git")], check=True, shell=False, timeout=30)
    seed = tmp_path / name
    seed.mkdir(exist_ok=True)
    subprocess.run(["git", "clone", str(main / "origin.git"), str(seed)], check=True, shell=False, timeout=30)
    subprocess.run(["git", "-C", str(seed), "config", "user.email", "ci@example.com"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "config", "user.name", "ci"], check=True, shell=False, timeout=10)
    (seed / "README.md").write_text("hi")
    subprocess.run(["git", "-C", str(seed), "add", "README.md"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "commit", "-m", "init"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "branch", "-M", "main"], check=True, shell=False, timeout=10)
    subprocess.run(["git", "-C", str(seed), "push", "origin", "main"], check=True, shell=False, timeout=30)
    return seed


def test_ensure_worktree_propagates_agents_local_on_add(tmp_path):
    """Fresh worktree add must copy root AGENTS.local.md (git skips it)."""
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    (seed / "AGENTS.local.md").write_text("# operator overrides\n")
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)
    assert (wt / "AGENTS.local.md").read_text() == "# operator overrides\n"


def test_ensure_worktree_refreshes_agents_local_on_reset(tmp_path):
    """Existing worktrees get a fresh copy on every sync (stale overwritten)."""
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    (seed / "AGENTS.local.md").write_text("v1\n")
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)
    assert (wt / "AGENTS.local.md").read_text() == "v1\n"
    (seed / "AGENTS.local.md").write_text("v2\n")
    (wt / "AGENTS.local.md").write_text("stale\n")
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)
    assert (wt / "AGENTS.local.md").read_text() == "v2\n"


def test_ensure_worktree_missing_agents_local_is_noop(tmp_path):
    """No source file: no copy, no error, worktree still synced."""
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)
    assert not (wt / "AGENTS.local.md").exists()
    assert mod.worktree_exists(wt)


def test_ensure_worktree_propagates_nested_agents_local(tmp_path):
    """Fresh worktree add must also copy nested module AGENTS.local.md."""
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    (seed / "AGENTS.local.md").write_text("# root\n")
    nested = seed / "modules" / "webui"
    nested.mkdir(parents=True)
    (nested / "AGENTS.local.md").write_text("# module\n")
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)
    assert (wt / "AGENTS.local.md").read_text() == "# root\n"
    assert (wt / "modules" / "webui" / "AGENTS.local.md").read_text() == "# module\n"


def test_ensure_worktree_returns_to_sync_branch(tmp_path):
    """Regression (disk-fill incident): a prior run may leave the dedicated
    worktree on a feature branch. ensure_worktree must switch it back to the
    sync branch at the sync ref — a bare `git reset --hard` would instead
    move the feature branch pointer."""
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)

    # Simulate a Work agent that branched inside the dedicated worktree.
    subprocess.run(
        ["git", "-C", str(wt), "checkout", "-b", "fix/issue-9999-leftover"],
        check=True, shell=False, timeout=10,
    )
    branch_before = subprocess.run(
        ["git", "-C", str(wt), "rev-parse", "--abbrev-ref", "HEAD"],
        check=True, shell=False, timeout=10, capture_output=True, text=True,
    ).stdout.strip()
    assert branch_before == "fix/issue-9999-leftover"

    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)

    branch_after = subprocess.run(
        ["git", "-C", str(wt), "rev-parse", "--abbrev-ref", "HEAD"],
        check=True, shell=False, timeout=10, capture_output=True, text=True,
    ).stdout.strip()
    assert branch_after == mod.COMPONENT, "worktree must be back on the sync branch"
    head_after = subprocess.run(
        ["git", "-C", str(wt), "rev-parse", "HEAD"],
        check=True, shell=False, timeout=10, capture_output=True, text=True,
    ).stdout.strip()
    head_main = subprocess.run(
        ["git", "-C", str(seed), "rev-parse", "main"],
        check=True, shell=False, timeout=10, capture_output=True, text=True,
    ).stdout.strip()
    assert head_after == head_main
    # The leftover feature branch itself is untouched (no work destroyed).
    assert subprocess.run(
        ["git", "-C", str(seed), "rev-parse", "--verify", "fix/issue-9999-leftover"],
        shell=False, timeout=10, capture_output=True,
    ).returncode == 0


def test_ensure_worktree_stashes_dirty_state(tmp_path):
    """Uncommitted work is stashed (labeled), never discarded and never
    carried onto the sync branch."""
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)

    subprocess.run(
        ["git", "-C", str(wt), "checkout", "-b", "fix/issue-9999-leftover"],
        check=True, shell=False, timeout=10,
    )
    (wt / "DIRTY.txt").write_text("uncommitted work\n")
    subprocess.run(["git", "-C", str(wt), "add", "DIRTY.txt"], check=True, shell=False, timeout=10)

    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)

    branch_after = subprocess.run(
        ["git", "-C", str(wt), "rev-parse", "--abbrev-ref", "HEAD"],
        check=True, shell=False, timeout=10, capture_output=True, text=True,
    ).stdout.strip()
    assert branch_after == mod.COMPONENT
    assert not (wt / "DIRTY.txt").exists(), "dirty file must not ride onto the sync branch"
    stash_list = subprocess.run(
        ["git", "-C", str(wt), "stash", "list"],
        check=True, shell=False, timeout=10, capture_output=True, text=True,
    ).stdout
    assert "night-issue-prs auto-stash" in stash_list, "dirty state must be preserved in the stash"


def test_cleanup_flags_default_on():
    mod = _load_module()
    args = mod.parse_args([])
    assert args.cleanup is True
    assert args.cleanup_include_no_pr is False


def test_no_cleanup_disables():
    mod = _load_module()
    args = mod.parse_args(["--no-cleanup"])
    assert args.cleanup is False


def test_run_worktree_cleanup_invokes_prune_script(tmp_path, monkeypatch):
    """run_worktree_cleanup must call the prune script with --apply and
    never raise, even when the script exits non-zero."""
    mod = _load_module()
    calls: list[list[str]] = []

    class _Completed:
        returncode = 1
        stdout = ""
        stderr = "boom"

    def _fake_run(cmd, **kwargs):
        calls.append(list(cmd))
        return _Completed()

    monkeypatch.setattr(mod.subprocess, "run", _fake_run)
    # Must not raise despite the non-zero exit. Use the real repo root so
    # the prune script resolves; subprocess is faked so nothing executes.
    mod.run_worktree_cleanup(SCRIPT_DIR.parent, include_no_pr=False)
    assert len(calls) == 1
    cmd = calls[0]
    assert cmd[0] == sys.executable
    assert cmd[1].endswith("prune-stale-worktrees.py")
    assert "--apply" in cmd
    assert "--force" in cmd
    assert "--delete-local-branches" in cmd
    assert "--include-no-pr" not in cmd


def test_run_worktree_cleanup_include_no_pr_flag(tmp_path, monkeypatch):
    mod = _load_module()
    calls: list[list[str]] = []

    class _Completed:
        returncode = 0
        stdout = "Keep: 1 Remove: 0"
        stderr = ""

    def _fake_run(cmd, **kwargs):
        calls.append(list(cmd))
        return _Completed()

    monkeypatch.setattr(mod.subprocess, "run", _fake_run)
    mod.run_worktree_cleanup(SCRIPT_DIR.parent, include_no_pr=True)
    assert "--include-no-pr" in calls[0]


def test_run_worktree_cleanup_missing_script_is_noop(tmp_path):
    """No prune script present: log and return, never raise."""
    mod = _load_module()
    mod.run_worktree_cleanup(tmp_path / "does-not-exist", include_no_pr=False)


# --- GitHub account pre-flight (launcher switch, 2026-12-23) ----------------


def _gh_status_output(active: str) -> str:
    blocks = []
    for acct in ("natechadwick", "natechadwick-intsof"):
        flag = "true" if acct == active else "false"
        blocks.append(
            "github.com\n"
            f"  ✓ Logged in to github.com account {acct} (keyring)\n"
            f"  - Active account: {flag}\n"
            "  - Token: ghp_************************************\n"
        )
    return "\n".join(blocks)


def _fake_gh_run(calls: list, status_outputs: list, switch_rc: int = 0, status_rc: int = 0):
    state = {"status_calls": 0}

    class _Completed:
        stdout = ""
        stderr = ""
        returncode = 0

    def fake_run(cmd, **kwargs):
        # Lock the no-shell / captured-output contract: future edits must
        # not regress to shell=True or inherited (loggable) stdio.
        assert kwargs.get("shell") is False
        assert kwargs.get("capture_output") is True
        assert kwargs.get("encoding") == "utf-8"
        calls.append(list(cmd))
        completed = _Completed()
        if list(cmd[1:3]) == ["auth", "status"]:
            idx = min(state["status_calls"], len(status_outputs) - 1)
            state["status_calls"] += 1
            completed.returncode = status_rc
            completed.stderr = status_outputs[idx]
        elif list(cmd[1:3]) == ["auth", "switch"]:
            completed.returncode = switch_rc
            completed.stdout = "✓ Switched to account natechadwick-intsof\n"
        return completed

    return fake_run


def test_parse_active_gh_account_picks_active_block():
    mod = _load_module()
    assert mod.parse_active_gh_account(_gh_status_output("natechadwick")) == "natechadwick"
    assert mod.parse_active_gh_account(_gh_status_output("natechadwick-intsof")) == "natechadwick-intsof"
    assert mod.parse_active_gh_account("") is None
    assert mod.parse_active_gh_account("no accounts here\n") is None


def test_resolve_gh_account_precedence(monkeypatch):
    mod = _load_module()
    monkeypatch.delenv("NIGHT_GH_ACCOUNT", raising=False)
    monkeypatch.delenv("NIGHT_EXPECTED_GH_ACCOUNT", raising=False)
    args = type("Args", (), {"gh_account": ""})()
    assert mod.resolve_gh_account(args) == mod.DEFAULT_GH_ACCOUNT
    # Whitespace-only env is treated as unset, never as a target account.
    monkeypatch.setenv("NIGHT_GH_ACCOUNT", "   ")
    assert mod.resolve_gh_account(args) == mod.DEFAULT_GH_ACCOUNT
    monkeypatch.setenv("NIGHT_GH_ACCOUNT", "env-acct")
    assert mod.resolve_gh_account(args) == "env-acct"
    monkeypatch.delenv("NIGHT_GH_ACCOUNT", raising=False)
    monkeypatch.setenv("NIGHT_EXPECTED_GH_ACCOUNT", "refill-acct")
    assert mod.resolve_gh_account(args) == "refill-acct"
    args = type("Args", (), {"gh_account": "flag-acct"})()
    assert mod.resolve_gh_account(args) == "flag-acct"


def test_gh_auth_switch_flags_default_on():
    mod = _load_module()
    args = mod.parse_args([])
    assert args.gh_auth_switch is True
    assert args.ensure_gh_account_only is False
    assert mod.parse_args(["--no-gh-auth-switch"]).gh_auth_switch is False
    assert mod.parse_args(["--ensure-gh-account-only"]).ensure_gh_account_only is True


def test_ensure_gh_account_already_active_never_switches(monkeypatch):
    mod = _load_module()
    calls: list = []
    monkeypatch.setattr(mod.shutil, "which", lambda _: "gh")
    monkeypatch.setattr(
        mod.subprocess, "run",
        _fake_gh_run(calls, [_gh_status_output("natechadwick-intsof")]),
    )
    assert mod.ensure_gh_account("natechadwick-intsof") is True
    assert calls == [["gh", "auth", "status", "--no-refresh", "--hostname", "github.com"]]


def test_resolve_gh_host_precedence(monkeypatch):
    mod = _load_module()
    monkeypatch.delenv("NIGHT_GH_HOST", raising=False)
    args = type("Args", (), {"gh_host": ""})()
    assert mod.resolve_gh_host(args) == mod.DEFAULT_GH_HOST
    monkeypatch.setenv("NIGHT_GH_HOST", "ghe.example.com")
    assert mod.resolve_gh_host(args) == "ghe.example.com"
    args = type("Args", (), {"gh_host": "flag.example.com"})()
    assert mod.resolve_gh_host(args) == "flag.example.com"


def test_ensure_gh_account_custom_host_scopes_every_call(monkeypatch):
    mod = _load_module()
    calls: list = []
    monkeypatch.setattr(mod.shutil, "which", lambda _: "gh")
    monkeypatch.setattr(
        mod.subprocess, "run",
        _fake_gh_run(calls, [
            _gh_status_output("natechadwick"),
            _gh_status_output("natechadwick-intsof"),
        ]),
    )
    assert mod.ensure_gh_account("natechadwick-intsof", host="ghe.example.com") is True
    assert calls
    for cmd in calls:
        assert "--hostname" in cmd
        assert "ghe.example.com" in cmd


def test_parse_active_gh_account_two_host_first_active_wins():
    """Parser is generic single-host text logic (first active block wins);
    production calls are --hostname-scoped so mixed-host output never
    reaches it. This pins the scoped-call requirement's rationale."""
    mod = _load_module()
    text = (
        "ghe.example.com\n"
        "  ✓ Logged in to ghe.example.com account ent-acct (keyring)\n"
        "  - Active account: true\n"
        "github.com\n"
        "  ✓ Logged in to github.com account natechadwick-intsof (keyring)\n"
        "  - Active account: true\n"
    )
    assert mod.parse_active_gh_account(text) == "ent-acct"


def test_ensure_gh_account_switches_once_when_wrong(monkeypatch):
    mod = _load_module()
    calls: list = []
    monkeypatch.setattr(mod.shutil, "which", lambda _: "gh")
    monkeypatch.setattr(
        mod.subprocess, "run",
        _fake_gh_run(calls, [
            _gh_status_output("natechadwick"),
            _gh_status_output("natechadwick-intsof"),
        ]),
    )
    assert mod.ensure_gh_account("natechadwick-intsof") is True
    assert ["gh", "auth", "switch", "--hostname", "github.com", "-u", "natechadwick-intsof"] in calls
    assert len(calls) == 3


def test_ensure_gh_account_switch_failure_returns_false(monkeypatch):
    mod = _load_module()
    calls: list = []
    monkeypatch.setattr(mod.shutil, "which", lambda _: "gh")
    monkeypatch.setattr(
        mod.subprocess, "run",
        _fake_gh_run(calls, [_gh_status_output("natechadwick")], switch_rc=1),
    )
    assert mod.ensure_gh_account("natechadwick-intsof") is False


def test_ensure_gh_account_status_rc1_still_parses_active(monkeypatch):
    """gh auth status exits 1 when ANY account is unhealthy, yet still
    prints blocks. Identity must be parsed regardless of that exit code."""
    mod = _load_module()
    calls: list = []
    monkeypatch.setattr(mod.shutil, "which", lambda _: "gh")
    monkeypatch.setattr(
        mod.subprocess, "run",
        _fake_gh_run(calls, [_gh_status_output("natechadwick-intsof")], status_rc=1),
    )
    assert mod.ensure_gh_account("natechadwick-intsof") is True
    assert calls == [["gh", "auth", "status", "--no-refresh", "--hostname", "github.com"]]


def test_ensure_gh_account_false_when_switch_does_not_stick(monkeypatch):
    """Switch exits 0 but re-verify still shows the wrong account: refuse."""
    mod = _load_module()
    calls: list = []
    monkeypatch.setattr(mod.shutil, "which", lambda _: "gh")
    monkeypatch.setattr(
        mod.subprocess, "run",
        _fake_gh_run(calls, [
            _gh_status_output("natechadwick"),
            _gh_status_output("natechadwick"),
        ]),
    )
    assert mod.ensure_gh_account("natechadwick-intsof") is False
    assert len(calls) == 3


def test_ensure_gh_account_missing_gh_returns_false(monkeypatch):
    mod = _load_module()
    monkeypatch.setattr(mod.shutil, "which", lambda _: None)
    assert mod.ensure_gh_account("natechadwick-intsof") is False


def test_ensure_gh_account_opt_out_runs_nothing(monkeypatch):
    mod = _load_module()

    def _boom(cmd, **kwargs):  # pragma: no cover - tripwire
        raise AssertionError("subprocess.run must not be called when opted out")

    monkeypatch.setattr(mod.subprocess, "run", _boom)
    assert mod.ensure_gh_account("natechadwick-intsof", allow_switch=False) is True


def test_main_ensure_only_exit_codes(monkeypatch):
    mod = _load_module()
    monkeypatch.setattr(mod, "ensure_gh_account", lambda *a, **kw: True)
    assert mod.main(["--ensure-gh-account-only"]) == 0
    monkeypatch.setattr(mod, "ensure_gh_account", lambda *a, **kw: False)
    assert mod.main(["--ensure-gh-account-only"]) == 2


def test_main_aborts_before_opencode_when_preflight_fails(tmp_path, monkeypatch):
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)
    monkeypatch.setattr(mod, "ensure_gh_account", lambda *a, **kw: False)
    invocations: list = []
    monkeypatch.setattr(
        mod, "_run_opencode_with_timeout",
        lambda *a, **kw: invocations.append(1) or 0,
    )
    rc = mod.main([
        "--worktree", str(wt),
        "--no-worktree-create",
        "--no-cleanup",
        "--no-m2-isolate",
    ])
    assert rc == 2
    assert invocations == []


def test_main_ensure_only_dry_run_never_switches(monkeypatch):
    """--ensure-gh-account-only --dry-run must stay non-mutating (exit 0)."""
    mod = _load_module()
    calls: list = []
    monkeypatch.setattr(mod, "ensure_gh_account", lambda *a, **kw: calls.append(1) or True)
    assert mod.main(["--ensure-gh-account-only", "--dry-run"]) == 0
    assert calls == []


def test_main_dry_run_never_runs_gh_preflight(tmp_path, monkeypatch):
    mod = _load_module()
    calls: list = []
    monkeypatch.setattr(mod, "ensure_gh_account", lambda *a, **kw: calls.append(1) or True)
    rc = mod.main([
        "--worktree", str(tmp_path / "wt"),
        "--prompt", "echo hello",
        "--dry-run",
    ])
    assert rc == 0
    assert calls == []


def test_max_parallel_work_defaults_to_parallel():
    """No flag: payload and env keep the parallel default (owner direction 2026-12-01)."""
    mod = _load_module()
    args = mod.parse_args([])
    assert args.max_parallel_work == 2
    payload = json.loads(mod.build_workflow_args(args))
    assert payload["max_parallel_work"] == 2


def test_max_parallel_work_explicit_solo():
    """--max-parallel-work 1 still selects the sequential solo run."""
    mod = _load_module()
    args = mod.parse_args(["--max-parallel-work", "1"])
    assert args.max_parallel_work == 1
    payload = json.loads(mod.build_workflow_args(args))
    assert payload["max_parallel_work"] == 1


def test_max_parallel_work_forwarded_to_payload_and_env(tmp_path):
    """--max-parallel-work 2 reaches the host payload and NIGHT_* env."""
    mod = _load_module()
    args = mod.parse_args(["--max-parallel-work", "2"])
    assert args.max_parallel_work == 2
    payload = json.loads(mod.build_workflow_args(args))
    assert payload["max_parallel_work"] == 2
    env = mod.build_env(args, tmp_path, "main", tmp_path / "night-report.md")
    assert env["NIGHT_MAX_PARALLEL_WORK"] == "2"


# --- Per-worktree Maven isolation (#6707) ----------------------------------


def _load_docker_maven_helper():
    """Load docker/scripts/maven_local_repo.py for cross-check tests."""
    helper = (
        Path(__file__).resolve().parent.parent
        / "docker" / "scripts" / "maven_local_repo.py"
    )
    spec = importlib.util.spec_from_file_location("maven_local_repo", helper)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_worktree_maven_repo_layout(tmp_path):
    """Per-worktree repo: tmp/m2-worktree/repository joins, distinct per worktree."""
    mod = _load_module()
    repo_a = mod.worktree_maven_repo(tmp_path / "lane-a")
    repo_b = mod.worktree_maven_repo(tmp_path / "lane-b")
    assert repo_a.parts[-3:] == ("tmp", "m2-worktree", "repository")
    assert repo_a != repo_b
    assert repo_a.parent.parent.parent == (tmp_path / "lane-a").resolve()
    # Portable: built from joins, so no literal separator was concatenated.
    assert ".." not in repo_a.parts


def test_maven_repo_local_flag_quoting(tmp_path):
    """Flag is bare for plain paths, double-quoted when whitespace is present."""
    mod = _load_module()
    plain = mod.worktree_maven_repo(tmp_path / "wt")
    assert mod.maven_repo_local_flag(plain) == f"-Dmaven.repo.local={plain}"
    spaced = Path(str(tmp_path) + " with space") / "wt"
    flag = mod.maven_repo_local_flag(mod.worktree_maven_repo(spaced))
    assert flag.startswith('-Dmaven.repo.local="') and flag.endswith('"')


def test_launcher_flag_agrees_with_docker_helper(tmp_path):
    """Launcher and docker/scripts/maven_local_repo.py must resolve the same repo."""
    mod = _load_module()
    docker_helper = _load_docker_maven_helper()
    for wt in (tmp_path / "wt", tmp_path / "wt with space"):
        launcher_repo = mod.worktree_maven_repo(wt)
        docker_repo = docker_helper.worktree_local_repository(wt)
        assert launcher_repo == docker_repo
        assert mod.maven_repo_local_flag(launcher_repo) == docker_helper.repo_local_flag(
            docker_repo
        )


def test_build_env_isolates_m2_without_leaking_maven_args(tmp_path, monkeypatch):
    """Default run: NIGHT_M2_REPO is set, but MAVEN_ARGS is NOT mutated (no host->lane leak)."""
    mod = _load_module()
    monkeypatch.delenv("MAVEN_ARGS", raising=False)
    worktree = tmp_path / "wt"
    args = mod.parse_args([])
    env = mod.build_env(args, worktree, "main", worktree / "report.md")
    repo = mod.worktree_maven_repo(worktree)
    assert "MAVEN_ARGS" not in env
    assert env["NIGHT_M2_REPO"] == str(repo)


def test_build_env_respects_explicit_repo_local(tmp_path, monkeypatch):
    """An explicit -Dmaven.repo.local already in MAVEN_ARGS keeps winning."""
    mod = _load_module()
    explicit = tmp_path / "operator-repo"
    monkeypatch.setenv("MAVEN_ARGS", f"-Dmaven.repo.local={explicit}")
    worktree = tmp_path / "wt"
    args = mod.parse_args([])
    env = mod.build_env(args, worktree, "main", worktree / "report.md")
    assert mod.last_repo_local_value(env["MAVEN_ARGS"]) == str(explicit)
    assert env["NIGHT_M2_REPO"] == str(explicit)


def test_build_env_preserves_maven_args_without_duplication(tmp_path, monkeypatch):
    """Existing MAVEN_ARGS is preserved untouched."""
    mod = _load_module()
    worktree = tmp_path / "wt"
    repo = mod.worktree_maven_repo(worktree)
    monkeypatch.setenv("MAVEN_ARGS", f"-Dmaven.repo.local={repo}")
    args = mod.parse_args([])
    env = mod.build_env(args, worktree, "main", worktree / "report.md")
    assert env["MAVEN_ARGS"].count(str(repo)) == 1


def test_build_env_no_m2_isolate_opts_out(tmp_path, monkeypatch):
    """--no-m2-isolate: MAVEN_ARGS untouched, no NIGHT_M2_REPO."""
    mod = _load_module()
    monkeypatch.setenv("MAVEN_ARGS", "-Xmx2g")
    worktree = tmp_path / "wt"
    args = mod.parse_args(["--no-m2-isolate"])
    assert args.m2_isolate is False
    env = mod.build_env(args, worktree, "main", worktree / "report.md")
    assert env["MAVEN_ARGS"] == "-Xmx2g"
    assert "NIGHT_M2_REPO" not in env


def test_m2_isolate_defaults_on():
    """No flag: isolation stays on (issue #6707)."""
    mod = _load_module()
    assert mod.parse_args([]).m2_isolate is True


def test_ensure_night_m2_repo_creates_dir(tmp_path):
    """ensure_night_m2_repo creates the chain and is idempotent."""
    mod = _load_module()
    repo = mod.ensure_night_m2_repo(tmp_path / "wt")
    assert repo == mod.worktree_maven_repo(tmp_path / "wt")
    assert repo.is_dir()
    assert mod.ensure_night_m2_repo(tmp_path / "wt") == repo


def test_dry_run_reports_m2_isolation_without_creating_dirs(tmp_path):
    """--dry-run logs the isolation decision and creates nothing."""
    absent_wt = tmp_path / "dry-run-m2-wt"
    completed = subprocess.run(
        [sys.executable, str(SCRIPT_PATH),
         "--worktree", str(absent_wt),
         "--dry-run",
         "--log-level", "INFO"],
        shell=False,
        check=False,
        timeout=15,
        capture_output=True,
        text=True,
        cwd=str(tmp_path),
        env={**os.environ, "NIGHT_BASE_BRANCH": "main"},
    )
    assert completed.returncode == 0, completed.stderr
    assert "m2 isolation" in completed.stderr
    assert str(absent_wt / "tmp" / "m2-worktree") in completed.stderr.replace("\\", "/") or \
        "m2-worktree" in completed.stderr
    assert not absent_wt.exists()


def test_m2_seed_defaults_on(tmp_path):
    """Seeding is on by default; --no-m2-seed / --m2-seed-from parse (#6739)."""
    mod = _load_module()
    args = mod.parse_args([])
    assert args.m2_seed is True
    assert args.m2_seed_from == ""
    args = mod.parse_args(["--no-m2-seed"])
    assert args.m2_seed is False
    seed_from = str(tmp_path / "shared-m2")
    args = mod.parse_args(["--m2-seed-from", seed_from])
    assert args.m2_seed_from == seed_from


def _make_seed_source(root: Path) -> Path:
    """Build a fake shared repo: one third-party jar + one SNAPSHOT jar."""
    third = root / "org" / "example" / "lib" / "1.0"
    third.mkdir(parents=True)
    (third / "lib-1.0.jar").write_bytes(b"third-party")
    snap = root / "com" / "percussion" / "rest" / "8.2.0-SNAPSHOT"
    snap.mkdir(parents=True)
    (snap / "rest-8.2.0-SNAPSHOT.jar").write_bytes(b"snapshot-branch-build")
    return root


def test_seed_worktree_copies_third_party_skips_snapshots(tmp_path):
    """seed_worktree_m2_repo warms third-party artifacts once, never SNAPSHOTs."""
    mod = _load_module()
    seed = _make_seed_source(tmp_path / "shared-m2")
    worktree = tmp_path / "wt"
    repo = mod.seed_worktree_m2_repo(worktree, seed_from=seed)
    assert repo == mod.worktree_maven_repo(worktree)
    assert (repo / "org" / "example" / "lib" / "1.0" / "lib-1.0.jar").is_file()
    assert not list(repo.rglob("*SNAPSHOT*"))
    marker = repo.parent / ".worktree-m2-seeded"
    assert marker.is_file()
    # Second call is a marker-guarded no-op even when the source is gone.
    shutil.rmtree(seed)
    assert mod.seed_worktree_m2_repo(worktree, seed_from=seed) == repo
    assert (repo / "org" / "example" / "lib" / "1.0" / "lib-1.0.jar").is_file()


def test_seed_resolves_default_source_from_maven_args(tmp_path, monkeypatch):
    """seed_from=None resolves the shared repo like mvn (MAVEN_ARGS first)."""
    mod = _load_module()
    seed = _make_seed_source(tmp_path / "shared-m2")
    monkeypatch.setenv("MAVEN_ARGS", f"-Dmaven.repo.local={seed}")
    worktree = tmp_path / "wt"
    repo = mod.seed_worktree_m2_repo(worktree)
    assert (repo / "org" / "example" / "lib" / "1.0" / "lib-1.0.jar").is_file()
    assert not list(repo.rglob("*SNAPSHOT*"))


def test_seed_failure_warns_never_raises(tmp_path, monkeypatch, caplog):
    """A broken helper/env must not abort the night run (best-effort seed)."""
    mod = _load_module()

    def _boom():
        raise RuntimeError("no helper here")

    monkeypatch.setattr(mod, "_load_maven_local_repo", _boom)
    worktree = tmp_path / "wt"
    with caplog.at_level("WARNING", logger=mod.LOGGER.name):
        repo = mod.seed_worktree_m2_repo(worktree, seed_from=tmp_path / "missing")
    assert repo == mod.worktree_maven_repo(worktree)
    assert repo.is_dir()
    assert any("seed skipped" in rec.message for rec in caplog.records)


def _seed_env(mod, monkeypatch, worktree, monkeypatch_env=True):
    """Build the post-build_env env for a worktree (isolation on)."""
    if monkeypatch_env:
        monkeypatch.delenv("MAVEN_ARGS", raising=False)
    args = mod.parse_args([])
    return mod, args, mod.build_env(args, worktree, "main", worktree / "report.md")


def test_should_seed_by_default(tmp_path, monkeypatch):
    """Default run seeds the repo the agent will build into."""
    mod = _load_module()
    worktree = tmp_path / "wt"
    mod, args, env = _seed_env(mod, monkeypatch, worktree)
    m2_repo = mod.worktree_maven_repo(worktree)
    assert env["NIGHT_M2_REPO"] == str(m2_repo)
    assert mod.should_seed_worktree_repo(args, env, m2_repo) is True


def test_should_not_seed_when_opted_out(tmp_path, monkeypatch):
    """--no-m2-seed and --no-m2-isolate both disable seeding."""
    mod = _load_module()
    worktree = tmp_path / "wt"
    m2_repo = mod.worktree_maven_repo(worktree)
    _, args, env = _seed_env(mod, monkeypatch, worktree)
    args = mod.parse_args(["--no-m2-seed"])
    assert mod.should_seed_worktree_repo(args, env, m2_repo) is False
    args = mod.parse_args(["--no-m2-isolate"])
    env = mod.build_env(args, worktree, "main", worktree / "report.md")
    assert mod.should_seed_worktree_repo(args, env, m2_repo) is False


def test_should_not_seed_when_operator_repo_wins(tmp_path, monkeypatch):
    """Explicit -Dmaven.repo.local redirects builds: seeding is wasted I/O."""
    mod = _load_module()
    explicit = tmp_path / "operator-repo"
    monkeypatch.setenv("MAVEN_ARGS", f"-Dmaven.repo.local={explicit}")
    worktree = tmp_path / "wt"
    args = mod.parse_args([])
    env = mod.build_env(args, worktree, "main", worktree / "report.md")
    m2_repo = mod.worktree_maven_repo(worktree)
    assert env["NIGHT_M2_REPO"] == str(explicit)
    assert mod.should_seed_worktree_repo(args, env, m2_repo) is False


def test_launcher_loader_agrees_with_docker_helper(tmp_path):
    """The launcher's own loader resolves the same repo as the docker helper."""
    mod = _load_module()
    helper = mod._load_maven_local_repo()
    for wt in (tmp_path / "wt", tmp_path / "wt with space"):
        assert helper.worktree_local_repository(wt) == mod.worktree_maven_repo(wt)


# --- Untracked checkout conflicts (loop stall) ------------------------------


def test_move_aside_empty_when_clean(tmp_path):
    """No untracked files: helper is a no-op returning []."""
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)
    assert mod.move_aside_untracked_checkout_conflicts(wt, "main") == []
    assert not (wt / "tmp" / "night-sync-backup").exists()


def test_move_aside_leaves_non_conflicting_untracked_alone(tmp_path):
    """Untracked files the sync ref does NOT track stay in place; sync succeeds."""
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)
    local_only = wt / "docs" / "ai-generated" / "code-reviews" / "pr-4242-erlang.md"
    local_only.parent.mkdir(parents=True, exist_ok=True)
    local_only.write_text("local only\n")
    assert mod.move_aside_untracked_checkout_conflicts(wt, "main") == []
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)
    assert local_only.read_text() == "local only\n"
    assert not (wt / "tmp" / "night-sync-backup").exists()


def test_ensure_worktree_recovers_untracked_conflict_with_sync_ref(tmp_path):
    """Regression (night-loop stall): an untracked worktree file that the sync
    ref already tracks must be moved aside (never deleted) so checkout
    restores the tracked version instead of aborting every cycle."""
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)

    rel = Path("docs") / "ai-generated" / "code-reviews" / "pr-9999-erlang.md"
    (wt / rel).parent.mkdir(parents=True, exist_ok=True)
    (wt / rel).write_text("stale local variant\n")

    # The base branch gains the same path (e.g. another runner's merged PR).
    (seed / rel).parent.mkdir(parents=True, exist_ok=True)
    (seed / rel).write_text("authoritative tracked variant\n")
    subprocess.run(["git", "-C", str(seed), "add", str(rel)], check=True, shell=False, timeout=10)
    subprocess.run(
        ["git", "-C", str(seed), "commit", "-m", "track pr-9999 review"],
        check=True, shell=False, timeout=10,
    )

    # Previously: CalledProcessError ("untracked working tree files would be
    # overwritten by checkout") on every cycle, forever.
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)

    assert (wt / rel).read_text() == "authoritative tracked variant\n"
    backups = list((wt / "tmp" / "night-sync-backup").rglob("pr-9999-erlang.md"))
    assert len(backups) == 1, f"stale copy must be preserved, found: {backups}"
    assert backups[0].read_text() == "stale local variant\n"
    # The backup lives under gitignored tmp/ so it never pollutes status.
    status = subprocess.run(
        ["git", "-C", str(wt), "status", "--porcelain"],
        check=True, shell=False, timeout=10, capture_output=True, text=True,
    ).stdout
    assert "night-sync-backup" not in status


def test_move_aside_never_moves_files_outside_worktree(tmp_path):
    """Safety: an untracked symlink dir whose descendant the sync ref tracks
    must not cause moves outside the worktree (ls-tree descendant filtering)."""
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)

    external = tmp_path / "external"
    external.mkdir()
    (external / "data.txt").write_text("external data\n")
    link = wt / "newdir"
    try:
        link.symlink_to(external, target_is_directory=True)
    except OSError:
        pytest.skip("symlinks not permitted on this filesystem")

    # Base branch gains newdir/data.txt while the worktree holds untracked symlink newdir.
    (seed / "newdir").mkdir(exist_ok=True)
    (seed / "newdir" / "data.txt").write_text("tracked data\n")
    subprocess.run(["git", "-C", str(seed), "add", "newdir"], check=True, shell=False, timeout=10)
    subprocess.run(
        ["git", "-C", str(seed), "commit", "-m", "track newdir/data.txt"],
        check=True, shell=False, timeout=10,
    )

    assert mod.move_aside_untracked_checkout_conflicts(wt, "main") == []
    assert (external / "data.txt").read_text() == "external data\n"
    assert not (wt / "tmp" / "night-sync-backup").exists()


# --- Orphaned worktree husk (loop stall, observed 2026-11-28) --------------


def _orphan_worktree(wt: Path, seed: Path) -> None:
    """Simulate a husk: drop the `.git` registration file and prune metadata."""
    (wt / ".git").unlink()
    subprocess.run(
        ["git", "-C", str(seed), "worktree", "prune"],
        check=True, shell=False, timeout=30,
    )
    assert not mod_worktree_exists(wt)


def mod_worktree_exists(wt: Path) -> bool:
    mod = _load_module()
    return mod.worktree_exists(wt)


def test_ensure_worktree_reclaims_orphaned_husk(tmp_path):
    """A path that exists but is no longer a worktree is moved aside and
    recreated instead of failing `worktree add` with 'already exists'."""
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)

    (wt / "stale.txt").write_text("stale husk content\n")
    _orphan_worktree(wt, seed)

    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)

    assert mod.worktree_exists(wt)
    assert (wt / "README.md").read_text() == "hi"
    orphans = list(tmp_path.glob("wt-orphan-*"))
    assert len(orphans) == 1, f"husk must be preserved aside, found: {orphans}"
    assert (orphans[0] / "stale.txt").read_text() == "stale husk content\n"


def test_reclaim_refuses_with_live_nested_worktree(tmp_path):
    """A husk containing a live nested worktree must NOT be moved: loud
    failure, husk and nested checkout both untouched."""
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)

    nested = wt / "nested-live"
    subprocess.run(
        ["git", "-C", str(seed), "worktree", "add", "--detach", str(nested), "main"],
        check=True, shell=False, timeout=60,
    )
    (nested / "note.txt").write_text("live work\n")
    _orphan_worktree(wt, seed)

    with pytest.raises(mod.LauncherError, match="nested worktree"):
        mod.ensure_worktree(wt, "main", seed, sync_from_local=True)

    assert not mod.worktree_exists(wt)
    assert wt.is_dir()  # husk dir itself untouched
    assert (nested / "note.txt").read_text() == "live work\n"
    assert list(tmp_path.glob("wt-orphan-*")) == []
    subprocess.run(
        ["git", "-C", str(seed), "worktree", "remove", "--force", str(nested)],
        check=True, shell=False, timeout=60,
    )


def test_ensure_worktree_recovers_with_stale_registration(tmp_path):
    """Lost `.git` but admin registration still present: the launcher prunes
    the stale entry itself instead of failing `worktree add`."""
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)

    (wt / "stale.txt").write_text("stale husk content\n")
    (wt / ".git").unlink()  # lose registration WITHOUT pruning (cf. _orphan_worktree)
    listed = subprocess.run(
        ["git", "-C", str(seed), "worktree", "list", "--porcelain"],
        check=True, shell=False, timeout=30, capture_output=True, text=True,
    ).stdout
    listed_paths = [
        # Git C-quotes paths containing spaces/bytes: "C:/a b/..." — strip it.
        line[len("worktree "):].strip().strip('"')
        for line in listed.splitlines()
        if line.startswith("worktree ")
    ]
    # Compare via real paths: git prints forward slashes (and possibly long
    # names) where os gives backslashes/short names on Windows.
    assert any(
        os.path.normcase(os.path.realpath(p)) == os.path.normcase(os.path.realpath(wt))
        for p in listed_paths
    ), "pre-condition: stale registration must still exist"

    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)

    assert mod.worktree_exists(wt)
    assert (wt / "README.md").read_text() == "hi"
    assert len(list(tmp_path.glob("wt-orphan-*"))) == 1


# --- Google AI Ultra quota fallback to SubQ Savant 1.4 Free ----------------


def test_google_quota_cooldown_active_respects_expiry_and_corrupt_files(tmp_path):
    mod = _load_module()
    wt = tmp_path / "wt"
    assert mod.google_quota_cooldown_active(wt, now_ms=1000) is False

    marker = mod.quota_marker_path(wt)
    marker.parent.mkdir(parents=True)
    marker.write_text("{not json", encoding="utf-8")
    assert mod.google_quota_cooldown_active(wt, now_ms=1000) is False

    marker.write_text(json.dumps({"cooldown_until": 5000}), encoding="utf-8")
    assert mod.google_quota_cooldown_active(wt, now_ms=4000) is True
    assert mod.google_quota_cooldown_active(wt, now_ms=5000) is False


def test_build_env_sets_google_plan_primary_and_muse_fallback(tmp_path, monkeypatch):
    mod = _load_module()
    monkeypatch.delenv("OPENCODE_CONFIG_CONTENT", raising=False)
    monkeypatch.delenv("NIGHT_WORK_MODEL_ID", raising=False)
    monkeypatch.delenv("NIGHT_GOOGLE_PLAN_FALLBACK", raising=False)
    monkeypatch.delenv("NIGHT_MUSE_FALLBACK", raising=False)

    wt = tmp_path / "wt"
    args = mod.parse_args([])
    normal = mod.build_env(args, wt, "main", wt / "scratch" / "night-report.md", fallback_to_muse=False)
    assert normal["NIGHT_GOOGLE_PLAN_FALLBACK"] == "0"
    assert normal["NIGHT_MUSE_FALLBACK"] == "0"
    assert normal["NIGHT_WORK_MODEL_ID"] == "muse-ember-1.1"
    assert "agents" not in json.loads(normal["OPENCODE_CONFIG_CONTENT"])

    fallback = mod.build_env(args, wt, "main", wt / "scratch" / "night-report.md", fallback_to_muse=True)
    assert fallback["NIGHT_GOOGLE_PLAN_FALLBACK"] == "1"
    assert fallback["NIGHT_WORK_MODEL_ID"] == "muse-ember-1.1"
    cfg = json.loads(fallback["OPENCODE_CONFIG_CONTENT"])
    assert cfg["compaction"]["background"] is True
    assert cfg["agents"]["work"]["model"]["providerID"] == "opencode-go"
    assert cfg["agents"]["work"]["model"]["model"] == "muse-ember-1.1"
    assert cfg["agents"]["work-deepseek"]["model"]["providerID"] == "opencode-go"
    assert cfg["agents"]["work-deepseek"]["model"]["model"] == "deepseek-v4.1-flash"
    assert cfg["agents"]["work-deepseek"]["model"]["variant"] == "high"
    assert cfg["agents"]["triage"]["model"]["model"] == "beam-contributor"


def test_free_model_chain_helpers():
    mod = _load_module()
    assert mod.FREE_MODEL_CHAIN_IDS == [
        "muse-ember-1.1",
        "beam-contributor",
        "iceman-contributor-free",
        "subq-savant-1.4-free",
        "deepseek-v4.1-flash",
    ]
    assert mod.next_free_model("muse-ember-1.1") == "beam-contributor"
    assert mod.next_free_model("beam-contributor") == "iceman-contributor-free"
    assert mod.next_free_model("iceman-contributor-free") == "subq-savant-1.4-free"
    assert mod.next_free_model("subq-savant-1.4-free") == "deepseek-v4.1-flash"
    assert mod.next_free_model("deepseek-v4.1-flash") is None
    assert mod.next_free_model("unknown-slug") == "muse-ember-1.1"
    assert mod.free_model_chain({"NIGHT_FREE_MODEL_CHAIN": "a,b"}) == ["a", "b"]
    assert "night-worker" in mod.FREE_MODEL_CHAIN_AGENTS
    override = mod.free_model_config_override("subq-savant-1.4-free")
    assert set(override) == set(mod.FREE_MODEL_CHAIN_AGENTS)
    assert override["erlang-review"]["model"]["model"] == "subq-savant-1.4-free"
    assert override["erlang-review"]["model"]["variant"] == "high"
    beam = mod.free_model_config_override("beam-contributor")
    assert "variant" not in beam["triage"]["model"]
    iceman = mod.free_model_config_override("iceman-contributor-free")
    assert "variant" not in iceman["triage"]["model"]
    ember = mod.free_model_config_override("muse-ember-1.1")
    assert "variant" not in ember["triage"]["model"]


def test_build_env_muse_fallback_injects_beam_contributor(tmp_path, monkeypatch):
    mod = _load_module()
    monkeypatch.delenv("OPENCODE_CONFIG_CONTENT", raising=False)
    monkeypatch.delenv("NIGHT_MUSE_FALLBACK", raising=False)

    wt = tmp_path / "wt"
    args = mod.parse_args([])
    env = mod.build_env(
        args,
        wt,
        "main",
        wt / "scratch" / "night-report.md",
        fallback_muse_to_beam=True,
    )
    assert env["NIGHT_MUSE_FALLBACK"] == "1"
    cfg = json.loads(env["OPENCODE_CONFIG_CONTENT"])
    for agent in ("night-worker", "preflight", "reconcile", "triage", "peer-pr-review", "erlang-review", "cycle-verify"):
        assert cfg["agents"][agent]["model"] == {"providerID": "opencode-go", "model": "beam-contributor"}


def test_muse_quota_cooldown_active(tmp_path):
    mod = _load_module()
    wt = tmp_path / "wt"
    assert mod.muse_quota_cooldown_active(wt, now_ms=1000) is False
    marker = mod.muse_quota_marker_path(wt)
    marker.parent.mkdir(parents=True, exist_ok=True)
    marker.write_text(json.dumps({"cooldown_until": 5000}), encoding="utf-8")
    assert mod.muse_quota_cooldown_active(wt, now_ms=4000) is True
    assert mod.muse_quota_cooldown_active(wt, now_ms=5000) is False


def test_build_env_sets_free_model_chain(tmp_path, monkeypatch):
    mod = _load_module()
    monkeypatch.delenv("OPENCODE_CONFIG_CONTENT", raising=False)
    monkeypatch.delenv("NIGHT_FREE_MODEL_CHAIN", raising=False)
    wt = tmp_path / "wt"
    args = mod.parse_args([])
    env = mod.build_env(args, wt, "main", wt / "scratch" / "night-report.md", fallback_to_muse=False)
    assert env["NIGHT_FREE_MODEL_CHAIN"] == ",".join(mod.FREE_MODEL_CHAIN_IDS)


def test_build_env_fallback_merges_caller_opencode_config_content(tmp_path, monkeypatch):
    mod = _load_module()
    monkeypatch.setenv("OPENCODE_CONFIG_CONTENT", json.dumps({"compaction": {"background": False}}))
    wt = tmp_path / "wt"
    args = mod.parse_args([])
    env = mod.build_env(args, wt, "main", wt / "scratch" / "night-report.md", fallback_to_muse=True)
    cfg = json.loads(env["OPENCODE_CONFIG_CONTENT"])
    assert cfg["compaction"]["background"] is False
    assert cfg["agents"]["work"]["model"]["model"] == "muse-ember-1.1"


def test_main_retries_once_on_mid_run_google_quota_exhaustion(tmp_path, monkeypatch):
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)

    monkeypatch.delenv("OPENCODE_CONFIG_CONTENT", raising=False)
    monkeypatch.delenv("NIGHT_WORK_MODEL_ID", raising=False)
    monkeypatch.delenv("NIGHT_GOOGLE_PLAN_FALLBACK", raising=False)

    invocations: list[dict[str, str]] = []

    def fake_run_opencode(cmd, *, cwd, env, timeout_secs):
        invocations.append(dict(env))
        if len(invocations) == 1:
            marker = mod.quota_marker_path(wt)
            marker.parent.mkdir(parents=True, exist_ok=True)
            marker.write_text(json.dumps({"cooldown_until": 9_999_999_999_999}), encoding="utf-8")
            return 1
        return 0

    monkeypatch.setattr(mod, "_run_opencode_with_timeout", fake_run_opencode)
    rc = mod.main([
        "--worktree", str(wt),
        "--no-worktree-create",
        "--no-cleanup",
        "--no-m2-isolate",
        "--no-gh-auth-switch",
    ])
    assert rc == 0
    assert len(invocations) == 2
    assert invocations[0]["NIGHT_GOOGLE_PLAN_FALLBACK"] == "0"
    assert invocations[0]["NIGHT_WORK_MODEL_ID"] == "muse-ember-1.1"
    assert invocations[1]["NIGHT_GOOGLE_PLAN_FALLBACK"] == "1"
    assert invocations[1]["NIGHT_WORK_MODEL_ID"] == "muse-ember-1.1"
    assert json.loads(invocations[1]["OPENCODE_CONFIG_CONTENT"])["agents"]["work"]["model"]["model"] == "muse-ember-1.1"


def test_main_retries_once_on_mid_run_muse_exhaustion(tmp_path, monkeypatch):
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)

    monkeypatch.delenv("OPENCODE_CONFIG_CONTENT", raising=False)
    monkeypatch.delenv("NIGHT_WORK_MODEL_ID", raising=False)
    monkeypatch.delenv("NIGHT_MUSE_FALLBACK", raising=False)

    invocations: list[dict[str, str]] = []

    def fake_run_opencode(cmd, *, cwd, env, timeout_secs):
        invocations.append(dict(env))
        if len(invocations) == 1:
            marker = mod.muse_quota_marker_path(wt)
            marker.parent.mkdir(parents=True, exist_ok=True)
            marker.write_text(json.dumps({"cooldown_until": 9_999_999_999_999}), encoding="utf-8")
            return 1
        return 0

    monkeypatch.setattr(mod, "_run_opencode_with_timeout", fake_run_opencode)
    rc = mod.main([
        "--worktree", str(wt),
        "--no-worktree-create",
        "--no-cleanup",
        "--no-m2-isolate",
        "--no-gh-auth-switch",
    ])
    assert rc == 0
    assert len(invocations) == 2
    assert invocations[0]["NIGHT_MUSE_FALLBACK"] == "0"
    assert invocations[1]["NIGHT_MUSE_FALLBACK"] == "1"
    cfg = json.loads(invocations[1]["OPENCODE_CONFIG_CONTENT"])
    assert cfg["agents"]["night-worker"]["model"]["model"] == "beam-contributor"
    assert cfg["agents"]["triage"]["model"]["model"] == "beam-contributor"


def test_cycle_timeout_secs_parsing(monkeypatch):
    mod = _load_module()
    monkeypatch.delenv("NIGHT_CYCLE_TIMEOUT_SECS", raising=False)
    assert mod.parse_args([]).cycle_timeout_secs == 14400
    assert mod.parse_args(["--cycle-timeout-secs", "3600"]).cycle_timeout_secs == 3600
    assert mod.parse_args(["--cycle-timeout-secs", "0"]).cycle_timeout_secs == 0


def test_run_opencode_with_timeout_kills_on_expiry(tmp_path, monkeypatch):
    mod = _load_module()
    killed: list[tuple[int, int]] = []

    class FakeProc:
        pid = 42424

        def __init__(self):
            self.wait_calls = 0

        def wait(self, timeout=None):
            self.wait_calls += 1
            if self.wait_calls == 1:
                raise subprocess.TimeoutExpired(cmd=["opencode"], timeout=timeout or 1)
            return -15

        def terminate(self):
            killed.append((self.pid, 15))

        def kill(self):
            killed.append((self.pid, 9))

    monkeypatch.setattr(mod.subprocess, "Popen", lambda *a, **kw: FakeProc())
    if os.name != "nt":
        monkeypatch.setattr(mod.os, "killpg", lambda pid, sig: killed.append((pid, int(sig))))

    rc = mod._run_opencode_with_timeout(["opencode"], cwd=tmp_path, env={}, timeout_secs=5)
    assert rc == 124
    assert killed


def test_main_writes_worktree_maven_config(tmp_path, monkeypatch):
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)
    monkeypatch.delenv("MAVEN_ARGS", raising=False)
    monkeypatch.setattr(mod, "_run_opencode_with_timeout", lambda *a, **kw: 0)

    rc = mod.main([
        "--worktree", str(wt),
        "--no-worktree-create",
        "--no-cleanup",
        "--no-m2-seed",
        "--no-gh-auth-switch",
    ])
    assert rc == 0
    cfg = wt / ".mvn" / "maven.config"
    assert cfg.is_file()
    assert str(mod.worktree_maven_repo(wt)) in cfg.read_text(encoding="utf-8")
    status = subprocess.run(
        ["git", "-C", str(wt), "status", "--porcelain"],
        check=True,
        capture_output=True,
        text=True,
    )
    assert status.stdout.strip() == ""


# --- main() phase helpers characterization (#8930) -------------------------
# Pins for the behavior-preserving extraction of main() phases into named
# helpers. Written before the refactor; the main()-level pins below pass
# against the pre-refactor main() and must keep passing after it.


def _write_cooldown_marker(marker: Path) -> None:
    marker.parent.mkdir(parents=True, exist_ok=True)
    marker.write_text(
        json.dumps({"cooldown_until": 9_999_999_999_999}), encoding="utf-8"
    )


def test_main_timeout_returncode_never_retries_on_quota(tmp_path, monkeypatch):
    """A 124 timeout must not trigger the quota retry even if a marker appears."""
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)
    invocations: list = []

    def fake_run(cmd, *, cwd, env, timeout_secs):
        invocations.append(dict(env))
        _write_cooldown_marker(mod.quota_marker_path(wt))
        return 124

    monkeypatch.setattr(mod, "_run_opencode_with_timeout", fake_run)
    rc = mod.main([
        "--worktree", str(wt),
        "--no-worktree-create",
        "--no-cleanup",
        "--no-m2-isolate",
        "--no-gh-auth-switch",
    ])
    assert rc == 124
    assert len(invocations) == 1


def test_ensure_gh_account_only_helper_matrix(monkeypatch):
    mod = _load_module()
    calls: list = []
    monkeypatch.setattr(mod, "ensure_gh_account", lambda *a, **kw: calls.append(1) or True)

    # Dry-run: exit 0, never touches gh.
    args = mod.parse_args(["--ensure-gh-account-only", "--dry-run"])
    assert mod._run_ensure_gh_account_only(args) == 0
    assert calls == []

    # Real run: maps ensure result to 0/2.
    args = mod.parse_args(["--ensure-gh-account-only"])
    assert mod._run_ensure_gh_account_only(args) == 0
    assert calls == [1]
    monkeypatch.setattr(mod, "ensure_gh_account", lambda *a, **kw: False)
    assert mod._run_ensure_gh_account_only(args) == 2

    # Not ensure-only: helper abstains (None) so main() continues.
    assert mod._run_ensure_gh_account_only(mod.parse_args([])) is None


def test_resolve_cooldowns_and_build_env_google_marker(tmp_path, monkeypatch):
    mod = _load_module()
    monkeypatch.delenv("OPENCODE_CONFIG_CONTENT", raising=False)
    monkeypatch.delenv("NIGHT_M2_REPO", raising=False)
    wt = tmp_path / "wt"
    _write_cooldown_marker(mod.quota_marker_path(wt))

    args = mod.parse_args([])
    env, google_active, muse_active = mod._resolve_cooldowns_and_build_env(
        args, wt, "main", wt / "scratch" / "night-report.md"
    )
    assert (google_active, muse_active) == (True, False)
    assert env["NIGHT_GOOGLE_PLAN_FALLBACK"] == "1"
    assert env["NIGHT_MUSE_FALLBACK"] == "0"


def test_resolve_cooldowns_and_build_env_model_arg_suppresses_cooldown(tmp_path, monkeypatch):
    """Explicit --model suppresses both cooldown fallbacks (short-circuit)."""
    mod = _load_module()
    monkeypatch.delenv("OPENCODE_CONFIG_CONTENT", raising=False)
    monkeypatch.delenv("NIGHT_M2_REPO", raising=False)
    wt = tmp_path / "wt"
    _write_cooldown_marker(mod.quota_marker_path(wt))
    _write_cooldown_marker(mod.muse_quota_marker_path(wt))

    args = mod.parse_args(["--model", "some/model"])
    env, google_active, muse_active = mod._resolve_cooldowns_and_build_env(
        args, wt, "main", wt / "scratch" / "night-report.md"
    )
    assert (google_active, muse_active) == (False, False)
    assert env["NIGHT_GOOGLE_PLAN_FALLBACK"] == "0"
    assert env["NIGHT_MUSE_FALLBACK"] == "0"


def test_quota_tripped_matrix(tmp_path):
    mod = _load_module()
    wt = tmp_path / "wt"
    _write_cooldown_marker(mod.quota_marker_path(wt))
    _write_cooldown_marker(mod.muse_quota_marker_path(wt))
    args = mod.parse_args([])

    # Success and timeout never trip, even with markers present.
    assert mod._quota_tripped(0, wt, args, cooldown_active=False, muse_cooldown_active=False) == (False, False)
    assert mod._quota_tripped(124, wt, args, cooldown_active=False, muse_cooldown_active=False) == (False, False)
    # Non-zero/non-timeout with markers and no prior cooldown trips both.
    assert mod._quota_tripped(1, wt, args, cooldown_active=False, muse_cooldown_active=False) == (True, True)
    # Already-cooling lanes do not re-trip.
    assert mod._quota_tripped(1, wt, args, cooldown_active=True, muse_cooldown_active=True) == (False, False)
    # Explicit model suppresses the mid-run retry decision.
    model_args = mod.parse_args(["--model", "some/model"])
    assert mod._quota_tripped(1, wt, model_args, cooldown_active=False, muse_cooldown_active=False) == (False, False)


def test_log_dry_run_reports_missing_worktree_and_m2(tmp_path, monkeypatch, caplog):
    mod = _load_module()
    monkeypatch.delenv("NIGHT_M2_REPO", raising=False)
    wt = tmp_path / "absent-wt"
    args = mod.parse_args(["--worktree", str(wt), "--prompt", "hi"])
    import logging as _logging
    with caplog.at_level(_logging.INFO):
        mod._log_dry_run(args, ["opencode", "run", "hi"], {}, wt, "main", wt / "scratch" / "night-report.md")
    text = caplog.text
    assert "dry-run: would invoke" in text
    assert "worktree does not exist yet; would create from origin/main" in text
    assert "m2 isolation=" in text
    # Logging only: nothing was created.
    assert not wt.exists()


def test_prepare_worktree_no_create_paths(tmp_path, monkeypatch):
    mod = _load_module()
    seed = _seed_repo(tmp_path)
    wt = tmp_path / "wt"
    args = mod.parse_args(["--worktree", str(wt), "--no-worktree-create"])
    assert mod._prepare_worktree(args, wt, "main", seed) is False

    mod.ensure_worktree(wt, "main", seed, sync_from_local=True)
    assert mod._prepare_worktree(args, wt, "main", seed) is True


def test_prepare_m2_isolation_disabled_creates_nothing(tmp_path, monkeypatch):
    mod = _load_module()
    def _boom(*a, **kw):  # pragma: no cover - tripwire
        raise AssertionError("m2 repo must not be created when isolation is disabled")
    monkeypatch.setattr(mod, "ensure_night_m2_repo", _boom)
    wt = tmp_path / "wt"
    args = mod.parse_args(["--no-m2-isolate"])
    mod._prepare_m2_isolation(args, {}, wt)
    assert not (wt / "tmp").exists()


def test_invoke_with_quota_retry_no_trip_single_run(tmp_path, monkeypatch):
    mod = _load_module()
    wt = tmp_path / "wt"
    args = mod.parse_args([])
    calls: list = []
    monkeypatch.setattr(
        mod, "_run_opencode_with_timeout",
        lambda cmd, *, cwd, env, timeout_secs: calls.append(dict(env)) or 7,
    )
    rc = mod._invoke_with_quota_retry(
        args, ["opencode"], {}, wt, "main", wt / "r.md",
        cooldown_active=False, muse_cooldown_active=False, timeout_secs=5,
    )
    assert rc == 7
    assert len(calls) == 1


def test_verify_worktree_uc_seal(tmp_path, monkeypatch):
    mod = _load_module()
    wt = tmp_path / "wt"
    wt.mkdir()

    class _FakeHelper:
        def __init__(self, ok: bool, msg: str) -> None:
            self._ok = ok
            self._msg = msg

        def verify_uc_seal(self, path):
            assert path == wt
            return self._ok, self._msg

    monkeypatch.setattr(mod, "_load_seed_helper", lambda: _FakeHelper(True, "ok"))
    assert mod.verify_worktree_uc_seal(wt) is True

    monkeypatch.setattr(mod, "_load_seed_helper", lambda: _FakeHelper(False, "bad sig"))
    assert mod.verify_worktree_uc_seal(wt) is False


def test_main_aborts_on_failed_uc_seal_preflight(tmp_path, monkeypatch):
    mod = _load_module()
    wt = tmp_path / "wt"
    signers = wt / ".hashseal" / "allowed_signers"
    signers.parent.mkdir(parents=True)
    signers.write_text("signer ssh-ed25519 AAAA\n", encoding="utf-8")

    monkeypatch.setattr(mod, "resolve_worktree", lambda args: wt)
    monkeypatch.setattr(mod, "resolve_base_branch", lambda args: "main")
    monkeypatch.setattr(mod, "resolve_report_path", lambda args, w: w / "report.md")
    monkeypatch.setattr(mod, "build_opencode_command", lambda args, repo: ["opencode"])
    monkeypatch.setattr(mod, "ensure_gh_account", lambda *a, **kw: True)
    monkeypatch.setattr(mod, "_prepare_worktree", lambda *a, **kw: True)
    monkeypatch.setattr(mod, "verify_worktree_uc_seal", lambda w: False)

    invoked = False

    def _fail_if_called(*a, **kw):
        nonlocal invoked
        invoked = True
        return 0

    monkeypatch.setattr(mod, "_invoke_with_quota_retry", _fail_if_called)

    rc = mod.main([])
    assert rc == 2
    assert invoked is False
