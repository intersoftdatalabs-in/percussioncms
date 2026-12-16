#!/bin/bash
# GH-1989: exercise CMS or DTS Linux service install/uninstall inside a
# user+mount namespace. Does not register units on the host systemd.
#
# Usage:
#   linux-service-namespace-soak.sh cms <installRoot> <evidenceDir>
#   linux-service-namespace-soak.sh dts <installRoot> <evidenceDir>
#
# Linux only. Windows: linux-service-namespace-soak.bat (documents N/A).
# Refuses host uid 0 so a mistaken sudo cannot write the real /etc.

set -u

if [ "${PERCUSSION_SOAK_NS:-}" != "1" ]; then
    if [ "$(id -u)" = "0" ]; then
        echo "Refusing soak as host root (would touch real /etc)." >&2
        exit 2
    fi
    if ! command -v unshare >/dev/null 2>&1; then
        echo "unshare is required for the Linux service namespace soak." >&2
        exit 2
    fi
    exec unshare --user --map-root-user --mount env PERCUSSION_SOAK_NS=1 "$0" "$@"
fi

# Host root can set PERCUSSION_SOAK_NS=1 and skip the outer refuse. A full host
# uid map (0 0 4294967295) means mounts hit the caller's real /etc. unshare
# --map-root-user writes a one-uid map (0 <hostuid> 1) before this check.
uid_map="$(awk 'NR==1 { print $1, $2, $3 }' /proc/self/uid_map 2>/dev/null || true)"
if [ "$uid_map" = "0 0 4294967295" ]; then
    echo "Refusing soak: host uid map would mount over the real /etc." >&2
    exit 2
fi
if [ "$(id -u)" != "0" ]; then
    echo "Namespace did not map uid 0; aborting before any /etc write." >&2
    exit 2
fi

MODE="${1:-}"
INSTALL_ROOT="${2:-}"
EVIDENCE="${3:-}"
if [ "$MODE" != "cms" ] && [ "$MODE" != "dts" ]; then
    echo "Usage: $0 cms|dts <installRoot> <evidenceDir>" >&2
    exit 2
fi
if [ ! -d "$INSTALL_ROOT" ] || [ ! -d "$EVIDENCE" ]; then
    echo "install root and evidence dir must exist" >&2
    exit 2
fi

fail() {
    echo "SOAK FAIL: $*" >&2
    exit 1
}

STAGE="$(mktemp -d)"
cp /etc/passwd /etc/group "$STAGE/" 2>/dev/null || true
[ -f /etc/nsswitch.conf ] && cp /etc/nsswitch.conf "$STAGE/" || true

mount -t tmpfs tmpfs /etc || fail "tmpfs mount on /etc failed"
mount -t tmpfs tmpfs /run || fail "tmpfs mount on /run failed"
mount -t tmpfs tmpfs /var || fail "tmpfs mount on /var failed"

[ -f "$STAGE/passwd" ] && cp "$STAGE/passwd" /etc/passwd
[ -f "$STAGE/group" ] && cp "$STAGE/group" /etc/group
[ -f "$STAGE/nsswitch.conf" ] && cp "$STAGE/nsswitch.conf" /etc/nsswitch.conf
mkdir -p /etc/init.d /etc/default /etc/systemd/system/multi-user.target.wants \
    /etc/rc2.d /etc/rc0.d /run/systemd/system /var/run
rm -rf "$STAGE"

BIN="$(mktemp -d)"
SYSLOG="$EVIDENCE/systemctl.log"
CHKLOG="$EVIDENCE/chkconfig.log"
: > "$SYSLOG"
: > "$CHKLOG"

cat > "$BIN/systemctl" <<'EOF'
#!/bin/bash
echo "$*" >> "${SOAK_SYSLOG:?}"
cmd="$1"
shift || true
case "$cmd" in
    daemon-reload|reset-failed|start|stop|status) exit 0 ;;
    is-active) exit 3 ;;
    enable)
        unit="$1"
        base="${unit%.service}"
        mkdir -p /etc/systemd/system/multi-user.target.wants
        ln -sfn "../${base}.service" "/etc/systemd/system/multi-user.target.wants/${base}.service"
        exit 0
        ;;
    disable)
        # disable --now NAME.service
        unit=""
        for arg in "$@"; do
            case "$arg" in
                *.service) unit="$arg" ;;
            esac
        done
        base="${unit%.service}"
        rm -f "/etc/systemd/system/multi-user.target.wants/${base}.service"
        exit 0
        ;;
    list-unit-files)
        unit="$1"
        if [ -f "/etc/systemd/system/${unit}" ]; then
            echo "${unit} enabled"
        fi
        exit 0
        ;;
    *) exit 0 ;;
esac
EOF

cat > "$BIN/chkconfig" <<'EOF'
#!/bin/bash
echo "$*" >> "${SOAK_CHKLOG:?}"
exit 0
EOF

cat > "$BIN/service" <<'EOF'
#!/bin/bash
echo "not running"
exit 3
EOF

chmod 755 "$BIN/systemctl" "$BIN/chkconfig" "$BIN/service"
export SOAK_SYSLOG="$SYSLOG" SOAK_CHKLOG="$CHKLOG"
export PATH="$BIN:$PATH"

# Exit 0 when any registration path remains (caller treats that as failure).
leftovers() {
    local name="$1"
    local found=1
    for p in \
        "/etc/init.d/${name}" \
        "/etc/default/${name}" \
        "/etc/systemd/system/${name}.service" \
        "/etc/systemd/system/multi-user.target.wants/${name}.service" \
        "/etc/rc2.d/S99${name}" \
        "/etc/rc0.d/K99${name}"
    do
        if [ -e "$p" ] || [ -L "$p" ]; then
            echo "$p"
            found=0
        fi
    done
    return "$found"
}

run_cms() {
    local script="${INSTALL_ROOT}/jetty/service/install-jetty-service.sh"
    [ -f "$script" ] || fail "missing $script"
    local name=PercussionCMS

    : > "$SYSLOG"
    : > "$CHKLOG"
    printf 'root\n' | bash "$script" "$name" install || fail "cms systemd install"
    [ -f "/etc/systemd/system/${name}.service" ] || fail "cms unit missing"
    grep -q 'TimeoutStartSec=1800' "/etc/systemd/system/${name}.service" || fail "cms TimeoutStartSec"
    grep -q 'StandardOutput=journal' "/etc/systemd/system/${name}.service" || fail "cms journal stdout"
    [ -L "/etc/systemd/system/multi-user.target.wants/${name}.service" ] || fail "cms not enabled"
    grep -q 'daemon-reload' "$SYSLOG" || fail "cms daemon-reload"
    grep -q "enable ${name}.service" "$SYSLOG" || fail "cms enable"
    if grep -Eq '(^| )start( |$)' "$SYSLOG"; then
        fail "cms install must not systemctl start (timeout is a runtime property)"
    fi
    if grep -q "${name} on" "$CHKLOG"; then
        fail "cms systemd path dual-registered via chkconfig"
    fi
    cp "/etc/systemd/system/${name}.service" "$EVIDENCE/cms-systemd.unit"

    bash "$script" "$name" uninstall || fail "cms systemd uninstall"
    if leftovers "$name"; then
        fail "cms systemd uninstall leftovers"
    fi

    : > "$SYSLOG"
    : > "$CHKLOG"
    printf 'root\n' | bash "$script" "$name" install --initd > "$EVIDENCE/cms-initd-rejected.log" 2>&1 && fail "cms --initd must be rejected (GH-1976 systemd-only)"
    grep -q -- "--initd is removed" "$EVIDENCE/cms-initd-rejected.log" || fail "cms --initd rejection message missing"
    [ ! -f "/etc/systemd/system/${name}.service" ] || fail "cms --initd wrote a unit"
    [ ! -f "/etc/init.d/${name}" ] || fail "cms --initd wrote a helper"

    # GH-1976: seed a legacy init.d-only install (helper + SysV rc links, no
    # systemd unit), then a plain install must migrate it to the native unit.
    cat > "/etc/init.d/${name}" <<'EOF'
#!/bin/bash
# jetty legacy start helper seed (GH-1976 migration soak)
pid_file="/var/run/rxjetty/PercussionCMS/rxjetty.pid"
case "$1" in
    status)
        pid=$(cat "$pid_file" 2>/dev/null)
        if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
            echo "Jetty running pid=$pid"; exit 0
        fi
        echo "Jetty not running"; exit 3 ;;
    stop)
        pid=$(cat "$pid_file" 2>/dev/null)
        [ -n "$pid" ] && kill "$pid" 2>/dev/null
        rm -f "$pid_file"
        exit 0 ;;
    *) exit 0 ;;
esac
EOF
    chmod 755 "/etc/init.d/${name}" || fail "cms legacy seed chmod"
    printf 'JETTY_BASE=%s/jetty/base\nJETTY_PID=/var/run/rxjetty/PercussionCMS/rxjetty.pid\n' "$INSTALL_ROOT" > "/etc/default/${name}"
    ln -s "../init.d/${name}" "/etc/rc2.d/S99${name}"
    ln -s "../init.d/${name}" "/etc/rc0.d/K99${name}"
    chkconfig "${name}" on || fail "cms legacy seed chkconfig on"
    [ ! -f "/etc/systemd/system/${name}.service" ] || fail "cms legacy seed wrote a unit"

    # GH-1976 fail-closed: without systemd the install must abort BEFORE
    # touching the legacy install (helper/defaults/rc links survive).
    rmdir /run/systemd/system || fail "cms cannot stage no-systemd leg"
    printf 'root\n' | bash "$script" "$name" install > "$EVIDENCE/cms-nosystemd.log" 2>&1 && fail "cms install without systemd must fail closed (GH-1976)"
    grep -q "systemd is required" "$EVIDENCE/cms-nosystemd.log" || fail "cms no-systemd rejection message missing"
    [ -f "/etc/init.d/${name}" ] || fail "cms fail-closed install removed legacy helper"
    [ -f "/etc/default/${name}" ] || fail "cms fail-closed install removed legacy defaults"
    [ -e "/etc/rc2.d/S99${name}" ] || fail "cms fail-closed install removed legacy rc links"
    [ ! -f "/etc/systemd/system/${name}.service" ] || fail "cms fail-closed install wrote a unit"
    mkdir -p /run/systemd/system || fail "cms cannot restore systemd dir"

    # GH-1976 ownership: a same-named legacy service from a different
    # install tree must be refused untouched (uninstall-first), not taken over.
    printf 'JETTY_BASE=/some/other/tree/jetty/base\n' > "/etc/default/${name}"
    printf 'root\n' | bash "$script" "$name" install > "$EVIDENCE/cms-wrongtree.log" 2>&1 && fail "cms wrong-tree legacy install must be refused (GH-1976)"
    grep -q "different install tree" "$EVIDENCE/cms-wrongtree.log" || fail "cms wrong-tree refusal message missing"
    [ -f "/etc/init.d/${name}" ] || fail "cms wrong-tree refusal removed legacy helper"
    [ -f "/etc/default/${name}" ] || fail "cms wrong-tree refusal removed legacy defaults"
    [ -e "/etc/rc2.d/S99${name}" ] || fail "cms wrong-tree refusal removed legacy rc links"
    [ ! -f "/etc/systemd/system/${name}.service" ] || fail "cms wrong-tree refusal wrote a unit"
    printf 'JETTY_BASE=%s/jetty/base\nJETTY_PID=/var/run/rxjetty/PercussionCMS/rxjetty.pid\n' "$INSTALL_ROOT" > "/etc/default/${name}"

    : > "$CHKLOG"
    printf 'root\n' | bash "$script" "$name" install > "$EVIDENCE/cms-migration.log" 2>&1 || fail "cms legacy migration install"
    grep -q "Migrating legacy init.d-only" "$EVIDENCE/cms-migration.log" || fail "cms migration did not run"
    [ -f "/etc/systemd/system/${name}.service" ] || fail "cms migration unit missing"
    grep -q 'TimeoutStartSec=1800' "/etc/systemd/system/${name}.service" || fail "cms migration timeout"
    [ -L "/etc/systemd/system/multi-user.target.wants/${name}.service" ] || fail "cms migration not enabled"
    grep -q "${name} off" "$CHKLOG" || fail "cms migration did not chkconfig off"
    [ ! -e "/etc/rc2.d/S99${name}" ] || fail "cms migration left rc2 link"
    [ ! -e "/etc/rc0.d/K99${name}" ] || fail "cms migration left rc0 link"
    cp "$CHKLOG" "$EVIDENCE/cms-migration-chkconfig.log"

    bash "$script" "$name" uninstall || fail "cms migration uninstall"
    if leftovers "$name"; then
        fail "cms migration leftovers"
    fi

    # GH-1976 running legacy: migration must stop the live legacy process
    # via the helper's PID-file status + direct stop, never delete files
    # under a running JVM.
    cat > "/etc/init.d/${name}" <<'EOF'
#!/bin/bash
# jetty legacy start helper seed (GH-1976 migration soak)
pid_file="/var/run/rxjetty/PercussionCMS/rxjetty.pid"
case "$1" in
    status)
        pid=$(cat "$pid_file" 2>/dev/null)
        if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
            echo "Jetty running pid=$pid"; exit 0
        fi
        echo "Jetty not running"; exit 3 ;;
    stop)
        pid=$(cat "$pid_file" 2>/dev/null)
        [ -n "$pid" ] && kill "$pid" 2>/dev/null
        rm -f "$pid_file"
        exit 0 ;;
    *) exit 0 ;;
esac
EOF
    chmod 755 "/etc/init.d/${name}" || fail "cms running legacy seed chmod"
    printf 'JETTY_BASE=%s/jetty/base\nJETTY_PID=/var/run/rxjetty/PercussionCMS/rxjetty.pid\n' "$INSTALL_ROOT" > "/etc/default/${name}"
    ln -s "../init.d/${name}" "/etc/rc2.d/S99${name}"
    ln -s "../init.d/${name}" "/etc/rc0.d/K99${name}"
    chkconfig "${name}" on || fail "cms running legacy seed chkconfig on"
    mkdir -p "/var/run/rxjetty/${name}"
    sleep 600 & legacy_pid=$!
    printf '%s\n' "$legacy_pid" > "/var/run/rxjetty/${name}/rxjetty.pid"
    : > "$CHKLOG"
    printf 'root\n' | bash "$script" "$name" install > "$EVIDENCE/cms-running-migration.log" 2>&1 || fail "cms running legacy migration install"
    grep -q "Migrating legacy init.d-only" "$EVIDENCE/cms-running-migration.log" || fail "cms running migration did not run"
    if kill -0 "$legacy_pid" 2>/dev/null; then
        state=$(awk '{print $3}' "/proc/${legacy_pid}/stat" 2>/dev/null)
        [ "$state" != "Z" ] && fail "cms running legacy process not stopped by migration"
    fi
    [ -f "/etc/systemd/system/${name}.service" ] || fail "cms running migration unit missing"
    bash "$script" "$name" uninstall || fail "cms running migration uninstall"
    if leftovers "$name"; then
        fail "cms running migration leftovers"
    fi
    echo cms-ok > "$EVIDENCE/result.txt"
}

run_dts() {
    local script="${INSTALL_ROOT}/Deployment/Server/DTSProductionService.sh"
    [ -f "$script" ] || fail "missing $script"
    local name=PercussionProductionDTS

    : > "$SYSLOG"
    : > "$CHKLOG"
    bash "$script" "$name" install || fail "dts systemd install"
    [ -f "/etc/systemd/system/${name}.service" ] || fail "dts unit missing"
    grep -q 'TimeoutStartSec=1800' "/etc/systemd/system/${name}.service" || fail "dts TimeoutStartSec"
    grep -q 'StandardOutput=journal' "/etc/systemd/system/${name}.service" || fail "dts journal stdout"
    [ -L "/etc/systemd/system/multi-user.target.wants/${name}.service" ] || fail "dts not enabled"
    if grep -q "${name} on" "$CHKLOG"; then
        fail "dts systemd path dual-registered via chkconfig"
    fi
    if grep -Eq '(^| )start( |$)' "$SYSLOG"; then
        fail "dts install must not systemctl start"
    fi
    cp "/etc/systemd/system/${name}.service" "$EVIDENCE/dts-systemd.unit"

    bash "$script" "$name" uninstall || fail "dts systemd uninstall"
    if leftovers "$name"; then
        fail "dts systemd uninstall leftovers"
    fi

    : > "$SYSLOG"
    : > "$CHKLOG"
    bash "$script" "$name" install --initd > "$EVIDENCE/dts-initd-rejected.log" 2>&1 && fail "dts --initd must be rejected (GH-1976 systemd-only)"
    grep -q -- "--initd is removed" "$EVIDENCE/dts-initd-rejected.log" || fail "dts --initd rejection message missing"
    [ ! -f "/etc/systemd/system/${name}.service" ] || fail "dts --initd wrote a unit"
    [ ! -f "/etc/init.d/${name}" ] || fail "dts --initd wrote a helper"

    # GH-1976: seed a legacy init.d-only install (helper + SysV rc links, no
    # systemd unit), then a plain install must migrate it to the native unit.
    cat > "/etc/init.d/${name}" <<'EOF'
#!/bin/bash
# catalina legacy start helper seed (GH-1976 migration soak)
case "$1" in
    stop)
        if [ -n "${CATALINA_PID:-}" ] && [ -f "$CATALINA_PID" ]; then
            kill "$(cat "$CATALINA_PID")" 2>/dev/null
        fi
        exit 0 ;;
    *)
        echo "Usage: catalina.sh ( commands ... )" >&2
        echo "commands:" >&2
        echo "  run             Start Catalina in the current window" >&2
        echo "  start           Start Catalina in a separate window" >&2
        echo "  stop            Stop Catalina (waiting for the process to end) - if still running" >&2
        echo "  version         What version of tomcat are you running?" >&2
        exit 1 ;;
esac
EOF
    chmod 755 "/etc/init.d/${name}" || fail "dts legacy seed chmod"
    printf 'CATALINA_HOME=%s/Deployment/Server\nCATALINA_PID=/var/run/PercussionProductionService/PercussionProductionDTS/PercussionProductionDTS.pid\n' "$INSTALL_ROOT" > "/etc/default/${name}"
    ln -s "../init.d/${name}" "/etc/rc2.d/S99${name}"
    ln -s "../init.d/${name}" "/etc/rc0.d/K99${name}"
    chkconfig "${name}" on || fail "dts legacy seed chkconfig on"
    [ ! -f "/etc/systemd/system/${name}.service" ] || fail "dts legacy seed wrote a unit"

    # GH-1976 fail-closed: without systemd the install must abort BEFORE
    # touching the legacy install (helper/defaults/rc links survive).
    rmdir /run/systemd/system || fail "dts cannot stage no-systemd leg"
    bash "$script" "$name" install > "$EVIDENCE/dts-nosystemd.log" 2>&1 && fail "dts install without systemd must fail closed (GH-1976)"
    grep -q "systemd is required" "$EVIDENCE/dts-nosystemd.log" || fail "dts no-systemd rejection message missing"
    [ -f "/etc/init.d/${name}" ] || fail "dts fail-closed install removed legacy helper"
    [ -f "/etc/default/${name}" ] || fail "dts fail-closed install removed legacy defaults"
    [ -e "/etc/rc2.d/S99${name}" ] || fail "dts fail-closed install removed legacy rc links"
    [ ! -f "/etc/systemd/system/${name}.service" ] || fail "dts fail-closed install wrote a unit"
    mkdir -p /run/systemd/system || fail "dts cannot restore systemd dir"

    # GH-1976 ownership: a same-named legacy service from a different
    # install tree must be refused untouched (uninstall-first), not taken over.
    printf 'CATALINA_HOME=/some/other/tree/Deployment/Server\n' > "/etc/default/${name}"
    bash "$script" "$name" install > "$EVIDENCE/dts-wrongtree.log" 2>&1 && fail "dts wrong-tree legacy install must be refused (GH-1976)"
    grep -q "different install tree" "$EVIDENCE/dts-wrongtree.log" || fail "dts wrong-tree refusal message missing"
    [ -f "/etc/init.d/${name}" ] || fail "dts wrong-tree refusal removed legacy helper"
    [ -f "/etc/default/${name}" ] || fail "dts wrong-tree refusal removed legacy defaults"
    [ -e "/etc/rc2.d/S99${name}" ] || fail "dts wrong-tree refusal removed legacy rc links"
    [ ! -f "/etc/systemd/system/${name}.service" ] || fail "dts wrong-tree refusal wrote a unit"
    printf 'CATALINA_HOME=%s/Deployment/Server\nCATALINA_PID=/var/run/PercussionProductionService/PercussionProductionDTS/PercussionProductionDTS.pid\n' "$INSTALL_ROOT" > "/etc/default/${name}"

    : > "$CHKLOG"
    bash "$script" "$name" install > "$EVIDENCE/dts-migration.log" 2>&1 || fail "dts legacy migration install"
    grep -q "Migrating legacy init.d-only" "$EVIDENCE/dts-migration.log" || fail "dts migration did not run"
    [ -f "/etc/systemd/system/${name}.service" ] || fail "dts migration unit missing"
    [ -L "/etc/systemd/system/multi-user.target.wants/${name}.service" ] || fail "dts migration not enabled"
    grep -q "${name} off" "$CHKLOG" || fail "dts migration did not chkconfig off"
    [ ! -e "/etc/rc2.d/S99${name}" ] || fail "dts migration left rc2 link"
    [ ! -e "/etc/rc0.d/K99${name}" ] || fail "dts migration left rc0 link"
    cp "$CHKLOG" "$EVIDENCE/dts-migration-chkconfig.log"

    bash "$script" "$name" uninstall || fail "dts migration uninstall"
    if leftovers "$name"; then
        fail "dts migration leftovers"
    fi

    # GH-1976 running legacy: migration must stop the live legacy process
    # via CATALINA_PID + direct helper stop. The seeded helper has no
    # `status` subcommand (real catalina.sh usage text mentions "running"
    # repeatedly), so status-grep based detection would false-positive.
    cat > "/etc/init.d/${name}" <<'EOF'
#!/bin/bash
# catalina legacy start helper seed (GH-1976 migration soak)
case "$1" in
    stop)
        if [ -n "${CATALINA_PID:-}" ] && [ -f "$CATALINA_PID" ]; then
            kill "$(cat "$CATALINA_PID")" 2>/dev/null
        fi
        exit 0 ;;
    *)
        echo "Usage: catalina.sh ( commands ... )" >&2
        echo "commands:" >&2
        echo "  run             Start Catalina in the current window" >&2
        echo "  start           Start Catalina in a separate window" >&2
        echo "  stop            Stop Catalina (waiting for the process to end) - if still running" >&2
        echo "  version         What version of tomcat are you running?" >&2
        exit 1 ;;
esac
EOF
    chmod 755 "/etc/init.d/${name}" || fail "dts running legacy seed chmod"
    printf 'CATALINA_HOME=%s/Deployment/Server\nCATALINA_PID=/var/run/PercussionProductionService/PercussionProductionDTS/PercussionProductionDTS.pid\n' "$INSTALL_ROOT" > "/etc/default/${name}"
    ln -s "../init.d/${name}" "/etc/rc2.d/S99${name}"
    ln -s "../init.d/${name}" "/etc/rc0.d/K99${name}"
    chkconfig "${name}" on || fail "dts running legacy seed chkconfig on"
    mkdir -p "/var/run/PercussionProductionService/${name}"
    sleep 600 & legacy_pid=$!
    printf '%s\n' "$legacy_pid" > "/var/run/PercussionProductionService/${name}/${name}.pid"
    : > "$CHKLOG"
    bash "$script" "$name" install > "$EVIDENCE/dts-running-migration.log" 2>&1 || fail "dts running legacy migration install"
    grep -q "Migrating legacy init.d-only" "$EVIDENCE/dts-running-migration.log" || fail "dts running migration did not run"
    if kill -0 "$legacy_pid" 2>/dev/null; then
        state=$(awk '{print $3}' "/proc/${legacy_pid}/stat" 2>/dev/null)
        [ "$state" != "Z" ] && fail "dts running legacy process not stopped by migration"
    fi
    [ -f "/etc/systemd/system/${name}.service" ] || fail "dts running migration unit missing"
    bash "$script" "$name" uninstall || fail "dts running migration uninstall"
    if leftovers "$name"; then
        fail "dts running migration leftovers"
    fi
    echo dts-ok > "$EVIDENCE/result.txt"
}

case "$MODE" in
    cms) run_cms ;;
    dts) run_dts ;;
esac
echo "done ${MODE}"
