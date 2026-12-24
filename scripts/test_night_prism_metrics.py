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


def test_load_and_summarize_records_empty(tmp_path: Path) -> None:
    mod = _load_module()
    assert mod.load_records(tmp_path / "missing.jsonl") == []
    summary = mod.summarize_records([])
    assert summary == {
        "total_items": 0,
        "conclusive_first_decisions": 0,
        "first_pass_accepted": 0,
        "first_pass_rate": None,
        "reopened_count": 0,
        "reopen_rate": None,
        "pending_count": 0,
        "by_model": {},
    }


def test_summarize_records_mixed_and_by_model() -> None:
    mod = _load_module()
    records = [
        mod.build_record(cycle="c1", item="#1", initial_model="grok-4.6", first_decision="approve", reopened=False),
        mod.build_record(cycle="c1", item="#2", initial_model="grok-4.6", first_decision="block", reopened=True),
        mod.build_record(cycle="c1", item="#3", initial_model="gemini-neon", first_decision="lgtm", reopened=False),
        mod.build_record(cycle="c1", item="#4", initial_model="", first_decision="pending", reopened=False),
    ]
    summary = mod.summarize_records(records)
    assert summary["total_items"] == 4
    assert summary["conclusive_first_decisions"] == 3
    assert summary["first_pass_accepted"] == 2
    assert summary["first_pass_rate"] == 2 / 3
    assert summary["reopened_count"] == 1
    assert summary["reopen_rate"] == 0.25
    assert summary["pending_count"] == 1
    assert summary["by_model"]["grok-4.6"] == {
        "total": 2,
        "conclusive": 2,
        "first_pass_accepted": 1,
        "reopened": 1,
    }
    assert summary["by_model"]["gemini-neon"] == {
        "total": 1,
        "conclusive": 1,
        "first_pass_accepted": 1,
        "reopened": 0,
    }
    assert summary["by_model"]["unknown"] == {
        "total": 1,
        "conclusive": 0,
        "first_pass_accepted": 0,
        "reopened": 0,
    }


def test_cli_summarize_outputs_json(tmp_path: Path) -> None:
    mod = _load_module()
    metrics_path = tmp_path / "metrics.jsonl"
    mod.append_record(metrics_path, mod.build_record(cycle="c1", item="#1", initial_model="grok-4.6", first_decision="approve"))
    mod.append_record(metrics_path, mod.build_record(cycle="c1", item="#2", initial_model="grok-4.6", first_decision="block"))

    completed = subprocess.run(
        [sys.executable, str(SCRIPT_PATH), "--summarize", str(metrics_path)],
        check=False,
        shell=False,
        timeout=30,
        capture_output=True,
        text=True,
    )
    assert completed.returncode == 0
    summary = json.loads(completed.stdout)
    assert summary["total_items"] == 2
    assert summary["first_pass_accepted"] == 1
    assert summary["first_pass_rate"] == 0.5
