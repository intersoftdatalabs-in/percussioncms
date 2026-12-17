#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Unit tests for matrix-install-smoke.py and cell-entrypoint helpers."""

from __future__ import annotations

import importlib.util
import os
import socket
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
MATRIX = SCRIPTS.parent / "matrix"

# Env keys freeport / matrix host-port resolution may set or read.
_PORT_ENV_KEYS = (
    "QA_CMS_HOST_PORT",
    "PERC_QA_CELL_SUFFIX",
    "CMS_HOST_PORT",
    "DTS_HOST_PORT",
    "MYSQL_PORT",
    "POSTGRES_PORT",
    "MSSQL_PORT",
    "ORACLE_PORT",
)


# Dummy start_db roots for pins that never touch the filesystem
# (portable base — never a hardcoded Unix-only absolute like /tmp).
_UNUSED_ROOT = Path(tempfile.gettempdir()) / "matrix-pin-unused-root"
_UNUSED_COMPOSE = Path(tempfile.gettempdir()) / "matrix-pin-unused-compose.yml"


def _fixture_path(name: str) -> Path:
    """Portable test-fixture path under the platform temp dir (issue #6887).

    Replaces Unix-only absolute temp-dir literals so this suite also
    runs on Windows checkouts. Fixtures are stringified into argv / parsed
    CLI values only and are never required to exist on disk.
    """
    return Path(tempfile.gettempdir()) / name


def _clear_port_env() -> None:
    for key in _PORT_ENV_KEYS:
        os.environ.pop(key, None)


def _load(path: Path, name: str):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


smoke = _load(SCRIPTS / "matrix-install-smoke.py", "matrix_install_smoke")
cell = _load(MATRIX / "cell-entrypoint.py", "matrix_cell_entrypoint")


class ParseAndExpandTests(unittest.TestCase):
    def test_parse_csv_products(self):
        self.assertEqual(smoke.parse_csv("cms,dts", smoke.PRODUCTS, "product"), ["cms", "dts"])

    def test_parse_csv_rejects_unknown(self):
        with self.assertRaises(ValueError):
            smoke.parse_csv("cockroach", smoke.DB_TYPES, "db")

    def test_expand_matrix(self):
        cells = smoke.expand_matrix(["cms", "dts"], ["h2", "postgresql"])
        self.assertEqual(
            [c.cell_id for c in cells],
            ["cms-h2", "cms-postgresql", "dts-h2", "dts-postgresql"],
        )


class EnvAndPasswordTests(unittest.TestCase):
    def test_load_env_file_ignores_comments(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / ".env.compose"
            path.write_text(
                "# comment\nPOSTGRES_PASSWORD=from-file\nMYSQL_PASSWORD='quoted'\n",  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
                encoding="utf-8",
            )
            env = smoke.load_env_file(path)
            self.assertEqual(env["POSTGRES_PASSWORD"], "from-file")
            self.assertEqual(env["MYSQL_PASSWORD"], "quoted")

    def test_build_db_services_reads_passwords_from_env(self):
        services = smoke.build_db_services(
            {
                "POSTGRES_PASSWORD": "pg-secret",
                "MYSQL_PASSWORD": "my-secret",
                "MSSQL_SA_PASSWORD": "sa-secret",
                "ORACLE_APP_PASSWORD": "ora-secret",
            }
        )
        self.assertEqual(services["postgresql"]["password"], "pg-secret")
        self.assertEqual(services["mysql"]["password"], "my-secret")
        self.assertEqual(services["sqlserver"]["password"], "sa-secret")
        self.assertEqual(services["oracle"]["password"], "ora-secret")
        self.assertEqual(services["h2"].get("password", ""), "")

    def test_build_db_services_oracle_metadata_shape(self):
        """Oracle harness metadata: service alias, XEPDB1, schema, no secrets in base."""
        services = smoke.build_db_services(
            {
                "ORACLE_APP_PASSWORD": "ora-secret",
                "ORACLE_APP_USER": "cmsuser",
                "ORACLE_SERVICE": "XEPDB1",
                "ORACLE_SCHEMA": "cmsuser",
            }
        )
        ora = services["oracle"]
        self.assertEqual(ora["profile"], "oracle")
        self.assertEqual(ora["service"], "oracle")
        self.assertEqual(ora["container_host"], "oracle")
        self.assertEqual(ora["port"], "1521")
        self.assertEqual(ora["user"], "cmsuser")
        self.assertEqual(ora["name"], "XEPDB1")
        self.assertEqual(ora["schema"], "cmsuser")
        self.assertEqual(ora["password"], "ora-secret")
        self.assertEqual(ora["healthy_timeout"], "600")
        self.assertEqual(ora["wait_db_seconds"], "600")
        # Defaults when only password is provided
        defaults = smoke.build_db_services({"ORACLE_APP_PASSWORD": "x"})
        self.assertEqual(defaults["oracle"]["user"], "percuser")
        self.assertEqual(defaults["oracle"]["name"], "XEPDB1")
        self.assertEqual(defaults["oracle"]["schema"], "percuser")

    def test_require_db_passwords_fails_when_missing(self):
        services = smoke.build_db_services({})
        with self.assertRaises(ValueError) as ctx:
            smoke.require_db_passwords(services, ["postgresql"])
        self.assertIn("POSTGRES_PASSWORD", str(ctx.exception))

    def test_require_db_passwords_fails_for_oracle_when_missing(self):
        services = smoke.build_db_services({})
        with self.assertRaises(ValueError) as ctx:
            smoke.require_db_passwords(services, ["oracle"])
        self.assertIn("ORACLE_APP_PASSWORD", str(ctx.exception))

    def test_require_db_passwords_allows_h2(self):
        services = smoke.build_db_services({})
        smoke.require_db_passwords(services, ["h2"])  # no raise

    def test_db_types_includes_oracle(self):
        self.assertIn("oracle", smoke.DB_TYPES)
        self.assertEqual(smoke.CONTAINER_BY_SERVICE["oracle"], "percussion-oracle")


class ResolveJarTests(unittest.TestCase):
    def test_resolve_uses_shipped_cms_name_only(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            target = root / "modules" / "perc-distribution-tree" / "target"
            target.mkdir(parents=True)
            shipped = target / "perc-distribution-tree.jar"
            shipped.write_bytes(b"shipped-assembly")
            # SNAPSHOT must never be selected even if larger / present.
            (target / "perc-distribution-tree-8.2.0-SNAPSHOT.jar").write_bytes(
                b"x" * 50_000
            )
            resolved = smoke.resolve_installer_jar(root, "cms")
            self.assertEqual(resolved, shipped)
            self.assertEqual(resolved.name, smoke.CMS_INSTALLER_JAR_NAME)

    def test_resolve_uses_shipped_dts_name_only(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            target = (
                root
                / "deliverytiersuite"
                / "delivery-tier-suite"
                / "delivery-tier-distribution"
                / "target"
            )
            target.mkdir(parents=True)
            shipped = target / "delivery-tier-distribution.jar"
            shipped.write_bytes(b"dts-assembly")
            (target / "delivery-tier-distribution-8.2.0-SNAPSHOT.jar").write_bytes(
                b"y" * 50_000
            )
            resolved = smoke.resolve_installer_jar(root, "dts")
            self.assertEqual(resolved.name, smoke.DTS_INSTALLER_JAR_NAME)

    def test_resolve_missing_raises(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            (root / "modules" / "perc-distribution-tree" / "target").mkdir(parents=True)
            # Only SNAPSHOT present — not good enough.
            (
                root
                / "modules"
                / "perc-distribution-tree"
                / "target"
                / "perc-distribution-tree-8.2.0-SNAPSHOT.jar"
            ).write_bytes(b"not-the-customer-jar")
            with self.assertRaises(FileNotFoundError) as ctx:
                smoke.resolve_installer_jar(root, "cms")
            self.assertIn("perc-distribution-tree.jar", str(ctx.exception))
            self.assertIn("Do not use *-SNAPSHOT.jar", str(ctx.exception))

    def test_resolve_empty_shipped_raises(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            target = root / "modules" / "perc-distribution-tree" / "target"
            target.mkdir(parents=True)
            (target / "perc-distribution-tree.jar").write_bytes(b"")
            with self.assertRaises(FileNotFoundError):
                smoke.resolve_installer_jar(root, "cms")


class DockerRunArgvTests(unittest.TestCase):
    def test_cms_postgresql_argv(self):
        jar = _fixture_path("fake-cms.jar")
        argv = smoke.build_docker_run_argv(
            image=smoke.MATRIX_IMAGE_TAG,
            container_name="perc-matrix-cms-postgresql",
            product="cms",
            db_type="postgresql",
            installer_jar_host=jar,
            host_port=9993,
            network=smoke.MATRIX_NETWORK,
            db_meta=smoke.DB_SERVICES["postgresql"],
            keep=False,
        )
        joined = " ".join(argv)
        self.assertIn("docker run -d", joined.replace("  ", " "))
        self.assertIn("--name perc-matrix-cms-postgresql", joined)
        self.assertIn("DB_TYPE=postgresql", joined)
        self.assertIn("DB_HOST=postgres", joined)
        self.assertIn("PRODUCT=cms", joined)
        self.assertIn("/installer/installer.jar:ro", joined)
        self.assertIn("9993:9992", joined)

    def test_h2_omits_host(self):
        argv = smoke.build_docker_run_argv(
            image=smoke.MATRIX_IMAGE_TAG,
            container_name="perc-matrix-cms-h2",
            product="cms",
            db_type="h2",
            installer_jar_host=_fixture_path("j.jar"),
            host_port=9993,
            network=smoke.MATRIX_NETWORK,
            db_meta=smoke.DB_SERVICES["h2"],
            keep=False,
        )
        joined = " ".join(argv)
        self.assertIn("DB_TYPE=h2", joined)
        self.assertNotIn("DB_HOST=", joined)

    def test_cms_oracle_argv(self):
        jar = _fixture_path("fake-cms.jar")
        db_meta = smoke.build_db_services(
            {
                "ORACLE_APP_PASSWORD": "ora-secret",
                "ORACLE_APP_USER": "percuser",
                "ORACLE_SERVICE": "XEPDB1",
            }
        )["oracle"]
        argv = smoke.build_docker_run_argv(
            image=smoke.MATRIX_IMAGE_TAG,
            container_name="perc-matrix-cms-oracle",
            product="cms",
            db_type="oracle",
            installer_jar_host=jar,
            host_port=9993,
            network=smoke.MATRIX_NETWORK,
            db_meta=db_meta,
            keep=False,
        )
        joined = " ".join(argv)
        self.assertIn("--name perc-matrix-cms-oracle", joined)
        self.assertIn("DB_TYPE=oracle", joined)
        self.assertIn("DB_HOST=oracle", joined)
        self.assertIn("DB_PORT=1521", joined)
        self.assertIn("DB_NAME=XEPDB1", joined)
        self.assertIn("DB_USER=percuser", joined)
        self.assertIn("DB_PASSWORD=ora-secret", joined)
        self.assertIn("DB_SCHEMA=percuser", joined)
        self.assertIn("PRODUCT=cms", joined)
        # Oracle cold-start can exceed the cell default 120s TCP wait.
        self.assertIn("WAIT_DB_SECONDS=600", joined)

    def test_wait_for_container_healthy_dry_run(self):
        ok, detail = smoke.wait_for_container_healthy(
            "percussion-oracle", 30, dry_run=True
        )
        self.assertTrue(ok)
        self.assertEqual(detail, "dry-run")

    def test_build_matrix_image_uses_docker_dir_context(self):
        """#2481: build context is docker/ so HEALTHCHECK scripts can COPY in."""
        captured: list = []

        def fake_run(argv, *, dry_run, check=False, capture=False, timeout=None):
            captured.append(list(argv))
            return __import__("subprocess").CompletedProcess(argv, 0, "", "")

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            (root / "docker" / "matrix").mkdir(parents=True)
            (root / "docker" / "matrix" / "Dockerfile").write_text(
                "FROM scratch\n", encoding="utf-8"
            )
            (root / "docker" / "scripts").mkdir(parents=True)
            orig = smoke._run
            smoke._run = fake_run  # type: ignore[assignment]
            try:
                smoke.build_matrix_image(root, dry_run=False)
            finally:
                smoke._run = orig  # type: ignore[assignment]
        self.assertEqual(len(captured), 1)
        argv = captured[0]
        self.assertEqual(argv[0:3], ["docker", "build", "-t"])
        self.assertIn(smoke.MATRIX_IMAGE_TAG, argv)
        # Context path is …/docker (parent of matrix/), not …/docker/matrix alone.
        self.assertEqual(Path(argv[-1]), root / "docker")
        self.assertEqual(Path(argv[argv.index("-f") + 1]), root / "docker" / "matrix" / "Dockerfile")


class WaitForContainerHealthyPolicyTests(unittest.TestCase):
    """#2535: docker Health.Status wait policy (fail-fast unhealthy)."""

    def test_inspect_container_health_parses_format(self):
        import unittest.mock
        import subprocess as sp

        proc = sp.CompletedProcess(
            args=[], returncode=0, stdout="healthy|running\n", stderr=""
        )
        with unittest.mock.patch.object(smoke.subprocess, "run", return_value=proc):
            health, status = smoke.inspect_container_health("perc-matrix-cms-h2")
        self.assertEqual(health, "healthy")
        self.assertEqual(status, "running")

    def test_inspect_container_health_none_when_no_healthblock(self):
        import unittest.mock
        import subprocess as sp

        proc = sp.CompletedProcess(
            args=[], returncode=0, stdout="none|running\n", stderr=""
        )
        with unittest.mock.patch.object(smoke.subprocess, "run", return_value=proc):
            health, status = smoke.inspect_container_health("some-db")
        self.assertEqual(health, "none")
        self.assertEqual(status, "running")

    def test_wait_for_container_healthy_fail_fast_unhealthy(self):
        """Do not burn the full timeout when inspect already reports unhealthy."""
        import unittest.mock

        with unittest.mock.patch.object(
            smoke, "inspect_container_health", return_value=("unhealthy", "running")
        ) as mock_inspect, unittest.mock.patch.object(
            smoke.time, "sleep"
        ) as mock_sleep:
            ok, detail = smoke.wait_for_container_healthy(
                "perc-matrix-cms-h2",
                timeout_seconds=600,
                dry_run=False,
                interval_seconds=5,
            )
        self.assertFalse(ok)
        self.assertIn(smoke.DETAIL_DOCKER_UNHEALTHY, detail)
        self.assertIn("health=unhealthy", detail)
        mock_inspect.assert_called()
        mock_sleep.assert_not_called()

    def test_wait_for_container_healthy_success(self):
        import unittest.mock

        with unittest.mock.patch.object(
            smoke, "inspect_container_health", return_value=("healthy", "running")
        ), unittest.mock.patch.object(smoke.time, "sleep") as mock_sleep:
            ok, detail = smoke.wait_for_container_healthy(
                "percussion-oracle",
                timeout_seconds=30,
                dry_run=False,
            )
        self.assertTrue(ok)
        self.assertIn("healthy", detail)
        mock_sleep.assert_not_called()

    def test_wait_for_container_healthy_no_healthcheck_allowed(self):
        import unittest.mock

        with unittest.mock.patch.object(
            smoke, "inspect_container_health", return_value=("none", "running")
        ):
            ok, detail = smoke.wait_for_container_healthy(
                "percussion-mysql",
                timeout_seconds=30,
                dry_run=False,
                allow_no_healthcheck=True,
            )
        self.assertTrue(ok)
        self.assertIn("no_healthcheck", detail)

    def test_wait_for_container_healthy_exited_fail_fast(self):
        import unittest.mock

        with unittest.mock.patch.object(
            smoke, "inspect_container_health", return_value=("none", "exited")
        ), unittest.mock.patch.object(smoke.time, "sleep") as mock_sleep:
            ok, detail = smoke.wait_for_container_healthy(
                "dead-box",
                timeout_seconds=100,
                dry_run=False,
            )
        self.assertFalse(ok)
        self.assertIn(smoke.DETAIL_CONTAINER_NOT_RUNNING, detail)
        mock_sleep.assert_not_called()


class WaitForHttpContextFailTests(unittest.TestCase):
    """#2462: matrix probe must fail-fast on Rhythmyx context death."""

    def setUp(self):
        self._slog = unittest.mock.patch.object(
            smoke, "_docker_read_server_log", return_value=""
        )
        self._slog.start()
        self.addCleanup(self._slog.stop)

    def test_wait_for_http_dry_run(self):
        ok, detail = smoke.wait_for_http(
            "http://127.0.0.1:9993/Rhythmyx/login",
            timeout_seconds=1,
            dry_run=True,
            container_name="perc-matrix-cms-h2",
        )
        self.assertTrue(ok)
        self.assertEqual(detail, "dry-run")

    def test_wait_for_http_context_fail_without_http(self):
        import unittest.mock

        dead = "WARN [WebAppContext] Failed startup of context Rhythmyx\n"
        with unittest.mock.patch.object(
            smoke, "_docker_logs_tail", return_value=dead
        ), unittest.mock.patch.object(smoke.time, "sleep"):
            ok, detail = smoke.wait_for_http(
                "http://127.0.0.1:9993/Rhythmyx/login",
                timeout_seconds=30,
                interval_seconds=5,
                dry_run=False,
                container_name="perc-matrix-cms-h2",
            )
        self.assertFalse(ok)
        self.assertIn("rhythmyx_context_failed", detail)
        self.assertIn("Failed startup of context", detail)

    def test_wait_for_http_http_ok_but_context_failed(self):
        import unittest.mock
        import urllib.error

        dead = (
            "Failed startup of context Rhythmyx\n"
            "BeanCurrentlyInCreationException: folderHelper\n"
        )

        class _Resp:
            def getcode(self):
                return 200

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        with unittest.mock.patch.object(
            smoke, "_docker_logs_tail", return_value=dead
        ), unittest.mock.patch.object(
            smoke.urllib.request, "urlopen", return_value=_Resp()
        ), unittest.mock.patch.object(smoke.time, "sleep"):
            # First loop iteration: log scan runs before HTTP and fails immediately.
            ok, detail = smoke.wait_for_http(
                "http://127.0.0.1:9993/Rhythmyx/login",
                timeout_seconds=30,
                interval_seconds=5,
                dry_run=False,
                container_name="perc-matrix-cms-h2",
            )
        self.assertFalse(ok)
        self.assertIn("rhythmyx_context_failed", detail)

    def test_wait_for_http_no_container_skips_log_scan(self):
        """DTS / no container: HTTP-only path unchanged."""
        import unittest.mock

        class _Resp:
            def getcode(self):
                return 200

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        with unittest.mock.patch.object(
            smoke, "_docker_logs_tail"
        ) as mock_logs, unittest.mock.patch.object(
            smoke.urllib.request, "urlopen", return_value=_Resp()
        ):
            ok, detail = smoke.wait_for_http(
                "http://127.0.0.1:9983/",
                timeout_seconds=5,
                dry_run=False,
                container_name=None,
            )
        self.assertTrue(ok)
        self.assertEqual(detail, "HTTP 200")
        mock_logs.assert_not_called()


class WaitForHttpDockerHealthTests(unittest.TestCase):
    """#2535: CMS wait requires Health.Status=healthy + host belt-and-braces."""

    def setUp(self):
        # Isolate from live docker exec of product logs (#2556).
        self._slog = unittest.mock.patch.object(
            smoke, "_docker_read_server_log", return_value=""
        )
        self._slog.start()
        self.addCleanup(self._slog.stop)

    def test_require_health_fail_fast_unhealthy(self):
        """Unhealthy inspect must not wait the full probe timeout."""
        import unittest.mock

        with unittest.mock.patch.object(
            smoke, "_docker_logs_tail", return_value="Jetty started\n"
        ), unittest.mock.patch.object(
            smoke, "inspect_container_health", return_value=("unhealthy", "running")
        ), unittest.mock.patch.object(
            smoke.time, "sleep"
        ) as mock_sleep, unittest.mock.patch.object(
            smoke.urllib.request, "urlopen"
        ) as mock_http:
            ok, detail = smoke.wait_for_http(
                "http://127.0.0.1:9993/Rhythmyx/login",
                timeout_seconds=600,
                interval_seconds=5,
                dry_run=False,
                container_name="perc-matrix-cms-h2",
                require_docker_health=True,
            )
        self.assertFalse(ok)
        self.assertIn(smoke.DETAIL_DOCKER_UNHEALTHY, detail)
        self.assertIn("health=unhealthy", detail)
        mock_http.assert_not_called()
        mock_sleep.assert_not_called()

    def test_require_health_success_when_healthy_and_http_ok(self):
        import unittest.mock

        class _Resp:
            def getcode(self):
                return 200

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        with unittest.mock.patch.object(
            smoke, "_docker_logs_tail", return_value="Server Started\n"
        ), unittest.mock.patch.object(
            smoke, "inspect_container_health", return_value=("healthy", "running")
        ), unittest.mock.patch.object(
            smoke.urllib.request, "urlopen", return_value=_Resp()
        ), unittest.mock.patch.object(smoke.time, "sleep") as mock_sleep:
            ok, detail = smoke.wait_for_http(
                "http://127.0.0.1:9993/Rhythmyx/login",
                timeout_seconds=30,
                interval_seconds=5,
                dry_run=False,
                container_name="perc-matrix-cms-h2",
                require_docker_health=True,
            )
        self.assertTrue(ok)
        self.assertIn("HTTP 200", detail)
        self.assertIn("health=healthy", detail)
        mock_sleep.assert_not_called()

    def test_require_health_waits_while_starting_even_if_http_ok(self):
        """HTTP green during start_period is not enough — need healthy."""
        import unittest.mock

        class _Resp:
            def getcode(self):
                return 200

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        # First poll: starting; second: healthy.
        health_seq = iter(
            [("starting", "running"), ("healthy", "running")]
        )

        def _inspect(_name, **_kw):
            return next(health_seq)

        with unittest.mock.patch.object(
            smoke, "_docker_logs_tail", return_value="ok\n"
        ), unittest.mock.patch.object(
            smoke, "inspect_container_health", side_effect=_inspect
        ), unittest.mock.patch.object(
            smoke.urllib.request, "urlopen", return_value=_Resp()
        ), unittest.mock.patch.object(smoke.time, "sleep") as mock_sleep:
            ok, detail = smoke.wait_for_http(
                "http://127.0.0.1:9993/Rhythmyx/login",
                timeout_seconds=30,
                interval_seconds=0.01,
                dry_run=False,
                container_name="perc-matrix-cms-h2",
                require_docker_health=True,
            )
        self.assertTrue(ok)
        self.assertIn("health=healthy", detail)
        mock_sleep.assert_called()

    def test_require_health_still_fail_fast_on_context_log_markers(self):
        """Host rhythmyx_ready log scan remains belt-and-braces (#2462)."""
        import unittest.mock

        dead = "Failed startup of context Rhythmyx\n"
        with unittest.mock.patch.object(
            smoke, "_docker_logs_tail", return_value=dead
        ), unittest.mock.patch.object(
            smoke, "inspect_container_health", return_value=("starting", "running")
        ), unittest.mock.patch.object(smoke.time, "sleep") as mock_sleep:
            ok, detail = smoke.wait_for_http(
                "http://127.0.0.1:9993/Rhythmyx/login",
                timeout_seconds=600,
                interval_seconds=5,
                dry_run=False,
                container_name="perc-matrix-cms-h2",
                require_docker_health=True,
            )
        self.assertFalse(ok)
        self.assertIn(smoke.DETAIL_CONTEXT_FAILED, detail)
        self.assertIn("health=starting", detail)
        mock_sleep.assert_not_called()


class InstallArgvTests(unittest.TestCase):
    def test_cms_postgres_silent_argv(self):
        argv = cell.build_install_argv(
            java="java",
            installer_jar=Path("/installer/installer.jar"),
            install_root=Path("/opt/Percussion"),
            product="cms",
            db_type="postgresql",
            db_host="postgres",
            db_port="5432",
            db_name="percdb",
            db_user="percuser",
            db_password="test-db-password",
            db_schema="public",
            silent=True,
        )
        # Paths are POSIX form even when this test runs on Windows (container entrypoint).
        self.assertEqual(
            argv[0:4],
            ["java", "-jar", "/installer/installer.jar", "/opt/Percussion"],
        )
        self.assertIn("--silent", argv)
        self.assertIn("--no-tty", argv)
        self.assertIn("--db.type=postgresql", argv)
        self.assertIn("--db.host=postgres", argv)
        self.assertIn("--db.port=5432", argv)
        # Compose matrix DBs have no TLS; installer default ssl=true breaks MySQL/SQL Server.
        self.assertIn("--db.ssl.enabled=false", argv)
        self.assertIn("--db.ssl.verify=false", argv)
        # Ensure we never emit Windows separators into java -jar argv.
        for part in argv[0:4]:
            self.assertNotIn("\\", part)

    def test_h2_omits_remote_fields(self):
        argv = cell.build_install_argv(
            java="java",
            installer_jar=Path("/installer/installer.jar"),
            install_root=Path("/opt/Percussion"),
            product="cms",
            db_type="h2",
            db_host="ignored",
            db_port="1",
            db_name="x",
            db_user="u",
            db_password="p",
            db_schema="",
            silent=True,
        )
        self.assertIn("--db.type=h2", argv)
        self.assertNotIn("--db.host=ignored", argv)
        self.assertNotIn("--db.ssl.enabled=false", argv)

    def test_cms_h2_seeds_demo_sites_by_default(self):
        """#3001: stock H2 QA matrix must pass --demo-sites so /Sites is non-empty."""
        # Clear env override so default CMS+H2 path is exercised.
        prev = os.environ.pop("DEMO_SITES", None)
        try:
            argv = cell.build_install_argv(
                java="java",
                installer_jar=Path("/installer/installer.jar"),
                install_root=Path("/opt/Percussion"),
                product="cms",
                db_type="h2",
                db_host="",
                db_port="",
                db_name="",
                db_user="",
                db_password="",
                db_schema="",
                silent=True,
            )
            self.assertIn("--demo-sites", argv)
        finally:
            if prev is not None:
                os.environ["DEMO_SITES"] = prev

    def test_cms_h2_demo_sites_explicit_false(self):
        prev = os.environ.pop("DEMO_SITES", None)
        try:
            argv = cell.build_install_argv(
                java="java",
                installer_jar=Path("/installer/installer.jar"),
                install_root=Path("/opt/Percussion"),
                product="cms",
                db_type="h2",
                db_host="",
                db_port="",
                db_name="",
                db_user="",
                db_password="",
                db_schema="",
                silent=True,
                demo_sites=False,
            )
            self.assertNotIn("--demo-sites", argv)
        finally:
            if prev is not None:
                os.environ["DEMO_SITES"] = prev

    def test_cms_postgres_demo_sites_off_by_default(self):
        prev = os.environ.pop("DEMO_SITES", None)
        try:
            argv = cell.build_install_argv(
                java="java",
                installer_jar=Path("/installer/installer.jar"),
                install_root=Path("/opt/Percussion"),
                product="cms",
                db_type="postgresql",
                db_host="postgres",
                db_port="5432",
                db_name="percdb",
                db_user="percuser",
                db_password="test-db-password",
                db_schema="public",
                silent=True,
            )
            self.assertNotIn("--demo-sites", argv)
        finally:
            if prev is not None:
                os.environ["DEMO_SITES"] = prev

    def test_dts_never_demo_sites(self):
        prev = os.environ.pop("DEMO_SITES", None)
        try:
            argv = cell.build_install_argv(
                java="java",
                installer_jar=Path("/installer/installer.jar"),
                install_root=Path("/opt/Percussion"),
                product="dts",
                db_type="h2",
                db_host="",
                db_port="",
                db_name="",
                db_user="",
                db_password="",
                db_schema="",
                silent=True,
                demo_sites=True,  # explicit still ignored by resolve for non-cms…
            )
            # Explicit True still allowed if caller forces it (product check is
            # inside resolve_demo_sites; demo_sites=True wins over product).
            self.assertIn("--demo-sites", argv)
            self.assertTrue(
                cell.resolve_demo_sites(product="dts", db_type="h2", demo_sites=True)
            )
            self.assertFalse(
                cell.resolve_demo_sites(product="dts", db_type="h2", demo_sites=None)
            )
        finally:
            if prev is not None:
                os.environ["DEMO_SITES"] = prev

    def test_resolve_demo_sites_env_override(self):
        prev = os.environ.get("DEMO_SITES")
        try:
            os.environ["DEMO_SITES"] = "false"
            self.assertFalse(
                cell.resolve_demo_sites(product="cms", db_type="h2", demo_sites=None)
            )
            os.environ["DEMO_SITES"] = "true"
            self.assertTrue(
                cell.resolve_demo_sites(
                    product="cms", db_type="postgresql", demo_sites=None
                )
            )
        finally:
            if prev is None:
                os.environ.pop("DEMO_SITES", None)
            else:
                os.environ["DEMO_SITES"] = prev

    def test_oracle_install_argv_service_schema_ssl_off(self):
        """Oracle cell: host/port/service/user/password/schema + SSL off (compose)."""
        argv = cell.build_install_argv(
            java="java",
            installer_jar=Path("/installer/installer.jar"),
            install_root=Path("/opt/Percussion"),
            product="cms",
            db_type="oracle",
            db_host="oracle",
            db_port="1521",
            db_name="XEPDB1",
            db_user="percuser",
            db_password="test-db-password",
            db_schema="percuser",
            silent=True,
            demo_sites=False,
        )
        self.assertIn("--db.type=oracle", argv)
        self.assertIn("--db.host=oracle", argv)
        self.assertIn("--db.port=1521", argv)
        self.assertIn("--db.name=XEPDB1", argv)
        self.assertIn("--db.user=percuser", argv)
        self.assertIn("--db.password=test-db-password", argv)  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
        self.assertIn("--db.schema=percuser", argv)
        self.assertIn("--db.ssl.enabled=false", argv)
        self.assertIn("--db.ssl.verify=false", argv)
        self.assertIn("--silent", argv)
        self.assertIn("--no-tty", argv)
        self.assertNotIn("--demo-sites", argv)


class CellEntrypointStartFlagTests(unittest.TestCase):
    """GH-7324: --start/--no-start controls the direct product launch."""

    def test_start_defaults_true(self):
        args = cell._build_parser().parse_args(
            ["--installer-jar", "/installer/installer.jar"])
        self.assertTrue(args.start)

    def test_no_start_parses_false(self):
        args = cell._build_parser().parse_args(
            ["--installer-jar", "/installer/installer.jar", "--no-start"])
        self.assertFalse(args.start)

    def test_no_start_dry_run_skips_launch(self):
        """--no-start --dry-run installs nothing live and never starts."""
        import unittest.mock

        with tempfile.TemporaryDirectory() as td:
            argv = ["--installer-jar", "/installer/installer.jar",
                    "--install-root", str(Path(td) / "perc"),
                    "--no-start", "--no-keep-alive", "--dry-run"]
            with unittest.mock.patch.object(
                    cell, "start_product",
                    side_effect=AssertionError("must not start")) as m:
                rc = cell.main(argv)
            self.assertEqual(rc, cell.EXIT_OK)
            m.assert_not_called()


class QaDatabaseExplorerAllowlistSeedTests(unittest.TestCase):
    """#8462: fresh CMS+H2 QA cells seed the Database Explorer allow-list."""

    def _install_root(self, root: Path, props_text: str) -> Path:
        props = root / cell.SERVER_PROPERTIES_REL
        props.parent.mkdir(parents=True, exist_ok=True)
        props.write_text(props_text, encoding="utf-8")
        return props

    def _seeded_line(self, props: Path) -> str:
        text = props.read_text(encoding="utf-8").replace("\r\n", "\n")
        seeded = f"{cell.QA_ALLOWLIST_KEY}={cell.QA_ALLOWLIST_VALUE}"
        self.assertEqual(text.count(seeded), 1, text)
        return text

    def test_cms_h2_seeds_when_key_absent(self):
        with tempfile.TemporaryDirectory() as td:
            props = self._install_root(Path(td), "bindPort=9992\n")
            seeded = cell.seed_qa_database_explorer_allowlist(
                Path(td), product="cms", db_type="h2"
            )
            self.assertTrue(seeded)
            text = self._seeded_line(props)
            self.assertIn("bindPort=9992", text)

    def test_cms_h2_replaces_blank_value_once(self):
        with tempfile.TemporaryDirectory() as td:
            props = self._install_root(
                Path(td), f"{cell.QA_ALLOWLIST_KEY}=\nbindPort=9992\n"
            )
            seeded = cell.seed_qa_database_explorer_allowlist(
                Path(td), product="cms", db_type="h2"
            )
            self.assertTrue(seeded)
            self._seeded_line(props)

    def test_existing_value_is_preserved(self):
        with tempfile.TemporaryDirectory() as td:
            original = f"{cell.QA_ALLOWLIST_KEY}=custom=repository\n"
            props = self._install_root(Path(td), original)
            seeded = cell.seed_qa_database_explorer_allowlist(
                Path(td), product="cms", db_type="h2"
            )
            self.assertFalse(seeded)
            self.assertEqual(
                props.read_text(encoding="utf-8").replace("\r\n", "\n"),
                original,
            )

    def test_commented_key_does_not_block_seed(self):
        with tempfile.TemporaryDirectory() as td:
            props = self._install_root(
                Path(td), f"# {cell.QA_ALLOWLIST_KEY}=\nbindPort=9992\n"
            )
            seeded = cell.seed_qa_database_explorer_allowlist(
                Path(td), product="cms", db_type="h2"
            )
            self.assertTrue(seeded)
            text = self._seeded_line(props)
            self.assertIn("bindPort=9992", text)

    def test_seed_is_idempotent(self):
        with tempfile.TemporaryDirectory() as td:
            props = self._install_root(Path(td), "bindPort=9992\n")
            self.assertTrue(
                cell.seed_qa_database_explorer_allowlist(
                    Path(td), product="cms", db_type="h2"
                )
            )
            self.assertFalse(
                cell.seed_qa_database_explorer_allowlist(
                    Path(td), product="cms", db_type="h2"
                )
            )
            self._seeded_line(props)

    def test_dts_and_non_h2_cms_never_seed(self):
        with tempfile.TemporaryDirectory() as td:
            props = self._install_root(Path(td), "bindPort=9992\n")
            for product, db_type in (("dts", "h2"), ("cms", "postgresql")):
                self.assertFalse(
                    cell.resolve_qa_database_explorer_seed(product, db_type),
                    (product, db_type),
                )
                self.assertFalse(
                    cell.seed_qa_database_explorer_allowlist(
                        Path(td), product=product, db_type=db_type
                    ),
                    (product, db_type),
                )
            self.assertNotIn(
                cell.QA_ALLOWLIST_KEY, props.read_text(encoding="utf-8")
            )
        self.assertTrue(cell.resolve_qa_database_explorer_seed("CMS", "H2"))

    def test_missing_server_properties_warns_without_creating(self):
        with tempfile.TemporaryDirectory() as td:
            seeded = cell.seed_qa_database_explorer_allowlist(
                Path(td), product="cms", db_type="h2"
            )
            self.assertFalse(seeded)
            self.assertFalse((Path(td) / cell.SERVER_PROPERTIES_REL).exists())

    def test_main_seeds_after_install_before_start(self):
        """Non-dry-run main(): install (mocked) → real seed → start (mocked)."""
        import unittest.mock

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            installer = root / "installer.jar"
            installer.write_text("dummy", encoding="utf-8")
            install_root = root / "perc"
            # Pre-seed the installed props tree to simulate the silent
            # installer's output (main() mkdirs install_root exist_ok).
            seeded_props = self._install_root(install_root, "bindPort=9992\n")
            order = []

            def _fake_install(argv, *, dry_run):
                order.append("install")
                return cell.EXIT_OK

            def _fake_start(product, _root, *, dry_run):
                order.append("start")
                # Seed must already be in effect before the product starts.
                text = seeded_props.read_text(encoding="utf-8")
                order.append(
                    "seeded"
                    if f"{cell.QA_ALLOWLIST_KEY}={cell.QA_ALLOWLIST_VALUE}" in text
                    else "unseeded"
                )
                return cell.EXIT_OK

            argv = [
                "--installer-jar", str(installer),
                "--install-root", str(install_root),
                "--product", "cms", "--db-type", "h2",
                "--no-keep-alive",
            ]
            with unittest.mock.patch.object(
                cell, "run_install", side_effect=_fake_install
            ), unittest.mock.patch.object(
                cell, "start_product", side_effect=_fake_start
            ):
                rc = cell.main(argv)
            self.assertEqual(rc, cell.EXIT_OK)
            self.assertEqual(order, ["install", "start", "seeded"])


class ProbeUrlTests(unittest.TestCase):
    def test_cms_and_dts_urls(self):
        self.assertEqual(
            smoke.build_probe_url("cms", 9993),
            "http://127.0.0.1:9993/Rhythmyx/login",
        )
        self.assertEqual(
            smoke.build_probe_url("dts", 9983),
            "http://127.0.0.1:9983/",
        )

    def test_probe_paths_are_url_roots_not_os_paths(self):
        """#6779 — DTS_PROBE_PATH is a URL path root (HTTP probe), never an OS path."""
        self.assertEqual(smoke.DTS_PROBE_PATH, "/")
        self.assertTrue(smoke.build_probe_url("dts", 9983).endswith(smoke.DTS_PROBE_PATH))

    def test_docker_read_server_log_uses_posix_container_paths(self):
        """#6779 — server-log tail script targets POSIX in-cell paths (Linux cell FS)."""
        import unittest.mock

        captured = {}

        class _Completed:
            stdout = ""
            stderr = ""

        def _fake_run(argv, **kwargs):
            captured["argv"] = argv
            return _Completed()

        with unittest.mock.patch.object(smoke.subprocess, "run", _fake_run):
            smoke._docker_read_server_log("c1", install_root="/opt/Percussion/")
        script = captured["argv"][-1]
        self.assertIn("/opt/Percussion/jetty/base/logs", script)
        self.assertNotIn("\\", script)


class MatrixHostPortFreeportTests(unittest.TestCase):
    """#2005 — matrix docker -p / probe host port from env or freeport."""

    def setUp(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)

    def test_preferred_baselines(self):
        self.assertEqual(smoke.PREFERRED_CMS_HOST_PORT, 9993)
        self.assertEqual(smoke.PREFERRED_DTS_HOST_PORT, 9983)
        # Historical aliases remain for callers/docs.
        self.assertEqual(smoke.CMS_HOST_PORT, 9993)
        self.assertEqual(smoke.DTS_HOST_PORT, 9983)

    def test_cms_env_override_qa_cms_host_port(self):
        os.environ["QA_CMS_HOST_PORT"] = "18001"
        self.assertEqual(smoke.resolve_matrix_host_port("cms"), 18001)

    def test_cms_env_override_cms_host_port(self):
        os.environ["CMS_HOST_PORT"] = "18002"
        self.assertEqual(smoke.resolve_matrix_host_port("cms"), 18002)

    def test_cms_qa_env_wins_over_cms_host_port(self):
        os.environ["QA_CMS_HOST_PORT"] = "18003"
        os.environ["CMS_HOST_PORT"] = "18004"
        self.assertEqual(smoke.resolve_matrix_host_port("cms"), 18003)

    def test_dts_env_override(self):
        os.environ["DTS_HOST_PORT"] = "18005"
        self.assertEqual(smoke.resolve_matrix_host_port("dts"), 18005)

    def test_invalid_env_raises(self):
        os.environ["CMS_HOST_PORT"] = "not-a-port"
        with self.assertRaises(ValueError):
            smoke.resolve_matrix_host_port("cms")

    def test_preferred_when_free(self):
        preferred = smoke.find_free_port()
        # Temporarily treat preferred as free preferred baseline via direct resolve.
        self.assertEqual(
            smoke.resolve_host_port(preferred=preferred),
            preferred,
        )

    def test_falls_back_when_preferred_taken(self):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.bind(("127.0.0.1", 0))
            taken = int(sock.getsockname()[1])
            resolved = smoke.resolve_host_port(preferred=taken)
            self.assertNotEqual(resolved, taken)
            self.assertGreater(resolved, 0)

    def test_ensure_cms_pins_env(self):
        os.environ["QA_CMS_HOST_PORT"] = "17777"
        port = smoke.ensure_matrix_host_port("cms")
        self.assertEqual(port, 17777)
        self.assertEqual(os.environ["CMS_HOST_PORT"], "17777")
        self.assertEqual(os.environ["QA_CMS_HOST_PORT"], "17777")

    def test_ensure_dts_pins_env(self):
        os.environ["DTS_HOST_PORT"] = "17778"
        port = smoke.ensure_matrix_host_port("dts")
        self.assertEqual(port, 17778)
        self.assertEqual(os.environ["DTS_HOST_PORT"], "17778")

    def test_docker_run_argv_uses_resolved_host_port(self):
        """Probe URL and -p mapping must share the same host port (e2e contract)."""
        os.environ["CMS_HOST_PORT"] = "16661"
        host_port = smoke.ensure_matrix_host_port("cms")
        self.assertEqual(host_port, 16661)
        argv = smoke.build_docker_run_argv(
            image=smoke.MATRIX_IMAGE_TAG,
            container_name="perc-matrix-cms-h2",
            product="cms",
            db_type="h2",
            installer_jar_host=_fixture_path("j.jar"),
            host_port=host_port,
            network=smoke.MATRIX_NETWORK,
            db_meta=smoke.DB_SERVICES["h2"],
            keep=False,
        )
        joined = " ".join(argv)
        self.assertIn("16661:9992", joined)
        self.assertEqual(
            smoke.build_probe_url("cms", host_port),
            "http://127.0.0.1:16661/Rhythmyx/login",
        )

    def test_unknown_product_raises(self):
        with self.assertRaises(ValueError):
            smoke.resolve_matrix_host_port("oracle")


class ComposeDbHostPortFreeportTests(unittest.TestCase):
    """#2004 — compose MYSQL/POSTGRES/MSSQL host ports from env or freeport."""

    def setUp(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)

    def test_preferred_baselines(self):
        self.assertEqual(smoke.PREFERRED_MYSQL_HOST_PORT, 3306)
        self.assertEqual(smoke.PREFERRED_POSTGRES_HOST_PORT, 5433)
        self.assertEqual(smoke.PREFERRED_MSSQL_HOST_PORT, 1433)
        self.assertEqual(smoke.PREFERRED_ORACLE_HOST_PORT, 1521)
        self.assertEqual(
            smoke.COMPOSE_DB_HOST_PORT_SPEC["mysql"],
            ("MYSQL_PORT", 3306),
        )
        self.assertEqual(
            smoke.COMPOSE_DB_HOST_PORT_SPEC["postgresql"],
            ("POSTGRES_PORT", 5433),
        )
        self.assertEqual(
            smoke.COMPOSE_DB_HOST_PORT_SPEC["sqlserver"],
            ("MSSQL_PORT", 1433),
        )
        self.assertEqual(
            smoke.COMPOSE_DB_HOST_PORT_SPEC["oracle"],
            ("ORACLE_PORT", 1521),
        )

    def test_env_override_mysql(self):
        os.environ["MYSQL_PORT"] = "13306"
        self.assertEqual(smoke.resolve_compose_db_host_port("mysql"), 13306)

    def test_env_override_postgres(self):
        os.environ["POSTGRES_PORT"] = "15433"
        self.assertEqual(smoke.resolve_compose_db_host_port("postgresql"), 15433)

    def test_env_override_mssql(self):
        os.environ["MSSQL_PORT"] = "11433"
        self.assertEqual(smoke.resolve_compose_db_host_port("sqlserver"), 11433)

    def test_env_override_oracle(self):
        os.environ["ORACLE_PORT"] = "11521"
        self.assertEqual(smoke.resolve_compose_db_host_port("oracle"), 11521)

    def test_invalid_env_raises(self):
        os.environ["MYSQL_PORT"] = "not-a-port"
        with self.assertRaises(ValueError):
            smoke.resolve_compose_db_host_port("mysql")

    def test_h2_and_unknown_raise(self):
        with self.assertRaises(ValueError):
            smoke.resolve_compose_db_host_port("h2")
        with self.assertRaises(ValueError):
            smoke.resolve_compose_db_host_port("cockroach")

    def test_preferred_when_free(self):
        preferred = smoke.find_free_port()
        # Direct resolve_host_port path used by compose DB helpers.
        self.assertEqual(
            smoke.resolve_host_port("MYSQL_PORT", preferred=preferred),
            preferred,
        )

    def test_falls_back_when_preferred_taken(self):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.bind(("127.0.0.1", 0))
            taken = int(sock.getsockname()[1])
            resolved = smoke.resolve_host_port("POSTGRES_PORT", preferred=taken)
            self.assertNotEqual(resolved, taken)
            self.assertGreater(resolved, 0)

    def test_ensure_pins_all_external_dbs(self):
        os.environ["MYSQL_PORT"] = "13306"
        os.environ["POSTGRES_PORT"] = "15433"
        os.environ["MSSQL_PORT"] = "11433"
        os.environ["ORACLE_PORT"] = "11521"
        resolved = smoke.ensure_compose_db_host_ports(
            ["h2", "mysql", "postgresql", "sqlserver", "oracle"]
        )
        self.assertEqual(
            resolved,
            {
                "mysql": 13306,
                "postgresql": 15433,
                "sqlserver": 11433,
                "oracle": 11521,
            },
        )
        self.assertNotIn("h2", resolved)
        self.assertEqual(os.environ["MYSQL_PORT"], "13306")
        self.assertEqual(os.environ["POSTGRES_PORT"], "15433")
        self.assertEqual(os.environ["MSSQL_PORT"], "11433")
        self.assertEqual(os.environ["ORACLE_PORT"], "11521")

    def test_ensure_skips_h2_only(self):
        resolved = smoke.ensure_compose_db_host_ports(["h2"])
        self.assertEqual(resolved, {})
        self.assertNotIn("MYSQL_PORT", os.environ)

    def test_ensure_freeport_when_preferred_taken(self):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.bind(("127.0.0.1", 0))
            taken = int(sock.getsockname()[1])
            # Force preferred to the held port via a temporary preferred override
            # by pre-setting env empty and monkeypatching preferred in resolve path:
            # Call resolve_host_port with taken preferred through ensure after
            # temporarily swapping COMPOSE_DB_HOST_PORT_SPEC preferred.
            original = smoke.COMPOSE_DB_HOST_PORT_SPEC["mysql"]
            smoke.COMPOSE_DB_HOST_PORT_SPEC["mysql"] = ("MYSQL_PORT", taken)
            self.addCleanup(
                lambda: smoke.COMPOSE_DB_HOST_PORT_SPEC.__setitem__(
                    "mysql", original
                )
            )
            resolved = smoke.ensure_compose_db_host_ports(["mysql"])
            self.assertEqual(list(resolved.keys()), ["mysql"])
            self.assertNotEqual(resolved["mysql"], taken)
            self.assertEqual(os.environ["MYSQL_PORT"], str(resolved["mysql"]))

    def test_dry_run_postgresql_prints_postgres_port(self):
        """Dry-run external DB path pins and prints POSTGRES_PORT (#2004)."""
        import io
        from contextlib import redirect_stdout

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            target = root / "modules" / "perc-distribution-tree" / "target"
            target.mkdir(parents=True)
            (target / "perc-distribution-tree.jar").write_bytes(b"stub-jar-content")
            (root / "docker" / "logs").mkdir(parents=True)
            (root / "docker" / "matrix").mkdir(parents=True)
            (root / "docker" / "matrix" / "Dockerfile").write_text(
                "FROM scratch\n", encoding="utf-8"
            )
            (root / "docker-compose.yml").write_text("services: {}\n", encoding="utf-8")
            (root / ".env.compose.example").write_text(
                "POSTGRES_PASSWORD=test-local-only\n"  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
                "MYSQL_PASSWORD=test-local-only\n"  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
                "MSSQL_SA_PASSWORD=test-local-only\n"  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
                "ORACLE_APP_PASSWORD=test-local-only\n"  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
                "ORACLE_PASSWORD=test-local-only\n",  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
                encoding="utf-8",
            )
            os.environ["POSTGRES_PORT"] = "15444"
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = smoke.main(
                    [
                        "--repo-root",
                        str(root),
                        "--product",
                        "cms",
                        "--db",
                        "postgresql",
                        "--dry-run",
                        "--skip-image-build",
                        "--skip-preflight",
                    ]
                )
            self.assertEqual(rc, 0)
            out = buf.getvalue()
            self.assertIn("POSTGRES_PORT=15444", out)
            self.assertEqual(os.environ["POSTGRES_PORT"], "15444")


class DbOwnershipAndTeardownTests(unittest.TestCase):
    """Pure policy tests for #1516 external DB lifecycle (no live Docker)."""

    def test_db_container_name_mapping(self):
        self.assertEqual(smoke.db_container_name("postgres"), "percussion-postgres")
        self.assertEqual(smoke.db_container_name("mysql"), "percussion-mysql")
        self.assertEqual(smoke.db_container_name("sqlserver"), "percussion-sqlserver")
        self.assertEqual(smoke.db_container_name("oracle"), "percussion-oracle")
        self.assertEqual(smoke.db_container_name("other"), "percussion-other")

    def test_external_db_types_skips_h2(self):
        self.assertEqual(
            smoke.external_db_types(
                ["h2", "postgresql", "mysql", "sqlserver", "oracle"]
            ),
            {"postgresql", "mysql", "sqlserver", "oracle"},
        )
        self.assertEqual(smoke.external_db_types(["h2"]), set())

    def test_default_stops_only_started_by_matrix(self):
        self.assertEqual(
            smoke.select_dbs_to_stop(
                started_by_matrix={"postgresql"},
                used_external={"postgresql", "mysql"},
                keep=False,
                keep_db=False,
                stop_db=False,
            ),
            {"postgresql"},
        )

    def test_default_stops_nothing_when_all_preexisting(self):
        self.assertEqual(
            smoke.select_dbs_to_stop(
                started_by_matrix=set(),
                used_external={"postgresql", "mysql"},
                keep=False,
                keep_db=False,
                stop_db=False,
            ),
            set(),
        )

    def test_keep_leaves_all_dbs(self):
        self.assertEqual(
            smoke.select_dbs_to_stop(
                started_by_matrix={"postgresql", "mysql"},
                used_external={"postgresql", "mysql"},
                keep=True,
                keep_db=False,
                stop_db=False,
            ),
            set(),
        )

    def test_keep_db_leaves_dbs_without_keep(self):
        self.assertEqual(
            smoke.select_dbs_to_stop(
                started_by_matrix={"postgresql"},
                used_external={"postgresql"},
                keep=False,
                keep_db=True,
                stop_db=False,
            ),
            set(),
        )

    def test_stop_db_stops_all_used_including_preexisting(self):
        self.assertEqual(
            smoke.select_dbs_to_stop(
                started_by_matrix={"postgresql"},
                used_external={"postgresql", "mysql", "sqlserver"},
                keep=False,
                keep_db=False,
                stop_db=True,
            ),
            {"postgresql", "mysql", "sqlserver"},
        )

    def test_keep_overrides_stop_db(self):
        self.assertEqual(
            smoke.select_dbs_to_stop(
                started_by_matrix={"postgresql"},
                used_external={"postgresql"},
                keep=True,
                keep_db=False,
                stop_db=True,
            ),
            set(),
        )

    def test_keep_db_overrides_stop_db_via_mutex_policy(self):
        # CLI makes these mutually exclusive; policy still prefers keep_db.
        self.assertEqual(
            smoke.select_dbs_to_stop(
                started_by_matrix={"mysql"},
                used_external={"mysql"},
                keep=False,
                keep_db=True,
                stop_db=True,
            ),
            set(),
        )

    def test_started_unknown_to_used_is_ignored(self):
        # Defensive: only stop DBs that were part of this matrix selection.
        self.assertEqual(
            smoke.select_dbs_to_stop(
                started_by_matrix={"postgresql", "mysql"},
                used_external={"postgresql"},
                keep=False,
                keep_db=False,
                stop_db=False,
            ),
            {"postgresql"},
        )


class DryRunCliTests(unittest.TestCase):
    def _stub_repo(self, root: Path) -> None:
        target = root / "modules" / "perc-distribution-tree" / "target"
        target.mkdir(parents=True)
        # Exact customer-shipped assembly name (not *-SNAPSHOT.jar).
        (target / "perc-distribution-tree.jar").write_bytes(b"stub-jar-content")
        (root / "docker" / "logs").mkdir(parents=True)
        (root / "docker" / "matrix").mkdir(parents=True)
        (root / "docker" / "matrix" / "Dockerfile").write_text(
            "FROM scratch\n", encoding="utf-8"
        )
        (root / "docker-compose.yml").write_text("services: {}\n", encoding="utf-8")
        # Credentials for external DB matrix cells (mirrors .env.compose.example).
        # Placeholders only — never real secrets (matrix harness unit tests).
        (root / ".env.compose.example").write_text(
            "POSTGRES_PASSWORD=test-local-only\n"  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
            "MYSQL_PASSWORD=test-local-only\n"  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
            "MSSQL_SA_PASSWORD=test-local-only\n"  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
            "ORACLE_APP_PASSWORD=test-local-only\n"  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
            "ORACLE_PASSWORD=test-local-only\n",  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
            encoding="utf-8",
        )

    def test_dry_run_exits_zero_for_h2(self):
        # dry-run still needs a jar on disk for resolve in run_cell —
        # dry-run path resolves jar before docker; create a stub tree.
        # --skip-preflight: this case exercises cell/docker planning, not
        # the rebuild-chain gate (see CmsPreflightGateTests).
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self._stub_repo(root)
            rc = smoke.main(
                [
                    "--repo-root",
                    str(root),
                    "--product",
                    "cms",
                    "--db",
                    "h2",
                    "--dry-run",
                    "--skip-image-build",
                    "--skip-preflight",
                ]
            )
            self.assertEqual(rc, 0)

    def test_dry_run_postgresql_exits_zero(self):
        """External DB path exercises start/stop planning without live Docker."""
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self._stub_repo(root)
            rc = smoke.main(
                [
                    "--repo-root",
                    str(root),
                    "--product",
                    "cms",
                    "--db",
                    "postgresql",
                    "--dry-run",
                    "--skip-image-build",
                    "--skip-preflight",
                ]
            )
            self.assertEqual(rc, 0)

    def test_dry_run_oracle_exits_zero(self):
        """Oracle cell accepted by CLI; dry-run exercises compose port pin (#1508)."""
        import io
        from contextlib import redirect_stdout

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self._stub_repo(root)
            os.environ["ORACLE_PORT"] = "11521"
            self.addCleanup(lambda: os.environ.pop("ORACLE_PORT", None))
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = smoke.main(
                    [
                        "--repo-root",
                        str(root),
                        "--product",
                        "cms",
                        "--db",
                        "oracle",
                        "--dry-run",
                        "--skip-image-build",
                        "--skip-preflight",
                    ]
                )
            self.assertEqual(rc, 0)
            self.assertIn("ORACLE_PORT=11521", buf.getvalue())

    def test_parse_csv_accepts_oracle(self):
        self.assertEqual(
            smoke.parse_csv("oracle", smoke.DB_TYPES, "db"),
            ["oracle"],
        )

    def test_keep_db_and_stop_db_are_mutually_exclusive(self):
        with self.assertRaises(SystemExit) as ctx:
            smoke._build_parser().parse_args(["--keep-db", "--stop-db"])
        self.assertNotEqual(ctx.exception.code, 0)


class CmsPreflightGateTests(unittest.TestCase):
    """#2531 — matrix CMS path refuses STALE rebuild-chain (strict + skip)."""

    # Shared payload so content-hash mode (#2532) treats m2 jar and WAR entry
    # as FRESH when mtimes also allow it.
    _SITEMANAGE_PAYLOAD = b"sitemanage-preflight-test-payload-v1"

    def _touch(self, path: Path, mtime: float) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(self._SITEMANAGE_PAYLOAD)
        os.utime(path, (mtime, mtime))

    def _make_war(self, war_path: Path, mtime: float | None = None) -> None:
        import zipfile

        war_path.parent.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(war_path, "w") as zf:
            zf.writestr(
                "WEB-INF/lib/sitemanage-8.2.0-SNAPSHOT.jar",
                self._SITEMANAGE_PAYLOAD,
            )
        if mtime is not None:
            os.utime(war_path, (mtime, mtime))

    def _layout(self, root: Path) -> tuple[Path, Path]:
        """Return (repo, m2) under root with matrix CMS jar layout."""
        repo = root / "repo"
        m2 = root / "m2"
        target = repo / "modules" / "perc-distribution-tree" / "target"
        target.mkdir(parents=True)
        (target / "perc-distribution-tree.jar").write_bytes(b"stub-jar-content")
        (repo / "docker" / "logs").mkdir(parents=True)
        (repo / "docker" / "matrix").mkdir(parents=True)
        (repo / "docker" / "matrix" / "Dockerfile").write_text(
            "FROM scratch\n", encoding="utf-8"
        )
        (repo / "docker-compose.yml").write_text("services: {}\n", encoding="utf-8")
        (repo / ".env.compose.example").write_text(
            "POSTGRES_PASSWORD=test-local-only\n"  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
            "MYSQL_PASSWORD=test-local-only\n"  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
            "MSSQL_SA_PASSWORD=test-local-only\n"  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
            "ORACLE_APP_PASSWORD=test-local-only\n"  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
            "ORACLE_PASSWORD=test-local-only\n",  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
            encoding="utf-8",
        )
        (repo / "WebUI" / "target").mkdir(parents=True)
        (m2 / "com" / "percussion" / "sitemanage" / "sitemanage").mkdir(parents=True)
        return repo, m2

    def test_check_cms_rebuild_preflight_stale(self):
        import zipfile

        with tempfile.TemporaryDirectory() as td:
            repo, m2 = self._layout(Path(td))
            jar = (
                m2
                / "com"
                / "percussion"
                / "sitemanage"
                / "sitemanage"
                / "sitemanage-8.2.0-SNAPSHOT.jar"
            )
            war = repo / "WebUI" / "target" / "perc-web-ui-8.2.0-SNAPSHOT.war"
            # Content-hash primary (#2532): different jar vs WAR-entry bytes → STALE.
            self._touch(jar, 300)
            with zipfile.ZipFile(war, "w") as zf:
                zf.writestr(
                    "WEB-INF/lib/sitemanage-8.2.0-SNAPSHOT.jar",
                    b"stale-war-entry-different-bytes",
                )
            os.utime(war, (200, 200))
            ok, report = smoke.check_cms_rebuild_preflight(repo, m2)
            self.assertFalse(ok)
            self.assertIn("STALE", report)

    def test_check_cms_rebuild_preflight_fresh(self):
        with tempfile.TemporaryDirectory() as td:
            repo, m2 = self._layout(Path(td))
            jar = (
                m2
                / "com"
                / "percussion"
                / "sitemanage"
                / "sitemanage"
                / "sitemanage-8.2.0-SNAPSHOT.jar"
            )
            war = repo / "WebUI" / "target" / "perc-web-ui-8.2.0-SNAPSHOT.war"
            self._make_war(war)
            self._touch(jar, 200)
            os.utime(war, (300, 300))
            ok, report = smoke.check_cms_rebuild_preflight(repo, m2)
            self.assertTrue(ok)
            self.assertIn("FRESH", report)

    def test_check_cms_rebuild_preflight_corrupt_war(self):
        """Zero-byte / truncated WAR must not traceback; refuse as STALE (#2531)."""
        with tempfile.TemporaryDirectory() as td:
            repo, m2 = self._layout(Path(td))
            jar = (
                m2
                / "com"
                / "percussion"
                / "sitemanage"
                / "sitemanage"
                / "sitemanage-8.2.0-SNAPSHOT.jar"
            )
            war = repo / "WebUI" / "target" / "perc-web-ui-8.2.0-SNAPSHOT.war"
            # Corrupt: not a zip (empty or truncated garbage). qa_preflight
            # swallows BadZipFile and reports war:sitemanage missing → STALE;
            # matrix wrapper also catches raised BadZipFile if that changes.
            war.write_bytes(b"not-a-zip")
            self._touch(jar, 300)
            ok, report = smoke.check_cms_rebuild_preflight(repo, m2)
            self.assertFalse(ok)
            self.assertIn("STALE", report)


    def test_main_refuses_corrupt_war_before_cells(self):
        """main() must RESULT:FAIL matrix-preflight on corrupt WAR, not crash."""
        import io
        from contextlib import redirect_stdout

        with tempfile.TemporaryDirectory() as td:
            repo, m2 = self._layout(Path(td))
            jar = (
                m2
                / "com"
                / "percussion"
                / "sitemanage"
                / "sitemanage"
                / "sitemanage-8.2.0-SNAPSHOT.jar"
            )
            war = repo / "WebUI" / "target" / "perc-web-ui-8.2.0-SNAPSHOT.war"
            war.write_bytes(b"")  # zero-byte WAR
            self._touch(jar, 300)
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = smoke.main(
                    [
                        "--repo-root",
                        str(repo),
                        "--m2-root",
                        str(m2),
                        "--product",
                        "cms",
                        "--db",
                        "h2",
                        "--dry-run",
                        "--skip-image-build",
                    ]
                )
            out = buf.getvalue()
            self.assertEqual(rc, smoke.EXIT_CELL_FAILED)
            self.assertIn("matrix-preflight", out)
            self.assertIn(smoke.DETAIL_PREFLIGHT_STALE, out)
            self.assertIn("RESULT:FAIL", out)

    def test_main_refuses_stale_cms_before_cells(self):
        import io
        import zipfile
        from contextlib import redirect_stdout

        with tempfile.TemporaryDirectory() as td:
            repo, m2 = self._layout(Path(td))
            jar = (
                m2
                / "com"
                / "percussion"
                / "sitemanage"
                / "sitemanage"
                / "sitemanage-8.2.0-SNAPSHOT.jar"
            )
            war = repo / "WebUI" / "target" / "perc-web-ui-8.2.0-SNAPSHOT.war"
            self._touch(jar, 300)
            with zipfile.ZipFile(war, "w") as zf:
                zf.writestr(
                    "WEB-INF/lib/sitemanage-8.2.0-SNAPSHOT.jar",
                    b"stale-war-entry-different-bytes",
                )
            os.utime(war, (200, 200))
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = smoke.main(
                    [
                        "--repo-root",
                        str(repo),
                        "--m2-root",
                        str(m2),
                        "--product",
                        "cms",
                        "--db",
                        "h2",
                        "--dry-run",
                        "--skip-image-build",
                    ]
                )
            out = buf.getvalue()
            self.assertEqual(rc, smoke.EXIT_CELL_FAILED)
            self.assertIn("STALE", out)
            self.assertIn("matrix-preflight", out)
            self.assertIn(smoke.DETAIL_PREFLIGHT_STALE, out)

    def test_main_skip_preflight_allows_stale(self):
        import io
        import zipfile
        from contextlib import redirect_stdout

        with tempfile.TemporaryDirectory() as td:
            repo, m2 = self._layout(Path(td))
            jar = (
                m2
                / "com"
                / "percussion"
                / "sitemanage"
                / "sitemanage"
                / "sitemanage-8.2.0-SNAPSHOT.jar"
            )
            war = repo / "WebUI" / "target" / "perc-web-ui-8.2.0-SNAPSHOT.war"
            self._touch(jar, 300)
            with zipfile.ZipFile(war, "w") as zf:
                zf.writestr(
                    "WEB-INF/lib/sitemanage-8.2.0-SNAPSHOT.jar",
                    b"stale-war-entry-different-bytes",
                )
            os.utime(war, (200, 200))
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = smoke.main(
                    [
                        "--repo-root",
                        str(repo),
                        "--m2-root",
                        str(m2),
                        "--product",
                        "cms",
                        "--db",
                        "h2",
                        "--dry-run",
                        "--skip-image-build",
                        "--skip-preflight",
                    ]
                )
            out = buf.getvalue()
            self.assertEqual(rc, 0)
            self.assertIn("skip-preflight", out)
            self.assertNotIn("matrix-preflight", out)

    def test_main_fresh_preflight_continues_dry_run(self):
        import io
        from contextlib import redirect_stdout

        with tempfile.TemporaryDirectory() as td:
            repo, m2 = self._layout(Path(td))
            jar = (
                m2
                / "com"
                / "percussion"
                / "sitemanage"
                / "sitemanage"
                / "sitemanage-8.2.0-SNAPSHOT.jar"
            )
            war = repo / "WebUI" / "target" / "perc-web-ui-8.2.0-SNAPSHOT.war"
            self._make_war(war)
            self._touch(jar, 200)
            os.utime(war, (300, 300))
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = smoke.main(
                    [
                        "--repo-root",
                        str(repo),
                        "--m2-root",
                        str(m2),
                        "--product",
                        "cms",
                        "--db",
                        "h2",
                        "--dry-run",
                        "--skip-image-build",
                    ]
                )
            out = buf.getvalue()
            self.assertEqual(rc, 0)
            self.assertIn("FRESH", out)
            self.assertIn("RESULT:OK STEP:matrix", out)

    def test_main_dts_only_skips_preflight_gate(self):
        """DTS product path does not require WebUI WAR preflight."""
        import io
        from contextlib import redirect_stdout

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            # DTS installer jar only; no WebUI / m2 — would be STALE for CMS.
            dts_target = (
                root
                / "deliverytiersuite"
                / "delivery-tier-suite"
                / "delivery-tier-distribution"
                / "target"
            )
            dts_target.mkdir(parents=True)
            (dts_target / "delivery-tier-distribution.jar").write_bytes(b"dts-stub")
            (root / "docker" / "logs").mkdir(parents=True)
            (root / "docker" / "matrix").mkdir(parents=True)
            (root / "docker" / "matrix" / "Dockerfile").write_text(
                "FROM scratch\n", encoding="utf-8"
            )
            (root / "docker-compose.yml").write_text("services: {}\n", encoding="utf-8")
            (root / ".env.compose.example").write_text(
                "POSTGRES_PASSWORD=test-local-only\n",  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
                encoding="utf-8",
            )
            empty_m2 = root / "empty-m2"
            empty_m2.mkdir()
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = smoke.main(
                    [
                        "--repo-root",
                        str(root),
                        "--m2-root",
                        str(empty_m2),
                        "--product",
                        "dts",
                        "--db",
                        "h2",
                        "--dry-run",
                        "--skip-image-build",
                    ]
                )
            out = buf.getvalue()
            self.assertEqual(rc, 0)
            self.assertNotIn("matrix-preflight", out)
            self.assertNotIn("STALE", out)

    def test_parser_exposes_skip_preflight_and_m2_root(self):
        fake_m2 = str(_fixture_path("fake-m2"))
        args = smoke._build_parser().parse_args(
            ["--skip-preflight", "--m2-root", fake_m2]
        )
        self.assertTrue(args.skip_preflight)
        self.assertEqual(args.m2_root, Path(fake_m2))


class CellSuffixIsolationTests(unittest.TestCase):
    """Issue #6704: --cell-suffix / PERC_QA_CELL_SUFFIX scopes matrix cell
    container names so parallel shards no longer share (and rm -f) one
    fixed name."""

    def setUp(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)

    def test_default_cell_names_unchanged(self):
        cell = smoke.CellSpec(product="cms", db_type="h2")
        self.assertEqual(smoke.cell_container_name(cell), "perc-matrix-cms-h2")
        dts = smoke.CellSpec(product="dts", db_type="h2")
        self.assertEqual(smoke.cell_container_name(dts), "perc-matrix-dts-h2")

    def test_env_suffix_scopes_cell_names(self):
        os.environ["PERC_QA_CELL_SUFFIX"] = "qa-a"
        self.assertEqual(
            smoke.cell_container_name(smoke.CellSpec("cms", "h2")),
            "perc-matrix-cms-h2-qa-a",
        )
        self.assertEqual(
            smoke.cell_container_name(smoke.CellSpec("dts", "h2")),
            "perc-matrix-dts-h2-qa-a",
        )

    def test_explicit_suffix_wins_over_env(self):
        os.environ["PERC_QA_CELL_SUFFIX"] = "from-env"
        self.assertEqual(
            smoke.cell_container_name(smoke.CellSpec("cms", "h2"), suffix="flag"),
            "perc-matrix-cms-h2-flag",
        )

    def test_suffix_sanitizes_to_safe_docker_fragment(self):
        self.assertEqual(smoke.sanitize_cell_suffix(None), "")
        self.assertEqual(smoke.sanitize_cell_suffix(" Qa B "), "qab")
        self.assertEqual(
            smoke.suffixed_cell_container_name("cms-h2", "QA_A/x"), "perc-matrix-cms-h2-qaax"
        )
        self.assertEqual(
            smoke.suffixed_cell_container_name("cms-h2", ""), "perc-matrix-cms-h2"
        )

    def test_parser_exposes_cell_suffix(self):
        args = smoke._build_parser().parse_args(
            ["--product", "cms", "--db", "h2", "--cell-suffix", "qa-b"]
        )
        self.assertEqual(args.cell_suffix, "qa-b")
        args = smoke._build_parser().parse_args(
            ["--product", "cms", "--db", "h2"]
        )
        self.assertIsNone(args.cell_suffix)

    def test_run_cell_dry_run_keeps_suffixed_container_name(self):
        # run_cell must address (and pre-rm) the suffixed cell only —
        # never the sibling-owned fixed name.
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            target = root / "modules" / "perc-distribution-tree" / "target"
            target.mkdir(parents=True)
            (target / "perc-distribution-tree.jar").write_bytes(b"stub-jar-content")
            log_dir = root / "docker" / "logs"
            log_dir.mkdir(parents=True)
            db_services = smoke.build_db_services({})
            result = smoke.run_cell(
                smoke.CellSpec(product="cms", db_type="h2"),
                repo_root=root,
                compose_file=root / "docker-compose.yml",
                keep=True,
                probe_timeout=5,
                dry_run=True,
                log_dir=log_dir,
                db_services=db_services,
                cell_suffix="qa-a",
            )
            self.assertEqual(result.status, "pass")
            self.assertEqual(result.container_name, "perc-matrix-cms-h2-qa-a")


class StartDbOutcomePinTests(unittest.TestCase):
    """#6780 pins: start_db lifecycle outcomes (captured pre-decomposition)."""

    def setUp(self):
        _clear_port_env()
        self.addCleanup(_clear_port_env)
        self._db_services = smoke.build_db_services({})

    def test_h2_returns_none_without_docker(self):
        self.assertIsNone(
            smoke.start_db(
                _UNUSED_ROOT,
                _UNUSED_COMPOSE,
                "h2",
                dry_run=True,
                db_services=self._db_services,
            )
        )

    def test_dry_run_reports_started_and_pins_env(self):
        started = smoke.start_db(
            _UNUSED_ROOT,
            _UNUSED_COMPOSE,
            "postgresql",
            dry_run=True,
            db_services=self._db_services,
        )
        self.assertTrue(started)
        self.assertTrue(os.environ.get("POSTGRES_PORT", "").isdigit())

    def test_already_running_returns_false(self):
        import subprocess as _subprocess
        import unittest.mock

        with unittest.mock.patch.object(
            smoke, "_docker_container_running", return_value=True
        ), unittest.mock.patch.object(
            smoke,
            "_run",
            return_value=_subprocess.CompletedProcess([], 0, "", ""),
        ):
            started = smoke.start_db(
                _UNUSED_ROOT,
                _UNUSED_COMPOSE,
                "postgresql",
                dry_run=False,
                db_services=self._db_services,
            )
        self.assertFalse(started)

    def test_unhealthy_wait_raises_runtime_error(self):
        import subprocess as _subprocess
        import unittest.mock

        services = smoke.build_db_services({})
        with unittest.mock.patch.object(
            smoke, "_docker_container_running", return_value=False
        ), unittest.mock.patch.object(
            smoke,
            "_run",
            return_value=_subprocess.CompletedProcess([], 0, "", ""),
        ), unittest.mock.patch.object(
            smoke, "wait_for_container_healthy", return_value=(False, "pin-detail")
        ):
            with self.assertRaises(RuntimeError) as ctx:
                smoke.start_db(
                    _UNUSED_ROOT,
                    _UNUSED_COMPOSE,
                    "oracle",
                    dry_run=False,
                    db_services=services,
                )
        self.assertIn("pin-detail", str(ctx.exception))


class WaitForHttpOutcomePinTests(unittest.TestCase):
    """#6780 pins: exact wait_for_http (ok, detail) outcomes pre-decomposition."""

    def setUp(self):
        self._slog = unittest.mock.patch.object(
            smoke, "_docker_read_server_log", return_value=""
        ) if hasattr(unittest, "mock") else None
        if self._slog is None:
            import unittest.mock as _m

            self._slog = _m.patch.object(
                smoke, "_docker_read_server_log", return_value=""
            )
        self._slog.start()
        self.addCleanup(self._slog.stop)

    def _resp(self, code):
        import unittest.mock as _m

        resp = _m.MagicMock()
        resp.getcode.return_value = code
        resp.__enter__.return_value = resp
        resp.__exit__.return_value = False
        return resp

    def test_http_error_ready_code_returns_success(self):
        import unittest.mock
        import urllib.error

        err = urllib.error.HTTPError(
            "http://127.0.0.1:9993/Rhythmyx/login", 403, "Forbidden", {}, None
        )
        with unittest.mock.patch.object(
            smoke.urllib.request, "urlopen", side_effect=err
        ):
            ok, detail = smoke.wait_for_http(
                "http://127.0.0.1:9993/Rhythmyx/login",
                timeout_seconds=30,
                dry_run=False,
                container_name=None,
            )
        self.assertTrue(ok)
        self.assertEqual(detail, "HTTP 403")

    def test_zero_timeout_returns_timeout_without_http(self):
        import unittest.mock

        with unittest.mock.patch.object(
            smoke.urllib.request, "urlopen"
        ) as mock_http:
            ok, detail = smoke.wait_for_http(
                "http://127.0.0.1:9993/Rhythmyx/login",
                timeout_seconds=0,
                dry_run=False,
                container_name=None,
            )
        self.assertFalse(ok)
        self.assertEqual(detail, "timeout")
        mock_http.assert_not_called()

    def test_zero_timeout_with_container_reports_last_timeout(self):
        import unittest.mock

        dead = "WARN [WebAppContext] Failed startup of context Rhythmyx\n"
        with unittest.mock.patch.object(
            smoke, "_docker_logs_tail", return_value=dead
        ):
            ok, detail = smoke.wait_for_http(
                "http://127.0.0.1:9993/Rhythmyx/login",
                timeout_seconds=0,
                dry_run=False,
                container_name="perc-matrix-cms-h2",
            )
        self.assertFalse(ok)
        self.assertIn("rhythmyx_context_failed", detail)
        self.assertIn("last=timeout", detail)

    def test_transient_url_error_records_last_message(self):
        import unittest.mock
        import urllib.error

        times = iter([100.0, 100.0, 200.0])
        with unittest.mock.patch.object(
            smoke.urllib.request,
            "urlopen",
            side_effect=urllib.error.URLError("pin-boom"),
        ), unittest.mock.patch.object(
            smoke.time, "sleep"
        ), unittest.mock.patch.object(
            smoke.time, "time", side_effect=lambda: next(times)
        ):
            ok, detail = smoke.wait_for_http(
                "http://127.0.0.1:9993/Rhythmyx/login",
                timeout_seconds=30,
                dry_run=False,
                container_name=None,
            )
        self.assertFalse(ok)
        self.assertIn("pin-boom", detail)

    def test_http_500_then_200_recovers(self):
        import unittest.mock
        import urllib.error

        err = urllib.error.HTTPError(
            "http://127.0.0.1:9993/Rhythmyx/login", 500, "Server Error", {}, None
        )
        times = iter([100.0, 100.0, 100.0, 200.0])
        with unittest.mock.patch.object(
            smoke.urllib.request, "urlopen", side_effect=[err, self._resp(200)]
        ), unittest.mock.patch.object(
            smoke.time, "sleep"
        ), unittest.mock.patch.object(
            smoke.time, "time", side_effect=lambda: next(times)
        ):
            ok, detail = smoke.wait_for_http(
                "http://127.0.0.1:9993/Rhythmyx/login",
                timeout_seconds=30,
                dry_run=False,
                container_name=None,
            )
        self.assertTrue(ok)
        self.assertEqual(detail, "HTTP 200")


class RunCellOutcomePinTests(unittest.TestCase):
    """#6780 pins: run_cell CellResult outcomes pre-decomposition."""

    def setUp(self):
        _clear_port_env()
        self._saved_env = dict(os.environ)
        self.addCleanup(self._restore_env)
        self._db_services = smoke.build_db_services({})

    def _restore_env(self):
        os.environ.clear()
        os.environ.update(self._saved_env)

    def _stub_jar(self, root: Path) -> None:
        target = root / "modules" / "perc-distribution-tree" / "target"
        target.mkdir(parents=True)
        (target / "perc-distribution-tree.jar").write_bytes(b"stub-jar-content")

    def _cell(self, product="cms", db_type="h2"):
        return smoke.CellSpec(product=product, db_type=db_type)

    def _run_kwargs(self, root: Path, **over):
        kw = dict(
            repo_root=root,
            compose_file=root / "docker-compose.yml",
            keep=False,
            probe_timeout=30,
            dry_run=True,
            log_dir=root / "logs",
            db_services=self._db_services,
        )
        kw.update(over)
        return kw

    def test_dry_run_h2_passes_with_dry_run_detail(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self._stub_jar(root)
            (root / "logs").mkdir()
            result = smoke.run_cell(self._cell(), **self._run_kwargs(root))
        self.assertEqual(result.status, "pass")
        self.assertEqual(result.detail, "dry-run")
        self.assertEqual(result.container_name, "")
        self.assertTrue(result.probe_url.startswith("http://127.0.0.1:"))
        self.assertTrue(result.log_path.endswith(".log"))

    def test_dry_run_keep_preserves_container_name(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self._stub_jar(root)
            (root / "logs").mkdir()
            result = smoke.run_cell(
                self._cell(), **self._run_kwargs(root, keep=True)
            )
        self.assertEqual(result.status, "pass")
        self.assertEqual(result.container_name, "perc-matrix-cms-h2")

    def test_missing_jar_fails(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            (root / "logs").mkdir()
            result = smoke.run_cell(self._cell(), **self._run_kwargs(root))
        self.assertEqual(result.status, "fail")
        self.assertIn("perc-distribution-tree.jar", result.detail)

    def test_start_db_error_fails(self):
        import unittest.mock

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self._stub_jar(root)
            (root / "logs").mkdir()
            with unittest.mock.patch.object(
                smoke, "start_db", side_effect=RuntimeError("pin-db-down")
            ):
                result = smoke.run_cell(self._cell(), **self._run_kwargs(root))
        self.assertEqual(result.status, "fail")
        self.assertEqual(result.detail, "pin-db-down")

    def test_docker_run_failure_fails(self):
        import subprocess as _subprocess
        import unittest.mock

        def _fake_run(argv, **kwargs):
            if list(argv)[:2] == ["docker", "run"]:
                raise _subprocess.CalledProcessError(1, argv)
            return _subprocess.CompletedProcess(argv, 0, stdout="", stderr="")

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self._stub_jar(root)
            (root / "logs").mkdir()
            with unittest.mock.patch.object(
                smoke, "_run", side_effect=_fake_run
            ):
                result = smoke.run_cell(
                    self._cell(), **self._run_kwargs(root, dry_run=False)
                )
        self.assertEqual(result.status, "fail")
        self.assertTrue(result.detail.startswith("docker run failed"))

    def test_probe_failure_fails_and_destroys(self):
        import subprocess as _subprocess
        import unittest.mock

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self._stub_jar(root)
            (root / "logs").mkdir()
            with unittest.mock.patch.object(
                smoke,
                "_run",
                return_value=_subprocess.CompletedProcess([], 0, "", ""),
            ), unittest.mock.patch.object(
                smoke, "wait_for_http", return_value=(False, "pin-probe-nope")
            ), unittest.mock.patch.object(
                smoke, "destroy_container"
            ) as mock_destroy:
                result = smoke.run_cell(
                    self._cell(), **self._run_kwargs(root, dry_run=False)
                )
        self.assertEqual(result.status, "fail")
        self.assertEqual(result.detail, "probe failed: pin-probe-nope")
        # Pre-run destroy plus post-failure teardown (keep=False).
        self.assertEqual(mock_destroy.call_count, 2)

    def test_probe_success_writes_cell_log(self):
        import subprocess as _subprocess
        import unittest.mock

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self._stub_jar(root)
            (root / "logs").mkdir()
            with unittest.mock.patch.object(
                smoke,
                "_run",
                return_value=_subprocess.CompletedProcess([], 0, "pin-out", ""),
            ), unittest.mock.patch.object(
                smoke, "wait_for_http", return_value=(True, "HTTP 200")
            ):
                result = smoke.run_cell(
                    self._cell(), **self._run_kwargs(root, dry_run=False)
                )
                self.assertEqual(result.status, "pass")
                self.assertEqual(result.detail, "HTTP 200")
                self.assertIn(
                    "pin-out",
                    Path(result.log_path).read_text(encoding="utf-8"),
                )


class MainOutcomePinTests(unittest.TestCase):
    """#6780 pins: main() exit codes + RESULT lines pre-decomposition."""

    def setUp(self):
        _clear_port_env()
        self._saved_env = dict(os.environ)
        self.addCleanup(self._restore_env)
        self._saved_services = {
            k: dict(v) for k, v in smoke.DB_SERVICES.items()
        }
        self.addCleanup(self._restore_services)

    def _restore_env(self):
        os.environ.clear()
        os.environ.update(self._saved_env)

    def _restore_services(self):
        smoke.DB_SERVICES.clear()
        smoke.DB_SERVICES.update(self._saved_services)

    def _stub_repo(self, root: Path, with_jar=True) -> None:
        if with_jar:
            target = root / "modules" / "perc-distribution-tree" / "target"
            target.mkdir(parents=True)
            (target / "perc-distribution-tree.jar").write_bytes(b"stub-jar-content")
        (root / "docker" / "logs").mkdir(parents=True)
        (root / ".env.compose.example").write_text(
            "POSTGRES_PASSWORD=test-local-only\n",  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6778, precedent #6569/#6610/#6341) - test-only placeholder, never a live credential.
            encoding="utf-8",
        )

    def _main(self, *argv):
        import io
        from contextlib import redirect_stdout

        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = smoke.main(list(argv))
        return rc, buf.getvalue()

    def test_invalid_product_fails_invocation(self):
        with tempfile.TemporaryDirectory() as td:
            rc, out = self._main(
                "--repo-root", str(Path(td)), "--product", "nope", "--dry-run"
            )
        self.assertEqual(rc, smoke.EXIT_INVOCATION)
        self.assertIn("RESULT:FAIL STEP:matrix LOG:", out)

    def test_missing_jar_fails_cell(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self._stub_repo(root, with_jar=False)
            rc, out = self._main(
                "--repo-root", str(root),
                "--product", "cms", "--db", "h2",
                "--dry-run", "--skip-image-build", "--skip-preflight",
            )
        self.assertEqual(rc, smoke.EXIT_CELL_FAILED)
        self.assertIn("RESULT:FAIL STEP:matrix", out)

    def test_dry_run_h2_ok_reports_result_ok(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self._stub_repo(root)
            rc, out = self._main(
                "--repo-root", str(root),
                "--product", "cms", "--db", "h2",
                "--dry-run", "--skip-image-build", "--skip-preflight",
            )
        self.assertEqual(rc, smoke.EXIT_OK)
        self.assertIn("RESULT:OK STEP:matrix LOG:", out)

    def test_docker_missing_fails_invocation(self):
        import unittest.mock

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self._stub_repo(root)
            with unittest.mock.patch.object(
                smoke.shutil, "which", return_value=None
            ):
                rc, out = self._main(
                    "--repo-root", str(root),
                    "--product", "cms", "--db", "h2",
                    "--skip-image-build", "--skip-preflight",
                )
        self.assertEqual(rc, smoke.EXIT_INVOCATION)
        self.assertIn("RESULT:FAIL STEP:matrix LOG:", out)

    def test_preflight_stale_refuses_matrix(self):
        import unittest.mock

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self._stub_repo(root)
            with unittest.mock.patch.object(
                smoke,
                "check_cms_rebuild_preflight",
                return_value=(False, "PREFLIGHT: pin-stale"),
            ):
                rc, out = self._main(
                    "--repo-root", str(root),
                    "--product", "cms", "--db", "h2",
                    "--dry-run", "--skip-image-build",
                )
        self.assertEqual(rc, smoke.EXIT_CELL_FAILED)
        self.assertIn("pin-stale", out)
        self.assertIn("preflight_stale", out)


class PlaceholderVocabularyGuardTests(unittest.TestCase):
    """Issue #6778: pin the secrets.heuristic adjudication for this module.

    Every ``*_PASSWORD`` fixture value literal in this test module must
    belong to the explicit inert-placeholder set below. Adding a new
    secret-looking literal fails the suite instead of silently growing
    the FP cluster.
    """

    _INERT_VALUES = frozenset(
        {
            "from-file",
            "quoted",
            "test-db-password",
            "test-local-only",
            # Synthetic per-db fixture token asserted in the oracle
            # docker-argv test (DB_PASSWORD plumbing); same placeholder
            # family as the pg/my/sa-secret dict inputs, never a credential.
            "ora-secret",
        }
    )

    def test_password_fixture_values_are_allowlisted_placeholders(self):
        import ast as _ast

        src = Path(__file__).read_text(encoding="utf-8")
        tree = _ast.parse(src)
        outside = []
        for node in _ast.walk(tree):
            if isinstance(node, _ast.Constant) and isinstance(node.value, str):
                for frag in node.value.split("\n"):
                    # NOTE: deliberately no KEY=value-shaped literal on
                    # these scanner lines (partition + word check are on
                    # separate lines) so the guard adds no new heuristic row.
                    key, sep, val = frag.partition("=")
                    if sep and "PASSWORD" in key.upper():
                        outside.append(val.strip().strip("'\""))
        self.assertTrue(outside, "expected placeholder fixtures to exist")
        for value in outside:
            self.assertIn(
                value,
                self._INERT_VALUES,
                "non-placeholder secret-looking value in "
                + Path(__file__).name,
            )

    def test_inert_values_look_synthetic(self):
        import re as _re

        for value in sorted(self._INERT_VALUES):
            self.assertTrue(
                _re.fullmatch(r"[a-z][a-z0-9-]*", value) is not None
                and len(value) <= 16,
                "inert placeholder must stay short/lowercase/hyphenated: "
                + str(len(value))
                + " chars",
            )


class SqlServerDatabaseInitTests(unittest.TestCase):
    """Tests for SQL Server percdb initialization (#7667)."""

    def test_sqlserver_meta_has_healthy_timeout(self):
        self.assertGreater(
            int(smoke._DB_SERVICE_BASE["sqlserver"].get("healthy_timeout") or "0"),
            0,
        )

    def test_ensure_sqlserver_database_invokes_sqlcmd_without_password_in_argv(self):
        import subprocess as _subprocess
        from unittest import mock

        captured = []

        def fake_run(argv, **kwargs):
            captured.append((list(argv), kwargs))
            return _subprocess.CompletedProcess(argv, 0, stdout="", stderr="")

        with mock.patch.object(smoke, "_run", side_effect=fake_run):
            smoke._ensure_sqlserver_database(
                "percussion-sqlserver",
                {"name": "percdb", "user": "sa"},
                dry_run=False,
            )

        self.assertEqual(len(captured), 1)
        argv, kwargs = captured[0]
        self.assertEqual(argv[:3], ["docker", "exec", "percussion-sqlserver"])
        self.assertTrue(kwargs.get("check"))
        joined = " ".join(argv)
        self.assertIn("IF DB_ID(N'percdb') IS NULL CREATE DATABASE [percdb]", joined)
        self.assertIn("$MSSQL_SA_PASSWORD", joined)
        self.assertIn(" -b ", joined)

    def test_ensure_sqlserver_database_rejects_invalid_db_name(self):
        with self.assertRaises(ValueError):
            smoke._ensure_sqlserver_database(
                "percussion-sqlserver",
                {"name": "percdb; DROP TABLE x", "user": "sa"},
                dry_run=True,
            )


if __name__ == "__main__":
    unittest.main()
