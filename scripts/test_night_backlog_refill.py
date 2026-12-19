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
        now_fn=lambda: 500000.0,
    )
    assert rc == 0
    assert payload["status"] == "refill_completed"
    assert len(invoked) == 1
    assert (tmp_path / "night-refill.state").read_text(encoding="utf-8").strip() == "500000"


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
