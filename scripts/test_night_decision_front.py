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
#
# See the License for the specific language governing permissions and
# limitations under the License.
"""Unit tests for scripts/night-decision-front.py (no live gh)."""
from __future__ import annotations

import importlib.util
import json
import tempfile
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent


def _load():
    path = SCRIPT_DIR / "night-decision-front.py"
    spec = importlib.util.spec_from_file_location("night_decision_front", path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


df = _load()


def issue(n, title, labels=None, assignees=None, body=""):
    return {
        "number": n,
        "title": title,
        "labels": labels or ["p2", "enhancement"],
        "assignees": assignees or [],
        "author": "natechadwick-intsof",
        "body": body,
    }


def test_one_per_parent_and_skip_epic():
    issues = [
        issue(4531, "[8.2] Unified publishing"),
        issue(4648, "issue 4531 slice 11: runtime start stop"),
        issue(4649, "issue 4531 slice 12: sibling"),
        issue(4645, "issue 4532 slice 11: EditorHost save"),
        issue(4637, "issue 4530 slice 11: Explorer create folder"),
    ]
    result = df.run(issues, [], 3, 0, "model:grok-4.6", 3)
    nums = [q["issue_number"] for q in result["queue"]]
    assert 4531 not in nums
    assert len(nums) == 3
    assert 4648 in nums
    assert 4649 not in nums
    parents = {q["parent_issue"] for q in result["queue"]}
    assert parents == {4531, 4532, 4530}


def test_covering_pr_skips_issue_and_siblings():
    issues = [
        issue(4648, "issue 4531 slice 11: runtime"),
        issue(4649, "issue 4531 slice 12: sibling"),
        issue(4645, "issue 4532 slice 11: save"),
    ]
    prs = [
        {
            "number": 4700,
            "title": "fix 4648",
            "body": "Fixes #4648",
            "headRefName": "feat/issue-4648-runtime",
            "state": "OPEN",
            "labels": ["operator:grok"],
            "files": [],
        }
    ]
    result = df.run(issues, prs, 3, 0, "model:grok-4.6", 3)
    nums = [q["issue_number"] for q in result["queue"]]
    assert 4648 not in nums
    assert 4649 not in nums
    assert 4645 in nums
    assert result["owned_pr_count"] == 1


def test_no_model_skips_without_prescreen():
    # Jev prescreen removed 2026-11-14: model hints no longer exist.
    # Deterministic label rules still apply; absent-model issues queue.
    issues = [
        issue(1989, "Live Linux soak", labels=["p2"]),
        issue(4645, "issue 4532 slice 11: save"),
        issue(1, "assigned one", assignees=["vijaya-boddipudi"]),
    ]
    result = df.run(issues, [], 3, 0, "model:grok-4.6", 3)
    nums = [q["issue_number"] for q in result["queue"]]
    assert nums == [1989, 4645]


def test_merged_pr_fix_skips_issue_deterministically():
    # Already-merged check (2026-11-14): a merged PR naming Fixes #N routes
    # the issue to already_merged_via — no triage judgment involved.
    issues = [
        issue(6241, "issue 6238 slice: US3 matrix"),
        issue(4645, "issue 4532 slice 11: save"),
    ]
    merged = [
        {"number": 6303, "title": "US3 matrix", "body": "Fixes #6241",
         "headRefName": "fix/x", "state": "MERGED"},
    ]
    result = df.run(issues, [], 3, 0, "model:x", 3,
                     merged_prs_raw=merged)
    nums = [q["issue_number"] for q in result["queue"]]
    assert nums == [4645]
    assert "#6241" not in result["implement_candidates"]


def test_cluster_recommended_shared_files():
    prs = [
        {"number": i, "title": "p", "body": "", "headRefName": "x", "state": "OPEN",
         "files": [{"path": "WebUI/src/main/ts/publish/messages.ts"}]}
        for i in (1, 2, 3)
    ]
    result = df.run([], prs, 3, 0, "model:grok-4.6", 3)
    assert result["cluster_recommended"] is True


def test_cluster_not_recommended_disjoint():
    prs = [
        {"number": 1, "title": "a", "body": "", "state": "OPEN",
         "files": [{"path": "a.ts"}]},
        {"number": 2, "title": "b", "body": "", "state": "OPEN",
         "files": [{"path": "b.ts"}]},
        {"number": 3, "title": "c", "body": "", "state": "OPEN",
         "files": [{"path": "c.ts"}]},
    ]
    result = df.run([], prs, 3, 0, "model:grok-4.6", 3)
    assert result["cluster_recommended"] is False
    assert result["owned_pr_count"] == 3


def test_peer_eligible_other_operator():
    prs = [
        {
            "number": 10,
            "title": "oc",
            "body": "",
            "state": "OPEN",
            "labels": ["operator:opencode", "model:minimax-m3"],
            "reviews": [],
            "mergeable": "MERGEABLE",
            "files": [],
        },
        {
            "number": 11,
            "title": "own",
            "body": "",
            "state": "OPEN",
            "labels": ["operator:grok", "model:grok-4.6"],
            "reviews": [],
            "mergeable": "MERGEABLE",
            "files": [],
        },
    ]
    result = df.run([], prs, 3, 0, "model:grok-4.6", 3)
    assert result["peer_eligible_count"] == 1
    assert "#10" in result["peer_eligible_prs"]


def raw_alert(n, rule_id="java/xss", severity="error", state="open"):
    return {
        "number": n,
        "state": state,
        "rule": {"id": rule_id, "severity": severity},
    }


def test_alerts_count_open_mixed_shapes():
    alerts = [
        raw_alert(2084, "java/xss", "error", "open"),
        raw_alert(2083, "java/xss", "error", "open"),
        raw_alert(100, "java/xss", "error", "dismissed"),
        {"number": 2089, "rule_id": "js/xss-through-dom", "severity": "warning", "state": "open"},
    ]
    result = df.run([], [], 3, 0, "model:grok-4.6", 3, alerts)
    assert result["open_alert_count"] == 3


def test_alerts_missing_is_unknown_not_zero():
    result = df.run([], [], 3, 0, "model:grok-4.6", 3)
    assert result["open_alert_count"] == -1


def test_alerts_empty_list_is_known_zero():
    result = df.run([], [], 3, 0, "model:grok-4.6", 3, [])
    assert result["open_alert_count"] == 0


def test_cli_alerts_roundtrip():
    tmp = Path(tempfile.mkdtemp())
    issues = tmp / "issues.json"
    alerts = tmp / "alerts.json"
    out = tmp / "out.json"
    issues.write_text(json.dumps([]), encoding="utf-8")
    alerts.write_text(
        json.dumps([raw_alert(1), raw_alert(2, state="fixed")]),
        encoding="utf-8",
    )
    rc = df.main(
        [
            "--issues",
            str(issues),
            "--alerts",
            str(alerts),
            "--out",
            str(out),
        ]
    )
    assert rc == 0
    data = json.loads(out.read_text(encoding="utf-8"))
    assert data["open_alert_count"] == 1


def test_cli_no_alerts_flag_is_unknown():
    tmp = Path(tempfile.mkdtemp())
    issues = tmp / "issues.json"
    out = tmp / "out.json"
    issues.write_text(json.dumps([]), encoding="utf-8")
    rc = df.main(["--issues", str(issues), "--out", str(out)])
    assert rc == 0
    data = json.loads(out.read_text(encoding="utf-8"))
    assert data["open_alert_count"] == -1


def test_cli_roundtrip():
    tmp = Path(tempfile.mkdtemp())
    issues = tmp / "issues.json"
    out = tmp / "out.json"
    issues.write_text(
        json.dumps([issue(4645, "issue 4532 slice 11: save")]),
        encoding="utf-8",
    )
    rc = df.main(
        [
            "--issues",
            str(issues),
            "--out",
            str(out),
            "--max-issues",
            "3",
        ]
    )
    assert rc == 0
    data = json.loads(out.read_text(encoding="utf-8"))
    assert data["queue"][0]["issue_number"] == 4645
    assert data["signals_complete"] is True


def test_debt_exclude_reorders_but_never_starves():
    issues = [
        issue(1820, "issue 1372 slice 4: blocked before", labels=["p2", "tech-debt"]),
        issue(1976, "issue 962 slice 4: blocked before", labels=["p2", "tech-debt"]),
        issue(1990, "issue 962 slice 5: fresh debt", labels=["p2", "tech-debt"]),
    ]
    # Excluded low-number debt sorts after fresh debt within the same pN tier.
    result = df.run(issues, [], 2, 2, "model:x", 3, debt_exclude={1820, 1976})
    nums = [q["issue_number"] for q in result["queue"]]
    assert nums[0] == 1990
    assert len(nums) == 2
    # Cross-tier exclusion (2.2.9): blocked p2 yields to FRESH p8, so the
    # debt seat cannot be held forever by a blocked high-tier item while
    # fresh low-tier debt waits (observed: #1978/#1820 seated a third time).
    issues.append(issue(5711, "DCE warnings batch", labels=["p8", "tech-debt"]))
    result = df.run(issues, [], 3, 3, "model:x", 3, debt_exclude={1820, 1976})
    nums = [q["issue_number"] for q in result["queue"]]
    assert nums[:2] == [1990, 5711]
    assert len(nums) == 3
    # All-excluded pool still fills the seat (fail-open, reorder not removal).
    result = df.run(issues, [], 1, 1, "model:x", 3, debt_exclude={1820, 1976, 1990, 5711})
    assert len(result["queue"]) == 1


def test_debt_seed_randomizes_within_tier_deterministically():
    issues = [
        issue(5711, "DCE warnings a", labels=["p8", "tech-debt"]),
        issue(5712, "DCE warnings b", labels=["p8", "tech-debt"]),
        issue(5713, "DCE warnings c", labels=["p8", "tech-debt"]),
        issue(5721, "DCE warnings d", labels=["p8", "tech-debt"]),
    ]
    first = [q["issue_number"] for q in df.run(issues, [], 4, 4, "model:x", 3, debt_seed=20261108)["queue"]]
    second = [q["issue_number"] for q in df.run(issues, [], 4, 4, "model:x", 3, debt_seed=20261108)["queue"]]
    assert first == second  # seeded: reproducible
    assert sorted(first) == [5711, 5712, 5713, 5721]
    legacy = [q["issue_number"] for q in df.run(issues, [], 4, 4, "model:x", 3)["queue"]]
    assert legacy == [5711, 5712, 5713, 5721]  # no seed: legacy number order


def test_qa_tickets_queue_like_any_issue():
    # Removed 2026-11-14 exclusion: QA tickets are implement-eligible agent
    # work (operator direction). Only the generic hard filters apply.
    labeled = issue(5799, "QA (#5781): Explorer expand-collapse", labels=["qa task", "8.2"])
    unlabeled = issue(5800, "QA (#5782): SFTP passphrase panel", labels=[])
    normal = issue(5761, "issue 4530 slice 138: arrow-key nav")
    assert df.rule_skip_issue(labeled) == (False, "")
    assert df.rule_skip_issue(unlabeled) == (False, "")
    assert df.rule_skip_issue(normal) == (False, "")
    result = df.run([labeled, unlabeled, normal], [], 3, 0, "model:x", 3)
    nums = [q["issue_number"] for q in result["queue"]]
    assert 5799 in nums and 5800 in nums and 5761 in nums
    # Assigned QA tickets still stay out (unassigned_only hard filter).
    assigned = issue(5801, "QA (#5783): owned ticket", labels=["qa task"],
                     assignees=["someone"])
    assert df.rule_skip_issue(assigned) == (True, "assigned")


def test_debt_seated_cooldown_yields_to_unseated_across_tiers():
    # Just-worked p3 yields to never-seated p8: cooldown outranks tier.
    issues = [
        issue(5660, "vendored jQuery npm migration", labels=["p3", "tech-debt"]),
        issue(5793, "ExplorerTree complexity residual", labels=["p8", "tech-debt"]),
        issue(5794, "EditorHost complexity residual", labels=["p8", "tech-debt"]),
    ]
    result = df.run(issues, [], 2, 2, "model:x", 3, debt_seated={5660})
    nums = [q["issue_number"] for q in result["queue"]]
    assert 5660 not in nums and set(nums) == {5793, 5794}
    # Same call without the cooldown seats the p3 first (tier-first baseline).
    result = df.run(issues, [], 2, 2, "model:x", 3)
    nums = [q["issue_number"] for q in result["queue"]]
    assert nums[0] == 5660
    # All-seated pool still fills the seat (fail-open, reorder not removal).
    result = df.run(issues, [], 1, 1, "model:x", 3, debt_seated={5660, 5793, 5794})
    assert len(result["queue"]) == 1
    # Seated + excluded combine: excluded p2 still last.
    issues.append(issue(1820, "packaging verification slice", labels=["p2", "tech-debt"]))
    result = df.run(issues, [], 2, 2, "model:x", 3,
                    debt_exclude={1820}, debt_seated={5660})
    nums = [q["issue_number"] for q in result["queue"]]
    assert nums == [5793, 5794] or nums == [5794, 5793]
    ordered = df.order_debt(
        [{"issue": {"number": i}, "priority": p} for i, p in
         ((1820, "p2"), (5660, "p3"), (5793, "p8"))],
        exclude={1820}, seed=7, seated={5660})
    assert [c["issue"]["number"] for c in ordered] == [5793, 5660, 1820]


def test_round_robin_fills_siblings_up_to_max_per_parent():
    issues = [
        issue(4530, "issue 4530 slice 1: a1"),
        issue(4531, "issue 4530 slice 2: a2"),
        issue(4532, "issue 4530 slice 3: a3"),
        issue(4533, "issue 4530 slice 4: a4"),
        issue(4540, "issue 1690 slice 1: b1"),
        issue(4541, "issue 1690 slice 2: b2"),
        issue(4542, "issue 1690 slice 3: b3"),
        issue(4543, "issue 1690 slice 4: b4"),
    ]
    res = df.run(issues, [], 6, 0, "model:grok-4.6", 3, max_per_parent=4)
    nums = [q["issue_number"] for q in res["queue"]]
    assert nums == [4530, 4540, 4531, 4541, 4532, 4542]

    strict = df.run(issues, [], 6, 0, "model:grok-4.6", 3, max_per_parent=1)
    assert [q["issue_number"] for q in strict["queue"]] == [4530, 4540]


if __name__ == "__main__":
    test_one_per_parent_and_skip_epic()
    test_round_robin_fills_siblings_up_to_max_per_parent()
    test_covering_pr_skips_issue_and_siblings()
    test_no_model_skips_without_prescreen()
    test_merged_pr_fix_skips_issue_deterministically()
    test_cluster_recommended_shared_files()
    test_cluster_not_recommended_disjoint()
    test_peer_eligible_other_operator()
    test_alerts_count_open_mixed_shapes()
    test_alerts_missing_is_unknown_not_zero()
    test_alerts_empty_list_is_known_zero()
    test_cli_alerts_roundtrip()
    test_cli_no_alerts_flag_is_unknown()
    test_cli_roundtrip()
    test_debt_exclude_reorders_but_never_starves()
    test_debt_seed_randomizes_within_tier_deterministically()
    test_debt_seated_cooldown_yields_to_unseated_across_tiers()
    test_qa_tickets_queue_like_any_issue()
    print("ok")


def test_blocked_label_is_skipped_until_removed():
    gated = issue(6088, "human UAT gated fix", labels=["blocked"])
    fresh = issue(6200, "fresh product fix")
    assert df.rule_skip_issue(gated) == (True, "blocked_label")
    nums = [q["issue_number"] for q in df.run([gated, fresh], [], 3, 0, "model:x", 3)["queue"]]
    assert nums == [6200]
    gated["labels"] = []
    assert df.rule_skip_issue(gated) == (False, "")


def test_verified_no_change_hard_excluded_within_window(tmp_path):
    import os
    import time

    issues = [
        issue(7931, "already shipped slice"),
        issue(7932, "expired verified_no_change slice"),
        issue(7933, "verified_passing slice"),
        issue(7934, "pr_opened slice"),
        issue(7935, "fresh slice"),
    ]
    (tmp_path / "work-7931.json").write_text(
        json.dumps({"issue_number": 7931, "status": "verified_no_change"}),
        encoding="utf-8",
    )
    expired = tmp_path / "work-7932.json"
    expired.write_text(
        json.dumps({"issue_number": 7932, "status": "verified_no_change"}),
        encoding="utf-8",
    )
    old_mtime = time.time() - 80 * 3600
    os.utime(expired, (old_mtime, old_mtime))
    (tmp_path / "work-7933.json").write_text(
        json.dumps({"issue_number": 7933, "status": "verified_passing"}),
        encoding="utf-8",
    )
    (tmp_path / "work-7934.json").write_text(
        json.dumps({"issue_number": 7934, "status": "pr_opened"}),
        encoding="utf-8",
    )

    result = df.run(issues, [], 10, 0, "model:x", 3, work_dir=tmp_path)
    nums = [q["issue_number"] for q in result["queue"]]
    assert 7931 not in nums
    assert {7932, 7933, 7934, 7935}.issubset(set(nums))
    assert result["verified_no_change_excluded"] == [7931]

    # Disabling via verified_no_change_hours=0 keeps 7931 in the queue.
    result_disabled = df.run(
        issues, [], 10, 0, "model:x", 3, work_dir=tmp_path, verified_no_change_hours=0
    )
    nums_disabled = [q["issue_number"] for q in result_disabled["queue"]]
    assert 7931 in nums_disabled
    assert result_disabled["verified_no_change_excluded"] == []

    # CLI flag --verified-no-change-hours 0 also disables exclusion.
    issues_file = tmp_path / "issues.json"
    out_file = tmp_path / "out.json"
    issues_file.write_text(json.dumps(issues), encoding="utf-8")
    rc = df.main([
        "--issues", str(issues_file),
        "--out", str(out_file),
        "--max-issues", "10",
        "--verified-no-change-hours", "0",
    ])
    assert rc == 0
    cli_data = json.loads(out_file.read_text(encoding="utf-8"))
    assert 7931 in [q["issue_number"] for q in cli_data["queue"]]
    assert cli_data["verified_no_change_excluded"] == []


def test_compute_low_slots_uses_ceil() -> None:
    assert df.compute_low_slots(12, 20) == 3
    assert df.compute_low_slots(3, 20) == 1
    assert df.compute_low_slots(10, 20) == 2
    assert df.compute_low_slots(12, 0) == 0
    assert df.compute_low_slots(12, 0, min_debt_slots=2) == 2
    assert df.compute_low_slots(12, 20, min_debt_slots=5) == 5
    assert df.compute_low_slots(0, 20) == 0
