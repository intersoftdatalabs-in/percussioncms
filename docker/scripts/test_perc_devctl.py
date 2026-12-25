#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Unit tests for perc-devctl.py (no docker, no maven, no curl).

Every subcommand is exercised via ``--dry-run`` so no real subprocess
is invoked. Real-mode tests inject a stub ``subprocess.run`` to capture
argv and assert exit-code / RESULT:OK mapping.
"""

from __future__ import annotations

import argparse
import importlib.util
import logging
import os
import re
import socket
import subprocess
import sys
import tempfile
import unittest
import unittest.mock
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent

# Env keys that freeport resolution may set or read — clear between tests.
_PORT_ENV_KEYS = (
    "QA_CMS_HOST_PORT",
    "PERC_QA_CELL_SUFFIX",
    "CMS_HOST_PORT",
    "DTS_HOST_PORT",
    "CMS_PORT",
    "DTS_PORT",
    "MYSQL_PORT",
    "POSTGRES_PORT",
    "MSSQL_PORT",
    "VERIFY_CMS_URL",
    "VERIFY_DTS_URL",
    # #2482 — ``qa_cms_probe_url`` honors this override so host + Docker +
    # in-image healthcheck can agree on the probe path.
    "RHYTHMYX_HEALTH_PATH",
    # #7323 — Apache frontend leg pins / overrides.
    "QA_APACHE_HTTP_PORT",
    "QA_APACHE_HTTPS_PORT",
    "QA_APACHE_HOSTNAME",
    # #9026 — OpenLDAP sidecar leg pins / overrides.
    "QA_LDAP_HOST_PORT",
    "QA_LDAP_ADMIN_PASSWORD",
)


def _clear_port_env() -> None:
    for key in _PORT_ENV_KEYS:
        os.environ.pop(key, None)


def _load():
    path = SCRIPTS / "perc-devctl.py"
    name = "perc_devctl"
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


pdc = _load()


# Portable stand-in jar path for host-executed dry-run argv tests.
# ``tempfile.gettempdir()`` resolves to the platform temp dir (``/tmp``
# on Linux/macOS, ``%TEMP%`` on Windows) so these argv literals stay
# green on windows-latest CI (residual #6570, parent #6341). The file
# need not exist: dry-run/argv tests never touch the filesystem.
_FOO_JAR = str(Path(tempfile.gettempdir()) / "foo.jar")


def _stub_repo_root(td_path: Path) -> Path:
    """Build a synthetic repo layout: docker/scripts/, docker/logs/,
    scripts/install-cms-dev.py, mvnw.
    """
    repo = td_path / "repo"
    (repo / "docker" / "scripts").mkdir(parents=True)
    (repo / "docker" / "logs").mkdir(parents=True)
    (repo / "scripts").mkdir(parents=True)
    (repo / "scripts" / "install-cms-dev.py").write_text(
        "#!/usr/bin/env python3\n# stub installer\n", encoding="utf-8"
    )
    (repo / "mvnw").write_text(
        "#!/bin/sh\necho Maven wrapper stub\n", encoding="utf-8"
    )
    return repo


class _CliRunner:
    """Helper to run the CLI end-to-end with a captured subprocess."""

    def __init__(self, repo_root: Path):
        self.repo_root = repo_root

    def run(self, argv, *, dry_run=True, fake_run=None):
        """Invoke ``main(argv)`` and capture stdout.

        If ``fake_run`` is provided, it's used as ``subprocess.run``
        side effect via ``unittest.mock.patch``.
        """
        import io
        from contextlib import redirect_stdout

        argv = ["--repo-root", str(self.repo_root)] + list(argv)
        # ``--dry-run`` is a per-subcommand arg, not a top-level one.
        # Insert it right after the subcommand name. The subcommand is at
        # index 2 (``--repo-root`` and its value occupy indices 0,1).
        no_dry_run_cmds = {"logs-path", "inspect-install", "show-generated-passwords"}  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6569, precedent #6341) - subcommand-name literal, no secret value.
        if (
            dry_run
            and "--dry-run" not in argv
            and len(argv) > 2
            and argv[2] not in no_dry_run_cmds
        ):
            argv = argv[:3] + ["--dry-run"] + argv[3:]
        buf = io.StringIO()
        patches = []
        if fake_run is not None:
            patches.append(unittest.mock.patch.object(pdc.subprocess, "run", side_effect=fake_run))
        for p in patches:
            p.start()
        try:
            with redirect_stdout(buf):
                rc = pdc.main(argv)
        finally:
            for p in patches:
                p.stop()
        return rc, buf.getvalue()


class TestArgParser(unittest.TestCase):
    def test_help_exits_cleanly(self):
        with self.assertRaises(SystemExit) as cm:
            pdc.main(["--help"])
        self.assertEqual(cm.exception.code, 0)

    def test_missing_subcommand_errors(self):
        with self.assertRaises(SystemExit) as cm:
            pdc.main([])
        self.assertEqual(cm.exception.code, 2)


class TestResolvePaths(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))

    def test_env_file_falls_back_to_example(self):
        # No .env.compose; should resolve to .env.compose.example.
        (self.repo_root / ".env.compose.example").write_text("", encoding="utf-8")
        ns = pdc.argparse.Namespace(
            repo_root=self.repo_root,
            env_file=None,
            compose_file="docker-compose.yml",
        )
        repo, env_file, compose_file = pdc._resolve_paths(ns)
        self.assertEqual(env_file, (self.repo_root / ".env.compose.example").resolve())


class TestLogsPath(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        self.runner = _CliRunner(self.repo_root)

    def test_logs_path_prints_directory(self):
        rc, out = self.runner.run(["logs-path"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:logs-path", out)
        self.assertIn("LOG_DIR:", out)


class TestQaPreflight(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        self.runner = _CliRunner(self.repo_root)

    def test_qa_preflight_dry_run(self):
        rc, out = self.runner.run(["qa-preflight"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-preflight", out)
        self.assertIn("dry-run", out.lower())


class TestQaRebuildChain(unittest.TestCase):
    """#2533: perc-devctl qa-rebuild-chain dry-run + dispatch."""

    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        # Module dirs required only for real runs; dry-run still plans them.
        (self.repo_root / "projects" / "sitemanage").mkdir(parents=True)
        (self.repo_root / "WebUI").mkdir(parents=True)
        (self.repo_root / "modules" / "perc-distribution-tree").mkdir(parents=True)
        (self.repo_root / "modules" / "perc-common-ui-bundle").mkdir(parents=True)
        (
            self.repo_root
            / "deliverytiersuite"
            / "delivery-tier-suite"
            / "secure-membership"
        ).mkdir(parents=True)
        (self.repo_root / "mvnw.cmd").write_text("@echo stub\r\n", encoding="utf-8")
        self.runner = _CliRunner(self.repo_root)

    def test_qa_rebuild_chain_dry_run(self):
        rc, out = self.runner.run(["qa-rebuild-chain", "--skip-tests"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("PLANNED STEP:qa-rebuild-sitemanage", out)
        self.assertIn("PLANNED STEP:qa-rebuild-license-inventory", out)
        self.assertIn("RESULT:OK STEP:qa-rebuild-chain", out)

    def test_qa_rebuild_chain_then_qa_up_dry_run(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        rc, out = self.runner.run(
            ["qa-rebuild-chain", "--skip-tests", "--then-qa-up"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-rebuild-chain", out)
        self.assertIn("RESULT:OK STEP:qa-up", out)
        self.assertIn("RESULT:OK STEP:qa-deploy-webui", out)
        self.assertIn("TEST_CMS_URL=", out)

    def test_qa_rebuild_chain_then_qa_up_skip_webui_deploy(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        rc, out = self.runner.run(
            [
                "qa-rebuild-chain",
                "--skip-tests",
                "--then-qa-up",
                "--skip-webui-deploy",
            ]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-up", out)
        self.assertNotIn("RESULT:OK STEP:qa-deploy-webui", out)

    def test_qa_rebuild_chain_then_qa_deploy_webui_without_up(self):
        rc, out = self.runner.run(
            ["qa-rebuild-chain", "--skip-tests", "--then-qa-deploy-webui"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-rebuild-chain", out)
        self.assertIn("RESULT:OK STEP:qa-deploy-webui", out)
        self.assertNotIn("RESULT:OK STEP:qa-up", out)


class TestDockerHealth(unittest.TestCase):
    """#2537 / #2481: ``_docker_health`` maps inspect output to RESULT HEALTH: values."""

    def test_empty_container_name_is_unknown(self):
        self.assertEqual(pdc._docker_health(""), "unknown")

    def test_inspect_failure_is_unknown(self):
        with unittest.mock.patch.object(pdc.subprocess, "run") as mock_run:
            mock_run.return_value = subprocess.CompletedProcess(
                args=[], returncode=1, stdout="", stderr="Error: No such object"
            )
            self.assertEqual(pdc._docker_health("missing"), "unknown")
            argv = mock_run.call_args[0][0]
            self.assertEqual(argv[0:3], ["docker", "inspect", "-f"])
            self.assertIn("{{if .State.Health}}", argv[3])
            self.assertEqual(argv[4], "missing")

    def test_health_status_passed_through(self):
        for status in ("healthy", "unhealthy", "starting", "none"):
            with self.subTest(status=status):
                with unittest.mock.patch.object(pdc.subprocess, "run") as mock_run:
                    mock_run.return_value = subprocess.CompletedProcess(
                        args=[], returncode=0, stdout=status + "\n", stderr=""
                    )
                    self.assertEqual(pdc._docker_health("perc-matrix-cms-h2"), status)

    def test_blank_stdout_is_unknown(self):
        with unittest.mock.patch.object(pdc.subprocess, "run") as mock_run:
            mock_run.return_value = subprocess.CompletedProcess(
                args=[], returncode=0, stdout="  \n", stderr=""
            )
            self.assertEqual(pdc._docker_health("c"), "unknown")


class TestSubcommandDryRun(unittest.TestCase):
    """Every subcommand that supports ``--dry-run`` returns EXIT_OK and
    emits RESULT:OK without invoking docker / curl / mvn.
    """

    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        self.runner = _CliRunner(self.repo_root)

    def test_install_dry_run(self):
        rc, out = self.runner.run(["install"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:install", out)
        # Verify the install-cms-dev.py argv was used.
        # install-cms-dev.py path is logged via LOG.info to stderr, not stdout

    def test_up_dry_run(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        rc, out = self.runner.run(["up", "--build"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:up", out)
        # Freeport / preferred host ports emitted for operator discovery (#2001).
        self.assertIn("CMS_PORT=", out)
        self.assertIn("DTS_PORT=", out)
        self.assertIn("VERIFY_CMS_URL=", out)
        self.assertIn("VERIFY_DTS_URL=", out)
        # --build is logged via LOG.info to stderr, not stdout — only check the RESULT line

    def test_down_dry_run(self):
        rc, out = self.runner.run(["down", "--volumes"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:down", out)
        # -v is logged via LOG.info to stderr, not stdout — only check the RESULT line

    def test_status_dry_run(self):
        rc, out = self.runner.run(["status"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:status", out)

    def test_verify_dry_run(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        rc, out = self.runner.run(["verify", "--timeout-seconds", "60"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:verify", out)
        self.assertIn("CMS_HTTP:200", out)

    def test_qa_up_dry_run(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        rc, out = self.runner.run(["qa-up", "--timeout-seconds", "60"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-up", out)
        self.assertIn("TEST_CMS_URL=", out)
        self.assertIn("QA_CMS_HOST_PORT=", out)
        self.assertRegex(out, r"TEST_CMS_URL=http://127\.0\.0\.1:\d+")
        self.assertIn(f"ADMIN_USERNAME={pdc.QA_ADMIN_USERNAME}", out)

    def test_qa_health_dry_run(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        rc, out = self.runner.run(["qa-health", "--timeout-seconds", "30"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-health", out)
        self.assertIn("HTTP:200", out)
        self.assertIn("HEALTH:healthy", out)
        self.assertIn(pdc.QA_CMS_CONTAINER, out)

    def test_qa_down_dry_run(self):
        rc, out = self.runner.run(["qa-down"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-down", out)
        self.assertIn(f"QA_CONTAINER:{pdc.QA_CMS_CONTAINER}", out)

    def test_qa_service_lifecycle_dry_run(self):
        rc, out = self.runner.run(["qa-service-lifecycle", "--product", "cms"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-service-lifecycle", out)
        self.assertIn("QA_CONTAINER:perc-matrix-cms-systemd", out)
        self.assertIn("unit=PercussionCMS", out)

    def test_qa_service_lifecycle_dry_run_dts_suffix(self):
        rc, out = self.runner.run(
            ["qa-service-lifecycle", "--product", "dts",
             "--cell-suffix", "shard-a"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-service-lifecycle", out)
        self.assertIn("QA_CONTAINER:perc-matrix-dts-systemd-shard-a", out)
        self.assertIn("unit=PercussionProductionDTS", out)

    def test_qa_service_lifecycle_dry_run_apparmor_profile(self):
        """GH-7332: opt-in profile flows into the run-cell plan."""
        rc, out = self.runner.run(
            ["qa-service-lifecycle", "--product", "cms",
             "--apparmor-profile", "perc-systemd-cell"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-service-lifecycle", out)
        logs = sorted((self.repo_root / "docker" / "logs").glob(
            "qa-service-lifecycle*"))
        self.assertTrue(logs, msg="dry-run must write its plan log")
        plan = logs[-1].read_text(encoding="utf-8")
        self.assertIn("apparmor=perc-systemd-cell", plan)
        self.assertIn("apparmor-profile=perc-systemd-cell", plan)

    def test_qa_service_lifecycle_dispatch_registered(self):
        self.assertIn("qa-service-lifecycle", pdc._DISPATCH)
        self.assertIs(pdc._DISPATCH["qa-service-lifecycle"],
                      pdc.cmd_qa_service_lifecycle)

    def test_qa_rebuild_chain_dry_run(self):
        (self.repo_root / "projects" / "sitemanage").mkdir(parents=True, exist_ok=True)
        (self.repo_root / "WebUI").mkdir(parents=True, exist_ok=True)
        (self.repo_root / "modules" / "perc-distribution-tree").mkdir(
            parents=True, exist_ok=True
        )
        (self.repo_root / "modules" / "perc-common-ui-bundle").mkdir(
            parents=True, exist_ok=True
        )
        (
            self.repo_root
            / "deliverytiersuite"
            / "delivery-tier-suite"
            / "secure-membership"
        ).mkdir(parents=True, exist_ok=True)
        (self.repo_root / "mvnw.cmd").write_text("@echo stub\r\n", encoding="utf-8")
        rc, out = self.runner.run(["qa-rebuild-chain", "--dist-only"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("PLANNED STEP:qa-rebuild-license-inventory", out)
        self.assertIn("PLANNED STEP:qa-rebuild-secure-membership", out)
        self.assertIn("RESULT:OK STEP:qa-rebuild-chain", out)

    def test_it_verify_dry_run(self):
        rc, out = self.runner.run(["it-verify"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:it-verify", out)

    def test_deploy_jar_dry_run(self):
        rc, out = self.runner.run([
            "deploy-jar", "--jar", _FOO_JAR, "--target", "cms", "--restart",
        ])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:deploy-jar", out)

    def test_qa_deploy_webui_dry_run(self):
        rc, out = self.runner.run(["qa-deploy-webui"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-deploy-webui", out)

    def test_qa_deploy_webui_argv_includes_entry_script_and_container(self):
        argv = pdc._qa_deploy_webui_argv(
            Path("/repo"),
            None,
            pdc.QA_CMS_CONTAINER,
            False,
        )
        self.assertEqual(argv[0], sys.executable)
        self.assertTrue(str(argv[1]).replace("\\", "/").endswith(
            "docker/scripts/hot-deploy-webui-modern.py"
        ))
        self.assertIn("--container", argv)
        self.assertIn(pdc.QA_CMS_CONTAINER, argv)
        self.assertNotIn("--skip-object-storage-check", argv)
        self.assertNotIn("--skip-kind-marker-check", argv)
        self.assertNotIn("sh", argv)
        self.assertNotIn("-c", argv)

    def test_qa_up_then_qa_deploy_webui_dry_run(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        rc, out = self.runner.run(["qa-up", "--then-qa-deploy-webui"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-up", out)
        self.assertIn("RESULT:OK STEP:qa-deploy-webui", out)
        self.assertIn("TEST_CMS_URL=", out)
        self.assertNotIn("RESULT:OK STEP:qa-deploy-war-jars", out)

    def test_qa_deploy_war_jars_dry_run(self):
        rc, out = self.runner.run(["qa-deploy-war-jars"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-deploy-war-jars", out)

    def test_qa_deploy_war_jars_argv_includes_script_and_container(self):
        argv = pdc._qa_deploy_war_jars_argv(
            Path("/repo"),
            pdc.QA_CMS_CONTAINER,
            True,
            False,
        )
        self.assertEqual(argv[0], sys.executable)
        self.assertTrue(
            str(argv[1]).replace("\\", "/").endswith(
                "docker/scripts/hot-deploy-rhythmyx-war-jars.py"
            )
        )
        self.assertIn("--container", argv)
        self.assertIn(pdc.QA_CMS_CONTAINER, argv)
        self.assertIn("--restart-jetty", argv)
        self.assertIn("--repo-root", argv)
        self.assertIn("--dest", argv)
        self.assertIn(pdc.QA_WAR_JARS_DEST, argv)
        self.assertNotIn("sh", argv)
        self.assertNotIn("-c", argv)

    def test_qa_deploy_war_jars_argv_forwards_custom_dest(self):
        argv = pdc._qa_deploy_war_jars_argv(
            Path("/repo"),
            pdc.QA_CMS_CONTAINER,
            False,
            False,
            "/opt/custom/WEB-INF/lib",
        )
        self.assertIn("--dest", argv)
        self.assertIn("/opt/custom/WEB-INF/lib", argv)
        self.assertNotIn("--restart-jetty", argv)

    def test_qa_up_then_war_jars_no_restart_jetty(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        rc, out = self.runner.run(
            ["qa-up", "--then-qa-deploy-war-jars", "--no-restart-jetty"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-up", out)
        self.assertIn("RESULT:OK STEP:qa-deploy-war-jars", out)

    def test_qa_up_skip_image_build_then_webui_implies_war_jars(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        rc, out = self.runner.run(
            ["qa-up", "--skip-image-build", "--then-qa-deploy-webui"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-up", out)
        self.assertIn("RESULT:OK STEP:qa-deploy-webui", out)
        self.assertIn("RESULT:OK STEP:qa-deploy-war-jars", out)

    def test_verify_fix_dry_run(self):
        rc, out = self.runner.run([
            "verify-fix", "--jar", _FOO_JAR, "--restart", "--timeout-seconds", "120",
        ])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:verify-fix", out)

    def test_inspect_install_dry_run(self):
        """inspect-install doesn't have --dry-run; we patch _run_logged
        to simulate the dry-run behavior via fake_run.
        """
        rc, out = self.runner.run(
            ["inspect-install"],
            fake_run=lambda *a, **kw: subprocess.CompletedProcess(
                args=[], returncode=0, stdout="", stderr="",
            ),
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:inspect-install", out)

    def test_show_generated_passwords_missing_file(self):
        """The script exits non-zero if the passwords file is missing
        inside the container. With a stubbed docker exec returning rc=1,
        we assert the failure propagates as ``EXIT_SUBPROCESS_FAILED``.
        """
        rc, out = self.runner.run(
            ["show-generated-passwords"],
            fake_run=lambda *a, **kw: subprocess.CompletedProcess(
                args=[], returncode=1, stdout="", stderr="missing",
            ),
        )
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("RESULT:FAIL STEP:show-generated-passwords", out)


class TestVerifyRealMode(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        self.runner = _CliRunner(self.repo_root)
        self._slog = unittest.mock.patch.object(
            pdc, "_docker_read_server_log", return_value=""
        )
        self._slog.start()
        self.addCleanup(self._slog.stop)

    def test_verify_first_check_succeeds(self):
        """When curl + docker inspect + clean logs all return success values,
        the verify loop exits on the first check with RESULT:OK.
        """
        with unittest.mock.patch.object(pdc, "_curl_status") as mock_curl, \
             unittest.mock.patch.object(pdc, "_docker_health") as mock_health, \
             unittest.mock.patch.object(pdc, "_docker_logs_tail") as mock_logs, \
             unittest.mock.patch.object(pdc.time, "sleep"):
            mock_curl.side_effect = lambda url, **kw: 200
            mock_health.return_value = "healthy"
            mock_logs.return_value = "INFO [Server] Started @7879ms\n"
            import io
            from contextlib import redirect_stdout
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc.main([
                    "--repo-root", str(self.repo_root),
                    "verify", "--timeout-seconds", "10",
                ])
            out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:verify", out)
        self.assertIn("CMS_HTTP:200", out)
        self.assertIn("HEALTH:healthy", out)
        mock_logs.assert_called()

    def test_verify_fails_when_http_ok_but_context_failed(self):
        """#2480: CMS/DTS HTTP ready + docker healthy + dead Rhythmyx context
        must FAIL (not OK), and fail-fast without burning the poll budget.
        """
        dead_ctx = (
            "WARN  [WebAppContext] Failed startup of context "
            "oeje11w.WebAppContext Rhythmyx\n"
            "BeanCurrentlyInCreationException: folderHelper\n"
            "INFO  [AbstractConnector] Started {HTTP/1.1}{0.0.0.0:9992}\n"
        )
        with unittest.mock.patch.object(pdc, "_curl_status") as mock_curl, \
             unittest.mock.patch.object(pdc, "_docker_health") as mock_health, \
             unittest.mock.patch.object(pdc, "_docker_logs_tail") as mock_logs, \
             unittest.mock.patch.object(pdc.time, "sleep") as mock_sleep:
            mock_curl.return_value = 200
            mock_health.return_value = "healthy"
            mock_logs.return_value = dead_ctx
            import io
            from contextlib import redirect_stdout
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc.main([
                    "--repo-root", str(self.repo_root),
                    "verify",
                    "--timeout-seconds", "30",
                    "--interval-seconds", "5",
                ])
            out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("RESULT:FAIL STEP:verify", out)
        self.assertIn("rhythmyx_context_failed", out)
        self.assertIn("Failed startup of context", out)
        self.assertIn(pdc.DEFAULT_CONTAINER, out)
        mock_sleep.assert_not_called()

    def test_verify_timeout_prefers_context_failure_detail(self):
        """When HTTP/health never ready but logs show context fail, DETAIL uses that."""
        dead_ctx = "Failed startup of context Rhythmyx\n"
        with unittest.mock.patch.object(pdc, "_curl_status") as mock_curl, \
             unittest.mock.patch.object(pdc, "_docker_health") as mock_health, \
             unittest.mock.patch.object(pdc, "_docker_logs_tail") as mock_logs, \
             unittest.mock.patch.object(pdc.subprocess, "run") as mock_run, \
             unittest.mock.patch.object(pdc.time, "sleep"):
            mock_curl.return_value = 0
            mock_health.return_value = "starting"
            # max_checks=1 (5//5): one in-loop scan (empty) + one final scan (fail).
            mock_logs.side_effect = ["", dead_ctx]
            mock_run.return_value = subprocess.CompletedProcess(
                args=[], returncode=0, stdout="", stderr=""
            )
            import io
            from contextlib import redirect_stdout
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc.main([
                    "--repo-root", str(self.repo_root),
                    "verify",
                    "--timeout-seconds", "5",
                    "--interval-seconds", "5",
                ])
            out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("rhythmyx_context_failed", out)
        self.assertIn("Failed startup of context", out)


class TestVerifyFixRealMode(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        self.runner = _CliRunner(self.repo_root)

    def test_verify_fix_deploy_failure_propagates(self):
        """Deploy phase returns rc=0, verify phase returns rc=2 → final rc=2."""
        # Use a side_effect that returns 0 for the deploy call (argv0
        # includes python3 + hot-deploy-jar.py) and 2 for the verify
        # curl calls. Mock time.sleep so the verify loop doesn't block.
        with unittest.mock.patch.object(pdc, "_curl_status") as mock_curl, \
             unittest.mock.patch.object(pdc, "_docker_health") as mock_health, \
             unittest.mock.patch.object(pdc.subprocess, "run") as mock_run, \
             unittest.mock.patch.object(pdc.time, "sleep"):
            def fake_run(argv, *args, **kwargs):
                if any("hot-deploy-jar.py" in str(a) for a in argv):
                    return subprocess.CompletedProcess(
                        args=argv, returncode=0, stdout="", stderr=""
                    )
                return subprocess.CompletedProcess(
                    args=argv, returncode=1, stdout="", stderr=""
                )
            mock_run.side_effect = fake_run
            # Force verify to fail by making curl return 0.
            mock_curl.return_value = 0
            mock_health.return_value = "unknown"
            import io
            from contextlib import redirect_stdout
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc.main([
                    "--repo-root", str(self.repo_root),
                    "verify-fix",
                    "--jar", _FOO_JAR,
                    "--timeout-seconds", "5",
                ])
            out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("RESULT:FAIL STEP:verify-fix", out)

    def test_verify_fix_failure_includes_log_path(self):
        """Regression for kilo-code-bot review threads 3631740695 +
        3631740700: ``RESULT:FAIL`` lines for verify-fix must include
        the log file path so agent retry/loop tooling can find the
        diagnostics. Previous implementation printed ``LOG:`` with
        an empty path.
        """
        with unittest.mock.patch.object(pdc, "_curl_status") as mock_curl, \
             unittest.mock.patch.object(pdc, "_docker_health") as mock_health, \
             unittest.mock.patch.object(pdc.subprocess, "run") as mock_run, \
             unittest.mock.patch.object(pdc.time, "sleep"):
            def fake_run(argv, *args, **kwargs):
                if any("hot-deploy-jar.py" in str(a) for a in argv):
                    # Deploy succeeds.
                    return subprocess.CompletedProcess(
                        args=argv, returncode=0, stdout="", stderr=""
                    )
                return subprocess.CompletedProcess(
                    args=argv, returncode=1, stdout="", stderr=""
                )
            mock_run.side_effect = fake_run
            mock_curl.return_value = 0  # curl fails
            mock_health.return_value = "unknown"
            import io
            from contextlib import redirect_stdout
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc.main([
                    "--repo-root", str(self.repo_root),
                    "verify-fix",
                    "--jar", _FOO_JAR,
                    "--timeout-seconds", "5",
                ])
            out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        # Must include a non-empty LOG:<path> segment in the failure line.
        self.assertIn("RESULT:FAIL STEP:verify-fix", out)
        # The empty-LOG bug: ``LOG:`` followed by an EOL is forbidden.
        self.assertNotIn("PHASE:verify LOG:\n", out)
        # The fix: ``LOG:`` must be followed by a non-empty path (the
        # verify log file path). We don't assert the exact path because
        # it is timestamped, but we assert it's non-empty after LOG:.
        import re
        for m in re.finditer(r"PHASE:verify LOG:(\S*)\n", out):
            self.assertTrue(
                m.group(1),
                msg=f"PHASE:verify LOG: has empty path: {m.group(0)!r}",
            )

    def test_verify_fix_deploy_failure_includes_log_path(self):
        """Regression for kilo-code-bot review thread 3631740695:
        when the deploy phase fails, the RESULT:FAIL line must include
        the deploy-jar log path.
        """
        with unittest.mock.patch.object(pdc.subprocess, "run") as mock_run, \
             unittest.mock.patch.object(pdc.time, "sleep"):
            # Deploy fails (rc=1 for hot-deploy-jar.py call).
            mock_run.return_value = subprocess.CompletedProcess(
                args=[], returncode=1, stdout="", stderr=""
            )
            import io
            from contextlib import redirect_stdout
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc.main([
                    "--repo-root", str(self.repo_root),
                    "verify-fix",
                    "--jar", _FOO_JAR,
                    "--timeout-seconds", "5",
                ])
            out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("RESULT:FAIL STEP:verify-fix PHASE:deploy", out)
        # Must NOT have empty LOG: (the previous bug).
        self.assertNotIn("PHASE:deploy LOG:\n", out)
        # The deploy log path must be present and non-empty.
        import re
        for m in re.finditer(r"PHASE:deploy LOG:(\S*)\n", out):
            self.assertTrue(
                m.group(1),
                msg=f"PHASE:deploy LOG: has empty path: {m.group(0)!r}",
            )


class TestDispatch(unittest.TestCase):
    def test_unknown_subcommand(self):
        """A direct invocation with an unknown command in args should
        fail at parse time (argparse requires the subcommand).
        """
        with self.assertRaises(SystemExit):
            pdc.main(["not-a-command"])


class TestQaHelpers(unittest.TestCase):
    """Pure helpers for QA mode (H2 Docker entrypoint) — no docker."""

    def setUp(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        matrix = self.repo_root / "docker" / "scripts" / "matrix-install-smoke.py"
        matrix.write_text("# stub\n", encoding="utf-8")

    def test_qa_matrix_up_argv_includes_keep_and_h2(self):
        argv = pdc._qa_matrix_up_argv(
            self.repo_root,
            probe_timeout=120,
            skip_image_build=True,
            dry_run=True,
        )
        self.assertEqual(argv[0], sys.executable)
        self.assertTrue(any(str(a).endswith("matrix-install-smoke.py") for a in argv))
        self.assertIn("--product", argv)
        self.assertIn("cms", argv)
        self.assertIn("--db", argv)
        self.assertIn("h2", argv)
        self.assertIn("--keep", argv)
        self.assertIn("--probe-timeout", argv)
        self.assertIn("120", argv)
        self.assertIn("--skip-image-build", argv)
        self.assertIn("--dry-run", argv)
        script_idx = next(
            i for i, a in enumerate(argv) if str(a).endswith("matrix-install-smoke.py")
        )
        # Match production: str(repo_root / ...) without resolve(). Comparing a
        # resolved expected path fails on Windows when tempfile uses 8.3 short
        # names (e.g. RUNNER~1 vs runneradmin on GHA windows-latest).
        expected = self.repo_root / "docker" / "scripts" / "matrix-install-smoke.py"
        self.assertEqual(Path(argv[script_idx]), expected)

    def test_qa_matrix_up_argv_no_dry_run_flag_when_live(self):
        argv = pdc._qa_matrix_up_argv(
            self.repo_root,
            probe_timeout=900,
            skip_image_build=False,
            dry_run=False,
        )
        self.assertNotIn("--dry-run", argv)
        self.assertNotIn("--skip-image-build", argv)
        self.assertIn("--keep", argv)

    def test_qa_matrix_up_argv_omits_skip_preflight_by_default(self):
        """Default argv keeps the inner matrix stale gate strict (#6857)."""
        argv = pdc._qa_matrix_up_argv(
            self.repo_root,
            probe_timeout=120,
            skip_image_build=False,
            dry_run=True,
        )
        self.assertNotIn("--skip-preflight", argv)

    def test_qa_matrix_up_argv_forwards_skip_preflight(self):
        """--skip-preflight reaches the child matrix run (#6857)."""
        argv = pdc._qa_matrix_up_argv(
            self.repo_root,
            probe_timeout=120,
            skip_image_build=False,
            dry_run=True,
            skip_preflight=True,
        )
        self.assertIn("--skip-preflight", argv)

    def test_qa_destroy_argv(self):
        argv = pdc._qa_destroy_argv("perc-matrix-cms-h2")
        self.assertEqual(argv, ["docker", "rm", "-f", "perc-matrix-cms-h2"])

    def test_qa_matrix_image_healthcheck_status_ok(self):
        """Image with a HEALTHCHECK Test array reports ok (#2484)."""
        completed = unittest.mock.Mock(
            returncode=0,
            stdout='{"Test":["CMD-SHELL","/usr/local/bin/rhythmyx_healthcheck.py"],'  # mkd-code-review[paths.hardcoded_sep]: adjudicated (issue #6570, parent #6341) - container-internal HEALTHCHECK path in mocked docker-inspect JSON, never a host path.
                   '"Interval":30000000000}',
        )
        runner = unittest.mock.Mock(return_value=completed)
        status = pdc._qa_matrix_image_healthcheck_status(
            "percussion-matrix-cell:local", runner=runner
        )
        self.assertEqual(status, pdc.QA_IMAGE_HEALTHCHECK_OK)

    def test_qa_matrix_image_healthcheck_status_missing(self):
        """Pre-#2481 image (Healthcheck=null) reports missing so qa-up fails fast."""
        completed = unittest.mock.Mock(returncode=0, stdout="null")
        runner = unittest.mock.Mock(return_value=completed)
        status = pdc._qa_matrix_image_healthcheck_status(
            "percussion-matrix-cell:local", runner=runner
        )
        self.assertEqual(status, pdc.QA_IMAGE_HEALTHCHECK_MISSING)

    def test_qa_matrix_image_healthcheck_status_missing_empty_test(self):
        """Image with empty Test array (no-op healthcheck) still reports missing."""
        completed = unittest.mock.Mock(returncode=0, stdout='{"Test":[]}')
        runner = unittest.mock.Mock(return_value=completed)
        status = pdc._qa_matrix_image_healthcheck_status(
            "percussion-matrix-cell:local", runner=runner
        )
        self.assertEqual(status, pdc.QA_IMAGE_HEALTHCHECK_MISSING)

    def test_qa_matrix_image_healthcheck_status_absent(self):
        """Image not present locally (docker inspect non-zero) reports absent."""
        completed = unittest.mock.Mock(returncode=1, stdout="", stderr="No such image")
        runner = unittest.mock.Mock(return_value=completed)
        status = pdc._qa_matrix_image_healthcheck_status(
            "percussion-matrix-cell:local", runner=runner
        )
        self.assertEqual(status, pdc.QA_IMAGE_HEALTHCHECK_ABSENT)

    def test_qa_up_skip_image_build_stale_image_fails_fast(self):
        """qa-up --skip-image-build short-circuits when image lacks HEALTHCHECK (#2484)."""
        with unittest.mock.patch.object(
            pdc, "_qa_matrix_image_healthcheck_status",
            return_value=pdc.QA_IMAGE_HEALTHCHECK_MISSING,
        ), unittest.mock.patch.object(pdc, "_run_logged") as mock_run, \
            unittest.mock.patch.object(
                pdc,
                "_qa_up_preflight_check",
                return_value=(True, "PREFLIGHT: stubbed fresh"),
            ):
            rc = pdc.main([
                "--repo-root", str(self.repo_root),
                "qa-up", "--skip-image-build", "--timeout-seconds", "120",
            ])
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        mock_run.assert_not_called()

    def test_qa_up_skip_image_build_fresh_image_proceeds(self):
        """qa-up --skip-image-build proceeds when image HEALTHCHECK is ok (#2484)."""
        fake_log = self.repo_root / "docker" / "logs" / "qa-up-fake.log"
        fake_log.parent.mkdir(parents=True, exist_ok=True)
        fake_log.write_text("RESULT:OK STEP:qa-up LOG:...\n", encoding="utf-8")
        with unittest.mock.patch.object(
            pdc, "_qa_matrix_image_healthcheck_status",
            return_value=pdc.QA_IMAGE_HEALTHCHECK_OK,
        ), unittest.mock.patch.object(
            pdc, "_run_logged", return_value=(pdc.EXIT_OK, fake_log),
        ), unittest.mock.patch.object(
            pdc,
            "_qa_fetch_generated_password_env_lines",
            return_value=["ADMIN_PASSWORD=demo", "EDITOR_PASSWORD=ed"],
        ), unittest.mock.patch.object(
            pdc,
            "_qa_up_preflight_check",
            return_value=(True, "PREFLIGHT: stubbed fresh"),
        ):
            rc = pdc.main([
                "--repo-root", str(self.repo_root),
                "qa-up", "--skip-image-build", "--timeout-seconds", "120",
            ])
        self.assertEqual(rc, pdc.EXIT_OK)

    def test_parse_generated_password_env_lines_includes_editor(self):
        """qa-up must emit EDITOR_PASSWORD (distinct from Admin) (#4585)."""
        lines = pdc._qa_parse_generated_password_env_lines(
            "Admin=admin-secret\nEditor=editor-secret\nContributor=c-secret\n"  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6569, precedent #6341) - test-only placeholder input, never a live credential.
        )
        self.assertEqual(
            lines,
            [
                "ADMIN_PASSWORD=admin-secret",  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6569, precedent #6341) - test-only placeholder output, never a live credential.
                "EDITOR_PASSWORD=editor-secret",  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6569, precedent #6341) - test-only placeholder output, never a live credential.
                "CONTRIBUTOR_PASSWORD=c-secret",  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6569, precedent #6341) - test-only placeholder output, never a live credential.
            ],
        )

    def test_qa_banner_prints_authoritative_source_with_values(self):
        """Banner pairs emitted values with the authoritative refresh cmd (#6610)."""
        import io
        from contextlib import redirect_stdout
        buf = io.StringIO()
        with redirect_stdout(buf):
            pdc._qa_print_endpoint_banner(
                9993,
                password_lines=[
                    "ADMIN_PASSWORD=unit-test-placeholder",  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6610, precedent #6569) - test-only placeholder output, never a live credential.
                    "EDITOR_PASSWORD=unit-test-placeholder",  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6610, precedent #6569) - test-only placeholder output, never a live credential.
                ],
            )
        out = buf.getvalue()
        self.assertIn("ADMIN_PASSWORD=unit-test-placeholder", out)  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6610, precedent #6569) - test-only placeholder assertion, never a live credential.
        self.assertIn("QA_PASSWORD_SOURCE=docker exec", out)  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6610) - banner label assertion, no credential value.
        self.assertIn("authoritative", out)

    def test_qa_banner_prints_authoritative_source_without_values(self):
        """Empty fetch still points at the authoritative in-cell file (#6610)."""
        import io
        from contextlib import redirect_stdout
        buf = io.StringIO()
        with redirect_stdout(buf):
            pdc._qa_print_endpoint_banner(9993)
        out = buf.getvalue()
        self.assertIn("ADMIN_PASSWORD: fetch with", out)
        self.assertIn("docker exec", out)
        self.assertIn("authoritative", out)

    def test_qa_preferred_port_and_container_constants(self):
        """Preferred baseline aligns with matrix-install-smoke CMS host port."""
        self.assertEqual(pdc.PREFERRED_QA_CMS_HOST_PORT, 9993)
        self.assertEqual(pdc.QA_CMS_CONTAINER, "perc-matrix-cms-h2")
        # #2482 — default probe path is the matrix-recommended primary
        # (Spring-managed ``MimeTypeResource.ping()``). The env override
        # ``RHYTHMYX_HEALTH_PATH`` is honored by ``qa_cms_probe_url`` and
        # tested separately in ``TestFreeportAndUrlWiring``.
        self.assertTrue(
            pdc.qa_cms_probe_url(9993).endswith("/Rhythmyx/rest/mimetypes")
        )
        self.assertEqual(pdc.qa_cms_base_url(9993), "http://127.0.0.1:9993")


class TestQaUpPreflightGate(unittest.TestCase):
    """qa-up auto-runs the strict preflight before the matrix run (#6739)."""

    def setUp(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        self.m2_root = Path(self.td.name) / "m2"
        self.m2_root.mkdir()

    def _write_jar(self, path: Path, entries: dict) -> None:
        import zipfile

        path.parent.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(path, "w") as zf:
            for name, data in entries.items():
                zf.writestr(name, data)

    def _m2_sitemanage_jar(self) -> Path:
        jar = (
            self.m2_root / "com" / "percussion" / "sitemanage"
            / "8.2.0-SNAPSHOT" / "sitemanage-8.2.0-SNAPSHOT.jar"
        )
        self._write_jar(jar, {"com/percussion/sitemanage/X.class": b"bytes"})
        return jar

    def _m2_rest_jar(self) -> Path:
        jar = (
            self.m2_root / "com" / "percussion" / "rest"
            / "8.2.0-SNAPSHOT" / "rest-8.2.0-SNAPSHOT.jar"
        )
        self._write_jar(jar, {"com/example/Foreign.class": b"bytes"})
        return jar

    def test_empty_tree_passes(self):
        """No built jars yet: preflight is a no-op, qa-up may proceed."""
        ok, report = pdc._qa_up_preflight_check(self.repo_root, self.m2_root)
        self.assertTrue(ok)
        self.assertIn("PREFLIGHT:", report)
        self.assertIn("PROVENANCE: OK", report)

    def test_stale_war_missing_refuses(self):
        """m2 SNAPSHOT present but no WAR built: stale, refuse to boot."""
        self._m2_sitemanage_jar()
        ok, report = pdc._qa_up_preflight_check(self.repo_root, self.m2_root)
        self.assertFalse(ok)
        self.assertIn("STALE:", report)

    def test_poisoned_snapshot_refuses(self):
        """Branch-built rest jar (foreign classes): poisoned, refuse."""
        self._m2_rest_jar()
        src = self.repo_root / "rest" / "src" / "main" / "java"
        src.mkdir(parents=True)
        (src / "Own.java").write_text("class Own {}", encoding="utf-8")
        ok, report = pdc._qa_up_preflight_check(self.repo_root, self.m2_root)
        self.assertFalse(ok)
        self.assertIn("POISONED:", report)

    def test_no_provenance_skips_poison_check(self):
        """--no-provenance keeps the stale gate but drops the poison gate."""
        self._m2_rest_jar()
        src = self.repo_root / "rest" / "src" / "main" / "java"
        src.mkdir(parents=True)
        (src / "Own.java").write_text("class Own {}", encoding="utf-8")
        ok, report = pdc._qa_up_preflight_check(
            self.repo_root, self.m2_root, provenance=False
        )
        self.assertTrue(ok)
        self.assertNotIn("POISONED:", report)

    def test_matching_sources_pass_provenance(self):
        """Jar whose classes all have checkout sources is not poisoned."""
        self._write_jar(
            self.m2_root / "com" / "percussion" / "rest"
            / "8.2.0-SNAPSHOT" / "rest-8.2.0-SNAPSHOT.jar",
            {"com/example/Foreign.class": b"bytes"},
        )
        src = self.repo_root / "rest" / "src" / "main" / "java" / "com" / "example"
        src.mkdir(parents=True)
        (src / "Foreign.java").write_text("class Foreign {}", encoding="utf-8")
        ok, report = pdc._qa_up_preflight_check(self.repo_root, self.m2_root)
        self.assertTrue(ok)
        self.assertIn("PROVENANCE: OK", report)

    def test_qa_up_refuses_and_never_starts_matrix(self):
        """Failing preflight returns before any docker/matrix work."""
        with unittest.mock.patch.object(
            pdc, "_qa_up_preflight_check",
            return_value=(False, "STALE: stubbed stale"),
        ), unittest.mock.patch.object(pdc, "_run_logged") as mock_run:
            rc, out = _CliRunner(self.repo_root).run(
                ["qa-up", "--timeout-seconds", "60"], dry_run=False
            )
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        mock_run.assert_not_called()
        self.assertIn("RESULT:FAIL STEP:qa-preflight", out)

    def test_qa_up_proceeds_when_preflight_passes(self):
        """Passing preflight reaches the matrix run unchanged."""
        fake_log = self.repo_root / "docker" / "logs" / "qa-up-fake.log"
        fake_log.parent.mkdir(parents=True, exist_ok=True)
        fake_log.write_text("RESULT:OK STEP:qa-up LOG:...\n", encoding="utf-8")
        with unittest.mock.patch.object(
            pdc, "_qa_up_preflight_check",
            return_value=(True, "PREFLIGHT: stubbed fresh"),
        ), unittest.mock.patch.object(
            pdc, "_run_logged", return_value=(pdc.EXIT_OK, fake_log),
        ), unittest.mock.patch.object(
            pdc,
            "_qa_fetch_generated_password_env_lines",
            return_value=["ADMIN_PASSWORD=demo", "EDITOR_PASSWORD=ed"],
        ):
            rc, out = _CliRunner(self.repo_root).run(
                ["qa-up", "--timeout-seconds", "60"], dry_run=False
            )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("TEST_CMS_URL=", out)

    def test_qa_up_skip_preflight_bypasses_check(self):
        """--skip-preflight never invokes the check (known-stale debug)."""
        fake_log = self.repo_root / "docker" / "logs" / "qa-up-fake.log"
        fake_log.parent.mkdir(parents=True, exist_ok=True)
        fake_log.write_text("RESULT:OK STEP:qa-up LOG:...\n", encoding="utf-8")
        with unittest.mock.patch.object(
            pdc, "_qa_up_preflight_check",
            side_effect=AssertionError("must not run with --skip-preflight"),
        ), unittest.mock.patch.object(
            pdc, "_run_logged", return_value=(pdc.EXIT_OK, fake_log),
        ), unittest.mock.patch.object(
            pdc,
            "_qa_fetch_generated_password_env_lines",
            return_value=["ADMIN_PASSWORD=demo", "EDITOR_PASSWORD=ed"],
        ):
            rc, out = _CliRunner(self.repo_root).run(
                ["qa-up", "--skip-preflight", "--timeout-seconds", "60"],
                dry_run=False,
            )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("TEST_CMS_URL=", out)

    def test_qa_up_accepts_m2_root_and_no_provenance_flags(self):
        """New flags parse and stay inert on the dry-run path."""
        rc, out = _CliRunner(self.repo_root).run(
            [
                "qa-up", "--timeout-seconds", "60",
                "--m2-root", str(self.m2_root),
                "--no-provenance",
            ]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-up", out)


class TestQaUpDecomposition(unittest.TestCase):
    """Pins for the #6782 ``cmd_qa_up`` helpers (no docker, no maven).

    The refactor extracts context resolution, the preflight gate, the
    stale-image gate, cell starts, and deploy finish from ``cmd_qa_up``
    with no behavior change; these tests pin each helper directly.
    """

    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        (self.repo_root / "docker" / "logs").mkdir(parents=True, exist_ok=True)
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        self.paths = (self.repo_root, self.repo_root / ".env", self.repo_root / "up.yml")

    def _ns(self, **overrides):
        base = dict(
            dry_run=True,
            timeout_seconds=60,
            skip_image_build=False,
            cell_suffix=None,
            skip_preflight=False,
            m2_root=None,
            provenance=True,
            with_dts=False,
            then_qa_deploy_webui=False,
            then_qa_deploy_war_jars=False,
            no_restart_jetty=False,
        )
        base.update(overrides)
        return __import__("argparse").Namespace(**base)

    def test_resolve_context_defaults(self):
        ctx = pdc._qa_up_resolve_context(self._ns(), self.paths)
        self.assertEqual(ctx.repo_root, self.repo_root)
        self.assertTrue(ctx.dry_run)
        self.assertEqual(ctx.probe_timeout, 60)
        self.assertFalse(ctx.skip_image_build)
        self.assertEqual(ctx.container, pdc.QA_CMS_CONTAINER)
        self.assertGreater(ctx.host_port, 0)

    def test_resolve_context_cell_suffix(self):
        ctx = pdc._qa_up_resolve_context(
            self._ns(cell_suffix="lane-b"), self.paths
        )
        self.assertEqual(ctx.cell_suffix, "lane-b")
        self.assertIn("lane-b", ctx.container)
        self.assertEqual(os.environ.get(pdc.QA_CELL_SUFFIX_ENV), "lane-b")

    def test_gate_preflight_dry_run_never_checks(self):
        with unittest.mock.patch.object(
            pdc, "_qa_up_preflight_check",
            side_effect=AssertionError("must not run on dry-run"),
        ):
            self.assertIsNone(
                pdc._qa_up_gate_preflight(self.repo_root, self._ns(), True)
            )

    def test_gate_preflight_skip_flag_bypasses(self):
        with unittest.mock.patch.object(
            pdc, "_qa_up_preflight_check",
            side_effect=AssertionError("must not run with --skip-preflight"),
        ):
            self.assertIsNone(
                pdc._qa_up_gate_preflight(
                    self.repo_root, self._ns(skip_preflight=True), False
                )
            )

    def test_resolve_context_carries_skip_preflight(self):
        """The flag survives context resolution to both cell starts (#6857)."""
        ctx = pdc._qa_up_resolve_context(
            self._ns(skip_preflight=True), self.paths
        )
        self.assertTrue(ctx.skip_preflight)
        ctx_default = pdc._qa_up_resolve_context(self._ns(), self.paths)
        self.assertFalse(ctx_default.skip_preflight)

    def test_gate_preflight_refused_returns_failed(self):
        import io
        from contextlib import redirect_stdout

        with unittest.mock.patch.object(
            pdc, "_qa_up_preflight_check",
            return_value=(False, "STALE: stubbed stale"),
        ):
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc._qa_up_gate_preflight(
                    self.repo_root, self._ns(dry_run=False), False
                )
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("qa_up_preflight_refused", buf.getvalue())

    def test_gate_preflight_pass_returns_none(self):
        with unittest.mock.patch.object(
            pdc, "_qa_up_preflight_check",
            return_value=(True, "PREFLIGHT: stubbed fresh"),
        ):
            import io
            from contextlib import redirect_stdout

            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc._qa_up_gate_preflight(
                    self.repo_root, self._ns(dry_run=False), False
                )
        self.assertIsNone(rc)

    def test_gate_stale_image_dry_run_never_inspects(self):
        with unittest.mock.patch.object(
            pdc, "_qa_matrix_image_healthcheck_status",
            side_effect=AssertionError("must not inspect on dry-run"),
        ):
            self.assertIsNone(
                pdc._qa_up_gate_stale_image(self.repo_root, True, True, 60)
            )

    def test_gate_stale_image_fresh_proceeds(self):
        with unittest.mock.patch.object(
            pdc, "_qa_matrix_image_healthcheck_status",
            return_value=pdc.QA_IMAGE_HEALTHCHECK_OK,
        ):
            self.assertIsNone(
                pdc._qa_up_gate_stale_image(self.repo_root, True, False, 60)
            )

    def test_gate_stale_image_missing_refuses(self):
        import io
        from contextlib import redirect_stdout

        with unittest.mock.patch.object(
            pdc, "_qa_matrix_image_healthcheck_status",
            return_value=pdc.QA_IMAGE_HEALTHCHECK_MISSING,
        ):
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc._qa_up_gate_stale_image(
                    self.repo_root, True, False, 60
                )
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("matrix_image_stale", buf.getvalue())

    def test_deploy_flags_matrix(self):
        self.assertEqual(
            pdc._qa_up_deploy_flags(self._ns(), False), (False, False)
        )
        self.assertEqual(
            pdc._qa_up_deploy_flags(
                self._ns(then_qa_deploy_webui=True), False
            ),
            (True, False),
        )
        # #3948 follow-on: webui deploy implies war-jars when the image
        # was not rebuilt.
        self.assertEqual(
            pdc._qa_up_deploy_flags(
                self._ns(then_qa_deploy_webui=True), True
            ),
            (True, True),
        )
        self.assertEqual(
            pdc._qa_up_deploy_flags(
                self._ns(then_qa_deploy_war_jars=True), False
            ),
            (False, True),
        )

    def test_war_jars_ns_restart_mapping(self):
        ns = pdc._qa_up_war_jars_ns(False, "cell", False)
        self.assertTrue(ns.restart_jetty)
        self.assertFalse(ns.dry_run)
        self.assertEqual(ns.dest, pdc.QA_WAR_JARS_DEST)
        ns = pdc._qa_up_war_jars_ns(True, "cell", True)
        self.assertFalse(ns.restart_jetty)
        self.assertTrue(ns.dry_run)

    def test_start_cms_cell_failure_prints_detail(self):
        import io
        from contextlib import redirect_stdout

        ctx = pdc._qa_up_resolve_context(self._ns(), self.paths)
        with unittest.mock.patch.object(
            pdc, "_run_logged", return_value=(pdc.EXIT_SUBPROCESS_FAILED, "LOG"),
        ):
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc, _log = pdc._qa_up_start_cms_cell(ctx)
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("matrix-install-smoke failed", buf.getvalue())

    def test_start_dts_cell_absent_flag_is_noop(self):
        ctx = pdc._qa_up_resolve_context(self._ns(), self.paths)
        dts_port, dts_https, rc, log = pdc._qa_up_start_dts_cell(ctx, False)
        self.assertIsNone(dts_port)
        self.assertIsNone(dts_https)
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIsNone(log)

    def test_start_dts_cell_dry_run_pins_ports(self):
        ctx = pdc._qa_up_resolve_context(self._ns(), self.paths)
        with unittest.mock.patch.object(
            pdc, "_run_logged", return_value=(pdc.EXIT_OK, "LOG"),
        ):
            dts_port, dts_https, rc, _log = pdc._qa_up_start_dts_cell(ctx, True)
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertGreater(dts_port, 0)
        self.assertGreater(dts_https, 0)


class TestQaHealthDecomposition(unittest.TestCase):
    """Pins for the #6832 ``cmd_qa_health`` helpers (no docker, no curl).

    The refactor extracts context resolution, the dry-run finish, the
    DTS gate, per-check probes, context-fail/success finish, and the
    timeout finish from ``cmd_qa_health`` with no behavior change;
    these tests pin each helper directly.
    """

    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        (self.repo_root / "docker" / "logs").mkdir(parents=True, exist_ok=True)
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        self.paths = (self.repo_root, self.repo_root / ".env", self.repo_root / "up.yml")

    def _ns(self, **overrides):
        base = dict(
            dry_run=False,
            timeout_seconds=5,
            interval_seconds=5,
            cell_suffix=None,
            with_dts=False,
            url=None,
        )
        base.update(overrides)
        return __import__("argparse").Namespace(**base)

    def _ctx(self, **overrides):
        return pdc._qa_health_resolve_context(self._ns(**overrides), self.paths)

    def test_resolve_context_defaults(self):
        ctx = self._ctx()
        self.assertEqual(ctx.repo_root, self.repo_root)
        self.assertEqual(ctx.timeout, 5)
        self.assertEqual(ctx.interval, 5)
        self.assertEqual(ctx.max_checks, 1)
        self.assertEqual(ctx.container, pdc.QA_CMS_CONTAINER)
        self.assertEqual(ctx.dts_cell, pdc.qa_dts_container(None))
        self.assertFalse(ctx.with_dts_flag)
        self.assertIn("127.0.0.1", ctx.url)
        self.assertGreater(ctx.host_port, 0)

    def test_resolve_context_cell_suffix(self):
        ctx = self._ctx(cell_suffix="lane-b")
        self.assertIn("lane-b", ctx.container)
        self.assertIn("lane-b", ctx.dts_cell)

    def test_resolve_context_max_checks_floor(self):
        ctx = pdc._qa_health_resolve_context(
            self._ns(timeout_seconds=0, interval_seconds=0), self.paths
        )
        self.assertEqual(ctx.max_checks, 1)

    def test_finish_dry_run_ok(self):
        import io
        from contextlib import redirect_stdout

        ctx = self._ctx()
        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = pdc._qa_health_finish_dry_run(ctx)
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-health", buf.getvalue())
        self.assertNotIn("DTS_HTTP", buf.getvalue())

    def test_finish_dry_run_with_dts(self):
        import io
        from contextlib import redirect_stdout

        ctx = self._ctx(with_dts=True)
        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = pdc._qa_health_finish_dry_run(ctx)
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("DTS_HTTP:200", buf.getvalue())
        self.assertIn("DTS_URL:", buf.getvalue())

    def test_resolve_dts_missing_flagged_cell_returns_none(self):
        import io
        from contextlib import redirect_stdout

        ctx = self._ctx(with_dts=True)
        with unittest.mock.patch.object(
            pdc, "_docker_container_present", return_value=False
        ):
            buf = io.StringIO()
            with redirect_stdout(buf):
                dts = pdc._qa_health_resolve_dts(ctx)
        self.assertIsNone(dts)
        self.assertIn("dts_container_missing", buf.getvalue())

    def test_resolve_dts_absent_flag_is_noop(self):
        ctx = self._ctx()
        with unittest.mock.patch.object(
            pdc, "_docker_container_present", return_value=False
        ):
            dts = pdc._qa_health_resolve_dts(ctx)
        self.assertIsNotNone(dts)
        assert dts is not None
        self.assertFalse(dts.expected)
        self.assertEqual(dts.url, "")

    def test_resolve_dts_auto_detect_running_cell(self):
        ctx = self._ctx()
        with unittest.mock.patch.object(
            pdc, "_docker_container_present", return_value=True
        ):
            dts = pdc._qa_health_resolve_dts(ctx)
        self.assertIsNotNone(dts)
        assert dts is not None
        self.assertTrue(dts.expected)
        self.assertIn("127.0.0.1", dts.url)

    def test_probe_ready_clean(self):
        ctx = self._ctx()
        dts = pdc._QaHealthDts(
            expected=False, url="", host_port=0, port_source="none"
        )
        with unittest.mock.patch.object(pdc, "_curl_status", return_value=200), \
             unittest.mock.patch.object(pdc, "_docker_health", return_value="healthy"), \
             unittest.mock.patch.object(
                 pdc, "_docker_logs_tail",
                 return_value="INFO [Server] Started @7879ms\n",
             ), \
             unittest.mock.patch.object(pdc, "_docker_read_server_log", return_value=""):
            probe = pdc._qa_health_probe(ctx, dts)
        self.assertEqual(probe.code, 200)
        self.assertEqual(probe.dts_code, 0)
        self.assertTrue(probe.dts_ready)
        self.assertTrue(probe.ready)

    def test_poll_fail_fast_no_sleep(self):
        import io
        from contextlib import redirect_stdout

        dead_ctx = "Failed startup of context Rhythmyx\n"
        ctx = self._ctx()
        dts = pdc._QaHealthDts(
            expected=False, url="", host_port=0, port_source="none"
        )
        with unittest.mock.patch.object(pdc, "_curl_status", return_value=200), \
             unittest.mock.patch.object(pdc, "_docker_health", return_value="unhealthy"), \
             unittest.mock.patch.object(pdc, "_docker_logs_tail", return_value=dead_ctx), \
             unittest.mock.patch.object(pdc, "_docker_read_server_log", return_value=""), \
             unittest.mock.patch.object(pdc.time, "sleep") as mock_sleep:
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc._qa_health_poll(ctx, dts)
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("rhythmyx_context_failed", buf.getvalue())
        mock_sleep.assert_not_called()

    def test_poll_success_first_check(self):
        import io
        from contextlib import redirect_stdout

        ctx = self._ctx()
        dts = pdc._QaHealthDts(
            expected=False, url="", host_port=0, port_source="none"
        )
        with unittest.mock.patch.object(pdc, "_curl_status", return_value=200), \
             unittest.mock.patch.object(pdc, "_docker_health", return_value="healthy"), \
             unittest.mock.patch.object(
                 pdc, "_docker_logs_tail",
                 return_value="INFO [Server] Started @7879ms\n",
             ), \
             unittest.mock.patch.object(pdc, "_docker_read_server_log", return_value=""), \
             unittest.mock.patch.object(pdc.time, "sleep"):
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc._qa_health_poll(ctx, dts)
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-health", buf.getvalue())

    def test_finish_timeout_plain(self):
        import io
        from contextlib import redirect_stdout

        ctx = self._ctx()
        dts = pdc._QaHealthDts(
            expected=False, url="", host_port=0, port_source="none"
        )
        probe = pdc._QaHealthProbe(
            code=0, dts_code=0, dts_ready=True, health="starting",
            logs="", server_logs="", ready=False, detail="not_checked",
        )
        with unittest.mock.patch.object(pdc, "_docker_logs_tail", return_value=""), \
             unittest.mock.patch.object(pdc, "_docker_read_server_log", return_value=""), \
             unittest.mock.patch.object(
                 pdc, "published_qa_cms_host_port", return_value=None
             ):
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc._qa_health_finish_timeout(ctx, dts, probe)
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("DETAIL:timeout after 5s", buf.getvalue())

    def test_port_mismatch_hint(self):
        ctx = self._ctx()
        with unittest.mock.patch.object(
            pdc, "published_qa_cms_host_port", return_value=None
        ):
            self.assertIsNone(pdc._qa_health_port_mismatch_hint(ctx, 0))
            self.assertEqual(pdc._qa_health_timeout_mismatch_suffix(ctx, 0), "")
        with unittest.mock.patch.object(
            pdc, "published_qa_cms_host_port", return_value=46239
        ):
            hint = pdc._qa_health_port_mismatch_hint(ctx, 0)
            self.assertIsNotNone(hint)
            assert hint is not None
            self.assertIn("46239", hint)
            suffix = pdc._qa_health_timeout_mismatch_suffix(ctx, 0)
            self.assertIn("HINT:cell_publishes:46239", suffix)
            # A live probe never carries the mismatch hint.
            self.assertIsNone(pdc._qa_health_port_mismatch_hint(ctx, 200))


class TestQaHealthRealMode(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        # Do not docker-exec a live CMS from unit tests (#2556 product log scan).
        self._slog = unittest.mock.patch.object(
            pdc, "_docker_read_server_log", return_value=""
        )
        self._slog.start()
        self.addCleanup(self._slog.stop)
        # Isolated from a live perc-matrix-cms-h2 publish (#4597).
        self._pub = unittest.mock.patch.object(
            pdc, "published_qa_cms_host_port", return_value=None
        )
        self._pub.start()
        self.addCleanup(self._pub.stop)

    def test_qa_health_success_on_first_check(self):
        with unittest.mock.patch.object(pdc, "_curl_status") as mock_curl, \
             unittest.mock.patch.object(pdc, "_docker_health") as mock_health, \
             unittest.mock.patch.object(pdc, "_docker_logs_tail") as mock_logs, \
             unittest.mock.patch.object(pdc.time, "sleep"):
            mock_curl.return_value = 200
            mock_health.return_value = "healthy"
            mock_logs.return_value = "INFO [Server] Started @7879ms\n"
            import io
            from contextlib import redirect_stdout
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc.main([
                    "--repo-root", str(self.repo_root),
                    "qa-health", "--timeout-seconds", "10",
                ])
            out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-health", out)
        self.assertIn("HTTP:200", out)
        self.assertIn("HEALTH:healthy", out)
        mock_logs.assert_called()
        mock_health.assert_called_with(pdc.QA_CMS_CONTAINER)

    def test_qa_health_timeout_emits_clear_error(self):
        with unittest.mock.patch.object(pdc, "_curl_status") as mock_curl, \
             unittest.mock.patch.object(pdc, "_docker_health") as mock_health, \
             unittest.mock.patch.object(pdc, "_docker_logs_tail") as mock_logs, \
             unittest.mock.patch.object(pdc.time, "sleep"):
            mock_curl.return_value = 0
            mock_health.return_value = "starting"
            mock_logs.return_value = ""
            import io
            from contextlib import redirect_stdout
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc.main([
                    "--repo-root", str(self.repo_root),
                    "qa-health",
                    "--timeout-seconds", "5",
                    "--interval-seconds", "5",
                ])
            out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("RESULT:FAIL STEP:qa-health", out)
        self.assertIn("timeout", out)
        self.assertIn("health=starting", out)
        self.assertIn("LOG:", out)
        self.assertNotIn("LOG:\n", out)

    def test_qa_health_timeout_hints_when_cell_publishes_elsewhere(self):
        """#4597: preferred/env probe dead but cell publishes another host port."""
        os.environ["QA_CMS_HOST_PORT"] = "9993"
        self.addCleanup(lambda: os.environ.pop("QA_CMS_HOST_PORT", None))
        with unittest.mock.patch.object(pdc, "_curl_status") as mock_curl, \
             unittest.mock.patch.object(pdc, "_docker_health") as mock_health, \
             unittest.mock.patch.object(pdc, "_docker_logs_tail") as mock_logs, \
             unittest.mock.patch.object(
                 pdc, "published_qa_cms_host_port", return_value=46239
             ), \
             unittest.mock.patch.object(pdc.time, "sleep"):
            mock_curl.return_value = 0
            mock_health.return_value = "healthy"
            mock_logs.return_value = ""
            import io
            from contextlib import redirect_stdout
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc.main([
                    "--repo-root", str(self.repo_root),
                    "qa-health",
                    "--timeout-seconds", "5",
                    "--interval-seconds", "5",
                ])
            out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("HINT:cell_publishes:46239", out)
        self.assertIn("127.0.0.1:9993", out)

    def test_qa_health_probes_published_port_not_preferred(self):
        """#4597: bare qa-health follows docker publish, not a new preferred bind."""
        with unittest.mock.patch.object(pdc, "_curl_status") as mock_curl, \
             unittest.mock.patch.object(pdc, "_docker_health") as mock_health, \
             unittest.mock.patch.object(pdc, "_docker_logs_tail") as mock_logs, \
             unittest.mock.patch.object(
                 pdc, "published_qa_cms_host_port", return_value=46239
             ), \
             unittest.mock.patch.object(pdc.time, "sleep"):
            mock_curl.return_value = 200
            mock_health.return_value = "healthy"
            mock_logs.return_value = "INFO [Server] Started @1ms\n"
            import io
            from contextlib import redirect_stdout
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc.main([
                    "--repo-root", str(self.repo_root),
                    "qa-health",
                    "--timeout-seconds", "10",
                ])
            out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("127.0.0.1:46239", out)
        self.assertNotIn("127.0.0.1:9993/", out)

    def test_qa_health_fails_when_http_ok_but_context_failed(self):
        """#2462: Jetty HTTP ready + dead Rhythmyx context must FAIL (not OK)."""
        dead_ctx = (
            "WARN  [WebAppContext] Failed startup of context "
            "oeje11w.WebAppContext Rhythmyx\n"
            "BeanCurrentlyInCreationException: folderHelper\n"
            "INFO  [AbstractConnector] Started {HTTP/1.1}{0.0.0.0:9992}\n"
        )
        with unittest.mock.patch.object(pdc, "_curl_status") as mock_curl, \
             unittest.mock.patch.object(pdc, "_docker_health") as mock_health, \
             unittest.mock.patch.object(pdc, "_docker_logs_tail") as mock_logs, \
             unittest.mock.patch.object(pdc.time, "sleep") as mock_sleep:
            mock_curl.return_value = 200
            mock_health.return_value = "unhealthy"
            mock_logs.return_value = dead_ctx
            import io
            from contextlib import redirect_stdout
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc.main([
                    "--repo-root", str(self.repo_root),
                    "qa-health",
                    "--timeout-seconds", "30",
                    "--interval-seconds", "5",
                ])
            out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("RESULT:FAIL STEP:qa-health", out)
        self.assertIn("rhythmyx_context_failed", out)
        self.assertIn("Failed startup of context", out)
        self.assertIn("HEALTH:unhealthy", out)
        # Fail-fast: must not burn the full poll budget.
        mock_sleep.assert_not_called()

    def test_qa_health_timeout_prefers_context_failure_detail(self):
        """When HTTP never ready but logs show context fail, DETAIL uses that."""
        dead_ctx = "Failed startup of context Rhythmyx\n"
        with unittest.mock.patch.object(pdc, "_curl_status") as mock_curl, \
             unittest.mock.patch.object(pdc, "_docker_health") as mock_health, \
             unittest.mock.patch.object(pdc, "_docker_logs_tail") as mock_logs, \
             unittest.mock.patch.object(pdc.time, "sleep"):
            mock_curl.return_value = 0
            mock_health.return_value = "unhealthy"
            # max_checks=1 (5//5): one in-loop scan (empty) + one final scan (fail).
            mock_logs.side_effect = ["", dead_ctx]
            import io
            from contextlib import redirect_stdout
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc.main([
                    "--repo-root", str(self.repo_root),
                    "qa-health",
                    "--timeout-seconds", "5",
                    "--interval-seconds", "5",
                ])
            out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("rhythmyx_context_failed", out)
        self.assertIn("Failed startup of context", out)
        self.assertIn("HEALTH:unhealthy", out)

    def test_qa_health_http_ok_but_health_starting_not_ready(self):
        """#2537: HTTP ready alone is insufficient until Health.Status=healthy."""
        with unittest.mock.patch.object(pdc, "_curl_status") as mock_curl, \
             unittest.mock.patch.object(pdc, "_docker_health") as mock_health, \
             unittest.mock.patch.object(pdc, "_docker_logs_tail") as mock_logs, \
             unittest.mock.patch.object(pdc.time, "sleep"):
            mock_curl.return_value = 200
            mock_health.return_value = "starting"
            mock_logs.return_value = "INFO [Server] Started @7879ms\n"
            import io
            from contextlib import redirect_stdout
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc.main([
                    "--repo-root", str(self.repo_root),
                    "qa-health",
                    "--timeout-seconds", "5",
                    "--interval-seconds", "5",
                ])
            out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("RESULT:FAIL STEP:qa-health", out)
        self.assertIn("timeout", out)
        self.assertIn("health=starting", out)
        mock_health.assert_called_with(pdc.QA_CMS_CONTAINER)

    def test_qa_health_surfaces_health_none(self):
        """#2537: HEALTH:none when container has no Health block."""
        with unittest.mock.patch.object(pdc, "_curl_status") as mock_curl, \
             unittest.mock.patch.object(pdc, "_docker_health") as mock_health, \
             unittest.mock.patch.object(pdc, "_docker_logs_tail") as mock_logs, \
             unittest.mock.patch.object(pdc.time, "sleep"):
            mock_curl.return_value = 200
            mock_health.return_value = "none"
            mock_logs.return_value = "INFO [Server] Started\n"
            import io
            from contextlib import redirect_stdout
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = pdc.main([
                    "--repo-root", str(self.repo_root),
                    "qa-health",
                    "--timeout-seconds", "5",
                    "--interval-seconds", "5",
                ])
            out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("health=none", out)


class TestQaDownRealMode(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))

    def test_qa_down_invokes_docker_rm(self):
        captured = []

        def fake_run(argv, *args, **kwargs):
            captured.append(list(argv))
            return subprocess.CompletedProcess(
                args=argv, returncode=0, stdout="", stderr=""
            )

        import io
        from contextlib import redirect_stdout
        buf = io.StringIO()
        with unittest.mock.patch.object(pdc.subprocess, "run", side_effect=fake_run):
            with redirect_stdout(buf):
                rc = pdc.main([
                    "--repo-root", str(self.repo_root),
                    "qa-down",
                ])
        out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-down", out)
        self.assertTrue(
            any(
                a[:3] == ["docker", "rm", "-f"] and pdc.QA_CMS_CONTAINER in a
                for a in captured
            ),
            msg=f"expected docker rm -f {pdc.QA_CMS_CONTAINER} in {captured!r}",
        )


class TestQaWithDts(unittest.TestCase):
    """Slice 2 of #6237 (spec 2402-qa-dts-publish): ``--with-dts`` bring-up.

    ``qa-up --with-dts`` brings up a Tomcat DTS cell beside CMS,
    ``qa-health`` dual-gates Jetty + Tomcat, ``qa-down`` removes both.
    The default (flag absent) path must stay byte-identical.
    """

    def setUp(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        matrix = self.repo_root / "docker" / "scripts" / "matrix-install-smoke.py"
        matrix.write_text("# stub\n", encoding="utf-8")
        self.runner = _CliRunner(self.repo_root)
        # Do not docker-exec a live cell from unit tests (#2556 log scan).
        self._slog = unittest.mock.patch.object(
            pdc, "_docker_read_server_log", return_value=""
        )
        self._slog.start()
        self.addCleanup(self._slog.stop)

    def test_qa_up_default_banner_has_no_dts_contract(self):
        """AC5 (first half): default qa-up output unchanged by slice 2."""
        rc, out = self.runner.run(["qa-up", "--timeout-seconds", "60"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-up", out)
        self.assertIn("TEST_CMS_URL=", out)
        self.assertNotIn("STEP:qa-up-dts", out)
        self.assertNotIn("QA_DTS_HOST_PORT=", out)
        self.assertNotIn("DTS_URL=", out)
        self.assertNotIn("PUBLISHED_SITE_URL=", out)
        self.assertNotIn("PUBLISHED_CATEGORY_URL=", out)
        self.assertNotIn("DTS_LOGS=", out)
        self.assertNotIn("DTS_LOG_FILES=", out)

    def test_qa_up_with_dts_dry_run_banner(self):
        rc, out = self.runner.run(
            ["qa-up", "--with-dts", "--timeout-seconds", "60"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-up", out)
        self.assertIn("RESULT:OK STEP:qa-up-dts", out)
        self.assertRegex(out, r"QA_DTS_HOST_PORT=\d+")
        self.assertRegex(out, r"DTS_URL=http://127\.0\.0\.1:\d+")
        self.assertRegex(out, r"PUBLISHED_SITE_URL=http://127\.0\.0\.1:\d+")
        self.assertRegex(
            out, r"PUBLISHED_CATEGORY_URL=http://127\.0\.0\.1:\d+/"
        )
        self.assertRegex(
            out,
            r"DTS_LOGS=docker exec perc-matrix-dts-h2 ls "
            r"/opt/Percussion/Deployment/Server/logs",
        )
        self.assertIn(
            "DTS_LOG_FILES=comments.log feeds.log forms.log "
            "membership.log metadata.log polls.log",
            out,
        )

    def test_qa_matrix_up_argv_product_dts(self):
        argv = pdc._qa_matrix_up_argv(
            self.repo_root,
            probe_timeout=120,
            skip_image_build=False,
            dry_run=True,
            product="dts",
            db="h2",
        )
        self.assertIn("--product", argv)
        self.assertIn("dts", argv)
        self.assertIn("--db", argv)
        self.assertIn("h2", argv)
        self.assertIn("--keep", argv)
        self.assertNotIn("cms", argv)

    def test_qa_matrix_up_argv_defaults_to_cms(self):
        argv = pdc._qa_matrix_up_argv(
            self.repo_root,
            probe_timeout=120,
            skip_image_build=False,
            dry_run=True,
        )
        self.assertIn("cms", argv)
        self.assertNotIn("dts", argv)

    def test_resolve_qa_dts_host_port_prefers_dts_host_port_env(self):
        os.environ["DTS_HOST_PORT"] = "18081"
        os.environ["DTS_PORT"] = "18082"
        self.assertEqual(pdc.resolve_qa_dts_host_port(), 18081)

    def test_resolve_qa_dts_host_port_falls_back_to_dts_port(self):
        os.environ["DTS_PORT"] = "18082"
        self.assertEqual(pdc.resolve_qa_dts_host_port(), 18082)

    def test_ensure_qa_dts_host_port_pins_discovery_env(self):
        port = pdc.ensure_qa_dts_host_port()
        self.assertEqual(os.environ.get("DTS_HOST_PORT"), str(port))
        self.assertGreater(port, 0)

    def test_qa_dts_probe_url_is_tomcat_root(self):
        self.assertEqual(
            pdc.qa_dts_probe_url(9983), "http://127.0.0.1:9983/"
        )
        self.assertEqual(
            pdc.qa_dts_base_url(9983), "http://127.0.0.1:9983"
        )

    def test_qa_dts_constants_align_with_matrix(self):
        self.assertEqual(pdc.QA_DTS_CONTAINER, "perc-matrix-dts-h2")
        self.assertEqual(pdc.PREFERRED_QA_DTS_HOST_PORT, 9983)
        self.assertEqual(pdc.QA_DTS_CONTAINER_PORT, 9980)

    def test_docker_read_server_log_uses_posix_container_paths(self):
        """#6779 — server-log tail script targets POSIX in-cell paths (Linux cell FS)."""
        captured = {}

        class _Completed:
            stdout = ""
            stderr = ""

        def _fake_run(argv, **kwargs):
            captured["argv"] = argv
            return _Completed()

        # setUp stubs _docker_read_server_log (no live docker-exec); lift it here
        # so this test exercises the real builder with a stubbed subprocess.
        self._slog.stop()
        try:
            with unittest.mock.patch.object(pdc.subprocess, "run", _fake_run):
                pdc._docker_read_server_log("c1", install_root="/opt/Percussion/")
        finally:
            self._slog.start()
        script = captured["argv"][-1]
        self.assertIn("/opt/Percussion/jetty/base/logs/server.log", script)
        self.assertIn('"/opt/Percussion/jetty/base/logs"/*jetty*.log', script)
        self.assertNotIn("\\", script)

    def test_parse_qa_up_log_dts_host_port(self):
        text = "QA_CMS_HOST_PORT=9993\nQA_DTS_HOST_PORT=9983\n"
        self.assertEqual(pdc.parse_qa_up_log_dts_host_port(text), 9983)
        # CMS resolver stays on the CMS publish port for a combined log.
        self.assertEqual(pdc.parse_qa_up_log_host_port(text), 9993)

    def test_qa_health_dry_run_default_has_no_dts(self):
        rc, out = self.runner.run(["qa-health", "--timeout-seconds", "30"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-health", out)
        self.assertNotIn("DTS_HTTP", out)
        self.assertNotIn("DTS_URL", out)

    def test_qa_health_with_dts_dry_run(self):
        rc, out = self.runner.run(
            ["qa-health", "--with-dts", "--timeout-seconds", "30"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-health", out)
        self.assertIn("DTS_HTTP:200", out)
        self.assertRegex(out, r"DTS_URL:http://127\.0\.0\.1:\d+/")

    def _live_health_mocks(self, *, dts_present, cms_code=200, dts_code=200):
        """Patch docker/log probes for hermetic live qa-health runs."""
        os.environ["QA_CMS_HOST_PORT"] = "19993"
        os.environ["DTS_HOST_PORT"] = "19983"

        def fake_curl(url, timeout=5.0):
            return dts_code if url == pdc.qa_dts_probe_url(19983) else cms_code

        patches = [
            unittest.mock.patch.object(
                pdc, "_docker_container_present", return_value=dts_present
            ),
            unittest.mock.patch.object(pdc, "_curl_status", side_effect=fake_curl),
            unittest.mock.patch.object(pdc, "_docker_health", return_value="healthy"),
            # Apache leg (#7323): hermetic runs stub the vhost probe so no
            # real HTTP leaves the test (auto-detect sees the mocked
            # container as the sidecar too).
            unittest.mock.patch.object(
                pdc, "_qa_health_probe_apache", return_value=(200, 200, 200, True)
            ),
            # OpenLDAP leg (#9026): default cells have no sidecar; stub the
            # probe so auto-detect cannot call real docker in unit tests.
            unittest.mock.patch.object(
                pdc, "_qa_health_probe_openldap", return_value=True
            ),
            unittest.mock.patch.object(
                pdc, "_docker_logs_tail",
                return_value="INFO [Server] Started @7879ms\n",
            ),
            unittest.mock.patch.object(pdc, "published_qa_cms_host_port", return_value=None),
            unittest.mock.patch.object(pdc, "published_qa_dts_host_port", return_value=None),
            unittest.mock.patch.object(pdc.time, "sleep"),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)

    def _run_live_health(self, extra):
        import io
        from contextlib import redirect_stdout
        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = pdc.main(
                ["--repo-root", str(self.repo_root), "qa-health",
                 "--timeout-seconds", "10", "--interval-seconds", "10",
                 *extra]
            )
        return rc, buf.getvalue()

    def test_qa_health_with_dts_missing_cell_fails_fast(self):
        curl = unittest.mock.Mock(return_value=200)
        with unittest.mock.patch.object(
            pdc, "_docker_container_present", return_value=False
        ), unittest.mock.patch.object(
            pdc, "_curl_status", curl
        ), unittest.mock.patch.object(
            pdc.time, "sleep"
        ):
            rc, out = self._run_live_health(["--with-dts"])
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("RESULT:FAIL STEP:qa-health", out)
        self.assertIn("DETAIL:dts_container_missing", out)
        curl.assert_not_called()

    def test_qa_health_dual_gate_success(self):
        self._live_health_mocks(dts_present=True)
        rc, out = self._run_live_health(["--with-dts"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-health", out)
        self.assertIn("HTTP:200", out)
        self.assertIn("DTS_HTTP:200", out)
        self.assertIn("DTS_URL:http://127.0.0.1:19983/", out)

    def test_qa_health_auto_detect_gates_running_dts(self):
        """Plain qa-health still gates a running DTS cell (no flag)."""
        self._live_health_mocks(dts_present=True, dts_code=0)
        rc, out = self._run_live_health([])
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("DTS_HTTP:0", out)
        self.assertIn("DTS_URL:http://127.0.0.1:19983/", out)

    def test_qa_health_dts_down_blocks_with_dts_flag(self):
        self._live_health_mocks(dts_present=True, dts_code=0)
        rc, out = self._run_live_health(["--with-dts"])
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("DTS_HTTP:0", out)

    def test_qa_health_no_dts_cell_no_flag_is_cms_only(self):
        self._live_health_mocks(dts_present=False)
        rc, out = self._run_live_health([])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-health", out)
        self.assertNotIn("DTS_HTTP", out)

    def test_qa_down_default_also_removes_dts(self):
        captured = []

        def fake_run(argv, *args, **kwargs):
            captured.append(list(argv))
            return subprocess.CompletedProcess(
                args=argv, returncode=0, stdout="", stderr=""
            )

        import io
        from contextlib import redirect_stdout
        buf = io.StringIO()
        with unittest.mock.patch.object(pdc.subprocess, "run", side_effect=fake_run):
            with redirect_stdout(buf):
                rc = pdc.main(["--repo-root", str(self.repo_root), "qa-down"])
        out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-down", out)
        self.assertIn("RESULT:OK STEP:qa-down-dts", out)
        argv_strs = [" ".join(a) for a in captured]
        self.assertTrue(
            any(pdc.QA_CMS_CONTAINER in a for a in argv_strs),
            msg=f"expected CMS rm in {captured!r}",
        )
        self.assertTrue(
            any(pdc.QA_DTS_CONTAINER in a for a in argv_strs),
            msg=f"expected DTS rm in {captured!r}",
        )

    def test_qa_down_custom_container_skips_dts(self):
        captured = []

        def fake_run(argv, *args, **kwargs):
            captured.append(list(argv))
            return subprocess.CompletedProcess(
                args=argv, returncode=0, stdout="", stderr=""
            )

        import io
        from contextlib import redirect_stdout
        buf = io.StringIO()
        with unittest.mock.patch.object(pdc.subprocess, "run", side_effect=fake_run):
            with redirect_stdout(buf):
                rc = pdc.main(
                    ["--repo-root", str(self.repo_root),
                     "qa-down", "--container", "some-other-cell"]
                )
        out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-down", out)
        self.assertNotIn("STEP:qa-down-dts", out)

    def test_qa_down_dry_run_default_includes_dts_step(self):
        rc, out = self.runner.run(["qa-down"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-down", out)
        self.assertIn("RESULT:OK STEP:qa-down-dts", out)
        self.assertIn(f"QA_CONTAINER:{pdc.QA_DTS_CONTAINER}", out)

    def test_qa_rebuild_chain_then_qa_up_forwards_with_dts(self):
        _clear_port_env()
        rc, out = self.runner.run(
            ["qa-rebuild-chain", "--skip-tests", "--then-qa-up",
             "--skip-webui-deploy", "--with-dts"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-up", out)
        self.assertIn("RESULT:OK STEP:qa-up-dts", out)
        self.assertIn("DTS_URL=", out)
        self.assertIn("PUBLISHED_SITE_URL=", out)
        self.assertIn("PUBLISHED_CATEGORY_URL=", out)


class TestQaPublishFixture(unittest.TestCase):
    """Slice 3 (#6243): fixture publish into the in-cell DTS Tomcat."""

    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        matrix = self.repo_root / "docker" / "scripts" / "matrix-install-smoke.py"
        matrix.write_text("# stub\n", encoding="utf-8")
        self.runner = _CliRunner(self.repo_root)
        self._slog = unittest.mock.patch.object(
            pdc, "_docker_read_server_log", return_value=""
        )
        self._slog.start()
        self.addCleanup(self._slog.stop)
        _clear_port_env()
        self.addCleanup(_clear_port_env)

    def test_dry_run_prints_repointed_contract(self):
        os.environ["DTS_HOST_PORT"] = "19983"
        rc, out = self.runner.run(["qa-publish-fixture"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-publish-fixture", out)
        self.assertIn(
            "PUBLISHED_SITE_URL=http://127.0.0.1:19983", out
        )
        self.assertIn(
            "PUBLISHED_CATEGORY_URL=http://127.0.0.1:19983/category.html",
            out,
        )

    def test_dry_run_default_banner_placeholder_unchanged(self):
        """AC5: qa-up placeholder still the DTS origin root (slice 3)."""
        os.environ["DTS_HOST_PORT"] = "19983"
        rc, out = self.runner.run(["qa-publish-fixture"])
        self.assertEqual(rc, pdc.EXIT_OK)
        # The publish command repoints; the qa-up banner keeps its root
        # placeholder (asserted by test_qa_up_with_dts_dry_run_banner).
        self.assertNotIn("PUBLISHED_CATEGORY_URL=http://127.0.0.1:19983/\n", out)

    def test_missing_dts_cell_fails_fast(self):
        import io
        from contextlib import redirect_stdout
        buf = io.StringIO()
        with unittest.mock.patch.object(
            pdc, "_docker_container_present", return_value=False
        ):
            with redirect_stdout(buf):
                rc = pdc.main(
                    ["--repo-root", str(self.repo_root),
                     "qa-publish-fixture",
                     "--dts-url", "http://127.0.0.1:19983",
                     "--timeout-seconds", "10"]
                )
        out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("RESULT:FAIL STEP:qa-publish-fixture", out)
        self.assertIn("DETAIL:dts_container_missing", out)

    def test_live_deploy_copies_tree_and_verifies_contract(self):
        import io
        from contextlib import redirect_stdout
        # Pre-seed the CMS pull dir (mocked docker cp is a no-op).
        staging = self.repo_root / "tmp" / "qa-fixture-published"
        pull_web = staging / ".cms-pull" / "web_resources"
        import qa_publish_fixture as qpf

        for asset in qpf.REQUIRED_PUBLISHED_ASSETS:
            target = pull_web / Path(*asset.split("/")).relative_to(
                qpf.CMS_WEB_RESOURCES_DIR
            )
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text("/* bytes */", encoding="utf-8")
        captured = []

        def fake_run(argv, *args, **kwargs):
            captured.append(list(argv))
            return subprocess.CompletedProcess(
                args=argv, returncode=0, stdout="", stderr=""
            )

        def fake_curl(url, timeout=5.0):
            return 404 if "dynatree" in url else 200

        buf = io.StringIO()
        with unittest.mock.patch.object(
            pdc, "_docker_container_present", return_value=True
        ), unittest.mock.patch.object(
            pdc.subprocess, "run", side_effect=fake_run
        ), unittest.mock.patch.object(
            pdc, "_curl_status", side_effect=fake_curl
        ), unittest.mock.patch.object(
            pdc.time, "sleep"
        ):
            with redirect_stdout(buf):
                rc = pdc.main(
                    ["--repo-root", str(self.repo_root),
                     "qa-publish-fixture",
                     "--dts-url", "http://127.0.0.1:19983",
                     "--timeout-seconds", "10"]
                )
        out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-publish-fixture", out)
        self.assertIn(
            "PUBLISHED_CATEGORY_URL=http://127.0.0.1:19983/category.html",
            out,
        )
        argv_strs = [" ".join(a) for a in captured]
        self.assertTrue(
            any("mkdir" in a and "ROOT" in a for a in argv_strs),
            msg=f"expected ROOT mkdir in {captured!r}",
        )
        self.assertTrue(
            any(a[:2] == ["docker", "cp"] for a in captured),
            msg=f"expected docker cp in {captured!r}",
        )
        self.assertTrue((staging / "site" / "category.html").is_file())

    def test_widget_page_404_fails_verify(self):
        """US2 (#6240): an unpublished widget page fails the publish step."""
        import io
        from contextlib import redirect_stdout
        staging = self.repo_root / "tmp" / "qa-fixture-published"
        pull_web = staging / ".cms-pull" / "web_resources"
        import qa_publish_fixture as qpf

        for asset in qpf.REQUIRED_PUBLISHED_ASSETS:
            target = pull_web / Path(*asset.split("/")).relative_to(
                qpf.CMS_WEB_RESOURCES_DIR
            )
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text("/* bytes */", encoding="utf-8")

        def fake_run(argv, *args, **kwargs):
            return subprocess.CompletedProcess(
                args=argv, returncode=0, stdout="", stderr=""
            )

        def fake_curl(url, timeout=5.0):
            if "dynatree" in url:
                return 404
            if "/widgets/" in url:
                return 404
            return 200

        buf = io.StringIO()
        with unittest.mock.patch.object(
            pdc, "_docker_container_present", return_value=True
        ), unittest.mock.patch.object(
            pdc.subprocess, "run", side_effect=fake_run
        ), unittest.mock.patch.object(
            pdc, "_curl_status", side_effect=fake_curl
        ), unittest.mock.patch.object(
            pdc.time, "sleep"
        ):
            with redirect_stdout(buf):
                rc = pdc.main(
                    ["--repo-root", str(self.repo_root),
                     "qa-publish-fixture",
                     "--dts-url", "http://127.0.0.1:19983",
                     "--timeout-seconds", "10"]
                )
        out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("RESULT:FAIL STEP:qa-publish-fixture", out)
        self.assertIn("DETAIL:fixture_http_verify_failed", out)
        self.assertIn("/widgets/percArchiveList.html", out)


class TestQaSeedWidgetFixtures(unittest.TestCase):
    """Slice 8 (#6341): dry-run plan + missing-cell fail fast."""

    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        matrix = self.repo_root / "docker" / "scripts" / "matrix-install-smoke.py"
        matrix.write_text("# stub\n", encoding="utf-8")
        self.runner = _CliRunner(self.repo_root)
        _clear_port_env()
        self.addCleanup(_clear_port_env)

    def test_dry_run_prints_plan(self):
        os.environ["DTS_HOST_PORT"] = "19983"
        rc, out = self.runner.run(["qa-seed-widget-fixtures"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-seed-widget-fixtures", out)
        self.assertIn("DRYRUN:1", out)
        self.assertIn("feed=qacell/qasurface-fixture", out)
        self.assertNotIn("qacell-delivery-dev-only", out)

    def test_missing_dts_cell_fails_fast(self):
        import io
        from contextlib import redirect_stdout
        buf = io.StringIO()
        with unittest.mock.patch.object(
            pdc, "_docker_container_present", return_value=False
        ):
            with redirect_stdout(buf):
                rc = pdc.main(
                    ["--repo-root", str(self.repo_root),
                     "qa-seed-widget-fixtures",
                     "--dts-url", "http://127.0.0.1:19983",
                     "--timeout-seconds", "10"]
                )
        out = buf.getvalue()
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("RESULT:FAIL STEP:qa-seed-widget-fixtures", out)
        self.assertIn("DETAIL:dts_container_missing", out)


class TestMain(unittest.TestCase):
    def test_main_help(self):
        with self.assertRaises(SystemExit) as cm:
            pdc.main(["--help"])
        self.assertEqual(cm.exception.code, 0)

class TestFreeportAndUrlWiring(unittest.TestCase):
    """#2001 — freeport allocator + env override + verify/QA URL wiring."""

    def setUp(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)

    def test_find_free_port_returns_bindable_int(self):
        port = pdc.find_free_port()
        self.assertIsInstance(port, int)
        self.assertGreater(port, 0)
        self.assertLess(port, 65536)
        # Port was released after allocation; may or may not still be free
        # (TOCTOU), but a second allocation must also succeed.
        port2 = pdc.find_free_port()
        self.assertIsInstance(port2, int)
        self.assertGreater(port2, 0)

    def test_is_port_free_true_for_ephemeral(self):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.bind(("127.0.0.1", 0))
            occupied = int(sock.getsockname()[1])
            self.assertFalse(pdc.is_port_free(occupied))
        # After close, preferred high-ish ephemeral range should often be free;
        # use a second bind-0 allocation and release to prove True path.
        free = pdc.find_free_port()
        self.assertTrue(pdc.is_port_free(free))

    def test_resolve_host_port_env_override(self):
        os.environ["QA_CMS_HOST_PORT"] = "18001"
        self.assertEqual(pdc.resolve_host_port("QA_CMS_HOST_PORT", preferred=9993), 18001)

    def test_resolve_host_port_invalid_env_raises(self):
        os.environ["CMS_PORT"] = "not-a-port"
        with self.assertRaises(ValueError):
            pdc.resolve_host_port("CMS_PORT", preferred=9992)

    def test_resolve_host_port_preferred_when_free(self):
        # Use find_free_port as preferred so we know it is free after release.
        preferred = pdc.find_free_port()
        self.assertEqual(
            pdc.resolve_host_port(preferred=preferred),
            preferred,
        )

    def test_resolve_host_port_falls_back_when_preferred_taken(self):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.bind(("127.0.0.1", 0))
            taken = int(sock.getsockname()[1])
            resolved = pdc.resolve_host_port(preferred=taken)
            self.assertNotEqual(resolved, taken)
            self.assertGreater(resolved, 0)

    def test_verify_urls_from_cms_dts_port_env(self):
        os.environ["CMS_PORT"] = "19111"
        os.environ["DTS_PORT"] = "19112"
        self.assertEqual(
            pdc.resolve_verify_cms_url(),
            "http://localhost:19111/Rhythmyx/rest/folders/by-path/Assets",
        )
        self.assertEqual(
            pdc.resolve_verify_dts_url(),
            "http://localhost:19112/",
        )

    def test_verify_urls_full_env_override(self):
        os.environ["VERIFY_CMS_URL"] = "http://example.test:1/cms"
        os.environ["VERIFY_DTS_URL"] = "http://example.test:2/dts"
        self.assertEqual(pdc.resolve_verify_cms_url(), "http://example.test:1/cms")
        self.assertEqual(pdc.resolve_verify_dts_url(), "http://example.test:2/dts")

    def test_qa_url_helpers_wire_port(self):
        self.assertEqual(pdc.qa_cms_base_url(12345), "http://127.0.0.1:12345")
        # #2482 — default probe path is the matrix-recommended primary
        # (``/Rhythmyx/rest/mimetypes`` — Spring-managed ``ping()``).
        self.assertEqual(
            pdc.qa_cms_probe_url(12345),
            "http://127.0.0.1:12345/Rhythmyx/rest/mimetypes",
        )

    def test_qa_probe_url_env_override(self):
        """#2482 — RHYTHMYX_HEALTH_PATH env override wins over default."""
        # Default (setUp cleared the env, so the module default applies):
        self.assertTrue(
            pdc.qa_cms_probe_url(12345).endswith("/Rhythmyx/rest/mimetypes")
        )
        os.environ[pdc.QA_CMS_PROBE_PATH_ENV] = "/Rhythmyx/rest/health"
        try:
            self.assertEqual(
                pdc.qa_cms_probe_url(12345),
                "http://127.0.0.1:12345/Rhythmyx/rest/health",
            )
        finally:
            os.environ.pop(pdc.QA_CMS_PROBE_PATH_ENV, None)
        # Back to default after the env is cleared.
        self.assertTrue(
            pdc.qa_cms_probe_url(12345).endswith("/Rhythmyx/rest/mimetypes")
        )

    def test_qa_probe_url_env_override_blank_falls_back_to_default(self):
        """#2482 — an empty env value falls back to the default path."""
        os.environ[pdc.QA_CMS_PROBE_PATH_ENV] = "   "
        try:
            self.assertTrue(
                pdc.qa_cms_probe_url(12345).endswith("/Rhythmyx/rest/mimetypes")
            )
        finally:
            os.environ.pop(pdc.QA_CMS_PROBE_PATH_ENV, None)

    def test_parse_docker_port_host_port_ipv4_and_ipv6(self):
        """#4597 — docker port text yields the published host TCP port."""
        self.assertEqual(
            pdc.parse_docker_port_host_port("9992/tcp -> 0.0.0.0:46239\n"),
            46239,
        )
        self.assertEqual(
            pdc.parse_docker_port_host_port("9992/tcp -> [::]:46239\n"),
            46239,
        )
        self.assertIsNone(pdc.parse_docker_port_host_port(""))
        self.assertIsNone(pdc.parse_docker_port_host_port("9992/udp -> 0.0.0.0:1\n"))

    def test_parse_qa_up_log_host_port(self):
        text = (
            "host publish 46239\n"
            "QA_CMS_HOST_PORT=46239\n"
            "probe http://127.0.0.1:46239/Rhythmyx/login\n"
        )
        self.assertEqual(pdc.parse_qa_up_log_host_port(text), 46239)

    def test_resolve_qa_health_prefers_docker_over_preferred(self):
        """qa-health must not re-resolve preferred :9993 when the cell is elsewhere."""
        repo = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: __import__("shutil").rmtree(repo, ignore_errors=True))
        with unittest.mock.patch.object(
            pdc, "published_qa_cms_host_port", return_value=46239
        ):
            port, source = pdc.resolve_qa_health_host_port(repo)
        self.assertEqual(port, 46239)
        self.assertEqual(source, "docker")

    def test_resolve_qa_health_env_wins_over_docker(self):
        os.environ["QA_CMS_HOST_PORT"] = "18001"
        repo = Path(".")
        with unittest.mock.patch.object(
            pdc, "published_qa_cms_host_port", return_value=46239
        ):
            port, source = pdc.resolve_qa_health_host_port(repo)
        self.assertEqual(port, 18001)
        self.assertEqual(source, "env")

    def test_resolve_qa_health_uses_qa_up_log_when_no_docker(self):
        td = tempfile.TemporaryDirectory()
        self.addCleanup(td.cleanup)
        repo = Path(td.name)
        log_dir = repo / "docker" / "logs"
        log_dir.mkdir(parents=True)
        (log_dir / "qa-up-20260919-013659.log").write_text(
            "host publish 46239\nQA_CMS_HOST_PORT=46239\n",
            encoding="utf-8",
        )
        with unittest.mock.patch.object(
            pdc, "published_qa_cms_host_port", return_value=None
        ):
            port, source = pdc.resolve_qa_health_host_port(repo)
        self.assertEqual(port, 46239)
        self.assertEqual(source, "qa-up-log")

    def test_ensure_qa_cms_host_port_pins_env(self):
        os.environ["QA_CMS_HOST_PORT"] = "17777"
        port = pdc.ensure_qa_cms_host_port()
        self.assertEqual(port, 17777)
        self.assertEqual(os.environ["QA_CMS_HOST_PORT"], "17777")
        self.assertEqual(os.environ["CMS_HOST_PORT"], "17777")

    def test_ensure_compose_host_ports_pins_env(self):
        os.environ["CMS_PORT"] = "18881"
        os.environ["DTS_PORT"] = "18882"
        cms, dts = pdc.ensure_compose_host_ports()
        self.assertEqual((cms, dts), (18881, 18882))
        self.assertEqual(os.environ["CMS_PORT"], "18881")
        self.assertEqual(os.environ["DTS_PORT"], "18882")
        # #2004 — CMS/DTS ensure also pins compose DB host publishes.
        self.assertIn("MYSQL_PORT", os.environ)
        self.assertIn("POSTGRES_PORT", os.environ)
        self.assertIn("MSSQL_PORT", os.environ)
        self.assertGreater(int(os.environ["MYSQL_PORT"]), 0)

    def test_ensure_compose_db_host_ports_env_override(self):
        os.environ["MYSQL_PORT"] = "13306"
        os.environ["POSTGRES_PORT"] = "15433"
        os.environ["MSSQL_PORT"] = "11433"
        resolved = pdc.ensure_compose_db_host_ports()
        self.assertEqual(
            resolved,
            {
                "MYSQL_PORT": 13306,
                "POSTGRES_PORT": 15433,
                "MSSQL_PORT": 11433,
            },
        )
        self.assertEqual(os.environ["MYSQL_PORT"], "13306")

    def test_ensure_compose_db_host_ports_freeport_when_taken(self):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.bind(("127.0.0.1", 0))
            taken = int(sock.getsockname()[1])
            # Prefer a held port for MYSQL only via temporary preferred constant.
            original = pdc.PREFERRED_MYSQL_HOST_PORT
            pdc.PREFERRED_MYSQL_HOST_PORT = taken
            self.addCleanup(
                lambda: setattr(pdc, "PREFERRED_MYSQL_HOST_PORT", original)
            )
            resolved = pdc.ensure_compose_db_host_ports()
            self.assertNotEqual(resolved["MYSQL_PORT"], taken)
            self.assertEqual(os.environ["MYSQL_PORT"], str(resolved["MYSQL_PORT"]))

    def test_qa_up_dry_run_honors_env_port(self):
        os.environ["QA_CMS_HOST_PORT"] = "16666"
        td = tempfile.TemporaryDirectory()
        self.addCleanup(td.cleanup)
        repo = _stub_repo_root(Path(td.name))
        matrix = repo / "docker" / "scripts" / "matrix-install-smoke.py"
        matrix.write_text("# stub\n", encoding="utf-8")
        runner = _CliRunner(repo)
        rc, out = runner.run(["qa-up", "--timeout-seconds", "60"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("QA_CMS_HOST_PORT=16666", out)
        self.assertIn("TEST_CMS_URL=http://127.0.0.1:16666", out)

    def test_up_dry_run_honors_cms_dts_env(self):
        os.environ["CMS_PORT"] = "15551"
        os.environ["DTS_PORT"] = "15552"
        td = tempfile.TemporaryDirectory()
        self.addCleanup(td.cleanup)
        repo = _stub_repo_root(Path(td.name))
        runner = _CliRunner(repo)
        rc, out = runner.run(["up"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("CMS_PORT=15551", out)
        self.assertIn("DTS_PORT=15552", out)
        self.assertIn(
            "VERIFY_CMS_URL=http://localhost:15551/Rhythmyx/rest/folders/by-path/Assets",
            out,
        )
        self.assertIn("VERIFY_DTS_URL=http://localhost:15552/", out)


class QaCellSuffixIsolationTests(unittest.TestCase):
    """Issue #6704: parallel shards isolate QA cells via --cell-suffix /
    PERC_QA_CELL_SUFFIX so one shard's qa-up can no longer rm -f another
    shard's in-flight cell."""

    def setUp(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        matrix = self.repo_root / "docker" / "scripts" / "matrix-install-smoke.py"
        matrix.write_text("# stub\n", encoding="utf-8")
        self.runner = _CliRunner(self.repo_root)

    def _qa_up_logs(self):
        return sorted((self.repo_root / "docker" / "logs").glob("qa-up*.log"))

    def _qa_down_logs(self):
        return sorted((self.repo_root / "docker" / "logs").glob("qa-down*.log"))

    def test_default_containers_are_legacy_fixed_names(self):
        self.assertEqual(pdc.qa_cms_container(), "perc-matrix-cms-h2")
        self.assertEqual(pdc.qa_dts_container(), "perc-matrix-dts-h2")
        self.assertEqual(pdc.QA_CMS_CONTAINER, "perc-matrix-cms-h2")
        self.assertEqual(pdc.QA_DTS_CONTAINER, "perc-matrix-dts-h2")

    def test_suffix_env_scopes_container_names(self):
        os.environ["PERC_QA_CELL_SUFFIX"] = "qa-a"
        self.assertEqual(pdc.qa_cms_container(), "perc-matrix-cms-h2-qa-a")
        self.assertEqual(pdc.qa_dts_container(), "perc-matrix-dts-h2-qa-a")

    def test_explicit_suffix_wins_over_env(self):
        os.environ["PERC_QA_CELL_SUFFIX"] = "from-env"
        self.assertEqual(pdc.qa_cms_container("flag"), "perc-matrix-cms-h2-flag")
        self.assertEqual(pdc.qa_dts_container("flag"), "perc-matrix-dts-h2-flag")

    def test_suffix_sanitizes_to_safe_docker_fragment(self):
        self.assertEqual(pdc.sanitize_cell_suffix(None), "")
        self.assertEqual(pdc.sanitize_cell_suffix(""), "")
        self.assertEqual(pdc.sanitize_cell_suffix("qa-a"), "qa-a")
        self.assertEqual(pdc.sanitize_cell_suffix("Qa A/x_7"), "qaax7")
        self.assertEqual(pdc.sanitize_cell_suffix("--qa--"), "qa")
        self.assertEqual(
            pdc.sanitize_cell_suffix("x" * 30), "x" * 24  # MAX_CELL_SUFFIX_LEN
        )

    def test_matrix_up_argv_has_no_cell_suffix_by_default(self):
        argv = pdc._qa_matrix_up_argv(
            self.repo_root,
            probe_timeout=120,
            skip_image_build=False,
            dry_run=True,
        )
        self.assertNotIn("--cell-suffix", argv)

    def test_matrix_up_argv_passes_cell_suffix_through(self):
        argv = pdc._qa_matrix_up_argv(
            self.repo_root,
            probe_timeout=120,
            skip_image_build=False,
            dry_run=True,
            cell_suffix="qa-a",
        )
        self.assertIn("--cell-suffix", argv)
        self.assertIn("qa-a", argv)

    def test_qa_up_dry_run_default_banner_keeps_fixed_name(self):
        rc, out = self.runner.run(["qa-up", "--timeout-seconds", "60"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("QA_CONTAINER:perc-matrix-cms-h2", out)
        for log in self._qa_up_logs():
            self.assertNotIn(
                "--cell-suffix", log.read_text(encoding="utf-8")
            )

    def test_qa_up_dry_run_flag_scopes_cell_and_matrix_argv(self):
        rc, out = self.runner.run(
            ["qa-up", "--cell-suffix", "qa-a", "--timeout-seconds", "60"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("QA_CONTAINER:perc-matrix-cms-h2-qa-a", out)
        logs = self._qa_up_logs()
        self.assertTrue(logs, "expected qa-up dry-run logs")
        self.assertTrue(
            any("--cell-suffix qa-a" in log.read_text(encoding="utf-8") for log in logs),
            "expected --cell-suffix passthrough in matrix dry-run argv",
        )

    def test_qa_up_dry_run_skip_preflight_reaches_matrix_argv(self):
        """One --skip-preflight covers outer + inner gates (#6857)."""
        rc, out = self.runner.run(
            ["qa-up", "--skip-preflight", "--timeout-seconds", "60"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        logs = self._qa_up_logs()
        self.assertTrue(logs, "expected qa-up dry-run logs")
        self.assertTrue(
            any("--skip-preflight" in log.read_text(encoding="utf-8") for log in logs),
            "expected --skip-preflight passthrough in matrix dry-run argv",
        )

    def test_qa_up_dry_run_skip_preflight_reaches_dts_argv(self):
        """The DTS cell argv honors the flag too (#6857)."""
        rc, out = self.runner.run(
            ["qa-up", "--with-dts", "--skip-preflight", "--timeout-seconds", "60"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        logs = self._qa_up_logs()
        self.assertTrue(logs, "expected qa-up dry-run logs")
        for log in logs:
            self.assertIn(
                "--skip-preflight", log.read_text(encoding="utf-8"),
                f"expected --skip-preflight in {log.name}",
            )

    def test_qa_up_dry_run_env_suffix_scopes_cell(self):
        os.environ["PERC_QA_CELL_SUFFIX"] = "qa-b"
        rc, out = self.runner.run(["qa-up", "--timeout-seconds", "60"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("QA_CONTAINER:perc-matrix-cms-h2-qa-b", out)

    def test_qa_down_dry_run_suffix_scopes_both_removals(self):
        rc, out = self.runner.run(
            ["qa-down", "--cell-suffix", "qa-a"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("QA_CONTAINER:perc-matrix-cms-h2-qa-a", out)
        self.assertIn("QA_CONTAINER:perc-matrix-dts-h2-qa-a", out)
        logs = self._qa_down_logs()
        self.assertTrue(logs, "expected qa-down dry-run logs")
        bodies = [log.read_text(encoding="utf-8") for log in logs]
        self.assertTrue(
            any("docker rm -f perc-matrix-cms-h2-qa-a" in b for b in bodies)
        )
        self.assertTrue(
            any("docker rm -f perc-matrix-dts-h2-qa-a" in b for b in bodies)
        )
        # The sibling-owned fixed names must not be touched by a suffixed run.
        for body in bodies:
            self.assertNotIn(
                "DRY-RUN: docker rm -f perc-matrix-cms-h2\n", body
            )
            self.assertNotIn(
                "DRY-RUN: docker rm -f perc-matrix-dts-h2\n", body
            )

    def test_qa_health_dry_run_suffix_probes_suffixed_cell(self):
        rc, out = self.runner.run(
            ["qa-health", "--cell-suffix", "qa-a", "--timeout-seconds", "30"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("CONTAINER:perc-matrix-cms-h2-qa-a", out)


class QaPublishFixtureDeployFallbackTest(unittest.TestCase):
    """#7185: a failed fixture-tree ``docker cp`` retries via tar pipe.

    ``_run_logged`` is stubbed (pull/mkdir OK, deploy ``docker cp``
    fails); the fallback ``subprocess.run`` is stubbed too. The staged
    tree is real (synthetic CMS publish tree), so the test proves the
    fallback would ship the verified fixture bytes.
    """

    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.root = Path(self.td.name)
        # ``_qa_publish_fixture_deploy`` stages from ``plan.pull_dir``
        # as the CMS install root: plant the publish tree there.
        pull = self.root / "pull"
        src = pull / "web_resources"
        import qa_publish_fixture as qpf

        self.qpf = qpf
        for asset in qpf.REQUIRED_PUBLISHED_ASSETS:
            rel = Path(*asset.split("/")).relative_to(qpf.CMS_WEB_RESOURCES_DIR)
            target = src / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(f"/* fixture bytes for {asset} */", encoding="utf-8")
        self.plan = argparse.Namespace(
            container="perc-matrix-dts-h2",
            cms_container="perc-matrix-cms-h2",
            site_url="http://127.0.0.1:9983",
            category_url="http://127.0.0.1:9983/category.html",
            site_dir=self.root / "site",
            pull_dir=pull,
            cms_install=str(pull),
            context_dest="/opt/DTS/Deployment/Server/webapps/ROOT",
            timeout=120,
        )
        self.log_dir = self.root / "logs"
        self.log_dir.mkdir()

    def _deploy(self, run_logged_side_effect, tar_returncode):
        calls = []

        def fake_run(argv, **kwargs):
            calls.append((list(argv), kwargs))
            return subprocess.CompletedProcess(
                args=argv, returncode=tar_returncode, stdout="", stderr="")

        with unittest.mock.patch.object(
            pdc, "_run_logged", side_effect=run_logged_side_effect
        ), unittest.mock.patch.object(pdc.subprocess, "run", side_effect=fake_run):
            rc = pdc._qa_publish_fixture_deploy(
                self.plan, log_dir=self.log_dir, repo_root=self.root)
        return rc, calls

    def _ok(self, label):
        return (pdc.EXIT_OK, self.log_dir / f"{label}.log")

    def test_deploy_cp_failure_falls_back_to_tar_pipe(self):
        import io as _io
        import tarfile as _tarfile

        rc, calls = self._deploy(
            [self._ok("pull"), self._ok("mkdir"), (pdc.EXIT_SUBPROCESS_FAILED, self.log_dir / "cp.log")],
            tar_returncode=0,
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertTrue(self.qpf.verify_fixture_tree(self.plan.site_dir) == [])
        tar_calls = [c for c in calls if c[0][:2] == ["docker", "exec"] and "tar" in c[0]]
        self.assertEqual(len(tar_calls), 1)
        argv, kwargs = tar_calls[0]
        self.assertEqual(
            argv,
            ["docker", "exec", "-i", "perc-matrix-dts-h2",
             "tar", "-xf", "-", "-C", "/opt/DTS/Deployment/Server/webapps/ROOT"],
        )
        payload = kwargs.get("input")
        self.assertTrue(payload, msg="tar fallback must pipe archive bytes via input=")
        with _tarfile.open(fileobj=_io.BytesIO(payload), mode="r") as tf:
            names = [m.name for m in tf.getmembers()]
        self.assertIn(self.qpf.FIXTURE_HOME_PAGE, names)

    def test_both_fail_reports_recreate(self):
        with unittest.mock.patch("builtins.print") as _print:
            rc, _calls = self._deploy(
                [self._ok("pull"), self._ok("mkdir"),
                 (pdc.EXIT_SUBPROCESS_FAILED, self.log_dir / "cp.log")],
                tar_returncode=1,
            )
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        printed = " ".join(str(c.args[0]) for c in _print.call_args_list)
        self.assertIn("qa-down", printed)
        self.assertIn("qa-up", printed)

    def test_deploy_cp_success_never_touches_tar(self):
        rc, calls = self._deploy(
            [self._ok("pull"), self._ok("mkdir"), self._ok("deploy")],
            tar_returncode=0,
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertFalse(any("tar" in argv for argv, _ in calls))


class TestQaWithApache(unittest.TestCase):
    """Issue #7323: ``qa-up --with-apache`` / health / down wiring."""

    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        self.runner = _CliRunner(self.repo_root)

    def test_qa_up_with_apache_dry_run_banner(self):
        _clear_port_env()
        rc, out = self.runner.run(
            ["qa-up", "--with-apache", "--timeout-seconds", "60"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        # Implied DTS leg stays on the banner.
        self.assertIn("DTS_URL=", out)
        # Apache leg lines.
        self.assertIn("QA_APACHE_HOSTNAME=qa-published.percussion.local", out)
        self.assertIn("APACHE_URL=http://127.0.0.1:", out)
        self.assertIn("APACHE_HTTPS_URL=https://127.0.0.1:", out)
        self.assertIn("APACHE_CA_PEM=", out)
        self.assertIn("rootCA.pem", out)
        self.assertIn("QA_DETAIL:qa-up-apache dry-run plan", out)

    def test_qa_up_default_dry_run_has_no_apache_lines(self):
        _clear_port_env()
        rc, out = self.runner.run(["qa-up", "--timeout-seconds", "60"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertNotIn("APACHE_URL=", out)
        self.assertNotIn("APACHE_HTTPS_URL=", out)
        self.assertNotIn("APACHE_HOSTNAME=", out)

    def test_qa_down_dry_run_includes_apache_step(self):
        rc, out = self.runner.run(["qa-down"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-down-apache", out)

    def test_qa_health_with_apache_dry_run(self):
        rc, out = self.runner.run(
            ["qa-health", "--with-apache", "--timeout-seconds", "30"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-health", out)

    def test_resolve_apache_flag_absent_fails_fast(self):
        ns = pdc.argparse.Namespace(
            dry_run=False,
            timeout_seconds=10,
            interval_seconds=10,
            url=None,
            with_dts=False,
            with_apache=True,
            cell_suffix=None,
            container=None,
        )
        ctx = pdc._qa_health_resolve_context(
            ns, (self.repo_root, self.repo_root, self.repo_root)
        )
        with unittest.mock.patch.object(
            pdc, "_docker_container_present", return_value=False
        ):
            import io
            from contextlib import redirect_stdout

            buf = io.StringIO()
            with redirect_stdout(buf):
                apache = pdc._qa_health_resolve_apache(ctx)
        self.assertIsNone(apache)
        self.assertIn("apache_container_missing", buf.getvalue())

    def test_probe_apache_absent_is_vacuously_ready(self):
        ns = pdc.argparse.Namespace(
            dry_run=False,
            timeout_seconds=10,
            interval_seconds=10,
            url=None,
            with_dts=False,
            with_apache=False,
            cell_suffix=None,
            container=None,
        )
        ctx = pdc._qa_health_resolve_context(
            ns, (self.repo_root, self.repo_root, self.repo_root)
        )
        with unittest.mock.patch.object(
            pdc, "_docker_container_present", return_value=False
        ):
            apache = pdc._qa_health_resolve_apache(ctx)
        self.assertIsNotNone(apache)
        assert apache is not None
        self.assertFalse(apache.expected)
        code = pdc._qa_health_probe_apache(apache)
        self.assertEqual(code, (0, 0, 0, True))

    def test_probe_apache_green_path(self):
        apache = pdc._QaHealthApache(
            expected=True,
            url="http://127.0.0.1:18080",
            https_url="https://127.0.0.1:18443",
            http_port=18080,
            https_port=18443,
            port_source="env",
            ca_pem="/certs/rootCA.pem",
            container="perc-matrix-apache-h2",
        )
        import qa_apache_cell as qac

        with tempfile.TemporaryDirectory() as tmp:
            ca = Path(tmp) / "rootCA.pem"
            ca.write_text("ca")
            apache = apache._replace(ca_pem=str(ca))
            with unittest.mock.patch.object(
                qac, "http_get_status_and_server",
                side_effect=[
                    (200, "Apache/2.4.71 (Unix)"),
                    (200, "Apache/2.4.71 (Unix)"),
                ],
            ), unittest.mock.patch.object(
                qac, "https_get_status_with_ca",
                return_value=(200, "Apache/2.4.71 (Unix)"),
            ):
                code = pdc._qa_health_probe_apache(apache)
        self.assertEqual(code, (200, 200, 200, True))

    def test_apache_service_parity_gates_mismatch(self):
        import qa_apache_cell as qac

        ctx = pdc._QaUpContext(
            repo_root=self.repo_root,
            log_dir=self.repo_root / "docker" / "logs",
            dry_run=False,
            probe_timeout=60,
            skip_image_build=True,
            skip_preflight=True,
            cell_suffix="",
            container="perc-matrix-cms-h2",
            dts_cell="perc-matrix-dts-h2",
            host_port=19993,
            apache_cell="perc-matrix-apache-h2",
        )
        with unittest.mock.patch.object(
            pdc, "resolve_qa_dts_health_host_port",
            return_value=(19983, "env"),
        ), unittest.mock.patch.object(
            qac, "http_get_status_and_server",
            side_effect=[(302, "x"), (302, "")],
        ):
            self.assertTrue(pdc._qa_up_apache_service_parity(ctx, 18080))
        with unittest.mock.patch.object(
            pdc, "resolve_qa_dts_health_host_port",
            return_value=(19983, "env"),
        ), unittest.mock.patch.object(
            qac, "http_get_status_and_server",
            side_effect=[(200, "x"), (404, "")],
        ):
            self.assertFalse(pdc._qa_up_apache_service_parity(ctx, 18080))

    def test_apache_fixture_plan_covers_deploy_reads(self):
        """The synthetic fixture plan must carry every attr the DTS-side
        deploy reads (regression: missing ``context_dest`` crashed the
        live ``qa-up --with-apache`` leg, #7323)."""
        ctx = pdc._QaUpContext(
            repo_root=self.repo_root,
            log_dir=self.repo_root / "docker" / "logs",
            dry_run=True,
            probe_timeout=60,
            skip_image_build=True,
            skip_preflight=True,
            cell_suffix="",
            container="perc-matrix-cms-h2",
            dts_cell="perc-matrix-dts-h2",
            host_port=19993,
            apache_cell="perc-matrix-apache-h2",
        )
        plan = pdc._qa_up_apache_fixture_plan(ctx)
        for attr in (
            "container", "cms_container", "site_url", "category_url",
            "site_dir", "pull_dir", "cms_install", "context_dest",
        ):
            self.assertTrue(
                hasattr(plan, attr), f"fixture plan missing {attr}"
            )
        self.assertIn("webapps/ROOT", str(plan.context_dest))

    def test_apache_fixture_staging_scoped_by_suffix(self):
        """Parallel shards must not share one staging tree (#7323)."""
        self.assertEqual(
            pdc._qa_fixture_staging_dir(self.repo_root),
            self.repo_root / "tmp" / "qa-fixture-published",
        )
        os.environ["PERC_QA_CELL_SUFFIX"] = "qa-a"
        try:
            self.assertEqual(
                pdc._qa_fixture_staging_dir(self.repo_root),
                self.repo_root / "tmp" / "qa-fixture-published-qa-a",
            )
        finally:
            _clear_port_env()


class TestQaWithOpenldap(unittest.TestCase):
    """Issue #9026: ``qa-up --with-openldap`` / health / down wiring."""

    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        self.repo_root = _stub_repo_root(Path(self.td.name))
        (self.repo_root / "docker" / "openldap").mkdir(parents=True)
        (
            self.repo_root / "docker" / "openldap" / "seed.ldif"
        ).write_text(
            "dn: ou=users,dc=percussion,dc=local\n", encoding="utf-8"
        )
        self.runner = _CliRunner(self.repo_root)

    def test_qa_up_with_openldap_dry_run_banner(self):
        rc, out = self.runner.run(
            ["qa-up", "--with-openldap", "--timeout-seconds", "60"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("QA_DETAIL:qa-up-openldap dry-run plan", out)
        self.assertRegex(out, r"QA_LDAP_HOST_PORT=\d+")
        self.assertRegex(out, r"LDAP_URL=ldap://127\.0\.0\.1:\d+")
        self.assertIn(
            "LDAP_CONTAINER_URL=ldap://perc-matrix-openldap-h2:389", out
        )
        self.assertIn("LDAP_CONTAINER:perc-matrix-openldap-h2", out)
        self.assertIn("LDAP_BASE_DN=dc=percussion,dc=local", out)
        self.assertIn("LDAP_ADMIN_DN=cn=admin,dc=percussion,dc=local", out)
        self.assertIn("LDAP_SEED_LDIF=docker/openldap/seed.ldif", out)
        # Independent of the DTS/Apache legs.
        self.assertNotIn("DTS_URL=", out)
        self.assertNotIn("APACHE_URL=", out)

    def test_qa_up_default_dry_run_has_no_ldap_lines(self):
        rc, out = self.runner.run(["qa-up", "--timeout-seconds", "60"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertNotIn("LDAP_URL=", out)
        self.assertNotIn("QA_LDAP_HOST_PORT=", out)
        self.assertNotIn("LDAP_CONTAINER:", out)

    def test_qa_ldap_configure_dry_run_banner(self):
        # Issue #9059: suffix-scoped CMS-cell LDAP wiring helper.
        rc, out = self.runner.run(["qa-ldap-configure"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("QA_DETAIL:qa-ldap-configure dry-run plan", out)
        self.assertIn("cms=perc-matrix-cms-h2", out)
        self.assertIn("ldap=perc-matrix-openldap-h2", out)
        self.assertIn("QA_LDAP_CMS_CONFIGURED=1", out)
        self.assertIn(
            "LDAP_CONTAINER_URL=ldap://perc-matrix-openldap-h2:389", out
        )
        self.assertIn("LDAP_DIRECTORY_SET=DirectorySet", out)
        self.assertIn("RESULT:OK STEP:qa-ldap-configure", out)
        self.assertNotIn("qa-ldap-admin-pass", out)

    def test_qa_ldap_configure_dry_run_suffix_scoped(self):
        rc, out = self.runner.run(
            ["qa-ldap-configure", "--cell-suffix", "9059"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("cms=perc-matrix-cms-h2-9059", out)
        self.assertIn("ldap=perc-matrix-openldap-h2-9059", out)
        self.assertIn(
            "LDAP_CONTAINER_URL=ldap://perc-matrix-openldap-h2-9059:389", out
        )

    def test_qa_down_dry_run_includes_openldap_step(self):
        rc, out = self.runner.run(["qa-down"])
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-down-openldap", out)

    def test_qa_health_with_openldap_dry_run(self):
        rc, out = self.runner.run(
            ["qa-health", "--with-openldap", "--timeout-seconds", "30"]
        )
        self.assertEqual(rc, pdc.EXIT_OK)
        self.assertIn("RESULT:OK STEP:qa-health", out)
        log_match = re.search(r"LOG:(\S+)", out)
        self.assertIsNotNone(log_match, out)
        log_text = Path(log_match.group(1)).read_text(encoding="utf-8")
        self.assertIn("openldap=required (--with-openldap)", log_text)
        self.assertIn(
            "openldap_container=perc-matrix-openldap-h2", log_text
        )

    def _health_ns(self, **overrides):
        base = dict(
            dry_run=False,
            timeout_seconds=10,
            interval_seconds=10,
            url=None,
            with_dts=False,
            with_apache=False,
            with_openldap=True,
            cell_suffix=None,
            container=None,
        )
        base.update(overrides)
        return pdc.argparse.Namespace(**base)

    def test_resolve_openldap_flag_absent_fails_fast(self):
        ctx = pdc._qa_health_resolve_context(
            self._health_ns(), (self.repo_root, self.repo_root, self.repo_root)
        )
        with unittest.mock.patch.object(
            pdc, "_docker_container_present", return_value=False
        ):
            import io
            from contextlib import redirect_stdout

            buf = io.StringIO()
            with redirect_stdout(buf):
                leg = pdc._qa_health_resolve_openldap(ctx)
        self.assertIsNone(leg)
        self.assertIn("openldap_container_missing", buf.getvalue())

    def test_probe_openldap_absent_is_vacuously_ready(self):
        ctx = pdc._qa_health_resolve_context(
            self._health_ns(with_openldap=False),
            (self.repo_root, self.repo_root, self.repo_root),
        )
        with unittest.mock.patch.object(
            pdc, "_docker_container_present", return_value=False
        ):
            leg = pdc._qa_health_resolve_openldap(ctx)
        self.assertIsNotNone(leg)
        assert leg is not None
        self.assertFalse(leg.expected)
        self.assertTrue(pdc._qa_health_probe_openldap(leg))

    def test_probe_openldap_checks_health_and_bind_search(self):
        ctx = pdc._qa_health_resolve_context(
            self._health_ns(),
            (self.repo_root, self.repo_root, self.repo_root),
        )
        import qa_openldap_cell as qoc

        with unittest.mock.patch.object(
            pdc, "_docker_container_present", return_value=True
        ), unittest.mock.patch.object(
            qoc, "_docker_port", return_value=None
        ), unittest.mock.patch.object(
            qoc, "_latest_qa_up_log_ldap_port", return_value=None
        ), unittest.mock.patch(
            "perc_host_ports.is_port_free", return_value=True
        ):
            leg = pdc._qa_health_resolve_openldap(ctx)
        self.assertIsNotNone(leg)
        assert leg is not None
        self.assertTrue(leg.expected)
        with unittest.mock.patch.object(
            qoc, "container_health_status", return_value="healthy"
        ), unittest.mock.patch.object(
            qoc, "verify_bind_search", return_value=(True, "bind_search_ok")
        ):
            self.assertTrue(pdc._qa_health_probe_openldap(leg))
        with unittest.mock.patch.object(
            qoc, "container_health_status", return_value="unhealthy"
        ):
            self.assertFalse(pdc._qa_health_probe_openldap(leg))
        with unittest.mock.patch.object(
            qoc, "container_health_status", return_value="healthy"
        ), unittest.mock.patch.object(
            qoc, "verify_bind_search", return_value=(False, "bind_failed")
        ):
            self.assertFalse(pdc._qa_health_probe_openldap(leg))

    def test_qa_up_openldap_missing_seed_fails_fast(self):
        (self.repo_root / "docker" / "openldap" / "seed.ldif").unlink()
        ctx = pdc._QaUpContext(
            repo_root=self.repo_root,
            log_dir=self.repo_root / "docker" / "logs",
            dry_run=False,
            probe_timeout=60,
            skip_image_build=True,
            skip_preflight=True,
            cell_suffix="",
            container="perc-matrix-cms-h2",
            dts_cell="perc-matrix-dts-h2",
            host_port=19993,
            apache_cell="perc-matrix-apache-h2",
            openldap_cell="perc-matrix-openldap-h2",
        )
        os.environ["QA_LDAP_HOST_PORT"] = "11389"
        import io
        from contextlib import redirect_stdout

        buf = io.StringIO()
        with redirect_stdout(buf):
            port, rc, _log = pdc._qa_up_start_openldap_cell(ctx, True)
        self.assertIsNone(port)
        self.assertEqual(rc, pdc.EXIT_SUBPROCESS_FAILED)
        self.assertIn("DETAIL:seed_ldif_missing", buf.getvalue())


class ResolveDtsHttpsBaseTests(unittest.TestCase):
    """Host-visible DTS HTTPS origin resolution order (#7420)."""

    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.repo_root = Path(self.td.name)

    def test_env_wins(self):
        with unittest.mock.patch.dict(
            os.environ, {"DTS_HTTPS_URL": "https://127.0.0.1:19443/"}
        ):
            self.assertEqual(
                pdc.resolve_qa_dts_https_base(self.repo_root, "c"),
                "https://127.0.0.1:19443",
            )

    def test_docker_publish_port(self):
        with unittest.mock.patch.dict(os.environ, {}, clear=True), \
             unittest.mock.patch.object(
                 pdc, "published_qa_dts_host_port", return_value=18443
             ), unittest.mock.patch.object(
                 pdc, "qa_dts_container", return_value="c"
             ):
            self.assertEqual(
                pdc.resolve_qa_dts_https_base(self.repo_root, "c"),
                "https://127.0.0.1:18443",
            )

    def test_qa_up_log_port(self):
        logs = self.repo_root / "docker" / "logs"
        logs.mkdir(parents=True)
        (logs / "qa-up-20261130-000000.log").write_text(
            "QA_DTS_HTTPS_HOST_PORT=17443\n", encoding="utf-8"
        )
        with unittest.mock.patch.dict(os.environ, {}, clear=True), \
             unittest.mock.patch.object(
                 pdc, "published_qa_dts_host_port", return_value=None
             ):
            self.assertEqual(
                pdc.resolve_qa_dts_https_base(self.repo_root, "c"),
                "https://127.0.0.1:17443",
            )

    def test_fallback_preferred(self):
        with unittest.mock.patch.dict(os.environ, {}, clear=True), \
             unittest.mock.patch.object(
                 pdc, "published_qa_dts_host_port", return_value=None
             ), unittest.mock.patch.object(
                 pdc, "resolve_qa_dts_https_host_port", return_value=8443
             ):
            self.assertEqual(
                pdc.resolve_qa_dts_https_base(self.repo_root, "c"),
                "https://127.0.0.1:8443",
            )

    def test_log_parser_takes_last_valid(self):
        self.assertEqual(
            pdc.parse_qa_up_log_dts_https_host_port(
                "QA_DTS_HTTPS_HOST_PORT=8443\nQA_DTS_HTTPS_HOST_PORT=99999\n"
                "QA_DTS_HTTPS_HOST_PORT=17443\n"
            ),
            17443,
        )
        self.assertIsNone(pdc.parse_qa_up_log_dts_https_host_port(""))
        self.assertIsNone(pdc.parse_qa_up_log_dts_https_host_port("no ports here"))


if __name__ == "__main__":
    logging.getLogger("perc-devctl").setLevel(logging.CRITICAL)
    unittest.main()
