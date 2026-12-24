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
"""Unit tests for the QA OpenLDAP sidecar (issue #9026).

Covers: :mod:`qa_openldap_cell` pure surface (container naming, port
resolution order, unprivileged ``docker run`` argv, seed LDIF fixtures,
bind/search + user-auth probes, readiness wait, banner lines) and the
Compose ``openldap`` service contract (profile, healthcheck, seed mount,
no privileged/host-namespace/device flags). No docker, no network, no
real credentials — fixture values only.
"""

from __future__ import annotations

import importlib.util
import os
import sys
import tempfile
import unittest
import unittest.mock
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
REPO_ROOT = SCRIPTS.parent.parent
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

_LDAP_ENV_KEYS = (
    "QA_LDAP_HOST_PORT",
    "QA_LDAP_ADMIN_PASSWORD",
    "LDAP_ADMIN_PASSWORD",
    "QA_LDAP_CONTAINER",
    "LDAP_CONTAINER",
    "PERC_QA_CELL_SUFFIX",
)


def _clear_ldap_env() -> None:
    for key in _LDAP_ENV_KEYS:
        os.environ.pop(key, None)


def _load(path: Path, name: str):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


qoc = _load(SCRIPTS / "qa_openldap_cell.py", "qa_openldap_cell")


class ContainerNamingTests(unittest.TestCase):
    def setUp(self):
        _clear_ldap_env()

    def tearDown(self):
        _clear_ldap_env()

    def test_default_sidecar_name(self):
        self.assertEqual(qoc.openldap_container(), "perc-matrix-openldap-h2")

    def test_suffix_scopes_sidecar(self):
        self.assertEqual(
            qoc.openldap_container("qa-a"),
            "perc-matrix-openldap-h2-qa-a",
        )

    def test_seed_file_uses_path_join(self):
        repo = Path(tempfile.gettempdir()) / "repo"
        self.assertEqual(
            qoc.openldap_seed_file(repo),
            repo / "docker" / "openldap" / "seed.ldif",
        )

    def test_admin_password_default_and_env_override(self):
        self.assertEqual(
            qoc.openldap_admin_password(),
            qoc.DEFAULT_LDAP_ADMIN_PASSWORD,
        )
        os.environ["QA_LDAP_ADMIN_PASSWORD"] = "override-fixture"
        self.assertEqual(qoc.openldap_admin_password(), "override-fixture")


class PortResolutionTests(unittest.TestCase):
    def setUp(self):
        _clear_ldap_env()

    def tearDown(self):
        _clear_ldap_env()

    def test_env_wins(self):
        os.environ["QA_LDAP_HOST_PORT"] = "11389"
        port, source = qoc.resolve_qa_ldap_host_port(Path.cwd())
        self.assertEqual((port, source), (11389, "env"))

    def test_docker_publish_second(self):
        with unittest.mock.patch.object(
            qoc, "_docker_port", return_value=12389
        ):
            port, source = qoc.resolve_qa_ldap_host_port(
                Path.cwd(), container="some-ldap"
            )
        self.assertEqual((port, source), (12389, "docker"))

    def test_qa_up_log_third(self):
        with unittest.mock.patch.object(
            qoc, "_docker_port", return_value=None
        ), unittest.mock.patch.object(
            qoc, "_latest_qa_up_log_ldap_port", return_value=13389
        ):
            port, source = qoc.resolve_qa_ldap_host_port(Path.cwd())
        self.assertEqual((port, source), (13389, "qa-up-log"))

    def test_preferred_when_free(self):
        with unittest.mock.patch.object(
            qoc, "_docker_port", return_value=None
        ), unittest.mock.patch.object(
            qoc, "_latest_qa_up_log_ldap_port", return_value=None
        ), unittest.mock.patch(
            "perc_host_ports.is_port_free", return_value=True
        ):
            port, source = qoc.resolve_qa_ldap_host_port(Path.cwd())
        self.assertEqual((port, source), (1389, "preferred"))

    def test_log_line_parsing(self):
        body = (
            "QA_CMS_HOST_PORT=19993\n"
            "QA_LDAP_HOST_PORT=11389\n"
        )
        self.assertEqual(
            qoc._QA_UP_LOG_LDAP_PORT_RE.findall(body), ["11389"]
        )
        with tempfile.TemporaryDirectory() as td:
            logs = Path(td) / "docker" / "logs"
            logs.mkdir(parents=True)
            (logs / "qa-up-20261224-000000.log").write_text(
                "QA_LDAP_HOST_PORT=11389\n", encoding="utf-8"
            )
            self.assertEqual(
                qoc._latest_qa_up_log_ldap_port(Path(td)), 11389
            )

    def test_ensure_pins_env(self):
        with unittest.mock.patch.object(
            qoc, "resolve_qa_ldap_host_port", return_value=(14389, "env")
        ):
            self.assertEqual(qoc.ensure_qa_ldap_host_port(), 14389)
        self.assertEqual(os.environ.get("QA_LDAP_HOST_PORT"), "14389")


class RunArgvTests(unittest.TestCase):
    def test_argv_shape_and_unprivileged(self):
        seed = Path(tempfile.gettempdir()) / "repo" / "docker" / "openldap" / "seed.ldif"
        admin_password = "fixture-admin-pw"
        argv = qoc.build_openldap_run_argv(
            container="perc-matrix-openldap-h2",
            network="perc-matrix-net",
            host_port=1389,
            seed_file=seed,
            admin_password=admin_password,
        )
        text = " ".join(argv)
        self.assertEqual(
            argv[:7],
            [
                "docker",
                "run",
                "-d",
                "--name",
                "perc-matrix-openldap-h2",
                "--network",
                "perc-matrix-net",
            ],
        )
        self.assertIn("1389:389", text)
        self.assertIn("LDAP_ORGANISATION=Percussion QA", text)
        self.assertIn("LDAP_DOMAIN=percussion.local", text)
        self.assertIn(f"LDAP_ADMIN_PASSWORD={admin_password}", text)
        self.assertIn("LDAP_TLS=false", text)
        self.assertIn(
            f"{seed}:{qoc.LDAP_SEED_CONTAINER_PATH}:ro",
            text,
        )
        self.assertIn("--health-cmd", argv)
        self.assertIn(qoc.LDAP_IMAGE, argv)
        self.assertEqual(argv[-1], "--copy-service")
        # No privileged / host namespace / device / host-mount flags.
        for forbidden in (
            "--privileged",
            "--pid=host",
            "--cgroupns=host",
            "--net=host",
            "--device",
            "--cap-add",
            "--security-opt",
        ):
            self.assertNotIn(forbidden, argv)

    def test_health_cmd_uses_env_not_literal_password(self):
        self.assertIn("$LDAP_ADMIN_PASSWORD", qoc.LDAP_HEALTH_CMD)
        self.assertNotIn(qoc.DEFAULT_LDAP_ADMIN_PASSWORD, qoc.LDAP_HEALTH_CMD)

    def test_unprivileged_guard_rejects_each_forbidden_form(self):
        bad_argv = [
            ["docker", "run", "--privileged", "img"],
            ["docker", "run", "--pid=host", "img"],
            ["docker", "run", "--cgroupns=host", "img"],
            ["docker", "run", "--net=host", "img"],
            ["docker", "run", "--device=/dev/tty0", "img"],
            ["docker", "run", "--device", "/dev/tty0", "img"],
            ["docker", "run", "--cap-add", "SYS_ADMIN", "img"],
            [
                "docker",
                "run",
                "-v",
                "/sys/fs/cgroup:/sys/fs/cgroup:rw",
                "img",
            ],
            ["docker", "run", "-v", "/dev:/dev", "img"],
        ]
        for argv in bad_argv:
            with self.subTest(argv=argv):
                with self.assertRaises(ValueError):
                    qoc.assert_unprivileged_run_argv(argv)

    def test_unprivileged_guard_allows_built_argv(self):
        argv = qoc.build_openldap_run_argv(
            container="c",
            network="perc-matrix-net",
            host_port=1389,
            seed_file=Path("seed.ldif"),
            admin_password="fixture-pw",
        )
        qoc.assert_unprivileged_run_argv(argv)


class SeedFixtureTests(unittest.TestCase):
    def _seed_text(self) -> str:
        return (
            REPO_ROOT / "docker" / "openldap" / "seed.ldif"
        ).read_text(encoding="utf-8")

    def test_seed_defines_ous_users_and_groups(self):
        text = self._seed_text()
        for expected in (
            "dn: ou=users,dc=percussion,dc=local",
            "dn: ou=groups,dc=percussion,dc=local",
            f"dn: {qoc.LDAP_SEED_USER_DN}",
            "dn: uid=qa.ldap.editor,ou=users,dc=percussion,dc=local",
            "dn: cn=qa-ldap-users,ou=groups,dc=percussion,dc=local",
            "dn: cn=qa-ldap-admins,ou=groups,dc=percussion,dc=local",
            "uid: qa.ldap.user",
            "mail: qa.ldap.user@percussion.local",
            f"member: {qoc.LDAP_SEED_USER_DN}",
        ):
            self.assertIn(expected, text)

    def test_seed_is_deterministic_lf_with_fixture_passwords(self):
        raw = (
            REPO_ROOT / "docker" / "openldap" / "seed.ldif"
        ).read_bytes().decode("utf-8")
        self.assertNotIn("\r\n", raw)
        self.assertIn(f"userPassword: {qoc.LDAP_SEED_USER_PASSWORD}", raw)


class ComposeServiceTests(unittest.TestCase):
    def _compose_text(self) -> str:
        return (REPO_ROOT / "docker-compose.yml").read_text(encoding="utf-8")

    def test_openldap_service_profile_image_seed_and_healthcheck(self):
        text = self._compose_text()
        idx = text.find("  openldap:")
        self.assertGreater(idx, -1, "openldap service missing")
        block = text[idx:]
        self.assertIn("image: osixia/openldap:1.5.0", block)
        self.assertIn("container_name: percussion-openldap", block)
        self.assertIn("- openldap", block)
        self.assertIn("LDAP_DOMAIN: percussion.local", block)
        self.assertIn("LDAP_TLS:", block)
        self.assertIn(
            "./docker/openldap/seed.ldif:"
            "/container/service/slapd/assets/config/bootstrap/ldif/"
            "custom/50-qa-seed.ldif:ro",
            block,
        )
        self.assertIn("--copy-service", block)
        self.assertIn("healthcheck:", block)
        self.assertIn("ldapsearch", block)

    def test_openldap_service_has_no_privileged_container_settings(self):
        text = self._compose_text()
        idx = text.find("  openldap:")
        self.assertGreater(idx, -1)
        block = text[idx:]
        self.assertNotIn("privileged:", block)
        self.assertNotIn("cgroupns:", block)
        self.assertNotIn("pid:", block)
        self.assertNotIn("devices:", block)
        self.assertNotIn("/sys/fs/cgroup", block)

    def test_cms_dev_env_exposes_ldap_network_defaults(self):
        text = self._compose_text()
        self.assertIn("LDAP_URL: ${LDAP_URL:-ldap://openldap:389}", text)
        self.assertIn(
            "LDAP_BASE_DN: ${LDAP_BASE_DN:-dc=percussion,dc=local}", text
        )
        self.assertIn(
            "LDAP_ADMIN_DN: ${LDAP_ADMIN_DN:-cn=admin,dc=percussion,dc=local}",
            text,
        )


class ProbeHelperTests(unittest.TestCase):
    def test_ldapsearch_argv(self):
        argv = qoc.ldapsearch_argv(
            "ldap-cell",
            bind_dn=qoc.LDAP_ADMIN_DN,
            password="pw",
            base_dn=qoc.LDAP_BASE_DN,
            query="(uid=qa.ldap.user)",
        )
        self.assertEqual(argv[:4], ["docker", "exec", "ldap-cell", "ldapsearch"])
        self.assertIn("ldap://127.0.0.1:389", argv)
        self.assertIn(qoc.LDAP_ADMIN_DN, argv)
        self.assertIn("(uid=qa.ldap.user)", argv)

    def test_ldapwhoami_argv(self):
        argv = qoc.ldapwhoami_argv(
            "ldap-cell", bind_dn=qoc.LDAP_SEED_USER_DN, password="pw"
        )
        self.assertEqual(argv[:4], ["docker", "exec", "ldap-cell", "ldapwhoami"])
        self.assertIn(qoc.LDAP_SEED_USER_DN, argv)

    def test_verify_bind_search_ok(self):
        completed = unittest.mock.Mock(
            returncode=0,
            stdout="dn: uid=qa.ldap.user,dc=percussion,dc=local\n"
            "uid: qa.ldap.user\nmail: qa.ldap.user@percussion.local\n",
            stderr="",
        )
        with unittest.mock.patch.object(
            qoc.subprocess, "run", return_value=completed
        ):
            ok, detail = qoc.verify_bind_search("ldap-cell")
        self.assertTrue(ok)
        self.assertIn("bind_search_ok", detail)

    def test_verify_bind_search_missing_seed_user(self):
        completed = unittest.mock.Mock(returncode=0, stdout="", stderr="")
        with unittest.mock.patch.object(
            qoc.subprocess, "run", return_value=completed
        ):
            ok, detail = qoc.verify_bind_search("ldap-cell")
        self.assertFalse(ok)
        self.assertIn("seed_user_missing", detail)

    def test_verify_bind_search_failure_and_exception(self):
        failed = unittest.mock.Mock(returncode=49, stdout="", stderr="Invalid credentials")
        with unittest.mock.patch.object(
            qoc.subprocess, "run", return_value=failed
        ):
            ok, detail = qoc.verify_bind_search("ldap-cell")
        self.assertFalse(ok)
        self.assertIn("ldapsearch_failed", detail)
        with unittest.mock.patch.object(
            qoc.subprocess, "run", side_effect=OSError("no docker")
        ):
            ok, detail = qoc.verify_bind_search("ldap-cell")
        self.assertFalse(ok)
        self.assertIn("ldapsearch_exec_failed", detail)

    def test_verify_user_bind_ok_and_rejected(self):
        ok_run = unittest.mock.Mock(
            returncode=0,
            stdout=f"dn:{qoc.LDAP_SEED_USER_DN}\n",
            stderr="",
        )
        with unittest.mock.patch.object(qoc.subprocess, "run", return_value=ok_run):
            ok, detail = qoc.verify_user_bind("ldap-cell")
        self.assertTrue(ok)
        self.assertIn("user_bind_ok", detail)
        bad_run = unittest.mock.Mock(returncode=49, stdout="", stderr="Invalid credentials")
        with unittest.mock.patch.object(qoc.subprocess, "run", return_value=bad_run):
            ok, detail = qoc.verify_user_bind("ldap-cell")
        self.assertFalse(ok)
        self.assertIn("ldapwhoami_failed", detail)

    def test_wait_ready_healthy_then_bind_search(self):
        with unittest.mock.patch.object(
            qoc, "container_health_status", side_effect=["starting", "healthy"]
        ), unittest.mock.patch.object(
            qoc, "verify_bind_search", return_value=(True, "bind_search_ok")
        ), unittest.mock.patch.object(qoc.time, "sleep"):
            ok, detail = qoc.wait_openldap_ready("ldap-cell", timeout_seconds=10)
        self.assertTrue(ok)
        self.assertEqual(detail, "bind_search_ok")

    def test_wait_ready_unhealthy_and_timeout(self):
        with unittest.mock.patch.object(
            qoc, "container_health_status", return_value="unhealthy"
        ):
            ok, detail = qoc.wait_openldap_ready("ldap-cell", timeout_seconds=10)
        self.assertFalse(ok)
        self.assertEqual(detail, "container_unhealthy")
        with unittest.mock.patch.object(
            qoc, "container_health_status", return_value="starting"
        ), unittest.mock.patch.object(
            qoc.time, "time", side_effect=[0, 0, 999]
        ), unittest.mock.patch.object(qoc.time, "sleep"):
            ok, detail = qoc.wait_openldap_ready("ldap-cell", timeout_seconds=1)
        self.assertFalse(ok)
        self.assertIn("health_timeout", detail)


class BannerTests(unittest.TestCase):
    def test_banner_lines(self):
        lines = qoc.openldap_banner_lines(1389, "perc-matrix-openldap-h2")
        self.assertIn("QA_LDAP_HOST_PORT=1389", lines)
        self.assertIn("LDAP_URL=ldap://127.0.0.1:1389", lines)
        self.assertIn(
            "LDAP_CONTAINER_URL=ldap://perc-matrix-openldap-h2:389", lines
        )
        self.assertIn("LDAP_CONTAINER:perc-matrix-openldap-h2", lines)
        self.assertIn("LDAP_BASE_DN=dc=percussion,dc=local", lines)
        self.assertIn("LDAP_ADMIN_DN=cn=admin,dc=percussion,dc=local", lines)
        self.assertIn(
            "LDAP_SEED_USER_UID=qa.ldap.user", lines
        )
        # No password is printed in the endpoint banner.
        self.assertFalse(
            any(qoc.DEFAULT_LDAP_ADMIN_PASSWORD in line for line in lines)
        )


if __name__ == "__main__":
    unittest.main()
