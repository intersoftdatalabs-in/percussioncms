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
"""Tests for night-loop-tick.sh wedge and max-cycle wall-clock guards."""
from __future__ import annotations

import os
import subprocess
import sys
import time
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
TICK_SH = REPO_ROOT / "scripts" / "night-loop-tick.sh"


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
