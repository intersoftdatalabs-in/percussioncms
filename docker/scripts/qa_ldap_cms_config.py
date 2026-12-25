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
"""Wire a QA CMS cell's LDAP configuration to the OpenLDAP sidecar (#9059).

The OpenLDAP sidecar fixture (#9026, :mod:`qa_openldap_cell`) proves the
directory server itself, but the running CMS cell still has no directory
configured: ``GET /services/user/user/external/status`` answers DISABLED
and Admin -> Users -> Import from Directory cannot search or import.
This helper mutates one suffix-scoped QA CMS cell (never another shard's
cell) so the product's own directory surfaces talk to the seeded sidecar:

* ``rxconfig/Server/config.xml`` — upserts the ``Authentications``
  manager bind, a ``DirectoryServices`` ``PSXDirectory`` (deep catalog
  from ``ou=users``), the ``DirectorySet`` directory set that
  ``PSUserService.findUsersFromDirectoryService`` looks up by that exact
  name, a ``RoleServices`` role provider, a ``DirectoryConn`` security
  provider instance (directory-user login), and a JNDI group provider
  for ``ou=groups`` (``qa-ldap-users`` / ``qa-ldap-admins``).
* ``perc-secured-sections.properties`` copies that exist in the cell
  (the secure-membership webapp surface) — manager URL/DN/password and
  the ``(uid={0})`` search / ``member={0}`` group filters rewritten for
  the seeded fixture. ``security-auth-manager.xml`` itself is a static
  ``${ldap.manager.*}`` placeholder consumer, so the properties are the
  write target; the XML needs no edit.

Jetty is then restarted **in-cell detached** (``docker exec -d`` — never
a foreground start script, never ``docker restart``). The pre-edit
server config is backed up in-cell as ``config.xml.bak-qa-ldap`` so the
shared warm cell can be restored byte-for-byte.

Stdlib only. Host joins use :class:`pathlib.Path`; container-internal
paths are POSIX by construction (the Linux QA cell) and built with
``posixpath`` so a Windows host never emits backslashes into them.

Test-only fixture credentials (never reuse outside QA): the manager
password comes from :mod:`qa_openldap_cell` (``QA_LDAP_ADMIN_PASSWORD``
env or the deterministic default) and is written only into the QA
cell's own config files — never printed.
"""

from __future__ import annotations

import posixpath
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Callable, Dict, Iterable, List, Optional, Sequence, Tuple

import qa_openldap_cell as qoc

# Directory-set name hard-coded by the product REST surface
# (PSUserService.DIRECTORY_SET_NAME). The status/find/import endpoints
# resolve exactly this set, so the upsert must use this name verbatim.
DIRECTORY_SET_NAME = "DirectorySet"

# Named config objects owned by this helper (idempotent upsert keys).
QA_LDAP_AUTH_NAME = "qa-openldap"
QA_LDAP_DIRECTORY_NAME = "qa-openldap"
QA_LDAP_GROUP_PROVIDER_NAME = "qa-openldap-groups"
QA_LDAP_SECURITY_PROVIDER_NAME = "qa-openldap"

# Objectstore type names referenced from the server config XML.
_TYPE_AUTHENTICATION = "com.percussion.design.objectstore.PSAuthentication"
_TYPE_DIRECTORY = "com.percussion.design.objectstore.PSDirectory"
_TYPE_DIRECTORY_SET = "com.percussion.design.objectstore.PSDirectorySet"
_TYPE_ROLE_PROVIDER = "com.percussion.design.objectstore.PSRoleProvider"
_LDAP_FACTORY = "com.sun.jndi.ldap.LdapCtxFactory"

# Agent-parseable banner tokens (mirrors the #9026 sidecar banner).
LOG_TOKEN_CMS_CONFIGURED = "QA_LDAP_CMS_CONFIGURED"

# In-cell install root of the QA CMS matrix cell.
DEFAULT_INSTALL_ROOT = "/opt/Percussion"

_CONTAINER_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]*$")

Runner = Callable[..., "subprocess.CompletedProcess[str]"]


def _validate_container_name(container: str) -> str:
    name = str(container or "").strip()
    if not _CONTAINER_NAME_RE.match(name):
        raise ValueError(f"invalid container name: {container!r}")
    return name


def users_base_dn(base_dn: str = qoc.LDAP_BASE_DN) -> str:
    """DN of the seeded user subtree (``ou=users,<base>``)."""
    return f"ou=users,{base_dn}"


def groups_base_dn(base_dn: str = qoc.LDAP_BASE_DN) -> str:
    """DN of the seeded group subtree (``ou=groups,<base>``)."""
    return f"ou=groups,{base_dn}"


def provider_url(
    ldap_container: str, base_dn: str = qoc.LDAP_BASE_DN
) -> str:
    """In-cell JNDI provider URL for the sidecar (container DNS name).

    The CMS cell reaches the sidecar over the shared ``perc-matrix-net``
    network by container name — never via the host-published port.
    """
    container = _validate_container_name(ldap_container)
    return f"ldap://{container}:{qoc.LDAP_CONTAINER_PORT}/{users_base_dn(base_dn)}"


def manager_url(
    ldap_container: str, base_dn: str = qoc.LDAP_BASE_DN
) -> str:
    """Manager (base-DN) LDAP URL for the secured-sections properties."""
    container = _validate_container_name(ldap_container)
    return f"ldap://{container}:{qoc.LDAP_CONTAINER_PORT}/{base_dn}"


def secured_sections_properties(
    ldap_container: str,
    *,
    admin_dn: str = qoc.LDAP_ADMIN_DN,
    admin_password: Optional[str] = None,
    base_dn: str = qoc.LDAP_BASE_DN,
) -> Dict[str, str]:
    """Ordered ``perc-secured-sections.properties`` LDAP entries (pure)."""
    password = admin_password or qoc.openldap_admin_password()
    return {
        "ldap.manager.url": manager_url(ldap_container, base_dn),
        "ldap.manager.dn": admin_dn,
        "ldap.manager.password": password,
        "ldap.manager.user.search.filter": "(uid={0})",
        "ldap.manager.group.role.attribute": "cn",
        "ldap.manager.group.search.filter": "member={0}",
        "ldap.manager.group.search.base": groups_base_dn(base_dn),
        "ldap.domain.name": qoc.LDAP_DOMAIN,
        "ldap.url": f"ldap://{_validate_container_name(ldap_container)}"
        f":{qoc.LDAP_CONTAINER_PORT}/",
    }


def update_properties_text(text: str, properties: Dict[str, str]) -> str:
    """Rewrite ``key=value`` entries in properties text, preserving rest.

    Existing keys are replaced in place (comments and unrelated entries
    keep their order); missing keys are appended. Line endings are
    normalized to ``\\n`` so the result is identical on every host OS.
    """
    lines = text.replace("\r\n", "\n").split("\n")
    remaining = dict(properties)
    out: List[str] = []
    for line in lines:
        stripped = line.strip()
        key = stripped.split("=", 1)[0].strip() if "=" in stripped else ""
        if key in remaining and not stripped.startswith("#"):
            out.append(f"{key}={remaining.pop(key)}")
        else:
            out.append(line)
    # Drop the trailing empty line produced by a final newline before
    # appending, then restore exactly one trailing newline.
    while out and out[-1] == "":
        out.pop()
    for key, value in remaining.items():
        out.append(f"{key}={value}")
    return "\n".join(out) + "\n"


def _remove_named(parent: ET.Element, tag: str, name: str) -> None:
    for child in list(parent):
        if child.tag == tag and child.get("name") == name:
            parent.remove(child)


def _find_or_create(parent: ET.Element, tag: str) -> ET.Element:
    found = parent.find(tag)
    if found is None:
        found = ET.SubElement(parent, tag)
    return found


def _sub(parent: ET.Element, tag: str, text: Optional[str] = None, **attrs: str) -> ET.Element:
    element = ET.SubElement(parent, tag, attrs)
    if text is not None:
        element.text = text
    return element


def _reference(parent: ET.Element, name: str, type_name: str) -> ET.Element:
    return _sub(parent, "PSXReference", name=name, type=type_name)


def upsert_server_config(
    config_text: str,
    *,
    ldap_container: str,
    admin_dn: str = qoc.LDAP_ADMIN_DN,
    admin_password: Optional[str] = None,
    base_dn: str = qoc.LDAP_BASE_DN,
) -> str:
    """Upsert the QA OpenLDAP directory services into server config XML.

    Pure text transform (unit-tested): parses ``config.xml``, upserts
    this helper's named ``Authentications`` / ``DirectoryServices`` /
    ``RoleServices`` / ``DirectoryConn`` security-provider objects, and
    re-serializes. Unrelated sections (backend-table provider, ACL,
    search config, ...) are preserved. Idempotent: applying it twice
    yields the same single set of named objects.
    """
    password = admin_password or qoc.openldap_admin_password()
    root = ET.fromstring(config_text.encode("utf-8"))

    # --- Authentications: manager simple-bind credential -----------------
    authentications = _find_or_create(root, "Authentications")
    _remove_named(authentications, "PSXAuthentication", QA_LDAP_AUTH_NAME)
    auth = _sub(
        authentications,
        "PSXAuthentication",
        name=QA_LDAP_AUTH_NAME,
        scheme="simple",
    )
    credentials = _sub(auth, "Credentials")
    _sub(credentials, "User", admin_dn, appendBaseDn="no")
    _sub(credentials, "Password", password, encrypted="no")

    # --- DirectoryServices: directory + group provider + directory set --
    services = _find_or_create(root, "DirectoryServices")
    directories = _find_or_create(services, "Directories")
    _remove_named(directories, "PSXDirectory", QA_LDAP_DIRECTORY_NAME)
    directory = _sub(
        directories,
        "PSXDirectory",
        catalog="deep",
        name=QA_LDAP_DIRECTORY_NAME,
    )
    _sub(directory, "Factory", _LDAP_FACTORY)
    auth_ref = _sub(directory, "Authentication")
    _reference(auth_ref, QA_LDAP_AUTH_NAME, _TYPE_AUTHENTICATION)
    _sub(directory, "ProviderUrl", provider_url(ldap_container, base_dn))
    attributes = _sub(directory, "Attributes")
    _sub(attributes, "Attribute", name="mail")
    group_providers_ref = _sub(directory, "groupProviders")
    _sub(group_providers_ref, "groupName", QA_LDAP_GROUP_PROVIDER_NAME)

    group_providers = _find_or_create(directories, "GroupProviders")
    _remove_named(
        group_providers, "PSXGroupProviderInstance", QA_LDAP_GROUP_PROVIDER_NAME
    )
    group_provider = _sub(
        group_providers,
        "PSXGroupProviderInstance",
        classname="com.percussion.design.objectstore.PSJndiGroupProviderInstance",
        id="0",
        name=QA_LDAP_GROUP_PROVIDER_NAME,
        type="DirectoryConn",
    )
    jndi_group = _sub(group_provider, "PSXJnidGroupProviderInstance")
    object_classes = _sub(jndi_group, "objectClasses")
    for member_attr, class_name, class_type in (
        ("member", "group", "static"),
        ("member", "groupOfNames", "static"),
        ("uniquemember", "groupOfUniqueNames", "static"),
        ("memberurl", "groupOfUrls", "dynamic"),
    ):
        _sub(
            object_classes,
            "objectClass",
            memberattr=member_attr,
            name=class_name,
            type=class_type,
        )
    group_nodes = _sub(jndi_group, "groupNodes")
    _sub(group_nodes, "groupNode", groups_base_dn(base_dn))

    directory_sets = _find_or_create(services, "DirectorySets")
    _remove_named(directory_sets, "PSXDirectorySet", DIRECTORY_SET_NAME)
    directory_set = _sub(
        directory_sets, "PSXDirectorySet", name=DIRECTORY_SET_NAME
    )
    _reference(directory_set, QA_LDAP_DIRECTORY_NAME, _TYPE_DIRECTORY)
    required = _sub(directory_set, "RequiredAttributeNames")
    _sub(required, "Attribute", "uid", name="objectAttributeName")
    _sub(required, "Attribute", "mail", name="emailAttributeName")
    _sub(required, "Attribute", "roles", name="roleAttributeName")

    # --- RoleServices: role provider over the same directory set ---------
    role_services = _find_or_create(root, "RoleServices")
    _remove_named(role_services, "PSXRoleProvider", DIRECTORY_SET_NAME)
    role_provider = _sub(
        role_services,
        "PSXRoleProvider",
        name=DIRECTORY_SET_NAME,
        type="both",
    )
    _reference(role_provider, DIRECTORY_SET_NAME, _TYPE_DIRECTORY_SET)

    # --- SecurityProviders: DirectoryConn instance (directory login) ----
    security_providers = _find_or_create(root, "SecurityProviders")
    _remove_named(
        security_providers,
        "PSXSecurityProviderInstance",
        QA_LDAP_SECURITY_PROVIDER_NAME,
    )
    instance = _sub(
        security_providers,
        "PSXSecurityProviderInstance",
        id="0",
        type="DirectoryConn",
    )
    _sub(instance, "name", QA_LDAP_SECURITY_PROVIDER_NAME)
    _sub(instance, "Properties")
    dir_provider_wrap = _sub(instance, "DirectoryProvider")
    dir_provider = _sub(
        dir_provider_wrap,
        "PSXProvider",
        **{
            "class": "com.percussion.security.PSDirectoryServerCataloger",
            "type": "directory",
        },
    )
    _reference(dir_provider, DIRECTORY_SET_NAME, _TYPE_DIRECTORY_SET)
    role_provider_wrap = _sub(instance, "RoleProvider")
    role_provider_ref = _sub(
        role_provider_wrap,
        "PSXProvider",
        **{
            "class": "com.percussion.security.PSRoleCataloger",
            "type": "role",
        },
    )
    _reference(role_provider_ref, DIRECTORY_SET_NAME, _TYPE_ROLE_PROVIDER)

    ET.indent(root, space="  ")
    body = ET.tostring(root, encoding="unicode")
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + body + "\n"


def server_config_container_path(
    install_root: str = DEFAULT_INSTALL_ROOT,
) -> str:
    """In-cell POSIX path of the CMS server config (``rxconfig/Server``)."""
    return posixpath.join(install_root, "rxconfig", "Server", "config.xml")


def secured_sections_container_paths(
    install_root: str = DEFAULT_INSTALL_ROOT,
) -> List[str]:
    """In-cell candidate ``perc-secured-sections.properties`` paths.

    The first is the installer template tree shipped in the CMS cell;
    the second is the Jetty ``conf/perc`` overlay location the secure
    webapp reads when deployed. The live apply only rewrites copies
    that actually exist in the cell.
    """
    return [
        posixpath.join(
            install_root,
            "sys_resources",
            "webapps",
            "secure",
            "conf",
            "perc",
            "perc-secured-sections.properties",
        ),
        posixpath.join(
            install_root,
            "jetty",
            "base",
            "conf",
            "perc",
            "perc-secured-sections.properties",
        ),
    ]


def backup_container_path(config_path: str) -> str:
    """In-cell backup path written before the server config is replaced."""
    return config_path + ".bak-qa-ldap"


def banner_lines(
    *,
    cms_container: str,
    ldap_container: str,
    config_path: str,
    backup_path: str,
    updated_properties: Iterable[str] = (),
) -> List[str]:
    """Agent-parseable success banner (never includes the password)."""
    lines = [
        f"{LOG_TOKEN_CMS_CONFIGURED}=1",
        f"QA_LDAP_CMS_CONTAINER:{cms_container}",
        f"LDAP_CONTAINER_URL=ldap://{_validate_container_name(ldap_container)}"
        f":{qoc.LDAP_CONTAINER_PORT}",
        f"LDAP_BASE_DN={qoc.LDAP_BASE_DN}",
        f"LDAP_ADMIN_DN={qoc.LDAP_ADMIN_DN}",
        f"LDAP_DIRECTORY_SET={DIRECTORY_SET_NAME}",
        f"QA_LDAP_CMS_CONFIG={config_path}",
        f"QA_LDAP_CMS_BACKUP={backup_path}",
    ]
    for path in updated_properties:
        lines.append(f"QA_LDAP_SECURED_SECTIONS={path}")
    return lines


def _default_run(argv: Sequence[str], timeout: int = 120) -> "subprocess.CompletedProcess[str]":
    return subprocess.run(
        list(argv), shell=False, capture_output=True, text=True, timeout=timeout
    )


def _run_checked(
    run: Runner, argv: Sequence[str], detail: str, timeout: int = 120
) -> Tuple[bool, str]:
    try:
        completed = run(list(argv), timeout=timeout)
    except (OSError, subprocess.SubprocessError) as exc:
        return False, f"{detail}: {exc}"
    if completed.returncode != 0:
        err = ((completed.stderr or "") + (completed.stdout or "")).strip()[:300]
        return False, f"{detail} rc={completed.returncode}: {err}"
    return True, ""


def _container_running(run: Runner, container: str) -> bool:
    try:
        completed = run(
            ["docker", "inspect", "-f", "{{.State.Running}}", container],
            timeout=30,
        )
    except (OSError, subprocess.SubprocessError):
        return False
    return completed.returncode == 0 and (completed.stdout or "").strip() == "true"


def restart_jetty_argvs(
    cms_container: str, install_root: str = DEFAULT_INSTALL_ROOT
) -> Tuple[List[str], List[str]]:
    """(stop argv, detached start argv) for the in-cell Jetty restart.

    The start MUST stay detached (``docker exec -d``): ``StartJetty.sh``
    never returns in the foreground, so a foreground exec would hang
    the caller (hot-deploy precedent).
    """
    stop = [
        "docker",
        "exec",
        cms_container,
        posixpath.join(install_root, "jetty", "StopJetty.sh"),
    ]
    start = [
        "docker",
        "exec",
        "-d",
        cms_container,
        posixpath.join(install_root, "jetty", "StartJetty.sh"),
    ]
    return stop, start


def apply_ldap_cms_config(
    *,
    cms_container: str,
    ldap_container: str,
    admin_dn: str = qoc.LDAP_ADMIN_DN,
    admin_password: Optional[str] = None,
    install_root: str = DEFAULT_INSTALL_ROOT,
    restart_jetty: bool = True,
    run: Optional[Runner] = None,
) -> Tuple[int, str]:
    """Apply the LDAP wiring to one running QA CMS cell.

    Returns ``(0, detail)`` on success (banner already printed by the
    caller via :func:`banner_lines` inputs) or ``(1, fail_detail)``.
    Staging files live in a host temp directory; only the two rewritten
    config files are copied into the cell, and the previous server
    config is backed up in-cell first.
    """
    runner = run or _default_run
    cms = _validate_container_name(cms_container)
    ldap = _validate_container_name(ldap_container)
    password = admin_password or qoc.openldap_admin_password()
    config_path = server_config_container_path(install_root)
    backup_path = backup_container_path(config_path)

    if not _container_running(runner, cms):
        return 1, f"cms_container_not_running container={cms}"
    if not _container_running(runner, ldap):
        return 1, f"openldap_container_not_running container={ldap}"

    ok, detail = _run_checked(
        runner,
        ["docker", "exec", cms, "cp", config_path, backup_path],
        "config_backup_failed",
    )
    if not ok:
        return 1, detail

    properties = secured_sections_properties(
        ldap, admin_dn=admin_dn, admin_password=password
    )
    updated: List[str] = []
    with tempfile.TemporaryDirectory(prefix="qa-ldap-cms-") as td:
        staging = Path(td)
        host_config = staging / "config.xml"
        ok, detail = _run_checked(
            runner,
            ["docker", "cp", f"{cms}:{config_path}", str(host_config)],
            "config_pull_failed",
        )
        if not ok:
            return 1, detail
        original = host_config.read_text(encoding="utf-8", errors="replace")
        host_config.write_text(
            upsert_server_config(
                original,
                ldap_container=ldap,
                admin_dn=admin_dn,
                admin_password=password,
            ),
            encoding="utf-8",
        )
        ok, detail = _run_checked(
            runner,
            ["docker", "cp", str(host_config), f"{cms}:{config_path}"],
            "config_push_failed",
        )
        if not ok:
            return 1, detail

        for candidate in secured_sections_container_paths(install_root):
            try:
                probe = runner(
                    ["docker", "exec", cms, "test", "-f", candidate], timeout=30
                )
            except (OSError, subprocess.SubprocessError):
                continue
            if probe.returncode != 0:
                continue
            host_props = staging / "perc-secured-sections.properties"
            ok, detail = _run_checked(
                runner,
                ["docker", "cp", f"{cms}:{candidate}", str(host_props)],
                "secured_sections_pull_failed",
            )
            if not ok:
                return 1, detail
            host_props.write_text(
                update_properties_text(
                    host_props.read_text(encoding="utf-8", errors="replace"),
                    properties,
                ),
                encoding="utf-8",
            )
            ok, detail = _run_checked(
                runner,
                ["docker", "cp", str(host_props), f"{cms}:{candidate}"],
                "secured_sections_push_failed",
            )
            if not ok:
                return 1, detail
            updated.append(candidate)

    if restart_jetty:
        stop_argv, start_argv = restart_jetty_argvs(cms, install_root)
        # Stop is best-effort (mirrors hot-deploy): a stopped Jetty must
        # not prevent the detached start below.
        try:
            runner(stop_argv, timeout=120)
        except (OSError, subprocess.SubprocessError):
            pass
        ok, detail = _run_checked(runner, start_argv, "jetty_start_failed")
        if not ok:
            return 1, detail

    for line in banner_lines(
        cms_container=cms,
        ldap_container=ldap,
        config_path=config_path,
        backup_path=backup_path,
        updated_properties=updated,
    ):
        print(line)
    return 0, f"cms={cms} ldap={ldap} properties_updated={len(updated)}"
