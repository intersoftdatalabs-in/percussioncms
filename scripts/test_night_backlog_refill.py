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

"""Unit tests for scripts/night-backlog-refill.py."""

from __future__ import annotations

import importlib.util
from pathlib import Path
import sys

SCRIPT_PATH = Path(__file__).resolve().parent / "night-backlog-refill.py"


def _load_module():
    spec = importlib.util.spec_from_file_location("night_backlog_refill", SCRIPT_PATH)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    return mod


def test_is_actionable_issue_filters_blocked_in_progress_assigned_and_epics():
    mod = _load_module()
    assert mod.is_actionable_issue({"title": "Fix bug", "labels": [{"name": "p2"}], "assignees": []}) is True
    assert mod.is_actionable_issue({"title": "Fix bug", "labels": [{"name": "blocked"}], "assignees": []}) is False
    assert mod.is_actionable_issue({"title": "Fix bug", "labels": [{"name": "in progress"}], "assignees": []}) is False
    assert mod.is_actionable_issue({"title": "Fix bug", "labels": [{"name": "not safe for agents"}], "assignees": []}) is False
    assert mod.is_actionable_issue({"title": "Fix bug", "labels": [{"name": "migrated"}], "assignees": []}) is False
    assert mod.is_actionable_issue({"title": "Fix bug", "labels": [], "assignees": [{"login": "nate"}]}) is False
    assert mod.is_actionable_issue({"title": "[8.2] Template normalization (epic)", "labels": [], "assignees": []}) is False
    assert mod.is_actionable_issue({"title": "[8.2] Developer module — post-P0 follow-ons", "labels": [], "assignees": []}) is False


def test_is_debt_issue_and_product_actionable_classification():
    mod = _load_module()
    residual = {
        "title": "Residual: deployer: complexity.cognitive",
        "labels": [{"name": "p8"}, {"name": "tech-debt"}],
        "assignees": [],
    }
    assert mod.is_debt_issue(residual) is True
    assert mod.is_product_actionable_issue(residual) is False
    # p7/p8 priority alone is debt even without the tech-debt label (#8596 shape).
    assert mod.is_debt_issue({"title": "Residual: x", "labels": [{"name": "p8"}], "assignees": []}) is True
    # tech-debt label wins over a product priority.
    assert mod.is_debt_issue({"title": "x", "labels": [{"name": "p2"}, {"name": "tech-debt"}], "assignees": []}) is True
    product = {"title": "[4530] Next slice", "labels": [{"name": "p2"}, {"name": "enhancement"}], "assignees": []}
    assert mod.is_debt_issue(product) is False
    assert mod.is_product_actionable_issue(product) is True
    # Unlabeled-priority builder output still counts as product (conservative).
    assert mod.is_product_actionable_issue({"title": "Task", "labels": [], "assignees": []}) is True


def test_compute_refill_deficit_thresholds():
    mod = _load_module()
    assert mod.compute_refill_deficit(12, low_water=12, target=24, max_issues=18) == 0
    assert mod.compute_refill_deficit(15, low_water=12, target=24, max_issues=18) == 0
    assert mod.compute_refill_deficit(11, low_water=12, target=24, max_issues=18) == 13
    assert mod.compute_refill_deficit(2, low_water=12, target=24, max_issues=18) == 18


def test_is_in_cooldown(tmp_path):
    mod = _load_module()
    state = tmp_path / "night-refill.state"
    assert mod.is_in_cooldown(state, 21600, now=100000.0) == (False, 0)

    state.write_text("99000\n", encoding="utf-8")
    in_cd, rem = mod.is_in_cooldown(state, 21600, now=100000.0)
    assert in_cd is True
    assert rem == 20600

    assert mod.is_in_cooldown(state, 21600, now=121000.0) == (False, 0)

    state.write_text("not-a-number\n", encoding="utf-8")
    assert mod.is_in_cooldown(state, 21600, now=130000.0) == (False, 0)


def test_verify_gh_active_account_reads_full_multi_account_output():
    mod = _load_module()
    ok_out = (
        "github.com\n"
        "  ✓ Logged in to github.com account natechadwick-intsof (keyring)\n"
        "  - Active account: true\n"
        "  ✓ Logged in to github.com account monkeykinghq (keyring)\n"
        "  - Active account: false\n"
    )
    bad_out = (
        "github.com\n"
        "  ✓ Logged in to github.com account natechadwick-intsof (keyring)\n"
        "  - Active account: false\n"
        "  ✓ Logged in to github.com account monkeykinghq (keyring)\n"
        "  - Active account: true\n"
    )
    assert mod.verify_gh_active_account(ok_out, "natechadwick-intsof") is True
    assert mod.verify_gh_active_account(bad_out, "natechadwick-intsof") is False


def test_build_agy_command_omits_effort_by_default_and_supports_override():
    mod = _load_module()
    assert mod.build_agy_command("hello") == [
        "agy",
        "--mode",
        "auto",
        "--model",
        "gemini-helium-medium",
        "--print-timeout",
        "25m",
        "--output-format",
        "text",
        "--print=hello",
    ]
    assert mod.build_agy_command("hello", model="gemini-4-neon-high", effort="high") == [
        "agy",
        "--mode",
        "auto",
        "--model",
        "gemini-4-neon-high",
        "--effort",
        "high",
        "--print-timeout",
        "25m",
        "--output-format",
        "text",
        "--print=hello",
    ]


def test_run_refill_orchestration_gates_and_dry_run(tmp_path):
    mod = _load_module()
    ok_auth = lambda: "✓ Logged in to github.com account natechadwick-intsof\n- Active account: true\n"
    bad_auth = lambda: "✓ Logged in to github.com account monkeykinghq\n- Active account: true\n"

    rc, payload = mod.run_refill(
        repo="org/repo",
        low_water=12,
        target=24,
        max_issues=18,
        cooldown_secs=21600,
        state_dir=tmp_path,
        worktree=tmp_path,
        model="gemini-pro-orchestrator-neon",
        effort="high",
        timeout_secs=1800,
        expected_gh_account="natechadwick-intsof",
        get_auth_output=bad_auth,
    )
    assert rc == 2
    assert payload["status"] == "auth_blocked"

    invoked: list[list[str]] = []
    issues = [{"number": i, "title": f"Task {i}", "labels": [], "assignees": []} for i in range(1, 5)]
    rc, payload = mod.run_refill(
        repo="org/repo",
        low_water=12,
        target=24,
        max_issues=18,
        cooldown_secs=21600,
        state_dir=tmp_path,
        worktree=tmp_path,
        model="gemini-pro-orchestrator-neon",
        effort="high",
        timeout_secs=1800,
        expected_gh_account="natechadwick-intsof",
        dry_run=True,
        get_auth_output=ok_auth,
        fetch_open_issues=lambda r: issues,
        invoke_agy=lambda c, w, t, l: invoked.append(c) or 0,
    )
    assert rc == 0
    assert payload["status"] == "dry_run_would_refill"
    assert payload["deficit"] == 18
    assert invoked == []
    assert not (tmp_path / "night-refill.state").exists()

    rc, payload = mod.run_refill(
        repo="org/repo",
        low_water=12,
        target=24,
        max_issues=18,
        cooldown_secs=21600,
        state_dir=tmp_path,
        worktree=tmp_path,
        model="gemini-pro-orchestrator-neon",
        effort="high",
        timeout_secs=1800,
        expected_gh_account="natechadwick-intsof",
        dry_run=False,
        get_auth_output=ok_auth,
        fetch_open_issues=lambda r: issues,
        invoke_agy=lambda c, w, t, l: invoked.append(c) or 0,
        run_command=_no_drafts_run_command,
        now_fn=lambda: 500000.0,
    )
    assert rc == 0
    assert payload["status"] == "refill_completed"
    assert len(invoked) == 1
    assert (tmp_path / "night-refill.state").read_text(encoding="utf-8").strip() == "500000"


def test_run_refill_deficit_ignores_actionable_debt(tmp_path):
    """Regression (2026-12-20): p8 Residual debt must not suppress the refill.

    Live shape that night: actionable total 16-21 (above low-water 12) but
    only ~4 product slices open — every cycle returned above_low_water and
    the FAT product refill never fired.
    """
    mod = _load_module()
    ok_auth = lambda: "✓ Logged in to github.com account natechadwick-intsof\n- Active account: true\n"
    product = [
        {"number": i, "title": f"[4530] Slice {i}", "labels": [{"name": "p2"}], "assignees": []}
        for i in range(1, 5)
    ]
    debt = [
        {
            "number": 100 + i,
            "title": f"Residual: module-{i}: complexity.cognitive",
            "labels": [{"name": "p8"}, {"name": "tech-debt"}],
            "assignees": [],
        }
        for i in range(16)
    ]
    rc, payload = mod.run_refill(
        repo="org/repo",
        low_water=12,
        target=24,
        max_issues=18,
        cooldown_secs=21600,
        state_dir=tmp_path,
        worktree=tmp_path,
        model="gemini-pro-orchestrator-neon",
        effort="",
        timeout_secs=1800,
        expected_gh_account="natechadwick-intsof",
        dry_run=True,
        get_auth_output=ok_auth,
        fetch_open_issues=lambda r: product + debt,
    )
    assert rc == 0
    assert payload["status"] == "dry_run_would_refill"
    assert payload["actionable_count"] == 4
    assert payload["actionable_debt_count"] == 16
    assert payload["actionable_total_count"] == 20
    assert payload["deficit"] == 18

    # Product at/above low-water still suppresses, with debt audited separately.
    product12 = product + [
        {"number": 50 + i, "title": f"[1690] Slice {i}", "labels": [{"name": "p2"}], "assignees": []}
        for i in range(8)
    ]
    rc, payload = mod.run_refill(
        repo="org/repo",
        low_water=12,
        target=24,
        max_issues=18,
        cooldown_secs=21600,
        state_dir=tmp_path,
        worktree=tmp_path,
        model="gemini-pro-orchestrator-neon",
        effort="",
        timeout_secs=1800,
        expected_gh_account="natechadwick-intsof",
        dry_run=True,
        get_auth_output=ok_auth,
        fetch_open_issues=lambda r: product12 + debt,
    )
    assert rc == 0
    assert payload["status"] == "above_low_water"
    assert payload["actionable_count"] == 12
    assert payload["actionable_debt_count"] == 16

    # Completed payloads carry the same auditable breakdown.
    rc, payload = mod.run_refill(
        repo="org/repo",
        low_water=12,
        target=24,
        max_issues=18,
        cooldown_secs=21600,
        state_dir=tmp_path,
        worktree=tmp_path,
        model="gemini-pro-orchestrator-neon",
        effort="",
        timeout_secs=1800,
        expected_gh_account="natechadwick-intsof",
        dry_run=False,
        get_auth_output=ok_auth,
        fetch_open_issues=lambda r: product + debt,
        invoke_agy=lambda c, w, t, l: 0,
        run_command=_no_drafts_run_command,
    )
    assert rc == 0
    assert payload["status"] == "refill_completed"
    assert payload["actionable_count"] == 4
    assert payload["actionable_debt_count"] == 16
    assert payload["actionable_total_count"] == 20


def test_run_refill_does_not_stamp_cooldown_on_failure(tmp_path):
    mod = _load_module()
    ok_auth = lambda: "✓ Logged in to github.com account natechadwick-intsof\n- Active account: true\n"
    issues = [{"number": 1, "title": "Task 1", "labels": [], "assignees": []}]

    rc, payload = mod.run_refill(
        repo="org/repo",
        low_water=12,
        target=24,
        max_issues=18,
        cooldown_secs=21600,
        state_dir=tmp_path,
        worktree=tmp_path,
        model="gemini-pro-orchestrator-neon",
        effort="high",
        timeout_secs=1800,
        expected_gh_account="natechadwick-intsof",
        dry_run=False,
        get_auth_output=ok_auth,
        fetch_open_issues=lambda r: issues,
        invoke_agy=lambda c, w, t, l: 1,
        now_fn=lambda: 600000.0,
    )
    assert rc == 1
    assert payload["status"] == "refill_failed"
    assert payload["runner"] == "codex"
    assert payload["fallback_used"] is True
    assert payload["agy_exit_code"] == 1
    assert not (tmp_path / "night-refill.state").exists()


def test_build_codex_command_defaults_and_overrides():
    mod = _load_module()
    assert mod.build_codex_command("hello") == [
        "codex",
        "exec",
        "--sandbox",
        "danger-full-access",
        "-c",
        "model_reasoning_effort=medium",
        "hello",
    ]
    assert mod.build_codex_command(
        "hello",
        model="gpt-5-codex",
        reasoning_effort="high",
        sandbox="workspace-write",
    ) == [
        "codex",
        "exec",
        "--sandbox",
        "workspace-write",
        "--model",
        "gpt-5-codex",
        "-c",
        "model_reasoning_effort=high",
        "hello",
    ]


def test_run_refill_falls_back_to_codex_when_agy_fails(tmp_path):
    mod = _load_module()
    ok_auth = lambda: "✓ Logged in to github.com account natechadwick-intsof\n- Active account: true\n"
    issues = [{"number": 1, "title": "Task 1", "labels": [], "assignees": []}]
    agy_calls: list[list[str]] = []
    codex_calls: list[list[str]] = []

    rc, payload = mod.run_refill(
        repo="org/repo",
        low_water=12,
        target=24,
        max_issues=18,
        cooldown_secs=21600,
        state_dir=tmp_path,
        worktree=tmp_path,
        model="gemini-pro-orchestrator-neon",
        effort="",
        timeout_secs=1800,
        expected_gh_account="natechadwick-intsof",
        dry_run=False,
        get_auth_output=ok_auth,
        fetch_open_issues=lambda r: issues,
        invoke_agy=lambda c, w, t, l: agy_calls.append(c) or 124,
        invoke_codex=lambda c, w, t, l: codex_calls.append(c) or 0,
        run_command=_no_drafts_run_command,
        now_fn=lambda: 700000.0,
    )
    assert rc == 0
    assert payload["status"] == "refill_completed"
    assert payload["runner"] == "codex"
    assert payload["fallback_used"] is True
    assert payload["agy_exit_code"] == 124
    assert len(agy_calls) == 1
    assert len(codex_calls) == 1
    assert codex_calls[0][:4] == ["codex", "exec", "--sandbox", "danger-full-access"]
    assert "Co-Authored by Codex CLI" in codex_calls[0][-1]
    assert (tmp_path / "night-refill.state").read_text(encoding="utf-8").strip() == "700000"


def test_run_refill_no_codex_fallback_stops_after_agy_failure(tmp_path):
    mod = _load_module()
    ok_auth = lambda: "✓ Logged in to github.com account natechadwick-intsof\n- Active account: true\n"
    issues = [{"number": 1, "title": "Task 1", "labels": [], "assignees": []}]
    codex_calls: list[list[str]] = []

    rc, payload = mod.run_refill(
        repo="org/repo",
        low_water=12,
        target=24,
        max_issues=18,
        cooldown_secs=21600,
        state_dir=tmp_path,
        worktree=tmp_path,
        model="gemini-pro-orchestrator-neon",
        effort="",
        timeout_secs=1800,
        expected_gh_account="natechadwick-intsof",
        enable_codex_fallback=False,
        dry_run=False,
        get_auth_output=ok_auth,
        fetch_open_issues=lambda r: issues,
        invoke_agy=lambda c, w, t, l: 1,
        invoke_codex=lambda c, w, t, l: codex_calls.append(c) or 0,
    )
    assert rc == 1
    assert payload["status"] == "refill_failed"
    assert payload["runner"] == "agy"
    assert payload["fallback_used"] is False
    assert codex_calls == []


def test_run_cli_subprocess_returns_127_on_missing_binary(tmp_path):
    mod = _load_module()
    log_file = tmp_path / "night-refill.log"
    rc = mod._run_cli_subprocess(
        ["definitely-missing-agy-binary-xyz"],
        tmp_path,
        10,
        log_file,
        label="agy",
        deficit=3,
        now_fn=lambda: 123.0,
    )
    assert rc == 127
    assert "command not found" in log_file.read_text(encoding="utf-8")


def test_parse_agy_quota_reset_secs():
    mod = _load_module()
    err = "Print mode: run ended with error: Individual quota reached. Resets in 8h10m40s."
    assert mod.parse_agy_quota_reset_secs(err) == 8 * 3600 + 10 * 60 + 40
    assert mod.parse_agy_quota_reset_secs("Individual quota reached. Resets in 45m") == 45 * 60
    assert (
        mod.parse_agy_quota_reset_secs('"status": "RESOURCE_EXHAUSTED"')
        == mod.AGY_QUOTA_DEFAULT_COOLDOWN_SECS
    )
    assert mod.parse_agy_quota_reset_secs("some other failure") is None


def test_agy_quota_marker_roundtrip(tmp_path):
    mod = _load_module()
    marker = tmp_path / "agy-quota.json"
    assert mod.agy_quota_cooldown_remaining(marker, 1000.0) == 0
    mod.write_agy_quota_marker(marker, 600, 1000.0)
    assert mod.agy_quota_cooldown_remaining(marker, 1100.0) == 500
    assert mod.agy_quota_cooldown_remaining(marker, 1700.0) == 0
    marker.write_text("not json", encoding="utf-8")
    assert mod.agy_quota_cooldown_remaining(marker, 1100.0) == 0


def _refill_kwargs(tmp_path, mod, **over):
    kwargs = dict(
        repo="o/r",
        low_water=5,
        target=10,
        max_issues=5,
        cooldown_secs=0,
        state_dir=tmp_path / "state",
        worktree=tmp_path / "wt",
        model="m",
        effort="",
        timeout_secs=5,
        expected_gh_account="acct",
        get_auth_output=lambda: "Logged in to github.com account acct\n  - Active account: true\n",
        fetch_open_issues=lambda repo: [],
        run_command=lambda cmd, cwd: (0, "", ""),
        now_fn=lambda: 5000.0,
    )
    kwargs.update(over)
    return kwargs


def test_run_refill_quota_error_writes_marker_and_next_run_skips_agy(tmp_path):
    mod = _load_module()
    agy_calls, codex_calls = [], []

    def quota_agy(cmd, cwd, t, log):
        agy_calls.append(cmd)
        with log.open("a", encoding="utf-8") as fh:
            fh.write("Individual quota reached. Resets in 2h0m0s.\n")
        return 1

    kw = _refill_kwargs(
        tmp_path,
        mod,
        invoke_agy=quota_agy,
        invoke_codex=lambda c, w, t, l: codex_calls.append(c) or 0,
    )
    rc, payload = mod.run_refill(**kw, force=True)
    assert rc == 0 and payload["fallback_used"] is True
    assert len(agy_calls) == 1 and len(codex_calls) == 1
    marker = tmp_path / "state" / mod.AGY_QUOTA_MARKER_FILENAME
    assert mod.agy_quota_cooldown_remaining(marker, 5000.0) == 7200

    # Second run inside the cooldown: agy is skipped, codex still runs.
    rc2, payload2 = mod.run_refill(**kw, force=True)
    assert rc2 == 0
    assert len(agy_calls) == 1 and len(codex_calls) == 2
    assert payload2["agy_exit_code"] == mod.AGY_QUOTA_SKIP_RC
    assert payload2["agy_skipped_quota"] is True


def test_run_refill_non_quota_failure_does_not_write_marker(tmp_path):
    mod = _load_module()
    kw = _refill_kwargs(
        tmp_path,
        mod,
        invoke_agy=lambda c, w, t, l: 1,
        invoke_codex=lambda c, w, t, l: 0,
    )
    mod.run_refill(**kw, force=True)
    assert not (tmp_path / "state" / mod.AGY_QUOTA_MARKER_FILENAME).exists()


DRAFT_DIR = "openspec/changes/refill-20261220-explorer-developer"
DRAFT_PORCELAIN_Z = (
    "\0".join(
        [
            f"?? {DRAFT_DIR}/proposal.md",
            f"?? {DRAFT_DIR}/design.md",
            f"?? {DRAFT_DIR}/tasks.md",
            f"?? {DRAFT_DIR}/analysis.md",
            "?? openspec/changes/some-other-change/x.md",
            f" M {DRAFT_DIR}/tasks.md",
            f"R  {DRAFT_DIR}/analysis.md",
            "openspec/changes/refill-20261219-old/analysis.md",
        ]
    )
    + "\0"
)


def _no_drafts_run_command(cmd, cwd):
    return (0, "", "")


def _fake_spec_pr_runner(
    calls,
    *,
    porcelain=DRAFT_PORCELAIN_Z,
    fail_step=None,
    detached_oid=None,
    taken_branches=(),
    remote_taken_branches=(),
):
    def run(cmd, cwd):
        calls.append(list(cmd))
        if cmd[:2] == ["git", "status"]:
            return (0, porcelain, "")
        if cmd[:2] == ["git", "symbolic-ref"]:
            return (1, "", "") if detached_oid else (0, "night-issue-prs\n", "")
        if cmd[:2] == ["git", "rev-parse"]:
            if len(cmd) > 2 and cmd[2] == "HEAD":
                return (0, detached_oid + "\n", "") if detached_oid else (1, "", "")
            name = cmd[3].removeprefix("refs/heads/") if len(cmd) > 3 else ""
            return (0, "abc\n", "") if name in taken_branches else (1, "", "unknown ref")
        if cmd[:2] == ["git", "ls-remote"]:
            name = cmd[-1]
            if name in remote_taken_branches:
                return (0, f"deadbeef\trefs/heads/{name}\n", "")
            return (0, "", "")
        if cmd[:2] == ["git", "push"] and fail_step == "push":
            return (1, "", "rejected")
        if cmd[:3] == ["gh", "pr", "create"]:
            if fail_step == "pr_create":
                return (1, "", "boom")
            return (0, "https://github.com/org/repo/pull/42\n", "")
        return (0, "", "")

    return run


def test_parse_refill_draft_paths_filters_and_dedupes():
    mod = _load_module()
    assert mod.parse_refill_draft_paths(DRAFT_PORCELAIN_Z) == [
        f"{DRAFT_DIR}/proposal.md",
        f"{DRAFT_DIR}/design.md",
        f"{DRAFT_DIR}/tasks.md",
        f"{DRAFT_DIR}/analysis.md",
    ]
    assert mod.parse_refill_draft_paths("") == []
    assert mod.parse_refill_draft_paths("?? README.md\0") == []
    # -z output never C-quotes, so spaced paths survive intact (finding: quoted-path drop).
    assert mod.parse_refill_draft_paths(f"?? {DRAFT_DIR}/my analysis.md\0") == [
        f"{DRAFT_DIR}/my analysis.md"
    ]


def test_commit_and_open_spec_pr_creates_branch_commit_push_pr(tmp_path):
    mod = _load_module()
    calls: list[list[str]] = []
    result = mod.commit_and_open_spec_pr(
        cwd=tmp_path,
        repo="org/repo",
        runner="agy",
        now_fn=lambda: 1797753600.0,
        run_command=_fake_spec_pr_runner(calls),
    )
    assert result["status"] == "created"
    assert result["branch"] == "docs/refill-20261220-explorer-developer"
    assert result["url"] == "https://github.com/org/repo/pull/42"
    assert result["drafts"] == ["refill-20261220-explorer-developer"]

    flat = [" ".join(c) for c in calls]
    assert any(c.startswith("git checkout -b docs/refill-20261220-explorer-developer") for c in flat)
    add_cmd = next(c for c in calls if c[:2] == ["git", "add"])
    # analysis.md (the future-run audit trail) is checked in with the draft.
    assert f"{DRAFT_DIR}/analysis.md" in add_cmd
    assert f"{DRAFT_DIR}/proposal.md" in add_cmd
    commit_cmd = next(c for c in calls if c[:2] == ["git", "commit"])
    # `--only` + explicit draft paths: unrelated pre-staged files must not be swept in.
    assert "--only" in commit_cmd and f"{DRAFT_DIR}/analysis.md" in commit_cmd
    assert any(a.startswith("docs(openspec): backlog-refill draft") for a in commit_cmd)
    assert any(c[:3] == ["git", "push", "-u"] for c in calls)
    pr_cmd = next(c for c in calls if c[:3] == ["gh", "pr", "create"])
    assert "--base" in pr_cmd and "main" in pr_cmd
    analysis_body = pr_cmd[-1]
    assert "analysis.md" in analysis_body
    # Original branch restored last.
    assert calls[-1] == ["git", "checkout", "night-issue-prs"]


def test_commit_and_open_spec_pr_no_drafts_and_failure_surface(tmp_path):
    mod = _load_module()
    calls: list[list[str]] = []
    result = mod.commit_and_open_spec_pr(
        cwd=tmp_path,
        repo="org/repo",
        runner="agy",
        run_command=_fake_spec_pr_runner(calls, porcelain=""),
    )
    assert result == {"status": "no_drafts"}
    assert not any(c[:2] == ["git", "checkout"] and "-b" in c for c in calls)

    calls = []
    result = mod.commit_and_open_spec_pr(
        cwd=tmp_path,
        repo="org/repo",
        runner="codex",
        run_command=_fake_spec_pr_runner(calls, fail_step="pr_create"),
    )
    assert result["status"] == "failed"
    assert result["step"] == "pr_create"
    assert "boom" in result["error"]
    assert result["drafts"] == ["refill-20261220-explorer-developer"]
    # Post-commit failure: HEAD stays on the docs branch (draft recoverable there).
    assert calls[-1][:3] == ["gh", "pr", "create"]
    assert ["git", "checkout", "night-issue-prs"] not in calls


def test_build_refill_prompt_requires_analysis_and_host_checkin():
    mod = _load_module()
    prompt = mod.build_refill_prompt("org/repo", 3, [], 2, runner="agy")
    assert "analysis.md" in prompt
    assert "prior committed refill drafts" in prompt
    assert "host script checks them in" in prompt
    assert "Do NOT commit or push anything yourself" in prompt


def test_run_refill_checks_in_spec_draft_on_success(tmp_path):
    mod = _load_module()
    ok_auth = lambda: "✓ Logged in to github.com account natechadwick-intsof\n- Active account: true\n"
    issues = [{"number": 1, "title": "Task 1", "labels": [], "assignees": []}]
    calls: list[list[str]] = []
    rc, payload = mod.run_refill(
        repo="org/repo",
        low_water=12,
        target=24,
        max_issues=18,
        cooldown_secs=21600,
        state_dir=tmp_path,
        worktree=tmp_path,
        model="gemini-pro-orchestrator-neon",
        effort="",
        timeout_secs=1800,
        expected_gh_account="natechadwick-intsof",
        dry_run=False,
        get_auth_output=ok_auth,
        fetch_open_issues=lambda r: issues,
        invoke_agy=lambda c, w, t, l: 0,
        run_command=_fake_spec_pr_runner(calls),
        now_fn=lambda: 1797753600.0,
    )
    assert rc == 0
    assert payload["status"] == "refill_completed"
    assert payload["spec_pr_status"] == "created"
    assert payload["spec_pr_branch"] == "docs/refill-20261220-explorer-developer"
    assert payload["spec_pr_url"] == "https://github.com/org/repo/pull/42"


def test_run_refill_spec_pr_failure_is_not_false_green(tmp_path):
    """Check-in failure: distinct status, non-zero rc, cooldown NOT stamped."""
    mod = _load_module()
    ok_auth = lambda: "✓ Logged in to github.com account natechadwick-intsof\n- Active account: true\n"
    issues = [{"number": 1, "title": "Task 1", "labels": [], "assignees": []}]
    calls: list[list[str]] = []
    rc, payload = mod.run_refill(
        repo="org/repo",
        low_water=12,
        target=24,
        max_issues=18,
        cooldown_secs=21600,
        state_dir=tmp_path,
        worktree=tmp_path,
        model="gemini-pro-orchestrator-neon",
        effort="",
        timeout_secs=1800,
        expected_gh_account="natechadwick-intsof",
        dry_run=False,
        get_auth_output=ok_auth,
        fetch_open_issues=lambda r: issues,
        invoke_agy=lambda c, w, t, l: 0,
        run_command=_fake_spec_pr_runner(calls, fail_step="push"),
        now_fn=lambda: 1797753600.0,
    )
    assert rc == 1
    assert payload["status"] == "refill_completed_spec_pr_failed"
    assert payload["spec_pr_status"] == "failed"
    assert payload["spec_pr_branch"] == "docs/refill-20261220-explorer-developer"
    assert not (tmp_path / "night-refill.state").exists()


def test_commit_and_open_spec_pr_detached_head_restores_oid(tmp_path):
    mod = _load_module()
    calls: list[list[str]] = []
    oid = "deadbeefcafe1234"
    result = mod.commit_and_open_spec_pr(
        cwd=tmp_path,
        repo="org/repo",
        runner="agy",
        run_command=_fake_spec_pr_runner(calls, detached_oid=oid),
    )
    assert result["status"] == "created"
    assert calls[-1] == ["git", "checkout", oid]


def test_commit_and_open_spec_pr_branch_collision_suffixes(tmp_path):
    mod = _load_module()
    base = "docs/refill-20261220-explorer-developer"
    # Locally taken.
    calls: list[list[str]] = []
    result = mod.commit_and_open_spec_pr(
        cwd=tmp_path,
        repo="org/repo",
        runner="agy",
        run_command=_fake_spec_pr_runner(calls, taken_branches={base}),
    )
    assert result["branch"] == f"{base}-2"
    # Remote-only taken (pruned locally): ls-remote probe must catch it.
    calls = []
    result = mod.commit_and_open_spec_pr(
        cwd=tmp_path,
        repo="org/repo",
        runner="agy",
        run_command=_fake_spec_pr_runner(calls, remote_taken_branches={base}),
    )
    assert result["branch"] == f"{base}-2"


def test_commit_and_open_spec_pr_multi_draft_branch_name(tmp_path):
    mod = _load_module()
    porcelain = (
        "?? openspec/changes/refill-20261220-a/proposal.md\0"
        "?? openspec/changes/refill-20261220-b/analysis.md\0"
    )
    calls: list[list[str]] = []
    result = mod.commit_and_open_spec_pr(
        cwd=tmp_path,
        repo="org/repo",
        runner="agy",
        now_fn=lambda: 1797753600.0,
        run_command=_fake_spec_pr_runner(calls, porcelain=porcelain),
    )
    assert result["status"] == "created"
    assert result["branch"] == "docs/refill-20261220"


def test_run_refill_codex_success_checks_in_spec_draft(tmp_path):
    mod = _load_module()
    ok_auth = lambda: "✓ Logged in to github.com account natechadwick-intsof\n- Active account: true\n"
    issues = [{"number": 1, "title": "Task 1", "labels": [], "assignees": []}]
    calls: list[list[str]] = []
    rc, payload = mod.run_refill(
        repo="org/repo",
        low_water=12,
        target=24,
        max_issues=18,
        cooldown_secs=21600,
        state_dir=tmp_path,
        worktree=tmp_path,
        model="gemini-pro-orchestrator-neon",
        effort="",
        timeout_secs=1800,
        expected_gh_account="natechadwick-intsof",
        dry_run=False,
        get_auth_output=ok_auth,
        fetch_open_issues=lambda r: issues,
        invoke_agy=lambda c, w, t, l: 1,
        invoke_codex=lambda c, w, t, l: 0,
        run_command=_fake_spec_pr_runner(calls),
        now_fn=lambda: 1797753600.0,
    )
    assert rc == 0
    assert payload["status"] == "refill_completed"
    assert payload["runner"] == "codex"
    assert payload["spec_pr_status"] == "created"
    assert (tmp_path / "night-refill.state").exists()


def test_commit_and_open_spec_pr_real_git_commits_only_drafts(tmp_path):
    """Real-git behavioral test: pre-staged unrelated files must not be swept in."""
    import shutil
    import subprocess

    if shutil.which("git") is None:
        import pytest

        pytest.skip("git not available")
    mod = _load_module()
    repo = tmp_path / "repo"
    repo.mkdir()

    def git(*args):
        proc = subprocess.run(
            ["git", *args], cwd=str(repo), capture_output=True, text=True, check=False
        )
        assert proc.returncode == 0, proc.stderr
        return proc.stdout

    git("init", "-b", "main")
    git("config", "user.email", "test@example.com")
    git("config", "user.name", "Tester")
    (repo / "README.md").write_text("seed\n", encoding="utf-8")
    git("add", "README.md")
    git("commit", "-m", "seed")

    draft = repo / DRAFT_DIR
    draft.mkdir(parents=True)
    for name in ("proposal.md", "design.md", "tasks.md", "analysis.md"):
        (draft / name).write_text(f"# {name}\n", encoding="utf-8")
    unrelated = repo / "unrelated.txt"
    unrelated.write_text("keep me staged\n", encoding="utf-8")
    git("add", "unrelated.txt")

    gh_calls: list[list[str]] = []

    def run(cmd, cwd):
        if cmd[0] == "gh":
            gh_calls.append(list(cmd))
            return (0, "https://github.com/org/repo/pull/99\n", "")
        if cmd[:2] == ["git", "push"]:
            return (0, "", "")
        if cmd[:2] == ["git", "ls-remote"]:
            return (0, "", "")
        return mod._default_run_command(cmd, cwd)

    result = mod.commit_and_open_spec_pr(cwd=repo, repo="org/repo", runner="agy", run_command=run)
    assert result["status"] == "created", result
    assert result["branch"] == "docs/refill-20261220-explorer-developer"

    committed = git("show", "--name-only", "--pretty=format:", result["branch"])
    committed_files = sorted(line for line in committed.splitlines() if line.strip())
    assert committed_files == sorted(
        f"{DRAFT_DIR}/{name}" for name in ("proposal.md", "design.md", "tasks.md", "analysis.md")
    )
    # Unrelated file was pre-staged before the run and must remain uncommitted.
    status = git("status", "--porcelain=v1", "-z")
    assert "unrelated.txt" in status
    assert "unrelated.txt" not in committed_files
    # Back on the original branch.
    assert git("symbolic-ref", "--short", "HEAD").strip() == "main"
    assert gh_calls and gh_calls[0][:3] == ["gh", "pr", "create"]


def test_classify_open_issues_and_counts_helper():
    mod = _load_module()
    issues = [
        {"number": 1, "title": "[4530] Slice", "labels": [{"name": "p2"}], "assignees": []},
        {"number": 2, "title": "Residual: x: complexity.cognitive", "labels": [{"name": "p8"}], "assignees": []},
        {"number": 3, "title": "[8.2] Epic tracker", "labels": [{"name": "p2"}], "assignees": []},
        {"number": 4, "title": "Blocked slice", "labels": [{"name": "blocked"}], "assignees": []},
    ]
    actionable, actionable_all, epics, deficit = mod._classify_open_issues(
        issues, low_water=12, target=24, max_issues=18
    )
    assert [i["number"] for i in actionable] == [1]
    assert [i["number"] for i in actionable_all] == [1, 2]
    assert [i["number"] for i in epics] == [3]
    assert deficit == 18
    assert mod._actionable_counts(actionable, actionable_all) == {
        "actionable_count": 1,
        "actionable_debt_count": 1,
        "actionable_total_count": 2,
    }


def test_dry_run_payload_codex_preview_gated_by_fallback(tmp_path):
    mod = _load_module()
    base = dict(
        deficit=3,
        epics=[{"number": 9, "title": "Epic"}],
        actionable=[{"number": 1}],
        actionable_all=[{"number": 1}, {"number": 2}],
        low_water=12,
        target=24,
        cwd=tmp_path,
        cmd=["agy", "--print=hello"],
        codex_model="",
        codex_effort="medium",
        codex_sandbox="danger-full-access",
    )
    with_preview = mod._dry_run_payload(**base, enable_codex_fallback=True)
    assert with_preview["status"] == "dry_run_would_refill"
    assert with_preview["epics"] == [9]
    assert with_preview["agy_cmd_preview"] == ["agy", "--print=<prompt>"]
    assert with_preview["codex_cmd_preview"][-1] == "<prompt>"
    assert "codex_cmd_preview" not in mod._dry_run_payload(**base, enable_codex_fallback=False)


def test_resolve_runners_precedence_and_default_agy(tmp_path):
    mod = _load_module()
    agy = lambda c, w, t, l: 0  # noqa: E731
    codex = lambda c, w, t, l: 0  # noqa: E731
    resolved_agy, resolved_codex = mod._resolve_runners(agy, codex, deficit=1, now_fn=lambda: 0.0)
    assert resolved_agy is agy and resolved_codex is codex
    resolved_agy, resolved_codex = mod._resolve_runners(agy, None, deficit=1, now_fn=lambda: 0.0)
    assert resolved_agy is agy and resolved_codex is agy
    resolved_agy, resolved_codex = mod._resolve_runners(None, codex, deficit=1, now_fn=lambda: 0.0)
    assert resolved_codex is codex
    # Default agy runner really shells out via _run_cli_subprocess (127 on missing binary).
    log_file = tmp_path / "r.log"
    assert resolved_agy(["definitely-missing-agy-binary-xyz"], tmp_path, 5, log_file) == 127
    assert "command not found" in log_file.read_text(encoding="utf-8")


def test_run_agy_with_quota_skips_runner_when_marker_active(tmp_path):
    mod = _load_module()
    calls: list = []
    mod.write_agy_quota_marker(tmp_path / mod.AGY_QUOTA_MARKER_FILENAME, 600, 5000.0)
    rc, remaining = mod._run_agy_with_quota(
        state_dir=tmp_path,
        log_file=tmp_path / "r.log",
        cmd=["agy"],
        cwd=tmp_path,
        timeout_secs=5,
        agy_runner=lambda c, w, t, l: calls.append(c) or 0,
        now_fn=lambda: 5000.0,
    )
    assert rc == mod.AGY_QUOTA_SKIP_RC
    assert remaining == 600
    assert calls == []


def test_spec_pr_draft_names_and_base_branch_helpers():
    mod = _load_module()
    drafts = [f"{DRAFT_DIR}/b.md", f"{DRAFT_DIR}/a.md", f"{DRAFT_DIR}/a.md"]
    assert mod._spec_pr_draft_names(drafts) == ["refill-20261220-explorer-developer"]
    assert mod._spec_pr_draft_names(
        ["openspec/changes/refill-20261220-b/x.md", "openspec/changes/refill-20261220-a/x.md"]
    ) == ["refill-20261220-a", "refill-20261220-b"]
    assert (
        mod._spec_pr_base_branch(["refill-20261220-a"], "20261220")
        == "docs/refill-20261220-a"
    )
    assert mod._spec_pr_base_branch(["a", "b"], "20261220") == "docs/refill-20261220"


def test_original_head_target_branch_detached_and_restore_head(tmp_path):
    mod = _load_module()
    calls: list = []
    assert mod._original_head_target(_fake_spec_pr_runner(calls), tmp_path) == "night-issue-prs"
    assert not any(c[:2] == ["git", "rev-parse"] and c[2] == "HEAD" for c in calls)

    calls = []
    detached = "deadbeefcafe1234"
    target = mod._original_head_target(
        _fake_spec_pr_runner(calls, detached_oid=detached), tmp_path
    )
    assert target == detached

    def empty_branch_run(cmd, cwd):
        calls.append(list(cmd))
        if cmd[:2] == ["git", "symbolic-ref"]:
            return (0, "\n", "")
        if cmd[:2] == ["git", "rev-parse"]:
            return (0, "cafe\n", "")
        return (0, "", "")

    calls = []
    # rc==0 but empty branch name still falls through to the oid probe (pre-refactor behavior).
    assert mod._original_head_target(empty_branch_run, tmp_path) == "cafe"

    calls = []
    assert mod._restore_head(_fake_spec_pr_runner(calls), tmp_path, "") == ""
    assert calls == []
    calls = []
    assert mod._restore_head(_fake_spec_pr_runner(calls), tmp_path, "night-issue-prs") == ""
    assert calls[-1] == ["git", "checkout", "night-issue-prs"]

    def failing_restore(cmd, cwd):
        return (1, "", "x" * 600)

    err = mod._restore_head(failing_restore, tmp_path, "main")
    assert err == "x" * 500


def test_choose_unique_spec_branch_free_local_remote_and_exhausted(tmp_path):
    mod = _load_module()
    base = "docs/refill-20261220-explorer-developer"
    assert mod._choose_unique_spec_branch(_fake_spec_pr_runner([]), tmp_path, base) == base
    assert (
        mod._choose_unique_spec_branch(
            _fake_spec_pr_runner([], taken_branches={base}), tmp_path, base
        )
        == f"{base}-2"
    )
    assert (
        mod._choose_unique_spec_branch(
            _fake_spec_pr_runner([], remote_taken_branches={base}), tmp_path, base
        )
        == f"{base}-2"
    )
    all_taken = {base} | {f"{base}-{n}" for n in range(2, 11)}
    assert (
        mod._choose_unique_spec_branch(
            _fake_spec_pr_runner([], taken_branches=all_taken), tmp_path, base
        )
        is None
    )
    assert mod._spec_pr_branch_taken(_fake_spec_pr_runner([]), tmp_path, base) is False
    assert (
        mod._spec_pr_branch_taken(
            _fake_spec_pr_runner([], remote_taken_branches={base}), tmp_path, base
        )
        is True
    )


def test_spec_pr_failure_restores_only_pre_commit(tmp_path):
    mod = _load_module()
    calls: list = []

    def run_ok(cmd, cwd):
        calls.append(list(cmd))
        return (0, "", "")

    pre = mod._spec_pr_failure(
        run_ok, tmp_path, "main", "docs/x", ["refill-x"], "git_add", " boom ", committed=False
    )
    assert pre == {
        "status": "failed",
        "step": "git_add",
        "branch": "docs/x",
        "drafts": ["refill-x"],
        "error": "boom",
    }
    assert calls == [["git", "checkout", "main"]]

    calls = []
    post = mod._spec_pr_failure(
        run_ok, tmp_path, "main", "docs/x", ["refill-x"], "pr_create", "boom", committed=True
    )
    assert post["step"] == "pr_create"
    assert calls == []

    def run_restore_fails(cmd, cwd):
        calls.append(list(cmd))
        return (1, "", "restore boom")

    calls = []
    failed_restore = mod._spec_pr_failure(
        run_restore_fails, tmp_path, "main", "docs/x", ["refill-x"], "git_add", "boom", committed=False
    )
    assert failed_restore["restore_error"] == "restore boom"


def test_spec_pr_commit_texts_and_body_per_runner():
    mod = _load_module()
    names = ["refill-20261220-a", "refill-20261220-b"]
    footer, title, commit_body = mod._spec_pr_commit_texts("agy", names)
    assert footer == mod.AGY_RUNNER_FOOTER.strip("`")
    assert title == "docs(openspec): backlog-refill draft refill-20261220-a, refill-20261220-b"
    assert "(runner: agy)" in commit_body
    assert "analysis.md" in commit_body

    codex_footer, _, codex_body_text = mod._spec_pr_commit_texts("codex", names[:1])
    assert codex_footer == mod.CODEX_RUNNER_FOOTER.strip("`")
    assert "(runner: codex)" in codex_body_text

    drafts = ["openspec/changes/refill-20261220-a/proposal.md"]
    body = mod._spec_pr_body("agy", footer, drafts)
    assert "(runner: agy)" in body
    assert f"- `{drafts[0]}`" in body
    assert "analysis.md" in body
    assert body.endswith(f"{footer}\n")
