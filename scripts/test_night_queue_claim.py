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
"""Unit tests for scripts/night-queue-claim.py (fake gh, no network)."""
from __future__ import annotations

import datetime as dt
import importlib.util
import json
import tempfile
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent


def _load():
    path = SCRIPT_DIR / "night-queue-claim.py"
    spec = importlib.util.spec_from_file_location("night_queue_claim", path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


nqc = _load()
NOW = dt.datetime(2026, 11, 20, 22, 0, 0, tzinfo=dt.timezone.utc)


class FakeGh:
    """Minimal in-memory GitHub: issues with labels/assignees/comments, open PRs."""

    def __init__(self):
        self.issues: dict[int, dict] = {}
        self.prs: list[dict] = []
        self.clock = NOW
        self.calls: list[list[str]] = []

    def add(self, n, labels=(), assignees=(), comments=(), state="OPEN", updated="2026-11-20T21:00:00Z"):
        self.issues[n] = {
            "number": n,
            "state": state,
            "labels": [{"name": x} for x in labels],
            "assignees": [{"login": x} for x in assignees],
            "comments": [{"body": b, "createdAt": t} for b, t in comments],
            "updatedAt": updated,
        }

    def tick(self):
        self.clock += dt.timedelta(seconds=1)
        return self.clock.strftime("%Y-%m-%dT%H:%M:%SZ")

    def __call__(self, args, stdin=None):
        self.calls.append(args)
        if args[:2] == ["issue", "view"]:
            return json.dumps(self.issues[int(args[2])])
        if args[:2] == ["issue", "edit"]:
            iss = self.issues[int(args[2])]
            if args[5] == "--add-label":
                iss["labels"].append({"name": args[6]})
            else:
                iss["labels"] = [l for l in iss["labels"] if l["name"].lower() != args[6].lower()]
            return ""
        if args[:2] == ["issue", "comment"]:
            self.issues[int(args[2])]["comments"].append({"body": stdin, "createdAt": self.tick()})
            return ""
        if args[:2] == ["issue", "list"]:
            want = "OPEN"
            if "--state" in args:
                want = args[args.index("--state") + 1].upper()
            rows = [i for i in self.issues.values()
                    if i["state"] == want and nqc.has_label(i)]
            return json.dumps(rows)
        if args[:2] == ["pr", "list"]:
            return json.dumps(self.prs)
        raise AssertionError(args)


def claimer(gh, tmp, host="stonemonkey"):
    c = nqc.Claimer(nqc.Gh("o/r", gh), Path(tmp) / "claims.json", host=host, now=lambda: gh.clock)
    return c


def other_claim(cycle, at, host="mayank-box"):
    return ("claimed\n\n" + nqc.marker("claim", cycle, host), at)


def labels(gh, n):
    return [l["name"] for l in gh.issues[n]["labels"]]


def test_claim_labels_and_comments_fresh_issue():
    gh = FakeGh()
    gh.add(1)
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        out = c.claim([1])
        assert out["claimed"] == [1] and out["conflicts"] == []
        assert labels(gh, 1) == ["in progress"]
        acts = nqc.active_claims(gh.issues[1])
        assert [a["cycle"] for a in acts] == [c.cycle]
        state = json.loads((Path(tmp) / "claims.json").read_text())
        assert state["claims"]["1"]["state"] == "claimed"


def test_claim_is_idempotent_on_resume():
    gh = FakeGh()
    gh.add(1)
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        c.claim([1])
        n_comments = len(gh.issues[1]["comments"])
        c2 = claimer(gh, tmp)
        assert c2.claim([1])["claimed"] == [1]
        assert len(gh.issues[1]["comments"]) == n_comments


def test_claim_skips_other_runner_label_assignee_and_closed():
    gh = FakeGh()
    gh.add(2, labels=["in progress"], comments=[other_claim("mayank-1", "2026-11-20T20:00:00Z")])
    gh.add(3, labels=["in progress"])  # legacy label-only claim (older runner / human)
    gh.add(4, assignees=["mayank-intsof"])
    gh.add(5, state="CLOSED")
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        out = c.claim([2, 3, 4, 5])
        assert out["claimed"] == []
        reasons = {x["issue"]: x["reason"] for x in out["conflicts"]}
        assert reasons == {2: "claimed_by_other", 3: "claimed_by_other", 4: "assigned", 5: "closed"}
        # never touch someone else's claim
        assert labels(gh, 2) == ["in progress"] and labels(gh, 3) == ["in progress"]
        assert not any(a[:2] == ["issue", "comment"] for a in gh.calls)


def test_lost_race_yields_to_earlier_claim():
    gh = FakeGh()
    gh.add(6)
    real = gh.__call__

    def racing(args, stdin=None):
        # Another runner's claim lands (earlier server time) just before ours.
        if args[:2] == ["issue", "comment"] and "action=claim" in (stdin or ""):
            gh.issues[6]["comments"].append(
                {"body": other_claim("mayank-9", "")[0], "createdAt": "2026-11-20T21:59:59Z"})
        return real(args, stdin)

    with tempfile.TemporaryDirectory() as tmp:
        c = nqc.Claimer(nqc.Gh("o/r", racing), Path(tmp) / "claims.json", host="h", now=lambda: gh.clock)
        c.init()
        out = c.claim([6])
        assert out["claimed"] == []
        assert out["conflicts"][0]["reason"] == "lost_race"
        assert [a["cycle"] for a in nqc.active_claims(gh.issues[6])] == ["mayank-9"]
        assert labels(gh, 6) == ["in progress"]  # theirs stays


def test_release_removes_label_only_when_no_other_claim():
    gh = FakeGh()
    gh.add(7)
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        c.claim([7])
        out = c.release([7], "dropped_by_triage")
        assert out["released"] == [7]
        assert labels(gh, 7) == []
        assert nqc.active_claims(gh.issues[7]) == []
        # releasing something we never claimed is a no-op
        gh.add(8, labels=["in progress"], comments=[other_claim("m", "2026-11-20T20:00:00Z")])
        assert c.release([8], "x")["released"] == []
        assert labels(gh, 8) == ["in progress"]


def test_release_unfinished_keeps_pr_opened():
    gh = FakeGh()
    gh.add(10)
    gh.add(11)
    gh.add(12)
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        (work / "work-10.json").write_text(json.dumps({"status": "pr_opened"}))
        (work / "work-11.json").write_text(json.dumps({"status": "failed"}))
        c = claimer(gh, tmp)
        c.init()
        c.claim([10, 11, 12])
        out = c.release_unfinished(work)
        assert out["kept_pr_opened"] == [10]
        assert sorted(out["released"]) == [11, 12]
        assert labels(gh, 10) == ["in progress"]
        assert labels(gh, 11) == [] and labels(gh, 12) == []
        assert "reason=work_failed" in gh.issues[11]["comments"][-1]["body"]
        assert "reason=not_reached" in gh.issues[12]["comments"][-1]["body"]


def test_init_releases_previous_unfinished_cycle():
    gh = FakeGh()
    gh.add(13)
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        first = c.init()["cycle_id"]
        c.claim([13])
        gh.clock += dt.timedelta(hours=5)
        c2 = claimer(gh, tmp)
        out = c2.init(work_dir=Path(tmp))
        assert out["released_previous"] == [13]
        assert out["cycle_id"] != first
        assert (Path(tmp) / ("claims-" + first + ".json")).exists()
        assert labels(gh, 13) == []
        # resume with the same id keeps state
        assert c2.init(cycle_id=c2.cycle)["resumed"] is True


def test_sweep_stale():
    gh = FakeGh()
    old = "2026-11-19T10:00:00Z"
    gh.add(20, labels=["in progress"], comments=[other_claim("old", old)])           # stale claim
    gh.add(21, labels=["in progress"], comments=[other_claim("new", "2026-11-20T18:00:00Z")])  # fresh
    gh.add(22, labels=["in progress"], comments=[other_claim("old", old)])           # stale but open PR
    gh.add(23, labels=["in progress"], assignees=["mayank-intsof"], updated=old)    # human-owned
    gh.add(24, labels=["in progress"], updated=old)                                # legacy, stale
    gh.add(25, labels=["in progress"], updated="2026-11-20T12:00:00Z")             # legacy, fresh
    gh.prs = [{"number": 900, "title": "x", "body": "", "headRefName": "fix/issue-22-thing"}]
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        out = c.sweep_stale(24)
        assert sorted(out["cleared"]) == [20, 24]
        kept = {k["issue"]: k["reason"] for k in out["kept"]}
        assert kept == {21: "fresh", 22: "open_pr", 23: "assigned", 25: "fresh"}
        assert nqc.active_claims(gh.issues[20]) == []
        assert labels(gh, 21) == ["in progress"]


def test_sweep_never_clears_current_cycle():
    gh = FakeGh()
    gh.add(30)
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        c.claim([30])
        gh.clock += dt.timedelta(hours=30)
        out = c.sweep_stale(24)
        assert out["cleared"] == []
        assert labels(gh, 30) == ["in progress"]


def test_release_closed_drops_label_on_merge_close_and_keeps_open():
    gh = FakeGh()
    gh.add(50)  # claimed, then merge-closed
    gh.add(51)  # claimed, stays open with an open PR
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        c.claim([50, 51])
        gh.issues[50]["state"] = "CLOSED"
        out = c.release_closed()
        assert out["released"] == [50]
        assert out["cleared"] == []
        assert labels(gh, 50) == []
        assert labels(gh, 51) == ["in progress"]  # untouched
        assert any(k["issue"] == 51 and k["reason"] == "open" for k in out["kept"])
        state = json.loads((Path(tmp) / "claims.json").read_text())
        assert state["claims"]["50"]["state"] == "released"
        assert state["claims"]["50"]["reason"] == "issue_closed"
        assert state["claims"]["51"]["state"] == "claimed"
        body = gh.issues[50]["comments"][-1]["body"]
        assert "reason=issue_closed" in body
        # scope=all resolves the marker history: no active claims remain
        assert nqc.active_claims(gh.issues[50]) == []


def test_release_closed_clears_legacy_labeled_closed_backlog():
    gh = FakeGh()
    gh.add(60, labels=["in progress"], state="CLOSED")  # legacy label, no markers
    gh.add(61, labels=["in progress"], state="CLOSED",
           comments=[other_claim("old-cycle", "2026-11-19T10:00:00Z")])  # foreign markers
    gh.add(62, labels=["in progress"], state="OPEN")  # live open claim: not ours to touch
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        out = c.release_closed()
        assert sorted(out["cleared"]) == [60, 61]
        assert labels(gh, 60) == [] and labels(gh, 61) == []
        assert labels(gh, 62) == ["in progress"]  # open sweep never sees closed-only rows
        assert nqc.active_claims(gh.issues[61]) == []
        assert "reason=issue_closed" in gh.issues[60]["comments"][-1]["body"]


def test_release_closed_respects_cap_and_lookup_failures():
    gh = FakeGh()
    gh.add(70, labels=["in progress"], state="CLOSED")
    gh.add(71, labels=["in progress"], state="CLOSED")
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        out = c.release_closed(max_clears=1)
        assert len(out["released"]) + len(out["cleared"]) == 1
        assert out["kept"][0]["reason"] == "cap"


def test_queue_numbers_shapes():
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / "q.json"
        p.write_text(json.dumps({"queue": [
            {"issue_number": 5, "disposition": "implement"},
            {"issue_number": 6, "disposition": "skip"},
            {"issue_number": 7, "disposition": "split"},
            {"issue_number": 5, "disposition": "implement"},
        ]}))
        assert nqc.queue_numbers(p) == [5, 7]
        p.write_text(json.dumps({"slotted_for_work": [9, "file:blocker:9:0", "10"]}))
        assert nqc.queue_numbers(p) == [9, 10]


def test_queue_numbers_slotted_entries_keep_numeric_ints_and_digit_strings():
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / "q.json"
        p.write_text(json.dumps({"slotted_for_work": [
            3, "4", "file:blocker:4:0", "7", None, 3, "8",
        ]}))
        assert nqc.queue_numbers(p) == [3, 4, 7, 8]


def test_queue_numbers_decision_queue_defaults_and_number_fallback():
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / "q.json"
        p.write_text(json.dumps({"queue": [
            {"issue_number": 11},
            {"number": 12, "disposition": "implement"},
            {"number": 13, "disposition": "split"},
            {"issue_number": 14, "disposition": "skip"},
            {"issue_number": 15, "disposition": "defer"},
            {"number": 12, "disposition": "implement"},
        ]}))
        assert nqc.queue_numbers(p) == [11, 12, 13]


def test_queue_numbers_top_level_list_ignores_non_numeric_entries():
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / "q.json"
        p.write_text(json.dumps(["21", 22, "file:blocker:22:0", None, "21", "x"]))
        assert nqc.queue_numbers(p) == [21, 22]


def test_queue_numbers_non_queue_json_shapes_return_empty():
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / "q.json"
        for shape in ({}, {"slotted_for_work": "nope"}, {"queue": None}, "text", 17, None):
            p.write_text(json.dumps(shape))
            assert nqc.queue_numbers(p) == []


def test_cli_claim_round_trip():
    gh = FakeGh()
    gh.add(40)
    with tempfile.TemporaryDirectory() as tmp:
        claims = str(Path(tmp) / "claims.json")
        assert nqc.main(["--repo", "o/r", "--claims", claims, "--host", "h", "init"], runner=gh) == 0
        assert nqc.main(["--repo", "o/r", "--claims", claims, "claim", "--issues", "#40"], runner=gh) == 0
        assert labels(gh, 40) == ["in progress"]
        assert nqc.main(["--repo", "o/r", "--claims", claims, "release", "--issues", "40",
                         "--reason", "deferred"], runner=gh) == 0
        assert labels(gh, 40) == []


def test_cli_release_closed_round_trip():
    gh = FakeGh()
    gh.add(70)
    with tempfile.TemporaryDirectory() as tmp:
        claims = str(Path(tmp) / "claims.json")
        assert nqc.main(["--repo", "o/r", "--claims", claims, "--host", "h", "init"], runner=gh) == 0
        assert nqc.main(["--repo", "o/r", "--claims", claims, "claim", "--issues", "#70"], runner=gh) == 0
        assert labels(gh, 70) == ["in progress"]
        gh.issues[70]["state"] = "CLOSED"  # PR merged
        assert nqc.main(["--repo", "o/r", "--claims", claims, "release-closed"], runner=gh) == 0
        assert labels(gh, 70) == []
        state = json.loads(Path(claims).read_text())
        assert state["claims"]["70"]["state"] == "released"


def test_pre_pr_check_proceeds_on_open_claimed():
    gh = FakeGh()
    gh.add(80)
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        c.claim([80])
        before = len(gh.issues[80]["comments"])
        out = c.pre_pr_check([80])
        assert out["proceed"] == [80] and out["skip"] == []
        # read-only: no extra comments, label and claim marker intact
        assert len(gh.issues[80]["comments"]) == before
        assert labels(gh, 80) == ["in progress"]
        assert [a["cycle"] for a in nqc.active_claims(gh.issues[80])] == [c.cycle]


def test_pre_pr_check_skips_closed_mid_cycle():
    # Observed #7083 -> #7120: claimed while open, closed as a duplicate
    # mid-cycle, lane opened the PR anyway. The guard must say skip.
    gh = FakeGh()
    gh.add(81)
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        c.claim([81])
        before = len(gh.issues[81]["comments"])
        gh.issues[81]["state"] = "CLOSED"  # closed mid-cycle
        out = c.pre_pr_check([81])
        assert out["proceed"] == []
        assert [s["issue"] for s in out["skip"]] == [81]
        assert out["skip"][0]["reason"] == "closed"
        # read-only: label/comment/claims.json untouched — the agent records
        # skipped_issue_closed and the release-closed sweep cleans up
        assert len(gh.issues[81]["comments"]) == before
        assert labels(gh, 81) == ["in progress"]
        state = json.loads((Path(tmp) / "claims.json").read_text())
        assert state["claims"]["81"]["state"] == "claimed"


def test_pre_pr_check_skips_released_claim():
    gh = FakeGh()
    gh.add(82)
    gh.add(83)
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        c.claim([82, 83])
        c.release([82], "dropped_by_host")  # claim released mid-cycle
        # foreign scope=all release wipes our marker without touching claims.json
        gh.issues[83]["comments"].append(
            {"body": "sweep\n\n" + nqc.marker("release", "other", "h", scope="all"),
             "createdAt": "2026-11-20T22:30:00Z"})
        out = c.pre_pr_check([82, 83])
        assert out["proceed"] == []
        reasons = {s["issue"]: s["reason"] for s in out["skip"]}
        assert reasons == {82: "claim_released", 83: "claim_released"}


def test_cli_pre_pr_check_round_trip():
    gh = FakeGh()
    gh.add(84)
    with tempfile.TemporaryDirectory() as tmp:
        claims = str(Path(tmp) / "claims.json")
        assert nqc.main(["--repo", "o/r", "--claims", claims, "--host", "h", "init"], runner=gh) == 0
        assert nqc.main(["--repo", "o/r", "--claims", claims, "claim", "--issues", "#84"], runner=gh) == 0
        assert nqc.main(["--repo", "o/r", "--claims", claims, "pre-pr-check",
                         "--issues", "84"], runner=gh) == 0
        gh.issues[84]["state"] = "CLOSED"  # closed mid-cycle
        assert nqc.main(["--repo", "o/r", "--claims", claims, "pre-pr-check",
                         "--issues", "84"], runner=gh) == 3


def test_pre_pr_check_without_cycle_claims_file_is_safe_skip():
    # A lane pointed at a missing claims file must NOT proceed — and the
    # read-only guard must NOT create one (#7132 P1/P2: a mistyped --claims
    # path initializes a fresh cycle instead of reporting the prerequisite).
    gh = FakeGh()
    gh.add(85, labels=["in progress"])
    with tempfile.TemporaryDirectory() as tmp:
        missing = Path(tmp) / "no-such-claims.json"
        c = claimer(gh, tmp)
        c.path = missing
        c.state = {}
        out = c.pre_pr_check([85])
        assert out["proceed"] == []
        assert [s["issue"] for s in out["skip"]] == [85]
        assert out["skip"][0]["reason"] == "claim_released"
        assert not missing.exists()


def test_claim_reclaims_label_less_stale_marker_after_prose_release():
    # Observed #8079: claim marker 2026-12-12, a prose-only release the same
    # day (no night-claim release marker), no in progress label since.
    gh = FakeGh()
    gh.clock = dt.datetime(2026, 12, 20, 16, 47, 3, tzinfo=dt.timezone.utc)
    gh.add(90, comments=[
        other_claim("stonemonkey-20261212T081057Z", "2026-12-12T08:12:22Z", host="stonemonkey"),
        ("Releasing stale `in progress` claim from cycle ...", "2026-12-12T21:57:23Z"),
    ], updated="2026-12-17T22:13:05Z")
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        out = c.claim([90])
        assert out["claimed"] == [90] and out["conflicts"] == []
        assert labels(gh, 90) == ["in progress"]
        assert [a["cycle"] for a in nqc.active_claims(gh.issues[90])] == [c.cycle]
        bodies = [cm["body"] for cm in gh.issues[90]["comments"]]
        assert any("reason=stale_claim_marker_over_24h_no_label" in b
                   and "scope=all" in b for b in bodies)


def test_claim_keeps_conflict_for_fresh_or_labeled_markers():
    gh = FakeGh()
    gh.clock = dt.datetime(2026, 12, 20, 16, 47, 3, tzinfo=dt.timezone.utc)
    old = "2026-12-12T08:12:22Z"
    fresh = "2026-12-20T12:00:00Z"
    gh.add(91, labels=["in progress"], comments=[other_claim("fresh-labeled", fresh)])
    gh.add(92, labels=["in progress"], comments=[other_claim("old-labeled", old)])
    gh.add(93, comments=[other_claim("fresh-label-less", fresh)])
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        out = c.claim([91, 92, 93])
        assert out["claimed"] == []
        assert {x["issue"]: x["reason"] for x in out["conflicts"]} == {
            91: "claimed_by_other", 92: "claimed_by_other", 93: "claimed_by_other"}
        assert labels(gh, 91) == ["in progress"] and labels(gh, 92) == ["in progress"]
        assert labels(gh, 93) == []
        assert not any(a[:2] == ["issue", "comment"] for a in gh.calls)


def test_claim_keeps_label_less_stale_marker_when_open_pr_covers():
    gh = FakeGh()
    gh.clock = dt.datetime(2026, 12, 20, 16, 47, 3, tzinfo=dt.timezone.utc)
    gh.add(94, comments=[other_claim("old", "2026-12-12T08:12:22Z")])
    gh.prs = [{"number": 901, "title": "x", "body": "", "headRefName": "fix/issue-94-thing"}]
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        out = c.claim([94])
        assert out["claimed"] == []
        assert out["conflicts"][0]["reason"] == "claimed_by_other"
        assert labels(gh, 94) == []


def test_cli_claim_stale_hours_threshold():
    gh = FakeGh()
    now = dt.datetime.now(dt.timezone.utc)
    gh.clock = now
    old30 = (now - dt.timedelta(hours=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
    gh.add(95, comments=[other_claim("old", old30)])
    with tempfile.TemporaryDirectory() as tmp:
        claims = str(Path(tmp) / "claims.json")
        assert nqc.main(["--repo", "o/r", "--claims", claims, "--host", "h", "init"], runner=gh) == 0
        assert nqc.main(["--repo", "o/r", "--claims", claims, "claim",
                         "--issues", "95", "--stale-hours", "48"], runner=gh) == 0
        state = json.loads(Path(claims).read_text())
        assert state["claims"]["95"]["state"] == "conflict"
        assert nqc.main(["--repo", "o/r", "--claims", claims, "claim",
                         "--issues", "95"], runner=gh) == 0
        state = json.loads(Path(claims).read_text())
        assert state["claims"]["95"]["state"] == "claimed"


class LookupFailingGh(FakeGh):
    """FakeGh whose ``issue view`` fails for selected issue numbers."""

    def __init__(self, failing: set[int]):
        super().__init__()
        self.failing = failing

    def __call__(self, args, stdin=None):
        if args[:2] == ["issue", "view"] and int(args[2]) in self.failing:
            self.calls.append(args)
            raise RuntimeError("gh issue view failed: HTTP 502")
        return super().__call__(args, stdin)


def test_claim_pr_opened_state_short_circuits_lookup():
    gh = FakeGh()
    gh.add(96)
    with tempfile.TemporaryDirectory() as tmp:
        state = {"cycle_id": "c1", "claims": {
            "96": {"state": "pr_opened", "at": "2026-12-18T10:00:00Z"}}}
        (Path(tmp) / "claims.json").write_text(json.dumps(state))
        c = claimer(gh, tmp)
        out = c.claim([96])
        assert out["claimed"] == [96] and out["conflicts"] == []
        assert gh.calls == []
        assert labels(gh, 96) == []


def test_claim_lookup_failure_records_conflict_and_continues():
    gh = LookupFailingGh({97})
    gh.add(97)
    gh.add(98)
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        out = c.claim([97, 98])
        assert out["claimed"] == [98]
        assert out["conflicts"] == [{
            "issue": 97, "reason": "lookup_failed",
            "detail": "gh issue view failed: HTTP 502"}]
        state = json.loads((Path(tmp) / "claims.json").read_text())
        assert state["claims"]["97"] == {
            "state": "conflict", "reason": "lookup_failed"}
        assert state["claims"]["98"]["state"] == "claimed"
        assert labels(gh, 97) == [] and labels(gh, 98) == ["in progress"]


def test_claim_stale_expiry_shares_covered_pr_lookup_across_issues():
    gh = FakeGh()
    gh.clock = dt.datetime(2026, 12, 20, 16, 47, 3, tzinfo=dt.timezone.utc)
    old = "2026-12-12T08:12:22Z"
    gh.add(99, comments=[other_claim("old-a", old)])
    gh.add(100, comments=[other_claim("old-b", old)])
    gh.prs = [{"number": 902, "title": "x", "body": "", "headRefName": "fix/issue-99-thing"}]
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        out = c.claim([99, 100])
        assert out["claimed"] == [100]
        assert out["conflicts"] == [{"issue": 99, "reason": "claimed_by_other",
                                     "owner": "old-a@mayank-box"}]
        pr_lookups = [a for a in gh.calls if a[:2] == ["pr", "list"]]
        assert len(pr_lookups) == 1
        assert labels(gh, 99) == [] and labels(gh, 100) == ["in progress"]
        bodies = [cm["body"] for cm in gh.issues[100]["comments"]]
        assert "reason=stale_claim_marker_over_24h_no_label" in bodies[1]
        assert "scope=all" in bodies[1]
        assert "action=claim" in bodies[2]
        assert not any("scope=all" in cm["body"] for cm in gh.issues[99]["comments"])
        state = json.loads((Path(tmp) / "claims.json").read_text())
        assert state["claims"]["99"]["state"] == "conflict"
        assert state["claims"]["100"]["state"] == "claimed"


def test_claim_keeps_own_marker_when_foreign_marker_is_stale():
    gh = FakeGh()
    gh.clock = dt.datetime(2026, 12, 20, 16, 47, 3, tzinfo=dt.timezone.utc)
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        gh.add(101, labels=["in progress"], comments=[
            ("mine\n\n" + nqc.marker("claim", c.cycle, "stonemonkey"), "2026-12-12T08:00:00Z"),
            other_claim("foreign-old", "2026-12-12T08:12:22Z"),
        ])
        out = c.claim([101])
        assert out["claimed"] == [101] and out["conflicts"] == []
        assert len(gh.issues[101]["comments"]) == 2
        assert labels(gh, 101) == ["in progress"]
        assert [a["cycle"] for a in nqc.active_claims(gh.issues[101])] == [c.cycle, "foreign-old"]
        state = json.loads((Path(tmp) / "claims.json").read_text())
        assert state["claims"]["101"]["state"] == "claimed"


def test_claim_pre_existing_earlier_foreign_marker_wins_lost_race():
    gh = FakeGh()
    gh.clock = dt.datetime(2026, 12, 20, 16, 47, 3, tzinfo=dt.timezone.utc)
    with tempfile.TemporaryDirectory() as tmp:
        c = claimer(gh, tmp)
        c.init()
        gh.add(102, labels=["in progress"], comments=[
            other_claim("foreign-early", "2026-12-20T10:00:00Z"),
            ("mine\n\n" + nqc.marker("claim", c.cycle, "stonemonkey"), "2026-12-20T11:00:00Z"),
        ])
        out = c.claim([102])
        assert out["claimed"] == []
        assert out["conflicts"] == [{
            "issue": 102, "reason": "lost_race", "owner": "foreign-early"}]
        bodies = [cm["body"] for cm in gh.issues[102]["comments"]]
        assert len(bodies) == 3
        assert "reason=lost_race_to_foreign-early" in bodies[2]
        assert labels(gh, 102) == ["in progress"]
        state = json.loads((Path(tmp) / "claims.json").read_text())
        assert state["claims"]["102"] == {
            "state": "conflict", "reason": "lost_race", "owner": "foreign-early"}
