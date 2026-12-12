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

"""Auto-unblock GitHub issues whose cited dependency blockers have resolved."""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from typing import Any, Callable

MARKER_RE = re.compile(
    r"<!--\s*night-blocked:v1\b[^>]*\bblocked_by=([#\d,\s]+)[^>]*-->",
    re.IGNORECASE,
)

NATURAL_BLOCKER_PATTERNS = (
    re.compile(r"(?im)^\s*Blocked-by:\s*(#[0-9]+(?:\s*,\s*#[0-9]+)*)"),
    re.compile(r"(?i)\bBlocked\s+on\s+(?:upstream\s+)?(?:PR|issue)?\s*#([0-9]+)\b"),
    re.compile(r"(?i)\bUnblock\s+path\s+filed:\s*#([0-9]+)\b"),
)

HUMAN_GATE_RE = re.compile(
    r"(?i)(?:"
    r"\bhuman_uat\b|"
    r"\bhuman_blocked_by\b|"
    r"\bmaintainer_decision\b|"
    r"\bcustomer_env\b|"
    r"\bsoak_gate\b|"
    r"\bowner:\s*(?:human|ops|product|support|release-manager|maintainer|uat)\b|"
    r"\bnpm\s+publish\s+credentials\b|"
    r"\bmanual\s+usability\b|"
    r"\bmanual\s+screen\s+reader\b"
    r")"
)


def _dedupe_ints(nums: list[int], self_issue: int | None) -> list[int]:
    seen: set[int] = set()
    out: list[int] = []
    for n in nums:
        if self_issue is not None and n == self_issue:
            continue
        if n not in seen:
            seen.add(n)
            out.append(n)
    return out


def extract_blocker_refs(
    body: str,
    comments: list[dict[str, Any]],
    self_issue: int | None = None,
) -> tuple[list[int], bool]:
    """Extract dependency blocker numbers and whether the issue is human-gated.

    Inspects comments newest-first, then the issue body.
    - If a `<!-- night-blocked:v1 ... blocked_by=#123,#456 -->` marker is found,
      it explicitly declares dependency blockers (not human-gated).
    - Otherwise, checks for human-gate keywords first; if present, returns
      ([], True) so human-gated issues are never auto-unblocked.
    - Otherwise, extracts natural blocker references (`Blocked-by:`, `Blocked on`,
      `Unblock path filed:`).
    """
    texts: list[str] = []
    for c in reversed(comments or []):
        c_body = c.get("body") if isinstance(c, dict) else None
        if c_body:
            texts.append(str(c_body))
    if body:
        texts.append(body)

    for text in texts:
        marker_match = MARKER_RE.search(text)
        if marker_match:
            refs = [int(x) for x in re.findall(r"\d+", marker_match.group(1))]
            deduped = _dedupe_ints(refs, self_issue)
            if deduped:
                return deduped, False

    combined = "\n".join(texts)
    if HUMAN_GATE_RE.search(combined):
        return [], True

    found: list[int] = []
    for text in texts:
        for pat in NATURAL_BLOCKER_PATTERNS:
            for match in pat.finditer(text):
                found.extend(int(x) for x in re.findall(r"\d+", match.group(1)))
        if found:
            break

    return _dedupe_ints(found, self_issue), False


def is_blocker_resolved(item: dict[str, Any] | None) -> bool:
    """Return True if a GitHub issue or PR JSON object is resolved."""
    if not item or not isinstance(item, dict):
        return False
    if item.get("state") != "closed":
        return False
    if "pull_request" in item:
        pr_meta = item.get("pull_request") or {}
        return bool(pr_meta.get("merged_at"))
    return item.get("state_reason") != "not_planned"


def _run_gh_json(args: list[str]) -> Any:
    proc = subprocess.run(
        ["gh", *args],
        check=True,
        capture_output=True,
        text=True,
    )
    return json.loads(proc.stdout or "null")


def _run_gh(args: list[str]) -> None:
    subprocess.run(
        ["gh", *args],
        check=True,
        capture_output=True,
        text=True,
    )


def unblock_resolved_issues(
    repo: str,
    *,
    dry_run: bool = False,
    limit: int = 100,
    fetch_issues: Callable[[str, int], list[dict[str, Any]]] | None = None,
    fetch_item: Callable[[str, int], dict[str, Any] | None] | None = None,
    apply_unblock: Callable[[str, int, list[int]], None] | None = None,
) -> dict[str, Any]:
    """Scan open `blocked` issues and unblock those whose blockers resolved."""
    if fetch_issues is None:
        def fetch_issues(r: str, lim: int) -> list[dict[str, Any]]:
            return _run_gh_json(
                [
                    "issue",
                    "list",
                    "--repo",
                    r,
                    "--state",
                    "open",
                    "--label",
                    "blocked",
                    "--limit",
                    str(lim),
                    "--json",
                    "number,title,body,labels,comments",
                ]
            ) or []

    if fetch_item is None:
        def fetch_item(r: str, num: int) -> dict[str, Any] | None:
            try:
                return _run_gh_json(["api", f"repos/{r}/issues/{num}"])
            except subprocess.CalledProcessError:
                return None

    if apply_unblock is None:
        def apply_unblock(r: str, num: int, resolved_refs: list[int]) -> None:
            refs_csv = ",".join(f"#{x}" for x in resolved_refs)
            _run_gh(["issue", "edit", str(num), "--repo", r, "--remove-label", "blocked"])
            comment = (
                f"Auto-unblocking: cited blocker(s) resolved ({refs_csv}). "
                f"Returning #{num} to the pool.\n\n"
                f"<!-- night-unblock:v1 resolved={refs_csv} -->"
            )
            _run_gh(["issue", "comment", str(num), "--repo", r, "--body", comment])

    issues = fetch_issues(repo, limit)
    item_cache: dict[int, dict[str, Any] | None] = {}

    unblocked: list[dict[str, Any]] = []
    still_blocked: list[dict[str, Any]] = []
    human_gated: list[int] = []
    skipped_no_refs: list[int] = []

    for issue in issues:
        num = int(issue["number"])
        refs, is_human = extract_blocker_refs(
            issue.get("body") or "",
            issue.get("comments") or [],
            self_issue=num,
        )
        if is_human:
            human_gated.append(num)
            continue
        if not refs:
            skipped_no_refs.append(num)
            continue

        open_blockers: list[int] = []
        for ref in refs:
            if ref not in item_cache:
                item_cache[ref] = fetch_item(repo, ref)
            if not is_blocker_resolved(item_cache[ref]):
                open_blockers.append(ref)

        if open_blockers:
            still_blocked.append({"issue": num, "open_blockers": open_blockers})
        else:
            unblocked.append({"issue": num, "resolved_blockers": refs})
            if not dry_run:
                apply_unblock(repo, num, refs)

    return {
        "status": "ok",
        "dry_run": dry_run,
        "scanned": len(issues),
        "unblocked": unblocked,
        "still_blocked": still_blocked,
        "human_gated": human_gated,
        "skipped_no_refs": skipped_no_refs,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Auto-unblock GitHub issues whose dependency blockers have resolved."
    )
    parser.add_argument("--repo", required=True, help="GitHub repository (owner/name)")
    parser.add_argument("--dry-run", action="store_true", help="Inspect without mutating GitHub")
    parser.add_argument("--limit", type=int, default=100, help="Max blocked issues to scan")
    parser.add_argument("--json", action="store_true", help="Emit JSON output (default)")
    args = parser.parse_args(argv)

    result = unblock_resolved_issues(
        args.repo,
        dry_run=args.dry_run,
        limit=args.limit,
    )
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
