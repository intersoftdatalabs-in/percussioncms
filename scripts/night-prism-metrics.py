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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="night-prism-metrics.py",
        description="Append a structured per-item PRISM metrics record (JSONL).",
    )
    parser.add_argument(
        "--output",
        type=Path,
        required=True,
        help="Destination JSONL file path.",
    )
    parser.add_argument("--cycle", required=True, help="Cycle identifier.")
    parser.add_argument("--item", required=True, help="Tracker item identifier.")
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
