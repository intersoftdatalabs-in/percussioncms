#!/usr/bin/env python3
"""Tests for night-prism-metrics.py."""
from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
SCRIPT_PATH = SCRIPT_DIR / "night-prism-metrics.py"


def _load_module():
    spec = importlib.util.spec_from_file_location("night_prism_metrics", SCRIPT_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_build_record_contains_required_fields() -> None:
    mod = _load_module()
    rec = mod.build_record(
        cycle="2026-12-23",
        item="#8989",
        change="PR#8989",
        initial_model="gemini-neon",
        first_decision="approve",
        integration_revision="cc92f7c672",
        acceptance_evidence="pytest 25 passed",
        reopened=False,
        recorded_at="2026-12-23T19:30:00+00:00",
    )
    assert rec == {
        "cycle": "2026-12-23",
        "item": "#8989",
        "change": "PR#8989",
        "initial_model": "gemini-neon",
        "first_decision": "approve",
        "integration_revision": "cc92f7c672",
        "acceptance_evidence": "pytest 25 passed",
        "reopened": False,
        "recorded_at": "2026-12-23T19:30:00+00:00",
    }


def test_append_record_creates_parent_and_appends_jsonl(tmp_path: Path) -> None:
    mod = _load_module()
    out = tmp_path / "metrics" / "prism.jsonl"
    mod.append_record(out, mod.build_record(cycle="c1", item="#1", recorded_at="t1"))
    mod.append_record(out, mod.build_record(cycle="c1", item="#2", reopened=True, recorded_at="t2"))

    lines = out.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 2
    first = json.loads(lines[0])
    second = json.loads(lines[1])
    assert first["item"] == "#1"
    assert first["reopened"] is False
    assert second["item"] == "#2"
    assert second["reopened"] is True


def test_cli_writes_jsonl_record(tmp_path: Path) -> None:
    out = tmp_path / "prism-metrics.jsonl"
    completed = subprocess.run(
        [
            sys.executable,
            str(SCRIPT_PATH),
            "--output",
            str(out),
            "--cycle",
            "cycle-42",
            "--item",
            "#1234",
            "--change",
            "PR#5678",
            "--initial-model",
            "grok-4.6",
            "--first-decision",
            "block",
            "--integration-revision",
            "abc123",
            "--acceptance-evidence",
            "tip clean install green",
            "--reopened",
        ],
        check=False,
        shell=False,
        timeout=30,
        capture_output=True,
        text=True,
    )
    assert completed.returncode == 0
    lines = out.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 1
    data = json.loads(lines[0])
    assert data["cycle"] == "cycle-42"
    assert data["item"] == "#1234"
    assert data["change"] == "PR#5678"
    assert data["initial_model"] == "grok-4.6"
    assert data["first_decision"] == "block"
    assert data["integration_revision"] == "abc123"
    assert data["acceptance_evidence"] == "tip clean install green"
    assert data["reopened"] is True
    assert data["recorded_at"]
