#!/usr/bin/env python3
# -*- coding: utf-8 -*-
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
"""Tests for night-loop-tick.sh wedge guards and the gh pre-flight in
night-loop-iteration.sh (2026-12-23)."""
from __future__ import annotations

import os
import subprocess
import sys
import time
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
TICK_SH = REPO_ROOT / "scripts" / "night-loop-tick.sh"
ITERATION_SH = REPO_ROOT / "scripts" / "night-loop-iteration.sh"


pytestmark = pytest.mark.skipif(os.name == "nt", reason="POSIX shell script tests")


def _spawn_mock_iteration() -> int:
    # Double-fork so PID 1 adopts the mock process (no unreaped zombie under pytest),
    # matching how night-loop-tick.sh runs night-loop-iteration.sh in production.
    code = (
        "import subprocess; "
        "p = subprocess.Popen(['bash', '-c', 'sleep 60; true # night-loop-iteration'], "
        "stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, "
        "start_new_session=True); "
        "print(p.pid)"
    )
    out = subprocess.check_output([sys.executable, "-c", code], text=True).strip()
    return int(out)


def test_tick_kills_process_when_max_cycle_exceeded(tmp_path: Path) -> None:
    statedir = tmp_path / "state"
    lock = statedir / "night-loop.lock"
    lock.mkdir(parents=True)
    log = statedir / "night-loop.log"
    log.write_text("fresh\n", encoding="utf-8")

    pid = _spawn_mock_iteration()
    try:
        old_start = int(time.time()) - 500
        (lock / "pid").write_text(f"{pid} {old_start}\n", encoding="utf-8")

        env = os.environ.copy()
        env["NIGHT_LOOP_STATE_DIR"] = str(statedir)
        env["NIGHT_WORKTREE_PATH"] = str(tmp_path / "wt")
        env["NIGHT_LOOP_MAX_CYCLE_SECS"] = "10"
        env["NIGHT_LOOP_WEDGE_SECS"] = "99999"

        res = subprocess.run(
            ["bash", str(TICK_SH)],
            env=env,
            capture_output=True,
            text=True,
            timeout=20,
            check=False,
        )
        assert res.returncode == 0
        assert "MAX_CYCLE exceeded" in res.stdout
        assert not lock.exists()
        assert (statedir / "night-loop.state").is_file()
    finally:
        try:
            os.killpg(pid, 9)
        except OSError:
            pass


def test_tick_kills_process_when_wedge_log_stale(tmp_path: Path) -> None:
    statedir = tmp_path / "state"
    lock = statedir / "night-loop.lock"
    lock.mkdir(parents=True)
    log = statedir / "night-loop.log"
    log.write_text("stale\n", encoding="utf-8")
    stale_time = time.time() - 500
    os.utime(log, (stale_time, stale_time))

    pid = _spawn_mock_iteration()
    try:
        recent_start = int(time.time()) - 10
        (lock / "pid").write_text(f"{pid} {recent_start}\n", encoding="utf-8")

        env = os.environ.copy()
        env["NIGHT_LOOP_STATE_DIR"] = str(statedir)
        env["NIGHT_WORKTREE_PATH"] = str(tmp_path / "wt")
        env["NIGHT_LOOP_MAX_CYCLE_SECS"] = "99999"
        env["NIGHT_LOOP_WEDGE_SECS"] = "60"

        res = subprocess.run(
            ["bash", str(TICK_SH)],
            env=env,
            capture_output=True,
            text=True,
            timeout=20,
            check=False,
        )
        assert res.returncode == 0
        assert "WEDGED" in res.stdout
        assert not lock.exists()
        assert (statedir / "night-loop.state").is_file()
    finally:
        try:
            os.killpg(pid, 9)
        except OSError:
            pass


# --- gh auth pre-flight in night-loop-iteration.sh (2026-12-23) -------------


def _run_iteration_with_fake_python3(tmp_path: Path, *, ensure_rc: str, switch_opt_out: bool):
    """Run one iteration with a stub `python3` first on PATH.

    The stub logs every argv to $FAKE_PY_LOG, exits $FAKE_PY_ENSURE_RC for
    the --ensure-gh-account-only call, and exits 0 for everything else
    (backlog refill probe, finish() probe, launcher) without executing it.
    """
    fakebin = tmp_path / "fakebin"
    fakebin.mkdir()
    stub = fakebin / "python3"
    stub.write_text(
        "#!/bin/bash\n"
        'echo "$@" >> "$FAKE_PY_LOG"\n'
        'for a in "$@"; do\n'
        '  if [ "$a" = "--ensure-gh-account-only" ]; then\n'
        '    exit "${FAKE_PY_ENSURE_RC:-0}"\n'
        "  fi\n"
        "done\n"
        "exit 0\n",
        encoding="utf-8",
    )
    stub.chmod(0o755)
    log = tmp_path / "fake-python3.log"
    worktree = tmp_path / "wt"
    (worktree / "scratch").mkdir(parents=True)
    statedir = tmp_path / "state"
    env = os.environ.copy()
    env["PATH"] = os.pathsep.join([str(fakebin), env.get("PATH", "")])
    env["FAKE_PY_LOG"] = str(log)
    env["FAKE_PY_ENSURE_RC"] = ensure_rc
    env["NIGHT_LOOP_STATE_DIR"] = str(statedir)
    env["NIGHT_WORKTREE_PATH"] = str(worktree)
    # Refill stays ENABLED (stub python3 absorbs it) so the failure test's
    # "pre-flight aborts before refill" assertion is meaningful; the account
    # is set only via NIGHT_GH_ACCOUNT to prove pass-through to both tools.
    env.pop("NIGHT_REFILL_ENABLED", None)
    env["NIGHT_GH_ACCOUNT"] = "custom-acct"
    env.pop("NIGHT_EXPECTED_GH_ACCOUNT", None)
    if switch_opt_out:
        env["NIGHT_GH_AUTH_SWITCH"] = "0"
    else:
        env.pop("NIGHT_GH_AUTH_SWITCH", None)
    # stdout goes to a file, not a pipe: the iteration's heartbeat subshell
    # inherits stdout in production (redirected to its log there), and a
    # pipe would keep communicate() waiting on the heartbeat `sleep` even
    # after the main shell exits.
    out_path = tmp_path / "iteration.out"
    with out_path.open("w+", encoding="utf-8") as out_fh:
        res = subprocess.run(
            ["bash", str(ITERATION_SH)],
            env=env,
            stdout=out_fh,
            stderr=subprocess.STDOUT,
            timeout=20,
            check=False,
        )
    lines = log.read_text(encoding="utf-8").splitlines() if log.is_file() else []
    return res, lines, statedir


def test_iteration_preflight_failure_aborts_before_refill_and_launch(tmp_path: Path) -> None:
    res, lines, statedir = _run_iteration_with_fake_python3(
        tmp_path, ensure_rc="2", switch_opt_out=False
    )
    assert res.returncode == 2
    assert any("--ensure-gh-account-only" in line for line in lines)
    assert not any("night-backlog-refill.py" in line for line in lines)
    assert not any("--max-issues" in line for line in lines)
    # Trap still stamps cooldown and releases the lock.
    assert (statedir / "night-loop.state").is_file()
    assert not (statedir / "night-loop.lock").exists()


def test_iteration_opt_out_reaches_both_launcher_calls(tmp_path: Path) -> None:
    res, lines, statedir = _run_iteration_with_fake_python3(
        tmp_path, ensure_rc="0", switch_opt_out=True
    )
    assert res.returncode == 0
    ensure_calls = [line for line in lines if "--ensure-gh-account-only" in line]
    launch_calls = [line for line in lines if "--max-issues" in line]
    refill_calls = [line for line in lines if "night-backlog-refill.py" in line]
    assert len(ensure_calls) == 1
    assert "--no-gh-auth-switch" in ensure_calls[0]
    assert len(launch_calls) == 1
    # B1 regression: the opt-out must reach the real cycle launch too.
    assert "--no-gh-auth-switch" in launch_calls[0]
    # C2 regression: the one resolved account reaches refill and both
    # launcher calls under each tool's own flag name.
    assert "--gh-account custom-acct" in ensure_calls[0]
    assert "--gh-account custom-acct" in launch_calls[0]
    assert len(refill_calls) == 1
    assert "--expected-gh-account custom-acct" in refill_calls[0]
    assert (statedir / "night-loop.state").is_file()


def test_systemd_tick_templates_launch_tick_and_survive_oneshot_exit() -> None:
    systemd_dir = REPO_ROOT / "scripts" / "systemd"
    service = (systemd_dir / "night-issue-prs-tick.service").read_text(encoding="utf-8")
    timer = (systemd_dir / "night-issue-prs-tick.timer").read_text(encoding="utf-8")

    assert "Type=oneshot" in service
    assert "__PERCUSSIONCMS_REPO_ROOT__/scripts/night-loop-tick.sh" in service
    # The tick launches the cycle detached and exits immediately; without
    # KillMode=none systemd would reap the iteration with the oneshot cgroup.
    assert "KillMode=none" in service

    assert "OnUnitActiveSec=15min" in timer
    assert "Unit=night-issue-prs-tick.service" in timer
    assert "WantedBy=timers.target" in timer


def test_tick_header_documents_systemd_driver_and_single_driver_rule() -> None:
    header = "\n".join(TICK_SH.read_text(encoding="utf-8").splitlines()[:20])
    assert "scripts/systemd/night-issue-prs-tick" in header
    assert "Run only ONE driver" in header
