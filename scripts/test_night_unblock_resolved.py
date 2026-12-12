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

"""Unit tests for scripts/night-unblock-resolved.py."""

from __future__ import annotations

import importlib.util
from pathlib import Path
import sys

SCRIPT_PATH = Path(__file__).resolve().parent / "night-unblock-resolved.py"


def _load_module():
    spec = importlib.util.spec_from_file_location("night_unblock_resolved", SCRIPT_PATH)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    return mod


def test_machine_marker_unblocks_when_issue_completed():
    mod = _load_module()
    issues = [
        {
            "number": 7233,
            "body": "Parent: #6238",
            "comments": [
                {"body": "Waiting on #7323 <!-- night-blocked:v1 blocked_by=#7323 -->"}
            ],
        }
    ]
    items = {7323: {"state": "closed", "state_reason": "completed"}}
    applied: list[tuple[int, list[int]]] = []

    res = mod.unblock_resolved_issues(
        "org/repo",
        fetch_issues=lambda r, lim: issues,
        fetch_item=lambda r, n: items.get(n),
        apply_unblock=lambda r, n, refs: applied.append((n, refs)),
    )
    assert res["unblocked"] == [{"issue": 7233, "resolved_blockers": [7323]}]
    assert applied == [(7233, [7323])]


def test_natural_upstream_pr_merged_vs_unmerged_vs_open():
    mod = _load_module()
    issues = [
        {"number": 8085, "body": "", "comments": [{"body": "Blocked on upstream PR #8083"}]},
        {"number": 8086, "body": "", "comments": [{"body": "Blocked on upstream PR #8084"}]},
        {"number": 8087, "body": "", "comments": [{"body": "Blocked on upstream PR #8088"}]},
    ]
    items = {
        8083: {"state": "closed", "pull_request": {"merged_at": "2026-12-12T08:30:00Z"}},
        8084: {"state": "closed", "pull_request": {"merged_at": None}},
        8088: {"state": "open", "pull_request": {"merged_at": None}},
    }
    applied: list[int] = []

    res = mod.unblock_resolved_issues(
        "org/repo",
        fetch_issues=lambda r, lim: issues,
        fetch_item=lambda r, n: items.get(n),
        apply_unblock=lambda r, n, refs: applied.append(n),
    )
    assert res["unblocked"] == [{"issue": 8085, "resolved_blockers": [8083]}]
    assert res["still_blocked"] == [
        {"issue": 8086, "open_blockers": [8084]},
        {"issue": 8087, "open_blockers": [8088]},
    ]
    assert applied == [8085]


def test_multiple_blockers_require_all_resolved():
    mod = _load_module()
    issues = [
        {"number": 500, "body": "Blocked-by: #100, #101", "comments": []},
        {"number": 501, "body": "Blocked-by: #100, #102", "comments": []},
    ]
    items = {
        100: {"state": "closed", "state_reason": "completed"},
        101: {"state": "open"},
        102: {"state": "closed", "state_reason": "completed"},
    }
    applied: list[tuple[int, list[int]]] = []

    res = mod.unblock_resolved_issues(
        "org/repo",
        fetch_issues=lambda r, lim: issues,
        fetch_item=lambda r, n: items.get(n),
        apply_unblock=lambda r, n, refs: applied.append((n, refs)),
    )
    assert res["unblocked"] == [{"issue": 501, "resolved_blockers": [100, 102]}]
    assert res["still_blocked"] == [{"issue": 500, "open_blockers": [101]}]
    assert applied == [(501, [100, 102])]


def test_closed_not_planned_does_not_unblock():
    mod = _load_module()
    assert mod.is_blocker_resolved({"state": "closed", "state_reason": "not_planned"}) is False
    assert mod.is_blocker_resolved({"state": "closed", "state_reason": "completed"}) is True


def test_human_gated_issues_never_auto_unblocked():
    mod = _load_module()
    issues = [
        {
            "number": 7112,
            "body": "Blocked-by: #7113",
            "comments": [{"body": "gate-audit: human_uat_manual_screen_reader. Owner: human."}],
        },
        {
            "number": 1989,
            "body": "",
            "comments": [{"body": "gate: live Linux install soak (owner: ops). Blocked on #1978"}],
        },
        {
            "number": 6149,
            "body": "",
            "comments": [{"body": "gate: maintainer_decision required."}],
        },
    ]
    items = {7113: {"state": "closed", "state_reason": "completed"}, 1978: {"state": "closed", "state_reason": "completed"}}
    applied: list[int] = []

    res = mod.unblock_resolved_issues(
        "org/repo",
        fetch_issues=lambda r, lim: issues,
        fetch_item=lambda r, n: items.get(n),
        apply_unblock=lambda r, n, refs: applied.append(n),
    )
    assert res["unblocked"] == []
    assert res["human_gated"] == [7112, 1989, 6149]
    assert applied == []


def test_self_reference_ignored():
    mod = _load_module()
    refs, is_human = mod.extract_blocker_refs(
        "Blocked-by: #7233, #7323",
        [],
        self_issue=7233,
    )
    assert not is_human
    assert refs == [7323]


def test_dry_run_skips_mutation():
    mod = _load_module()
    issues = [{"number": 8085, "body": "Blocked on upstream PR #8083", "comments": []}]
    items = {8083: {"state": "closed", "pull_request": {"merged_at": "2026-12-12T08:30:00Z"}}}
    applied: list[int] = []

    res = mod.unblock_resolved_issues(
        "org/repo",
        dry_run=True,
        fetch_issues=lambda r, lim: issues,
        fetch_item=lambda r, n: items.get(n),
        apply_unblock=lambda r, n, refs: applied.append(n),
    )
    assert res["dry_run"] is True
    assert res["unblocked"] == [{"issue": 8085, "resolved_blockers": [8083]}]
    assert applied == []
