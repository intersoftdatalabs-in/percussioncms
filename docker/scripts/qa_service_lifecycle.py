#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""QA service-lifecycle harness (GH-7324): container install testing via systemd.

The QA matrix cell historically installed CMS/DTS and launched the product
directly (``StartJetty.sh`` / ``TomcatStartup.sh``). This harness instead:

1. Boots a systemd-as-PID-1 matrix cell (``docker/matrix/Dockerfile.systemd``,
   unprivileged with a private cgroup namespace and ``SYS_ADMIN`` —
   in-container systemd only, never the host's).
2. Runs the silent installer inside the cell via the normal install path
   (``cell-entrypoint.py --no-start``).
3. Installs the native service units via the shipped installer scripts
   (``install-jetty-service.sh`` / ``DTSProductionService.sh`` ``install
   --systemd`` — the dual-ship path from GH-962 / #1988).
4. Drives the test instance lifecycle with real ``systemctl
   start/stop/restart/status`` + ``journalctl -u`` assertions. After
   every start/restart the readiness probe pairs the serving check
   with the ``rhythmyx_ready`` server.log context-failure assessment
   (GH-7332: a 200 from the login JSP alone never passes).
5. Uninstalls the units and asserts no leftover units/links remain, then
   removes the cell container.

Host-systemd independence is structural: every service-manager invocation
is ``docker exec <cell> ...``. ``validate_container_name`` refuses any
target outside the ``perc-matrix-*-systemd`` test-cell namespace, so the
harness cannot touch host ``/etc`` no matter the flags passed. Hosts whose
default AppArmor profile denies the ENTRYPOINT cgroup remount fail closed
at ``wait-systemd``; such hosts may opt into the tailored profile at
``docker/matrix/apparmor/perc-systemd-cell`` via ``apparmor_profile``
(never ``unconfined``, never ``--privileged``).

Live run (foreground, in-cell evidence)::

    python docker/scripts/perc-devctl.py qa-service-lifecycle --product cms
"""

from __future__ import annotations

import re
import shlex
import subprocess
import time
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from typing import Callable, Dict, List, Optional, Sequence, Tuple

from rhythmyx_ready import (  # noqa: E402 — same scripts dir (perc-devctl sys.path)
    assess_rhythmyx_ready,
    container_server_log_path,
)

STEP_QA_SERVICE_LIFECYCLE = "qa-service-lifecycle"

SYSTEMD_IMAGE = "percussion-matrix-systemd-cell:local"
BASE_MATRIX_IMAGE = "percussion-matrix-cell:local"

PRODUCTS = ("cms", "dts")

CMS_UNIT = "PercussionCMS"
DTS_UNIT = "PercussionProductionDTS"

CMS_INSTALL_ROOT = "/opt/Percussion"
CMS_SERVICE_SCRIPT = "/opt/Percussion/jetty/service/install-jetty-service.sh"
DTS_SERVICE_SCRIPT = "/opt/Percussion/Deployment/Server/DTSProductionService.sh"

# GH-1989 soak checklist: shipped layout artifacts the installed tree must carry
# before the installer can offer the dual-ship service paths. Relative to the
# install root; container-internal POSIX paths (QA cell is Linux-only).
CMS_LAYOUT_FILES = (
    "jetty/service/install-jetty-service.sh",
    "jetty/service/percussion-cms.service.in",
    "jetty/service/README-systemd.md",
)
DTS_LAYOUT_FILES = (
    "Deployment/Server/DTSProductionService.sh",
    "Deployment/Server/dts-tomcat.service.in",
)
# Installed unit contract: TimeoutStartSec=1800 (30 minutes) must survive into
# the rendered systemd unit; systemd's default start timeout is 90s.
EXPECTED_START_TIMEOUT_SECONDS = 1800
# Controlled slow-start fixture (GH-1989): delay longer than systemd's 90s
# default, far shorter than the 1800s product timeout.
DEFAULT_SLOW_START_DELAY_SECONDS = 95
SLOW_START_UNIT = "perc-slow-start-check"
SLOW_START_SCRIPT = "/run/perc-slow-start-check.sh"
SLOW_START_PID = "/run/perc-slow-start-check.pid"

# mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7324,
# same as #6570) — container-internal absolute Linux paths (the QA cell image
# is Linux-only); host-side joins use Path.resolve, never string concat.
CELL_ENTRYPOINT = "/usr/local/bin/cell-entrypoint.py"
CELL_INSTALLER_JAR = "/installer/installer.jar"

# In-container listen ports (same as matrix cells; no host publish needed —
# all assertions run in-container via docker exec).
CONTAINER_PORTS = {"cms": 9992, "dts": 9980}
# In-container readiness paths (mirror matrix-install-smoke probe paths).
READINESS_PATHS = {"cms": "/Rhythmyx/login", "dts": "/"}

# Bytes of the CMS server.log tail scanned for context-failure markers
# after each serving probe (GH-7332). Bounded so the evidence step stays
# small; a fresh start logs its Spring context outcome at the tail.
SERVER_LOG_TAIL_BYTES = 65536

# Host-side AppArmor profile name suggested for hosts whose default
# Docker profile denies the ENTRYPOINT cgroup remount (GH-7332). Selected
# only via the opt-in ``apparmor_profile`` parameter — never by default.
# ``unconfined`` is refused (no privileged fallbacks).
SUGGESTED_APPARMOR_PROFILE = "perc-systemd-cell"

# systemctl verbs the harness drives (lifecycle + state assertions).
LIFECYCLE_VERBS = ("start", "stop", "restart", "status")
SYSTEMCTL_VERBS = LIFECYCLE_VERBS + (
    "enable", "is-active", "is-enabled", "daemon-reload"
)

# Registration artifacts the installer scripts may write; all must be gone
# after uninstall (GH-7324 teardown acceptance; GH-1989 adds run dirs and the
# SysV rc?.d links covered separately by rc_boot_link_check_exec_argv).
_UNIT_PATH_TEMPLATES = (
    "/etc/systemd/system/{unit}.service",
    "/etc/systemd/system/multi-user.target.wants/{unit}.service",
    "/etc/init.d/{unit}",
    "/etc/default/{unit}",
    # mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #1989,
    # same as #7324/#6570) — container-internal Linux cell paths; host joins use PurePosixPath.
    "/var/run/rxjetty/{unit}",
    # mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #1989,
    # same as #7324/#6570) — container-internal Linux cell paths; host joins use PurePosixPath.
    "/var/run/PercussionProductionService/{unit}",
)


class LifecycleError(RuntimeError):
    """A lifecycle step failed (command rc, unexpected unit state, leftovers)."""


def unit_for(product: str) -> str:
    """Service unit name owned by the harness for ``product``."""
    if product == "cms":
        return CMS_UNIT
    if product == "dts":
        return DTS_UNIT
    raise ValueError(f"Unknown product: {product}")


def readiness_url(product: str) -> str:
    """In-container readiness URL for ``product`` (localhost inside the cell)."""
    return f"http://localhost:{CONTAINER_PORTS[product]}{READINESS_PATHS[product]}"


def systemd_container_name(product: str, cell_suffix: Optional[str] = None) -> str:
    """Test-cell container name for the systemd lifecycle run.

    ``cell_suffix`` is the already-sanitized shard suffix (same contract as
    perc-devctl ``--cell-suffix``); ``None``/empty keeps the legacy fixed name.
    """
    base = f"perc-matrix-{product}-systemd"
    suffix = (cell_suffix or "").strip()
    return f"{base}-{suffix}" if suffix else base


def validate_container_name(container: str) -> str:
    """Refuse any docker-exec target outside the systemd test-cell namespace.

    Structural guard for the no-host-systemd acceptance: the harness only
    ever touches ``perc-matrix-*-systemd*`` containers, never the host.
    """
    if not container or not container.startswith("perc-matrix-"):
        raise LifecycleError(
            f"Refusing docker-exec target outside the QA cell namespace: {container!r}"
        )
    if "systemd" not in container:
        raise LifecycleError(
            f"Refusing non-systemd cell target for service-lifecycle run: {container!r}"
        )
    return container


def assert_safe_cell_argv(argv: Sequence[str]) -> List[str]:
    """Fail closed unless ``argv`` is a safe unprivileged cell invocation.

    Container-safety hard gate (2026-11-26 host VT takeover): the harness
    must never boot a cell with ``--privileged``, a shared/host cgroup
    or pid namespace, host ``/sys/fs/cgroup`` or ``/dev`` binds, or
    ``--device`` passthrough, and must never hand-roll a
    ``/sbin/init``/``systemd`` PID-1 ``docker run`` outside this builder.
    ``--security-opt apparmor=unconfined`` is likewise refused (GH-7332:
    no privileged fallbacks — a tailored profile must be named explicitly).
    Raises :class:`LifecycleError` on any violation; returns the argv as
    a list otherwise. A private cgroup namespace is required so the
    in-container systemd cannot touch host cgroups or host VTs.
    """
    args = [str(a) for a in argv]
    joined = " ".join(args)
    banned = [
        "--privileged",
        "--cgroupns=host",
        "--cgroupns=shared",
        "--pid=host",
        "--device",
        "/sys/fs/cgroup:/sys/fs/cgroup",
        "-v /dev",
        "--volume /dev",
        "apparmor=unconfined",
        "chvt",
        "openvt",
    ]
    for token in banned:
        if token in args or token in joined:
            raise LifecycleError(
                f"Refusing unsafe cell argv (banned {token!r}): {joined[:300]}"
            )
    if "--cgroupns=private" not in args:
        raise LifecycleError(
            "Refusing cell argv without --cgroupns=private: "
            f"{joined[:300]}"
        )
    return args


def _is_safe_profile_name(profile: str) -> bool:
    """True when ``profile`` is blank (no opt-in) or a safe AppArmor name.

    Only simple host-loaded profile names are accepted (letters,
    digits, ``-_.``) — no paths, no whitespace, and never
    ``unconfined`` (GH-7332: no privileged fallbacks).
    """
    if not profile:
        return True
    if profile != profile.strip():
        return False
    if profile == "unconfined":
        return False
    return all(ch.isalnum() or ch in "-_." for ch in profile)


def _apparmor_security_opt(profile: str) -> List[str]:
    """``--security-opt`` fragment for an opted-in AppArmor profile.

    Empty when no profile was selected (host default applies); the
    caller validates the name via :func:`_is_safe_profile_name` first.
    """
    if not profile:
        return []
    return ["--security-opt", f"apparmor={profile}"]


def docker_build_base_argv(repo_root: Path) -> List[str]:
    """Build argv for the stock matrix cell image (mirrors matrix-install-smoke)."""
    root = Path(repo_root)
    return [
        "docker",
        "build",
        "-t",
        BASE_MATRIX_IMAGE,
        "-f",
        str(root / "docker" / "matrix" / "Dockerfile"),
        str(root / "docker"),
    ]


def docker_build_systemd_argv(repo_root: Path) -> List[str]:
    """Build argv for the systemd-enabled cell image."""
    root = Path(repo_root)
    return [
        "docker",
        "build",
        "-t",
        SYSTEMD_IMAGE,
        "-f",
        str(root / "docker" / "matrix" / "Dockerfile.systemd"),
        str(root / "docker"),
    ]


def docker_run_systemd_argv(
    *,
    image: str,
    container_name: str,
    installer_jar_host: Path,
    product: str,
    network: Optional[str] = None,
    db_type: str = "h2",
    db_meta: Optional[Dict[str, str]] = None,
    apparmor_profile: Optional[str] = None,
) -> List[str]:
    """``docker run`` argv for a systemd PID-1 test cell (pure).

    Unprivileged + private cgroup namespace + SYS_ADMIN + tmpfs /run are
    required so the in-container systemd can manage units without exposing
    host ``/dev/tty*`` or host cgroups. No host ports are published:
    every assertion runs in-container via ``docker exec``. No host
    systemd is involved at any step. ``network`` is omitted when unset
    (default bridge); pass the matrix network for external-DB runs.

    ``apparmor_profile`` (GH-7332) names a host-loaded AppArmor profile
    selected via ``--security-opt`` for Docker hosts whose default
    profile denies the ENTRYPOINT cgroup remount (fail closed via
    wait-systemd otherwise). ``None``/blank keeps the host default.
    ``unconfined`` is refused — no privileged fallbacks.
    """
    validate_container_name(container_name)
    meta = dict(db_meta or {})
    profile = (apparmor_profile or "").strip()
    if profile == "unconfined" or not _is_safe_profile_name(profile):
        raise LifecycleError(
            f"Refusing unsafe apparmor profile: {apparmor_profile!r}"
        )
    argv = [
        "docker",
        "run",
        "-d",
        "--name",
        container_name,
    ]
    if network:
        argv.extend(["--network", network])
    argv.extend([
        "--cgroupns=private",
        "--cap-add=SYS_ADMIN",
    ])
    argv.extend(_apparmor_security_opt(profile))
    argv.extend([
        "--tmpfs",
        "/run",
        "--tmpfs",
        "/run/lock",
        "--tmpfs",
        "/tmp",
        "-v",
        f"{Path(installer_jar_host).resolve()}:/installer/installer.jar:ro",
        "-e",
        f"PRODUCT={product}",
        "-e",
        "INSTALLER_JAR=/installer/installer.jar",
        "-e",
        f"INSTALL_ROOT={CMS_INSTALL_ROOT}",
        "-e",
        f"DB_TYPE={db_type}",
    ])
    if db_type not in ("h2", "derby"):
        for key, flag in (
            ("container_host", "DB_HOST"),
            ("port", "DB_PORT"),
            ("name", "DB_NAME"),
            ("user", "DB_USER"),
            ("password", "DB_PASSWORD"),
        ):
            value = (meta.get(key) or "").strip()
            if value:
                argv.extend(["-e", f"{flag}={value}"])
        schema = (meta.get("schema") or "").strip()
        if schema:
            argv.extend(["-e", f"DB_SCHEMA={schema}"])
    argv.append(image)
    return assert_safe_cell_argv(argv)


def wait_systemd_exec_argv(container: str, timeout: int = 120) -> List[str]:
    """``docker exec`` argv blocking until in-container systemd is running.

    ``is-system-running --wait`` returns once the boot completes (running
    or degraded); the runner applies the wall-clock timeout.
    """
    validate_container_name(container)
    return ["docker", "exec", container, "systemctl", "is-system-running", "--wait"]


def install_exec_argv(
    container: str,
    *,
    product: str,
    install_root: str = CMS_INSTALL_ROOT,
    installer_jar: str = CELL_INSTALLER_JAR,
    db_type: str = "h2",
    demo_sites: bool = True,
) -> List[str]:
    """``docker exec`` argv running the silent installer WITHOUT direct start.

    Routes through ``cell-entrypoint.py --no-start`` (GH-7324) so the
    install itself follows the normal matrix-cell path while lifecycle
    stays with the service manager. Secrets stay inside the cell env;
    no ``--db.password`` argv is built here.
    """
    validate_container_name(container)
    argv = [
        "docker",
        "exec",
        container,
        "python3",
        CELL_ENTRYPOINT,
        "--product",
        product,
        "--installer-jar",
        installer_jar,
        "--install-root",
        install_root,
        "--db-type",
        db_type,
    ]
    argv.append("--demo-sites" if demo_sites else "--no-demo-sites")
    argv.extend(["--no-start", "--no-keep-alive"])
    return argv


def service_script_for(product: str) -> str:
    """In-container installer service script for ``product``."""
    if product == "cms":
        return CMS_SERVICE_SCRIPT
    if product == "dts":
        return DTS_SERVICE_SCRIPT
    raise ValueError(f"Unknown product: {product}")


def service_install_exec_argv(container: str, *, product: str, unit: str) -> List[str]:
    """``docker exec`` argv installing the native unit via the normal path.

    The CMS script prompts for the service user id on stdin — the runner
    feeds ``root\\n`` (in-container root, consistent with matrix cells).
    """
    validate_container_name(container)
    return [
        "docker",
        "exec",
        "-i",
        container,
        "bash",
        service_script_for(product),
        unit,
        "install",
        "--systemd",
    ]


def layout_required_paths(
    product: str, install_root: str = CMS_INSTALL_ROOT
) -> List[str]:
    """Container-internal artifacts expected after install (GH-1989 layout)."""
    if product == "cms":
        files = CMS_LAYOUT_FILES
    elif product == "dts":
        files = DTS_LAYOUT_FILES
    else:
        raise ValueError(f"Unknown product: {product}")
    root = PurePosixPath(install_root)
    return [str(root / rel) for rel in files]


def layout_check_exec_argv(
    container: str,
    *,
    product: str,
    install_root: str = CMS_INSTALL_ROOT,
) -> List[str]:
    """``docker exec`` argv asserting the shipped service layout exists."""
    validate_container_name(container)
    checks = " && ".join(
        f"test -f {shlex.quote(path)}"
        for path in layout_required_paths(product, install_root)
    )
    return ["docker", "exec", container, "bash", "-lc", checks]


def service_initd_flag_exec_argv(
    container: str, *, product: str, unit: str
) -> List[str]:
    """``docker exec`` argv running the removed ``--initd`` flag (GH-1976).

    The installer must reject it (systemd-only); callers assert failure.
    """
    validate_container_name(container)
    return [
        "docker",
        "exec",
        "-i",
        container,
        "bash",
        service_script_for(product),
        unit,
        "install",
        "--initd",
    ]


def _rc_boot_link_glob_patterns(unit: str) -> List[str]:
    """SysV rc?.d startup links that an init.d install/removal can create."""
    return [
        f"/etc/rc*.d/[SK][0-9][0-9]{unit}",
        f"/etc/rc.d/rc*.d/[SK][0-9][0-9]{unit}",
    ]


def rc_boot_link_check_exec_argv(container: str, unit: str) -> List[str]:
    """Assert SysV rc links exist after a ``--initd`` install.

    Uses ``compgen -G`` so any update-rc.d / chkconfig priority suffix is
    matched, not just the script's ``S99`` fallback.
    """
    validate_container_name(container)
    patterns = _rc_boot_link_glob_patterns(unit)
    script = " || ".join(
        f"compgen -G {shlex.quote(pat)} >/dev/null" for pat in patterns
    )
    return ["docker", "exec", container, "bash", "-lc", script]


def systemd_sysv_sync_check_exec_argv(container: str, unit: str) -> List[str]:
    """Assert Debian/Ubuntu ``systemctl enable`` synced SysV rc links (GH-8224).

    Option 1 contract: the systemd path keeps ``/etc/init.d/<unit>`` as the
    ``ExecStart``/``ExecStop`` helper. On Debian/Ubuntu, ``systemctl enable``
    sees that helper and invokes ``systemd-sysv-install enable <unit>``,
    creating classic SysV rc?.d boot links alongside the native
    ``multi-user.target.wants`` enablement symlink. The QA systemd cell is
    Ubuntu, so assert the documented sync (and the native link) rather than
    let dual-registration drift silently.
    """
    validate_container_name(container)
    wants_link = f"/etc/systemd/system/multi-user.target.wants/{unit}.service"
    patterns = _rc_boot_link_glob_patterns(unit)
    rc_present = " || ".join(
        f"compgen -G {shlex.quote(pat)} >/dev/null" for pat in patterns
    )
    # Group the `||` list: `&&` and `||` have equal precedence in bash and
    # associate left-to-right, so `A && B || C` would pass when A fails but C
    # succeeds. The `{ ...; }` keeps native-link and rc-link both required.
    checks = (
        f"test -L {shlex.quote(wants_link)} && {{ {rc_present}; }}"
    )
    return ["docker", "exec", container, "bash", "-lc", checks]


def initd_only_layout_check_exec_argv(container: str, unit: str) -> List[str]:
    """Assert the seeded legacy init.d-only layout (no native unit conflict).

    GH-1976: used to assert the seeded legacy layout before migration
    install (helper + default file present, no systemd unit/link).
    """
    validate_container_name(container)
    initd = f"/etc/init.d/{unit}"
    default = f"/etc/default/{unit}"
    unit_file = f"/etc/systemd/system/{unit}.service"
    wants_link = f"/etc/systemd/system/multi-user.target.wants/{unit}.service"
    checks = " && ".join(
        [
            f"test -f {shlex.quote(initd)}",
            f"test -f {shlex.quote(default)}",
            f"test ! -e {shlex.quote(unit_file)} -a ! -L {shlex.quote(unit_file)}",
            f"test ! -e {shlex.quote(wants_link)} -a ! -L {shlex.quote(wants_link)}",
        ]
    )
    return ["docker", "exec", container, "bash", "-lc", checks]


def _legacy_pid_file(product: str, unit: str) -> str:
    """PID-file path the legacy seed/installer uses for ``unit``."""
    if product == "cms":
        return f"/var/run/rxjetty/{unit}/rxjetty.pid"
    if "Staging" in unit:
        parent = "PercussionStagingService"
    else:
        parent = "PercussionProductionService"
    return f"/var/run/{parent}/{unit}/{unit}.pid"


def _legacy_seed_script(product: str, unit: str, *, running: bool) -> str:
    """Legacy init.d-only layout script (helper + defaults + SysV links).

    The seed helpers mimic the real legacy helpers closely enough that the
    migration stop logic is exercised as on a real host: the CMS helper is
    PID-file based like ``rxjetty.sh`` (``status`` prints "Jetty running"
    only for a live PID), and the DTS helper is catalina-shaped (no
    ``status`` subcommand; usage text mentions "running", ``stop`` kills
    the ``CATALINA_PID`` process). With ``running`` a ``sleep`` process is
    left alive as the legacy service process, its PID recorded both in the
    PID file and in ``/tmp/<unit>-legacy.pid`` for the dead-check step.
    """
    pid_file = _legacy_pid_file(product, unit)
    if product == "cms":
        marker = "jetty legacy start helper seed (GH-1976 migration soak)"
        helper_body = (
            f'pid_file="{pid_file}"\n'
            'case "$1" in\n'
            "    status)\n"
            '        pid=$(cat "$pid_file" 2>/dev/null)\n'
            '        if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then\n'
            '            echo "Jetty running pid=$pid"; exit 0\n'
            "        fi\n"
            '        echo "Jetty not running"; exit 3 ;;\n'
            "    stop)\n"
            '        pid=$(cat "$pid_file" 2>/dev/null)\n'
            '        [ -n "$pid" ] && kill "$pid" 2>/dev/null\n'
            '        rm -f "$pid_file"\n'
            "        exit 0 ;;\n"
            "    *) exit 0 ;;\n"
            "esac\n"
        )
        default_content = (
            f"JETTY_BASE={CMS_INSTALL_ROOT}/jetty/base\n"
            f"JETTY_PID={pid_file}"
        )
    elif product == "dts":
        marker = "catalina legacy start helper seed (GH-1976 migration soak)"
        helper_body = (
            'case "$1" in\n'
            "    stop)\n"
            '        if [ -n "${CATALINA_PID:-}" ] && [ -f "$CATALINA_PID" ]; then\n'
            '            kill "$(cat "$CATALINA_PID")" 2>/dev/null\n'
            "        fi\n"
            "        exit 0 ;;\n"
            "    *)\n"
            '        echo "Usage: catalina.sh ( commands ... )" >&2\n'
            '        echo "commands:" >&2\n'
            '        echo "  run             Start Catalina in the current window" >&2\n'
            '        echo "  start           Start Catalina in a separate window" >&2\n'
            '        echo "  stop            Stop Catalina (waiting for the process to end) - if still running" >&2\n'
            '        echo "  version         What version of tomcat are you running?" >&2\n'
            "        exit 1 ;;\n"
            "esac\n"
        )
        default_content = (
            f"CATALINA_HOME={CMS_INSTALL_ROOT}/Deployment/Server\n"
            f"CATALINA_PID={pid_file}"
        )
    else:
        raise ValueError(f"Unknown product: {product}")
    helper = f"/etc/init.d/{unit}"
    script = (
        "mkdir -p /etc/init.d /etc/default /etc/rc2.d /etc/rc0.d\n"
        f"cat > {shlex.quote(helper)} <<'EOF'\n"
        "#!/bin/bash\n"
        f"# {marker}\n"
        f"{helper_body}"
        "EOF\n"
        f"chmod 755 {shlex.quote(helper)}\n"
        f"printf '%s\\n' {shlex.quote(default_content)} > /etc/default/{unit}\n"
        f"ln -sfn ../init.d/{unit} /etc/rc2.d/S99{unit}\n"
        f"ln -sfn ../init.d/{unit} /etc/rc0.d/K99{unit}\n"
    )
    if running:
        pid_dir = pid_file.rsplit("/", 1)[0]
        script += (
            f"mkdir -p {shlex.quote(pid_dir)}\n"
            "nohup sleep 600 >/dev/null 2>&1 &\n"
            f"echo $! > {shlex.quote(pid_file)}\n"
            f"cp {shlex.quote(pid_file)} /tmp/{unit}-legacy.pid\n"
        )
    return script


def legacy_seed_exec_argv(
    container: str, *, product: str, unit: str
) -> List[str]:
    """Seed a legacy init.d-only layout in the container (GH-1976).

    Writes a realistic legacy start helper (CMS marker ``jetty`` / DTS
    marker ``catalina``) plus a default file and SysV rc links, with no
    native systemd unit — the shape the pre-GH-1976 ``--initd`` install
    produced. The next plain installer ``install`` must migrate it.
    """
    validate_container_name(container)
    script = _legacy_seed_script(product, unit, running=False)
    return ["docker", "exec", container, "bash", "-lc", script]


def legacy_running_seed_exec_argv(
    container: str, *, product: str, unit: str
) -> List[str]:
    """Seed a legacy init.d-only layout with a live service process.

    Same layout as :func:`legacy_seed_exec_argv`, plus a ``sleep`` process
    recorded in the PID file: migration must stop it (not delete files
    under a running JVM/Tomcat). The PID is also copied to
    ``/tmp/<unit>-legacy.pid`` so a later step can assert it is dead even
    though migration removes the PID file itself.
    """
    validate_container_name(container)
    script = _legacy_seed_script(product, unit, running=True)
    return ["docker", "exec", container, "bash", "-lc", script]


def legacy_pid_dead_check_exec_argv(container: str, *, unit: str) -> List[str]:
    """Assert the seeded legacy process (``/tmp/<unit>-legacy.pid``) is dead.

    Passes when the PID is gone or a not-yet-reaped zombie (``/proc``
    state ``Z``): kill -0 alone would race the parent's wait().
    """
    validate_container_name(container)
    script = (
        f"test -f /tmp/{unit}-legacy.pid && "
        f"pid=$(cat /tmp/{unit}-legacy.pid) && "
        "state=$(awk '{print $3}' \"/proc/$pid/stat\" 2>/dev/null || true) && "
        "{ [ -z \"$state\" ] || [ \"$state\" = \"Z\" ]; } # legacy-pid-dead-check"
    )
    return ["docker", "exec", container, "bash", "-lc", script]


def systemd_unit_file_check_exec_argv(container: str, unit: str) -> List[str]:
    """Assert the native systemd unit file is present after install."""
    validate_container_name(container)
    path = f"/etc/systemd/system/{unit}.service"
    return ["docker", "exec", container, "bash", "-lc",
            f"test -f {shlex.quote(path)}"]


def systemctl_show_timeout_exec_argv(container: str, unit: str) -> List[str]:
    """``docker exec`` argv reading the rendered unit's TimeoutStartUSec."""
    validate_container_name(container)
    name = unit if unit.endswith(".service") else f"{unit}.service"
    return [
        "docker",
        "exec",
        container,
        "systemctl",
        "show",
        "-p",
        "TimeoutStartUSec",
        "--value",
        name,
    ]


_DURATION_UNIT_SECONDS = {
    "us": 1e-6,
    "usec": 1e-6,
    "ms": 1e-3,
    "msec": 1e-3,
    "s": 1.0,
    "sec": 1.0,
    "second": 1.0,
    "seconds": 1.0,
    "min": 60.0,
    "minute": 60.0,
    "minutes": 60.0,
    "h": 3600.0,
    "hr": 3600.0,
    "hour": 3600.0,
    "hours": 3600.0,
}
_DURATION_TOKEN_RE = re.compile(
    r"\s*(\d+(?:\.\d+)?)\s*"
    r"(us|usec|ms|msec|s|sec|seconds?|minutes?|min|hours?|hr|h)?\s*",
    re.IGNORECASE,
)


def parse_timeout_start_seconds(output: str) -> float:
    """Parse ``systemctl show -p TimeoutStartUSec`` output to seconds.

    Accepts human timespans (``30min``, ``1800s``, ``1h 30min``) and bare
    microsecond integers (older systemd prints usec). Raises ``ValueError``
    on empty, ``infinity``, or unparseable output — never assume a timeout.
    """
    text = (output or "").strip()
    if not text or "infinity" in text.lower():
        raise ValueError(f"Unparseable TimeoutStartUSec: {output!r}")
    if re.fullmatch(r"\d+", text):
        return int(text) / 1_000_000.0
    total = 0.0
    pos = 0
    tokens = 0
    while pos < len(text):
        match = _DURATION_TOKEN_RE.match(text, pos)
        if not match:
            raise ValueError(f"Unparseable TimeoutStartUSec: {output!r}")
        value = float(match.group(1))
        unit = (match.group(2) or "s").lower()
        total += value * _DURATION_UNIT_SECONDS[unit]
        pos = match.end()
        tokens += 1
        while pos < len(text) and text[pos].isspace():
            pos += 1
    if tokens == 0:
        raise ValueError(f"Unparseable TimeoutStartUSec: {output!r}")
    return total


def slow_start_fixture_write_exec_argv(
    container: str, *, delay_seconds: int
) -> List[str]:
    """Write the controlled slow-start forking fixture script (GH-1989).

    The fixture sleeps ``delay_seconds`` (default 95s — past systemd's 90s
    default start timeout), then forks a background process and writes the
    PID file so a ``Type=forking`` unit completes start after the delay.
    """
    validate_container_name(container)
    if delay_seconds < 1:
        raise ValueError("delay_seconds must be positive")
    script = (
        "#!/bin/sh\n"
        f"sleep {int(delay_seconds)}\n"
        "sleep 300 &\n"
        f"echo $! > {SLOW_START_PID}\n"
        "exit 0\n"
    )
    command = (
        f"printf '%s' {shlex.quote(script)} > {shlex.quote(SLOW_START_SCRIPT)} "
        f"&& chmod 755 {shlex.quote(SLOW_START_SCRIPT)}"
    )
    return ["docker", "exec", container, "bash", "-lc", command]


def slow_start_run_exec_argv(
    container: str, *, timeout_seconds: int, delay_seconds: int
) -> List[str]:
    """Start the transient slow-start fixture and report elapsed seconds.

    Mirrors the installed unit's timeout (``timeout_seconds``) so a unit
    template regression to a short timeout fails here as it would in prod.
    """
    validate_container_name(container)
    if timeout_seconds < 1:
        raise ValueError("timeout_seconds must be positive")
    if delay_seconds < 0:
        raise ValueError("delay_seconds must be non-negative")
    run = (
        f"start=$(date +%s); "
        f"systemd-run --unit={SLOW_START_UNIT} --collect "
        f"--property=Type=forking "
        f"--property=TimeoutStartSec={int(timeout_seconds)} "
        f"--property=PIDFile={SLOW_START_PID} "
        f"--property=TimeoutStopSec=15 "
        f"/bin/sh {shlex.quote(SLOW_START_SCRIPT)}; "
        "rc=$?; end=$(date +%s); "
        "echo slow-start-elapsed=$((end-start)); exit $rc"
    )
    return ["docker", "exec", container, "bash", "-lc", run]


def slow_start_cleanup_exec_argv(container: str) -> List[str]:
    """Stop the slow-start fixture and remove its runtime files."""
    validate_container_name(container)
    command = (
        f"systemctl stop {SLOW_START_UNIT}.service 2>/dev/null || true; "
        "systemctl reset-failed "
        f"{SLOW_START_UNIT}.service 2>/dev/null || true; "
        f"rm -f {shlex.quote(SLOW_START_SCRIPT)} {shlex.quote(SLOW_START_PID)}"
    )
    return ["docker", "exec", container, "bash", "-lc", command]


def systemctl_exec_argv(container: str, verb: str, unit: Optional[str] = None) -> List[str]:
    """``docker exec`` argv for one in-cell ``systemctl`` invocation."""
    validate_container_name(container)
    if verb not in SYSTEMCTL_VERBS:
        raise ValueError(f"Unsupported systemctl verb: {verb}")
    argv = ["docker", "exec", container, "systemctl", verb]
    if verb == "daemon-reload":
        if unit is not None:
            raise ValueError("daemon-reload takes no unit")
        return argv
    if not unit:
        raise ValueError(f"systemctl {verb} requires a unit")
    argv.append(f"{unit}.service" if not unit.endswith(".service") else unit)
    return argv


def journalctl_exec_argv(container: str, unit: str, lines: int = 100) -> List[str]:
    """``docker exec`` argv capturing the unit journal (in-cell evidence)."""
    validate_container_name(container)
    name = unit if unit.endswith(".service") else f"{unit}.service"
    return [
        "docker",
        "exec",
        container,
        "journalctl",
        "-u",
        name,
        "-n",
        str(lines),
        "--no-pager",
    ]


def service_uninstall_exec_argv(container: str, *, product: str, unit: str) -> List[str]:
    """``docker exec`` argv removing the unit via the installer script."""
    validate_container_name(container)
    return [
        "docker",
        "exec",
        "-i",
        container,
        "bash",
        service_script_for(product),
        unit,
        "uninstall",
    ]


def server_log_tail_exec_argv(
    container: str,
    install_root: str = CMS_INSTALL_ROOT,
    *,
    tail_bytes: int = SERVER_LOG_TAIL_BYTES,
) -> List[str]:
    """``docker exec`` argv capturing the CMS server.log tail (GH-7332).

    The tail feeds :func:`assess_context_ready` after each serving
    probe: a running JVM with a dead Rhythmyx Spring context must not
    pass the lifecycle verdict on curl success alone. The log path is
    the container-internal POSIX path from ``rhythmyx_ready`` (same
    Linux-cell adjudication as the module header suppression).
    """
    validate_container_name(container)
    return [
        "docker", "exec", container,
        "tail", "-c", str(int(tail_bytes)),
        container_server_log_path(install_root),
    ]


def assess_context_ready(server_log_text: str) -> Tuple[bool, str]:
    """Reuse the ``rhythmyx_ready`` health assessment on a log tail.

    Pure; no I/O. Empty text skips the file ERROR gate per
    ``assess_rhythmyx_ready`` semantics — callers only pass text from a
    successful tail (an unreadable tail fails the probe before this
    runs), so empty here means an empty log, not a skipped assessment.
    Any Rhythmyx context-failure marker or server.log ERROR/FATAL/SEVERE
    line fails, even with HTTP 200.
    """
    return assess_rhythmyx_ready(
        200, "", server_log_text=server_log_text or "", require_http=False)


def leftover_unit_paths(unit: str) -> List[str]:
    """In-container registration paths that must be gone after uninstall."""
    return [template.format(unit=unit) for template in _UNIT_PATH_TEMPLATES]


def leftover_check_exec_argv(container: str, unit: str) -> List[str]:
    """``docker exec`` argv asserting no leftover units/links (exit 0 = clean).

    Codex P2 (#7324): ``test ! -e`` follows symlinks, so a dangling
    enablement link (target removed, link left) would pass. ``! -L``
    rejects the link itself. GH-1989 also rejects any SysV rc?.d links
    left by update-rc.d/chkconfig.
    """
    validate_container_name(container)
    checks = " && ".join(
        f"test ! -e {path} -a ! -L {path}" for path in leftover_unit_paths(unit)
    )
    patterns = _rc_boot_link_glob_patterns(unit)
    rc_absent = " && ".join(
        f"! compgen -G {shlex.quote(pat)} >/dev/null" for pat in patterns
    )
    return ["docker", "exec", container, "bash", "-lc",
            f"{checks} && {rc_absent}"]


def parse_active_state(output: str) -> str:
    """Normalize ``systemctl is-active`` output to a bare state token."""
    return (output or "").strip().split()[0] if (output or "").strip() else "unknown"


def is_unit_active(output: str) -> bool:
    """True only when ``systemctl is-active`` reports exactly ``active``."""
    return parse_active_state(output) == "active"


RunFn = Callable[..., subprocess.CompletedProcess]


@dataclass
class LifecycleStep:
    """One harness step: what ran and its outcome (evidence for the PR body)."""

    name: str
    argv: Sequence[str]
    returncode: int
    output_tail: str = ""


@dataclass
class LifecycleResult:
    """Full harness run: ordered steps plus the pass/fail verdict."""

    ok: bool
    product: str
    unit: str
    container: str
    steps: List[LifecycleStep] = field(default_factory=list)
    detail: str = ""


def _tail(text: str, limit: int = 2000) -> str:
    text = text or ""
    return text if len(text) <= limit else text[-limit:]


class _StepTimeout(LifecycleError):
    """Internal: a lifecycle step exceeded its wall-clock timeout."""

    def __init__(self, step_name: str, timeout: int):
        super().__init__(f"step {step_name} exceeded {timeout}s timeout")
        self.step_name = step_name
        self.timeout = timeout


def _decode_output(data) -> str:
    """Decode captured subprocess output, tolerating split multibyte chars.

    ``tail -c`` byte-truncation can split a UTF-8 sequence at the head of
    a server.log tail (Codex P2, #7332); strict decoding would raise
    ``UnicodeDecodeError`` instead of producing a readiness verdict.
    Replacement keeps the evidence readable and never affects ASCII
    marker matching. Accepts ``str`` (test fakes) and ``bytes`` (live).
    """
    if data is None:
        return ""
    if isinstance(data, str):
        return data
    return bytes(data).decode("utf-8", errors="replace")


def _run_step(
    run: RunFn,
    name: str,
    argv: Sequence[str],
    *,
    timeout: int,
    step_input: Optional[str] = None,
    output_limit: int = 2000,
) -> LifecycleStep:
    """Execute one harness step, capturing combined output for evidence.

    A wall-clock timeout is converted to a rc=124 evidence step (Codex P2,
    #7324): the sequence keeps its collected steps, the finish leg still
    writes the structured FAIL result, and teardown still runs — timeouts
    never discard diagnostic evidence. ``output_limit`` bounds the kept
    tail (log-tail steps pass a larger budget; the default preserves the
    evidence-size contract for every other step). Output is captured as
    bytes and decoded with replacement so a byte-truncated multibyte
    tail cannot raise ``UnicodeDecodeError`` (Codex P2, #7332).
    """
    kwargs = {"shell": False, "check": False, "capture_output": True,
              "text": False, "timeout": timeout}
    if step_input is not None:
        kwargs["input"] = step_input.encode("utf-8")
    try:
        completed = run(list(argv), **kwargs)
    except subprocess.TimeoutExpired as exc:
        # NB: TimeoutExpired stores partial output in .output (not
        # .stdout); .stdout is also probed for foreign run fakes.
        partial = _decode_output(
            getattr(exc, "output", None)
            or getattr(exc, "stdout", None)) + "\n" + _decode_output(
                getattr(exc, "stderr", None))
        return LifecycleStep(
            name=name, argv=list(argv), returncode=124,
            output_tail=_tail(f"TIMEOUT after {timeout}s: {partial.strip()}",
                              output_limit))
    output = _tail((_decode_output(completed.stdout) + "\n"
                    + _decode_output(completed.stderr)).strip(), output_limit)
    return LifecycleStep(name=name, argv=list(argv), returncode=completed.returncode,
                         output_tail=output)


def wait_for_systemd(
    run: RunFn,
    container: str,
    *,
    op_timeout: int,
    bus_timeout: int = 90,
    bus_interval: int = 5,
) -> List[LifecycleStep]:
    """Wait until in-container systemd answers, tolerating boot races.

    The cell boots asynchronously after ``docker run -d``: the first
    ``systemctl`` attempts can fail with ``Failed to connect to bus``
    before PID 1 creates the socket. Retry those (only those) until
    ``bus_timeout``; any other failure or an exhausted budget ends the
    wait. Returns every attempt as evidence.
    """
    validate_container_name(container)
    steps: List[LifecycleStep] = []
    deadline = time.time() + bus_timeout
    attempts = 0
    while True:
        attempts += 1
        step = _run_step(run, f"wait-systemd-attempt-{attempts}",
                         wait_systemd_exec_argv(container), timeout=op_timeout)
        final = step.returncode == 0 or "Failed to connect to bus" not in step.output_tail
        if final or time.time() >= deadline:
            step.name = "wait-systemd"
            steps.append(step)
            return steps
        steps.append(step)
        time.sleep(min(bus_interval, max(1, int(deadline - time.time()))))


def remove_cell_container(
    container: str, run: RunFn, *, timeout: int = 120
) -> LifecycleStep:
    """Remove the systemd test cell; the caller must check ``returncode``.

    (Codex P2, #7324): teardown success is asserted from this step, never
    assumed — a failed ``docker rm -f`` must not print ``cell-removed``.
    """
    validate_container_name(container)
    return _run_step(run, "remove-cell", ["docker", "rm", "-f", container],
                     timeout=timeout)


def probe_readiness(
    run: RunFn,
    container: str,
    product: str,
    *,
    label: str,
    ready_timeout: int,
    ready_interval: int,
    op_timeout: int,
) -> LifecycleStep:
    """Poll the in-container readiness URL until serving or budget exhausted.

    (Codex P2, #7324): the product must prove it serves after EVERY
    start/restart — a running-but-broken application context must not
    pass the lifecycle verdict. Returns one summary evidence step.

    (GH-7332): for ``cms``, a serving HTTP probe is necessary but not
    sufficient — the legacy ``/Rhythmyx/login`` probe renders 200 with a
    dead Spring context. After curl succeeds, the server.log tail is
    assessed with the ``rhythmyx_ready`` health check
    (:func:`assess_context_ready`); any context-failure marker or
    server.log ERROR fails the probe. Other products keep the HTTP-only
    verdict (their logs live outside server.log).
    """
    validate_container_name(container)
    probe_argv = ["docker", "exec", container, "curl", "-sf", readiness_url(product)]
    deadline = time.time() + ready_timeout
    ready_output = ""
    ready = False
    attempts = 0
    while time.time() < deadline:
        attempts += 1
        step = _run_step(run, f"{label}-attempt-{attempts}", probe_argv,
                         timeout=op_timeout)
        ready_output = step.output_tail
        if step.returncode == 0:
            ready = True
            break
        time.sleep(max(0.05, min(ready_interval, max(1, int(deadline - time.time())))))
    if not ready:
        return LifecycleStep(
            name=label, argv=probe_argv, returncode=1,
            output_tail=_tail(
                f"readiness probe never passed ({attempts} attempts): {ready_output}"))
    if product == "cms":
        tail_argv = server_log_tail_exec_argv(container)
        tail_step = _run_step(run, f"{label}-server-log", tail_argv,
                              timeout=op_timeout,
                              output_limit=SERVER_LOG_TAIL_BYTES + 1024)
        if tail_step.returncode != 0:
            # Fail closed (Codex P2, #7332): curl already proved the
            # server answers, so server.log must exist — an unreadable
            # tail means the context assessment cannot run, and the
            # known-weak login probe must not pass without it.
            return LifecycleStep(
                name=label, argv=tail_argv, returncode=1,
                output_tail=_tail(
                    "server.log tail unreadable, context not assessed: "
                    f"{tail_step.output_tail}"))
        context_ok, context_detail = assess_context_ready(tail_step.output_tail)
        if not context_ok:
            return LifecycleStep(
                name=label, argv=tail_argv, returncode=1,
                output_tail=_tail(
                    f"application context not ready: {context_detail}"))
    return LifecycleStep(
        name=label, argv=probe_argv, returncode=0, output_tail=_tail(ready_output))


def _phase_wait_systemd(
    run: RunFn,
    container: str,
    *,
    op_timeout: int,
    result: LifecycleResult,
) -> Optional[str]:
    """Lifecycle leg 1: in-container systemd must be up before anything runs.

    ``is-system-running --wait`` blocks until running/degraded; the bus
    socket may not exist yet right after docker run (boot race) —
    :func:`wait_for_systemd` retries only that case as evidence steps.
    Returns the failure detail, or ``None`` when systemd is up.
    """
    wait_steps = wait_for_systemd(run, container, op_timeout=op_timeout)
    result.steps.extend(wait_steps)
    step = wait_steps[-1]
    if step.returncode != 0:
        return (f"in-container systemd never reached running state: "
                f"{step.output_tail[-500:]}")
    return None


def _phase_install_layout(
    run: RunFn,
    container: str,
    *,
    product: str,
    install_timeout: int,
    op_timeout: int,
    result: LifecycleResult,
) -> Optional[str]:
    """Lifecycle legs 2-3: silent install (no direct start) + layout check.

    The shipped layout must carry the dual-ship service artifacts (GH-1989).
    Returns the failure detail, or ``None`` on success.
    """
    step = _run_step(run, "install", install_exec_argv(container, product=product),
                     timeout=install_timeout)
    result.steps.append(step)
    if step.returncode != 0:
        return f"silent install failed: {step.output_tail[-500:]}"
    step = _run_step(
        run, "assert-layout",
        layout_check_exec_argv(container, product=product),
        timeout=op_timeout,
    )
    result.steps.append(step)
    if step.returncode != 0:
        return (f"service layout artifacts missing after install: "
                f"{step.output_tail[-500:]}")
    return None


def _phase_unit_enable(
    run: RunFn,
    container: str,
    *,
    product: str,
    unit: str,
    op_timeout: int,
    result: LifecycleResult,
) -> Optional[str]:
    """Lifecycle legs 4-5: native unit install + enabled-but-not-started.

    Installs via the shipped installer script (``--systemd``), asserts the
    rendered unit file exists, then requires the unit to be enabled (boots
    with the cell) but NOT started by install. Returns the failure detail,
    or ``None`` on success.
    """
    step = _run_step(
        run, "install-unit",
        service_install_exec_argv(container, product=product, unit=unit),
        timeout=op_timeout, step_input="root\n",
    )
    result.steps.append(step)
    if step.returncode != 0:
        return f"service unit install failed: {step.output_tail[-500:]}"
    step = _run_step(run, "assert-unit-file",
                     systemd_unit_file_check_exec_argv(container, unit),
                     timeout=op_timeout)
    result.steps.append(step)
    if step.returncode != 0:
        return f"systemd unit file missing after install: {step.output_tail[-500:]}"
    step = _run_step(run, "enable",
                     systemctl_exec_argv(container, "enable", unit),
                     timeout=op_timeout)
    result.steps.append(step)
    if step.returncode != 0:
        return f"systemctl enable failed: {step.output_tail[-500:]}"
    step = _run_step(run, "assert-enabled",
                     systemctl_exec_argv(container, "is-enabled", unit),
                     timeout=op_timeout)
    result.steps.append(step)
    if step.returncode != 0 or parse_active_state(step.output_tail) != "enabled":
        return f"unit not enabled after install: {step.output_tail[-500:]}"
    # Debian/Ubuntu systemd-sysv-install sync (GH-8224): because the
    # systemd path keeps /etc/init.d/<unit> as the ExecStart helper,
    # `systemctl enable` also creates SysV rc?.d boot links. Both the native
    # enablement symlink and the synced SysV links are the documented contract
    # (removed again by uninstall — asserted in _phase_uninstall).
    step = _run_step(run, "assert-systemd-sysv-sync",
                     systemd_sysv_sync_check_exec_argv(container, unit),
                     timeout=op_timeout)
    result.steps.append(step)
    if step.returncode != 0:
        return (f"systemctl enable did not sync SysV rc links "
                f"(systemd-sysv-install) after systemd install: "
                f"{step.output_tail[-500:]}")
    return None


def _phase_start(
    run: RunFn,
    container: str,
    *,
    unit: str,
    op_timeout: int,
    result: LifecycleResult,
) -> Optional[str]:
    """Lifecycle leg 6: ``start`` → active. Returns the failure detail."""
    step = _run_step(run, "start", systemctl_exec_argv(container, "start", unit),
                     timeout=op_timeout)
    result.steps.append(step)
    if step.returncode != 0:
        return f"systemctl start failed: {step.output_tail[-500:]}"
    step = _run_step(run, "assert-active-after-start",
                     systemctl_exec_argv(container, "is-active", unit),
                     timeout=op_timeout)
    result.steps.append(step)
    if not is_unit_active(step.output_tail):
        return f"unit not active after start: {step.output_tail[-500:]}"
    return None


def _phase_probe(
    run: RunFn,
    container: str,
    product: str,
    *,
    label: str,
    ready_timeout: int,
    ready_interval: int,
    op_timeout: int,
    result: LifecycleResult,
) -> Optional[str]:
    """Lifecycle probe leg: the product must prove it serves (not just run).

    Thin wrapper over :func:`probe_readiness` that records the single
    summary evidence step. Returns the failure detail, or ``None``.
    """
    step = probe_readiness(run, container, product, label=label,
                           ready_timeout=ready_timeout, ready_interval=ready_interval,
                           op_timeout=op_timeout)
    result.steps.append(step)
    if step.returncode != 0:
        return step.output_tail[-500:]
    return None


def _phase_slow_start(
    run: RunFn,
    container: str,
    *,
    unit: str,
    op_timeout: int,
    slow_start_delay_seconds: int,
    result: LifecycleResult,
) -> Tuple[Optional[str], float]:
    """Lifecycle leg 8: TimeoutStartSec=1800 + controlled slow-start check.

    The rendered unit must carry ``TimeoutStartSec`` 1800 (30m), and a
    controlled slow start past systemd's 90s default must not false-fail
    (GH-1989). Returns ``(failure_detail, timeout_seconds)`` — the timeout
    feeds the final success detail; it is ``0.0`` when the leg fails.
    """
    step = _run_step(run, "assert-timeout",
                     systemctl_show_timeout_exec_argv(container, unit),
                     timeout=op_timeout)
    result.steps.append(step)
    if step.returncode != 0:
        return (f"systemctl show TimeoutStartUSec failed: "
                f"{step.output_tail[-500:]}", 0.0)
    try:
        timeout_seconds = parse_timeout_start_seconds(step.output_tail)
    except ValueError as exc:
        return (str(exc), 0.0)
    if timeout_seconds < EXPECTED_START_TIMEOUT_SECONDS:
        return (
            f"TimeoutStartSec below {EXPECTED_START_TIMEOUT_SECONDS}s: "
            f"{timeout_seconds:g}s ({step.output_tail[-200:]})", 0.0,
        )
    step = _run_step(
        run, "slow-start-fixture-write",
        slow_start_fixture_write_exec_argv(
            container, delay_seconds=slow_start_delay_seconds),
        timeout=op_timeout,
    )
    result.steps.append(step)
    if step.returncode != 0:
        return f"slow-start fixture write failed: {step.output_tail[-500:]}", 0.0
    step = _run_step(
        run, "slow-start-check",
        slow_start_run_exec_argv(
            container,
            timeout_seconds=int(round(timeout_seconds)),
            delay_seconds=slow_start_delay_seconds,
        ),
        timeout=max(op_timeout, slow_start_delay_seconds + 120),
    )
    result.steps.append(step)
    if step.returncode != 0:
        return f"controlled slow-start check failed: {step.output_tail[-500:]}", 0.0
    elapsed_match = re.search(r"slow-start-elapsed=(\d+)", step.output_tail)
    if elapsed_match is None or int(elapsed_match.group(1)) < slow_start_delay_seconds:
        return (
            f"controlled slow-start did not exercise the timeout window: "
            f"{step.output_tail[-300:]}", 0.0,
        )
    step = _run_step(
        run, "slow-start-assert-active",
        systemctl_exec_argv(container, "is-active", SLOW_START_UNIT),
        timeout=op_timeout,
    )
    result.steps.append(step)
    if not is_unit_active(step.output_tail):
        return f"slow-start fixture not active: {step.output_tail[-500:]}", 0.0
    step = _run_step(
        run, "slow-start-cleanup",
        slow_start_cleanup_exec_argv(container),
        timeout=op_timeout,
    )
    result.steps.append(step)
    if step.returncode != 0:
        return f"slow-start fixture cleanup failed: {step.output_tail[-500:]}", 0.0
    return None, timeout_seconds


def _phase_stop(
    run: RunFn,
    container: str,
    *,
    unit: str,
    op_timeout: int,
    result: LifecycleResult,
) -> Optional[str]:
    """Lifecycle leg 9: ``stop`` → inactive.

    Requires the explicit ``inactive`` token — a bus error or ``failed``
    state must not pass as "stopped" (Codex P2, #7324). Returns the
    failure detail, or ``None`` on success.
    """
    step = _run_step(run, "stop", systemctl_exec_argv(container, "stop", unit),
                     timeout=op_timeout)
    result.steps.append(step)
    if step.returncode != 0:
        return f"systemctl stop failed: {step.output_tail[-500:]}"
    step = _run_step(run, "assert-inactive-after-stop",
                     systemctl_exec_argv(container, "is-active", unit),
                     timeout=op_timeout)
    result.steps.append(step)
    # Codex P2 (#7324): require the explicit `inactive` token — a bus
    # error or `failed` state must not pass as "stopped". (A dead bus
    # would also fail the next start, but the stop assertion itself
    # must prove the state it claims.)
    if parse_active_state(step.output_tail) != "inactive":
        return f"unit not inactive after stop: {step.output_tail[-500:]}"
    return None


def _phase_cycle_start(
    run: RunFn,
    container: str,
    product: str,
    *,
    unit: str,
    ready_timeout: int,
    ready_interval: int,
    op_timeout: int,
    result: LifecycleResult,
) -> Optional[str]:
    """Lifecycle leg 10: ``start`` again → active → readiness probe.

    The stop/start cycle must restore serving, not just activity.
    Returns the failure detail, or ``None`` on success.
    """
    step = _run_step(run, "restart-cycle-start",
                     systemctl_exec_argv(container, "start", unit), timeout=op_timeout)
    result.steps.append(step)
    if step.returncode != 0:
        return f"systemctl start (cycle) failed: {step.output_tail[-500:]}"
    step = _run_step(run, "assert-active-after-cycle-start",
                     systemctl_exec_argv(container, "is-active", unit),
                     timeout=op_timeout)
    result.steps.append(step)
    if not is_unit_active(step.output_tail):
        return f"unit not active after cycle start: {step.output_tail[-500:]}"
    # Readiness again: the stop/start cycle must restore serving, not just activity.
    return _phase_probe(
        run, container, product, label="readiness-probe-after-cycle-start",
        ready_timeout=ready_timeout, ready_interval=ready_interval,
        op_timeout=op_timeout, result=result)


def _phase_restart(
    run: RunFn,
    container: str,
    product: str,
    *,
    unit: str,
    ready_timeout: int,
    ready_interval: int,
    op_timeout: int,
    result: LifecycleResult,
) -> Optional[str]:
    """Lifecycle leg 11: ``restart`` → active → readiness probe.

    A running-but-broken context after restart must not pass. Returns the
    failure detail, or ``None`` on success.
    """
    step = _run_step(run, "restart", systemctl_exec_argv(container, "restart", unit),
                     timeout=op_timeout)
    result.steps.append(step)
    if step.returncode != 0:
        return f"systemctl restart failed: {step.output_tail[-500:]}"
    step = _run_step(run, "assert-active-after-restart",
                     systemctl_exec_argv(container, "is-active", unit),
                     timeout=op_timeout)
    result.steps.append(step)
    if not is_unit_active(step.output_tail):
        return f"unit not active after restart: {step.output_tail[-500:]}"
    # Readiness after restart: a running-but-broken context must not pass.
    return _phase_probe(
        run, container, product, label="readiness-probe-after-restart",
        ready_timeout=ready_timeout, ready_interval=ready_interval,
        op_timeout=op_timeout, result=result)


def _phase_status_journal(
    run: RunFn,
    container: str,
    *,
    unit: str,
    journal_lines: int,
    op_timeout: int,
    result: LifecycleResult,
) -> Optional[str]:
    """Lifecycle legs 12-13: ``status`` must report the running unit plus
    ``journalctl`` evidence (StandardOutput=journal contract).

    ``journalctl`` printing "-- No entries --" (non-empty) when the unit
    never logged is rejected explicitly (Codex P2, #7324). Returns the
    failure detail, or ``None`` on success.
    """
    step = _run_step(run, "status", systemctl_exec_argv(container, "status", unit),
                     timeout=op_timeout)
    result.steps.append(step)
    if step.returncode != 0:
        return f"systemctl status failed: {step.output_tail[-500:]}"
    # Codex P2 (#7324): journalctl prints "-- No entries --" (non-empty)
    # when the unit never logged — reject that placeholder explicitly.
    step = _run_step(run, "journalctl",
                     journalctl_exec_argv(container, unit, journal_lines),
                     timeout=op_timeout)
    result.steps.append(step)
    if (step.returncode != 0 or not step.output_tail.strip()
            or "no entries" in step.output_tail.lower()):
        return f"journalctl produced no unit output: {step.output_tail[-500:]}"
    return None


def _phase_uninstall(
    run: RunFn,
    container: str,
    *,
    product: str,
    unit: str,
    op_timeout: int,
    result: LifecycleResult,
) -> Optional[str]:
    """Lifecycle leg 14: uninstall via the normal path, then no leftovers.

    Returns the failure detail, or ``None`` on success.
    """
    step = _run_step(
        run, "uninstall",
        service_uninstall_exec_argv(container, product=product, unit=unit),
        timeout=op_timeout, step_input="root\n",
    )
    result.steps.append(step)
    if step.returncode != 0:
        return f"service uninstall failed: {step.output_tail[-500:]}"
    step = _run_step(run, "assert-no-leftovers",
                     leftover_check_exec_argv(container, unit), timeout=op_timeout)
    result.steps.append(step)
    if step.returncode != 0:
        return f"leftover units/links after uninstall: {step.output_tail[-500:]}"
    return None


def _phase_legacy_migration(
    run: RunFn,
    container: str,
    *,
    product: str,
    unit: str,
    op_timeout: int,
    result: LifecycleResult,
) -> Optional[str]:
    """Lifecycle leg 15 (GH-1976): ``--initd`` rejected; seeded legacy
    init.d-only install migrated to systemd on install + clean uninstall.

    Seeds a minimal legacy layout (start helper + default file + SysV rc
    links, no native unit), then a plain installer ``install`` must detect
    and migrate it: SysV deregistration, native unit rendered/enabled,
    Debian/Ubuntu systemd-sysv-install sync, uninstall with no leftovers.
    Returns the failure detail, or ``None`` on success.
    """
    step = _run_step(
        run, "assert-initd-flag-rejected",
        service_initd_flag_exec_argv(container, product=product, unit=unit),
        timeout=op_timeout, step_input="root\n",
    )
    result.steps.append(step)
    if step.returncode == 0:
        return "--initd install must be rejected (GH-1976 systemd-only)"
    if "--initd is removed" not in step.output_tail:
        return ("--initd rejection missing removed-message (rc alone can hide "
                f"timeouts/127/shell errors): {step.output_tail[-500:]}")
    step = _run_step(
        run, "seed-legacy-initd",
        legacy_seed_exec_argv(container, product=product, unit=unit),
        timeout=op_timeout,
    )
    result.steps.append(step)
    if step.returncode != 0:
        return f"legacy init.d seed failed: {step.output_tail[-500:]}"
    step = _run_step(
        run, "assert-legacy-layout",
        initd_only_layout_check_exec_argv(container, unit),
        timeout=op_timeout,
    )
    result.steps.append(step)
    if step.returncode != 0:
        return f"legacy init.d layout missing: {step.output_tail[-500:]}"
    step = _run_step(
        run, "assert-legacy-rc-links",
        rc_boot_link_check_exec_argv(container, unit),
        timeout=op_timeout,
    )
    result.steps.append(step)
    if step.returncode != 0:
        return f"legacy seed created no SysV boot links: {step.output_tail[-500:]}"
    step = _run_step(
        run, "migration-install",
        service_install_exec_argv(container, product=product, unit=unit),
        timeout=op_timeout, step_input="root\n",
    )
    result.steps.append(step)
    if step.returncode != 0:
        return f"legacy migration install failed: {step.output_tail[-500:]}"
    step = _run_step(run, "migration-assert-unit-file",
                     systemd_unit_file_check_exec_argv(container, unit),
                     timeout=op_timeout)
    result.steps.append(step)
    if step.returncode != 0:
        return f"migration systemd unit file missing: {step.output_tail[-500:]}"
    step = _run_step(run, "migration-assert-enabled",
                     systemctl_exec_argv(container, "is-enabled", unit),
                     timeout=op_timeout)
    result.steps.append(step)
    if step.returncode != 0 or parse_active_state(step.output_tail) != "enabled":
        return f"migration unit not enabled: {step.output_tail[-500:]}"
    # Debian/Ubuntu systemd-sysv-install sync on the migrated install
    # (GH-8224): same documented contract as the initial systemd install.
    step = _run_step(
        run, "migration-assert-systemd-sysv-sync",
        systemd_sysv_sync_check_exec_argv(container, unit),
        timeout=op_timeout,
    )
    result.steps.append(step)
    if step.returncode != 0:
        return (f"migration install did not sync SysV rc links "
                f"(systemd-sysv-install): {step.output_tail[-500:]}")
    step = _run_step(
        run, "migration-uninstall",
        service_uninstall_exec_argv(container, product=product, unit=unit),
        timeout=op_timeout, step_input="root\n",
    )
    result.steps.append(step)
    if step.returncode != 0:
        return f"migration uninstall failed: {step.output_tail[-500:]}"
    step = _run_step(
        run, "assert-no-leftovers-migration",
        leftover_check_exec_argv(container, unit), timeout=op_timeout,
    )
    result.steps.append(step)
    if step.returncode != 0:
        return (f"leftover units/links after migration uninstall: "
                f"{step.output_tail[-500:]}")
    # Running legacy leg: seed a live legacy process; migration must stop
    # it (real helpers: rxjetty.sh PID check / catalina CATALINA_PID) and
    # only then remove files and install the native unit.
    step = _run_step(
        run, "seed-legacy-running",
        legacy_running_seed_exec_argv(container, product=product, unit=unit),
        timeout=op_timeout,
    )
    result.steps.append(step)
    if step.returncode != 0:
        return f"legacy running seed failed: {step.output_tail[-500:]}"
    step = _run_step(
        run, "migration-running-install",
        service_install_exec_argv(container, product=product, unit=unit),
        timeout=op_timeout, step_input="root\n",
    )
    result.steps.append(step)
    if step.returncode != 0:
        return f"running legacy migration install failed: {step.output_tail[-500:]}"
    step = _run_step(
        run, "migration-running-assert-stopped",
        legacy_pid_dead_check_exec_argv(container, unit=unit),
        timeout=op_timeout,
    )
    result.steps.append(step)
    if step.returncode != 0:
        return (f"running legacy process not stopped by migration: "
                f"{step.output_tail[-500:]}")
    step = _run_step(run, "migration-running-assert-unit-file",
                     systemd_unit_file_check_exec_argv(container, unit),
                     timeout=op_timeout)
    result.steps.append(step)
    if step.returncode != 0:
        return f"running migration systemd unit file missing: {step.output_tail[-500:]}"
    step = _run_step(
        run, "migration-running-uninstall",
        service_uninstall_exec_argv(container, product=product, unit=unit),
        timeout=op_timeout, step_input="root\n",
    )
    result.steps.append(step)
    if step.returncode != 0:
        return f"running migration uninstall failed: {step.output_tail[-500:]}"
    step = _run_step(
        run, "assert-no-leftovers-migration-running",
        leftover_check_exec_argv(container, unit), timeout=op_timeout,
    )
    result.steps.append(step)
    if step.returncode != 0:
        return (f"leftover units/links after running migration uninstall: "
                f"{step.output_tail[-500:]}")
    return None


def run_service_lifecycle(
    *,
    container: str,
    product: str,
    run: RunFn,
    install_timeout: int = 1800,
    op_timeout: int = 180,
    ready_timeout: int = 600,
    ready_interval: int = 15,
    journal_lines: int = 100,
    slow_start_delay_seconds: int = DEFAULT_SLOW_START_DELAY_SECONDS,
) -> LifecycleResult:
    """Drive install → systemctl lifecycle → uninstall inside ``container``.

    Sequence (GH-7324 acceptance): wait for in-container systemd, silent
    install (no direct start), layout check, unit install via the normal
    path, enable assertion, Debian/Ubuntu enable-time SysV rc link sync
    assertion (GH-8224), ``start`` → active → readiness probe, timeout
    property + controlled slow-start check (GH-1989), ``stop`` → inactive,
    ``start`` → active → readiness probe, ``restart`` → active →
    readiness probe, ``status``, ``journalctl`` evidence, uninstall,
    leftover check, then GH-1976 ``--initd`` rejection + seeded legacy
    init.d-only → systemd migration on install + final uninstall. Every command
    runs as ``docker exec`` — host systemd is never touched. Step timeouts
    become rc=124 evidence (never raised), so the verdict + teardown always
    run.
    """
    validate_container_name(container)
    if product not in PRODUCTS:
        raise ValueError(f"Unknown product: {product}")
    unit = unit_for(product)
    result = LifecycleResult(ok=False, product=product, unit=unit, container=container)

    def fail(detail: str) -> LifecycleResult:
        result.detail = detail
        return result

    detail = _phase_wait_systemd(run, container, op_timeout=op_timeout,
                                 result=result)
    if detail is not None:
        return fail(detail)

    detail = _phase_install_layout(
        run, container, product=product, install_timeout=install_timeout,
        op_timeout=op_timeout, result=result)
    if detail is not None:
        return fail(detail)

    detail = _phase_unit_enable(
        run, container, product=product, unit=unit,
        op_timeout=op_timeout, result=result)
    if detail is not None:
        return fail(detail)

    detail = _phase_start(run, container, unit=unit,
                          op_timeout=op_timeout, result=result)
    if detail is not None:
        return fail(detail)

    detail = _phase_probe(
        run, container, product, label="readiness-probe",
        ready_timeout=ready_timeout, ready_interval=ready_interval,
        op_timeout=op_timeout, result=result)
    if detail is not None:
        return fail(detail)

    detail, timeout_seconds = _phase_slow_start(
        run, container, unit=unit, op_timeout=op_timeout,
        slow_start_delay_seconds=slow_start_delay_seconds, result=result)
    if detail is not None:
        return fail(detail)

    detail = _phase_stop(run, container, unit=unit,
                         op_timeout=op_timeout, result=result)
    if detail is not None:
        return fail(detail)

    detail = _phase_cycle_start(
        run, container, product, unit=unit,
        ready_timeout=ready_timeout, ready_interval=ready_interval,
        op_timeout=op_timeout, result=result)
    if detail is not None:
        return fail(detail)

    detail = _phase_restart(
        run, container, product, unit=unit,
        ready_timeout=ready_timeout, ready_interval=ready_interval,
        op_timeout=op_timeout, result=result)
    if detail is not None:
        return fail(detail)

    detail = _phase_status_journal(
        run, container, unit=unit, journal_lines=journal_lines,
        op_timeout=op_timeout, result=result)
    if detail is not None:
        return fail(detail)

    detail = _phase_uninstall(
        run, container, product=product, unit=unit,
        op_timeout=op_timeout, result=result)
    if detail is not None:
        return fail(detail)

    detail = _phase_legacy_migration(
        run, container, product=product, unit=unit,
        op_timeout=op_timeout, result=result)
    if detail is not None:
        return fail(detail)

    result.ok = True
    result.detail = (
        f"systemctl enable/start/stop/restart/status green for {unit} "
        f"in {container}; TimeoutStartUSec={timeout_seconds:g}s + controlled "
        f"{slow_start_delay_seconds}s slow start ok; journalctl captured; "
        "layout verified; systemd-sysv-install rc link sync verified; "
        "--initd rejected + seeded legacy init.d-only migrated to systemd on install green; "
        "no leftover units/links"
    )
    return result
