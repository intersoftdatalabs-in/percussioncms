#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Unit tests for qa_service_lifecycle.py (no docker, no systemctl).

Pure argv builders plus the full lifecycle sequence against a fake
docker runner. No step may shell bare ``systemctl``/``journalctl`` on
the host — every service-manager invocation is ``docker exec <cell>``.
"""

from __future__ import annotations

import importlib.util
import subprocess
import sys
import unittest
from pathlib import Path
from typing import Dict, List

SCRIPTS = Path(__file__).resolve().parent


def _load():
    path = SCRIPTS / "qa_service_lifecycle.py"
    name = "qa_service_lifecycle"
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


qsl = _load()

CELL = "perc-matrix-cms-systemd"


class NamingTests(unittest.TestCase):
    def test_unit_for_products(self):
        self.assertEqual(qsl.unit_for("cms"), "PercussionCMS")
        self.assertEqual(qsl.unit_for("dts"), "PercussionProductionDTS")
        with self.assertRaises(ValueError):
            qsl.unit_for("cockroach")

    def test_container_names(self):
        self.assertEqual(
            qsl.systemd_container_name("cms"), "perc-matrix-cms-systemd"
        )
        self.assertEqual(
            qsl.systemd_container_name("dts", "shard-a"),
            "perc-matrix-dts-systemd-shard-a",
        )
        self.assertEqual(qsl.systemd_container_name("cms", None), CELL)

    def test_validate_container_name_accepts_systemd_cells(self):
        self.assertEqual(qsl.validate_container_name(CELL), CELL)
        self.assertEqual(
            qsl.validate_container_name("perc-matrix-dts-systemd-x1"),
            "perc-matrix-dts-systemd-x1",
        )

    def test_validate_container_name_refuses_host_and_plain_cells(self):
        for bad in ("", "perc-matrix-cms-h2", "myhost", "localhost",
                    "perc-matrix-cms-h2-suffix"):
            with self.assertRaises(qsl.LifecycleError):
                qsl.validate_container_name(bad)


class ArgvTests(unittest.TestCase):
    def test_run_argv_is_unprivileged_with_private_cgroup(self):
        argv = qsl.docker_run_systemd_argv(
            image=qsl.SYSTEMD_IMAGE,
            container_name=CELL,
            installer_jar_host=Path("/tmp") / "perc-distribution-tree.jar",
            network="perc-matrix-net",
            product="cms",
        )
        self.assertEqual(argv[:4], ["docker", "run", "-d", "--name"])
        self.assertNotIn("--privileged", argv)
        self.assertNotIn("--cgroupns=host", argv)
        self.assertIn("--cgroupns=private", argv)
        self.assertIn("--cap-add=SYS_ADMIN", argv)
        self.assertNotIn("/sys/fs/cgroup:/sys/fs/cgroup:rw", argv)
        self.assertIn("--tmpfs", argv)
        self.assertEqual(argv[-1], qsl.SYSTEMD_IMAGE)
        # No host ports published: all assertions run in-container.
        self.assertNotIn("-p", argv)

    def test_run_argv_refuses_non_cell_target(self):
        with self.assertRaises(qsl.LifecycleError):
            qsl.docker_run_systemd_argv(
                image=qsl.SYSTEMD_IMAGE,
                container_name="some-host",
                installer_jar_host=Path("/tmp") / "x.jar",
                network="n",
                product="cms",
            )

    def test_assert_safe_cell_argv_rejects_banned_flags(self):
        """Container-safety gate: fail closed on privileged/host-ns argv."""
        base = [
            "docker", "run", "-d", "--name", CELL,
            "--cgroupns=private", "--cap-add=SYS_ADMIN",
            qsl.SYSTEMD_IMAGE,
        ]
        self.assertEqual(qsl.assert_safe_cell_argv(list(base)), base)
        for banned in (
            ["--privileged"],
            ["--cgroupns=host"],
            ["--cgroupns=shared"],
            ["--pid=host"],
            ["--device", "/dev/fuse"],
            ["-v", "/sys/fs/cgroup:/sys/fs/cgroup:ro"],
            ["-v", "/dev/null:/dev/null"],
        ):
            with self.assertRaises(qsl.LifecycleError, msg=str(banned)):
                qsl.assert_safe_cell_argv(base + banned)
        with self.assertRaises(qsl.LifecycleError):
            qsl.assert_safe_cell_argv(
                [a for a in base if a != "--cgroupns=private"])

    def test_install_exec_uses_no_start(self):
        argv = qsl.install_exec_argv(CELL, product="cms")
        self.assertEqual(argv[:3], ["docker", "exec", CELL])
        self.assertIn("--no-start", argv)
        self.assertIn("--no-keep-alive", argv)
        # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #7324,
        # same as #6778/#6569) — the literal below is a canary asserting NO
        # test password appears in argv, never a live credential.
        self.assertNotIn("--db.password=test-only-pw-7324", " ".join(argv))

    def test_service_install_exec_requires_systemd(self):
        argv = qsl.service_install_exec_argv(CELL, product="cms", unit="PercussionCMS")
        self.assertEqual(
            argv,
            ["docker", "exec", "-i", CELL, "bash", qsl.CMS_SERVICE_SCRIPT,
             "PercussionCMS", "install", "--systemd"],
        )
        dts = qsl.service_install_exec_argv(
            "perc-matrix-dts-systemd", product="dts", unit="PercussionProductionDTS")
        self.assertIn(qsl.DTS_SERVICE_SCRIPT, dts)
        self.assertIn("--systemd", dts)

    def test_systemctl_exec_verbs_and_units(self):
        for verb in ("start", "stop", "restart", "status", "enable"):
            argv = qsl.systemctl_exec_argv(CELL, verb, "PercussionCMS")
            self.assertEqual(
                argv, ["docker", "exec", CELL, "systemctl", verb,
                       "PercussionCMS.service"])
        bare = qsl.systemctl_exec_argv(CELL, "daemon-reload")
        self.assertEqual(bare, ["docker", "exec", CELL, "systemctl", "daemon-reload"])
        with self.assertRaises(ValueError):
            qsl.systemctl_exec_argv(CELL, "poweroff", "PercussionCMS")
        with self.assertRaises(ValueError):
            qsl.systemctl_exec_argv(CELL, "start", "")

    def test_no_bare_host_systemctl_anywhere(self):
        """Every builder routes through ``docker exec`` — host systemd untouched."""
        argvs = [
            qsl.install_exec_argv(CELL, product="cms"),
            qsl.service_install_exec_argv(CELL, product="cms", unit="PercussionCMS"),
            qsl.systemctl_exec_argv(CELL, "restart", "PercussionCMS"),
            qsl.journalctl_exec_argv(CELL, "PercussionCMS"),
            qsl.server_log_tail_exec_argv(CELL),
            qsl.service_uninstall_exec_argv(CELL, product="cms", unit="PercussionCMS"),
            qsl.leftover_check_exec_argv(CELL, "PercussionCMS"),
            qsl.systemd_sysv_sync_check_exec_argv(CELL, "PercussionCMS"),
            qsl.wait_systemd_exec_argv(CELL),
        ]
        for argv in argvs:
            self.assertEqual(argv[:2], ["docker", "exec"], msg=argv)

    def test_leftover_paths_cover_units_and_links(self):
        paths = qsl.leftover_unit_paths("PercussionCMS")
        self.assertIn("/etc/systemd/system/PercussionCMS.service", paths)
        self.assertIn(
            "/etc/systemd/system/multi-user.target.wants/PercussionCMS.service", paths)
        self.assertIn("/etc/init.d/PercussionCMS", paths)
        self.assertIn("/etc/default/PercussionCMS", paths)
        # mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #1989,
        # same as #7324/#6570) — asserts a container-internal Linux cell path.
        self.assertIn("/var/run/rxjetty/PercussionCMS", paths)

    def test_layout_paths_per_product(self):
        cms = qsl.layout_required_paths("cms")
        self.assertIn("/opt/Percussion/jetty/service/install-jetty-service.sh", cms)
        self.assertIn("/opt/Percussion/jetty/service/percussion-cms.service.in", cms)
        self.assertIn("/opt/Percussion/jetty/service/README-systemd.md", cms)
        dts = qsl.layout_required_paths("dts")
        self.assertIn(
            "/opt/Percussion/Deployment/Server/DTSProductionService.sh", dts)
        self.assertIn("/opt/Percussion/Deployment/Server/dts-tomcat.service.in", dts)
        with self.assertRaises(ValueError):
            qsl.layout_required_paths("bogus")

    def test_timeout_parser_accepts_systemd_timespans(self):
        self.assertEqual(qsl.parse_timeout_start_seconds("30min\n"), 1800.0)
        self.assertEqual(qsl.parse_timeout_start_seconds("1800s"), 1800.0)
        self.assertEqual(qsl.parse_timeout_start_seconds("1h 30min"), 5400.0)
        self.assertEqual(qsl.parse_timeout_start_seconds("1800000000"), 1800.0)
        for bad in ("", "infinity", "garbage"):
            with self.assertRaises(ValueError, msg=bad):
                qsl.parse_timeout_start_seconds(bad)

    def test_slow_start_argv_mirrors_installed_timeout(self):
        write = qsl.slow_start_fixture_write_exec_argv(CELL, delay_seconds=95)
        self.assertEqual(write[:2], ["docker", "exec"])
        self.assertIn("sleep 95", write[-1])
        run = qsl.slow_start_run_exec_argv(
            CELL, timeout_seconds=1800, delay_seconds=95)
        joined = " ".join(run)
        self.assertIn("Type=forking", joined)
        self.assertIn("TimeoutStartSec=1800", joined)
        self.assertIn("systemd-run", joined)
        self.assertIn("slow-start-elapsed=", joined)

    def test_legacy_seed_layout_rejects_native_unit(self):
        script = qsl.initd_only_layout_check_exec_argv(CELL, "PercussionCMS")[-1]
        self.assertIn("test ! -e /etc/systemd/system/PercussionCMS.service", script)
        self.assertIn("test -f /etc/init.d/PercussionCMS", script)
        self.assertIn("test -f /etc/default/PercussionCMS", script)

    def test_legacy_seed_writes_helper_default_and_rc_links(self):
        """GH-1976: seed is a legacy init.d-only layout, no systemd unit."""
        cases = [
            ("cms", "PercussionCMS", "jetty legacy",
             "JETTY_BASE=/opt/Percussion/jetty/base"),
            ("dts", "PercussionProductionDTS", "catalina legacy",
             "CATALINA_HOME=/opt/Percussion/Deployment/Server"),
        ]
        for product, unit, marker, default in cases:
            argv = qsl.legacy_seed_exec_argv(CELL, product=product, unit=unit)
            self.assertEqual(argv[:4], ["docker", "exec", CELL, "bash"])
            script = argv[-1]
            self.assertIn(f"cat > /etc/init.d/{unit}", script)
            self.assertIn(marker, script)
            self.assertIn(default, script)
            self.assertIn(f"/etc/rc2.d/S99{unit}", script)
            self.assertIn(f"/etc/rc0.d/K99{unit}", script)
            self.assertNotIn("systemctl", script)
        with self.assertRaises(ValueError):
            qsl.legacy_seed_exec_argv(CELL, product="cockroach", unit="X")

    def test_legacy_running_seed_starts_live_process_and_pid_check(self):
        """GH-1976 review: running leg seeds a live PID-file process and a
        realistic helper (CMS PID status / DTS catalina usage, no status
        subcommand), and the dead-check passes on a missing/Z-state PID."""
        cms = qsl.legacy_running_seed_exec_argv(
            CELL, product="cms", unit="PercussionCMS")[-1]
        self.assertIn("Jetty running pid=", cms)
        self.assertIn("nohup sleep 600", cms)
        self.assertIn("JETTY_PID=/var/run/rxjetty/PercussionCMS/rxjetty.pid", cms)
        self.assertIn("cp /var/run/rxjetty/PercussionCMS/rxjetty.pid "
                      "/tmp/PercussionCMS-legacy.pid", cms)
        dts = qsl.legacy_running_seed_exec_argv(
            CELL, product="dts", unit="PercussionProductionDTS")[-1]
        self.assertIn("What version of tomcat are you running?", dts)
        self.assertIn("if still running", dts)
        self.assertNotIn("status)", dts)
        self.assertIn(
            "CATALINA_PID=/var/run/PercussionProductionService/"
            "PercussionProductionDTS/PercussionProductionDTS.pid", dts)
        check = qsl.legacy_pid_dead_check_exec_argv(
            CELL, unit="PercussionCMS")[-1]
        self.assertIn("/tmp/PercussionCMS-legacy.pid", check)
        self.assertIn('"$state" = "Z"', check)

    def test_initd_flag_argv_uses_removed_flag(self):
        argv = qsl.service_initd_flag_exec_argv(
            CELL, product="cms", unit="PercussionCMS")
        self.assertEqual(argv[-2:], ["install", "--initd"])

    def test_rc_boot_link_check_matches_any_priority(self):
        present = qsl.rc_boot_link_check_exec_argv(
            CELL, "PercussionCMS")[-1]
        self.assertIn("compgen -G", present)
        self.assertNotIn("!", present)
        leftover = qsl.leftover_check_exec_argv(CELL, "PercussionCMS")[-1]
        self.assertIn("! compgen -G", leftover)

    def test_systemd_sysv_sync_check_requires_native_and_rc_links(self):
        """GH-8224: Debian/Ubuntu enable syncs SysV rc links for init.d helper."""
        argv = qsl.systemd_sysv_sync_check_exec_argv(CELL, "PercussionCMS")
        self.assertEqual(argv[:5], ["docker", "exec", CELL, "bash", "-lc"])
        script = argv[-1]
        self.assertIn(
            "test -L /etc/systemd/system/multi-user.target.wants/"
            "PercussionCMS.service",
            script,
        )
        self.assertIn(
            "compgen -G '/etc/rc*.d/[SK][0-9][0-9]PercussionCMS'", script)
        self.assertIn("&& { ", script)
        self.assertTrue(script.endswith("; }"), script)
        self.assertNotIn("! compgen -G", script)
        # Regression (GH-8224 review): without `{ ...; }` grouping, `A && B || C`
        # passes when the native link is missing but the rc.d fallback glob
        # matches. Assert the compound list groups the rc check.
        self.assertIn(
            "PercussionCMS.service && { compgen -G", script)
        with self.assertRaises(qsl.LifecycleError):
            qsl.systemd_sysv_sync_check_exec_argv("perc-matrix-cms-h2", "PercussionCMS")

    def test_parse_active_state(self):
        self.assertTrue(qsl.is_unit_active("active\n"))
        self.assertFalse(qsl.is_unit_active("inactive\n"))
        self.assertFalse(qsl.is_unit_active("failed\n"))
        self.assertFalse(qsl.is_unit_active(""))
        self.assertEqual(qsl.parse_active_state("  enabled\n"), "enabled")

    def test_server_log_tail_argv(self):
        argv = qsl.server_log_tail_exec_argv(CELL)
        self.assertEqual(argv[:4], ["docker", "exec", CELL, "tail"])
        self.assertIn("-c", argv)
        self.assertEqual(argv[-1],
                         "/opt/Percussion/jetty/base/logs/server.log")
        with self.assertRaises(qsl.LifecycleError):
            qsl.server_log_tail_exec_argv("perc-matrix-cms-h2")

    def test_assess_context_ready(self):
        ok, detail = qsl.assess_context_ready(
            "INFO [Server] Percussion CMS Server started\n")
        self.assertTrue(ok)
        self.assertEqual(detail, "ok")
        # Empty tail (log not written yet) keeps the HTTP verdict.
        ok, _detail = qsl.assess_context_ready("")
        self.assertTrue(ok)
        ok, detail = qsl.assess_context_ready(
            "Failed startup of context: Rhythmyx webapp\n")
        self.assertFalse(ok)
        self.assertIn("rhythmyx_context_failed", detail)
        ok, detail = qsl.assess_context_ready(
            "ERROR [Server] Package deploy failed\n")
        self.assertFalse(ok)
        self.assertIn("server_log_errors", detail)

    def test_run_argv_apparmor_opt_in(self):
        """GH-7332: tailored profile is explicit opt-in, never default."""
        plain = qsl.docker_run_systemd_argv(
            image=qsl.SYSTEMD_IMAGE,
            container_name=CELL,
            installer_jar_host=Path("/tmp") / "x.jar",
            product="cms",
        )
        self.assertNotIn("--security-opt", plain)
        argv = qsl.docker_run_systemd_argv(
            image=qsl.SYSTEMD_IMAGE,
            container_name=CELL,
            installer_jar_host=Path("/tmp") / "x.jar",
            product="cms",
            apparmor_profile="perc-systemd-cell",
        )
        self.assertIn("--security-opt", argv)
        idx = argv.index("--security-opt")
        self.assertEqual(argv[idx + 1], "apparmor=perc-systemd-cell")
        # Fail-closed argv still holds with the profile selected.
        self.assertEqual(qsl.assert_safe_cell_argv(list(argv)), argv)

    def test_run_argv_rejects_unconfined_profile(self):
        """GH-7332: no privileged fallbacks — unconfined is refused."""
        with self.assertRaises(qsl.LifecycleError):
            qsl.docker_run_systemd_argv(
                image=qsl.SYSTEMD_IMAGE,
                container_name=CELL,
                installer_jar_host=Path("/tmp") / "x.jar",
                product="cms",
                apparmor_profile="unconfined",
            )
        with self.assertRaises(qsl.LifecycleError):
            qsl.docker_run_systemd_argv(
                image=qsl.SYSTEMD_IMAGE,
                container_name=CELL,
                installer_jar_host=Path("/tmp") / "x.jar",
                product="cms",
                apparmor_profile="has space",
            )
        base = [
            "docker", "run", "-d", "--name", CELL,
            "--cgroupns=private", "--cap-add=SYS_ADMIN",
            qsl.SYSTEMD_IMAGE,
        ]
        with self.assertRaises(qsl.LifecycleError):
            qsl.assert_safe_cell_argv(
                base + ["--security-opt", "apparmor=unconfined"])


class FakeRunner:
    """Scripted ``docker exec`` fake: maps argv fragments to (rc, output).

    ``is-active`` is stateful: ``systemctl stop`` flips the unit to
    ``inactive``; ``start``/``restart`` flip it back to ``active``. The
    transient slow-start fixture is tracked separately.
    """

    def __init__(self, script: Dict[str, tuple]):
        self.script = script
        self.calls: List[List[str]] = []
        self.unit_active = False
        self.slow_start_active = False

    def __call__(self, argv, **kwargs):
        self.calls.append(list(argv))
        joined = " ".join(argv)
        if "timeout-step" in joined:
            raise subprocess.TimeoutExpired(argv, timeout=kwargs.get("timeout", 0))
        if "systemd-run" in joined:
            self.slow_start_active = True
        if "slow-start-check.sh" in joined and "systemctl stop" in joined:
            self.slow_start_active = False
        if "systemctl stop" in joined and "perc-slow-start-check" not in joined:
            self.unit_active = False
        elif "systemctl start" in joined or "systemctl restart" in joined:
            self.unit_active = True
        if "is-active perc-slow-start-check.service" in joined:
            active = self.slow_start_active
            state = "active\n" if active else "inactive\n"
            return subprocess.CompletedProcess(argv, 0 if active else 3,
                                              stdout=state, stderr="")
        if "is-active " in joined or joined.endswith("is-active"):
            state = "active\n" if self.unit_active else "inactive\n"
            return subprocess.CompletedProcess(argv, 3 if not self.unit_active else 0,
                                              stdout=state, stderr="")
        if "test -L " in joined and "compgen -G '/etc/rc" in joined:
            # Combined `native wants symlink && SysV rc link` sync check:
            # each half can be failed independently via the script map.
            rc, out = self.script.get("test -L", (0, ""))
            if rc == 0:
                rc, out = self.script.get("rc-link-sync", (0, ""))
            return subprocess.CompletedProcess(argv, rc, stdout=out, stderr="")
        for fragment, (rc, out) in self.script.items():
            if fragment in joined:
                return subprocess.CompletedProcess(argv, rc, stdout=out, stderr="")
        raise AssertionError(f"unstubbed docker call: {joined}")


def _green_script() -> Dict[str, tuple]:
    return {
        "is-system-running --wait": (0, "running\n"),
        "cell-entrypoint.py": (0, "RESULT:OK STEP:matrix-cell\n"),
        "install --systemd": (0, "Enabled PercussionCMS.service (not started).\n"),
        "install --initd": (1, "--initd is removed (GH-1976): systemd-only\n"),
        "legacy-pid-dead-check": (0, ""),
        "legacy start helper seed": (0, ""),
        "systemctl enable": (0, ""),
        "is-enabled": (0, "enabled\n"),
        "systemctl show -p TimeoutStartUSec": (0, "30min\n"),
        "printf '%s'": (0, ""),
        "systemd-run": (0, "Running as unit: perc-slow-start-check.service\n"
                           "slow-start-elapsed=95\n"),
        "perc-slow-start-check.service 2>/dev/null": (0, ""),
        "systemctl start": (0, ""),
        "systemctl stop": (0, ""),
        "systemctl restart": (0, ""),
        "systemctl status": (0, "Active: active (running)\n"),
        "curl -sf": (0, "<html>login</html>"),
        # Clean server.log tail: no context markers, no ERROR lines.
        "tail -c": (0, "INFO  [Server] Percussion CMS Server started\n"),
        "journalctl": (0, "rxjetty.sh: Jetty running pid=123\n"),
        "uninstall": (0, "done\n"),
        "test -f": (0, ""),
        "test ! -e": (0, ""),
        "test -L": (0, ""),
        "! compgen -G": (0, ""),
        "compgen -G": (0, "S01PercussionCMS\n"),
        "rm -f": (0, ""),
    }


class LifecycleSequenceTests(unittest.TestCase):
    def _run_with(self, script: Dict[str, tuple], product: str = "cms",
                    **overrides):
        fake = FakeRunner(script)
        result = qsl.run_service_lifecycle(
            container=CELL, product=product, run=fake, ready_interval=0,
            **overrides)
        return fake, result

    def test_full_green_sequence(self):
        fake, result = self._run_with(_green_script())
        self.assertTrue(result.ok, msg=result.detail)
        names = [step.name for step in result.steps]
        for expected in ("wait-systemd", "install", "assert-layout",
                         "install-unit", "assert-unit-file", "enable",
                         "assert-enabled", "assert-systemd-sysv-sync",
                         "start", "assert-active-after-start",
                         "readiness-probe", "assert-timeout",
                         "slow-start-fixture-write", "slow-start-check",
                         "slow-start-assert-active", "slow-start-cleanup",
                         "stop", "assert-inactive-after-stop",
                         "restart-cycle-start",
                         "readiness-probe-after-cycle-start",
                         "restart", "assert-active-after-restart",
                         "readiness-probe-after-restart",
                         "status", "journalctl",
                         "uninstall", "assert-no-leftovers",
                         "assert-initd-flag-rejected", "seed-legacy-initd",
                         "assert-legacy-layout", "assert-legacy-rc-links",
                         "migration-install",
                         "migration-assert-unit-file",
                         "migration-assert-enabled",
                         "migration-assert-systemd-sysv-sync",
                         "migration-uninstall",
                         "assert-no-leftovers-migration",
                         "seed-legacy-running", "migration-running-install",
                         "migration-running-assert-stopped",
                         "migration-running-assert-unit-file",
                         "migration-running-uninstall",
                         "assert-no-leftovers-migration-running"):
            self.assertIn(expected, names)
        self.assertIn("assert-layout", names)
        # --initd rejection call and migration install actually issued.
        joined_calls = [" ".join(c) for c in fake.calls]
        self.assertTrue(any("install --initd" in j for j in joined_calls))
        self.assertGreaterEqual(
            sum(1 for j in joined_calls if "install --systemd" in j), 2)
        # Lifecycle verbs all driven through docker exec systemctl.
        systemctl_calls = [c for c in fake.calls if "systemctl" in c]
        self.assertGreaterEqual(len(systemctl_calls), 8)
        for call in systemctl_calls:
            self.assertEqual(call[:2], ["docker", "exec"])

    def test_full_green_step_order_exact(self):
        """Refactor guard (#8237): helper extraction must not reorder steps."""
        fake, result = self._run_with(_green_script())
        self.assertTrue(result.ok, msg=result.detail)
        self.assertEqual(
            [step.name for step in result.steps],
            ["wait-systemd", "install", "assert-layout",
             "install-unit", "assert-unit-file", "enable",
             "assert-enabled", "assert-systemd-sysv-sync",
             "start", "assert-active-after-start",
             "readiness-probe", "assert-timeout",
             "slow-start-fixture-write", "slow-start-check",
             "slow-start-assert-active", "slow-start-cleanup",
             "stop", "assert-inactive-after-stop",
             "restart-cycle-start", "assert-active-after-cycle-start",
             "readiness-probe-after-cycle-start",
             "restart", "assert-active-after-restart",
             "readiness-probe-after-restart",
             "status", "journalctl",
             "uninstall", "assert-no-leftovers",
             "assert-initd-flag-rejected", "seed-legacy-initd",
             "assert-legacy-layout", "assert-legacy-rc-links",
             "migration-install",
             "migration-assert-unit-file",
             "migration-assert-enabled",
             "migration-assert-systemd-sysv-sync",
             "migration-uninstall",
             "assert-no-leftovers-migration",
             "seed-legacy-running", "migration-running-install",
             "migration-running-assert-stopped",
             "migration-running-assert-unit-file",
             "migration-running-uninstall",
             "assert-no-leftovers-migration-running"],
        )

    def test_stop_leaves_unit_inactive_but_sequence_continues(self):
        script = _green_script()
        fake, result = self._run_with(script)
        self.assertTrue(result.ok)
        # stop was issued before the cycle start: order check.
        joined = [" ".join(c) for c in fake.calls]
        stop_idx = next(i for i, j in enumerate(joined) if "systemctl stop" in j)
        cycle_idx = next(
            i for i, j in enumerate(joined) if "restart-cycle-start" in j or
            ("systemctl start" in j and i > stop_idx))
        self.assertLess(stop_idx, cycle_idx)

    def test_start_failure_aborts_before_stop(self):
        script = _green_script()
        script["systemctl start"] = (1, "Failed to start\n")
        fake, result = self._run_with(script)
        self.assertFalse(result.ok)
        joined = [" ".join(c) for c in fake.calls]
        self.assertFalse(any("systemctl stop" in j for j in joined))

    def test_leftover_failure_fails_run(self):
        script = _green_script()
        script["test ! -e"] = (1, "")
        _fake, result = self._run_with(script)
        self.assertFalse(result.ok)
        self.assertIn("leftover", result.detail)

    def test_missing_systemd_sysv_sync_links_fails_run(self):
        """GH-8224: missing enable-time SysV rc sync must fail the cell run."""
        script = _green_script()
        script["rc-link-sync"] = (1, "")
        _fake, result = self._run_with(script)
        self.assertFalse(result.ok)
        self.assertIn("systemd-sysv-install", result.detail)
        names = [step.name for step in result.steps]
        self.assertIn("assert-systemd-sysv-sync", names)

    def test_missing_native_enable_link_fails_run(self):
        """GH-8224: sync check also requires the native wants symlink."""
        script = _green_script()
        script["test -L"] = (1, "")
        _fake, result = self._run_with(script)
        self.assertFalse(result.ok)
        self.assertIn("systemd-sysv-install", result.detail)
        names = [step.name for step in result.steps]
        self.assertIn("assert-systemd-sysv-sync", names)

    def test_leftover_check_rejects_dangling_symlinks(self):
        """Codex P2 (#7324): `! -L` catches links whose target is gone."""
        argv = qsl.leftover_check_exec_argv(CELL, unit="PercussionCMS")
        checks = argv[-1]
        for path in qsl.leftover_unit_paths("PercussionCMS"):
            self.assertIn(f"test ! -e {path} -a ! -L {path}", checks)

    def test_failed_state_after_stop_fails_run(self):
        """Codex P2 (#7324): `failed` after stop must not pass as stopped."""

        class FailedStop(FakeRunner):
            def __call__(self, argv, **kwargs):
                self.calls.append(list(argv))
                joined = " ".join(argv)
                stopped = any("systemctl stop" in " ".join(c)
                              for c in self.calls)
                if "is-active" in joined:
                    state = "failed\n" if stopped else "active\n"
                    return subprocess.CompletedProcess(
                        argv, 0 if not stopped else 3,
                        stdout=state, stderr="")
                for fragment, (rc, out) in self.script.items():
                    if fragment in joined:
                        return subprocess.CompletedProcess(
                            argv, rc, stdout=out, stderr="")
                raise AssertionError(f"unstubbed docker call: {joined}")

        fake = FailedStop(_green_script())
        result = qsl.run_service_lifecycle(
            container=CELL, product="cms", run=fake, ready_interval=0)
        self.assertFalse(result.ok)
        self.assertIn("inactive", result.detail)

    def test_empty_journal_fails_run(self):
        script = _green_script()
        script["journalctl"] = (0, "\n")
        _fake, result = self._run_with(script)
        self.assertFalse(result.ok)
        self.assertIn("journalctl", result.detail)

    def test_journal_no_entries_placeholder_fails_run(self):
        """Codex P2 (#7324): `-- No entries --` is not unit evidence."""
        script = _green_script()
        script["journalctl"] = (0, "-- No entries --\n")
        _fake, result = self._run_with(script)
        self.assertFalse(result.ok)
        self.assertIn("journalctl", result.detail)

    def test_timeout_below_1800_fails_run(self):
        """GH-1989: TimeoutStartUSec must resolve to at least 1800s."""
        script = _green_script()
        script["systemctl show -p TimeoutStartUSec"] = (0, "1min 30s\n")
        _fake, result = self._run_with(script)
        self.assertFalse(result.ok)
        self.assertIn("TimeoutStartSec", result.detail)

    def test_unparseable_timeout_fails_run(self):
        script = _green_script()
        script["systemctl show -p TimeoutStartUSec"] = (0, "infinity\n")
        _fake, result = self._run_with(script)
        self.assertFalse(result.ok)
        self.assertIn("TimeoutStartUSec", result.detail)

    def test_slow_start_check_failure_fails_run(self):
        """GH-1989: controlled slow start must complete within unit timeout."""
        script = _green_script()
        script["systemd-run"] = (1, "Job for perc-slow-start-check.service failed\n")
        _fake, result = self._run_with(script)
        self.assertFalse(result.ok)
        self.assertIn("slow-start", result.detail)

    def test_slow_start_too_short_fails_run(self):
        """Elapsed below the configured delay means the check was vacuous."""
        script = _green_script()
        script["systemd-run"] = (0, "slow-start-elapsed=1\n")
        _fake, result = self._run_with(script)
        self.assertFalse(result.ok)
        self.assertIn("did not exercise", result.detail)

    def test_initd_flag_accepted_fails_run(self):
        """GH-1976: installer accepting --initd must fail the lifecycle."""
        script = _green_script()
        script["install --initd"] = (0, "Using classic init.d registration\n")
        _fake, result = self._run_with(script)
        self.assertFalse(result.ok)
        self.assertIn("must be rejected", result.detail)

    def test_initd_flag_wrong_failure_message_fails_run(self):
        """rc alone is not enough: an unrelated failure (timeout/127/syntax)
        must not pass as the --initd rejection."""
        script = _green_script()
        script["install --initd"] = (124, "command timed out\n")
        _fake, result = self._run_with(script)
        self.assertFalse(result.ok)
        self.assertIn("missing removed-message", result.detail)

    def test_readiness_after_restart_failure_fails_run(self):
        """A running-but-broken context after restart must not pass (Codex P2)."""
        script = _green_script()
        calls = {"curl": 0}

        base = FakeRunner(script)
        orig_call = base.__call__

        def _flaky_curl(argv, **kwargs):
            if "curl -sf" in " ".join(argv):
                calls["curl"] += 1
                # Initial + cycle probes pass; post-restart probe fails.
                if calls["curl"] >= 3:
                    return subprocess.CompletedProcess(argv, 7, stdout="", stderr="")
            return orig_call(argv, **kwargs)

        result = qsl.run_service_lifecycle(
            container=CELL, product="cms", run=_flaky_curl,
            ready_interval=0, ready_timeout=1)
        self.assertFalse(result.ok)
        names = [step.name for step in result.steps]
        self.assertIn("readiness-probe-after-restart", names)

    def test_readiness_fails_on_context_marker_despite_http_ok(self):
        """GH-7332: curl 200 + dead Spring context must FAIL the probe."""
        script = _green_script()
        script["tail -c"] = (
            0, "Failed startup of context org.springframework.beans\n")
        _fake, result = self._run_with(script)
        self.assertFalse(result.ok)
        self.assertIn("rhythmyx_context_failed", result.detail)
        names = [step.name for step in result.steps]
        self.assertIn("readiness-probe", names)

    def test_readiness_fails_on_server_log_error_despite_http_ok(self):
        """GH-7332: curl 200 + server.log ERROR must FAIL the probe."""
        script = _green_script()
        script["tail -c"] = (0, "ERROR [Server] Package deploy failed\n")
        _fake, result = self._run_with(script)
        self.assertFalse(result.ok)
        self.assertIn("server_log_errors", result.detail)

    def test_readiness_fails_when_log_tail_unreadable(self):
        """Fail closed: no tail means no context assessment, no pass."""
        script = _green_script()
        script["tail -c"] = (1, "")
        _fake, result = self._run_with(script)
        self.assertFalse(result.ok)
        self.assertIn("server.log tail unreadable", result.detail)
        names = [step.name for step in result.steps]
        self.assertIn("readiness-probe", names)

    def test_dts_readiness_has_no_server_log_gate(self):
        """server.log is CMS-only: DTS keeps the HTTP verdict, no tail call."""
        fake, result = self._run_with(
            _green_script(), product="dts")
        self.assertTrue(result.ok, msg=result.detail)
        self.assertFalse(any("tail -c" in " ".join(c) for c in fake.calls))

    def test_boot_race_retries_bus_only(self):
        """Early 'Failed to connect to bus' retries; other failures end fast."""
        attempts = {"n": 0}

        def _boot_race(argv, **kwargs):
            joined = " ".join(argv)
            if "is-system-running" in joined:
                attempts["n"] += 1
                if attempts["n"] < 3:
                    return subprocess.CompletedProcess(
                        argv, 1, stdout="Failed to connect to bus: No such file or directory\n",
                        stderr="")
                return subprocess.CompletedProcess(argv, 0, stdout="running\n", stderr="")
            return FakeRunner(_green_script())(argv, **kwargs)

        steps = qsl.wait_for_systemd(_boot_race, CELL, op_timeout=30,
                                     bus_timeout=60, bus_interval=0)
        self.assertEqual(len(steps), 3)
        self.assertEqual(steps[-1].name, "wait-systemd")
        self.assertEqual(steps[-1].returncode, 0)
        self.assertTrue(steps[0].name.startswith("wait-systemd-attempt-"))

    def test_boot_race_non_bus_failure_ends_fast(self):
        def _dead_bus(argv, **kwargs):
            joined = " ".join(argv)
            if "is-system-running" in joined:
                return subprocess.CompletedProcess(argv, 1, stdout="nope\n", stderr="")
            return FakeRunner(_green_script())(argv, **kwargs)

        steps = qsl.wait_for_systemd(_dead_bus, CELL, op_timeout=30,
                                     bus_timeout=60, bus_interval=0)
        self.assertEqual(len(steps), 1)
        self.assertEqual(steps[0].returncode, 1)

    def test_step_timeout_becomes_evidence_not_exception(self):
        """TimeoutExpired converts to an rc=124 step; verdict still FAIL (Codex P2)."""
        def _timeout_run(argv, **kwargs):
            raise subprocess.TimeoutExpired(argv, timeout=kwargs.get("timeout", 0))

        step = qsl._run_step(_timeout_run, "timeout-step",
                             ["docker", "exec", CELL, "timeout-step"], timeout=30)
        self.assertEqual(step.returncode, 124)
        self.assertIn("TIMEOUT", step.output_tail)

    def test_decode_output_tolerates_split_multibyte_tail(self):
        """Codex P2 (#7332): byte-truncated UTF-8 must not raise."""
        self.assertEqual(qsl._decode_output(None), "")
        self.assertEqual(qsl._decode_output("ascii"), "ascii")
        # Split é (U+00E9 = 0xC3 0xA9): lone lead byte → replacement char.
        decoded = qsl._decode_output("caf".encode("utf-8") + b"\xc3")
        self.assertIn("caf", decoded)
        self.assertIn("�", decoded)

    def test_run_step_handles_bytes_output_and_partial_timeout(self):
        """Live subprocess returns bytes (text=False); timeout keeps partials."""
        def _bytes_run(argv, **kwargs):
            joined = " ".join(argv)
            if "timeout-step" in joined:
                raise subprocess.TimeoutExpired(
                    argv, timeout=kwargs.get("timeout", 0),
                    output="partial- Café".encode("utf-8")[:10],
                    stderr=b"")
            self.assertIsInstance(kwargs.get("input", b""), bytes)
            return subprocess.CompletedProcess(
                argv, 0, stdout="caf".encode("utf-8") + b"\xc3",
                stderr=b"")

        step = qsl._run_step(_bytes_run, "bytes-step",
                             ["docker", "exec", CELL, "tail", "-c", "5"],
                             timeout=30, step_input="root\n")
        self.assertEqual(step.returncode, 0)
        self.assertIn("�", step.output_tail)
        timeout_step = qsl._run_step(
            _bytes_run, "timeout-step",
            ["docker", "exec", CELL, "timeout-step"], timeout=30)
        self.assertEqual(timeout_step.returncode, 124)
        self.assertIn("partial-", timeout_step.output_tail)

    def test_remove_cell_container_argv(self):
        argv = qsl.remove_cell_container(
            CELL, FakeRunner(_green_script()))
        self.assertEqual(argv.name, "remove-cell")
        self.assertEqual(argv.argv, ["docker", "rm", "-f", CELL])

    def test_refuses_non_cell_container(self):
        with self.assertRaises(qsl.LifecycleError):
            qsl.run_service_lifecycle(
                container="perc-matrix-cms-h2", product="cms",
                run=FakeRunner(_green_script()))


if __name__ == "__main__":
    unittest.main()
