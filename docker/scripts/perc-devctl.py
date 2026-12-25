#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Cross-platform consolidated docker dev/test stack control.

Replaces ``docker/scripts/perc-devctl.sh`` (390 lines of bash). The
script is the operator-facing entry point for the cms-dts dev/test
docker compose stack and exposes every subcommand the original
``.sh`` provided: ``install``, ``up``, ``down``, ``status``, ``verify``,
``it-verify``, ``deploy-jar``, ``verify-fix``, ``logs-path``,
``inspect-install``, ``show-generated-passwords``.

QA mode (H2-in-Docker, no host install — issue #1827 / #1927) adds:

* ``qa-up`` — one-shot CMS on H2 via matrix cell (``--keep``), health wait
* ``qa-health`` — poll published CMS URL until ready (clear timeout);
  fail-fast when Jetty logs show Rhythmyx ApplicationContext failure
  (``Failed startup of context`` / ``BeanCurrentlyInCreationException``)
  even if HTTP still answers (#2462 / #2423). RESULT lines include
  ``HEALTH:healthy|unhealthy|starting|none`` from ``docker inspect``
  (matrix cell HEALTHCHECK — #2481 residual #2537)
* ``qa-down`` — destroy the QA cell(s) (frees ports; no multi-GB orphans).
  Default removes the CMS cell plus the DTS cell when present
  (``qa-up --with-dts`` companion, #6237); an explicit ``--container``
  removes only that container.
* ``qa-preflight`` — rebuild-chain preflight; detect a stale WebUI WAR vs
  a freshly built sitemanage SNAPSHOT (#2486), and verify the m2
  ``rest`` / ``sitemanage`` SNAPSHOT jars were built from this checkout
  (branch-built jars in the shared local repo poison the cell, #6709)
* ``qa-up --skip-image-build`` — fail fast when the cached
  ``percussion-matrix-cell:local`` image lacks the in-image HEALTHCHECK
  (#2481); the precheck runs ``docker inspect`` and prints a clear
  rebuild hint instead of waiting the full ``--probe-timeout`` for
  ``docker_health_timeout health=none`` (#2484)
* ``qa-rebuild-chain`` — drive the documented Maven order
  (sitemanage install → WebUI package → license:aggregate-add-third-party
  without ``-N`` → perc-distribution-tree package)
  via repo-root ``mvnw``/``mvnw.cmd``, portable paths, ``shell=False``
  (#2533 / #4420 residual of #2423 / #2486). ``--then-qa-up`` also copies
  ``WebUI/target/generated-webui/cm/modern`` into the H2 QA cell after
  the cell is up (post-jar SPA deploy; #3948) unless ``--skip-webui-deploy``.
* ``qa-deploy-webui`` — copy the full generated ``cm/modern`` tree
  (stable ``perc-modern-ui.js`` entry + CSS + hashed chunks + any
  ``index.html``) into the H2 QA WAR. Copying only hashed ``assets/``
  files, or jar-only Cycle Verify hot-deploys of rest/sitemanage,
  leaves a stale developer chunk without
  ``option[value=object-storage]`` / ``rss-atom`` / ``icalendar`` /
  ``sitemap-xml`` (#3893 / #3948 / #4141) or
  ``[data-testid=developer-am-new]`` (#4123)
* ``qa-deploy-war-jars`` — copy perc-system / rest / sitemanage /
  extensions-workflow / utils SNAPSHOTs plus ``commons-email2-core`` /
  ``commons-email2-jakarta`` / ``jakarta.mail`` 2.x into the H2 QA WAR
  ``WEB-INF/lib`` so skip-image-build cells pick up the sitemap-xml
  allow-list (#4174), the mail2 classpath (#4456), and the jsoup
  ``noscript`` shield in ``PSHtmlUtils`` (#5323). Does not
  ``docker restart``. Optional in-cell StopJetty/StartJetty via
  ``--restart-jetty``.

Compose ``verify`` / ``verify-fix`` / ``deploy-jar --verify`` apply the same
Rhythmyx context log scan against the cms-dts container (#2480 companion to
#2462): HTTP + docker health alone is not enough when Spring context is dead.
Both ``qa-health`` (matrix cell) and ``verify`` (cms-dts) print ``HEALTH:``
from ``_docker_health`` so host log-scan and inspect status share one RESULT.

Each subcommand logs its full output to a timestamped file under
``docker/logs/`` and emits a single ``RESULT:OK STEP:<step> LOG:<path>``
or ``RESULT:FAIL STEP:<step> LOG:<path>`` line on stdout so agent
workflows can parse the result without parsing free-form output.

## Behavioral Notes (FR-009b)

- The original ``.sh`` used bash ``set -euo pipefail`` for early-fail.
  The Python port raises explicit exceptions and surfaces non-zero
  exit codes via ``subprocess.run([...], check=False)`` so failures
  are caught at the right granularity.
- The original ``.sh`` shell-built-in ``bash -lc "$cmd"`` for
  ``run_logged`` (which forces login-shell sourcing of ``.bashrc`` /
  ``/etc/profile``). The Python port replaces this with
  ``subprocess.run([...], shell=False)`` — the OS resolves the
  executable via PATH lookup, so the same effect is achieved without
  a shell. Operators who relied on ``.bashrc`` exports in their
  subshells need to set them in ``docker-compose.yml`` instead.
- All external invocations use ``subprocess.run([...], shell=False,
  check=False)`` (FR-008).
- Path discovery uses ``pathlib.Path``; the cross-platform
  ``docker compose`` invocation is built as an argv list (no shell
  quoting hazards).
- The dry-run gating for pytest uses ``--dry-run`` on every
  subcommand; the script logs the planned compose / curl / docker
  command and returns ``RESULT:OK STEP:<step> LOG:`` without invoking
  the external program.

Exit codes (per subcommand):

  0  success (or dry-run)
  1  invocation error / subcommand not found
  2  docker / curl / mvn invocation failed (mirrors the original
     ``.sh`` exit codes where ``RESULT:FAIL`` lines were followed by
     a non-zero exit code)
"""

from __future__ import annotations

import argparse
import logging
import os
import re
import shlex
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable, List, NamedTuple, Optional, Sequence

# Sibling freeport helpers (stdlib only). Ensure scripts dir is importable
# when this file is loaded via importlib (unit tests) or as a script.
_SCRIPTS_DIR = Path(__file__).resolve().parent
if str(_SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(_SCRIPTS_DIR))
from perc_host_ports import (  # noqa: E402
    QA_CELL_SUFFIX_ENV,
    find_free_port,
    is_port_free,
    resolve_cell_suffix,
    resolve_host_port,
    sanitize_cell_suffix,
    suffixed_cell_container_name,
)
from rhythmyx_ready import (  # noqa: E402
    DETAIL_CONTEXT_FAILED,
    DETAIL_SERVER_LOG_ERRORS,
    assess_rhythmyx_ready,
    container_cms_log_paths,
    container_server_log_path,
    find_rhythmyx_context_failure,
    find_server_log_startup_error,
)

LOG = logging.getLogger("perc-devctl")

EXIT_OK = 0
EXIT_INVOCATION = 1
EXIT_SUBPROCESS_FAILED = 2

DEFAULT_CONTAINER = "percussion-cms-dts"
DEFAULT_ENV_FILE = ".env.compose"
ENV_FILE_FALLBACK = ".env.compose.example"
DEFAULT_COMPOSE_FILE = "docker-compose.yml"

VERIFY_TIMEOUT_SECONDS_DEFAULT = 300
VERIFY_INTERVAL_SECONDS_DEFAULT = 5
VERIFY_FIX_TIMEOUT_SECONDS_DEFAULT = 240

# Preferred host port when free and no env override (single-worktree baseline).
# Multi-worktree: set CMS_PORT / DTS_PORT / QA_CMS_HOST_PORT (or leave unset
# so freeport allocates) — see resolve_host_port / docker/README.md.
PREFERRED_VERIFY_CMS_HOST_PORT = 9992
PREFERRED_VERIFY_DTS_HOST_PORT = 9980
PREFERRED_QA_CMS_HOST_PORT = 9993
# QA DTS cell baseline mirrors matrix-install-smoke PREFERRED_DTS_HOST_PORT
# (9983) so ``qa-up --with-dts`` and ``--product dts`` matrix runs agree.
PREFERRED_QA_DTS_HOST_PORT = 9983
# Compose DB host publishes (docker-compose.yml ${*_PORT:-…}); #2004.
PREFERRED_MYSQL_HOST_PORT = 3306
PREFERRED_POSTGRES_HOST_PORT = 5433
PREFERRED_MSSQL_HOST_PORT = 1433

VERIFY_CMS_PATH = "/Rhythmyx/rest/folders/by-path/Assets"
# mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #6779, precedent #6781) —
# URL path component for the HTTP verify probe (resolve_verify_dts_url), never an OS path.
VERIFY_DTS_PATH = "/"

# ---------------------------------------------------------------------------
# QA mode — H2 matrix cell for Playwright (no host install). Host port is
# resolved at runtime (env override or freeport); preferred baseline 9993
# matches matrix-install-smoke.py when that port is free (#2001).
# ---------------------------------------------------------------------------
QA_CMS_PRODUCT = "cms"
QA_CMS_DB = "h2"
QA_CMS_CELL_ID = f"{QA_CMS_PRODUCT}-{QA_CMS_DB}"
QA_CMS_CONTAINER = f"perc-matrix-{QA_CMS_CELL_ID}"
# In-container Jetty HTTP for the CMS matrix cell (host publish may differ).
QA_CMS_CONTAINER_PORT = 9992
# QA DTS cell (Tomcat) for ``qa-up --with-dts`` (spec 2402-qa-dts-publish,
# #6237). Container id mirrors ``matrix-install-smoke`` dts-h2 cells
# (``perc-matrix-<product>-<db>``); host port default 9983 matches that
# script's ``PREFERRED_DTS_HOST_PORT`` so both entry points agree.
QA_DTS_CONTAINER = "perc-matrix-dts-h2"
QA_DTS_CONTAINER_PORT = 9980
QA_DTS_DB = "h2"


def qa_cms_container(suffix: object = None) -> str:
    """QA CMS cell container name for the current cell suffix (#6704).

    ``None`` (default) resolves from :data:`PERC_QA_CELL_SUFFIX` env via
    :func:`resolve_cell_suffix`; unset keeps the legacy fixed name
    (:data:`QA_CMS_CONTAINER`) so single-worktree behavior is unchanged.
    Parallel shards export distinct suffixes to hold isolated cells.
    """
    return suffixed_cell_container_name(
        QA_CMS_CELL_ID, resolve_cell_suffix(suffix)
    )


def qa_dts_container(suffix: object = None) -> str:
    """QA DTS cell container name for the current cell suffix (#6704)."""
    return suffixed_cell_container_name(
        f"dts-{QA_DTS_DB}", resolve_cell_suffix(suffix)
    )


def qa_apache_container(suffix: object = None) -> str:
    """QA Apache frontend sidecar name for the current cell suffix (#7323)."""
    import qa_apache_cell as qac

    return qac.apache_container(suffix)


def qa_openldap_container(suffix: object = None) -> str:
    """QA OpenLDAP sidecar name for the current cell suffix (#9026)."""
    import qa_openldap_cell as qoc

    return qoc.openldap_container(suffix)
# In-cell DTS Tomcat HTTPS listen port (``https.port`` in
# ``conf/perc/perc-catalina.properties``) and the preferred host publish
# for it. ``qa-up --with-dts`` publishes the mapping so host-side seeds
# can reach the CONFIDENTIAL extractor over HTTPS (spec
# 2402-qa-dts-publish, #6375); probes stay plain HTTP.
QA_DTS_CONTAINER_HTTPS_PORT = 8443
PREFERRED_QA_DTS_HTTPS_HOST_PORT = 8443
# Tomcat root probe for ``qa-health`` (mirrors matrix ``DTS_PROBE_PATH``).
# mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #6779, precedent #6781) —
# URL path component for the HTTP health probe (qa_dts_probe_url), never an OS path.
QA_DTS_PROBE_PATH = "/"
# Same default as docker/scripts/hot-deploy-rhythmyx-war-jars.py --dest.
QA_WAR_JARS_DEST = "/opt/Percussion/jetty/base/webapps/Rhythmyx/WEB-INF/lib"
# Probe URL path for ``qa-health`` (#2482). The matrix-recommended primary
# is ``/Rhythmyx/rest/mimetypes`` (Spring-managed ``MimeTypeResource.ping()``
# — returns 404 when the Rhythmyx Spring ApplicationContext is dead, instead
# of the legacy ``/Rhythmyx/login`` 200 from the JSP renderer).
QA_CMS_PROBE_PATH = "/Rhythmyx/rest/mimetypes"
QA_ADMIN_USERNAME = "Admin"
QA_INSTALL_ROOT = "/opt/Percussion"
QA_PASSWORDS_REL = "var/config/generated/passwords"
# Matrix silent install can take several minutes on first run.
QA_PROBE_TIMEOUT_SECONDS_DEFAULT = 900
QA_PROBE_INTERVAL_SECONDS_DEFAULT = 5
# Tail size for docker logs when scanning for Rhythmyx context failure (#2462).
QA_LOG_SCAN_TAIL_LINES = 800
# Env var that overrides the QA probe path. Same name as the in-image
# ``rhythmyx_healthcheck.py`` (``RHYTHMYX_HEALTH_PATH``) so host, Docker,
# and matrix cells can be configured from one place. ``#2482`` matrix.
QA_CMS_PROBE_PATH_ENV = "RHYTHMYX_HEALTH_PATH"
# Local matrix image tag baked by ``matrix-install-smoke.py`` (also matches
# docker/README.md → "Rebuild note"). Kept here so agent preflight can
# detect a stale image that lacks HEALTHCHECK (#2481) before we wait for a
# 20-minute ``docker_health_timeout`` to surface the same condition.
QA_MATRIX_IMAGE_TAG = "percussion-matrix-cell:local"

# Status returned by :func:`_qa_matrix_image_healthcheck_status` (#2484).
QA_IMAGE_HEALTHCHECK_OK = "ok"
QA_IMAGE_HEALTHCHECK_MISSING = "missing"
QA_IMAGE_HEALTHCHECK_ABSENT = "absent"

# Tail size when reading jetty/base/logs + install logs inside the container (#2556).
QA_SERVER_LOG_TAIL_LINES = 4000


# Freeport primitives live in perc_host_ports.py (shared with matrix) — #2001/#2005.


def resolve_verify_cms_url() -> str:
    """CMS probe URL for ``verify`` / ``verify-fix``.

    Override with ``VERIFY_CMS_URL``, else build from ``CMS_PORT`` (compose)
    / freeport with preferred host port :data:`PREFERRED_VERIFY_CMS_HOST_PORT`.
    """
    explicit = os.environ.get("VERIFY_CMS_URL", "").strip()
    if explicit:
        return explicit
    port = resolve_host_port(
        "CMS_PORT", preferred=PREFERRED_VERIFY_CMS_HOST_PORT
    )
    return f"http://localhost:{port}{VERIFY_CMS_PATH}"


def resolve_verify_dts_url() -> str:
    """DTS probe URL for ``verify`` / ``verify-fix``.

    Override with ``VERIFY_DTS_URL``, else build from ``DTS_PORT`` / freeport
    with preferred host port :data:`PREFERRED_VERIFY_DTS_HOST_PORT`.
    """
    explicit = os.environ.get("VERIFY_DTS_URL", "").strip()
    if explicit:
        return explicit
    port = resolve_host_port(
        "DTS_PORT", preferred=PREFERRED_VERIFY_DTS_HOST_PORT
    )
    return f"http://localhost:{port}{VERIFY_DTS_PATH}"


def resolve_qa_cms_host_port() -> int:
    """Host port for the QA CMS matrix cell publish mapping.

    Override with ``QA_CMS_HOST_PORT`` or ``CMS_HOST_PORT``; else preferred
    9993 when free, else freeport. Exports nothing by itself — callers that
    start the cell should write the chosen port into the environment for
    child processes and operator discovery.
    """
    return resolve_host_port(
        "QA_CMS_HOST_PORT",
        "CMS_HOST_PORT",
        preferred=PREFERRED_QA_CMS_HOST_PORT,
    )


# docker port / inspect lines: "9992/tcp -> 0.0.0.0:46239" or "0.0.0.0:46239"
_DOCKER_PORT_HOST_RE = re.compile(
    r"(?:^|\s)(?:\[::\]|0\.0\.0\.0|\*)?:(\d+)\s*$",
    re.MULTILINE,
)
_QA_UP_LOG_PORT_RE = re.compile(
    r"(?:QA_CMS_HOST_PORT|CMS_HOST_PORT|host publish)\s*[=:]?\s*(\d+)",
    re.IGNORECASE,
)


def parse_docker_port_host_port(text: str) -> Optional[int]:
    """Parse host TCP port from ``docker port`` / inspect publish text.

    Accepts lines such as ``9992/tcp -> 0.0.0.0:46239`` or ``0.0.0.0:46239``.
    Returns the last plausible host port, or ``None``.
    """
    if not text:
        return None
    last: Optional[int] = None
    for raw in text.replace("\r\n", "\n").split("\n"):
        line = raw.strip()
        if not line or "udp" in line.lower():
            continue
        # Prefer "-> host:port" mapping when present.
        if "->" in line:
            line = line.split("->", 1)[1].strip()
        m = _DOCKER_PORT_HOST_RE.search(line)
        if not m:
            m = re.search(r":(\d+)\s*$", line)
        if m:
            try:
                port = int(m.group(1))
            except ValueError:
                continue
            if 1 <= port <= 65535:
                last = port
    return last


def published_qa_cms_host_port(
    container: Optional[str] = None,
    *,
    container_port: int = QA_CMS_CONTAINER_PORT,
) -> Optional[int]:
    """Host port currently published for the running H2 QA CMS cell (#4597).

    Reads ``docker port`` on the cell for the current suffix (#6704;
    ``None`` resolves via :func:`qa_cms_container`). Returns ``None``
    when docker is missing, the cell is down, or output is unparseable.
    """
    if container is None:
        container = qa_cms_container()
    if not container:
        return None
    completed = subprocess.run(
        [
            "docker",
            "port",
            container,
            f"{int(container_port)}/tcp",
        ],
        shell=False,
        check=False,
        capture_output=True,
        text=True,
    )
    if completed.returncode != 0:
        return None
    return parse_docker_port_host_port(completed.stdout or "")


def parse_qa_up_log_host_port(text: str) -> Optional[int]:
    """Parse host publish port from a ``qa-up`` log body (#4597)."""
    if not text:
        return None
    last: Optional[int] = None
    for m in _QA_UP_LOG_PORT_RE.finditer(text):
        try:
            port = int(m.group(1))
        except ValueError:
            continue
        if 1 <= port <= 65535:
            last = port
    return last


def latest_qa_up_log_host_port(repo_root: Path) -> Optional[int]:
    """Host port from the newest ``docker/logs/qa-up-*.log``, if any."""
    log_dir = repo_root / "docker" / "logs"
    if not log_dir.is_dir():
        return None
    candidates = sorted(log_dir.glob("qa-up-*.log"))
    if not candidates:
        return None
    try:
        text = candidates[-1].read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    return parse_qa_up_log_host_port(text)


def resolve_qa_health_host_port(
    repo_root: Path,
    container: Optional[str] = None,
) -> tuple[int, str]:
    """Host port for ``qa-health`` (running cell, not a fresh freeport) (#4597).

    Order:

    1. ``QA_CMS_HOST_PORT`` / ``CMS_HOST_PORT`` env (explicit operator override)
    2. ``docker port`` on the QA CMS cell for the current suffix (#6704)
    3. Newest ``qa-up-*.log`` host publish line
    4. :func:`resolve_qa_cms_host_port` (preferred-when-free / freeport)

    Returns ``(port, source)`` where source is ``env``, ``docker``, ``qa-up-log``,
    or ``preferred``.
    """
    if container is None:
        container = qa_cms_container()
    for key in ("QA_CMS_HOST_PORT", "CMS_HOST_PORT"):
        raw = os.environ.get(key, "").strip()
        if raw:
            try:
                port = int(raw)
            except ValueError:
                continue
            if 1 <= port <= 65535:
                return port, "env"
    published = published_qa_cms_host_port(container)
    if published is not None:
        return published, "docker"
    logged = latest_qa_up_log_host_port(repo_root)
    if logged is not None:
        return logged, "qa-up-log"
    return resolve_qa_cms_host_port(), "preferred"


def published_qa_dts_host_port(
    container: Optional[str] = None,
    *,
    container_port: int = QA_DTS_CONTAINER_PORT,
) -> Optional[int]:
    """Host port currently published for the running QA DTS (Tomcat) cell.

    Thin wrapper over :func:`published_qa_cms_host_port` (generic
    ``docker port`` parsing); ``None`` when docker is missing, the DTS
    cell is down, or output is unparseable. ``None`` container resolves
    via :func:`qa_dts_container` (#6704).
    """
    if container is None:
        container = qa_dts_container()
    return published_qa_cms_host_port(
        container, container_port=container_port
    )


# DTS banner lines use distinct tokens (QA_DTS_HOST_PORT / DTS_HOST_PORT /
# DTS_PORT) so the CMS ``_QA_UP_LOG_PORT_RE`` never matches them and
# ``resolve_qa_health_host_port`` stays on the CMS publish port.
_QA_UP_LOG_DTS_PORT_RE = re.compile(
    r"(?:QA_DTS_HOST_PORT|DTS_HOST_PORT|DTS_PORT|dts publish)\s*[=:]?\s*(\d+)",
    re.IGNORECASE,
)


def parse_qa_up_log_dts_host_port(text: str) -> Optional[int]:
    """Parse DTS host publish port from a ``qa-up --with-dts`` log body."""
    if not text:
        return None
    last: Optional[int] = None
    for m in _QA_UP_LOG_DTS_PORT_RE.finditer(text):
        try:
            port = int(m.group(1))
        except ValueError:
            continue
        if 1 <= port <= 65535:
            last = port
    return last


def latest_qa_up_log_dts_host_port(repo_root: Path) -> Optional[int]:
    """DTS host port from the newest ``docker/logs/qa-up-*.log``, if any."""
    log_dir = repo_root / "docker" / "logs"
    if not log_dir.is_dir():
        return None
    candidates = sorted(log_dir.glob("qa-up-*.log"))
    if not candidates:
        return None
    try:
        text = candidates[-1].read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    return parse_qa_up_log_dts_host_port(text)


_QA_UP_LOG_DTS_HTTPS_PORT_RE = re.compile(
    r"QA_DTS_HTTPS_HOST_PORT\s*[=:]?\s*(\d+)",
    re.IGNORECASE,
)


def parse_qa_up_log_dts_https_host_port(text: str) -> Optional[int]:
    """Parse DTS HTTPS host publish port from a ``qa-up --with-dts`` log body."""
    if not text:
        return None
    last: Optional[int] = None
    for m in _QA_UP_LOG_DTS_HTTPS_PORT_RE.finditer(text):
        try:
            port = int(m.group(1))
        except ValueError:
            continue
        if 1 <= port <= 65535:
            last = port
    return last


def latest_qa_up_log_dts_https_host_port(repo_root: Path) -> Optional[int]:
    """DTS HTTPS host port from the newest ``docker/logs/qa-up-*.log``, if any."""
    log_dir = repo_root / "docker" / "logs"
    if not log_dir.is_dir():
        return None
    candidates = sorted(log_dir.glob("qa-up-*.log"))
    if not candidates:
        return None
    try:
        text = candidates[-1].read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    return parse_qa_up_log_dts_https_host_port(text)


def resolve_qa_dts_https_base(
    repo_root: Path,
    container: Optional[str] = None,
) -> str:
    """Host-visible DTS HTTPS origin for host-side CONFIDENTIAL seeds (#7420).

    Order:

    1. ``DTS_HTTPS_URL`` env (explicit operator override, e.g. the
       ``qa-up --with-dts`` banner value)
    2. ``docker port`` on the QA DTS cell for the in-cell HTTPS port
       (the running cell's real publish mapping, suffix-aware)
    3. Newest ``qa-up-*.log`` ``QA_DTS_HTTPS_HOST_PORT`` line
    4. :func:`resolve_qa_dts_https_host_port` (``DTS_HTTPS_HOST_PORT`` /
       ``DTS_HTTPS_PORT`` env, else preferred-when-free / freeport)
    """
    raw = os.environ.get("DTS_HTTPS_URL", "").strip()
    if raw:
        return raw.rstrip("/")
    if container is None:
        container = qa_dts_container()
    published = published_qa_dts_host_port(
        container, container_port=QA_DTS_CONTAINER_HTTPS_PORT
    )
    if published is not None:
        return qa_dts_https_base_url(published)
    logged = latest_qa_up_log_dts_https_host_port(repo_root)
    if logged is not None:
        return qa_dts_https_base_url(logged)
    return qa_dts_https_base_url(resolve_qa_dts_https_host_port())


def resolve_qa_dts_health_host_port(
    repo_root: Path,
    container: Optional[str] = None,
) -> tuple[int, str]:
    """Host port for ``qa-health`` DTS (Tomcat) probing (#6237).

    Order:

    1. ``DTS_HOST_PORT`` / ``DTS_PORT`` env (explicit operator override)
    2. ``docker port`` on the QA DTS cell for the current suffix (#6704)
    3. Newest ``qa-up-*.log`` DTS host publish line
    4. :func:`resolve_qa_dts_host_port` (preferred-when-free / freeport)

    Returns ``(port, source)`` where source is ``env``, ``docker``,
    ``qa-up-log``, or ``preferred``.
    """
    if container is None:
        container = qa_dts_container()
    for key in ("DTS_HOST_PORT", "DTS_PORT"):
        raw = os.environ.get(key, "").strip()
        if raw:
            try:
                port = int(raw)
            except ValueError:
                continue
            if 1 <= port <= 65535:
                return port, "env"
    published = published_qa_dts_host_port(container)
    if published is not None:
        return published, "docker"
    logged = latest_qa_up_log_dts_host_port(repo_root)
    if logged is not None:
        return logged, "qa-up-log"
    return resolve_qa_dts_host_port(), "preferred"


def _docker_container_present(container_name: str) -> bool:
    """True when ``docker inspect`` finds ``container_name`` (any state).

    Never raises: missing docker, daemon errors, and unknown containers
    all map to False so unit tests and fail-fast paths stay hermetic.
    """
    if not container_name:
        return False
    try:
        completed = subprocess.run(
            ["docker", "inspect", container_name],
            shell=False,
            check=False,
            capture_output=True,
            text=True,
        )
    except OSError:
        return False
    return completed.returncode == 0


def qa_cms_base_url(port: int) -> str:
    """Base URL for the QA CMS cell on the given host port."""
    return f"http://127.0.0.1:{port}"


def qa_cms_probe_url(port: int) -> str:
    """Health probe URL for the QA CMS cell.

    Honors :data:`QA_CMS_PROBE_PATH_ENV` (``RHYTHMYX_HEALTH_PATH``) so the
    QA cell, in-image ``rhythmyx_healthcheck.py`` (#2481), and any
    external orchestrator can be configured from the same env var. The
    default path is the matrix-recommended primary (#2482); see
    :data:`PROBE_URL_MATRIX` in :mod:`rhythmyx_ready`.
    """
    env_override = os.environ.get(QA_CMS_PROBE_PATH_ENV, "").strip()
    path = env_override or QA_CMS_PROBE_PATH
    return f"{qa_cms_base_url(port)}{path}"


def qa_dts_base_url(port: int) -> str:
    """Base URL for the QA DTS (Tomcat) cell on the given host port."""
    return f"http://127.0.0.1:{port}"


def qa_dts_https_base_url(port: int) -> str:
    """HTTPS base URL for the QA DTS cell on the given host HTTPS port.

    Serves the CONFIDENTIAL paths (metadata extractor seed, #6375); the
    cell uses its shipped TLS identity, so host callers must allow the
    untrusted chain (Playwright ``ignoreHTTPSErrors`` / ``curl -k``).
    """
    return f"https://127.0.0.1:{port}"


def qa_dts_probe_url(port: int) -> str:
    """Health probe URL for the QA DTS cell (Tomcat root)."""
    return f"{qa_dts_base_url(port)}{QA_DTS_PROBE_PATH}"


def ensure_compose_db_host_ports() -> dict[str, int]:
    """Resolve compose DB host ports and pin them in ``os.environ`` (#2004).

    Compose maps ``${MYSQL_PORT:-3306}:3306``, ``${POSTGRES_PORT:-5433}:5432``,
    and ``${MSSQL_PORT:-1433}:1433``. Process-env pins override ``.env.compose``
    defaults so concurrent worktrees do not fail with address-already-in-use.
    Returns mapping of env key → resolved host port.
    """
    specs = (
        ("MYSQL_PORT", PREFERRED_MYSQL_HOST_PORT),
        ("POSTGRES_PORT", PREFERRED_POSTGRES_HOST_PORT),
        ("MSSQL_PORT", PREFERRED_MSSQL_HOST_PORT),
    )
    resolved: dict[str, int] = {}
    for env_key, preferred in specs:
        port = resolve_host_port(env_key, preferred=preferred)
        os.environ[env_key] = str(port)
        resolved[env_key] = port
    return resolved


def ensure_compose_host_ports() -> tuple[int, int]:
    """Resolve CMS/DTS (and DB) host ports for compose and pin ``os.environ``.

    Compose already maps ``${CMS_PORT:-9992}:9992`` and
    ``${DTS_PORT:-9980}:9980``. Pinning the resolved values into the process
    environment makes ``docker compose`` and later ``verify`` in the same
    session use the same published ports (critical for multi-worktree freeport).

    Also pins ``MYSQL_PORT`` / ``POSTGRES_PORT`` / ``MSSQL_PORT`` via
    :func:`ensure_compose_db_host_ports` so full compose stacks share the
    freeport contract (#2004).
    """
    cms = resolve_host_port("CMS_PORT", preferred=PREFERRED_VERIFY_CMS_HOST_PORT)
    dts = resolve_host_port("DTS_PORT", preferred=PREFERRED_VERIFY_DTS_HOST_PORT)
    os.environ["CMS_PORT"] = str(cms)
    os.environ["DTS_PORT"] = str(dts)
    ensure_compose_db_host_ports()
    return cms, dts


def ensure_qa_cms_host_port() -> int:
    """Resolve QA CMS host port and pin it for child processes / discovery."""
    port = resolve_qa_cms_host_port()
    os.environ["QA_CMS_HOST_PORT"] = str(port)
    # matrix-install-smoke reads CMS_HOST_PORT / QA_CMS_HOST_PORT for docker -p (#2005).
    os.environ.setdefault("CMS_HOST_PORT", str(port))
    return port


def resolve_qa_dts_host_port() -> int:
    """Host port for the QA DTS (Tomcat) matrix cell publish mapping.

    Override with ``DTS_HOST_PORT`` or ``DTS_PORT`` (the existing
    DTS_PORT/freeport convention, #2005); else preferred 9983 when free,
    else freeport. Exports nothing by itself — callers that start the
    cell should pin the chosen port via :func:`ensure_qa_dts_host_port`.
    """
    return resolve_host_port(
        "DTS_HOST_PORT",
        "DTS_PORT",
        preferred=PREFERRED_QA_DTS_HOST_PORT,
    )


def ensure_qa_dts_host_port() -> int:
    """Resolve QA DTS host port and pin it for child processes / discovery."""
    port = resolve_qa_dts_host_port()
    os.environ["DTS_HOST_PORT"] = str(port)
    # DTS_PORT doubles as the compose-stack DTS override; setdefault only so
    # an explicit operator pin for compose is never clobbered (#2005).
    os.environ.setdefault("DTS_PORT", str(port))
    return port


def resolve_qa_dts_https_host_port() -> int:
    """Host port for the QA DTS cell HTTPS publish mapping.

    Override with ``DTS_HTTPS_HOST_PORT`` or ``DTS_HTTPS_PORT`` (mirrors
    the HTTP ``DTS_HOST_PORT`` / ``DTS_PORT`` convention, #2005); else
    preferred 8443 when free, else freeport. The in-cell listen port is
    fixed (:data:`QA_DTS_CONTAINER_HTTPS_PORT`). Exports nothing by
    itself — callers that start the cell pin via
    :func:`ensure_qa_dts_https_host_port` so the matrix run publishes the
    same mapping (#6375).
    """
    return resolve_host_port(
        "DTS_HTTPS_HOST_PORT",
        "DTS_HTTPS_PORT",
        preferred=PREFERRED_QA_DTS_HTTPS_HOST_PORT,
    )


def ensure_qa_dts_https_host_port() -> int:
    """Resolve QA DTS HTTPS host port and pin it for child processes."""
    port = resolve_qa_dts_https_host_port()
    os.environ["DTS_HTTPS_HOST_PORT"] = str(port)
    # ``DTS_HTTPS_PORT`` mirrors the HTTP ``DTS_PORT`` doubling; setdefault
    # only so an explicit operator pin is never clobbered (#2005).
    os.environ.setdefault("DTS_HTTPS_PORT", str(port))
    return port


def _build_arg_parser() -> argparse.ArgumentParser:
    """Build the top-level arg parser with the canonical subcommand
    set. Subcommand-specific flags live in ``_build_<sub>_parser``.
    """
    p = argparse.ArgumentParser(
        prog="perc-devctl.py",
        description=(
            "Cross-platform docker dev/test stack control. Each "
            "subcommand writes full output to a timestamped file under "
            "docker/logs/ and emits a single RESULT:OK/FAIL line on "
            "stdout for agent workflows."
        ),
    )
    p.add_argument(
        "--repo-root",
        type=Path,
        default=None,
        help="Repo root (default: parent of this script's grandparent).",
    )
    p.add_argument(
        "--env-file",
        default=None,
        help=(
            f"docker compose env file (default: {DEFAULT_ENV_FILE} if it "
            f"exists, else {ENV_FILE_FALLBACK})."
        ),
    )
    p.add_argument(
        "--compose-file",
        default=DEFAULT_COMPOSE_FILE,
        help=(
            f"docker compose file "
            f"(default: {DEFAULT_COMPOSE_FILE})."
        ),
    )
    sub = p.add_subparsers(dest="command", required=True)

    # install
    pi = sub.add_parser(
        "install",
        help="Run the host-side installer (scripts/install-cms-dev.py).",
    )
    pi.add_argument("--reset", action="store_true")
    pi.add_argument("--no-bootstrap", action="store_true")
    pi.add_argument("--install-root")
    pi.add_argument("--dry-run", action="store_true")

    # up
    pu = sub.add_parser("up", help="Start mysql + cms-dts compose stack.")
    pu.add_argument("--build", action="store_true")
    pu.add_argument("--dry-run", action="store_true")

    # down
    pd = sub.add_parser("down", help="Stop compose stack.")
    pd.add_argument("--volumes", action="store_true")
    pd.add_argument("--dry-run", action="store_true")

    # status
    ps = sub.add_parser("status", help="Print concise stack status.")
    ps.add_argument("--dry-run", action="store_true")

    # verify
    pv = sub.add_parser("verify", help="Verify running stack health.")
    pv.add_argument("--timeout-seconds", type=int, default=VERIFY_TIMEOUT_SECONDS_DEFAULT)
    pv.add_argument("--interval-seconds", type=int, default=VERIFY_INTERVAL_SECONDS_DEFAULT)
    pv.add_argument("--dry-run", action="store_true")

    # it-verify
    pit = sub.add_parser(
        "it-verify",
        help="Run Maven integration verification with compose profile.",
    )
    pit.add_argument("--dry-run", action="store_true")

    # deploy-jar
    pdj = sub.add_parser("deploy-jar", help="Hot deploy a built jar.")
    pdj.add_argument("--jar", required=True)
    pdj.add_argument("--target", default="both")
    pdj.add_argument("--restart", action="store_true")
    pdj.add_argument("--verify", action="store_true")
    pdj.add_argument("--dry-run", action="store_true")

    # verify-fix
    pvf = sub.add_parser(
        "verify-fix",
        help="Deploy jar and run verification as one operation.",
    )
    pvf.add_argument("--jar", required=True)
    pvf.add_argument("--target", default="both")
    pvf.add_argument("--restart", action="store_true")
    pvf.add_argument("--no-restart", action="store_true")
    pvf.add_argument(
        "--timeout-seconds",
        type=int,
        default=VERIFY_FIX_TIMEOUT_SECONDS_DEFAULT,
    )
    pvf.add_argument("--dry-run", action="store_true")

    # logs-path
    sub.add_parser("logs-path", help="Print the logs directory path.")

    # inspect-install
    sub.add_parser(
        "inspect-install",
        help="Capture effective CMS and DTS database configuration.",
    )

    # show-generated-passwords
    sub.add_parser(
        "show-generated-passwords",
        help="Capture generated passwords file from running container.",  # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6568, precedent #6569/#6341) - help-text vocabulary, no secret value.
    )

    # --- QA mode (H2 Docker, no host install) — #1827 slice 1 / #1927 ---
    pqu = sub.add_parser(
        "qa-up",
        help=(
            "Start CMS on H2 in Docker for QA/Playwright (no host install). "
            "Waits for health; prints TEST_CMS_URL and admin creds hint."
        ),
    )
    pqu.add_argument(
        "--timeout-seconds",
        type=int,
        default=QA_PROBE_TIMEOUT_SECONDS_DEFAULT,
        help=(
            f"Seconds to wait for CMS ready during install/start "
            f"(default: {QA_PROBE_TIMEOUT_SECONDS_DEFAULT})."
        ),
    )
    pqu.add_argument(
        "--skip-image-build",
        action="store_true",
        help="Pass --skip-image-build to matrix-install-smoke (reuse local image).",
    )
    pqu.add_argument(
        "--then-qa-deploy-webui",
        action="store_true",
        help=(
            "After a successful qa-up, copy WebUI/target/generated-webui/"
            "cm/modern into the H2 QA WAR (#3948 / #4141). Required when "
            "--skip-image-build leaves a stale SPA without "
            "object-storage / rss-atom / icalendar / sitemap-xml kind "
            "options and Action Menus developer-am-new catalog chrome. "
            "With --skip-image-build, also copies perc-system/rest/"
            "sitemanage/extensions-workflow/utils SNAPSHOTs plus mail2 / "
            "jakarta.mail 2.x into WEB-INF/lib (#4174 / #4456 / #5323)."
        ),
    )
    pqu.add_argument(
        "--then-qa-deploy-war-jars",
        action="store_true",
        help=(
            "After a successful qa-up, copy perc-system, rest, "
            "sitemanage, extensions-workflow, and utils SNAPSHOTs plus "
            "commons-email2-core / commons-email2-jakarta / jakarta.mail "
            "2.x into the H2 QA WAR WEB-INF/lib (#4174 / #4456 / #5323). "
            "Implied by --then-qa-deploy-webui when --skip-image-build "
            "is set."
        ),
    )
    pqu.add_argument(
        "--no-restart-jetty",
        action="store_true",
        help=(
            "With --then-qa-deploy-war-jars, copy SNAPSHOTs without "
            "in-cell StopJetty/StartJetty (default restarts Jetty)."
        ),
    )
    pqu.add_argument(
        "--with-dts",
        action="store_true",
        help=(
            "Also bring up the QA DTS (Tomcat) matrix cell beside CMS "
            "(spec 2402-qa-dts-publish, #6237). Prints DTS_URL / "
            "PUBLISHED_SITE_URL / PUBLISHED_CATEGORY_URL in the endpoint "
            "banner. Default (flag absent) path is unchanged."
        ),
    )
    pqu.add_argument(
        "--with-apache",
        action="store_true",
        help=(
            "Also bring up the QA Apache httpd frontend sidecar "
            "(issue #7323; implies --with-dts). Terminates 80/443, "
            "serves the published fixture site, and reverse-proxies the "
            "DTS service contexts to the Tomcat cell. Prints APACHE_URL / "
            "APACHE_HTTPS_URL / APACHE_HOSTNAME / APACHE_CA_PEM in the "
            "endpoint banner. Default (flag absent) path is unchanged."
        ),
    )
    pqu.add_argument(
        "--with-openldap",
        action="store_true",
        help=(
            "Also bring up the QA OpenLDAP directory sidecar "
            "(issue #9026) seeded from docker/openldap/seed.ldif. "
            "Publishes a freeport and prints QA_LDAP_HOST_PORT / LDAP_URL / "
            "LDAP_CONTAINER_URL / LDAP_BASE_DN / LDAP_ADMIN_DN in the "
            "endpoint banner. Default (flag absent) path is unchanged."
        ),
    )
    pqu.add_argument(
        "--cell-suffix",
        default=None,
        help=(
            "Isolate the cell name for parallel shards (#6704): the "
            "sanitized value appends to perc-matrix-<product>-<db> so "
            "this qa-up never rm -f's another shard's in-flight cell. "
            f"Defaults to {QA_CELL_SUFFIX_ENV} env; unset keeps the "
            "legacy fixed names."
        ),
    )
    pqu.add_argument(
        "--skip-preflight",
        action="store_true",
        help=(
            "Skip the automatic strict rebuild-chain + SNAPSHOT-provenance "
            "preflight before the matrix run (#2486 / #6709 / #6739). "
            "The flag is forwarded to the child matrix-install-smoke run "
            "so its own inner stale gate is skipped too (#6857). "
            "Not recommended: without it a stale WAR or a branch-built "
            "SNAPSHOT in the shared local repo boots a Frankenstein cell."
        ),
    )
    pqu.add_argument(
        "--m2-root",
        type=Path,
        default=None,
        help=(
            "Maven local repository root for the automatic preflight "
            "(default: resolved like mvn — -Dmaven.repo.local in "
            "MAVEN_ARGS/MAVEN_OPTS/~/.mavenrc/.mvn/maven.config, "
            "settings.xml, else ~/.m2/repository). Point at a per-worktree "
            "repo (docker/scripts/maven_local_repo.py, #6739) to isolate "
            "this cell from sibling worktrees."
        ),
    )
    pqu.add_argument(
        "--provenance",
        dest="provenance",
        action="store_true",
        help=(
            "Verify m2 SNAPSHOT jars were built from this checkout during "
            "the automatic preflight (default; branch-built jars in the "
            "shared repo fail the gate, #6709)."
        ),
    )
    pqu.add_argument(
        "--no-provenance",
        dest="provenance",
        action="store_false",
        help="Skip the SNAPSHOT provenance check in the automatic preflight.",
    )
    pqu.set_defaults(provenance=True)
    pqu.add_argument("--dry-run", action="store_true")

    # --- Rebuild-chain preflight — #2486 / #2532 ---
    pqp = sub.add_parser(
        "qa-preflight",
        help=(
            "Detect a stale WebUI WAR vs a freshly built sitemanage "
            "SNAPSHOT before qa-up (#2486 / #2532), and verify m2 "
            "rest/sitemanage SNAPSHOTs were built from this checkout "
            "(--no-provenance to skip, #6709). Default content hash "
            "(SHA-256 m2 jar vs WAR zip entry); --no-content-hash for "
            "mtime-only. Exits non-zero in --strict mode when stale."
        ),
    )
    pqp.add_argument("--strict", action="store_true")
    pqp.add_argument(
        "--no-content-hash",
        action="store_true",
        help="Mtime-only comparison (disable default SHA-256 content hash).",
    )
    pqp.add_argument(
        "--no-provenance",
        action="store_true",
        help="Skip the m2 SNAPSHOT provenance check (#6709).",
    )
    pqp.add_argument("--dry-run", action="store_true")

    # --- Rebuild-chain driver — #2533 ---
    pqrc = sub.add_parser(
        "qa-rebuild-chain",
        help=(
            "Run sitemanage install → WebUI package → "
            "license:aggregate-add-third-party (no -N) → "
            "secure-membership package → "
            "perc-distribution-tree package via repo-root mvnw "
            "(#2533 / #4420). Use after STALE preflight or SNAPSHOT changes."
        ),
    )
    pqrc.add_argument(
        "--skip-tests",
        action="store_true",
        help="Pass -DskipTests on the sitemanage step (WebUI/dist always skip).",
    )
    pqrc.add_argument(
        "--dist-only",
        action="store_true",
        help=(
            "Skip sitemanage/WebUI; still generate Maven license inventory "
            "when missing, then package perc-distribution-tree."
        ),
    )
    pqrc.add_argument(
        "--timeout-seconds",
        type=int,
        default=None,
        metavar="N",
        help="Optional wall-clock timeout per Maven step.",
    )
    pqrc.add_argument(
        "--then-qa-up",
        action="store_true",
        help=(
            "After a successful rebuild chain, run qa-up "
            "(narrow optional handoff; fails if chain fails). "
            "Also copies generated-webui/cm/modern into the cell "
            "unless --skip-webui-deploy (#3948)."
        ),
    )
    pqrc.add_argument(
        "--then-qa-deploy-webui",
        action="store_true",
        help=(
            "After a successful rebuild chain (and after --then-qa-up "
            "when both are set), copy WebUI/target/generated-webui/"
            "cm/modern into the running H2 QA cell (#3948)."
        ),
    )
    pqrc.add_argument(
        "--skip-webui-deploy",
        action="store_true",
        help=(
            "Do not copy the modern SPA after --then-qa-up "
            "(opt out of the implied post-jar WebUI deploy)."
        ),
    )
    pqrc.add_argument(
        "--skip-image-build",
        action="store_true",
        help="With --then-qa-up: pass --skip-image-build to qa-up.",
    )
    pqrc.add_argument(
        "--with-dts",
        action="store_true",
        help=(
            "With --then-qa-up: pass --with-dts to qa-up (bring up the "
            "QA DTS cell too; spec 2402-qa-dts-publish, #6237)."
        ),
    )
    pqrc.add_argument(
        "--with-apache",
        action="store_true",
        help=(
            "With --then-qa-up: pass --with-apache to qa-up (bring up "
            "the QA Apache frontend sidecar too; implies --with-dts, "
            "issue #7323)."
        ),
    )
    pqrc.add_argument("--dry-run", action="store_true")

    pqh = sub.add_parser(
        "qa-health",
        help=(
            "Poll QA CMS health URL until ready or timeout "
            "(default: running cell published port, then env, then preferred)."
        ),
    )
    pqh.add_argument(
        "--timeout-seconds",
        type=int,
        default=QA_PROBE_TIMEOUT_SECONDS_DEFAULT,
        help=f"Seconds to wait (default: {QA_PROBE_TIMEOUT_SECONDS_DEFAULT}).",
    )
    pqh.add_argument(
        "--interval-seconds",
        type=int,
        default=QA_PROBE_INTERVAL_SECONDS_DEFAULT,
        help=f"Poll interval seconds (default: {QA_PROBE_INTERVAL_SECONDS_DEFAULT}).",
    )
    pqh.add_argument(
        "--url",
        default=None,
        help=(
            "Probe URL (default: QA_CMS_HOST_PORT / CMS_HOST_PORT env, else "
            "docker port on this shard's QA CMS cell, else last qa-up log, "
            f"else preferred {PREFERRED_QA_CMS_HOST_PORT} when free)."
        ),
    )
    pqh.add_argument(
        "--with-dts",
        action="store_true",
        help=(
            "Require the QA DTS (Tomcat) cell probe alongside CMS "
            "(spec 2402-qa-dts-publish, #6237). Without the flag, a "
            "running DTS cell is still gated (auto-detect); the flag "
            "fails fast when the DTS cell is absent."
        ),
    )
    pqh.add_argument(
        "--with-apache",
        action="store_true",
        help=(
            "Require the QA Apache frontend probes alongside CMS "
            "(issue #7323). Without the flag, a running Apache sidecar "
            "is still gated (auto-detect); the flag fails fast when the "
            "Apache cell is absent."
        ),
    )
    pqh.add_argument(
        "--with-openldap",
        action="store_true",
        help=(
            "Require the QA OpenLDAP sidecar probe alongside CMS "
            "(issue #9026). Without the flag, a running OpenLDAP sidecar "
            "is still gated (auto-detect); the flag fails fast when the "
            "sidecar is absent."
        ),
    )
    pqh.add_argument(
        "--cell-suffix",
        default=None,
        help=(
            "Probe the cell for this parallel shard (#6704): the "
            "sanitized value appends to perc-matrix-<product>-<db>. "
            f"Defaults to {QA_CELL_SUFFIX_ENV} env; unset probes the "
            "legacy fixed names."
        ),
    )
    pqh.add_argument("--dry-run", action="store_true")

    pqd = sub.add_parser(
        "qa-down",
        help=(
            "Tear down the H2 QA CMS cell (docker rm -f). "
            "Frees published ports; does not leave multi-GB orphans."
        ),
    )
    pqd.add_argument(
        "--container",
        default=None,
        help=(
            "Container name to remove (default: QA CMS cell for the "
            f"current cell suffix, i.e. {QA_CMS_CONTAINER} when "
            f"{QA_CELL_SUFFIX_ENV} is unset)."
        ),
    )
    pqd.add_argument(
        "--cell-suffix",
        default=None,
        help=(
            "Isolate the cell name for parallel shards (#6704): appends "
            "to perc-matrix-<product>-<db> so this qa-down only removes "
            f"this shard's cell. Defaults to {QA_CELL_SUFFIX_ENV} env."
        ),
    )
    pqd.add_argument("--dry-run", action="store_true")

    pqlc = sub.add_parser(
        "qa-ldap-configure",
        help=(
            "Wire one QA CMS cell's LDAP configuration to the OpenLDAP "
            "sidecar (issue #9059): upserts the DirectoryServices / "
            "DirectorySet server config plus perc-secured-sections "
            "properties for a cell started with qa-up --with-openldap, "
            "then restarts Jetty in-cell detached. Suffix-scoped — "
            "never touches another shard's cell. Default (flag absent "
            "everywhere else) path is unchanged."
        ),
    )
    pqlc.add_argument(
        "--container",
        default=None,
        help=(
            "CMS cell container to configure (default: QA CMS cell for "
            f"the current cell suffix, i.e. {QA_CMS_CONTAINER} when "
            f"{QA_CELL_SUFFIX_ENV} is unset)."
        ),
    )
    pqlc.add_argument(
        "--ldap-container",
        default=None,
        help=(
            "OpenLDAP sidecar container the CMS cell should talk to "
            "over the cell network (default: sidecar for the current "
            "cell suffix). The CMS cell resolves it by container name, "
            "not by the host-published port."
        ),
    )
    pqlc.add_argument(
        "--cell-suffix",
        default=None,
        help=(
            "Isolate the cell for parallel shards (#6704): derives both "
            "the CMS cell and the OpenLDAP sidecar names from the "
            f"suffix. Defaults to {QA_CELL_SUFFIX_ENV} env."
        ),
    )
    pqlc.add_argument(
        "--no-restart-jetty",
        action="store_true",
        help=(
            "Write the config files without the in-cell detached Jetty "
            "restart (caller restarts and runs qa-health afterwards)."
        ),
    )
    pqlc.add_argument("--dry-run", action="store_true")

    pqsl = sub.add_parser(
        "qa-service-lifecycle",
        help=(
            "Install CMS/DTS service units in a systemd PID-1 QA cell and "
            "drive the test instance lifecycle with real systemctl "
            "start/stop/restart/status + journalctl (GH-7324). "
            "In-container systemd only — never touches host systemd."
        ),
    )
    pqsl.add_argument(
        "--product",
        choices=("cms", "dts"),
        default="cms",
        help="Product cell to exercise (default: cms).",
    )
    pqsl.add_argument(
        "--cell-suffix",
        default=None,
        help=(
            "Isolate the systemd cell name for parallel shards (#6704): "
            "appends to perc-matrix-<product>-systemd so this run never "
            f"rm -f's another shard's cell. Defaults to {QA_CELL_SUFFIX_ENV} env."
        ),
    )
    pqsl.add_argument(
        "--timeout-seconds",
        type=int,
        default=QA_PROBE_TIMEOUT_SECONDS_DEFAULT,
        help=(
            "Seconds to wait for product readiness after systemctl start "
            f"(default: {QA_PROBE_TIMEOUT_SECONDS_DEFAULT})."
        ),
    )
    pqsl.add_argument(
        "--install-timeout-seconds",
        type=int,
        default=1800,
        help=(
            "Seconds to allow the silent in-cell install (default: 1800)."
        ),
    )
    pqsl.add_argument(
        "--skip-image-build",
        action="store_true",
        help="Reuse local percussion-matrix-cell / systemd images.",
    )
    pqsl.add_argument(
        "--keep",
        action="store_true",
        help=(
            "Leave the systemd cell container running after the run "
            "(debugging; default removes it so no units/links linger)."
        ),
    )
    pqsl.add_argument(
        "--apparmor-profile",
        default=None,
        metavar="PROFILE",
        help=(
            "Host-loaded AppArmor profile for the systemd cell "
            "(GH-7332; e.g. perc-systemd-cell from "
            "docker/matrix/apparmor/). Only needed on Docker hosts "
            "whose default profile denies the ENTRYPOINT cgroup "
            "remount (otherwise the run fail-closes at wait-systemd). "
            "Never unconfined, never --privileged."
        ),
    )
    pqsl.add_argument("--dry-run", action="store_true")

    pqpf = sub.add_parser(
        "qa-publish-fixture",
        help=(
            "Stage the QA fixture published site and deploy it into the "
            "in-cell DTS Tomcat webapps as the `published` context "
            "(spec 2402-qa-dts-publish slice 3, #6243). Copies the "
            "publish-time web_resources tree from the CMS cell, writes "
            "fixture home + category pages, and prints "
            "PUBLISHED_SITE_URL / PUBLISHED_CATEGORY_URL for Playwright."
        ),
    )
    pqpf.add_argument(
        "--container",
        default=None,
        help=(
            "DTS cell name (default: QA DTS cell for the current cell "
            f"suffix, i.e. {QA_DTS_CONTAINER} when {QA_CELL_SUFFIX_ENV} "
            "is unset)."
        ),
    )
    pqpf.add_argument(
        "--cms-container",
        default=None,
        help=(
            "CMS cell name (web_resources source, default: QA CMS cell "
            "for the current cell suffix, i.e. "
            f"{QA_CMS_CONTAINER} when {QA_CELL_SUFFIX_ENV} is unset)."
        ),
    )
    pqpf.add_argument(
        "--dts-url",
        default=None,
        help=(
            "DTS base URL (default: DTS_HOST_PORT / DTS_PORT env, else "
            "docker port on the DTS cell, else last qa-up log, else "
            f"preferred {PREFERRED_QA_DTS_HOST_PORT} when free)."
        ),
    )
    pqpf.add_argument(
        "--install-root",
        default=QA_INSTALL_ROOT,
        help=(
            "DTS install root inside the DTS cell "
            f"(default: {QA_INSTALL_ROOT})."
        ),
    )
    pqpf.add_argument(
        "--cms-install-root",
        default=QA_INSTALL_ROOT,
        help=(
            "CMS install root inside the CMS cell (web_resources source, "
            f"default: {QA_INSTALL_ROOT})."
        ),
    )
    pqpf.add_argument(
        "--staging-dir",
        default=None,
        help=(
            "Host staging dir (default: <repo>/tmp/qa-fixture-published, "
            "suffix-scoped per shard when PERC_QA_CELL_SUFFIX is set)."
        ),
    )
    pqpf.add_argument(
        "--timeout-seconds",
        type=int,
        default=120,
        help="Seconds to wait for Tomcat to serve the fixture (default: 120).",
    )
    pqpf.add_argument("--dry-run", action="store_true")

    pqsf = sub.add_parser(
        "qa-seed-widget-fixtures",
        help=(
            "Seed the QA DTS cell's widget fixtures: provision a known "
            "deliverymanager password into the cell tomcat-users.xml, "
            "PUT the published feed fixture descriptor and index rows over "
            "container-local HTTPS, and verify the feed serves entries "
            "(spec 2402-qa-dts-publish slice 8, #6341). The credential "
            "stays in this fixture step — specs assert the seeded feed "
            "with no auth."
        ),
    )
    pqsf.add_argument(
        "--container",
        default=None,
        help=(
            "DTS cell name (default: QA DTS cell for the current cell "
            f"suffix, i.e. {QA_DTS_CONTAINER} when {QA_CELL_SUFFIX_ENV} "
            "is unset)."
        ),
    )
    pqsf.add_argument(
        "--install-root",
        default=QA_INSTALL_ROOT,
        help=(
            "DTS install root inside the DTS cell "
            f"(default: {QA_INSTALL_ROOT})."
        ),
    )
    pqsf.add_argument(
        "--staging-dir",
        default=None,
        help="Host staging dir (default: <repo>/tmp/qa-seed-widget-fixtures).",
    )
    pqsf.add_argument(
        "--https-port",
        type=int,
        default=8443,
        help=(
            "In-cell DTS HTTPS port (default: 8443, the shipped "
            "https.port; container-local for the seed curls, and published "
            "on QA_DTS_HTTPS_HOST_PORT by qa-up --with-dts for host-side "
            "seeds (#6375)."
        ),
    )
    pqsf.add_argument(
        "--delivery-user",
        default="ps_manager",
        help="Deliverymanager login to provision (default: ps_manager).",
    )
    pqsf.add_argument(
        "--delivery-password",
        default=None,
        help=(
            "Deliverymanager password to provision (default: fresh random "
            "value per seed; override with DTS_DELIVERY_PASSWORD env when "
            "an operator needs to reproduce the seed by hand — never commit "
            "a real secret)."
        ),
    )
    pqsf.add_argument(
        "--dts-url",
        default=None,
        help=(
            "Host-visible DTS base URL for the feed verify GET (default: "
            "DTS_HOST_PORT / DTS_PORT env, else docker port on the DTS "
            "cell, else last qa-up log, else preferred 9983 when free)."
        ),
    )
    pqsf.add_argument(
        "--membership-password",
        default=None,
        help=(
            "Membership fixture account password to provision "
            "(default: fresh random value per seed; override with "
            "DTS_MEMBERSHIP_PASSWORD env when the aggregate membership "
            "case must replay it via DTS_FIXTURE_PASSWORD — use a "
            "probe-style Qa-<digits>!x9 value, the only shape the "
            "service honors at login (#7420) — never commit "
            "a real secret)."
        ),
    )
    pqsf.add_argument(
        "--timeout-seconds",
        type=int,
        default=240,
        help="Seconds to wait for the credential to take (default: 240).",
    )
    pqsf.add_argument("--dry-run", action="store_true")

    pqdw = sub.add_parser(
        "qa-deploy-webui",
        help=(
            "Hot-copy the built WebUI modern SPA (entry perc-modern-ui.js + "
            "hashed chunks + CSS + any index.html) into the H2 QA WAR. "
            "Post-jar companion: run this after rest/sitemanage SNAPSHOT "
            "copies so the live kind select keeps object-storage, "
            "rss-atom, icalendar, and sitemap-xml and Action Menus "
            "catalog New chrome (#3893 / #3948 / #4141 / #4123). "
            "Does not docker-restart the cell."
        ),
    )
    pqdw.add_argument(
        "--src",
        default=None,
        help=(
            "Host modern directory (default: "
            "WebUI/target/generated-webui/cm/modern)."
        ),
    )
    pqdw.add_argument(
        "--container",
        default=None,
        help=(
            "QA cell name (default: QA CMS cell for the current cell "
            f"suffix, i.e. {QA_CMS_CONTAINER} when {QA_CELL_SUFFIX_ENV} "
            "is unset)."
        ),
    )
    pqdw.add_argument(
        "--skip-object-storage-check",
        "--skip-kind-marker-check",
        action="store_true",
        dest="skip_object_storage_check",
        help=(
            "Allow a bundle whose JS lacks quoted object-storage, "
            "rss-atom, icalendar, sitemap-xml, and/or developer-am-new "
            "markers (#3948 / #4141 / #4123)."
        ),
    )
    pqdw.add_argument("--dry-run", action="store_true")

    pqdj = sub.add_parser(
        "qa-deploy-war-jars",
        help=(
            "Hot-copy perc-system, rest, sitemanage, "
            "extensions-workflow, and utils SNAPSHOT jars plus "
            "commons-email2-core / commons-email2-jakarta / jakarta.mail "
            "2.x into the H2 QA WAR WEB-INF/lib so skip-image-build cells "
            "allow-list sitemap-xml (#4174), ship mail2 (#4456), and "
            "clean <noscript> (#5323). Does not docker-restart the cell."
        ),
    )
    pqdj.add_argument(
        "--container",
        default=None,
        help=(
            "QA cell name (default: QA CMS cell for the current cell "
            f"suffix, i.e. {QA_CMS_CONTAINER} when {QA_CELL_SUFFIX_ENV} "
            "is unset)."
        ),
    )
    pqdj.add_argument(
        "--restart-jetty",
        action="store_true",
        help="In-cell StopJetty.sh then detached StartJetty.sh after copy.",
    )
    pqdj.add_argument(
        "--skip-sitemap-xml-check",
        action="store_true",
        help="Allow perc-system without PSSitemapXmlVirtualSiteSource.",
    )
    pqdj.add_argument(
        "--dest",
        default=QA_WAR_JARS_DEST,
        help=f"Absolute container WEB-INF/lib (default: {QA_WAR_JARS_DEST}).",
    )
    pqdj.add_argument("--dry-run", action="store_true")

    return p


def _resolve_paths(args: argparse.Namespace) -> tuple[Path, Path, Path]:
    """Return (repo_root, env_file, compose_file) resolved from CLI
    args. ``env_file`` falls back to ``.env.compose.example`` when
    ``.env.compose`` is absent (matches the original ``.sh``).
    """
    repo_root = (
        args.repo_root.resolve()
        if args.repo_root
        else Path(__file__).resolve().parents[2]
    )
    env_file = (
        Path(args.env_file).resolve()
        if args.env_file
        else (repo_root / DEFAULT_ENV_FILE).resolve()
    )
    if not env_file.is_file():
        env_file = (repo_root / ENV_FILE_FALLBACK).resolve()
    compose_file = (Path(args.compose_file) if Path(args.compose_file).is_absolute()
                    else (repo_root / args.compose_file)).resolve()
    return repo_root, env_file, compose_file


def _log_dir(repo_root: Path) -> Path:
    """Return the docker/logs directory (created if absent)."""
    d = repo_root / "docker" / "logs"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _ts() -> str:
    return datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")


def _new_log_file(log_dir: Path, prefix: str) -> Path:
    return log_dir / f"{prefix}-{_ts()}.log"


def _run_logged(
    label: str,
    argv: Sequence[str],
    *,
    log_dir: Path,
    cwd: Optional[Path] = None,
    dry_run: bool,
) -> tuple[int, Path]:
    """Run a subprocess and capture full output to ``docker/logs/<label>-<ts>.log``.
    Emits a single ``RESULT:OK`` / ``RESULT:FAIL`` line on stdout for
    agent consumption (matches the original ``.sh`` ``run_logged``).

    Returns ``(exit_code, log_file_path)`` so callers (e.g.
    ``cmd_verify_fix``) can include the log path in their own
    ``RESULT:FAIL`` lines. The agent-workflow contract is
    ``RESULT:OK/FAIL STEP:<label> LOG:<path>``; downstream subcommands
    MUST include the path so retry/loop diagnostics stay reachable.

    Cross-platform note: the log file is opened inside a ``with``
    block in BOTH the dry-run and real-run paths so the OS file
    handle is released deterministically. On Windows, leaving an
    unclosed ``open("w")`` handle causes ``PermissionError
    [WinError 32]`` when a later code path tries to open a file in
    the same directory (the OS keeps the handle locked until
    Python's garbage collector runs, which is unpredictable across
    tests). The ``with`` block fixes this on Windows without
    affecting the POSIX behavior.
    """
    log_file = _new_log_file(log_dir, label)
    if dry_run:
        LOG.info("DRY-RUN: %s (cwd=%s)", " ".join(argv), cwd)
        with log_file.open("w", encoding="utf-8") as f:
            f.write(f"DRY-RUN: {' '.join(argv)}\n")
            if cwd:
                f.write(f"cwd={cwd}\n")
        print(f"RESULT:OK STEP:{label} LOG:{log_file}")
        return EXIT_OK, log_file
    LOG.info("Running: %s (cwd=%s)", " ".join(argv), cwd)
    with log_file.open("w", encoding="utf-8") as f:
        completed = subprocess.run(
            list(argv),
            cwd=str(cwd) if cwd else None,
            shell=False,
            check=False,
            stdout=f,
            stderr=subprocess.STDOUT,
        )
    if completed.returncode != 0:
        print(f"RESULT:FAIL STEP:{label} LOG:{log_file}")
        return EXIT_SUBPROCESS_FAILED, log_file
    print(f"RESULT:OK STEP:{label} LOG:{log_file}")
    return EXIT_OK, log_file


def _docker_compose(env_file: Path, compose_file: Path, *args: str) -> List[str]:
    """Build a ``docker compose`` argv list."""
    return [
        "docker", "compose",
        f"--env-file={env_file}",
        f"-f", str(compose_file),
        *args,
    ]


# ---------------------------------------------------------------------------
# Subcommand implementations
# ---------------------------------------------------------------------------


def cmd_install(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    repo_root, env_file, compose_file = paths
    log_dir = _log_dir(repo_root)
    install_argv = [str(repo_root / "scripts" / "install-cms-dev.py")]
    if args.reset:
        install_argv.append("--reset")
    if args.no_bootstrap:
        install_argv.append("--no-bootstrap")
    if args.install_root:
        install_argv.extend(["--install-root", args.install_root])
    rc, _log_path = _run_logged(
        "install",
        install_argv,
        log_dir=log_dir,
        cwd=repo_root,
        dry_run=args.dry_run,
    )
    return rc


def cmd_up(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    repo_root, env_file, compose_file = paths
    log_dir = _log_dir(repo_root)
    cms_port, dts_port = ensure_compose_host_ports()
    db_ports = {
        key: int(os.environ[key])
        for key in ("MYSQL_PORT", "POSTGRES_PORT", "MSSQL_PORT")
        if os.environ.get(key)
    }
    compose_argv = _docker_compose(env_file, compose_file, "up", "-d")
    if args.build:
        compose_argv.append("--build")
    rc, _log_path = _run_logged(
        "up",
        compose_argv,
        log_dir=log_dir,
        cwd=repo_root,
        dry_run=args.dry_run,
    )
    # Agent/operator discovery: published host ports for this worktree cell.
    print(f"CMS_PORT={cms_port}")
    print(f"DTS_PORT={dts_port}")
    for key in ("MYSQL_PORT", "POSTGRES_PORT", "MSSQL_PORT"):
        if key in db_ports:
            print(f"{key}={db_ports[key]}")
    print(f"VERIFY_CMS_URL={resolve_verify_cms_url()}")
    print(f"VERIFY_DTS_URL={resolve_verify_dts_url()}")
    return rc


def cmd_down(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    repo_root, env_file, compose_file = paths
    log_dir = _log_dir(repo_root)
    compose_argv = _docker_compose(env_file, compose_file, "down")
    if args.volumes:
        compose_argv.append("-v")
    rc, _log_path = _run_logged(
        "down",
        compose_argv,
        log_dir=log_dir,
        cwd=repo_root,
        dry_run=args.dry_run,
    )
    return rc


def cmd_status(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    repo_root, env_file, compose_file = paths
    log_dir = _log_dir(repo_root)
    rc, _log_path = _run_logged(
        "status",
        _docker_compose(env_file, compose_file, "ps", "--format", "json"),
        log_dir=log_dir,
        cwd=repo_root,
        dry_run=args.dry_run,
    )
    return rc


def _curl_status(url: str, *, timeout: float) -> int:
    """Return the HTTP status code for ``url``, or 0 on network error."""
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
    except (urllib.error.URLError, TimeoutError, ConnectionError):
        return 0


def _docker_health(container_name: str) -> str:
    """Return docker ``Health.Status`` for ``container_name``.

    Values typically seen by operators / RESULT lines (#2481 / #2537):

    * ``healthy`` / ``unhealthy`` / ``starting`` — when the image has a HEALTHCHECK
    * ``none`` — container exists but has no ``.State.Health`` block
    * ``unknown`` — docker missing, inspect failed, or empty output
    """
    if not container_name:
        return "unknown"
    completed = subprocess.run(
        [
            "docker",
            "inspect",
            "-f",
            # Prefer explicit none over docker template error when Health is absent
            # (same pattern as matrix-install-smoke wait-for-health).
            "{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}",
            container_name,
        ],
        shell=False,
        check=False,
        capture_output=True,
        text=True,
    )
    if completed.returncode != 0:
        return "unknown"
    return (completed.stdout or "").strip() or "unknown"


def _docker_logs_tail(
    container_name: str,
    *,
    tail: int = QA_LOG_SCAN_TAIL_LINES,
    timeout: float = 30.0,
) -> str:
    """Return recent ``docker logs`` text for ``container_name``, or empty.

    Used by ``qa-health`` and compose ``verify`` / ``_verify_inline`` to
    fail-fast when Jetty reports Rhythmyx context startup failure while the
    HTTP port may still answer (#2462 / #2480).
    """
    if not container_name:
        return ""
    try:
        completed = subprocess.run(
            [
                "docker",
                "logs",
                "--tail",
                str(max(1, int(tail))),
                container_name,
            ],
            shell=False,
            check=False,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except (OSError, subprocess.TimeoutExpired):
        return ""
    if completed.returncode != 0:
        return ""
    # docker logs may put stream content on stderr depending on version.
    out = completed.stdout or ""
    err = completed.stderr or ""
    if out and err:
        return out + "\n" + err
    return out or err


def _docker_read_server_log(
    container_name: str,
    *,
    install_root: str = QA_INSTALL_ROOT,
    tail_lines: int = QA_SERVER_LOG_TAIL_LINES,
    timeout: float = 30.0,
) -> str:
    """Tail CMS startup + install logs inside the container (perc-doctor #2556 set).

    Paths always use POSIX ``/``. Missing files are skipped.
    """
    if not container_name:
        return ""
    paths = container_cms_log_paths(install_root)
    server_log = container_server_log_path(install_root)
    # mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #6779, precedent #6781) —
    # in-container POSIX path (Linux cell FS, see docstring); script runs via sh -c in the cell.
    logs_dir = server_log.rsplit("/", 1)[0]
    n = max(1, int(tail_lines))
    parts: list[str] = []
    for p in paths:
        parts.append(
            f'if [ -f "{p}" ]; then echo "--- {p} ---"; '
            f'tail -n {n} "{p}" 2>/dev/null || true; fi'
        )
    parts.append(
        f'for f in "{logs_dir}"/*jetty*.log; do '
        f'[ -f "$f" ] && echo "--- $f ---" && tail -n 500 "$f" 2>/dev/null || true; '
        f"done"
    )
    script = "; ".join(parts)
    try:
        completed = subprocess.run(
            ["docker", "exec", container_name, "sh", "-c", script],
            shell=False,
            check=False,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return (completed.stdout or "") + (completed.stderr or "")


def _log_scan_fail_detail(docker_logs: str, server_logs: str) -> Optional[str]:
    """Return assessor detail when docker logs or product logs show startup fail."""
    _, detail = assess_rhythmyx_ready(
        200,
        docker_logs,
        server_log_text=server_logs,
        require_http=False,
    )
    if DETAIL_CONTEXT_FAILED in detail or DETAIL_SERVER_LOG_ERRORS in detail:
        return detail
    return None


def _match_from_logs(docker_logs: str, server_logs: str, detail: str) -> str:
    """Pick a human MATCH string from the failing log scan."""
    if DETAIL_SERVER_LOG_ERRORS in detail:
        return (
            find_server_log_startup_error(server_logs, also_context_markers=False)
            or find_server_log_startup_error(server_logs)
            or "unknown"
        )
    combined = (docker_logs or "") + "\n" + (server_logs or "")
    return find_rhythmyx_context_failure(combined) or "unknown"


def cmd_verify(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    """Poll CMS/DTS HTTP + docker health until ready or timeout / context fail.

    Ready means CMS and DTS probe HTTP codes are in the verify set, the
    cms-dts container health is ``healthy``, **and** recent ``docker logs``
    for that container do **not** contain Rhythmyx ApplicationContext
    failure markers (see :mod:`rhythmyx_ready`).

    Context-failure markers cause **immediate** FAIL even when HTTP answers
    and docker reports healthy (Jetty up, Spring webapp dead — #2480 / #2462).
    """
    repo_root, env_file, compose_file = paths
    log_dir = _log_dir(repo_root)
    timeout = args.timeout_seconds
    interval = args.interval_seconds
    max_checks = max(1, timeout // interval) if interval > 0 else 1
    log_file = _new_log_file(log_dir, "verify")
    cms_url = resolve_verify_cms_url()
    dts_url = resolve_verify_dts_url()
    container = DEFAULT_CONTAINER

    if args.dry_run:
        LOG.info(
            "DRY-RUN: verify plan: %d checks x %ds interval against %s + %s "
            "(+ Rhythmyx context + CMS product log scan on %s)",
            max_checks, interval, cms_url, dts_url, container,
        )
        with log_file.open("w", encoding="utf-8") as f:
            f.write(
                f"DRY-RUN: verify max_checks={max_checks} interval={interval}\n"
                f"endpoints={cms_url} {dts_url}\n"
                f"container={container}\n"
                f"log_scan=rhythmyx_context_fail_markers+server_log_errors\n"
            )
        print(f"RESULT:OK STEP:verify CMS_HTTP:200 DTS_HTTP:200 HEALTH:healthy LOG:{log_file}")
        return EXIT_OK

    last_cms = 0
    last_dts = 0
    last_health = "unknown"
    last_detail = "not_checked"
    for check in range(1, max_checks + 1):
        last_cms = _curl_status(cms_url, timeout=5.0)
        last_dts = _curl_status(dts_url, timeout=5.0)
        last_health = _docker_health(container)
        logs = _docker_logs_tail(container)
        server_logs = _docker_read_server_log(container)
        # require_http=False: HTTP readiness is still gated by the verify
        # code set below; this assessor is for log fail markers only.
        _ready_ctx, last_detail = assess_rhythmyx_ready(
            last_cms, logs, server_log_text=server_logs, require_http=False,
        )

        # Fail-fast: dead Spring context or ERROR/FATAL in product/install logs.
        if DETAIL_CONTEXT_FAILED in last_detail or DETAIL_SERVER_LOG_ERRORS in last_detail:
            match = _match_from_logs(logs, server_logs, last_detail)
            detail_token = (
                DETAIL_SERVER_LOG_ERRORS
                if DETAIL_SERVER_LOG_ERRORS in last_detail
                else DETAIL_CONTEXT_FAILED
            )
            with log_file.open("w", encoding="utf-8") as f:
                f.write("verify failed\n")
                f.write(f"cms_http={last_cms}\n")
                f.write(f"dts_http={last_dts}\n")
                f.write(f"container_health={last_health}\n")
                f.write(f"check={check}\n")
                f.write(f"container={container}\n")
                f.write(f"detail={last_detail}\n")
                f.write(f"match={match}\n")
                f.write(f"cms_url={cms_url}\n")
                f.write(f"dts_url={dts_url}\n")
                f.write(
                    "hint: Rhythmyx startup not clean; Jetty HTTP / "
                    "docker health may still look green. Inspect docker logs "
                    "and jetty/base/logs/server.log + Installer logs "
                    "(parent #2423 / #2480 / #2556). Do not treat port-up as ready.\n"
                )
            print(
                f"RESULT:FAIL STEP:verify DETAIL:{detail_token} "
                f"MATCH:{match} CMS_HTTP:{last_cms} DTS_HTTP:{last_dts} "
                f"HEALTH:{last_health} CONTAINER:{container} LOG:{log_file}"
            )
            return EXIT_SUBPROCESS_FAILED

        if (
            last_cms in (200, 401, 403)
            and last_dts in (200, 401, 403)
            and last_health == "healthy"
        ):
            with log_file.open("w", encoding="utf-8") as f:
                f.write("verify success\n")
                f.write(f"cms_http={last_cms}\n")
                f.write(f"dts_http={last_dts}\n")
                f.write(f"container_health={last_health}\n")
                f.write(f"cms_url={cms_url}\n")
                f.write(f"dts_url={dts_url}\n")
                f.write("rhythmyx_context=ok\n")
                f.write("server_log=ok\n")
            print(
                f"RESULT:OK STEP:verify CMS_HTTP:{last_cms} DTS_HTTP:{last_dts} "
                f"HEALTH:{last_health} LOG:{log_file}"
            )
            return EXIT_OK
        time.sleep(interval)

    # Timeout path: re-scan logs once more so DETAIL prefers startup failure.
    final_logs = _docker_logs_tail(container)
    final_server = _docker_read_server_log(container)
    final_detail = _log_scan_fail_detail(final_logs, final_server)
    final_match = (
        _match_from_logs(final_logs, final_server, final_detail)
        if final_detail
        else None
    )
    with log_file.open("w", encoding="utf-8") as f:
        f.write("verify failed\n")
        f.write(f"timeout_seconds={timeout}\n")
        f.write(f"interval_seconds={interval}\n")
        f.write(f"cms_http={last_cms}\n")
        f.write(f"dts_http={last_dts}\n")
        f.write(f"container_health={last_health}\n")
        f.write(f"container={container}\n")
        f.write(f"last_detail={last_detail}\n")
        if final_match:
            f.write(f"match={final_match}\n")
            f.write(
                "hint: startup failure markers found in docker logs / product logs; "
                "see parent #2423 / #2480 / #2556. HTTP-only / health-only ready is "
                "insufficient.\n"
            )
        f.write("--- compose ps\n")
        # capture compose ps in a child log to avoid clobbering
        compose_ps_log = _new_log_file(log_dir, "verify-compose-ps")
        with compose_ps_log.open("w") as ps_f:
            subprocess.run(
                _docker_compose(env_file, compose_file, "ps"),
                shell=False,
                check=False,
                stdout=ps_f,
                stderr=subprocess.STDOUT,
            )
        f.write(f"see {compose_ps_log}\n")
    if final_detail and DETAIL_SERVER_LOG_ERRORS in final_detail:
        print(
            f"RESULT:FAIL STEP:verify DETAIL:{DETAIL_SERVER_LOG_ERRORS} "
            f"MATCH:{final_match} CMS_HTTP:{last_cms} DTS_HTTP:{last_dts} "
            f"HEALTH:{last_health} CONTAINER:{container} LOG:{log_file}"
        )
    elif final_match:
        print(
            f"RESULT:FAIL STEP:verify DETAIL:{DETAIL_CONTEXT_FAILED} "
            f"MATCH:{final_match} CMS_HTTP:{last_cms} DTS_HTTP:{last_dts} "
            f"HEALTH:{last_health} CONTAINER:{container} LOG:{log_file}"
        )
    else:
        print(
            f"RESULT:FAIL STEP:verify DETAIL:timeout after {timeout}s "
            f"(cms_http={last_cms} dts_http={last_dts} health={last_health}) "
            f"LOG:{log_file}"
        )
    return EXIT_SUBPROCESS_FAILED


def cmd_it_verify(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    repo_root, env_file, compose_file = paths
    log_dir = _log_dir(repo_root)
    # Windows: Maven wrapper is mvnw.cmd; Unix: mvnw (shell script).
    mvnw = repo_root / ("mvnw.cmd" if sys.platform.startswith("win") else "mvnw")
    rc, _log_path = _run_logged(
        "it-verify",
        [
            str(mvnw),
            "-P", "integration-test,docker-compose",
            "verify",
        ],
        log_dir=log_dir,
        cwd=repo_root,
        dry_run=args.dry_run,
    )
    return rc


def _qa_deploy_webui_ns(
    *,
    dry_run: bool,
    src: Optional[str] = None,
    container: Optional[str] = None,
    skip_object_storage_check: bool = False,
) -> argparse.Namespace:
    """Namespace for :func:`cmd_qa_deploy_webui` post-jar / post-up handoff."""
    return argparse.Namespace(
        dry_run=bool(dry_run),
        src=src,
        container=container or qa_cms_container(),
        skip_object_storage_check=bool(skip_object_storage_check),
    )


def _qa_deploy_webui_argv(
    repo_root: Path,
    src: Optional[str],
    container: str,
    skip_object_storage_check: bool,
) -> List[str]:
    """Build the argv list for ``docker/scripts/hot-deploy-webui-modern.py``.

    Uses ``sys.executable`` so Windows/Linux/macOS all invoke the same
    interpreter that is running perc-devctl (no hardcoded ``python3``).
    """
    argv = [
        sys.executable,
        str(repo_root / "docker" / "scripts" / "hot-deploy-webui-modern.py"),
        "--container",
        container,
    ]
    if src:
        argv.extend(["--src", src])
    if skip_object_storage_check:
        argv.append("--skip-object-storage-check")
    return argv


def cmd_qa_deploy_webui(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    repo_root, _env_file, _compose_file = paths
    log_dir = _log_dir(repo_root)
    rc, _log_path = _run_logged(
        "qa-deploy-webui",
        _qa_deploy_webui_argv(
            repo_root,
            getattr(args, "src", None),
            getattr(args, "container", None) or qa_cms_container(),
            bool(getattr(args, "skip_object_storage_check", False)),
        ),
        log_dir=log_dir,
        cwd=repo_root,
        dry_run=args.dry_run,
    )
    return rc


def _qa_deploy_war_jars_argv(
    repo_root: Path,
    container: str,
    restart_jetty: bool,
    skip_sitemap_xml_check: bool,
    dest: str = QA_WAR_JARS_DEST,
) -> List[str]:
    """Build the argv list for ``docker/scripts/hot-deploy-rhythmyx-war-jars.py``."""
    argv = [
        sys.executable,
        str(repo_root / "docker" / "scripts" / "hot-deploy-rhythmyx-war-jars.py"),
        "--repo-root",
        str(repo_root),
        "--container",
        container,
        "--dest",
        dest,
    ]
    if restart_jetty:
        argv.append("--restart-jetty")
    if skip_sitemap_xml_check:
        argv.append("--skip-sitemap-xml-check")
    return argv


def cmd_qa_deploy_war_jars(
    args: argparse.Namespace, paths: tuple[Path, Path, Path]
) -> int:
    repo_root, _env_file, _compose_file = paths
    log_dir = _log_dir(repo_root)
    rc, _log_path = _run_logged(
        "qa-deploy-war-jars",
        _qa_deploy_war_jars_argv(
            repo_root,
            getattr(args, "container", None) or qa_cms_container(),
            bool(getattr(args, "restart_jetty", False)),
            bool(getattr(args, "skip_sitemap_xml_check", False)),
            getattr(args, "dest", QA_WAR_JARS_DEST),
        ),
        log_dir=log_dir,
        cwd=repo_root,
        dry_run=args.dry_run,
    )
    return rc


def _deploy_jar_argv(
    repo_root: Path,
    jar_path: str,
    target: str,
    restart: bool,
) -> List[str]:
    """Build the argv list for ``docker/scripts/hot-deploy-jar.py``."""
    argv = [
        "python3",
        str(repo_root / "docker" / "scripts" / "hot-deploy-jar.py"),
        "--jar", jar_path,
        "--target", target,
    ]
    if restart:
        argv.append("--restart")
    return argv


def cmd_deploy_jar(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    repo_root, env_file, compose_file = paths
    log_dir = _log_dir(repo_root)
    rc, _log_path = _run_logged(
        "deploy-jar",
        _deploy_jar_argv(repo_root, args.jar, args.target, args.restart),
        log_dir=log_dir,
        cwd=repo_root,
        dry_run=args.dry_run,
    )
    if rc != EXIT_OK or not args.verify:
        return rc
    # ``--verify`` triggers a follow-up health check (3 minutes by default).
    rc_verify, _log_path = _verify_inline(
        repo_root, env_file, compose_file, log_dir,
        timeout_seconds=180, interval_seconds=5, dry_run=args.dry_run,
    )
    return rc_verify


def cmd_verify_fix(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    repo_root, env_file, compose_file = paths
    log_dir = _log_dir(repo_root)
    restart_flag = args.restart and not args.no_restart
    # Phase 1 — deploy
    deploy_argv = _deploy_jar_argv(repo_root, args.jar, args.target, restart_flag)
    rc_deploy, deploy_log = _run_logged(
        "deploy-jar",
        deploy_argv,
        log_dir=log_dir,
        cwd=repo_root,
        dry_run=args.dry_run,
    )
    if rc_deploy != EXIT_OK:
        # Include the deploy log path so the agent-workflow contract
        # ``RESULT:OK/FAIL STEP:<label> LOG:<path>`` is honored. Without
        # this, downstream retry/loop tooling can't find the diagnostics
        # (kilo-code-bot review thread 3631740695).
        print(f"RESULT:FAIL STEP:verify-fix PHASE:deploy LOG:{deploy_log}")
        return EXIT_SUBPROCESS_FAILED
    # Phase 2 — verify
    rc_verify, verify_log = _verify_inline(
        repo_root, env_file, compose_file, log_dir,
        timeout_seconds=args.timeout_seconds, interval_seconds=5,
        dry_run=args.dry_run,
    )
    if rc_verify != EXIT_OK:
        # Same contract — always include the verify log path
        # (kilo-code-bot review thread 3631740700).
        print(f"RESULT:FAIL STEP:verify-fix PHASE:verify LOG:{verify_log}")
        return EXIT_SUBPROCESS_FAILED
    print(f"RESULT:OK STEP:verify-fix LOG:{verify_log}")
    return EXIT_OK


def _verify_inline(
    repo_root: Path,
    env_file: Path,
    compose_file: Path,
    log_dir: Path,
    *,
    timeout_seconds: int,
    interval_seconds: int,
    dry_run: bool,
) -> tuple[int, Path]:
    """Inline verify used by ``deploy-jar --verify`` and ``verify-fix``.

    Mirrors ``cmd_verify`` (including Rhythmyx context log fail-fast —
    #2480) but bypasses the wrapped ``verify`` parser argument. Returns
    ``(exit_code, log_file_path)`` so callers (e.g. ``cmd_verify_fix``)
    can include the log path in their own ``RESULT:FAIL`` lines.
    """
    max_checks = max(1, timeout_seconds // interval_seconds) if interval_seconds > 0 else 1
    log_file = _new_log_file(log_dir, "verify")

    cms_url = resolve_verify_cms_url()
    dts_url = resolve_verify_dts_url()
    container = DEFAULT_CONTAINER

    if dry_run:
        with log_file.open("w", encoding="utf-8") as f:
            f.write(
                f"DRY-RUN: verify-inline max_checks={max_checks} interval={interval_seconds}\n"
                f"endpoints={cms_url} {dts_url}\n"
                f"container={container}\n"
                f"log_scan=rhythmyx_context_fail_markers+server_log_errors\n"
            )
        return EXIT_OK, log_file

    last_cms = 0
    last_dts = 0
    last_health = "unknown"
    for _ in range(1, max_checks + 1):
        last_cms = _curl_status(cms_url, timeout=5.0)
        last_dts = _curl_status(dts_url, timeout=5.0)
        last_health = _docker_health(container)
        logs = _docker_logs_tail(container)
        server_logs = _docker_read_server_log(container)
        _ready_ctx, detail = assess_rhythmyx_ready(
            last_cms, logs, server_log_text=server_logs, require_http=False,
        )
        if DETAIL_CONTEXT_FAILED in detail or DETAIL_SERVER_LOG_ERRORS in detail:
            match = _match_from_logs(logs, server_logs, detail)
            detail_token = (
                DETAIL_SERVER_LOG_ERRORS
                if DETAIL_SERVER_LOG_ERRORS in detail
                else DETAIL_CONTEXT_FAILED
            )
            with log_file.open("w", encoding="utf-8") as f:
                f.write("verify failed\n")
                f.write(f"cms_http={last_cms}\n")
                f.write(f"dts_http={last_dts}\n")
                f.write(f"container_health={last_health}\n")
                f.write(f"container={container}\n")
                f.write(f"detail={detail}\n")
                f.write(f"match={match}\n")
                f.write(
                    "hint: Rhythmyx startup not clean during "
                    "verify-inline (#2480 / #2423 / #2556).\n"
                )
            print(
                f"RESULT:FAIL STEP:verify DETAIL:{detail_token} "
                f"MATCH:{match} CMS_HTTP:{last_cms} DTS_HTTP:{last_dts} "
                f"HEALTH:{last_health} CONTAINER:{container} LOG:{log_file}"
            )
            return EXIT_SUBPROCESS_FAILED, log_file
        if (
            last_cms in (200, 401, 403)
            and last_dts in (200, 401, 403)
            and last_health == "healthy"
        ):
            with log_file.open("w", encoding="utf-8") as f:
                f.write("verify success\n")
                f.write(f"cms_http={last_cms}\n")
                f.write(f"dts_http={last_dts}\n")
                f.write(f"container_health={last_health}\n")
                f.write("rhythmyx_context=ok\n")
                f.write("server_log=ok\n")
            print(
                f"RESULT:OK STEP:verify CMS_HTTP:{last_cms} DTS_HTTP:{last_dts} "
                f"HEALTH:{last_health} LOG:{log_file}"
            )
            return EXIT_OK, log_file
        time.sleep(interval_seconds)

    final_logs = _docker_logs_tail(container)
    final_server = _docker_read_server_log(container)
    final_detail = _log_scan_fail_detail(final_logs, final_server)
    final_match = (
        _match_from_logs(final_logs, final_server, final_detail)
        if final_detail
        else None
    )
    with log_file.open("w", encoding="utf-8") as f:
        f.write("verify failed\n")
        f.write(f"cms_http={last_cms}\n")
        f.write(f"dts_http={last_dts}\n")
        f.write(f"container_health={last_health}\n")
        if final_match:
            f.write(f"match={final_match}\n")
    if final_detail and DETAIL_SERVER_LOG_ERRORS in final_detail:
        print(
            f"RESULT:FAIL STEP:verify DETAIL:{DETAIL_SERVER_LOG_ERRORS} "
            f"MATCH:{final_match} CMS_HTTP:{last_cms} DTS_HTTP:{last_dts} "
            f"HEALTH:{last_health} CONTAINER:{container} LOG:{log_file}"
        )
    elif final_match:
        print(
            f"RESULT:FAIL STEP:verify DETAIL:{DETAIL_CONTEXT_FAILED} "
            f"MATCH:{final_match} CMS_HTTP:{last_cms} DTS_HTTP:{last_dts} "
            f"HEALTH:{last_health} CONTAINER:{container} LOG:{log_file}"
        )
    else:
        print(f"RESULT:FAIL STEP:verify LOG:{log_file}")
    return EXIT_SUBPROCESS_FAILED, log_file


def cmd_logs_path(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    repo_root, _, _ = paths
    log_dir = _log_dir(repo_root)
    print(f"RESULT:OK STEP:logs-path LOG_DIR:{log_dir}")
    return EXIT_OK


# Note: the original ``.sh`` had a ``_docker_exec_capture`` helper that
# wrapped ``docker exec container bash -lc '<script>'``. With the refactor
# to ``_run_logged`` returning ``(rc, log_path)`` tuples (kilo-code-bot
# review thread #7 on PR #1468), that wrapper would need its signature
# updated; but the wrapper has no remaining callers in ``_DISPATCH`` so
# the simpler fix is to delete it. Direct ``docker exec`` invocations live
# in ``cmd_inspect_install`` and ``cmd_show_generated_passwords`` inline.


_INSPECT_SCRIPT = """set -euo pipefail
install_root=\"${PERC_INSTALL_ROOT:-/opt/Percussion}\"
cms_repo=\"$install_root/rxconfig/Installer/rxrepository.properties\"
dts_ds=\"$install_root/Deployment/Server/conf/perc/perc-datasources.properties\"
echo \"install_root=$install_root\"
if [ -f \"$cms_repo\" ]; then
  echo \"--- cms rxrepository.properties\"
  grep -E \"^(DB_BACKEND|DB_DRIVER_NAME|DB_DRIVER_CLASS_NAME|DB_SERVER|DB_SCHEMA|DB_NAME|UID)=\" \"$cms_repo\" || true
else
  echo \"cms_repo_missing=$cms_repo\"
fi
if [ -f \"$dts_ds\" ]; then
  echo \"--- dts perc-datasources.properties\"
  grep -E \"^(db.username|db.name|db.schema|jdbcDriver|jdbcUrl|hibernate.dialect)=\" \"$dts_ds\" || true
else
  echo \"dts_datasource_missing=$dts_ds\"
fi
"""


_SHOW_PASSWORDS_SCRIPT = """set -euo pipefail
install_root=\"${PERC_INSTALL_ROOT:-/opt/Percussion}\"
pwd_file=\"$install_root/var/config/generated/passwords\"
if [ ! -f \"$pwd_file\" ]; then
  echo \"generated_passwords_missing=$pwd_file\"
  exit 1
fi
echo \"generated_passwords_file=$pwd_file\"
cat \"$pwd_file\"
"""


def cmd_inspect_install(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    repo_root, _, _ = paths
    log_dir = _log_dir(repo_root)
    rc, _log_path = _run_logged(
        "inspect-install",
        ["docker", "exec", DEFAULT_CONTAINER, "bash", "-lc", _INSPECT_SCRIPT],
        log_dir=log_dir,
        dry_run=getattr(args, "dry_run", False),
    )
    return rc


def cmd_show_generated_passwords(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    repo_root, _, _ = paths
    log_dir = _log_dir(repo_root)
    rc, _log_path = _run_logged(
        "show-generated-passwords",
        ["docker", "exec", DEFAULT_CONTAINER, "bash", "-lc", _SHOW_PASSWORDS_SCRIPT],
        log_dir=log_dir,
        dry_run=getattr(args, "dry_run", False),
    )
    return rc


# ---------------------------------------------------------------------------
# QA mode — H2-in-Docker one-shot (issue #1827 slice 1 / #1927)
# ---------------------------------------------------------------------------


def _qa_matrix_image_healthcheck_status(
    image_tag: str = QA_MATRIX_IMAGE_TAG,
    *,
    runner=None,
) -> str:
    """Detect whether the local matrix image has HEALTHCHECK baked in (#2484).

    Used by ``qa-up --skip-image-build`` to fail fast when the cached
    ``percussion-matrix-cell:local`` image is too old to flip to
    ``Health.Status=healthy`` (#2481). Without this precheck the smoke
    waits the full ``--probe-timeout`` (default 900s, 1800s on slow boxes)
    and then reports a confusing ``docker_health_timeout health=none``.
    See docker/README.md → "Docker ``Health.Status`` (in-image HEALTHCHECK)".

    Returns one of:

    * :data:`QA_IMAGE_HEALTHCHECK_OK` — image exists and has a HEALTHCHECK
      block with a non-empty ``Test`` array (the in-image
      ``rhythmyx_healthcheck.py`` script per ``docker/matrix/Dockerfile``).
    * :data:`QA_IMAGE_HEALTHCHECK_MISSING` — image exists but the
      HEALTHCHECK block is absent or empty (pre-#2481 bake). Caller must
      surface a rebuild hint.
    * :data:`QA_IMAGE_HEALTHCHECK_ABSENT` — image not present locally.
      Caller can proceed; the downstream ``matrix-install-smoke.py`` will
      build it normally when ``--skip-image-build`` is *not* set, or the
      user can let the normal build path handle it.

    Pure helper. ``runner`` defaults to :func:`subprocess.run`; tests
    inject a stub. ``docker inspect`` failures other than "no such image"
    map to :data:`QA_IMAGE_HEALTHCHECK_ABSENT` so the caller does not
    block on a transient docker daemon hiccup — the downstream smoke will
    still surface the real failure.
    """
    import json  # local import keeps top-of-file imports compact

    if runner is None:
        runner = subprocess.run

    # ``--format '{{json .Config.Healthcheck}}'`` keeps the JSON small and
    # avoids pulling the whole inspect payload; the image config has no
    # secrets we care about here.
    completed = runner(
        ["docker", "inspect", "--format", "{{json .Config.Healthcheck}}", image_tag],
        shell=False,
        check=False,
        capture_output=True,
        text=True,
    )
    if completed.returncode != 0:
        # docker inspect exits non-zero when the image is missing
        # ("Error response from daemon: No such image: ..."). Any other
        # failure (daemon down, etc.) is also treated as "absent" so the
        # smoke can still attempt a normal bring-up.
        return QA_IMAGE_HEALTHCHECK_ABSENT
    raw = (completed.stdout or "").strip()
    # ``Healthcheck=null`` means the image exists but the Dockerfile baked
    # no HEALTHCHECK directive — that is exactly the stale pre-#2481 case
    # we want to detect. Only an empty/garbage payload (without the
    # explicit ``null`` token) is treated as "absent" so we do not false-
    # positive on a daemon hiccup.
    if raw == "null":
        return QA_IMAGE_HEALTHCHECK_MISSING
    if not raw:
        return QA_IMAGE_HEALTHCHECK_ABSENT
    try:
        parsed = json.loads(raw)
    except ValueError:
        return QA_IMAGE_HEALTHCHECK_ABSENT
    if not isinstance(parsed, dict):
        return QA_IMAGE_HEALTHCHECK_ABSENT
    # Pre-#2481 images have a Healthcheck key but its Test array is empty
    # (a no-op healthcheck) — treat that as missing too so the rebuild
    # hint always fires when the smoke would otherwise time out.
    test = parsed.get("Test")
    if not test or not isinstance(test, list) or not any(test):
        return QA_IMAGE_HEALTHCHECK_MISSING
    return QA_IMAGE_HEALTHCHECK_OK


def _qa_matrix_up_argv(
    repo_root: Path,
    *,
    probe_timeout: int,
    skip_image_build: bool,
    dry_run: bool,
    product: str = QA_CMS_PRODUCT,
    db: str = QA_CMS_DB,
    cell_suffix: object = None,
    skip_preflight: bool = False,
) -> List[str]:
    """Build argv for matrix-install-smoke cell with ``--keep`` (pure).

    Defaults to the CMS H2 cell; ``qa-up --with-dts`` passes
    ``product="dts"`` for the second (Tomcat) cell (#6237). Uses
    ``sys.executable`` so Windows/Linux/macOS all invoke the same
    interpreter that is running perc-devctl (no hardcoded ``python3``).

    ``cell_suffix`` (#6704) is passed through as ``--cell-suffix`` when
    non-empty so the child matrix names the same isolated cell the
    banner / health / teardown paths resolve (env inheritance alone
    would also carry it, but the explicit flag keeps dry-run argv
    auditable).

    ``skip_preflight`` (#6857) is forwarded as ``--skip-preflight`` so
    one ``qa-up --skip-preflight`` bypasses both the outer preflight
    gate and the child matrix-install-smoke inner stale gate; without
    the forward the documented bypass still refused with
    ``DETAIL:preflight_stale``.

    Host ports are pinned into the process env by
    :func:`ensure_qa_cms_host_port` / :func:`ensure_qa_dts_host_port`
    before this argv runs, so matrix ``resolve_matrix_host_port`` picks
    up the same publish port for docker ``-p`` (#2005).
    """
    script = repo_root / "docker" / "scripts" / "matrix-install-smoke.py"
    argv: List[str] = [
        sys.executable,
        str(script),
        "--repo-root",
        str(repo_root),
        "--product",
        product,
        "--db",
        db,
        "--keep",
        "--probe-timeout",
        str(probe_timeout),
    ]
    if skip_image_build:
        argv.append("--skip-image-build")
    if skip_preflight:
        argv.append("--skip-preflight")
    suffix = resolve_cell_suffix(cell_suffix)
    if suffix:
        argv.extend(["--cell-suffix", suffix])
    if dry_run:
        argv.append("--dry-run")
    return argv


def _qa_destroy_argv(container_name: str) -> List[str]:
    """``docker rm -f`` argv for the QA cell (pure; unit-tested)."""
    return ["docker", "rm", "-f", container_name]


def _qa_print_endpoint_banner(
    host_port: int,
    *,
    admin_password_line: Optional[str] = None,
    password_lines: Optional[List[str]] = None,
    dts_host_port: Optional[int] = None,
    dts_https_host_port: Optional[int] = None,
    container: Optional[str] = None,
    dts_container: Optional[str] = None,
    apache_host_port: Optional[int] = None,
    apache_https_host_port: Optional[int] = None,
    apache_container: Optional[str] = None,
    apache_ca_pem: Optional[str] = None,
    openldap_host_port: Optional[int] = None,
    openldap_container: Optional[str] = None,
) -> None:
    """Emit agent-parseable endpoint + credential guidance after qa-up.

    ``container`` / ``dts_container`` default to the cells for the
    current suffix (#6704); pass explicit names only to banner a
    non-default cell.

    Does not emit RESULT: lines — callers use ``_run_logged`` for that
    contract so agent parsers see a single OK/FAIL per step.
    ``host_port`` is the resolved published host port (env or freeport).

    With ``dts_host_port`` (``qa-up --with-dts``, #6237), also emits the
    DTS cell contract from the spec env table (``DTS_URL``,
    ``PUBLISHED_SITE_URL``, ``PUBLISHED_CATEGORY_URL``). Without it the
    banner is byte-identical to the CMS-only default path. ``qa-publish-fixture``
    (#6243) repoints ``PUBLISHED_CATEGORY_URL`` at the fixture category page;
    until it runs, the category URL is the DTS origin root placeholder.
    With ``dts_https_host_port`` (#6375), also emits the published DTS
    HTTPS origin (``DTS_HTTPS_URL``) plus the seed-provisioning guidance
    for the CONFIDENTIAL extractor paths — no secrets are printed.

    The in-cell generated-passwords file is authoritative (#6610): banner
    ``ADMIN_PASSWORD_*`` values are a best-effort snapshot and may lag the
    server's asynchronous first-boot rotation of the legacy demo passwords,
    so the banner always prints the ``QA_PASSWORD_SOURCE`` refresh command
    (or the fetch guidance when the read yielded nothing) next to the
    values.
    """
    base = qa_cms_base_url(host_port)
    if container is None:
        container = qa_cms_container()
    if dts_container is None:
        dts_container = qa_dts_container()
    print(f"QA_CMS_HOST_PORT={host_port}")
    print(f"QA_CMS_URL:{base}")
    print(f"TEST_CMS_URL={base}")
    print(f"TEST_DB_TYPE={QA_CMS_DB}")
    print(f"TEST_PRODUCT={QA_CMS_PRODUCT}")
    print(f"QA_CONTAINER:{container}")
    print(f"ADMIN_USERNAME={QA_ADMIN_USERNAME}")
    emitted = False
    if password_lines:
        for line in password_lines:
            if line:
                print(line)
                emitted = True
    elif admin_password_line:
        print(admin_password_line)
        emitted = True
    # URL path inside container always uses '/'; not a host filesystem path.
    pwd_path = f"{QA_INSTALL_ROOT}/{QA_PASSWORDS_REL}"
    if emitted:
        # The file is authoritative (#6610); banner values may lag the
        # server's async first-boot rotation, so always print the refresh
        # command next to the snapshot values.
        print(
            f"QA_PASSWORD_SOURCE=docker exec {container} cat {pwd_path} "
            "(authoritative; banner ADMIN_PASSWORD_* values are best-effort "
            "and may lag first-boot rotation — re-export if login fails)"
        )
    else:
        print(
            "ADMIN_PASSWORD: fetch with "
            f"docker exec {container} cat {pwd_path} "
            f"(authoritative; look for {QA_ADMIN_USERNAME}=…; Editor= and "
            "Contributor= too)"
        )
    if dts_host_port is None:
        if openldap_host_port is not None:
            _qa_print_openldap_banner(
                openldap_host_port=openldap_host_port,
                openldap_container=openldap_container,
            )
        return
    dts_base = qa_dts_base_url(dts_host_port)
    print(f"QA_DTS_HOST_PORT={dts_host_port}")
    print(f"DTS_URL={dts_base}")
    print(f"PUBLISHED_SITE_URL={dts_base}")
    if dts_https_host_port is not None:
        # Published DTS HTTPS origin for CONFIDENTIAL seed paths (#6375):
        # the metadata extractor answers plain-HTTP seeds with a 302 to
        # the unpublished HTTPS port, so host-side self-seed specs use
        # this origin (cell TLS identity is shipped/self-signed — callers
        # must allow the untrusted chain). The credential itself stays in
        # qa-seed-widget-fixtures / DTS_DELIVERY_PASSWORD, never the banner.
        dts_https_base = qa_dts_https_base_url(dts_https_host_port)
        print(f"QA_DTS_HTTPS_HOST_PORT={dts_https_host_port}")
        print(f"DTS_HTTPS_URL={dts_https_base}")
        print(
            "DTS_DELIVERY_AUTH=provision with "
            "python docker/scripts/perc-devctl.py qa-seed-widget-fixtures "
            "--delivery-password <secret> then export DTS_DELIVERY_PASSWORD "
            "for host-side seeds (parent #6237, #6375)"
        )
    # Fixture placeholder: Tomcat origin root until `qa-publish-fixture`
    # (#6243) deploys the staged site and prints the repointed
    # PUBLISHED_CATEGORY_URL=<site>/published/category.html contract.
    print(f"PUBLISHED_CATEGORY_URL={dts_base}/")
    # Per-service DTS logs (#6376): each service WAR bundles its own Log4j
    # provider and writes ${catalina.base}/logs/<service>.log in the cell,
    # so a service ERROR is retrievable from a stable in-cell path without
    # tailing stdout. CMS-only default path above stays byte-identical.
    print(
        f"DTS_LOGS=docker exec {dts_container} ls "
        f"{QA_INSTALL_ROOT}/Deployment/Server/logs"
    )
    print(
        "DTS_LOG_FILES=comments.log feeds.log forms.log "
        "membership.log metadata.log polls.log"
    )
    if apache_host_port is not None:
        _qa_print_apache_banner(
            apache_host_port=apache_host_port,
            apache_https_host_port=apache_https_host_port,
            apache_container=apache_container,
            apache_ca_pem=apache_ca_pem,
        )
    if openldap_host_port is not None:
        _qa_print_openldap_banner(
            openldap_host_port=openldap_host_port,
            openldap_container=openldap_container,
        )


def _qa_print_apache_banner(
    *,
    apache_host_port: int,
    apache_https_host_port: Optional[int],
    apache_container: Optional[str],
    apache_ca_pem: Optional[str],
) -> None:
    """Apache frontend leg of the qa-up endpoint banner (#7323).

    The vhost terminates 80/443, serves the published fixture site, and
    proxies the DTS service contexts. Split from
    :func:`_qa_print_endpoint_banner` to hold that function's complexity
    gate. CMS-only / DTS-only banners above stay byte-identical.
    """
    import qa_apache_cell as qac

    hostname = qac.apache_hostname()
    print(f"QA_APACHE_HOSTNAME={hostname}")
    print(f"APACHE_URL={qac.apache_base_url(apache_host_port)}")
    if apache_https_host_port is not None:
        print(f"APACHE_HTTPS_URL={qac.apache_https_base_url(apache_https_host_port)}")
        if apache_ca_pem:
            print(
                f"APACHE_CA_PEM={apache_ca_pem} "
                "(mkcert test CA — curl --cacert for genuine chain verify; "
                "see modules/perc-qa-automation docs for host trust steps)"
            )
    print(
        f"APACHE_LOGS=docker logs {apache_container or qac.apache_container()} "
        "(vhost access/error: docker exec <cell> tail "
        # mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #7323,
        # precedent #6570) — container-internal Apache log path in banner
        # help text, never a host path join.
        "/usr/local/apache2/logs/qa-cell-*-access.log)"
    )


def _qa_print_openldap_banner(
    *,
    openldap_host_port: int,
    openldap_container: Optional[str],
) -> None:
    """OpenLDAP leg of the qa-up endpoint banner (#9026).

    Split from :func:`_qa_print_endpoint_banner` to hold that function's
    complexity gate; CMS-only / DTS-only / Apache banners stay
    byte-identical.
    """
    import qa_openldap_cell as qoc

    for line in qoc.openldap_banner_lines(
        openldap_host_port,
        openldap_container or qoc.openldap_container(),
    ):
        print(line)


def _qa_parse_generated_password_env_lines(text: str) -> List[str]:
    """Map generated ``User=secret`` lines to Playwright env KEY=value.

    Editor and Contributor are distinct from Admin on silent H2 installs.
    """
    wanted = {
        QA_ADMIN_USERNAME: "ADMIN_PASSWORD",
        "Editor": "EDITOR_PASSWORD",
        "Contributor": "CONTRIBUTOR_PASSWORD",
    }
    found: dict[str, str] = {}
    for raw in (text or "").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        env_key = wanted.get(key)
        if env_key and value:
            found[env_key] = value
    order = ("ADMIN_PASSWORD", "EDITOR_PASSWORD", "CONTRIBUTOR_PASSWORD")
    return [f"{k}={found[k]}" for k in order if k in found]


def _qa_fetch_generated_password_env_lines(container_name: str) -> List[str]:
    """Best-effort docker exec of generated passwords → env lines."""
    pwd_path = f"{QA_INSTALL_ROOT}/{QA_PASSWORDS_REL}"
    try:
        completed = subprocess.run(
            ["docker", "exec", container_name, "cat", pwd_path],
            shell=False,
            check=False,
            capture_output=True,
            text=True,
            timeout=30,
        )
    except (OSError, subprocess.TimeoutExpired):
        return []
    if completed.returncode != 0:
        return []
    return _qa_parse_generated_password_env_lines(completed.stdout or "")


def _qa_fetch_admin_password(container_name: str) -> Optional[str]:
    # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #6568, precedent #6569/#6341) - QA env-parsing helper; password vocabulary in docstring/key names only, value read live from the cell file, never hardcoded.
    """Best-effort read of Admin=… from generated passwords in the QA cell.

    Returns a line ``ADMIN_PASSWORD=<value>`` or None if unavailable.
    Never raises; callers treat missing passwords as non-fatal (URL is enough
    for health; Playwright login may need env set separately).
    """
    for line in _qa_fetch_generated_password_env_lines(container_name):
        if line.startswith("ADMIN_PASSWORD="):
            return line
    return None


def _qa_up_preflight_check(
    repo_root: Path,
    m2_root: Optional[Path] = None,
    *,
    provenance: bool = True,
) -> tuple:
    """Run the strict rebuild-chain + provenance preflight for ``qa-up``.

    Filesystem-only (no docker): compares the ``sitemanage`` SNAPSHOT in
    the resolved Maven local repository against the WebUI WAR the dist
    tree would unpack (``STALE`` when they disagree, #2486 / #2532) and,
    unless ``provenance`` is False, verifies the ``rest`` / ``sitemanage``
    SNAPSHOT jars were built from *this* checkout (``POISONED`` when a
    sibling worktree's branch build overwrote the shared repo, #6709).

    Returns ``(ok, report)`` where ``ok`` is False when strict mode would
    exit non-zero. Never raises — I/O problems render as a failing report
    so ``qa-up`` fails fast instead of booting a stale cell. ``m2_root``
    overrides the ``maven_local_repo`` resolution (``--m2-root``).
    """
    import maven_local_repo  # noqa: E402
    import qa_preflight  # noqa: E402

    try:
        m2 = (
            Path(m2_root)
            if m2_root is not None
            else maven_local_repo.resolve_m2_repository(repo_root)
        )
        rows = qa_preflight.run_preflight(repo_root, m2)
        stale = qa_preflight.is_stale(rows)
        findings = (
            qa_preflight.check_snapshot_provenance(repo_root, m2)
            if provenance
            else []
        )
        poisoned = qa_preflight.is_poisoned(findings)
        report = qa_preflight.format_report(rows, strict=True)
        if provenance:
            report += "\n" + qa_preflight.format_provenance(findings)
        return (not stale and not poisoned), report
    except Exception as exc:  # fail closed: never boot on an unchecked cell
        return False, f"PREFLIGHT: I/O error during qa-up preflight: {exc}"


class _QaUpContext(NamedTuple):
    """Resolved ``qa-up`` runtime context (pure value object, #6782).

    Groups the repo/cell/port resolution owned by
    :func:`_qa_up_resolve_context` so :func:`cmd_qa_up` stays a thin
    gate → start → finish pipeline under the complexity threshold.
    """

    repo_root: Path
    log_dir: Path
    dry_run: bool
    probe_timeout: int
    skip_image_build: bool
    skip_preflight: bool
    cell_suffix: str
    container: str
    dts_cell: str
    host_port: int
    apache_cell: str = ""
    openldap_cell: str = ""


def _qa_up_resolve_context(
    args: argparse.Namespace, paths: tuple[Path, Path, Path]
) -> _QaUpContext:
    """Resolve repo/cell/port context for ``qa-up`` (#6782).

    Owns the cell-suffix inheritance (``os.environ``), the CMS/DTS
    container names, and the host-port pin so the matrix child and the
    banner agree (#2005 / #6704). No subprocesses, no prints.
    """
    repo_root, _env_file, _compose_file = paths
    log_dir = _log_dir(repo_root)
    dry_run = bool(args.dry_run)
    probe_timeout = int(args.timeout_seconds)
    skip_image_build = bool(args.skip_image_build)
    skip_preflight = bool(getattr(args, "skip_preflight", False))
    cell_suffix = resolve_cell_suffix(getattr(args, "cell_suffix", None))
    if cell_suffix:
        # Inherit into the child matrix-install-smoke process (belt and
        # braces next to the explicit --cell-suffix argv below) and into
        # every resolver in this process.
        os.environ[QA_CELL_SUFFIX_ENV] = cell_suffix
    container = qa_cms_container(cell_suffix)
    dts_cell = qa_dts_container(cell_suffix)
    host_port = ensure_qa_cms_host_port()
    return _QaUpContext(
        repo_root=repo_root,
        log_dir=log_dir,
        dry_run=dry_run,
        probe_timeout=probe_timeout,
        skip_image_build=skip_image_build,
        skip_preflight=skip_preflight,
        cell_suffix=cell_suffix,
        container=container,
        dts_cell=dts_cell,
        host_port=host_port,
        apache_cell=qa_apache_container(cell_suffix),
        openldap_cell=qa_openldap_container(cell_suffix),
    )


def _qa_up_gate_preflight(
    repo_root: Path, args: argparse.Namespace, dry_run: bool
) -> Optional[int]:
    """Automatic strict preflight gate for ``qa-up`` (#6739, #6782).

    Refuses to boot the matrix cell when the WebUI WAR is stale vs the
    m2 SNAPSHOT or when the resolved local repo holds a sibling
    worktree's branch-built SNAPSHOTs (#2486 / #2532 / #6709).
    Filesystem-only and cheaper than a 900s probe timeout on a
    Frankenstein cell. Bypass with --skip-preflight (e.g. known-stale
    debug); --dry-run never checks. NOTE: this is the outer fail-fast;
    the flag is also forwarded into the child matrix-install-smoke
    argv so its own inner strict stale gate is skipped too (#6857),
    and parallel-cell *naming* isolation stays with #6704.

    Returns ``EXIT_SUBPROCESS_FAILED`` when strict mode refuses, else
    ``None`` (proceed).
    """
    if dry_run or bool(getattr(args, "skip_preflight", False)):
        return None
    preflight_ok, preflight_report = _qa_up_preflight_check(
        repo_root,
        getattr(args, "m2_root", None),
        provenance=bool(getattr(args, "provenance", True)),
    )
    print(preflight_report)
    if not preflight_ok:
        print(
            "RESULT:FAIL STEP:qa-preflight "
            "DETAIL:qa_up_preflight_refused "
            "HINT:rebuild-chain-or-isolated-m2"
        )
        print(
            "QA_DETAIL:qa-up refused: stale WAR or poisoned m2 SNAPSHOT. "
            "Run `python3 docker/scripts/perc-devctl.py qa-rebuild-chain "
            "--then-qa-up`, or isolate this worktree with "
            "`python3 docker/scripts/maven_local_repo.py "
            "--repo-root .` + its MAVEN_ARGS export, then retry "
            "(--skip-preflight overrides, not recommended)."
        )
        return EXIT_SUBPROCESS_FAILED
    return None


def _qa_up_gate_stale_image(
    repo_root: Path,
    skip_image_build: bool,
    dry_run: bool,
    probe_timeout: int,
) -> Optional[int]:
    """Fail fast when --skip-image-build reuses a stale matrix image (#6782).

    Without this the smoke waits the full --probe-timeout window then
    reports a confusing ``docker_health_timeout health=none``. See
    docker/README.md → "Docker Health.Status (in-image HEALTHCHECK)"
    and #2484.

    Returns ``EXIT_SUBPROCESS_FAILED`` when the cached image lacks the
    in-image HEALTHCHECK, else ``None`` (proceed).
    """
    if not (skip_image_build and not dry_run):
        return None
    hc_status = _qa_matrix_image_healthcheck_status()
    if hc_status != QA_IMAGE_HEALTHCHECK_MISSING:
        return None
    rebuild_hint = (
        "docker build -t "
        f"{QA_MATRIX_IMAGE_TAG} "
        f"-f {repo_root / 'docker' / 'matrix' / 'Dockerfile'} "
        f"{repo_root / 'docker'}"
    )
    LOG.warning(
        "Local matrix image %s lacks HEALTHCHECK (#2481); "
        "qa-up --skip-image-build would otherwise hit "
        "docker_health_timeout after %ss. Rebuild hint: %s",
        QA_MATRIX_IMAGE_TAG,
        probe_timeout,
        rebuild_hint,
    )
    print(
        f"RESULT:FAIL STEP:qa-up "
        f"DETAIL:matrix_image_stale "
        f"IMAGE:{QA_MATRIX_IMAGE_TAG} "
        f"HINT:rebuild-image"
    )
    print(
        f"QA_DETAIL:matrix image {QA_MATRIX_IMAGE_TAG} has no "
        f"HEALTHCHECK (pre-#2481 bake). Drop --skip-image-build or "
        f"run: {rebuild_hint}"
    )
    return EXIT_SUBPROCESS_FAILED


def _qa_up_start_cms_cell(ctx: _QaUpContext) -> tuple:
    """Bring up the CMS matrix cell via ``_run_logged`` (#6782).

    Returns ``(rc, log_file)``; on failure ``rc`` is non-zero and the
    agent-timeout detail line is already printed.
    """
    matrix_argv = _qa_matrix_up_argv(
        ctx.repo_root,
        probe_timeout=ctx.probe_timeout,
        skip_image_build=ctx.skip_image_build,
        skip_preflight=ctx.skip_preflight,
        dry_run=ctx.dry_run,
        cell_suffix=ctx.cell_suffix,
    )
    # Use a dedicated label so logs are easy to find for QA mode.
    # _run_logged emits RESULT:OK/FAIL STEP:qa-up LOG:<path>.
    rc, log_file = _run_logged(
        "qa-up",
        matrix_argv,
        log_dir=ctx.log_dir,
        cwd=ctx.repo_root,
        dry_run=ctx.dry_run,
    )
    if rc != EXIT_OK:
        # Extra detail line for agent timeout diagnosis (RESULT already printed).
        print(
            f"QA_DETAIL:matrix-install-smoke failed "
            f"timeout_seconds={ctx.probe_timeout} "
            f"QA_CMS_HOST_PORT={ctx.host_port} LOG:{log_file}"
        )
    return rc, log_file


def _qa_up_start_dts_cell(ctx: _QaUpContext, with_dts: bool) -> tuple:
    """Bring up the DTS matrix cell beside CMS (#6237, #6782).

    The default (flag absent) path is untouched. With ``--with-dts``
    (spec 2402-qa-dts-publish), a second silent DTS install runs in its
    own matrix cell beside CMS; the host port follows the
    DTS_PORT/freeport convention (#2005) and is pinned before the
    matrix run so both agree on the publish port, as is the HTTPS
    publish port (#6375; mirrors the HTTP pin).

    Returns ``(dts_host_port, dts_https_host_port, rc, log_file)`` where
    the ports are ``None`` when ``with_dts`` is False and ``rc`` is
    non-zero only when the DTS matrix run failed (detail already
    printed).
    """
    if not with_dts:
        return None, None, EXIT_OK, None
    dts_host_port = ensure_qa_dts_host_port()
    # Pin the HTTPS publish port too, before the matrix run, so
    # matrix-install-smoke publishes the same mapping the banner
    # prints (#6375; mirrors the HTTP pin above).
    dts_https_host_port = ensure_qa_dts_https_host_port()
    dts_argv = _qa_matrix_up_argv(
        ctx.repo_root,
        probe_timeout=ctx.probe_timeout,
        skip_image_build=ctx.skip_image_build,
        skip_preflight=ctx.skip_preflight,
        dry_run=ctx.dry_run,
        product="dts",
        db=QA_DTS_DB,
        cell_suffix=ctx.cell_suffix,
    )
    rc_dts, log_dts = _run_logged(
        "qa-up-dts",
        dts_argv,
        log_dir=ctx.log_dir,
        cwd=ctx.repo_root,
        dry_run=ctx.dry_run,
    )
    if rc_dts != EXIT_OK:
        print(
            f"QA_DETAIL:matrix-install-smoke (dts) failed "
            f"timeout_seconds={ctx.probe_timeout} "
            f"QA_DTS_HOST_PORT={dts_host_port} LOG:{log_dts}"
        )
    return dts_host_port, dts_https_host_port, rc_dts, log_dts


def _qa_up_apache_fixture_plan(ctx: _QaUpContext) -> argparse.Namespace:
    """Synthetic ``qa-publish-fixture`` plan for the Apache leg (#7323).

    Reuses the standard fixture staging (pull ``web_resources`` from the
    CMS cell, stage + verify the site tree, merge into the DTS ROOT
    webapp) so the Apache DocumentRoot bind-mount and the Tomcat origin
    serve byte-identical bytes from one staging dir — zero drift.
    """
    import qa_publish_fixture as qpf

    dts_port, _port_source = resolve_qa_dts_health_host_port(
        ctx.repo_root, container=ctx.dts_cell
    )
    dts_base = qa_dts_base_url(dts_port)
    staging = _qa_fixture_staging_dir(ctx.repo_root)
    return argparse.Namespace(
        container=ctx.dts_cell,
        cms_container=ctx.container,
        site_url=qpf.site_base_for(dts_base),
        category_url=qpf.category_url_for(dts_base),
        site_dir=staging / "site",
        pull_dir=staging / ".cms-pull",
        cms_install=QA_INSTALL_ROOT,
        install_root=QA_INSTALL_ROOT,
        context_dest=qpf.fixture_context_dir(
            f"{QA_INSTALL_ROOT}/{qpf.DTS_TOMCAT_WEBAPPS_REL}"
        ),
        timeout_seconds=120,
    )


def _qa_up_start_apache_cell(ctx: _QaUpContext, with_apache: bool) -> tuple:
    """Bring up the Apache httpd frontend sidecar beside CMS+DTS (#7323).

    ``with_apache`` implies ``--with-dts`` (resolved by the caller): the
    vhost reverse-proxies the DTS service contexts, so the Tomcat cell
    must exist. Steps: pin host ports, mint the mkcert TLS identity,
    deploy the fixture (DTS ROOT merge + host staging dir reuse as the
    DocumentRoot), then ``docker run`` the stock ``httpd:2.4`` sidecar
    and poll its HTTP origin until ready.

    Returns ``(http_port, https_port, rc, log_file)`` where the ports
    are ``None`` when ``with_apache`` is False and ``rc`` is non-zero
    only when the Apache leg failed (detail already printed).
    """
    import qa_apache_cell as qac

    if not with_apache:
        return None, None, EXIT_OK, None
    http_port = qac.ensure_qa_apache_http_host_port()
    https_port = qac.ensure_qa_apache_https_host_port()
    hostname = qac.apache_hostname()
    cert_dir = qac.apache_cert_dir(ctx.repo_root, ctx.cell_suffix)
    if ctx.dry_run:
        # Plan-only: ports are pinned above (banner parity with the DTS
        # leg); no certs minted, no fixture deployed, no docker run.
        print(
            "QA_DETAIL:qa-up-apache dry-run plan "
            f"image={qac.APACHE_IMAGE} "
            f"http={http_port} https={https_port} hostname={hostname} "
            f"conf={qac.apache_conf_file(ctx.repo_root)} "
            f"certs={cert_dir}"
        )
        return http_port, https_port, EXIT_OK, None
    ok, detail = qac.ensure_apache_certs(hostname, cert_dir)
    if not ok:
        print(
            f"RESULT:FAIL STEP:qa-up-apache DETAIL:certs_failed {detail}"
        )
        print(
            "QA_DETAIL:qa-up --with-apache requires a mkcert TLS identity; "
            "install mkcert on the QA host and re-run."
        )
        return None, None, EXIT_SUBPROCESS_FAILED, None
    plan = _qa_up_apache_fixture_plan(ctx)
    rc_fixture = _qa_publish_fixture_deploy(
        plan, log_dir=ctx.log_dir, repo_root=ctx.repo_root
    )
    if rc_fixture != EXIT_OK:
        print(
            "RESULT:FAIL STEP:qa-up-apache DETAIL:fixture_deploy_failed "
            f"SITE_DIR:{plan.site_dir}"
        )
        return None, None, rc_fixture, None
    conf_file = qac.apache_conf_file(ctx.repo_root)
    if not conf_file.is_file():
        print(
            "RESULT:FAIL STEP:qa-up-apache DETAIL:vhost_conf_missing "
            f"MATCH:{conf_file}"
        )
        return None, None, EXIT_SUBPROCESS_FAILED, None
    run_argv = qac.build_apache_run_argv(
        container=ctx.apache_cell,
        network=qac.APACHE_CELL_NETWORK,
        http_port=http_port,
        https_port=https_port,
        conf_file=conf_file,
        site_dir=plan.site_dir,
        cert_dir=cert_dir,
        dts_backend=ctx.dts_cell,
        hostname=hostname,
    )
    # Scoped rm -f (suffix-aware, #6704): never touches another shard's
    # sidecar; a missing container is a no-op skip.
    _run_logged(
        "qa-up-apache-rm",
        _qa_destroy_argv(ctx.apache_cell),
        log_dir=ctx.log_dir,
        cwd=ctx.repo_root,
        dry_run=ctx.dry_run,
    )
    rc, log_file = _run_logged(
        "qa-up-apache",
        run_argv,
        log_dir=ctx.log_dir,
        cwd=ctx.repo_root,
        dry_run=ctx.dry_run,
    )
    if rc != EXIT_OK:
        print(
            "QA_DETAIL:apache sidecar docker run failed "
            f"QA_APACHE_HTTP_PORT={http_port} "
            f"QA_APACHE_HTTPS_PORT={https_port} LOG:{log_file}"
        )
        return None, None, rc, log_file
    ready_url = f"{qac.apache_base_url(http_port)}/"
    deadline = time.time() + min(ctx.probe_timeout, 180)
    last_code = 0
    while time.time() < deadline:
        last_code = _curl_status(ready_url, timeout=5.0)
        if last_code == 200:
            break
        time.sleep(5)
    if last_code != 200:
        print(
            "RESULT:FAIL STEP:qa-up-apache DETAIL:sidecar_not_ready "
            f"URL:{ready_url} HTTP:{last_code} LOG:{log_file}"
        )
        return None, None, EXIT_SUBPROCESS_FAILED, log_file
    if not _qa_up_apache_service_parity(ctx, http_port):
        return None, None, EXIT_SUBPROCESS_FAILED, log_file
    for line in qac.apache_banner_lines(
        http_port, https_port, hostname, cert_dir / qac.APACHE_CA_FILE,
        ctx.apache_cell,
    ):
        print(line)
    return http_port, https_port, EXIT_OK, log_file


def _qa_up_apache_service_parity(ctx: _QaUpContext, http_port: int) -> bool:
    """One-shot service-map parity after the sidecar is ready (#7323).

    Compares the first-hop status of the service-map probe through the
    vhost vs direct DTS (absolute codes shift with seeds — parity, never
    a literal). Runs ONCE at boot (never in the health poll loop):
    dynamic service paths trip the backend's own unseeded-path error
    logging, so per-poll probing would spray the DTS logs. Prints
    RESULT lines on mismatch; True when the map transits.
    """
    import qa_apache_cell as qac

    dts_port, _port_source = resolve_qa_dts_health_host_port(
        ctx.repo_root, container=ctx.dts_cell
    )
    dts_base = qa_dts_base_url(dts_port).rstrip("/")
    vhost_base = qac.apache_base_url(http_port)
    svc_vhost, _vhost_server = qac.http_get_status_and_server(
        f"{vhost_base}{qac.APACHE_SERVICE_PROBE_PATH}", timeout=10.0
    )
    svc_direct, _direct_server = qac.http_get_status_and_server(
        f"{dts_base}{qac.APACHE_SERVICE_PROBE_PATH}", timeout=10.0
    )
    print(
        "QA_DETAIL:apache service parity "
        f"vhost={svc_vhost} direct={svc_direct} "
        f"path={qac.APACHE_SERVICE_PROBE_PATH}"
    )
    if svc_vhost == svc_direct and svc_vhost in (200, 302, 401, 403, 404):
        print("RESULT:OK STEP:qa-up-apache-parity")
        return True
    print(
        "RESULT:FAIL STEP:qa-up-apache DETAIL:service_parity_mismatch "
        f"VHOST:{svc_vhost} DIRECT:{svc_direct} "
        f"PATH:{qac.APACHE_SERVICE_PROBE_PATH} LOG:docker logs {ctx.apache_cell}"
    )
    return False


def _qa_up_start_openldap_cell(
    ctx: _QaUpContext, with_openldap: bool
) -> tuple:
    """Bring up the OpenLDAP directory sidecar beside the QA cell (#9026).

    ``with_openldap`` is independent of the DTS/Apache legs. Steps:
    pin the host publish port, then (live) ``docker run`` the stock
    ``osixia/openldap:1.5.0`` image with the deterministic seed LDIF
    bind-mounted read-only, wait for Docker health ``healthy`` and a
    real manager bind/search over the seeded user, then print the
    endpoint banner lines.

    Returns ``(host_port, rc, log_file)`` where the port is ``None``
    when ``with_openldap`` is False and ``rc`` is non-zero only when
    the OpenLDAP leg failed (detail already printed).
    """
    import qa_openldap_cell as qoc

    if not with_openldap:
        return None, EXIT_OK, None
    host_port = qoc.ensure_qa_ldap_host_port()
    seed_file = qoc.openldap_seed_file(ctx.repo_root)
    if ctx.dry_run:
        print(
            "QA_DETAIL:qa-up-openldap dry-run plan "
            f"image={qoc.LDAP_IMAGE} port={host_port} "
            f"container={ctx.openldap_cell} seed={seed_file}"
        )
        return host_port, EXIT_OK, None
    if not seed_file.is_file():
        print(
            "RESULT:FAIL STEP:qa-up-openldap DETAIL:seed_ldif_missing "
            f"MATCH:{seed_file}"
        )
        return None, EXIT_SUBPROCESS_FAILED, None
    run_argv = qoc.build_openldap_run_argv(
        container=ctx.openldap_cell,
        network=qoc.LDAP_CELL_NETWORK,
        host_port=host_port,
        seed_file=seed_file,
    )
    # Scoped rm -f (suffix-aware, #6704): never touches another shard's
    # sidecar; a missing container is a no-op skip.
    _run_logged(
        "qa-up-openldap-rm",
        _qa_destroy_argv(ctx.openldap_cell),
        log_dir=ctx.log_dir,
        cwd=ctx.repo_root,
        dry_run=ctx.dry_run,
    )
    rc, log_file = _run_logged(
        "qa-up-openldap",
        run_argv,
        log_dir=ctx.log_dir,
        cwd=ctx.repo_root,
        dry_run=ctx.dry_run,
    )
    if rc != EXIT_OK:
        print(
            "QA_DETAIL:openldap sidecar docker run failed "
            f"QA_LDAP_HOST_PORT={host_port} LOG:{log_file}"
        )
        return None, rc, log_file
    ok, detail = qoc.wait_openldap_ready(
        ctx.openldap_cell,
        timeout_seconds=min(ctx.probe_timeout, 180),
    )
    if not ok:
        print(
            "RESULT:FAIL STEP:qa-up-openldap DETAIL:sidecar_not_ready "
            f"INFO:{detail} QA_LDAP_HOST_PORT={host_port} "
            f"CONTAINER:{ctx.openldap_cell} LOG:{log_file}"
        )
        return None, EXIT_SUBPROCESS_FAILED, log_file
    print(
        f"QA_DETAIL:openldap sidecar ready ({detail}) "
        f"container={ctx.openldap_cell}"
    )
    return host_port, EXIT_OK, log_file


def _qa_apache_ca_pem_str(
    ctx: _QaUpContext, apache_https_host_port: Optional[int]
) -> Optional[str]:
    """Banner CA path for the Apache leg (None when leg absent, #7323)."""
    if apache_https_host_port is None:
        return None
    import qa_apache_cell as qac

    return str(
        qac.apache_cert_dir(ctx.repo_root, ctx.cell_suffix) / qac.APACHE_CA_FILE
    )


def _qa_up_deploy_flags(
    args: argparse.Namespace, skip_image_build: bool
) -> tuple:
    """Resolve post-up deploy flags for ``qa-up`` (#6782)."""
    deploy_webui = bool(getattr(args, "then_qa_deploy_webui", False))
    deploy_jars = bool(getattr(args, "then_qa_deploy_war_jars", False)) or (
        deploy_webui and skip_image_build
    )
    return deploy_webui, deploy_jars


def _qa_up_war_jars_ns(
    dry_run: bool, container: str, no_restart_jetty: bool
) -> argparse.Namespace:
    """Namespace for :func:`cmd_qa_deploy_war_jars` ``qa-up`` handoff (#6782)."""
    return argparse.Namespace(
        dry_run=dry_run,
        container=container,
        restart_jetty=not bool(no_restart_jetty),
        skip_sitemap_xml_check=False,
        dest=QA_WAR_JARS_DEST,
    )


def _qa_up_finish_dry_run(
    ctx: _QaUpContext,
    args: argparse.Namespace,
    paths: tuple[Path, Path, Path],
    dts_host_port: Optional[int],
    dts_https_host_port: Optional[int],
    deploy_webui: bool,
    deploy_jars: bool,
    *,
    apache_host_port: Optional[int] = None,
    apache_https_host_port: Optional[int] = None,
    openldap_host_port: Optional[int] = None,
) -> int:
    """Dry-run finish: banner plus planned deploys (#6782)."""
    _qa_print_endpoint_banner(
        ctx.host_port,
        dts_host_port=dts_host_port,
        dts_https_host_port=dts_https_host_port,
        container=ctx.container,
        dts_container=ctx.dts_cell,
        apache_host_port=apache_host_port,
        apache_https_host_port=apache_https_host_port,
        apache_container=ctx.apache_cell,
        apache_ca_pem=_qa_apache_ca_pem_str(ctx, apache_https_host_port),
        openldap_host_port=openldap_host_port,
        openldap_container=ctx.openldap_cell,
    )
    rc = EXIT_OK
    if deploy_webui:
        rc = cmd_qa_deploy_webui(
            _qa_deploy_webui_ns(dry_run=True, container=ctx.container),
            paths,
        )
        if rc != EXIT_OK:
            return rc
    if deploy_jars:
        return cmd_qa_deploy_war_jars(
            _qa_up_war_jars_ns(
                True,
                ctx.container,
                bool(getattr(args, "no_restart_jetty", False)),
            ),
            paths,
        )
    return rc


def _qa_up_finish_live(
    ctx: _QaUpContext,
    args: argparse.Namespace,
    paths: tuple[Path, Path, Path],
    dts_host_port: Optional[int],
    dts_https_host_port: Optional[int],
    deploy_webui: bool,
    deploy_jars: bool,
    *,
    apache_host_port: Optional[int] = None,
    apache_https_host_port: Optional[int] = None,
    openldap_host_port: Optional[int] = None,
) -> int:
    """Live finish: password banner plus post-up deploys (#6782)."""
    pwd_lines = _qa_fetch_generated_password_env_lines(ctx.container)
    admin_line = next(
        (ln for ln in pwd_lines if ln.startswith("ADMIN_PASSWORD=")),
        None,
    )
    _qa_print_endpoint_banner(
        ctx.host_port,
        admin_password_line=admin_line,
        password_lines=pwd_lines,
        dts_host_port=dts_host_port,
        dts_https_host_port=dts_https_host_port,
        container=ctx.container,
        dts_container=ctx.dts_cell,
        apache_host_port=apache_host_port,
        apache_https_host_port=apache_https_host_port,
        apache_container=ctx.apache_cell,
        apache_ca_pem=_qa_apache_ca_pem_str(ctx, apache_https_host_port),
        openldap_host_port=openldap_host_port,
        openldap_container=ctx.openldap_cell,
    )
    rc = EXIT_OK
    if deploy_webui:
        rc = cmd_qa_deploy_webui(
            _qa_deploy_webui_ns(dry_run=False, container=ctx.container),
            paths,
        )
        if rc != EXIT_OK:
            return rc
    if deploy_jars:
        return cmd_qa_deploy_war_jars(
            _qa_up_war_jars_ns(
                False,
                ctx.container,
                bool(getattr(args, "no_restart_jetty", False)),
            ),
            paths,
        )
    return rc


def cmd_qa_up(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    """Bring up CMS on H2 in Docker and wait until the cell is ready.

    Delegates install/start/health-wait to ``matrix-install-smoke.py`` with
    ``--product cms --db h2 --keep``. CMS wait requires docker
    ``Health.Status=healthy`` (fail-fast when already unhealthy — #2535 /
    #2481), host HTTP probe, and host ``rhythmyx_ready`` log scan. On success
    prints ``TEST_CMS_URL`` and admin credential guidance for Playwright /
    agents.

    With ``--with-dts`` (spec 2402-qa-dts-publish, #6237), a second
    matrix run brings up DTS (Tomcat, ``--product dts --db h2 --keep``)
    beside CMS and the banner additionally prints ``DTS_URL`` /
    ``PUBLISHED_SITE_URL`` / ``PUBLISHED_CATEGORY_URL``.

    Host port is resolved via :func:`ensure_qa_cms_host_port` (env override
    or freeport) and exported as ``QA_CMS_HOST_PORT`` / ``CMS_HOST_PORT`` so
    matrix-install-smoke docker ``-p`` and operators / Playwright agree (#2005).

    Cell name isolation (#6704): ``--cell-suffix`` (else
    ``PERC_QA_CELL_SUFFIX`` env) scopes the CMS/DTS container names to
    ``perc-matrix-<product>-<db>-<suffix>`` so this qa-up never
    ``rm -f``'s another shard's in-flight cell; the suffix is exported
    for the child matrix run and passed as ``--cell-suffix``.

    Thin pipeline since #6782: context resolution, preflight gate,
    stale-image gate, CMS start, DTS start, and deploy finish each live
    in a named helper so this entry point stays under the complexity
    gate. Behavior is unchanged.
    """
    ctx = _qa_up_resolve_context(args, paths)

    gated = _qa_up_gate_preflight(ctx.repo_root, args, ctx.dry_run)
    if gated is not None:
        return gated

    gated = _qa_up_gate_stale_image(
        ctx.repo_root, ctx.skip_image_build, ctx.dry_run, ctx.probe_timeout
    )
    if gated is not None:
        return gated

    rc, _log_file = _qa_up_start_cms_cell(ctx)
    if rc != EXIT_OK:
        return rc

    with_dts = bool(getattr(args, "with_dts", False))
    with_apache = bool(getattr(args, "with_apache", False))
    if with_apache and not with_dts:
        # The vhost reverse-proxies the DTS service contexts, so the
        # Tomcat cell must exist (#7323).
        print(
            "QA_DETAIL:with-apache implies with-dts (vhost proxy backend)"
        )
        with_dts = True
    dts_host_port, dts_https_host_port, rc_dts, _log_dts = (
        _qa_up_start_dts_cell(ctx, with_dts)
    )
    if rc_dts != EXIT_OK:
        return rc_dts

    apache_host_port, apache_https_host_port, rc_apache, _log_apache = (
        _qa_up_start_apache_cell(ctx, with_apache)
    )
    if rc_apache != EXIT_OK:
        return rc_apache

    with_openldap = bool(getattr(args, "with_openldap", False))
    openldap_host_port, rc_openldap, _log_openldap = (
        _qa_up_start_openldap_cell(ctx, with_openldap)
    )
    if rc_openldap != EXIT_OK:
        return rc_openldap

    deploy_webui, deploy_jars = _qa_up_deploy_flags(args, ctx.skip_image_build)

    if ctx.dry_run:
        return _qa_up_finish_dry_run(
            ctx, args, paths, dts_host_port, dts_https_host_port,
            deploy_webui, deploy_jars,
            apache_host_port=apache_host_port,
            apache_https_host_port=apache_https_host_port,
            openldap_host_port=openldap_host_port,
        )
    return _qa_up_finish_live(
        ctx, args, paths, dts_host_port, dts_https_host_port,
        deploy_webui, deploy_jars,
        apache_host_port=apache_host_port,
        apache_https_host_port=apache_https_host_port,
        openldap_host_port=openldap_host_port,
    )


class _QaHealthContext(NamedTuple):
    """Resolved ``qa-health`` runtime context (pure value object, #6832).

    Groups the repo/cell/port/url resolution owned by
    :func:`_qa_health_resolve_context` so :func:`cmd_qa_health` stays a
    thin resolve → dry-run/gate → poll → timeout pipeline under the
    complexity gate. No subprocesses, no prints.
    """

    repo_root: Path
    log_dir: Path
    log_file: Path
    timeout: int
    interval: int
    max_checks: int
    container: str
    dts_cell: str
    host_port: int
    port_source: str
    url: str
    with_dts_flag: bool
    apache_cell: str = ""
    with_apache_flag: bool = False
    openldap_cell: str = ""
    with_openldap_flag: bool = False
    cell_suffix: str = ""


class _QaHealthDts(NamedTuple):
    """DTS leg of a ``qa-health`` run (#6237, #6832)."""

    expected: bool
    url: str
    host_port: int
    port_source: str


class _QaHealthApache(NamedTuple):
    """Apache frontend leg of a ``qa-health`` run (#7323)."""

    expected: bool
    url: str
    https_url: str
    http_port: int
    https_port: int
    port_source: str
    ca_pem: str
    container: str = ""


class _QaHealthOpenldap(NamedTuple):
    """OpenLDAP sidecar leg of a ``qa-health`` run (#9026)."""

    expected: bool
    url: str
    port: int
    port_source: str
    container: str = ""


class _QaHealthProbe(NamedTuple):
    """One poll iteration: HTTP codes, health, logs, readiness (#6832)."""

    code: int
    dts_code: int
    dts_ready: bool
    health: str
    logs: str
    server_logs: str
    ready: bool
    detail: str
    apache_code: int = 0
    apache_https_code: int = 0
    apache_proxy_code: int = 0
    apache_ready: bool = True
    openldap_ready: bool = True


def _qa_health_resolve_context(
    args: argparse.Namespace, paths: tuple[Path, Path, Path]
) -> _QaHealthContext:
    """Resolve repo/cell/port/url context for ``qa-health`` (#6832).

    Owns the cell-suffix container names, the CMS host-port resolution,
    and the probe-URL / poll-budget derivation. No subprocesses, no
    prints — the DTS leg needs a live ``docker`` presence check and
    stays with :func:`_qa_health_resolve_dts`.
    """
    repo_root, _env_file, _compose_file = paths
    log_dir = _log_dir(repo_root)
    timeout = int(args.timeout_seconds)
    interval = int(args.interval_seconds)
    cell_suffix = resolve_cell_suffix(getattr(args, "cell_suffix", None))
    container = qa_cms_container(cell_suffix)
    dts_cell = qa_dts_container(cell_suffix)
    host_port, port_source = resolve_qa_health_host_port(
        repo_root, container=container
    )
    url = args.url or qa_cms_probe_url(host_port)
    max_checks = max(1, timeout // interval) if interval > 0 else 1
    log_file = _new_log_file(log_dir, "qa-health")
    with_dts_flag = bool(getattr(args, "with_dts", False))
    with_apache_flag = bool(getattr(args, "with_apache", False))
    with_openldap_flag = bool(getattr(args, "with_openldap", False))
    return _QaHealthContext(
        repo_root=repo_root,
        log_dir=log_dir,
        log_file=log_file,
        timeout=timeout,
        interval=interval,
        max_checks=max_checks,
        container=container,
        dts_cell=dts_cell,
        host_port=host_port,
        port_source=port_source,
        url=url,
        with_dts_flag=with_dts_flag,
        apache_cell=qa_apache_container(cell_suffix),
        with_apache_flag=with_apache_flag,
        openldap_cell=qa_openldap_container(cell_suffix),
        with_openldap_flag=with_openldap_flag,
        cell_suffix=cell_suffix,
    )


def _qa_health_finish_dry_run(ctx: _QaHealthContext) -> int:
    """Print the ``qa-health`` plan and RESULT line for ``--dry-run`` (#6832).

    No subprocesses, no sleeps. Output contract (log file keys and both
    RESULT line shapes) is unchanged from the inline block it replaces.
    """
    dts_host_port: Optional[int] = None
    dts_port_source = "none"
    dts_url = ""
    if ctx.with_dts_flag:
        dts_host_port, dts_port_source = resolve_qa_dts_health_host_port(
            ctx.repo_root, container=ctx.dts_cell
        )
        dts_url = qa_dts_probe_url(dts_host_port)
    LOG.info(
        "DRY-RUN: qa-health plan: %d checks x %ds interval against %s "
        "(+ Rhythmyx context + product log scan + docker Health.Status on %s)",
        ctx.max_checks,
        ctx.interval,
        ctx.url,
        ctx.container,
    )
    with ctx.log_file.open("w", encoding="utf-8") as f:
        f.write(
            f"DRY-RUN: qa-health max_checks={ctx.max_checks} interval={ctx.interval}\n"
            f"url={ctx.url}\n"
            f"host_port={ctx.host_port}\n"
            f"port_source={ctx.port_source}\n"
            f"container={ctx.container}\n"
            f"log_scan=rhythmyx_context_fail_markers+server_log_errors\n"
            f"docker_health=inspect Health.Status\n"
        )
        if ctx.with_dts_flag:
            f.write(
                f"dts_url={dts_url}\n"
                f"dts_host_port={dts_host_port}\n"
                f"dts_port_source={dts_port_source}\n"
                f"dts_container={ctx.dts_cell}\n"
            )
        if ctx.with_apache_flag:
            f.write(
                "apache=required (--with-apache)\n"
                f"apache_container={ctx.apache_cell}\n"
            )
        if ctx.with_openldap_flag:
            f.write(
                "openldap=required (--with-openldap)\n"
                f"openldap_container={ctx.openldap_cell}\n"
            )
    if ctx.with_dts_flag:
        print(
            f"RESULT:OK STEP:qa-health HTTP:200 DTS_HTTP:200 URL:{ctx.url} "
            f"DTS_URL:{dts_url} "
            f"HEALTH:healthy CONTAINER:{ctx.container} LOG:{ctx.log_file}"
        )
    else:
        print(
            f"RESULT:OK STEP:qa-health HTTP:200 URL:{ctx.url} "
            f"HEALTH:healthy CONTAINER:{ctx.container} LOG:{ctx.log_file}"
        )
    return EXIT_OK


def _qa_health_resolve_dts(ctx: _QaHealthContext) -> Optional[_QaHealthDts]:
    """Resolve the DTS leg: fail fast on a missing requested cell (#6832).

    Dual gate (#6237): an explicitly requested (``--with-dts``) but
    absent DTS cell fails fast instead of burning the probe timeout on
    a connection-refused Tomcat URL. A running DTS cell without the
    flag is still gated (auto-detect) so ``qa-up --with-dts`` + plain
    ``qa-health`` covers both legs.

    Returns the DTS leg, or ``None`` when the missing-cell FAIL line
    was already printed (caller returns ``EXIT_SUBPROCESS_FAILED``).
    """
    dts_present = _docker_container_present(ctx.dts_cell)
    if ctx.with_dts_flag and not dts_present:
        with ctx.log_file.open("w", encoding="utf-8") as f:
            f.write("qa-health failed\n")
            f.write(f"url={ctx.url}\n")
            f.write(f"container={ctx.container}\n")
            f.write(f"dts_container={ctx.dts_cell}\n")
            f.write("detail=dts_container_missing\n")
            f.write(
                "hint: qa-health --with-dts requires the QA DTS cell; "
                "bring it up with qa-up --with-dts first (#6237).\n"
            )
        print(
            "RESULT:FAIL STEP:qa-health DETAIL:dts_container_missing "
            f"MATCH:{ctx.dts_cell} HTTP:0 HEALTH:unknown "
            f"URL:{ctx.url} CONTAINER:{ctx.container} LOG:{ctx.log_file}"
        )
        return None
    dts_expected = ctx.with_dts_flag or dts_present
    dts_url = ""
    dts_port_source = "none"
    dts_host_port = 0
    if dts_expected:
        dts_host_port, dts_port_source = resolve_qa_dts_health_host_port(
            ctx.repo_root, container=ctx.dts_cell
        )
        dts_url = qa_dts_probe_url(dts_host_port)
    return _QaHealthDts(
        expected=dts_expected,
        url=dts_url,
        host_port=dts_host_port,
        port_source=dts_port_source,
    )


def _qa_health_resolve_apache(
    ctx: _QaHealthContext,
) -> Optional[_QaHealthApache]:
    """Resolve the Apache frontend leg (#7323; mirrors the DTS dual gate).

    An explicitly requested (``--with-apache``) but absent sidecar fails
    fast; a running sidecar without the flag is still gated
    (auto-detect). Returns the leg, or ``None`` when the missing-cell
    FAIL line was already printed.
    """
    import qa_apache_cell as qac

    apache_present = _docker_container_present(ctx.apache_cell)
    if ctx.with_apache_flag and not apache_present:
        with ctx.log_file.open("w", encoding="utf-8") as f:
            f.write("qa-health failed\n")
            f.write(f"url={ctx.url}\n")
            f.write(f"container={ctx.container}\n")
            f.write(f"apache_container={ctx.apache_cell}\n")
            f.write("detail=apache_container_missing\n")
            f.write(
                "hint: qa-health --with-apache requires the QA Apache "
                "frontend sidecar; bring it up with qa-up --with-apache "
                "first (#7323).\n"
            )
        print(
            "RESULT:FAIL STEP:qa-health DETAIL:apache_container_missing "
            f"MATCH:{ctx.apache_cell} HTTP:0 HEALTH:unknown "
            f"URL:{ctx.url} CONTAINER:{ctx.container} LOG:{ctx.log_file}"
        )
        return None
    apache_expected = ctx.with_apache_flag or apache_present
    apache_url = ""
    apache_https_url = ""
    apache_http_port = 0
    apache_https_port = 0
    apache_port_source = "none"
    ca_pem = ""
    if apache_expected:
        apache_http_port, apache_port_source = qac.resolve_qa_apache_host_port(
            ctx.repo_root, "http", container=ctx.apache_cell
        )
        apache_url = qac.apache_base_url(apache_http_port)
        apache_https_port, _https_source = qac.resolve_qa_apache_host_port(
            ctx.repo_root, "https", container=ctx.apache_cell
        )
        apache_https_url = qac.apache_https_base_url(apache_https_port)
        ca_pem = str(
            qac.apache_cert_dir(ctx.repo_root, ctx.cell_suffix)
            / qac.APACHE_CA_FILE
        )
    return _QaHealthApache(
        expected=apache_expected,
        url=apache_url,
        https_url=apache_https_url,
        http_port=apache_http_port,
        https_port=apache_https_port,
        port_source=apache_port_source,
        ca_pem=ca_pem,
        container=ctx.apache_cell,
    )


def _qa_health_resolve_openldap(
    ctx: _QaHealthContext,
) -> Optional[_QaHealthOpenldap]:
    """Resolve the OpenLDAP sidecar leg (#9026; mirrors the Apache gate).

    An explicitly requested (``--with-openldap``) but absent sidecar
    fails fast; a running sidecar without the flag is still gated
    (auto-detect). Returns the leg, or ``None`` when the missing-cell
    FAIL line was already printed.
    """
    import qa_openldap_cell as qoc

    openldap_present = _docker_container_present(ctx.openldap_cell)
    if ctx.with_openldap_flag and not openldap_present:
        with ctx.log_file.open("w", encoding="utf-8") as f:
            f.write("qa-health failed\n")
            f.write(f"url={ctx.url}\n")
            f.write(f"container={ctx.container}\n")
            f.write(f"openldap_container={ctx.openldap_cell}\n")
            f.write("detail=openldap_container_missing\n")
            f.write(
                "hint: qa-health --with-openldap requires the QA OpenLDAP "
                "sidecar; bring it up with qa-up --with-openldap "
                "first (#9026).\n"
            )
        print(
            "RESULT:FAIL STEP:qa-health DETAIL:openldap_container_missing "
            f"MATCH:{ctx.openldap_cell} HTTP:0 HEALTH:unknown "
            f"URL:{ctx.url} CONTAINER:{ctx.container} LOG:{ctx.log_file}"
        )
        return None
    openldap_expected = ctx.with_openldap_flag or openldap_present
    openldap_port = 0
    openldap_port_source = "none"
    openldap_url = ""
    if openldap_expected:
        openldap_port, openldap_port_source = qoc.resolve_qa_ldap_host_port(
            ctx.repo_root, container=ctx.openldap_cell
        )
        openldap_url = qoc.openldap_base_url(openldap_port)
    return _QaHealthOpenldap(
        expected=openldap_expected,
        url=openldap_url,
        port=openldap_port,
        port_source=openldap_port_source,
        container=ctx.openldap_cell,
    )


def _qa_health_probe_apache(apache: Optional[_QaHealthApache]) -> tuple:
    """Probe the Apache leg: static :80, TLS :443, proxy path (#7323).

    Returns ``(http_code, https_code, proxy_code, ready)``. ``ready``
    requires HTTP 200 from the vhost itself (Apache Server header —
    static offload), HTTPS 200 verified against the mkcert test CA
    (genuine chain, no bypass), and HTTP 200 on the backend-owned probe
    path (Apache holds no local copy, so 200 can only come through the
    fallback proxy to DTS). All three probes are backend-quiet (no
    exception-mapper logging), so the poll loop stays log-clean; the
    per-context service-map parity rides the one-shot boot check in
    :func:`_qa_up_start_apache_cell` plus the Playwright surface spec
    (dynamic service paths log the backend's own unseeded-path errors,
    so they never run in the loop). A missing leg (``None`` or not
    expected) is vacuously ready so CMS-only runs stay byte-identical.
    """
    import qa_apache_cell as qac

    if apache is None or not apache.expected:
        return 0, 0, 0, True
    http_code, http_server = qac.http_get_status_and_server(
        f"{apache.url}/", timeout=5.0
    )
    static_ok = http_code == 200 and "Apache" in (http_server or "")
    ca_path = Path(apache.ca_pem)
    if ca_path.is_file():
        https_code, _https_server = qac.https_get_status_with_ca(
            f"{apache.https_url}/", ca_path, timeout=10.0
        )
    else:
        https_code = 0
    https_ok = https_code == 200
    proxy_code, _proxy_server = qac.http_get_status_and_server(
        f"{apache.url}{qac.APACHE_PROXY_PROBE_PATH}", timeout=5.0
    )
    proxy_ok = proxy_code == 200
    return http_code, https_code, proxy_code, bool(
        static_ok and https_ok and proxy_ok
    )


def _qa_health_probe_openldap(
    openldap: Optional[_QaHealthOpenldap],
) -> bool:
    """Probe the OpenLDAP sidecar leg (#9026).

    Requires Docker health ``healthy`` plus a real manager simple-bind /
    seeded-user search against the container. A missing leg (``None`` or
    not expected) is vacuously ready so CMS-only runs stay byte-identical.
    """
    import qa_openldap_cell as qoc

    if openldap is None or not openldap.expected:
        return True
    status = qoc.container_health_status(openldap.container)
    if status != "healthy":
        return False
    ok, _detail = qoc.verify_bind_search(openldap.container)
    return ok


def _qa_health_probe(
    ctx: _QaHealthContext,
    dts: _QaHealthDts,
    apache: Optional[_QaHealthApache] = None,
    openldap: Optional[_QaHealthOpenldap] = None,
) -> _QaHealthProbe:
    """Run one poll iteration: HTTP, health, logs, readiness (#6832).

    No prints, no sleeps — the caller decides fail-fast / success /
    keep-polling from the returned probe.
    """
    code = _curl_status(ctx.url, timeout=5.0)
    dts_code = (
        _curl_status(dts.url, timeout=5.0) if dts.expected else 0
    )
    ready_dts = (
        not dts.expected or dts_code in (200, 302, 401, 403)
    )
    apache_code, apache_https_code, apache_proxy_code, apache_ready = (
        _qa_health_probe_apache(apache)
    )
    openldap_ready = _qa_health_probe_openldap(openldap)
    health = _docker_health(ctx.container)
    logs = _docker_logs_tail(ctx.container)
    server_logs = _docker_read_server_log(ctx.container)
    ready, detail = assess_rhythmyx_ready(
        code, logs, server_log_text=server_logs,
    )
    return _QaHealthProbe(
        code=code,
        dts_code=dts_code,
        dts_ready=ready_dts,
        health=health,
        logs=logs,
        server_logs=server_logs,
        ready=ready,
        detail=detail,
        apache_code=apache_code,
        apache_https_code=apache_https_code,
        apache_proxy_code=apache_proxy_code,
        apache_ready=apache_ready,
        openldap_ready=openldap_ready,
    )


def _qa_health_fail_context(
    ctx: _QaHealthContext, probe: _QaHealthProbe, check: int
) -> int:
    """Fail fast on a dead Spring context / product-log ERRORs (#6832).

    Immediate FAIL even when HTTP answers (Jetty up, dirty startup —
    #2462 / #2556). Log keys and RESULT line unchanged.
    """
    match = _match_from_logs(probe.logs, probe.server_logs, probe.detail)
    detail_token = (
        DETAIL_SERVER_LOG_ERRORS
        if DETAIL_SERVER_LOG_ERRORS in probe.detail
        else DETAIL_CONTEXT_FAILED
    )
    with ctx.log_file.open("w", encoding="utf-8") as f:
        f.write("qa-health failed\n")
        f.write(f"url={ctx.url}\n")
        f.write(f"last_http={probe.code}\n")
        f.write(f"container_health={probe.health}\n")
        f.write(f"check={check}\n")
        f.write(f"container={ctx.container}\n")
        f.write(f"detail={probe.detail}\n")
        f.write(f"match={match}\n")
        f.write(
            "hint: Rhythmyx startup not clean; Jetty HTTP may "
            "still bind. Inspect docker logs and jetty/base/logs/server.log "
            "+ Installer logs (parent #2423 / #2556). Do not treat port-up as ready.\n"
        )
    print(
        f"RESULT:FAIL STEP:qa-health DETAIL:{detail_token} "
        f"MATCH:{match} HTTP:{probe.code} HEALTH:{probe.health} "
        f"URL:{ctx.url} CONTAINER:{ctx.container} LOG:{ctx.log_file}"
    )
    return EXIT_SUBPROCESS_FAILED


def _qa_health_apache_suffix(
    apache: Optional[_QaHealthApache], probe: _QaHealthProbe
) -> str:
    """``APACHE_HTTP/HTTPS/PROXY`` RESULT tokens (empty when leg absent)."""
    if apache is not None and apache.expected:
        return (
            f" APACHE_HTTP:{probe.apache_code}"
            f" APACHE_HTTPS:{probe.apache_https_code}"
            f" APACHE_PROXY:{probe.apache_proxy_code}"
        )
    return ""


def _qa_health_apache_log_lines(
    apache: Optional[_QaHealthApache], probe: _QaHealthProbe
) -> str:
    """Apache leg log keys (empty when the leg is absent, #7323)."""
    if apache is None or not apache.expected:
        return ""
    return (
        f"apache_url={apache.url}\n"
        f"apache_https_url={apache.https_url}\n"
        f"apache_http={probe.apache_code}\n"
        f"apache_https={probe.apache_https_code}\n"
        f"apache_proxy={probe.apache_proxy_code}\n"
        f"apache_port_source={apache.port_source}\n"
        f"apache_container={apache.container}\n"
    )


def _qa_health_openldap_log_lines(
    openldap: Optional[_QaHealthOpenldap], probe: _QaHealthProbe
) -> str:
    """OpenLDAP leg log keys (empty when the leg is absent, #9026)."""
    if openldap is None or not openldap.expected:
        return ""
    return (
        f"openldap_url={openldap.url}\n"
        f"openldap_port={openldap.port}\n"
        f"openldap_port_source={openldap.port_source}\n"
        f"openldap_ready={probe.openldap_ready}\n"
        f"openldap_container={openldap.container}\n"
    )


def _qa_health_openldap_suffix(
    openldap: Optional[_QaHealthOpenldap],
) -> str:
    """``LDAP_URL`` RESULT token (empty when the leg is absent, #9026)."""
    if openldap is None or not openldap.expected:
        return ""
    return f" LDAP_URL:{openldap.url}"


def _qa_health_succeed(
    ctx: _QaHealthContext,
    dts: _QaHealthDts,
    probe: _QaHealthProbe,
    check: int,
    apache: Optional[_QaHealthApache] = None,
    openldap: Optional[_QaHealthOpenldap] = None,
) -> int:
    """Record a clean poll: HTTP + logs + healthy (+ DTS probe) (#6832).

    HTTP + clean logs + docker healthy (parity with compose verify),
    plus the Tomcat probe when the DTS cell is expected. Log keys and
    both RESULT line shapes unchanged.
    """
    with ctx.log_file.open("w", encoding="utf-8") as f:
        f.write("qa-health success\n")
        f.write(f"url={ctx.url}\n")
        f.write(f"http={probe.code}\n")
        f.write(f"container_health={probe.health}\n")
        f.write(f"check={check}\n")
        f.write(f"container={ctx.container}\n")
        f.write("rhythmyx_context=ok\n")
        f.write("server_log=ok\n")
        if dts.expected:
            f.write(f"dts_url={dts.url}\n")
            f.write(f"dts_http={probe.dts_code}\n")
            f.write(f"dts_port_source={dts.port_source}\n")
        f.write(_qa_health_apache_log_lines(apache, probe))
        f.write(_qa_health_openldap_log_lines(openldap, probe))
    apache_suffix = _qa_health_apache_suffix(apache, probe)
    openldap_suffix = _qa_health_openldap_suffix(openldap)
    if dts.expected:
        print(
            f"RESULT:OK STEP:qa-health HTTP:{probe.code} "
            f"DTS_HTTP:{probe.dts_code} HEALTH:{probe.health} "
            f"URL:{ctx.url} DTS_URL:{dts.url} "
            f"CONTAINER:{ctx.container}{apache_suffix}{openldap_suffix} "
            f"LOG:{ctx.log_file}"
        )
    else:
        print(
            f"RESULT:OK STEP:qa-health HTTP:{probe.code} HEALTH:{probe.health} "
            f"URL:{ctx.url} CONTAINER:{ctx.container}{apache_suffix}"
            f"{openldap_suffix} LOG:{ctx.log_file}"
        )
    return EXIT_OK


def _qa_health_port_mismatch_hint(
    ctx: _QaHealthContext, last_code: int
) -> Optional[str]:
    """Port-mismatch log hint when the probe is dead but the cell moved (#6832).

    Returns the ``hint:`` log line for #4597 (preferred/env probe port
    has no HTTP but the cell publishes another host port), else
    ``None``. Same ``docker port`` query the inline timeout path made.
    """
    published_now = published_qa_cms_host_port(ctx.container)
    if (
        last_code == 0
        and published_now is not None
        and published_now != ctx.host_port
    ):
        return (
            f"hint: probe port {ctx.host_port} (source={ctx.port_source}) has no HTTP "
            f"but {ctx.container} publishes {published_now}. Re-run with "
            f"QA_CMS_HOST_PORT={published_now} or qa-health --url "
            f"{qa_cms_probe_url(published_now)} (#4597).\n"
        )
    return None


def _qa_health_timeout_mismatch_suffix(
    ctx: _QaHealthContext, last_code: int
) -> str:
    """``HINT:cell_publishes:`` RESULT suffix for the timeout path (#6832).

    Empty unless the probe is dead while the cell publishes another
    host port (#4597). Same ``docker port`` query the inline path made.
    """
    published_now = published_qa_cms_host_port(ctx.container)
    mismatch = ""
    if (
        last_code == 0
        and published_now is not None
        and published_now != ctx.host_port
    ):
        mismatch = (
            f" HINT:cell_publishes:{published_now} "
            f"(probe_source={ctx.port_source} preferred_or_env={ctx.host_port})"
        )
    return mismatch


def _qa_health_write_timeout_log(
    ctx: _QaHealthContext,
    dts: _QaHealthDts,
    probe: _QaHealthProbe,
    final_detail: Optional[str],
    final_match: Optional[str],
    apache: Optional[_QaHealthApache] = None,
    openldap: Optional[_QaHealthOpenldap] = None,
) -> None:
    """Write the timeout-path log file (re-scan DETAIL preferred) (#6832)."""
    with ctx.log_file.open("w", encoding="utf-8") as f:
        f.write("qa-health failed\n")
        f.write(f"url={ctx.url}\n")
        f.write(f"last_http={probe.code}\n")
        f.write(f"container_health={probe.health}\n")
        f.write(f"timeout_seconds={ctx.timeout}\n")
        f.write(f"interval_seconds={ctx.interval}\n")
        f.write(f"container={ctx.container}\n")
        f.write(f"last_detail={probe.detail}\n")
        if dts.expected:
            f.write(f"dts_url={dts.url}\n")
            f.write(f"dts_http={probe.dts_code}\n")
            f.write(f"dts_port_source={dts.port_source}\n")
        f.write(_qa_health_apache_log_lines(apache, probe))
        f.write(_qa_health_openldap_log_lines(openldap, probe))
        if final_match:
            f.write(f"match={final_match}\n")
            f.write(
                "hint: startup failure markers found in docker logs / product logs; "
                "see parent #2423 / #2556. HTTP-only ready is insufficient.\n"
            )
        else:
            f.write(
                "hint: run qa-up first; ensure installer jar is built "
                "(modules/perc-distribution-tree package); if Jetty is up but "
                "login fails, scan docker logs and jetty/base/logs/server.log; "
                "also check docker inspect Health.Status on the QA cell\n"
            )
        mismatch_hint = _qa_health_port_mismatch_hint(ctx, probe.code)
        if mismatch_hint:
            f.write(mismatch_hint)


def _qa_health_print_timeout(
    ctx: _QaHealthContext,
    dts: _QaHealthDts,
    probe: _QaHealthProbe,
    final_detail: Optional[str],
    final_match: Optional[str],
    apache: Optional[_QaHealthApache] = None,
    openldap: Optional[_QaHealthOpenldap] = None,
) -> int:
    """Print the timeout-path RESULT line (server-logs > context > plain) (#6832)."""
    dts_suffix = ""
    if dts.expected:
        dts_suffix = f" DTS_HTTP:{probe.dts_code} DTS_URL:{dts.url}"
    apache_suffix = _qa_health_apache_suffix(apache, probe)
    openldap_suffix = _qa_health_openldap_suffix(openldap)
    if final_detail and DETAIL_SERVER_LOG_ERRORS in final_detail:
        print(
            f"RESULT:FAIL STEP:qa-health DETAIL:{DETAIL_SERVER_LOG_ERRORS} "
            f"MATCH:{final_match} HTTP:{probe.code} HEALTH:{probe.health} "
            f"URL:{ctx.url} CONTAINER:{ctx.container}{dts_suffix}"
            f"{apache_suffix}{openldap_suffix} LOG:{ctx.log_file}"
        )
    elif final_match:
        print(
            f"RESULT:FAIL STEP:qa-health DETAIL:{DETAIL_CONTEXT_FAILED} "
            f"MATCH:{final_match} HTTP:{probe.code} HEALTH:{probe.health} "
            f"URL:{ctx.url} CONTAINER:{ctx.container}{dts_suffix}"
            f"{apache_suffix}{openldap_suffix} LOG:{ctx.log_file}"
        )
    else:
        mismatch = _qa_health_timeout_mismatch_suffix(ctx, probe.code)
        print(
            f"RESULT:FAIL STEP:qa-health DETAIL:timeout after {ctx.timeout}s "
            f"(last_http={probe.code} health={probe.health}) URL:{ctx.url} "
            f"CONTAINER:{ctx.container}{dts_suffix}{apache_suffix}"
            f"{openldap_suffix}{mismatch} LOG:{ctx.log_file}"
        )
    return EXIT_SUBPROCESS_FAILED


def _qa_health_finish_timeout(
    ctx: _QaHealthContext,
    dts: _QaHealthDts,
    probe: _QaHealthProbe,
    apache: Optional[_QaHealthApache] = None,
    openldap: Optional[_QaHealthOpenldap] = None,
) -> int:
    """Timeout path: re-scan logs once more so DETAIL prefers startup failure (#6832)."""
    final_logs = _docker_logs_tail(ctx.container)
    final_server = _docker_read_server_log(ctx.container)
    final_detail = _log_scan_fail_detail(final_logs, final_server)
    final_match = (
        _match_from_logs(final_logs, final_server, final_detail)
        if final_detail
        else None
    )
    _qa_health_write_timeout_log(
        ctx, dts, probe, final_detail, final_match, apache, openldap
    )
    return _qa_health_print_timeout(
        ctx, dts, probe, final_detail, final_match, apache, openldap
    )


def _qa_health_poll(
    ctx: _QaHealthContext,
    dts: _QaHealthDts,
    apache: Optional[_QaHealthApache] = None,
    openldap: Optional[_QaHealthOpenldap] = None,
) -> int:
    """Run the poll loop: fail-fast, success, or timeout finish (#6832).

    One :func:`_qa_health_probe` per check (same docker/HTTP call
    sequence as the inline loop); sleeps between checks including
    after the last one, as before.
    """
    last_probe: Optional[_QaHealthProbe] = None
    for check in range(1, ctx.max_checks + 1):
        probe = _qa_health_probe(ctx, dts, apache, openldap)
        last_probe = probe
        # Fail-fast: dead Spring context or ERROR/FATAL in product/install logs.
        if DETAIL_CONTEXT_FAILED in probe.detail or DETAIL_SERVER_LOG_ERRORS in probe.detail:
            return _qa_health_fail_context(ctx, probe, check)
        if (
            probe.ready
            and probe.health == "healthy"
            and probe.dts_ready
            and probe.apache_ready
            and probe.openldap_ready
        ):
            return _qa_health_succeed(ctx, dts, probe, check, apache, openldap)
        time.sleep(ctx.interval)
    assert last_probe is not None  # max_checks >= 1 guarantees one iteration
    return _qa_health_finish_timeout(
        ctx, dts, last_probe, apache, openldap
    )


def cmd_qa_health(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    """Poll the QA CMS probe URL until ready or a clear timeout / context fail.

    Ready means:

    * HTTP status on the probe URL is in the ready set (200/302/401/403), **and**
    * Recent ``docker logs`` for the QA cell do **not** contain Rhythmyx
      ApplicationContext failure markers (see :mod:`rhythmyx_ready`), **and**
    * Product/install logs (``server.log``, InstallPackages, install,
      tablefactory — #2556 / perc-doctor check-logs) have no ERROR/FATAL/SEVERE, **and**
    * Docker ``Health.Status`` for the QA cell is ``healthy`` (matrix HEALTHCHECK
      after #2481 — same gate as compose ``verify`` for cms-dts).
    * When the QA DTS cell is expected (``--with-dts`` or a running
      ``perc-matrix-dts-h2`` auto-detected — spec 2402-qa-dts-publish,
      #6237), the Tomcat probe answers with a ready HTTP code too.

    RESULT lines always include ``HEALTH:<status>`` so operators see host
    log-scan **and** inspect health in one line (#2537 residual of #2481).
    DTS-gated runs additionally carry ``DTS_HTTP:<code>`` /
    ``DTS_URL:<url>`` tokens.

    RESULT lines always include ``HEALTH:<status>`` so operators see host
    log-scan **and** inspect health in one line (#2537 residual of #2481).

    Context-failure markers or product-log ERRORs cause **immediate** FAIL even
    when HTTP answers (Jetty up, dirty startup — #2462 / #2556).

    Agents must call this after ``qa-up`` **and** after every jar copy / Jetty
    restart. Do not HTTP-poll ``/Rhythmyx/login``: connector-up + 503 can hide
    ``Failed startup of context`` / ``NoClassDefFoundError``. After copying
    ``sitemanage`` into the QA WAR ``WEB-INF/lib``, also copy a matching
    ``perc-system`` (``--skip-image-build`` does not refresh it).

    Thin pipeline since #6832: context resolution, dry-run finish, DTS
    gating, per-check probes, context-fail/success finish, and the
    timeout finish each live in a named helper so this entry point
    stays under the complexity gate. Behavior is unchanged.
    """
    ctx = _qa_health_resolve_context(args, paths)
    if args.dry_run:
        return _qa_health_finish_dry_run(ctx)
    dts = _qa_health_resolve_dts(ctx)
    if dts is None:
        return EXIT_SUBPROCESS_FAILED
    apache = _qa_health_resolve_apache(ctx)
    if apache is None:
        return EXIT_SUBPROCESS_FAILED
    openldap = _qa_health_resolve_openldap(ctx)
    if openldap is None:
        return EXIT_SUBPROCESS_FAILED
    return _qa_health_poll(ctx, dts, apache, openldap)


def cmd_qa_down(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    """Destroy the H2 QA CMS cell so ports/disk are freed by default.

    Uses ``docker rm -f`` on the matrix cell. Install lives inside the
    container filesystem (no named multi-GB volume by default), so removing
    the container frees the port and disk used by the cell.

    Default (no ``--container`` override) also removes the QA DTS cell
    (``qa-up --with-dts`` companion, #6237) and the QA Apache frontend
    sidecar (``qa-up --with-apache`` companion, #7323) best-effort: a
    missing DTS container or sidecar is a no-op skip, never a failure,
    so the CMS-only default path stays green. An explicit
    ``--container <other>`` removes only that container.

    ``--cell-suffix`` (else ``PERC_QA_CELL_SUFFIX`` env) scopes both
    removals to this shard's cells (#6704) — a default ``qa-down`` in
    one shard never removes another shard's suffixed cell.
    """
    repo_root, _env_file, _compose_file = paths
    log_dir = _log_dir(repo_root)
    cell_suffix = resolve_cell_suffix(getattr(args, "cell_suffix", None))
    default_container = qa_cms_container(cell_suffix)
    default_dts = qa_dts_container(cell_suffix)
    container = args.container or default_container
    dry_run = bool(args.dry_run)
    rc, log_file = _run_logged(
        "qa-down",
        _qa_destroy_argv(container),
        log_dir=log_dir,
        cwd=repo_root,
        dry_run=dry_run,
    )
    # RESULT:OK/FAIL already emitted by _run_logged; add agent-parseable detail.
    print(f"QA_CONTAINER:{container}")
    if rc == EXIT_OK:
        print("QA_DETAIL:removed (ports/disk freed)")
    if container != default_container:
        return rc
    dts_present = dry_run or _docker_container_present(default_dts)
    if not dts_present:
        print(f"QA_CONTAINER:{default_dts}")
        print("QA_DETAIL:dts-absent-skip (no DTS cell to remove)")
    else:
        rc_dts, _log_dts = _run_logged(
            "qa-down-dts",
            _qa_destroy_argv(default_dts),
            log_dir=log_dir,
            cwd=repo_root,
            dry_run=dry_run,
        )
        print(f"QA_CONTAINER:{default_dts}")
        if rc_dts == EXIT_OK:
            print("QA_DETAIL:dts-removed (ports/disk freed)")
        else:
            rc = rc_dts
    # Apache frontend sidecar (qa-up --with-apache companion, #7323),
    # best-effort like DTS: a missing sidecar is a no-op skip, never a
    # failure, so the CMS-only / DTS-only default paths stay green.
    default_apache = qa_apache_container(cell_suffix)
    apache_present = dry_run or _docker_container_present(default_apache)
    if not apache_present:
        print(f"QA_CONTAINER:{default_apache}")
        print("QA_DETAIL:apache-absent-skip (no Apache sidecar to remove)")
    else:
        rc_apache, _log_apache = _run_logged(
            "qa-down-apache",
            _qa_destroy_argv(default_apache),
            log_dir=log_dir,
            cwd=repo_root,
            dry_run=dry_run,
        )
        print(f"QA_CONTAINER:{default_apache}")
        if rc_apache == EXIT_OK:
            print("QA_DETAIL:apache-removed (ports/disk freed)")
        else:
            rc = rc_apache
    # OpenLDAP sidecar (qa-up --with-openldap companion, #9026),
    # best-effort like DTS/Apache: a missing sidecar is a no-op skip.
    default_openldap = qa_openldap_container(cell_suffix)
    openldap_present = dry_run or _docker_container_present(default_openldap)
    if not openldap_present:
        print(f"QA_CONTAINER:{default_openldap}")
        print("QA_DETAIL:openldap-absent-skip (no OpenLDAP sidecar to remove)")
        return rc
    rc_openldap, _log_openldap = _run_logged(
        "qa-down-openldap",
        _qa_destroy_argv(default_openldap),
        log_dir=log_dir,
        cwd=repo_root,
        dry_run=dry_run,
    )
    print(f"QA_CONTAINER:{default_openldap}")
    if rc_openldap == EXIT_OK:
        print("QA_DETAIL:openldap-removed (ports/disk freed)")
        return rc
    return rc_openldap


def cmd_qa_service_lifecycle(
    args: argparse.Namespace, paths: tuple[Path, Path, Path]
) -> int:
    """GH-7324: systemd service-lifecycle run for the QA install-testing cell.

    Boots a systemd-as-PID-1 cell (unprivileged, private cgroup namespace —
    in-container systemd only), runs the silent installer via the normal
    path, verifies the GH-1989 shipped layout, installs the native units
    (``install --systemd``), drives ``systemctl enable/start/stop/restart/
    status`` + ``journalctl`` assertions, verifies ``TimeoutStartSec=1800``
    plus a controlled slow start, then exercises ``--initd`` rejection
    (GH-1976 systemd-only) and seeded legacy init.d-only → systemd migration
    on install, uninstalls each path with no-leftover checks,
    and removes the cell (unless ``--keep``). Host systemd is never touched:
    every service-manager invocation is ``docker exec <cell>`` against a
    ``perc-matrix-*-systemd`` container name.

    Thin pipeline (#6782): context resolve → dry-run/finish legs in named
    helpers so this entry point stays under the complexity gate.
    """
    import qa_service_lifecycle as qsl  # noqa: E402

    repo_root, _env_file, _compose_file = paths
    log_dir = _log_dir(repo_root)
    product = str(getattr(args, "product", "cms"))
    cell_suffix = resolve_cell_suffix(getattr(args, "cell_suffix", None))
    container = qsl.systemd_container_name(product, cell_suffix)
    dry_run = bool(getattr(args, "dry_run", False))
    scripts_dir = repo_root / "docker" / "scripts"
    jar = _qa_service_lifecycle_installer_jar(scripts_dir, product, dry_run)
    if jar is None:
        print(
            f"RESULT:FAIL STEP:{qsl.STEP_QA_SERVICE_LIFECYCLE} "
            f"DETAIL:installer-jar-missing"
        )
        return EXIT_SUBPROCESS_FAILED
    ctx = _QaServiceLifecycleContext(
        repo_root=repo_root,
        log_dir=log_dir,
        log_file=_new_log_file(log_dir, qsl.STEP_QA_SERVICE_LIFECYCLE),
        container=container,
        product=product,
        jar=jar,
        skip_image_build=bool(getattr(args, "skip_image_build", False)),
        keep=bool(getattr(args, "keep", False)),
        ready_timeout=int(getattr(args, "timeout_seconds", 900)),
        install_timeout=int(getattr(args, "install_timeout_seconds", 1800)),
        apparmor_profile=getattr(args, "apparmor_profile", None),
    )
    if dry_run:
        return _qa_service_lifecycle_dry_run(ctx, qsl)
    return _qa_service_lifecycle_live(ctx, qsl)


class _QaServiceLifecycleContext(NamedTuple):
    """Resolved ``qa-service-lifecycle`` runtime context (pure value object).

    Groups the cell/container/timeout resolution owned by
    :func:`cmd_qa_service_lifecycle` so the entry point stays a thin
    resolve → dry-run/live pipeline under the complexity gate.
    """

    repo_root: Path
    log_dir: Path
    log_file: Path
    container: str
    product: str
    jar: Path
    skip_image_build: bool
    keep: bool
    ready_timeout: int
    install_timeout: int
    apparmor_profile: Optional[str] = None


def _qa_service_lifecycle_dry_run(ctx: _QaServiceLifecycleContext, qsl) -> int:
    """Print the ``qa-service-lifecycle`` plan and RESULT line (no subprocesses)."""
    plan = [
        ("build-base", qsl.docker_build_base_argv(ctx.repo_root)),
        ("build-systemd", qsl.docker_build_systemd_argv(ctx.repo_root)),
        (
            "run-cell",
            qsl.docker_run_systemd_argv(
                image=qsl.SYSTEMD_IMAGE,
                container_name=ctx.container,
                installer_jar_host=ctx.jar,
                product=ctx.product,
                apparmor_profile=ctx.apparmor_profile,
            ),
        ),
    ]
    with ctx.log_file.open("w", encoding="utf-8") as f:
        f.write("DRY-RUN: qa-service-lifecycle plan\n")
        for label, argv in plan:
            f.write(f"{label}: {' '.join(str(a) for a in argv)}\n")
        f.write(f"container={ctx.container}\nproduct={ctx.product}\n")
        f.write(f"apparmor-profile={ctx.apparmor_profile or '(host default)'}\n")
        f.write(
            "lifecycle=install(--no-start) layout-check install-unit(--systemd) "
            "enable/start/stop/restart/status timeout+slow-start journalctl "
            "uninstall leftover-check initd-flag-rejected "
            "legacy-seed-migration+uninstall\n"
        )
    print(f"QA_CONTAINER:{ctx.container}")
    print(f"QA_DETAIL:product={ctx.product} unit={qsl.unit_for(ctx.product)}")
    print(f"RESULT:OK STEP:{qsl.STEP_QA_SERVICE_LIFECYCLE} LOG:{ctx.log_file}")
    return EXIT_OK


def _qa_service_lifecycle_emit_fail(
    ctx: _QaServiceLifecycleContext, qsl, detail: str
) -> int:
    """Append the failure to the run log and emit the FAIL RESULT line."""
    with ctx.log_file.open("a", encoding="utf-8") as f:
        f.write(f"FAIL: {detail}\n")
    print(f"QA_CONTAINER:{ctx.container}")
    print(f"RESULT:FAIL STEP:{qsl.STEP_QA_SERVICE_LIFECYCLE} DETAIL:{detail}")
    return EXIT_SUBPROCESS_FAILED


def _qa_service_lifecycle_boot(ctx: _QaServiceLifecycleContext, qsl) -> Optional[str]:
    """Build images and start the systemd cell; None on success, detail on failure."""
    if not ctx.skip_image_build:
        for label, argv in (
            ("build-base", qsl.docker_build_base_argv(ctx.repo_root)),
            ("build-systemd", qsl.docker_build_systemd_argv(ctx.repo_root)),
        ):
            rc, _build_log = _run_logged(
                f"{qsl.STEP_QA_SERVICE_LIFECYCLE}-{label}",
                argv,
                log_dir=ctx.log_dir,
                cwd=ctx.repo_root,
                dry_run=False,
            )
            if rc != EXIT_OK:
                return f"{label}-failed"
    subprocess.run(
        ["docker", "rm", "-f", ctx.container],
        shell=False, check=False,
        capture_output=True, text=True,
    )
    started = subprocess.run(
        qsl.docker_run_systemd_argv(
            image=qsl.SYSTEMD_IMAGE,
            container_name=ctx.container,
            installer_jar_host=ctx.jar,
            product=ctx.product,
            apparmor_profile=ctx.apparmor_profile,
        ),
        shell=False, check=False,
        capture_output=True, text=True,
    )
    if started.returncode != 0:
        return f"cell-start-failed: {(started.stderr or '').strip()[-500:]}"
    return None


def _qa_service_lifecycle_finish(
    ctx: _QaServiceLifecycleContext, qsl, result, teardown: Optional[object] = None
) -> int:
    """Write step evidence to the run log and emit the verdict RESULT line.

    ``teardown`` is the ``remove_cell_container`` evidence step (None when
    ``--keep`` skips removal). A failed removal fails the run even when the
    lifecycle itself was green — the cell must not linger while the command
    claims ``cell-removed``.
    """
    with ctx.log_file.open("w", encoding="utf-8") as f:
        for step in result.steps:
            f.write(
                f"STEP:{step.name} rc={step.returncode} "
                f"argv={' '.join(str(a) for a in step.argv)}\n"
                f"{step.output_tail}\n---\n"
            )
        f.write(f"VERDICT:{'OK' if result.ok else 'FAIL'} {result.detail}\n")
        if teardown is not None:
            f.write(
                f"STEP:{teardown.name} rc={teardown.returncode} "
                f"argv={' '.join(str(a) for a in teardown.argv)}\n"
                f"{teardown.output_tail}\n---\n"
            )
    teardown_failed = (
        teardown is not None and getattr(teardown, "returncode", 0) != 0
    )
    print(f"QA_CONTAINER:{ctx.container}")
    for step in result.steps:
        if step.name in ("assert-active-after-restart", "status", "journalctl",
                         "assert-no-leftovers"):
            print(f"QA_DETAIL:{step.name} rc={step.returncode}")
    print(f"QA_DETAIL:{result.detail}")
    if teardown_failed:
        print(f"QA_DETAIL:teardown-failed rc={teardown.returncode}: "
              f"{(teardown.output_tail or '').strip()[-300:]}")
        print(
            f"RESULT:FAIL STEP:{qsl.STEP_QA_SERVICE_LIFECYCLE} "
            f"DETAIL:cell-removal-failed"
        )
        return EXIT_SUBPROCESS_FAILED
    if result.ok and teardown is not None:
        print("QA_DETAIL:cell-removed (no leftover units/links on host)")
    print(
        f"RESULT:{'OK' if result.ok else 'FAIL'} "
        f"STEP:{qsl.STEP_QA_SERVICE_LIFECYCLE} LOG:{ctx.log_file}"
    )
    return EXIT_OK if result.ok else EXIT_SUBPROCESS_FAILED


def _qa_service_lifecycle_live(ctx: _QaServiceLifecycleContext, qsl) -> int:
    """Build → boot cell → systemctl lifecycle → uninstall → teardown."""
    detail = _qa_service_lifecycle_boot(ctx, qsl)
    if detail is not None:
        return _qa_service_lifecycle_emit_fail(ctx, qsl, detail)
    try:
        result = qsl.run_service_lifecycle(
            container=ctx.container,
            product=ctx.product,
            run=subprocess.run,
            install_timeout=ctx.install_timeout,
            ready_timeout=ctx.ready_timeout,
        )
    except Exception as exc:  # noqa: BLE001 -- evidence-first: convert to FAIL verdict
        result = qsl.LifecycleResult(
            ok=False, product=ctx.product,
            unit=qsl.unit_for(ctx.product), container=ctx.container,
            detail=f"harness error: {exc!r}")
    finally:
        teardown = None
        if not ctx.keep:
            teardown = qsl.remove_cell_container(ctx.container, subprocess.run)
    if ctx.keep:
        return _qa_service_lifecycle_finish(ctx, qsl, result)
    return _qa_service_lifecycle_finish(ctx, qsl, result, teardown)


def _qa_service_lifecycle_installer_jar(
    scripts_dir: Path, product: str, dry_run: bool
) -> Optional[Path]:
    """Resolve the shipped installer jar via matrix-install-smoke (lazy import).

    ``matrix-install-smoke.py`` has a dashed filename so it cannot be a
    top-level import; load it the same way the unit tests do. Returns None
    when the jar is missing outside dry-run (the live run needs the real
    customer artifact); in dry-run (or when the file is absent but the
    caller only plans) returns the expected path so ``--dry-run`` stays
    hermetic on machines without a built installer.
    """
    import importlib.util as _importlib_util

    # Customer installer artifact names (mirror
    # matrix-install-smoke.CMS/DTS_INSTALLER_JAR_NAME; kept literal so
    # --dry-run stays hermetic when the smoke module file is absent).
    fallback_names = {
        "cms": "perc-distribution-tree.jar",
        "dts": "delivery-tier-distribution.jar",
    }
    smoke_path = Path(scripts_dir) / "matrix-install-smoke.py"
    if smoke_path.is_file():
        spec = _importlib_util.spec_from_file_location(
            "matrix_install_smoke", smoke_path
        )
        if spec is not None and spec.loader is not None:
            smoke = _importlib_util.module_from_spec(spec)
            sys.modules["matrix_install_smoke"] = smoke
            spec.loader.exec_module(smoke)
            try:
                return smoke.resolve_installer_jar(scripts_dir.parent.parent, product)
            except FileNotFoundError:
                pass
    if dry_run:
        return Path(tempfile.gettempdir()) / fallback_names[product]
    return None


def cmd_qa_preflight(
    args: argparse.Namespace, paths: tuple[Path, Path, Path]
) -> int:
    """Run the rebuild-chain preflight (#2486 / #2532) plus #6709 provenance.

    Detects a stale WebUI WAR vs a freshly built sitemanage SNAPSHOT
    so the operator / agent does not launch a container that
    silently ships an outdated ``sitemanage-*.jar`` inside the WAR,
    and verifies the m2 ``rest`` / ``sitemanage`` SNAPSHOT jars were
    built from this checkout (a branch-built jar in the shared local
    repo otherwise poisons the cell). Default uses SHA-256 content
    hash (mtime-resistant); pass ``--no-content-hash`` for legacy
    mtime-only, ``--no-provenance`` to skip the provenance check.
    Delegates to ``docker/scripts/qa_preflight.py``.
    """
    import qa_preflight

    repo_root, _env_file, _compose_file = paths
    log_dir = _log_dir(repo_root)
    log_file = log_dir / f"qa-preflight-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}.log"
    if args.dry_run:
        print("RESULT:OK STEP:qa-preflight LOG:")
        print("PREFLIGHT: dry-run — skipping filesystem checks")
        return EXIT_OK
    argv = [
        "--repo-root", str(repo_root),
        "--log-file", str(log_file),
        "--strict" if args.strict else "--no-strict",
    ]
    if getattr(args, "no_content_hash", False):
        argv.append("--no-content-hash")
    if getattr(args, "no_provenance", False):
        argv.append("--no-provenance")
    rc = qa_preflight.main(argv)
    # Mirror the rest of perc-devctl: emit a single RESULT line for agents.
    if rc == 0:
        print(f"RESULT:OK STEP:qa-preflight LOG:{log_file}")
    else:
        print(f"RESULT:FAIL STEP:qa-preflight LOG:{log_file}")
    return rc


def cmd_qa_rebuild_chain(
    args: argparse.Namespace, paths: tuple[Path, Path, Path]
) -> int:
    """Drive the documented Maven rebuild chain (#2533).

    Delegates to ``docker/scripts/qa_rebuild_chain.py`` (portable
    ``mvnw``/``mvnw.cmd``, ``shell=False``, RESULT lines). Optional
    ``--then-qa-up`` runs ``cmd_qa_up`` after a successful chain only.
    After ``--then-qa-up`` the generated ``cm/modern`` tree is copied
    into the H2 QA cell unless ``--skip-webui-deploy`` (#3948). Explicit
    ``--then-qa-deploy-webui`` copies the tree even without qa-up (cell
    already running after a jar-only hot-deploy).
    """
    import qa_rebuild_chain

    repo_root, _env_file, _compose_file = paths
    log_dir = _log_dir(repo_root)
    rc = qa_rebuild_chain.run_chain(
        repo_root,
        dry_run=args.dry_run,
        skip_tests=args.skip_tests,
        dist_only=args.dist_only,
        log_dir=log_dir,
        timeout_seconds=args.timeout_seconds,
    )
    if rc != EXIT_OK:
        return rc
    if args.then_qa_up:
        # Narrow handoff: reuse qa-up after a green rebuild chain.
        # Rebuild-chain ``--timeout-seconds`` is optional (None = no Maven
        # cap); qa-up requires a concrete probe timeout — fall back to the
        # standard QA default when the operator did not pass one.
        qa_up_args = argparse.Namespace(
            dry_run=bool(args.dry_run),
            timeout_seconds=(
                args.timeout_seconds
                if args.timeout_seconds is not None
                else QA_PROBE_TIMEOUT_SECONDS_DEFAULT
            ),
            skip_image_build=bool(getattr(args, "skip_image_build", False)),
            then_qa_deploy_webui=False,
            with_dts=bool(getattr(args, "with_dts", False)),
            with_apache=bool(getattr(args, "with_apache", False)),
        )
        rc = cmd_qa_up(qa_up_args, paths)
        if rc != EXIT_OK:
            return rc
    deploy_webui = bool(getattr(args, "then_qa_deploy_webui", False)) or (
        bool(args.then_qa_up) and not bool(getattr(args, "skip_webui_deploy", False))
    )
    if deploy_webui:
        return cmd_qa_deploy_webui(
            _qa_deploy_webui_ns(
                dry_run=bool(args.dry_run),
            ),
            paths,
        )
    return rc


def _qa_fixture_staging_dir(repo_root: Path) -> Path:
    """Default fixture staging dir, suffix-scoped for parallel shards (#7323).

    Unset suffix keeps the legacy fixed dir so single-worktree behavior
    is unchanged; a shard suffix isolates its staging (and the Apache
    DocumentRoot bind-mount that reuses it) from other shards' live
    trees — two suffixed cells would otherwise delete/replace each
    other's served assets mid-run.
    """
    suffix = resolve_cell_suffix(None)
    leaf = "qa-fixture-published"
    if suffix:
        leaf = f"qa-fixture-published-{suffix}"
    return Path(repo_root) / "tmp" / leaf


def _qa_publish_fixture_plan(
    args: argparse.Namespace, repo_root: Path
) -> argparse.Namespace:
    """Resolve qa-publish-fixture paths/URLs from args (pure-ish).

    Port resolution honors ``DTS_HOST_PORT`` / ``DTS_PORT`` env, then the
    running cell's docker publish port, then the qa-up log, then the
    preferred freeport (cf. :func:`resolve_qa_dts_health_host_port`).
    """
    import qa_publish_fixture as qpf

    if getattr(args, "dts_url", None):
        dts_base = str(args.dts_url).rstrip("/")
    else:
        dts_port, _port_source = resolve_qa_dts_health_host_port(repo_root)
        dts_base = qa_dts_base_url(dts_port)
    staging = (
        Path(args.staging_dir)
        if getattr(args, "staging_dir", None)
        else _qa_fixture_staging_dir(repo_root)
    )
    cms_install = str(getattr(args, "cms_install_root", None) or QA_INSTALL_ROOT)
    dts_install = str(getattr(args, "install_root", None) or QA_INSTALL_ROOT)
    return argparse.Namespace(
        container=getattr(args, "container", None) or qa_dts_container(),
        cms_container=getattr(args, "cms_container", None) or qa_cms_container(),
        site_url=qpf.site_base_for(dts_base),
        category_url=qpf.category_url_for(dts_base),
        site_dir=staging / "site",
        pull_dir=staging / ".cms-pull",
        cms_install=cms_install,
        context_dest=qpf.fixture_context_dir(
            f"{dts_install.rstrip('/')}/{qpf.DTS_TOMCAT_WEBAPPS_REL}"
        ),
        timeout=int(getattr(args, "timeout_seconds", 120) or 120),
    )


def _qa_publish_fixture_deploy(
    plan: argparse.Namespace,
    *,
    log_dir: Path,
    repo_root: Path,
) -> int:
    """Pull web_resources, stage the fixture, docker-cp it in (guarded).

    Returns an exit code; every failure already printed its RESULT line.
    """
    import qa_publish_fixture as qpf

    plan.pull_dir.mkdir(parents=True, exist_ok=True)
    rc, _log_pull = _run_logged(
        f"{qpf.STEP_QA_PUBLISH_FIXTURE}-pull",
        qpf.docker_copy_from_container_argv(
            plan.cms_container,
            f"{plan.cms_install.rstrip('/')}/{qpf.CMS_WEB_RESOURCES_DIR}",
            plan.pull_dir / qpf.CMS_WEB_RESOURCES_DIR,
        ),
        log_dir=log_dir,
        cwd=repo_root,
        dry_run=False,
    )
    if rc != EXIT_OK:
        return rc
    try:
        written = qpf.build_fixture_tree(plan.site_dir, plan.pull_dir)
    except (FileNotFoundError, FileExistsError) as e:
        print(
            f"RESULT:FAIL STEP:{qpf.STEP_QA_PUBLISH_FIXTURE} "
            f"DETAIL:fixture_stage_failed ERROR:{e}"
        )
        return EXIT_SUBPROCESS_FAILED
    problems = qpf.verify_fixture_tree(plan.site_dir)
    if problems:
        print(
            f"RESULT:FAIL STEP:{qpf.STEP_QA_PUBLISH_FIXTURE} "
            f"DETAIL:fixture_verify_failed PROBLEMS:{'; '.join(problems)}"
        )
        return EXIT_SUBPROCESS_FAILED
    print(
        f"QA_DETAIL:fixture staged {len(written)} paths under {plan.site_dir}"
    )
    steps = (
        (
            f"{qpf.STEP_QA_PUBLISH_FIXTURE}-mkdir",
            ["docker", "exec", plan.container, "mkdir", "-p", plan.context_dest],
        ),
        (
            f"{qpf.STEP_QA_PUBLISH_FIXTURE}-deploy",
            ["docker", "cp", f"{plan.site_dir}/.", f"{plan.container}:{plan.context_dest}"],
        ),
    )
    deploy_label = f"{qpf.STEP_QA_PUBLISH_FIXTURE}-deploy"
    for step_label, argv in steps:
        rc, _log_path = _run_logged(
            step_label, argv, log_dir=log_dir, cwd=repo_root, dry_run=False
        )
        if rc != EXIT_OK:
            if step_label != deploy_label:
                return rc
            # ``docker cp`` of the staged tree failed: retry the same
            # bytes through a tar pipe before giving up (#7185, cf.
            # #7157 hot-deploy fallback).
            return _qa_publish_fixture_deploy_tar_fallback(
                plan, log_dir=log_dir, repo_root=repo_root)
    return EXIT_OK


def _qa_publish_fixture_deploy_tar_fallback(
    plan: argparse.Namespace,
    *,
    log_dir: Path,
    repo_root: Path,
) -> int:
    """Tar-pipe retry for a failed fixture-tree ``docker cp`` (#7185).

    Archives the staged tree in memory (stdlib :mod:`tarfile` — no host
    ``tar`` binary, so this stays cross-platform) and pipes it to
    ``docker exec -i <cell> tar -xf - -C <dest>``. Returns an exit code;
    every failure already printed its RESULT line.
    """
    import qa_publish_fixture as qpf

    try:
        tar_payload = qpf.stage_tar_bytes(plan.site_dir)
    except (OSError, ValueError) as e:
        print(
            f"RESULT:FAIL STEP:{qpf.STEP_QA_PUBLISH_FIXTURE}-deploy-tar-fallback "
            f"DETAIL:tar_archive_failed ERROR:{e}"
        )
        return EXIT_SUBPROCESS_FAILED
    label = f"{qpf.STEP_QA_PUBLISH_FIXTURE}-deploy-tar-fallback"
    log_file = _new_log_file(log_dir, label)
    LOG.info(
        "Running tar-pipe fallback: %s (%d bytes)",
        " ".join(qpf.tar_extract_argv(plan.container, plan.context_dest)),
        len(tar_payload),
    )
    with log_file.open("w", encoding="utf-8") as f:
        completed = subprocess.run(
            qpf.tar_extract_argv(plan.container, plan.context_dest),
            input=tar_payload,
            cwd=str(repo_root),
            shell=False,
            check=False,
            stdout=f,
            stderr=subprocess.STDOUT,
        )
    if completed.returncode != 0:
        print(
            f"RESULT:FAIL STEP:{label} LOG:{log_file} "
            f"DETAIL:docker_cp_and_tar_fallback_both_failed "
            f"The cell writable layer is likely corrupt "
            f"(daemon 'mkdirat ... file exists', #7157): recreate it with "
            f"'python docker/scripts/perc-devctl.py qa-down' then "
            f"'python docker/scripts/perc-devctl.py qa-up'."
        )
        return EXIT_SUBPROCESS_FAILED
    print(f"RESULT:OK STEP:{label} LOG:{log_file}")
    return EXIT_OK


def _qa_publish_fixture_http_verify(
    site_url: str, category_url: str, timeout: int
) -> List[str]:
    """Poll the category page, then assert the spec asset contract.

    Tomcat serves merged ROOT content immediately, but the poll absorbs
    restart races. Returns failure strings (empty when the site is good).
    """
    import time as _time

    import qa_publish_fixture as qpf

    deadline = _time.monotonic() + max(10, timeout)
    last_code = 0
    while _time.monotonic() < deadline:
        last_code = _curl_status(category_url, timeout=5.0)
        if last_code == 200:
            break
        _time.sleep(5)
    if last_code != 200:
        return [f"{category_url} :: HTTP {last_code}"]
    failures = []
    for url in qpf.expected_asset_urls(site_url):
        code = _curl_status(url, timeout=5.0)
        if code != 200:
            failures.append(f"{url} :: HTTP {code}")
    for url in qpf.removed_asset_urls(site_url):
        code = _curl_status(url, timeout=5.0)
        if code != 404:
            failures.append(f"{url} :: expected 404, got HTTP {code}")
    # mkd-code-review[llm.ollama-dev-coder]: adjudicated intentional (issue #6240) —
    # this loop already asserts `code != 200` (staged pages must serve HTTP 200);
    # the adjacent `!= 404` loop is the preexisting DynaTree-gone contract.
    for url in qpf.expected_widget_page_urls(site_url):
        code = _curl_status(url, timeout=5.0)
        if code != 200:
            failures.append(f"{url} :: HTTP {code}")
    return failures


def _qa_seed_widget_fixtures_plan(
    args: argparse.Namespace, repo_root: Path
) -> argparse.Namespace:
    """Resolve qa-seed-widget-fixtures settings from args (pure-ish).

    Host DTS base follows the fixture-plan port resolution
    (``DTS_HOST_PORT`` / ``DTS_PORT`` env, then the running cell's docker
    publish port, then the qa-up log, then the preferred freeport).
    The delivery password comes from ``--delivery-password`` (else the
    flow falls back to ``DTS_DELIVERY_PASSWORD`` env, else a fresh random
    value per seed) — it never reaches specs or logs, only the cell realm
    file.
    """
    import qa_seed_widget_fixtures as qswf

    if getattr(args, "dts_url", None):
        dts_base = str(args.dts_url).rstrip("/")
    else:
        dts_port, _port_source = resolve_qa_dts_health_host_port(repo_root)
        dts_base = qa_dts_base_url(dts_port)
    staging = (
        Path(args.staging_dir)
        if getattr(args, "staging_dir", None)
        else repo_root / "tmp" / "qa-seed-widget-fixtures"
    )
    container = getattr(args, "container", None) or qa_dts_container()
    return qswf.SeedPlan(
        container=container,
        install_root=str(getattr(args, "install_root", None) or QA_INSTALL_ROOT),
        https_port=int(getattr(args, "https_port", None) or 8443),
        delivery_user=str(getattr(args, "delivery_user", None) or qswf.DELIVERY_USER_DEFAULT),
        delivery_password=getattr(args, "delivery_password", None),
        membership_password=getattr(args, "membership_password", None),
        dts_http_base=dts_base,
        dts_https_base=resolve_qa_dts_https_base(repo_root, container),
        staging_dir=staging,
        auth_poll_total=float(getattr(args, "timeout_seconds", None) or 240),
    )


def cmd_qa_publish_fixture(
    args: argparse.Namespace, paths: tuple[Path, Path, Path]
) -> int:
    """Deploy the fixture published site into the in-cell DTS Tomcat.

    Slice 3 of spec 2402-qa-dts-publish (#6243): copies the publish-time
    ``web_resources`` tree from the running CMS cell, stages the fixture
    home + category pages beside it, and merges the tree into the DTS
    ``<install>/Deployment/Server/webapps/ROOT`` webapp where Tomcat's
    DefaultServlet serves it at the cell origin (site-root semantics —
    what a real publish emits). Prints the spec env-table contract
    (``PUBLISHED_SITE_URL`` / ``PUBLISHED_CATEGORY_URL``) pointing at the
    fixture, repointing the ``qa-up --with-dts`` placeholder at the real
    category page. Also stages + verifies one page per pinned US2 widget
    (``widgets/<WidgetName>.html`` for the #6240 matrix).
    """
    import qa_publish_fixture as qpf

    repo_root, _env_file, _compose_file = paths
    log_dir = _log_dir(repo_root)
    if bool(args.dry_run):
        plan = _qa_publish_fixture_plan(args, repo_root)
        print(
            "QA_DETAIL:qa-publish-fixture plan "
            f"pull {plan.cms_container}:{plan.cms_install}/{qpf.CMS_WEB_RESOURCES_DIR} "
            f"-> {plan.pull_dir} ; stage {plan.site_dir} ; "
            f"deploy -> {plan.container}:{plan.context_dest}"
        )
        qpf.print_published_contract(plan.site_url, plan.category_url)
        print(
            f"RESULT:OK STEP:{qpf.STEP_QA_PUBLISH_FIXTURE} "
            f"SITE:{plan.site_url} LOG:{_new_log_file(log_dir, qpf.STEP_QA_PUBLISH_FIXTURE)}"
        )
        return EXIT_OK

    plan = _qa_publish_fixture_plan(args, repo_root)
    if not _docker_container_present(plan.container):
        print(
            f"RESULT:FAIL STEP:{qpf.STEP_QA_PUBLISH_FIXTURE} "
            f"DETAIL:dts_container_missing MATCH:{plan.container}"
        )
        print(
            "QA_DETAIL:qa-publish-fixture requires the QA DTS cell; "
            "bring it up with qa-up --with-dts first (#6243)."
        )
        return EXIT_SUBPROCESS_FAILED

    rc = _qa_publish_fixture_deploy(plan, log_dir=log_dir, repo_root=repo_root)
    if rc != EXIT_OK:
        return rc
    failures = _qa_publish_fixture_http_verify(
        plan.site_url, plan.category_url, plan.timeout
    )
    if failures:
        print(
            f"RESULT:FAIL STEP:{qpf.STEP_QA_PUBLISH_FIXTURE} "
            f"DETAIL:fixture_http_verify_failed FAILURES:{'; '.join(failures)}"
        )
        return EXIT_SUBPROCESS_FAILED
    qpf.print_published_contract(plan.site_url, plan.category_url)
    print(
        f"RESULT:OK STEP:{qpf.STEP_QA_PUBLISH_FIXTURE} SITE:{plan.site_url} "
        f"CATEGORY:{plan.category_url}"
    )
    return EXIT_OK


def cmd_qa_seed_widget_fixtures(
    args: argparse.Namespace, paths: tuple[Path, Path, Path]
) -> int:
    """Seed the QA DTS cell's widget fixtures (slice 8, #6341).

    Provisions a known deliverymanager password into the cell's
    ``tomcat-users.xml``, PUTs the published feed fixture descriptor and
    POSTs the fixture index rows over container-local HTTPS, then
    verifies the feed serves the entries from the host. Prints the spec
    contract (``DTS_URL`` + the fixture feed URL) for Playwright.
    The password never reaches stdout, logs, or specs.
    """
    import qa_seed_widget_fixtures as qswf

    repo_root, _env_file, _compose_file = paths
    if bool(args.dry_run):
        plan = _qa_seed_widget_fixtures_plan(args, repo_root)
        print(f"QA_DETAIL:qa-seed-widget-fixtures plan {qswf.describe_plan(plan)}")
        print(f"QA_DETAIL:qa-seed-widget-fixtures interaction {qswf.describe_interaction_plan(plan)}")
        print(
            "QA_DETAIL:qa-seed-widget-fixtures opens the feed entries "
            "assertion: run the feed surface spec with DTS_URL against "
            "the seeded cell."
        )
        print(
            f"RESULT:OK STEP:{qswf.STEP_QA_SEED_WIDGET_FIXTURES} DRYRUN:1"
        )
        return EXIT_OK

    plan = _qa_seed_widget_fixtures_plan(args, repo_root)
    if not _docker_container_present(plan.container):
        print(
            f"RESULT:FAIL STEP:{qswf.STEP_QA_SEED_WIDGET_FIXTURES} "
            f"DETAIL:dts_container_missing MATCH:{plan.container}"
        )
        print(
            "QA_DETAIL:qa-seed-widget-fixtures requires the QA DTS cell; "
            "bring it up with qa-up --with-dts first (#6237)."
        )
        return EXIT_SUBPROCESS_FAILED

    # Resolve the delivery credential once for both flows: each flow
    # falls back to a fresh random value when the plan carries none, so
    # resolving twice would provision one password and seed with another
    # (#7420). Never printed — only the plan object holds it.
    plan.delivery_password = qswf.resolve_delivery_password(plan.delivery_password)
    result = qswf.run_seed_feed_flow(plan)
    if not result.ok:
        print(
            f"RESULT:FAIL STEP:{qswf.STEP_QA_SEED_WIDGET_FIXTURES} "
            f"DETAIL:{result.detail} ATTEMPTS:{result.attempts}"
        )
        return EXIT_SUBPROCESS_FAILED
    print(
        f"QA_DETAIL:seeded {qswf.FEED_SITE}/{qswf.FEED_NAME} "
        f"attempts={result.attempts} restarted_tomcat={result.restarted_tomcat}"
    )
    interaction = qswf.run_seed_interaction_flow(plan)
    if not interaction.ok:
        print(
            f"RESULT:FAIL STEP:{qswf.STEP_QA_SEED_WIDGET_FIXTURES} "
            f"DETAIL:{interaction.detail}"
        )
        return EXIT_SUBPROCESS_FAILED
    print(
        f"QA_DETAIL:seeded interaction {qswf.describe_interaction_plan(plan)}"
    )
    print(
        "QA_DETAIL:interaction assertion: DTS_URL=<banner> "
        "DTS_FIXTURE_USER=<member from the interaction plan line above> "
        # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #7420, precedent #6568/#6341) - key name plus redacted placeholder, no credential value.
        "DTS_FIXTURE_PASSWORD=<membership-password> "
        "npm run test:surface -- --path tests/dts-interaction-matrix.spec.js"
    )
    print(
        f"QA_DETAIL:feed entries assertion: DTS_URL=<banner> "
        f"npm run test:surface -- --path tests/published-widget-feed.spec.js"
    )
    print(
        f"RESULT:OK STEP:{qswf.STEP_QA_SEED_WIDGET_FIXTURES} FEED:{result.feed_url}"
    )
    return EXIT_OK


def cmd_qa_ldap_configure(args: argparse.Namespace, paths: tuple[Path, Path, Path]) -> int:
    """Point one QA CMS cell at the OpenLDAP sidecar (#9059).

    Companion to ``qa-up --with-openldap`` (#9026): the sidecar leg
    proves the directory server, but the CMS cell still answers
    directory status DISABLED until its server config names a
    directory set. This command suffix-scopes the CMS cell and the
    sidecar names (``--cell-suffix`` / ``PERC_QA_CELL_SUFFIX``, #6704),
    upserts the DirectoryServices + secured-sections LDAP wiring via
    :mod:`qa_ldap_cms_config`, restarts Jetty in-cell detached, and
    prints the ``QA_LDAP_CMS_CONFIGURED=1`` banner token the live
    Playwright spec gates on. Callers run ``qa-health`` afterwards.
    """
    import qa_ldap_cms_config as qlc

    cell_suffix = resolve_cell_suffix(getattr(args, "cell_suffix", None))
    cms_container = getattr(args, "container", None) or qa_cms_container(
        cell_suffix
    )
    ldap_container = getattr(args, "ldap_container", None) or qa_openldap_container(
        cell_suffix
    )
    config_path = qlc.server_config_container_path()
    backup_path = qlc.backup_container_path(config_path)
    if getattr(args, "dry_run", False):
        print(
            "QA_DETAIL:qa-ldap-configure dry-run plan "
            f"cms={cms_container} ldap={ldap_container} "
            f"config={config_path} backup={backup_path} "
            f"restart_jetty={not bool(getattr(args, 'no_restart_jetty', False))}"
        )
        for line in qlc.banner_lines(
            cms_container=cms_container,
            ldap_container=ldap_container,
            config_path=config_path,
            backup_path=backup_path,
        ):
            print(line)
        print("RESULT:OK STEP:qa-ldap-configure")
        return EXIT_OK
    rc, detail = qlc.apply_ldap_cms_config(
        cms_container=cms_container,
        ldap_container=ldap_container,
        restart_jetty=not bool(getattr(args, "no_restart_jetty", False)),
    )
    if rc != EXIT_OK:
        print(
            "RESULT:FAIL STEP:qa-ldap-configure "
            f"DETAIL:{detail}"
        )
        return EXIT_SUBPROCESS_FAILED
    print("RESULT:OK STEP:qa-ldap-configure")
    return EXIT_OK


# ---------------------------------------------------------------------------
# Dispatch
# ---------------------------------------------------------------------------


_DISPATCH = {
    "install": cmd_install,
    "up": cmd_up,
    "down": cmd_down,
    "status": cmd_status,
    "verify": cmd_verify,
    "it-verify": cmd_it_verify,
    "deploy-jar": cmd_deploy_jar,
    "verify-fix": cmd_verify_fix,
    "logs-path": cmd_logs_path,
    "inspect-install": cmd_inspect_install,
    "show-generated-passwords": cmd_show_generated_passwords,
    "qa-up": cmd_qa_up,
    "qa-ldap-configure": cmd_qa_ldap_configure,
    "qa-health": cmd_qa_health,
    "qa-down": cmd_qa_down,
    "qa-service-lifecycle": cmd_qa_service_lifecycle,
    "qa-publish-fixture": cmd_qa_publish_fixture,
    "qa-seed-widget-fixtures": cmd_qa_seed_widget_fixtures,
    "qa-preflight": cmd_qa_preflight,
    "qa-rebuild-chain": cmd_qa_rebuild_chain,
    "qa-deploy-webui": cmd_qa_deploy_webui,
    "qa-deploy-war-jars": cmd_qa_deploy_war_jars,
}


def main(argv: Optional[Iterable[str]] = None) -> int:
    parser = _build_arg_parser()
    args = parser.parse_args(list(argv) if argv is not None else None)
    paths = _resolve_paths(args)
    handler = _DISPATCH.get(args.command)
    if handler is None:
        LOG.error("ERROR: unknown subcommand: %s", args.command)
        return EXIT_INVOCATION
    return handler(args, paths)


if __name__ == "__main__":
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
    )
    sys.exit(main())
