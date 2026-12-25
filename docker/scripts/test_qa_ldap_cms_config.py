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
"""Unit tests for the QA LDAP CMS-cell wiring helper (issue #9059).

Covers :mod:`qa_ldap_cms_config` pure surface (provider/manager URLs,
secured-sections properties, properties-text rewrite, server-config
DirectoryServices upsert + idempotence, POSIX in-cell paths, detached
Jetty-restart argv, banner) and the live ``apply`` orchestration with a
fake docker runner (no docker, no network, fixture credentials only).
"""

from __future__ import annotations

import importlib.util
import io
import subprocess
import sys
import unittest
import xml.etree.ElementTree as ET
from contextlib import redirect_stdout
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))


def _load(path: Path, name: str):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


qlc = _load(SCRIPTS / "qa_ldap_cms_config.py", "qa_ldap_cms_config")

LDAP_CONTAINER = "perc-matrix-openldap-h2-9059"
CMS_CONTAINER = "perc-matrix-cms-h2-9059"

MINIMAL_CONFIG = """<?xml version="1.0" encoding="UTF-8"?>
<PSXServerConfiguration id="1" serverType="System Master">
  <requestRoot>Rhythmyx</requestRoot>
  <SecurityProviders>
    <PSXSecurityProviderInstance id="0" type="BackEndTable">
      <name>rxmaster</name>
      <Properties><tableName>USERLOGIN</tableName></Properties>
    </PSXSecurityProviderInstance>
  </SecurityProviders>
</PSXServerConfiguration>
"""

SECURED_TEMPLATE = """# template header
ldap.manager.password=ENC(old-encrypted-value)
ldap.manager.url=ldap://10.10.10.33:389/CN=Users,DC=test,DC=local
perc.login.login.page=/login-page
"""


def _completed(rc=0, stdout="", stderr=""):
    return subprocess.CompletedProcess([], rc, stdout=stdout, stderr=stderr)


class UrlAndPropertiesTests(unittest.TestCase):
    def test_provider_url_targets_users_subtree_by_container_name(self):
        self.assertEqual(
            qlc.provider_url(LDAP_CONTAINER),
            f"ldap://{LDAP_CONTAINER}:389/ou=users,dc=percussion,dc=local",
        )

    def test_manager_url_targets_base_dn(self):
        self.assertEqual(
            qlc.manager_url(LDAP_CONTAINER),
            f"ldap://{LDAP_CONTAINER}:389/dc=percussion,dc=local",
        )

    def test_invalid_container_name_rejected(self):
        for bad in ("", "a/b", "a b", "-leading-dash", "../x"):
            with self.assertRaises(ValueError):
                qlc.provider_url(bad)

    def test_secured_sections_properties_fixture_values(self):
        props = qlc.secured_sections_properties(LDAP_CONTAINER)
        self.assertEqual(
            props["ldap.manager.url"],
            f"ldap://{LDAP_CONTAINER}:389/dc=percussion,dc=local",
        )
        self.assertEqual(props["ldap.manager.dn"], "cn=admin,dc=percussion,dc=local")
        self.assertEqual(props["ldap.manager.password"], "qa-ldap-admin-pass")
        self.assertEqual(props["ldap.manager.user.search.filter"], "(uid={0})")
        self.assertEqual(props["ldap.manager.group.search.filter"], "member={0}")
        self.assertEqual(
            props["ldap.manager.group.search.base"],
            "ou=groups,dc=percussion,dc=local",
        )
        self.assertEqual(props["ldap.domain.name"], "percussion.local")

    def test_update_properties_text_replaces_and_preserves(self):
        props = qlc.secured_sections_properties(
            LDAP_CONTAINER, admin_password="fixture-pw"
        )
        out = qlc.update_properties_text(SECURED_TEMPLATE, props)
        self.assertIn("# template header\n", out)
        self.assertIn("ldap.manager.password=fixture-pw\n", out)
        self.assertNotIn("ENC(old-encrypted-value)", out)
        self.assertIn("perc.login.login.page=/login-page\n", out)
        self.assertIn("ldap.manager.user.search.filter=(uid={0})\n", out)
        self.assertTrue(out.endswith("\n"))
        self.assertNotIn("\r", out)

    def test_update_properties_text_crlf_normalized(self):
        out = qlc.update_properties_text("a=1\r\nb=2\r\n", {"a": "9"})
        self.assertEqual(out, "a=9\nb=2\n")


def _parse(text):
    return ET.fromstring(text.encode("utf-8"))


class ServerConfigUpsertTests(unittest.TestCase):
    def _upsert(self, text=MINIMAL_CONFIG):
        return qlc.upsert_server_config(
            text, ldap_container=LDAP_CONTAINER, admin_password="fixture-pw"
        )

    def test_directory_services_shape(self):
        root = _parse(self._upsert())
        self.assertEqual(root.tag, "PSXServerConfiguration")

        auths = root.findall("./Authentications/PSXAuthentication")
        ours = [a for a in auths if a.get("name") == qlc.QA_LDAP_AUTH_NAME]
        self.assertEqual(len(ours), 1)
        self.assertEqual(ours[0].get("scheme"), "simple")
        user = ours[0].find("./Credentials/User")
        self.assertEqual(user.text, "cn=admin,dc=percussion,dc=local")
        self.assertEqual(user.get("appendBaseDn"), "no")
        password = ours[0].find("./Credentials/Password")
        self.assertEqual(password.text, "fixture-pw")
        self.assertEqual(password.get("encrypted"), "no")

        directories = root.findall(
            "./DirectoryServices/Directories/PSXDirectory"
        )
        ours = [d for d in directories if d.get("name") == qlc.QA_LDAP_DIRECTORY_NAME]
        self.assertEqual(len(ours), 1)
        self.assertEqual(ours[0].get("catalog"), "deep")
        self.assertEqual(
            ours[0].findtext("Factory"), "com.sun.jndi.ldap.LdapCtxFactory"
        )
        self.assertEqual(
            ours[0].findtext("ProviderUrl"),
            f"ldap://{LDAP_CONTAINER}:389/ou=users,dc=percussion,dc=local",
        )
        ref = ours[0].find("./Authentication/PSXReference")
        self.assertEqual(ref.get("name"), qlc.QA_LDAP_AUTH_NAME)
        self.assertEqual(
            ours[0].findtext("./groupProviders/groupName"),
            qlc.QA_LDAP_GROUP_PROVIDER_NAME,
        )

        group_provider = root.find(
            "./DirectoryServices/Directories/GroupProviders/"
            "PSXGroupProviderInstance"
        )
        self.assertIsNotNone(group_provider)
        self.assertEqual(group_provider.get("name"), qlc.QA_LDAP_GROUP_PROVIDER_NAME)
        self.assertEqual(group_provider.get("type"), "DirectoryConn")
        self.assertEqual(
            group_provider.findtext(
                "./PSXJnidGroupProviderInstance/groupNodes/groupNode"
            ),
            "ou=groups,dc=percussion,dc=local",
        )

        directory_set = root.find("./DirectoryServices/DirectorySets/PSXDirectorySet")
        self.assertIsNotNone(directory_set)
        # PSUserService looks up exactly "DirectorySet".
        self.assertEqual(directory_set.get("name"), "DirectorySet")
        set_ref = directory_set.find("PSXReference")
        self.assertEqual(set_ref.get("name"), qlc.QA_LDAP_DIRECTORY_NAME)
        attrs = {
            a.get("name"): a.text
            for a in directory_set.findall("./RequiredAttributeNames/Attribute")
        }
        self.assertEqual(attrs["objectAttributeName"], "uid")
        self.assertEqual(attrs["emailAttributeName"], "mail")

    def test_role_provider_and_directoryconn_instance(self):
        root = _parse(self._upsert())
        role_provider = root.find("./RoleServices/PSXRoleProvider")
        self.assertIsNotNone(role_provider)
        self.assertEqual(role_provider.get("name"), "DirectorySet")
        self.assertEqual(role_provider.get("type"), "both")

        instances = root.findall(
            "./SecurityProviders/PSXSecurityProviderInstance"
        )
        ours = [i for i in instances if i.get("type") == "DirectoryConn"]
        self.assertEqual(len(ours), 1)
        self.assertEqual(ours[0].findtext("name"), qlc.QA_LDAP_SECURITY_PROVIDER_NAME)
        dir_ref = ours[0].find("./DirectoryProvider/PSXProvider/PSXReference")
        self.assertEqual(dir_ref.get("name"), "DirectorySet")

    def test_existing_backend_provider_preserved(self):
        root = _parse(self._upsert())
        names = [
            i.findtext("name")
            for i in root.findall("./SecurityProviders/PSXSecurityProviderInstance")
        ]
        self.assertIn("rxmaster", names)
        self.assertEqual(root.findtext("requestRoot"), "Rhythmyx")

    def test_idempotent_second_apply(self):
        once = self._upsert()
        twice = self._upsert(once)
        root = _parse(twice)
        self.assertEqual(
            len(root.findall("./DirectoryServices/DirectorySets/PSXDirectorySet")), 1
        )
        self.assertEqual(
            len(root.findall("./Authentications/PSXAuthentication")), 1
        )
        self.assertEqual(
            len(
                [
                    d
                    for d in root.findall(
                        "./DirectoryServices/Directories/PSXDirectory"
                    )
                    if d.get("name") == qlc.QA_LDAP_DIRECTORY_NAME
                ]
            ),
            1,
        )
        self.assertNotIn("fixture-pw\nfixture-pw", twice)

    def test_declaration_emitted(self):
        self.assertTrue(
            self._upsert().startswith('<?xml version="1.0" encoding="UTF-8"?>')
        )


class PathAndRestartTests(unittest.TestCase):
    def test_in_cell_paths_are_posix(self):
        self.assertEqual(
            qlc.server_config_container_path(),
            "/opt/Percussion/rxconfig/Server/config.xml",
        )
        for path in qlc.secured_sections_container_paths():
            self.assertTrue(path.startswith("/opt/Percussion/"))
            self.assertNotIn("\\", path)
        self.assertEqual(
            qlc.backup_container_path("/opt/Percussion/rxconfig/Server/config.xml"),
            "/opt/Percussion/rxconfig/Server/config.xml.bak-qa-ldap",
        )

    def test_restart_start_is_detached_stop_is_in_cell_script(self):
        stop, start = qlc.restart_jetty_argvs(CMS_CONTAINER)
        self.assertEqual(
            stop,
            ["docker", "exec", CMS_CONTAINER, "/opt/Percussion/jetty/StopJetty.sh"],
        )
        self.assertEqual(start[:3], ["docker", "exec", "-d"])
        self.assertEqual(start[-1], "/opt/Percussion/jetty/StartJetty.sh")
        self.assertNotIn("restart", " ".join(start))

    def test_banner_has_no_password(self):
        lines = qlc.banner_lines(
            cms_container=CMS_CONTAINER,
            ldap_container=LDAP_CONTAINER,
            config_path="/opt/Percussion/rxconfig/Server/config.xml",
            backup_path="/opt/Percussion/rxconfig/Server/config.xml.bak-qa-ldap",
        )
        text = "\n".join(lines)
        self.assertIn("QA_LDAP_CMS_CONFIGURED=1", text)
        self.assertIn(f"LDAP_CONTAINER_URL=ldap://{LDAP_CONTAINER}:389", text)
        self.assertIn("LDAP_DIRECTORY_SET=DirectorySet", text)
        self.assertNotIn("qa-ldap-admin-pass", text)


class _FakeDocker:
    """Records argv and simulates cp pull/push + running containers."""

    def __init__(self, *, cms_running=True, ldap_running=True):
        self.calls = []
        self.cms_running = cms_running
        self.ldap_running = ldap_running
        self.pushed = {}

    def __call__(self, argv, timeout=120):
        argv = list(argv)
        self.calls.append(argv)
        if argv[:2] == ["docker", "inspect"]:
            container = argv[-1]
            running = (
                self.cms_running if container == CMS_CONTAINER else self.ldap_running
            )
            return _completed(0, "true\n" if running else "false\n")
        if argv[:3] == ["docker", "exec", CMS_CONTAINER] and argv[3:5] == [
            "test",
            "-f",
        ]:
            # Only the sys_resources template copy "exists".
            return _completed(0 if "sys_resources" in argv[5] else 1)
        if argv[:2] == ["docker", "cp"]:
            src, dst = argv[2], argv[3]
            if src.startswith(f"{CMS_CONTAINER}:"):
                fixture = (
                    MINIMAL_CONFIG
                    if src.endswith("config.xml")
                    else SECURED_TEMPLATE
                )
                Path(dst).write_text(fixture, encoding="utf-8")
            else:
                self.pushed[src] = Path(src).read_text(encoding="utf-8")
            return _completed(0)
        return _completed(0)


class ApplyTests(unittest.TestCase):
    def _apply(self, fake):
        buf = io.StringIO()
        with redirect_stdout(buf):
            rc, detail = qlc.apply_ldap_cms_config(
                cms_container=CMS_CONTAINER,
                ldap_container=LDAP_CONTAINER,
                admin_password="fixture-pw",
                run=fake,
            )
        return rc, detail, buf.getvalue()

    def test_apply_rewrites_config_and_restarts_detached(self):
        fake = _FakeDocker()
        rc, _detail, out = self._apply(fake)
        self.assertEqual(rc, 0)
        self.assertIn("QA_LDAP_CMS_CONFIGURED=1", out)
        self.assertNotIn("fixture-pw", out)

        joined = [" ".join(c) for c in fake.calls]
        # Backup taken before any push.
        backup_idx = next(
            i for i, c in enumerate(joined) if "bak-qa-ldap" in c and "cp" in c
        )
        push_idx = next(
            i
            for i, c in enumerate(joined)
            if c.startswith("docker cp") and ":config.xml" not in c and "config.xml" in c
        )
        self.assertLess(backup_idx, push_idx)
        # Pushed server config carries the DirectorySet wiring.
        pushed_config = next(
            v for k, v in fake.pushed.items() if "DirectorySet" in v
        )
        self.assertIn('name="DirectorySet"', pushed_config)
        # Detached start used, never docker restart.
        self.assertTrue(
            any(c.startswith(f"docker exec -d {CMS_CONTAINER}") for c in joined)
        )
        self.assertFalse(any("docker restart" in c for c in joined))

    def test_apply_fails_fast_when_cms_not_running(self):
        fake = _FakeDocker(cms_running=False)
        rc, detail, _out = self._apply(fake)
        self.assertEqual(rc, 1)
        self.assertIn("cms_container_not_running", detail)
        # No cp / restart attempted against a dead cell.
        self.assertFalse(any(c[:2] == ["docker", "cp"] for c in fake.calls))

    def test_apply_fails_fast_when_sidecar_not_running(self):
        fake = _FakeDocker(ldap_running=False)
        rc, detail, _out = self._apply(fake)
        self.assertEqual(rc, 1)
        self.assertIn("openldap_container_not_running", detail)


if __name__ == "__main__":
    unittest.main()
