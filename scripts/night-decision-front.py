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
"""Deterministic decision-front for night-issue-prs (gh facts only).

Replaces the expensive Preflight / Reconcile / Triage Grok agents when the
host can rank a queue from JSON. Skip signals come from labels/titles only.

Fail-open: missing optional files still produce a queue from issues+PRs.

Does not call GitHub unless --live is set (tests pass fixture JSON).
Does not merge PRs. Mechanical close list is emitted; --apply-closes is
off by default (workflow agent may pass it after reading the list).
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
import time
from pathlib import Path

FIXES_RE = re.compile(r"(?:fixes|closes|resolves)\s+#(\d+)", re.I)
ISSUE_HEAD_RE = re.compile(r"issue-(\d+)")
PARENT_TITLE_RE = re.compile(r"issue\s+(\d+)\s+slice", re.I)
PARENT_BODY_RE = re.compile(r"parent:\s*#(\d+)", re.I)
PN_RE = re.compile(r"^p([1-8])$", re.I)

# 2.2.11-draft — gate-hint adjudication: deterministic human-gate language
# hints on queue rows. Hints are NOT skips (queue composition unchanged);
# they force a bounded triage gate-audit pass instead of a blind Work walk.
# Evidence: 2026-11-12 run seated 8/12 human-gated/stale rows as implement
# (UAT smoke/record, usability study, customer snapshot env, maintainer
# decision).
GATE_HINT_PATTERNS: list[tuple[str, "re.Pattern[str]"]] = [
    ("human_uat", re.compile(
        r"\bUAT\b|usability stud|operator trial"
        r"|human (tester|sign-?off|trial|review|confirmation)|wall-clock", re.I)),
    ("customer_env", re.compile(
        r"customer.snapshot|customer-like|customer env|snapshot env", re.I)),
    ("maintainer_decision", re.compile(
        r"maintainer decision|decision needed|awaiting.*decision", re.I)),
    ("soak_gate", re.compile(r"\bsoak\b", re.I)),
]

THRASH_HINTS = (
    "sitemanage-beans.xml",
    "paths.ts",
    "messages.ts",
    "DeveloperShell.tsx",
    "allowlists.ts",
    "developer/rest.md",
    "package.json",
    "CatalogRestJaxrsRegistrationTest.java",
)

SELF_OPERATORS = frozenset({"operator:grok", "operator:night-issue-prs"})


def _load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def _label_names(labels: object) -> list[str]:
    if not labels:
        return []
    names = []
    for lab in labels:
        if isinstance(lab, str):
            names.append(lab)
        elif isinstance(lab, dict) and isinstance(lab.get("name"), str):
            names.append(lab["name"])
    return names


def _login(obj: object) -> str:
    if obj is None:
        return ""
    if isinstance(obj, str):
        return obj
    if isinstance(obj, dict):
        return str(obj.get("login") or "")
    return ""


def _assignees(raw: object) -> list[str]:
    if not raw:
        return []
    return [a for a in (_login(x) for x in raw) if a]


def normalize_issue(raw: dict) -> dict:
    author = raw.get("author")
    return {
        "number": int(raw["number"]),
        "title": str(raw.get("title") or ""),
        "body": str(raw.get("body") or ""),
        "labels": _label_names(raw.get("labels")),
        "assignees": _assignees(raw.get("assignees")),
        "author": _login(author) or str(author or "unknown"),
        "updatedAt": str(raw.get("updatedAt") or ""),
    }


def normalize_pr(raw: dict) -> dict:
    head = raw.get("headRefName") or raw.get("head") or ""
    if isinstance(head, dict):
        head = head.get("ref") or ""
    files = []
    for f in raw.get("files") or []:
        if isinstance(f, str):
            files.append(f)
        elif isinstance(f, dict):
            p = f.get("path") or f.get("filename")
            if p:
                files.append(str(p))
    reviews = raw.get("reviews") or []
    approved = False
    for rev in reviews:
        if isinstance(rev, dict) and str(rev.get("state") or "").upper() == "APPROVED":
            approved = True
    mergeable = str(raw.get("mergeable") or raw.get("mergeStateStatus") or "")
    return {
        "number": int(raw["number"]),
        "title": str(raw.get("title") or ""),
        "body": str(raw.get("body") or ""),
        "head": str(head),
        "state": str(raw.get("state") or "OPEN").upper(),
        "author": _login(raw.get("author")),
        "labels": _label_names(raw.get("labels")),
        "files": files,
        "approved": approved,
        "mergeable": mergeable.upper(),
        "isDraft": bool(raw.get("isDraft") or raw.get("draft")),
    }


def normalize_alert(raw: dict) -> dict:
    """Normalize one code-scanning alert (raw `gh api code-scanning/alerts` shape).

    Tolerates the pre-shaped `{number, rule_id, severity, state}` form that
    preflight writes, so both shapes flow through the same counter.
    """
    rule = raw.get("rule") or {}
    severity = (
        raw.get("severity")
        or rule.get("severity")
        or rule.get("security_severity_level")
        or ""
    )
    return {
        "number": int(raw["number"]),
        "rule_id": str(raw.get("rule_id") or rule.get("id") or ""),
        "severity": str(severity).lower(),
        "state": str(raw.get("state") or "open").lower(),
    }


def count_open_alerts(alerts_raw: list | None) -> int:
    """Count open code-scanning alerts.

    Returns -1 (unknown) when no alert inventory was supplied — the skip
    matrix treats unknown as fail-open (run the audit), never as zero.
    A supplied-but-empty list is a genuine known-zero.
    """
    if alerts_raw is None:
        return -1
    return sum(1 for a in alerts_raw if normalize_alert(a)["state"] == "open")


def parent_of(issue: dict) -> int:
    m = PARENT_TITLE_RE.search(issue["title"])
    if m:
        return int(m.group(1))
    m = PARENT_BODY_RE.search(issue.get("body") or "")
    if m:
        return int(m.group(1))
    return int(issue["number"])


def priority_of(issue: dict) -> str:
    for name in issue["labels"]:
        m = PN_RE.match(name.strip())
        if m:
            return "p" + m.group(1)
    return "Unset"


def is_debt(issue: dict) -> bool:
    labels = {n.lower() for n in issue["labels"]}
    if "tech-debt" in labels:
        return True
    p = priority_of(issue)
    return p in ("p7", "p8")


def gate_hint_for(issue: dict) -> str:
    """Name the first human-gate language hit in title+body, else "".

    Deterministic hint only — triage/host adjudicates live (UAT evidence may
    have landed since, a "decision needed" may be agent-researchable, etc.).
    """
    blob = issue.get("title", "") + "\n" + (issue.get("body") or "")
    for name, rx in GATE_HINT_PATTERNS:
        if rx.search(blob):
            return name
    return ""


# Statuses that mean "a recent run looked at this and made no progress".
# Note "verified_no*" only: a plain "verified_passing" verdict IS progress.
NO_PROGRESS_PREFIXES = ("skipped", "blocked", "human_blocked", "verified_no")


def recent_no_progress(work_dir: "Path", hours: int = 72) -> set[int]:
    """Issue numbers with a no-progress verdict in recent work-*.json files.

    Window (~72h ≈ 3 nightly runs) IS the expiry: entries age out so stale
    blocks get re-probed instead of entombing issues. Fail-open: unreadable
    or missing files yield an empty set (legacy behavior). Same source the
    host already mines for --debt-exclude/--debt-seated, extended to ALL
    classes so product reseats (e.g. verified_no_change re-queued nightly)
    also trigger triage adjudication instead of burning a Work seat.
    """
    out: set[int] = set()
    try:
        files = list(work_dir.glob("work-*.json"))
    except OSError:
        return out
    cutoff = time.time() - hours * 3600
    for f in files:
        try:
            if f.stat().st_mtime < cutoff:
                continue
            d = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(d, dict):
            continue
        if str(d.get("status", "")).startswith(NO_PROGRESS_PREFIXES):
            try:
                out.add(int(d.get("issue_number")))
            except (TypeError, ValueError):
                continue
    return out


def recent_verified_no_change(work_dir: "Path", hours: int = 72) -> set[int]:
    """Issue numbers with a recent ``verified_no*`` verdict in ``work-*.json``.

    Unlike ``recent_no_progress`` (which only flags reseats for triage),
    repeat ``verified_no_change`` issues are hard-excluded from the queue for
    ``hours`` so the loop stops burning Work seats on already-shipped work.
    Fail-open on OSError/JSON errors.
    """
    out: set[int] = set()
    if hours <= 0:
        return out
    try:
        files = list(work_dir.glob("work-*.json"))
    except OSError:
        return out
    cutoff = time.time() - hours * 3600
    for f in files:
        try:
            if f.stat().st_mtime < cutoff:
                continue
            d = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(d, dict):
            continue
        if str(d.get("status", "")).startswith("verified_no"):
            try:
                out.add(int(d.get("issue_number")))
            except (TypeError, ValueError):
                continue
    return out


def is_slice_or_residual(issue: dict) -> bool:
    t = issue["title"]
    tl = t.lower()
    if "slice" in tl:
        return True
    if tl.startswith("residual:") or tl.startswith("issue "):
        return True
    return False


def is_epic_title(issue: dict) -> bool:
    t = issue["title"]
    if t.startswith("[8.2]"):
        return True
    if "epic" in t.lower() and "slice" not in t.lower():
        return True
    return False


def covering_map(prs: list[dict]) -> dict[int, int]:
    covered: dict[int, int] = {}
    for pr in prs:
        if pr["state"] not in ("OPEN", ""):
            continue
        blob = pr["title"] + "\n" + pr["body"] + "\n" + pr["head"]
        for m in FIXES_RE.finditer(blob):
            covered[int(m.group(1))] = pr["number"]
        for m in ISSUE_HEAD_RE.finditer(pr["head"]):
            covered[int(m.group(1))] = pr["number"]
    return covered


def merged_map(prs: list[dict]) -> dict[int, int]:
    """Map issue -> merged PR number via Fixes #N (deterministic, no judgment).

    The feed is host-prefiltered (`gh pr list --state merged`); entries still
    marked OPEN are ignored defensively. A hit routes the issue to
    `already_merged_via#PR` — reconcile/host verifies acceptance criteria
    before any close (existing close gate).
    """
    merged: dict[int, int] = {}
    for pr in prs:
        if pr["state"] == "OPEN":
            continue
        blob = pr["title"] + "\n" + pr["body"] + "\n" + pr["head"]
        for m in FIXES_RE.finditer(blob):
            merged[int(m.group(1))] = pr["number"]
        for m in ISSUE_HEAD_RE.finditer(pr["head"]):
            merged[int(m.group(1))] = pr["number"]
    return merged


def pr_touches_thrash(pr: dict) -> bool:
    for path in pr["files"]:
        for hint in THRASH_HINTS:
            if hint in path.replace("\\", "/"):
                return True
    return False


def cluster_recommended(prs: list[dict], min_prs: int) -> bool:
    open_prs = [p for p in prs if p["state"] in ("OPEN", "")]
    if len(open_prs) < 2:
        return False
    groups: dict[str, set[int]] = {}
    dirty = 0
    for pr in open_prs:
        st = pr["mergeable"]
        if st in ("CONFLICTING", "DIRTY"):
            dirty += 1
        for path in pr["files"]:
            groups.setdefault(path, set()).add(pr["number"])
    for members in groups.values():
        if len(members) >= min_prs:
            return True
        if len(members) >= 2 and dirty >= 2:
            return True
    return False


def rule_skip_issue(issue: dict) -> tuple[bool, str]:
    labels = {n.lower() for n in issue["labels"]}
    if "not safe for agents" in labels:
        return True, "not_safe_agents"
    if "in progress" in labels or "in-progress" in labels:
        return True, "in_progress"
    if "migrated" in labels:
        return True, "migrated"
    if "blocked" in labels:
        # External gate (soak / customer env / human UAT / upstream).
        # Stays out of every queue until a human removes the label.
        return True, "blocked_label"
    if issue["assignees"]:
        return True, "assigned"
    return False, ""


def compute_low_slots(max_issues: int, quota_pct: int, min_debt_slots: int = 0) -> int:
    """Floor-plus-one debt seats with an optional floor (2.2.6-draft).

    Floor division (max*quota//100) truncates a small-max reservation to 0
    (max=3, quota=20 -> 0), which is the observed "debt never selected"
    failure. Floor-plus-one guarantees quota>0 yields >=1 seat when max_issues>=1.
    min_debt_slots is the explicit "tech-debt count" floor: when the
    operator passes a debt count, it wins over the percentage.
    """
    if max_issues <= 0:
        return 0
    quota_pct = max(0, min(50, quota_pct))
    if quota_pct <= 0 and min_debt_slots <= 0:
        return 0
    floor_slots = (max_issues * quota_pct) // 100 if quota_pct > 0 else 0
    if quota_pct > 0 and max_issues >= 1:
        floor_slots = max(floor_slots, 1)
    return max(floor_slots, max(0, min_debt_slots), 0)


def pn_rank(p: str) -> int:
    order = {
        "p1": 0,
        "p2": 1,
        "p3": 2,
        "p4": 3,
        "p5": 4,
        "p6": 5,
        "Unset": 6,
        "p7": 7,
        "p8": 8,
    }
    return order.get(p, 6)


def peer_eligible(pr: dict, self_model_label: str) -> bool:
    labels = {n.lower() for n in pr["labels"]}
    if pr["approved"]:
        return False
    if pr["mergeable"] in ("CONFLICTING", "DIRTY"):
        return False
    other_op = False
    other_model = False
    own_model = False
    for n in labels:
        if n.startswith("operator:") and n not in SELF_OPERATORS:
            other_op = True
        if n.startswith("model:"):
            if self_model_label and n == self_model_label.lower():
                own_model = True
            else:
                other_model = True
    if other_op or other_model:
        return True
    if own_model and not other_op:
        return False
    return False


def order_debt(
    debt_c: list[dict],
    exclude: set[int] | None = None,
    seed: int | None = None,
    seated: set[int] | None = None,
) -> list[dict]:
    """Order the debt pool with rotation (2.2.8-draft, cross-tier 2.2.9-draft,
    win-cooldown + block-expiry follow-ons).

    Lowest-number-first reseats the same blocked issues every night
    (observed: #1820/#1976 two cycles running while 20 debt candidates
    waited; then #1978/#1820 seated a third time under 2.2.8 because pN
    tier outranked exclusion while every fresh debt candidate was p8).
    Tier-first fresh ordering has the mirror defect: the same top-tier
    fresh items win every seat while dozens of p8s wait (observed: a 43-deep
    pool where 23 p8s never reached the nightly-seeded lottery because p3/p7
    fresh items always outranked them). Instead:
    - issues in `exclude` (attempted-and-blocked in recent cycles, passed
      by the host from prior scratch/work-*.json verdicts) sort AFTER
      ALL fresh issues, regardless of pN tier. A blocked p2 yields to a
      fresh p8 for one cycle; it returns when off the exclude list.
      Reordering only, never removal — an all-excluded pool still fills
      the seat (fail-open).
    - issues in `seated` (won a debt seat in a recent cycle: `pr_opened`
      in the host's window) sort after UNSEATED fresh issues, regardless
      of tier — a just-worked p3 yields to a never-seated p8 so the seats
      rotate through the pool instead of camping on one tier band.
    - within the same (excluded, seated) flag group, order by pN tier, then
      randomly under the given seed for auditability. Seed None keeps
      legacy number order (deterministic; existing callers unaffected).
    Expiry is by windowed host input (the host passes only the last few
    cycles), never by counters in this script.
    """
    excluded = exclude or set()
    seated_set = seated or set()
    keys: dict[int, float] = {}
    if seed is not None:
        rng = random.Random(seed)
        for c in debt_c:
            keys[id(c)] = rng.random()

    def sort_key(c):
        # Exclusion outranks tier (2.2.9): a blocked p2 yields to fresh p8.
        # Win-cooldown outranks tier too: a just-worked p3 yields to an
        # unseated p8, so seats rotate instead of camping on one tier band.
        n = c["issue"]["number"]
        flag = 1 if n in excluded else 0
        cooled = 1 if n in seated_set else 0
        tier = pn_rank(c["priority"])
        tie = keys[id(c)] if seed is not None else c["issue"]["number"]
        return (flag, cooled, tier, tie)

    return sorted(debt_c, key=sort_key)


def build_queue(
    issues: list[dict],
    prs: list[dict],
    max_issues: int,
    low_slots: int,
    debt_exclude: set[int] | None = None,
    debt_seed: int | None = None,
    debt_seated: set[int] | None = None,
    recent_blocked: set[int] | None = None,
    merged: dict[int, int] | None = None,
    verified_no_change: set[int] | None = None,
    max_per_parent: int = 4,
) -> tuple[list[dict], dict]:
    """Rank diversity-first round-robin queue with RESERVED debt seats (2.2.6-draft).

    - priority_slots = max_issues - min(low_slots, max_issues) are for
      PRODUCT only; DEBT may fill low_slots only.
    - PRODUCT is capped at priority_slots so a reserved debt seat cannot be
      starved by product overflow (previous code capped product at
      max_issues, making the reservation advisory-only).
    - Selection is diversity-first round-robin capped at max_per_parent per
      parent (default 4; pass 1 for strict one-per-parent). Round r picks at
      most one additional slice per parent so distinct parents are seated
      first before siblings fill remaining capacity.
    - low_slots uses floor-plus-one at the caller; a quota>0 with a small
      max_issues (e.g. max=3, quota=34) must yield >=1 debt seat, not 0
      via integer truncation. See compute_low_slots().
    - debt pool order uses order_debt(): recently-blocked issues (host
      --debt-exclude) sort after ALL fresh debt regardless of pN tier;
      same-flag ties break by tier, then randomly under --debt-seed.
      Exclusion reorders, never starves.
    """
    covered = covering_map(prs)
    open_prs = [p for p in prs if p["state"] in ("OPEN", "")]
    thrash_busy = any(pr_touches_thrash(p) for p in open_prs)
    parents_covered = set()
    for issue in issues:
        n = issue["number"]
        if n in covered:
            parents_covered.add(parent_of(issue))
            parents_covered.add(n)

    candidates = []
    skipped = []
    for issue in issues:
        n = issue["number"]
        skip, kind = rule_skip_issue(issue)
        if skip:
            skipped.append((n, kind))
            continue
        if is_epic_title(issue) and not is_slice_or_residual(issue):
            skipped.append((n, "epic"))
            continue
        if n in covered:
            skipped.append((n, "covering_pr"))
            continue
        par = parent_of(issue)
        if par in parents_covered or par in covered:
            skipped.append((n, "sibling_covering_pr"))
            continue
        if merged and n in merged:
            skipped.append((n, "already_merged_via#" + str(merged[n])))
            continue
        if verified_no_change and n in verified_no_change:
            skipped.append((n, "verified_no_change_cooldown"))
            continue
        if thrash_busy and par in parents_covered:
            skipped.append((n, "hot_path_busy"))
            continue
        debt = is_debt(issue)
        candidates.append(
            {
                "issue": issue,
                "parent": par,
                "priority": priority_of(issue),
                "debt": debt,
            }
        )

    product = [c for c in candidates if not c["debt"]]
    debt_c = [c for c in candidates if c["debt"]]
    product.sort(key=lambda c: (pn_rank(c["priority"]), c["issue"]["number"]))
    debt_c = order_debt(debt_c, debt_exclude, debt_seed, debt_seated)

    queue = []
    queued_nums: set[int] = set()
    parent_counts: dict[int, int] = {}
    cap_per_parent = max(1, max_per_parent)
    priority_slots = max(0, max_issues - min(low_slots, max_issues))
    debt_queued = 0
    product_queued = 0
    for pool, cap, debt_flag in ((product, priority_slots, False), (debt_c, low_slots, True)):
        for r in range(cap_per_parent):
            added_in_round = 0
            for c in pool:
                if len(queue) >= max_issues:
                    break
                if debt_flag:
                    if debt_queued >= low_slots:
                        break
                elif product_queued >= priority_slots:
                    break
                issue = c["issue"]
                num = issue["number"]
                if num in queued_nums:
                    continue
                par = c["parent"]
                if parent_counts.get(par, 0) != r:
                    continue
                item = {
                    "issue_number": num,
                    "title": issue["title"],
                    "disposition": "implement",
                    "gate_hint": gate_hint_for(issue),
                    "reseated": num in (recent_blocked or set()),
                    "rationale": f"decision-front leftover; per-parent<={cap_per_parent}; no covering PR",
                    "work_summary": (
                        "PARENT #"
                        + str(par)
                        + ". Implement this slice as one vertical PR (REST+impl+UI+"
                        "Playwright H2+product-docs as applicable). Update parent "
                        "## Agent progress. Out of scope: sibling slices."
                    ),
                    "priority": c["priority"],
                    "parent_issue": par,
                    "modules": "",
                    "slice_title": issue["title"],
                    "split_plan": "",
                    "_debt": c["debt"],
                }
                queue.append(item)
                queued_nums.add(num)
                parent_counts[par] = parent_counts.get(par, 0) + 1
                added_in_round += 1
                if debt_flag:
                    debt_queued += 1
                else:
                    product_queued += 1
            if added_in_round == 0:
                break

    for item in queue:
        item.pop("_debt", None)
    stats = {
        "candidates": len(candidates),
        "skipped": skipped[:40],
        "product_queued": product_queued,
        "debt_queued": debt_queued,
        "debt_candidates": len(debt_c),
        "debt_excluded": sorted((debt_exclude or set())),
        "debt_seated": sorted((debt_seated or set())),
        "debt_seed": debt_seed,
        "verified_no_change_excluded": sorted((verified_no_change or set())),
        "product_candidates": len(product),
        "priority_slots": priority_slots,
        "low_slots": low_slots,
    }
    return queue[:max_issues], stats


def build_signals(
    issues: list[dict],
    prs: list[dict],
    self_model_label: str,
    cluster_min_prs: int,
) -> dict:
    open_prs = [p for p in prs if p["state"] in ("OPEN", "")]
    blockers = []
    peer = []
    approved = []
    for pr in open_prs:
        n = pr["number"]
        if pr["mergeable"] in ("CONFLICTING", "DIRTY"):
            blockers.append(n)
        if pr["approved"]:
            approved.append(n)
        if peer_eligible(pr, self_model_label):
            peer.append(n)
    return {
        "owned_pr_count": len(open_prs),
        "blocker_pr_count": len(blockers),
        "blocker_prs": ",".join("#" + str(n) for n in blockers),
        "peer_eligible_count": len(peer),
        "peer_eligible_prs": ",".join("#" + str(n) for n in peer),
        "prs_with_approve_count": len(approved),
        "prs_with_approve": ",".join("#" + str(n) for n in approved),
        "cluster_recommended": cluster_recommended(open_prs, cluster_min_prs),
        "cycle_verify_residual_count": sum(
            1 for i in issues if i["title"].startswith("[night-issues: Cycle Verify]")
        ),
        "qa_failed_count": sum(
            1 for i in issues if "qa: failed" in {n.lower() for n in i["labels"]}
        ),
    }


def close_candidates(issues: list[dict]) -> list[int]:
    out = []
    for issue in issues:
        labels = {n.lower() for n in issue["labels"]}
        if "migrated" in labels:
            out.append(issue["number"])
    return sorted(set(out))


def compact_inventory(issues: list[dict], max_rows: int = 40) -> str:
    lines = []
    for issue in issues[:max_rows]:
        p = priority_of(issue)
        lines.append(
            "#"
            + str(issue["number"])
            + " | "
            + issue["author"]
            + " | "
            + p
            + " | "
            + issue["title"]
        )
    return "\n".join(lines)


def run(
    issues_raw: list,
    prs_raw: list,
    max_issues: int,
    low_slots: int,
    self_model_label: str,
    cluster_min_prs: int,
    alerts_raw: list | None = None,
    debt_exclude: set[int] | None = None,
    debt_seed: int | None = None,
    debt_seated: set[int] | None = None,
    work_dir: "Path | None" = None,
    merged_prs_raw: list | None = None,
    verified_no_change_hours: int = 72,
    max_per_parent: int = 4,
) -> dict:
    issues = [normalize_issue(x) for x in issues_raw]
    prs = [normalize_pr(x) for x in prs_raw]
    merged = merged_map([normalize_pr(x) for x in (merged_prs_raw or [])])
    recent_blocked = recent_no_progress(work_dir) if work_dir is not None else set()
    vnc_excluded = (
        recent_verified_no_change(work_dir, hours=verified_no_change_hours)
        if work_dir is not None and verified_no_change_hours > 0
        else set()
    )
    queue, stats = build_queue(
        issues, prs, max_issues, low_slots, debt_exclude, debt_seed,
        debt_seated, recent_blocked, merged, vnc_excluded,
        max_per_parent=max_per_parent,
    )
    signals = build_signals(issues, prs, self_model_label, cluster_min_prs)
    open_alert_count = count_open_alerts(alerts_raw)
    closes = close_candidates(issues)
    implement = ",".join("#" + str(q["issue_number"]) for q in queue)
    notes = (
        "decision-front script: queued "
        + str(len(queue))
        + "/"
        + str(max_issues)
        + " per-parent<="
        + str(max(1, max_per_parent))
        + "; skipped="
        + str(len(stats["skipped"]))
        + "; cluster_recommended="
        + str(signals["cluster_recommended"]).lower()
        + ". Does not create new DESIGN_GAPS children (host may spawn Triage if slots empty)."
    )
    return {
        "status": "ok",
        "summary": (
            "decision-front issues="
            + str(len(issues))
            + " open_prs="
            + str(signals["owned_pr_count"])
            + " queued="
            + str(len(queue))
            + " close_hints="
            + str(len(closes))
        ),
        "inventory": compact_inventory(issues),
        "signals_complete": True,
        "open_alert_count": open_alert_count,
        "issues_scanned": 0,
        "issues_stale": 0,
        "issues_cleared": 0,
        "issues_kept": "",
        "issues_cleared_list": "",
        "label_name_used": "in progress",
        "blocked": "",
        "queue": queue,
        "notes": notes,
        "implement_candidates": implement,
        "issues_inspected": len(issues),
        "issues_closed": 0,
        "issues_closed_list": "",
        "qa_failed_closed": 0,
        "qa_failed_closed_list": "",
        "remaining_notes": notes,
        "close_hints": ",".join("#" + str(n) for n in closes),
        "expand_needed": len(queue) < max_issues,
        "gate_hints_needed": sum(1 for q in queue if q.get("gate_hint")),
        "reseats_needed": sum(1 for q in queue if q.get("reseated")),
        "verified_no_change_excluded": sorted(vnc_excluded),
        **signals,
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="night-decision-front.py")
    p.add_argument("--issues", required=True, help="JSON array of gh issues")
    p.add_argument("--prs", help="JSON array of open PRs (default empty)")
    p.add_argument(
        "--merged-prs",
        help=(
            "JSON array of MERGED PRs (gh pr list --state merged shape). "
            "Issues named by Fixes #N in a merged body are routed to "
            "already_merged_via#PR (close still gated on evidence). "
            "Omit when the fetch failed (fail-open: no merged-PR skips)."
        ),
    )
    p.add_argument(
        "--alerts",
        help=(
            "JSON array of code-scanning alerts (gh api code-scanning/alerts "
            "shape). Omit when the fetch failed: open_alert_count becomes -1 "
            "(unknown, audit runs fail-open). Never pass an empty list unless "
            "the API genuinely returned zero open alerts."
        ),
    )
    p.add_argument("--out", required=True)
    p.add_argument("--max-issues", type=int, default=3)
    p.add_argument("--low-slots", type=int, default=None)
    p.add_argument(
        "--low-priority-quota-pct",
        type=int,
        default=20,
        help="Debt tax pct seated on top of max_issues (floor pct, min 1 when quota>0; default 20, pass 0 for no debt).",
    )
    p.add_argument(
        "--min-debt-slots",
        type=int,
        default=0,
        help="Explicit tech-debt count floor: guarantees at least N debt seats.",
    )
    p.add_argument("--self-model-label", default="model:grok-4.6")
    p.add_argument("--cluster-min-prs", type=int, default=3)
    p.add_argument(
        "--debt-exclude",
        default="",
        help=(
            "CSV of debt issue numbers attempted-and-blocked in recent cycles "
            "(host builds from prior scratch/work-*.json no-progress verdicts). "
            "Reorders those after ALL fresh debt regardless of pN tier; "
            "never starves the seat."
        ),
    )
    p.add_argument(
        "--debt-seed",
        type=int,
        default=None,
        help=(
            "Seed for debt tie-breaks (host passes YYYYMMDD to rotate "
            "nightly). Omit for legacy lowest-number-first order."
        ),
    )
    p.add_argument(
        "--debt-seated",
        default="",
        help=(
            "CSV of debt issue numbers that won a seat in recent cycles "
            "(host builds from prior scratch/work-*.json pr_opened verdicts). "
            "Win-cooldown: seated debt sorts after unseated fresh debt "
            "regardless of tier, so seats rotate instead of camping on one "
            "tier band. Fail-open like --debt-exclude."
        ),
    )
    p.add_argument(
        "--verified-no-change-hours",
        type=int,
        default=72,
        help=(
            "Hard-exclude issues whose recent scratch/work-*.json has status "
            "verified_no* within this many hours (default: 72; 0 disables)."
        ),
    )
    p.add_argument(
        "--max-per-parent",
        type=int,
        default=4,
        help=(
            "Max slices queued per parent epic via diversity-first round-robin "
            "(default: 4; pass 1 for strict one-per-parent)."
        ),
    )
    args = p.parse_args(argv)

    issues_path = Path(args.issues)
    if not issues_path.is_file():
        print("unreadable --issues", file=sys.stderr)
        return 2
    issues_raw = _load_json(issues_path)
    if not isinstance(issues_raw, list):
        print("--issues must be a JSON array", file=sys.stderr)
        return 2
    prs_raw = []
    if args.prs:
        prs_path = Path(args.prs)
        if not prs_path.is_file():
            print("unreadable --prs", file=sys.stderr)
            return 2
        loaded = _load_json(prs_path)
        if not isinstance(loaded, list):
            print("--prs must be a JSON array", file=sys.stderr)
            return 2
        prs_raw = loaded
    merged_prs_raw: list = []
    if args.merged_prs:
        mps_path = Path(args.merged_prs)
        if not mps_path.is_file():
            print("unreadable --merged-prs", file=sys.stderr)
            return 2
        mloaded = _load_json(mps_path)
        if not isinstance(mloaded, list):
            print("--merged-prs must be a JSON array", file=sys.stderr)
            return 2
        merged_prs_raw = mloaded
    alerts_raw = None
    if args.alerts:
        alerts_path = Path(args.alerts)
        if not alerts_path.is_file():
            print("unreadable --alerts", file=sys.stderr)
            return 2
        loaded_alerts = _load_json(alerts_path)
        if not isinstance(loaded_alerts, list):
            print("--alerts must be a JSON array", file=sys.stderr)
            return 2
        alerts_raw = loaded_alerts

    if args.low_slots is None:
        low_slots = compute_low_slots(
            max(1, args.max_issues), args.low_priority_quota_pct, args.min_debt_slots
        )
    else:
        low_slots = max(0, args.low_slots)
    debt_exclude = {
        int(x) for x in str(args.debt_exclude).split(",") if x.strip().isdigit()
    }
    debt_seated = {
        int(x) for x in str(args.debt_seated).split(",") if x.strip().isdigit()
    }
    result = run(
        issues_raw,
        prs_raw,
        max(1, args.max_issues),
        low_slots,
        str(args.self_model_label).lower(),
        max(2, args.cluster_min_prs),
        alerts_raw,
        debt_exclude,
        args.debt_seed,
        debt_seated,
        issues_path.parent,
        merged_prs_raw=merged_prs_raw,
        verified_no_change_hours=max(0, args.verified_no_change_hours),
        max_per_parent=max(1, args.max_per_parent),
    )
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
