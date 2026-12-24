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
"""QA OpenLDAP sidecar cell (issue #9026).

Sidecar for ``perc-devctl qa-up --with-openldap``: a stock
``osixia/openldap:1.5.0`` container on ``perc-matrix-net`` seeded with
deterministic LDIF fixtures (``docker/openldap/seed.ldif``) so LDAP
configuration, bind/search, user/group lookup, and auth flows can be
verified end-to-end against a real directory server.

The service is **unprivileged**: no ``--privileged``, no host
namespaces (``--pid=host`` / ``--cgroupns=host`` / ``--net=host``),
no host device or ``/dev`` / ``/sys/fs/cgroup`` mounts. The run argv is
asserted by :func:`assert_unprivileged_run_argv` and unit-tested.

Stdlib only. Host joins use :class:`pathlib.Path` (spec 994 FR-001
cross-platform rule). Container-side paths are POSIX by construction
(Linux cell) and are literal constants, not host joins.

Seeded fixture identity (test-only, never reuse outside QA):

* base DN ``dc=percussion,dc=local`` (``LDAP_DOMAIN=percussion.local``)
* manager ``cn=admin,dc=percussion,dc=local`` / ``qa-ldap-admin-pass``
  (``QA_LDAP_ADMIN_PASSWORD`` override)
* user ``uid=qa.ldap.user,ou=users,dc=percussion,dc=local`` /
  ``qa-ldap-user-pass``
* user ``uid=qa.ldap.editor,ou=users,dc=percussion,dc=local`` /
  ``qa-ldap-editor-pass``
* groups ``cn=qa-ldap-users,ou=groups,...`` (both users) and
  ``cn=qa-ldap-admins,ou=groups,...`` (qa.ldap.user)
"""

from __future__ import annotations

import os
import re
import subprocess
import time
from pathlib import Path
from typing import Iterable, List, Optional, Tuple

from perc_host_ports import (
    resolve_cell_suffix,
    resolve_host_port,
    suffixed_cell_container_name,
)

# Sidecar identity: perc-matrix-openldap-h2[-suffix] (#6704 suffix rule).
LDAP_CELL_ID = "openldap-h2"

# Docker network the sidecar joins. Mirrors MATRIX_NETWORK in
# matrix-install-smoke.py (perc-matrix-net): the CMS/DTS cells attach
# there so they can resolve the sidecar by container name.
LDAP_CELL_NETWORK = "perc-matrix-net"

# Stock image: no custom Dockerfile, no image build step.
LDAP_IMAGE = "osixia/openldap:1.5.0"

# Deterministic seed identity (matches docker/openldap/seed.ldif).
LDAP_ORGANISATION = "Percussion QA"
LDAP_DOMAIN = "percussion.local"
LDAP_BASE_DN = "dc=percussion,dc=local"
LDAP_ADMIN_DN = f"cn=admin,{LDAP_BASE_DN}"
LDAP_SEED_USER_UID = "qa.ldap.user"
LDAP_SEED_USER_DN = f"uid={LDAP_SEED_USER_UID},ou=users,{LDAP_BASE_DN}"
LDAP_SEED_USER_PASSWORD = "qa-ldap-user-pass"  # test-only fixture
LDAP_SEED_GROUPS = ("qa-ldap-users", "qa-ldap-admins")

# Deterministic test-only manager password (env override wins).
LDAP_ADMIN_PASSWORD_ENV = "QA_LDAP_ADMIN_PASSWORD"
DEFAULT_LDAP_ADMIN_PASSWORD = "qa-ldap-admin-pass"

# In-cell listener (container port; host publish is freeport-mapped).
LDAP_CONTAINER_PORT = 389

# Host-port env override (explicit operator pin wins, #2005 contract).
LDAP_HOST_PORT_ENV = "QA_LDAP_HOST_PORT"
PREFERRED_QA_LDAP_HOST_PORT = 1389

# Container-side bootstrap mount path (POSIX by construction — Linux
# cell; Path joins would emit backslashes on Windows hosts, so the
# literal is correct here, not a portability defect).
LDAP_SEED_CONTAINER_PATH = "/container/service/slapd/assets/config/bootstrap/ldif/custom/50-qa-seed.ldif"  # mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #9026, precedent #7323/#6570) — Linux-cell mount path, never a host join.

# Agent-parseable qa-up banner tokens.
LOG_TOKEN_LDAP_HOST_PORT = "QA_LDAP_HOST_PORT"
_QA_UP_LOG_LDAP_PORT_RE = re.compile(
    r"(?:QA_LDAP_HOST_PORT|LDAP_HOST_PORT|ldap publish)\s*[=: ]?\s*(\d+)"
)

# Container-safety forbidden flags / host mounts (2026-11-26 host VT
# takeover hard gate). Kept explicit so tests and the run builder share
# one fail-closed list.
_FORBIDDEN_FLAG_EXACT = frozenset(
    {
        "--privileged",
        "--device",
        "--pid=host",
        "--cgroupns=host",
        "--net=host",
        "--ipc=host",
        "--uts=host",
        "--userns=host",
        "--cap-add",
        "--security-opt",
    }
)
_FORBIDDEN_MOUNT_PREFIXES = ("/sys/fs/cgroup", "/dev")

# Healthcheck command run inside the container by Docker (CMD-SHELL).
# Shell expansion reads LDAP_ADMIN_PASSWORD from the container env so no
# password literal is embedded in --health-cmd.
LDAP_HEALTH_CMD = (
    "ldapsearch -x -LLL -H ldap://127.0.0.1:389 "
    f"-D {LDAP_ADMIN_DN} -w \"$LDAP_ADMIN_PASSWORD\" "
    f"-b {LDAP_BASE_DN} -s base \"(objectClass=*)\" dn"
)


def openldap_container(suffix: object = None) -> str:
    """Sidecar container name for the current cell suffix (#6704)."""
    return suffixed_cell_container_name(
        LDAP_CELL_ID, resolve_cell_suffix(suffix)
    )


def openldap_admin_password() -> str:
    """Manager bind password for the QA fixture (env override wins)."""
    raw = os.environ.get(LDAP_ADMIN_PASSWORD_ENV, "").strip()
    return raw or DEFAULT_LDAP_ADMIN_PASSWORD


def openldap_seed_file(repo_root: Path) -> Path:
    """Host path of the deterministic seed LDIF (bind-mounted read-only)."""
    return Path(repo_root) / "docker" / "openldap" / "seed.ldif"


def _docker_port(container: str, container_port: int) -> Optional[int]:
    """Host port published for ``container:container_port`` (docker port)."""
    try:
        completed = subprocess.run(
            ["docker", "port", container, str(container_port)],
            shell=False,
            capture_output=True,
            text=True,
            timeout=30,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if completed.returncode != 0:
        return None
    for line in (completed.stdout or "").splitlines():
        # e.g. "0.0.0.0:1389" or "[::]:1389".
        if ":" not in line:
            continue
        tail = line.rsplit(":", 1)[1].strip()
        try:
            port = int(tail)
        except ValueError:
            continue
        if 1 <= port <= 65535:
            return port
    return None


def _latest_qa_up_log_ldap_port(repo_root: Path) -> Optional[int]:
    """LDAP host publish port from the newest ``qa-up-*.log`` (if any)."""
    log_dir = Path(repo_root) / "docker" / "logs"
    try:
        candidates = sorted(log_dir.glob("qa-up-*.log"))
    except OSError:
        return None
    for log_file in reversed(candidates):
        try:
            text = log_file.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        matches = _QA_UP_LOG_LDAP_PORT_RE.findall(text)
        if matches:
            try:
                return int(matches[-1])
            except ValueError:
                continue
    return None


def resolve_qa_ldap_host_port(
    repo_root: Path, container: Optional[str] = None
) -> Tuple[int, str]:
    """Host port for the OpenLDAP sidecar (env → docker → log → freeport).

    Returns ``(port, source)`` with source ``env`` / ``docker`` /
    ``qa-up-log`` / ``preferred`` — the freeport contract shared with
    the CMS/DTS/Apache legs (#2005). No env pinning (use :func:`ensure`).
    """
    raw = os.environ.get(LDAP_HOST_PORT_ENV, "").strip()
    if raw:
        try:
            port = int(raw)
        except ValueError:
            port = 0
        if 1 <= port <= 65535:
            return port, "env"
    if container is None:
        container = openldap_container()
    published = _docker_port(container, LDAP_CONTAINER_PORT)
    if published is not None:
        return published, "docker"
    logged = _latest_qa_up_log_ldap_port(repo_root)
    if logged is not None:
        return logged, "qa-up-log"
    return (
        resolve_host_port(LDAP_HOST_PORT_ENV, preferred=PREFERRED_QA_LDAP_HOST_PORT),
        "preferred",
    )


def ensure_qa_ldap_host_port() -> int:
    """Resolve + pin the OpenLDAP host publish port into the env."""
    port, _source = resolve_qa_ldap_host_port(Path.cwd())
    os.environ[LDAP_HOST_PORT_ENV] = str(port)
    return port


def openldap_base_url(host_port: int) -> str:
    """Host-visible LDAP URL for the sidecar publish port."""
    return f"ldap://127.0.0.1:{host_port}"


def ldapsearch_argv(
    container: str,
    *,
    bind_dn: str,
    password: str,
    base_dn: str,
    query: str,
    attrs: Iterable[str] = ("dn", "uid", "cn", "mail", "member"),
) -> List[str]:
    """``docker exec ... ldapsearch`` argv (pure; unit-tested).

    Executes ``ldapsearch`` inside the sidecar over loopback so the
    probe needs no host LDAP client and no published-port race.
    """
    return [
        "docker",
        "exec",
        container,
        "ldapsearch",
        "-x",
        "-LLL",
        "-H",
        "ldap://127.0.0.1:389",
        "-D",
        bind_dn,
        "-w",
        password,
        "-b",
        base_dn,
        query,
        *attrs,
    ]


def ldapwhoami_argv(
    container: str,
    *,
    bind_dn: str,
    password: str,
) -> List[str]:
    """``docker exec ... ldapwhoami`` argv for a simple-bind auth probe."""
    return [
        "docker",
        "exec",
        container,
        "ldapwhoami",
        "-x",
        "-H",
        "ldap://127.0.0.1:389",
        "-D",
        bind_dn,
        "-w",
        password,
    ]


def assert_unprivileged_run_argv(argv: List[str]) -> None:
    """Fail-closed container-safety guard for the sidecar ``docker run``.

    Rejects ``--privileged``, host namespaces (pid/cgroup/net/ipc/uts/
    userns), devices/capability escalation, and bind mounts of
    ``/dev`` or ``/sys/fs/cgroup`` (2026-11-26 host VT takeover gate).
    """
    if not argv or argv[0] != "docker":
        return
    for idx, token in enumerate(argv):
        if token in _FORBIDDEN_FLAG_EXACT:
            raise ValueError(
                f"container safety gate: forbidden flag {token!r} "
                "in OpenLDAP sidecar argv"
            )
        if token.startswith(("--privileged=", "--device=", "--cap-add=",
                             "--security-opt=")):
            raise ValueError(
                f"container safety gate: forbidden flag {token!r} "
                "in OpenLDAP sidecar argv"
            )
        if token == "-v" and idx + 1 < len(argv):
            spec = argv[idx + 1]
            # Host side is everything before the first ':' (or the whole
            # spec when no mount options are present).
            host_side = spec.split(":", 1)[0]
            for prefix in _FORBIDDEN_MOUNT_PREFIXES:
                if host_side == prefix or host_side.startswith(prefix + "/"):
                    raise ValueError(
                        f"container safety gate: forbidden mount {spec!r} "
                        "in OpenLDAP sidecar argv"
                    )


def build_openldap_run_argv(
    *,
    container: str,
    network: str,
    host_port: int,
    seed_file: Path,
    admin_password: Optional[str] = None,
) -> List[str]:
    """``docker run`` argv for the OpenLDAP sidecar (pure; unit-tested).

    Stock image + read-only seed LDIF mount only (no image build).
    ``--copy-service`` lets the osixia entrypoint read the bind-mounted
    custom LDIF bootstrap directory. Healthcheck uses the container's
    ``LDAP_ADMIN_PASSWORD`` env var (no password literal in argv beyond
    the required ``-e`` env entry).
    """
    password = admin_password or openldap_admin_password()
    argv = [
        "docker",
        "run",
        "-d",
        "--name",
        container,
        "--network",
        network,
        "-p",
        f"{host_port}:{LDAP_CONTAINER_PORT}",
        "-e",
        f"LDAP_ORGANISATION={LDAP_ORGANISATION}",
        "-e",
        f"LDAP_DOMAIN={LDAP_DOMAIN}",
        "-e",
        f"LDAP_ADMIN_PASSWORD={password}",
        "-e",
        "LDAP_TLS=false",
        "-v",
        f"{seed_file}:{LDAP_SEED_CONTAINER_PATH}:ro",
        "--health-cmd",
        LDAP_HEALTH_CMD,
        "--health-interval",
        "10s",
        "--health-timeout",
        "5s",
        "--health-retries",
        "12",
        "--health-start-period",
        "20s",
        LDAP_IMAGE,
        "--copy-service",
    ]
    assert_unprivileged_run_argv(argv)
    return argv


def container_health_status(container: str) -> str:
    """Docker ``Health.Status`` for ``container`` (or ``""`` when absent)."""
    try:
        completed = subprocess.run(
            [
                "docker",
                "inspect",
                "-f",
                "{{if .State.Health}}{{.State.Health.Status}}{{end}}",
                container,
            ],
            shell=False,
            capture_output=True,
            text=True,
            timeout=30,
        )
    except (OSError, subprocess.SubprocessError):
        return ""
    if completed.returncode != 0:
        return ""
    return (completed.stdout or "").strip()


def verify_bind_search(
    container: str,
    *,
    admin_password: Optional[str] = None,
    expected_uid: str = LDAP_SEED_USER_UID,
    timeout: int = 20,
) -> Tuple[bool, str]:
    """Admin simple-bind + seeded-user/group search probe.

    Returns ``(ok, detail)``; never raises on subprocess failure so
    callers can print an agent-parseable FAIL line.
    """
    password = admin_password or openldap_admin_password()
    argv = ldapsearch_argv(
        container,
        bind_dn=LDAP_ADMIN_DN,
        password=password,
        base_dn=LDAP_BASE_DN,
        query=f"(uid={expected_uid})",
    )
    try:
        completed = subprocess.run(
            argv,
            shell=False,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return False, f"ldapsearch_exec_failed: {exc}"
    out = completed.stdout or ""
    if completed.returncode != 0:
        err = (completed.stderr or out or "").strip()[:300]
        return False, f"ldapsearch_failed rc={completed.returncode}: {err}"
    # Assert both the user entry and its seeded mail attribute came back.
    if f"uid: {expected_uid}" not in out or "mail: " not in out:
        return False, f"seed_user_missing uid={expected_uid}"
    return True, f"bind_search_ok uid={expected_uid}"


def verify_user_bind(
    container: str,
    *,
    user_dn: str = LDAP_SEED_USER_DN,
    user_password: str = LDAP_SEED_USER_PASSWORD,
    timeout: int = 20,
) -> Tuple[bool, str]:
    """User simple-bind auth probe (``ldapwhoami``) against the sidecar."""
    argv = ldapwhoami_argv(
        container, bind_dn=user_dn, password=user_password
    )
    try:
        completed = subprocess.run(
            argv,
            shell=False,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return False, f"ldapwhoami_exec_failed: {exc}"
    out = completed.stdout or ""
    if completed.returncode != 0:
        err = (completed.stderr or out or "").strip()[:300]
        return False, f"ldapwhoami_failed rc={completed.returncode}: {err}"
    if "dn:" not in out and "u:" not in out and "uid=" not in out:
        return False, f"ldapwhoami_unexpected_output: {out.strip()[:200]}"
    return True, f"user_bind_ok dn={user_dn}"


def openldap_banner_lines(host_port: int, container: str) -> List[str]:
    """Agent-parseable endpoint lines for the qa-up banner (pure)."""
    base_url = openldap_base_url(host_port)
    return [
        f"{LOG_TOKEN_LDAP_HOST_PORT}={host_port}",
        f"LDAP_URL={base_url}",
        f"LDAP_CONTAINER_URL=ldap://{container}:{LDAP_CONTAINER_PORT}",
        f"LDAP_CONTAINER:{container}",
        f"LDAP_BASE_DN={LDAP_BASE_DN}",
        f"LDAP_ADMIN_DN={LDAP_ADMIN_DN}",
        f"LDAP_SEED_USER_DN={LDAP_SEED_USER_DN}",
        f"LDAP_SEED_USER_UID={LDAP_SEED_USER_UID}",
        "LDAP_SEED_LDIF=docker/openldap/seed.ldif",
    ]


def wait_openldap_ready(
    container: str,
    *,
    timeout_seconds: int = 120,
    interval_seconds: float = 3.0,
    admin_password: Optional[str] = None,
) -> Tuple[bool, str]:
    """Wait for Docker health ``healthy`` then prove admin bind/search.

    Returns ``(ok, detail)``. The bind/search gate ensures the seed LDIF
    actually loaded (a healthy slapd with an empty fixture would still
    fail this probe). No HTTP polling.
    """
    deadline = time.time() + max(1, timeout_seconds)
    last_status = ""
    while time.time() < deadline:
        last_status = container_health_status(container) or "unknown"
        if last_status == "healthy":
            ok, detail = verify_bind_search(
                container, admin_password=admin_password
            )
            if ok:
                return True, detail
            return False, detail
        if last_status == "unhealthy":
            return False, "container_unhealthy"
        time.sleep(interval_seconds)
    return False, f"health_timeout status={last_status or 'unknown'}"
