#!/usr/bin/env python3
"""Record structured per-item PRISM outcome metrics as JSONL.

Implements the minimal per-item record defined in
``docs/prism/research/PRISM-METRICS.md``:

- ``cycle``
- ``item``
- ``change``
- ``initial_model``
- ``first_decision``
- ``integration_revision``
- ``acceptance_evidence``
- ``reopened``
- ``recorded_at`` (ISO-8601 UTC timestamp)

Cross-platform Python 3.9+, ``pathlib.Path`` only, no ``shell=True``.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def build_record(
    *,
    cycle: str,
    item: str,
    change: str = "",
    initial_model: str = "",
    first_decision: str = "",
    integration_revision: str = "",
    acceptance_evidence: str = "",
    reopened: bool = False,
    recorded_at: str | None = None,
) -> dict[str, Any]:
    """Build a minimal PRISM metrics record dict."""
    timestamp = (
        recorded_at
        if recorded_at is not None
        else datetime.now(timezone.utc).isoformat()
    )
    return {
        "cycle": cycle,
        "item": item,
        "change": change,
        "initial_model": initial_model,
        "first_decision": first_decision,
        "integration_revision": integration_revision,
        "acceptance_evidence": acceptance_evidence,
        "reopened": bool(reopened),
        "recorded_at": timestamp,
    }


def append_record(path: Path, record: dict[str, Any]) -> None:
    """Append a single JSONL record to ``path``, creating parent dirs."""
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    line = json.dumps(record, sort_keys=True)
    with target.open("a", encoding="utf-8") as handle:
        handle.write(f"{line}\n")


def load_records(path: Path) -> list[dict[str, Any]]:
    """Load JSONL records from ``path``, ignoring blank lines."""
    target = Path(path)
    if not target.is_file():
        return []
    records: list[dict[str, Any]] = []
    for line in target.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        records.append(json.loads(stripped))
    return records


def summarize_records(records: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute outcome summary metrics from PRISM JSONL records."""
    total_items = len(records)
    conclusive = 0
    first_pass_accepted = 0
    reopened_count = 0
    pending_count = 0
    by_model: dict[str, dict[str, int]] = {}

    for rec in records:
        decision = str(rec.get("first_decision", "")).strip().lower()
        reopened = bool(rec.get("reopened", False))
        model = str(rec.get("initial_model", "")).strip() or "unknown"

        bucket = by_model.setdefault(
            model,
            {"total": 0, "conclusive": 0, "first_pass_accepted": 0, "reopened": 0},
        )
        bucket["total"] += 1

        if reopened:
            reopened_count += 1
            bucket["reopened"] += 1

        if decision in {"approve", "approved", "lgtm"}:
            conclusive += 1
            first_pass_accepted += 1
            bucket["conclusive"] += 1
            bucket["first_pass_accepted"] += 1
        elif decision in {"block", "blocked", "reject", "rejected", "changes_requested"}:
            conclusive += 1
            bucket["conclusive"] += 1
        else:
            pending_count += 1

    first_pass_rate = (first_pass_accepted / conclusive) if conclusive > 0 else None
    reopen_rate = (reopened_count / total_items) if total_items > 0 else None

    return {
        "total_items": total_items,
        "conclusive_first_decisions": conclusive,
        "first_pass_accepted": first_pass_accepted,
        "first_pass_rate": first_pass_rate,
        "reopened_count": reopened_count,
        "reopen_rate": reopen_rate,
        "pending_count": pending_count,
        "by_model": by_model,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="night-prism-metrics.py",
        description="Append or summarize structured per-item PRISM metrics (JSONL).",
    )
    parser.add_argument(
        "--summarize",
        type=Path,
        default=None,
        help="Summarize an existing PRISM metrics JSONL file as JSON on stdout.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Destination JSONL file path (required unless --summarize is set).",
    )
    parser.add_argument("--cycle", default=None, help="Cycle identifier (required unless --summarize is set).")
    parser.add_argument("--item", default=None, help="Tracker item identifier (required unless --summarize is set).")
    parser.add_argument("--change", default="", help="PR or change identifier.")
    parser.add_argument("--initial-model", default="", help="Initial model ID.")
    parser.add_argument(
        "--first-decision",
        default="",
        help="First conclusive review decision (e.g. approve, block, pending).",
    )
    parser.add_argument(
        "--integration-revision",
        default="",
        help="Integration branch commit SHA.",
    )
    parser.add_argument(
        "--acceptance-evidence",
        default="",
        help="Pointer or summary of acceptance evidence.",
    )
    parser.add_argument(
        "--reopened",
        action="store_true",
        help="Mark item as reopened for a missed criterion.",
    )
    args = parser.parse_args(argv)

    if args.summarize is not None:
        summary = summarize_records(load_records(args.summarize))
        print(json.dumps(summary, indent=2, sort_keys=True))
        return 0

    if args.output is None or not args.cycle or not args.item:
        parser.error("--output, --cycle, and --item are required unless --summarize is used")

    record = build_record(
        cycle=args.cycle,
        item=args.item,
        change=args.change,
        initial_model=args.initial_model,
        first_decision=args.first_decision,
        integration_revision=args.integration_revision,
        acceptance_evidence=args.acceptance_evidence,
        reopened=args.reopened,
    )
    append_record(args.output, record)
    return 0


if __name__ == "__main__":
    sys.exit(main())
