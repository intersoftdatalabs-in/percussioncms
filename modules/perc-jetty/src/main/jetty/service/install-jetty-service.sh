#!/bin/bash
# Install or uninstall Percussion CMS Jetty as a Linux service.
# GH-962: native systemd unit.
# GH-1976 (slice 4): REPLACE init.d with systemd (written ops decision recorded
# on #1976). --initd / SysV boot registration is removed; a legacy init.d-only
# install is migrated to the native unit on install. The generated
# /etc/init.d/<ServiceName> file remains only as the ExecStart/ExecStop start
# helper for the native unit (no SysV registration).
#
# Usage:
#   install-jetty-service.sh [ServiceName] install [--systemd]
#   install-jetty-service.sh [ServiceName] uninstall
#   install-jetty-service.sh [ServiceName] cleanupJBoss

SERVICE_NAME=PercussionCMS

if [ "$(id -u)" != "0" ]; then
    echo "This script must be run with sudo or as root" 1>&2
    exit 1
fi

function usage() {
    echo "Usage: $0 [ service name default : PercussionCMS ] {install | uninstall | cleanupJBoss } [--systemd]"
    echo "  --systemd  Require systemd (fail if not available)"
    echo "  --initd    Removed (GH-1976): Linux services are systemd-only; a legacy init.d-only install is migrated on install"
    exit 1
}

# Parse: optional service name, then action, then optional flags
if [ $# -lt 1 ]; then
    usage
fi

if [ "$1" != "install" ] && [ "$1" != "uninstall" ] && [ "$1" != "cleanupJBoss" ]; then
    SERVICE_NAME="$1"
    shift
fi

ACTION="$1"
shift || true

while [ $# -gt 0 ]; do
    case "$1" in
        --systemd) ;; # accepted no-op: systemd is required regardless (GH-1976)
        --initd)
            echo "--initd is removed (GH-1976): Linux services are systemd-only. Run install without --initd; a legacy init.d-only install is migrated automatically." 1>&2
            exit 1
            ;;
        *) usage ;;
    esac
    shift
done

if [ "$ACTION" == "uninstall" ]; then
    uninstall=true
elif [ "$ACTION" == "install" ]; then
    uninstall=false
elif [ "$ACTION" == "cleanupJBoss" ]; then
    cleanupJBoss=true
    uninstall=false
else
    usage
fi

# Service names are substituted into unit files; restrict to safe identifier chars.
function validate_service_name() {
    case "$1" in
        '' | *[!A-Za-z0-9_-]* | -* | _*)
            echo "Invalid service name '$1' (use letters, digits, underscore, hyphen; must start with alnum)" 1>&2
            exit 1
            ;;
    esac
}

validate_service_name "$SERVICE_NAME"

# Replace @PLACEHOLDER@ tokens without sed metacharacter issues in values.
# Args: template dest description pid_file env_file init_script
function substitute_unit_template() {
    local template="$1"
    local dest="$2"
    local _description="$3"
    local _pid_file="$4"
    local _env_file="$5"
    local _init_script="$6"
    local line
    while IFS= read -r line || [ -n "$line" ]; do
        line=${line//@SERVICE_NAME@/${SERVICE_NAME}}
        line=${line//@DESCRIPTION@/${_description}}
        line=${line//@PID_FILE@/${_pid_file}}
        line=${line//@ENV_FILE@/${_env_file}}
        line=${line//@INIT_SCRIPT@/${_init_script}}
        line=${line//@JETTY_ROOT@/${JETTY_ROOT}}
        printf '%s\n' "$line"
    done < "$template" > "$dest"
}

function is_systemd_available() {
    if [ ! -d /run/systemd/system ]; then
        return 1
    fi
    if ! command -v systemctl >/dev/null 2>&1; then
        return 1
    fi
    return 0
}

function use_systemd_install() {
    # GH-1976: systemd is the only supported Linux service registration.
    # Fail closed when systemd is absent (no init.d fallback).
    if ! is_systemd_available; then
        echo "systemd is required but not available on this host (GH-1976: init.d install removed; systemd-only)" 1>&2
        exit 1
    fi
}

function checkForJettyService() {
    currentService=
    if compgen -G "/etc/default/*" > /dev/null 2>&1; then
        while read -r line; do
            service=$(basename "${line}")
            echo "Found Jetty service $service in $line"
            # GH-1976: the legacy install being migrated is this service's own
            # defaults entry; it is torn down after pre-flight, so do not let
            # the already-set-up check below refuse the migration.
            if [ "${legacyMigration:-false}" = "true" ] && [ "$service" = "$SERVICE_NAME" ]; then
                continue
            fi
            serviceHome=$(bash -c "source ${line} >/dev/null 2>&1 ; echo \${JETTY_BASE}")
            if [ "$serviceHome" == "$JETTY_BASE" ]; then
                currentService=$service
            fi
        done < <(grep -l /etc/default/* -e 'JETTY_BASE' 2>/dev/null || true)
    fi
}

function checkForJbossService() {
    currentService=
    if ! compgen -G "/etc/init.d/*" > /dev/null 2>&1; then
        return 0
    fi
    while read -r line; do
        service=$(basename "${line}")
        echo "Found JBoss service $service in $line"
        serviceHome=$(grep "^SERVER_DIR=" /etc/init.d/${service} | cut -d "=" -f 2)
        echo "$serviceHome"
        if [ "$serviceHome" == "$rxDir" ]; then
            currentService=$service
        fi
    done < <(grep -l /etc/init.d/* -e 'RhythmyxD' 2>/dev/null || true)

    if [ ! -z "$currentService" ]; then
        if [ "$cleanupJBoss" != "true" ]; then
            echo "Warning Jboss startup /etc/init.d/${currentService} for this instance ${rxDir} exists use cleanupJBoss to remove"
            usage
        fi
        echo "Cleaning up JBoss init scripts"
        removeServiceFromStartup "$currentService"
        removeServiceScript "$currentService"
        exit 0
    fi
}

function removeServiceFromStartup() {
    echo "uninstalling SysV service $1 from startup"
    if command -v chkconfig >/dev/null 2>&1; then
        echo "Using command 'chkconfig ${1} off'"
        chkconfig "${1}" off || true
    elif command -v update-rc.d >/dev/null 2>&1; then
        echo "using command 'update-rc.d -f ${1} remove'"
        update-rc.d -f "${1}" remove || true
    else
        echo "Cannot find chkconfig or update-rc.d; removing rc?.d links if present"
    fi

    if [ -d "/etc/rc.d/rc2.d" ]; then
        rm -f /etc/rc.d/rc?.d/S??"${1}"
        rm -f /etc/rc.d/rc?.d/K??"${1}"
    fi
    if [ -d "/etc/rc2.d" ]; then
        rm -f /etc/rc?.d/S??"${1}"
        rm -f /etc/rc?.d/K??"${1}"
    fi
}

function removeSystemdUnit() {
    local name="$1"
    local unit="/etc/systemd/system/${name}.service"
    if [ -f "$unit" ] || systemctl list-unit-files "${name}.service" 2>/dev/null | grep -q "${name}.service"; then
        echo "Removing systemd unit ${name}.service"
        systemctl disable --now "${name}.service" 2>/dev/null || true
        rm -f "$unit"
        systemctl daemon-reload || true
        systemctl reset-failed "${name}.service" 2>/dev/null || true
    fi
}

function removeServiceScript() {
    echo "removing service files for $1"
    rm -f "/etc/init.d/${1}"
    rm -f "/etc/default/${1}"
    rm -f "/etc/systemd/system/${1}.service"
    rm -rf "$JETTY_RUN"
    rm -f "$JETTY_BASE/${SERVICE_NAME}.state"
}

legacyMigration=false
legacyBase=""

function validateLegacyInitdInstall() {
    # GH-1976 (slice 4): recognize a legacy init.d-only install (start helper
    # present, no systemd unit) for migration to the native unit instead of
    # refusing with "uninstall first". Ops decision recorded on #1976:
    # REPLACE init.d with systemd; reinstall required; the installer migrates
    # the existing service. READ-ONLY: marker + JETTY_BASE ownership checks
    # only. Destructive teardown runs later (teardownLegacyInitdInstall),
    # after every pre-flight check and the operator prompt succeed, so a
    # failed pre-flight leaves the working legacy service intact. A
    # pre-existing systemd unit is NOT migrated here — the caller keeps the
    # uninstall-first refusal for that case.
    local helper="/etc/init.d/${SERVICE_NAME}"
    if [ ! -f "$helper" ] || [ -f "/etc/systemd/system/${SERVICE_NAME}.service" ]; then
        return 0
    fi
    if ! grep -q "jetty" "$helper" 2>/dev/null; then
        echo "Service ${SERVICE_NAME} already installed in ${helper} but it is not a Percussion Jetty service. Remove it first." 1>&2
        exit 1
    fi
    # Ownership: only migrate a legacy install belonging to this install
    # tree (same JETTY_BASE). A same-named service from another tree on a
    # co-hosted host keeps the historical uninstall-first refusal.
    legacyBase=""
    if [ -f "/etc/default/${SERVICE_NAME}" ]; then
        legacyBase=$(bash -c "source \"/etc/default/${SERVICE_NAME}\" >/dev/null 2>&1; echo \${JETTY_BASE}" 2>/dev/null || true)
    fi
    if [ -n "$legacyBase" ] && [ "$legacyBase" != "$JETTY_BASE" ]; then
        echo "Legacy service ${SERVICE_NAME} belongs to a different install tree (JETTY_BASE=${legacyBase} != ${JETTY_BASE}). Uninstall it first." 1>&2
        exit 1
    fi
    legacyMigration=true
}

function stopLegacyJettyService() {
    # Stop a running legacy Jetty without trusting `service <name> status`:
    # on systemd hosts that delegates to `systemctl status` (which prints
    # "Active: active (running)", never "Jetty running"), and the helper
    # itself is the authority (rxjetty.sh PID-file check prints
    # "Jetty running"). Refuses (exit 1) when the service cannot be stopped.
    local helper="/etc/init.d/${SERVICE_NAME}"
    if systemctl is-active --quiet "${SERVICE_NAME}.service" 2>/dev/null; then
        echo "Legacy service still running (systemd-sysv-generator unit), shutting down...."
        if ! systemctl stop "${SERVICE_NAME}.service"; then
            echo "Failed to stop legacy service ${SERVICE_NAME}; refusing to proceed." 1>&2
            exit 1
        fi
        if systemctl is-active --quiet "${SERVICE_NAME}.service" 2>/dev/null; then
            echo "Legacy service ${SERVICE_NAME} still running after stop; refusing to proceed." 1>&2
            exit 1
        fi
        # Fall through to the helper PID check: a generated unit reporting
        # inactive while the JVM survived its ExecStop must not let
        # teardown delete files under the still-running process.
    fi
    if bash "$helper" status 2>/dev/null | grep -q "Jetty running"; then
        echo "Legacy service still running, shutting down...."
        if ! bash "$helper" stop; then
            echo "Failed to stop legacy service ${SERVICE_NAME}; refusing to proceed." 1>&2
            exit 1
        fi
        if bash "$helper" status 2>/dev/null | grep -q "Jetty running"; then
            echo "Legacy service ${SERVICE_NAME} still running after stop; refusing to proceed." 1>&2
            exit 1
        fi
    fi
}

function teardownLegacyInitdInstall() {
    # GH-1976 migration teardown: stop the legacy service, remove its SysV
    # boot registration and files; the normal install path then regenerates
    # the helper (kept for ExecStart), defaults, and the native unit. Only
    # runs when validateLegacyInitdInstall marked a migratable legacy
    # install AND all pre-flight checks + the operator prompt succeeded.
    if [ "$legacyMigration" != "true" ]; then
        return 0
    fi
    local helper="/etc/init.d/${SERVICE_NAME}"
    echo "Migrating legacy init.d-only service ${SERVICE_NAME} to systemd (GH-1976, JETTY_BASE=${legacyBase:-unknown})..."
    stopLegacyJettyService
    removeServiceFromStartup "${SERVICE_NAME}"
    rm -f "$helper" "/etc/default/${SERVICE_NAME}" "${JETTY_RUN}/rxjetty.pid" "${JETTY_BASE}/${SERVICE_NAME}.state"
}

function installInitScriptAndDefaults() {
    echo "setting up pid folder ${JETTY_RUN} ownership user=${RX_USER} group=${RX_GROUP}"
    mkdir -p "${JETTY_RUN}"
    mkdir -p "/var/run/rxjetty/${SERVICE_NAME}"
    chown -R "${RX_USER}:${RX_GROUP}" "/var/run/rxjetty/${SERVICE_NAME}"
    chown -R "${RX_USER}:${RX_GROUP}" "${JETTY_RUN}"
    chmod -R ugo+rw "/var/run/rxjetty/${SERVICE_NAME}"

    local template="${JETTY_DEFAULTS}/bin/rxjetty.sh"
    if [ ! -f "$template" ]; then
        echo "Missing Jetty service template: $template" 1>&2
        exit 1
    fi
    echo "Installing start helper to /etc/init.d/${SERVICE_NAME}"
    sed -e "s/\${rxjetty_service}/$SERVICE_NAME/" "$template" > "/etc/init.d/${SERVICE_NAME}"
    chmod 755 "/etc/init.d/${SERVICE_NAME}"

    # /etc/default must be shell-sourceable (no shell commands mixed into env file)
    cat > "/etc/default/${SERVICE_NAME}" <<EOF
JAVA_HOME=${JAVA_HOME}
JAVA=${JAVA_HOME}/bin/java
JETTY_HOME=${JETTY_HOME}
JETTY_BASE=${JETTY_BASE}
JETTY_DEFAULTS=${JETTY_DEFAULTS}
JETTY_CONF=${JETTY_CONF}
JETTY_START_LOG=${JETTY_BASE}/logs/start.log
JAVA_OPTIONS="-XX:+DisableAttachMechanism -Drxdeploydir=${rxDir} -Djetty_perc_defaults=${JETTY_DEFAULTS} -Djna.library.path=${rxDir}/bin"
LD_LIBRARY_PATH=${rxDir}/bin${LD_LIBRARY_PATH:+:${LD_LIBRARY_PATH}}
JETTY_RUN=${JETTY_RUN}
JETTY_PID=${JETTY_RUN}/rxjetty.pid
JETTY_ARGS="--include-jetty-dir=${JETTY_DEFAULTS}"
JETTY_USER=${RX_USER}
EOF

    echo "Wrote /etc/default/${SERVICE_NAME}"
    cat "/etc/default/${SERVICE_NAME}"
}

function installSystemdUnit() {
    local unit_template
    unit_template="$(dirname "$(readlink -f "$0")")/percussion-cms.service.in"
    if [ ! -f "$unit_template" ]; then
        echo "Missing systemd unit template: $unit_template" 1>&2
        exit 1
    fi
    local unit_path="/etc/systemd/system/${SERVICE_NAME}.service"
    local pid_file="${JETTY_RUN}/rxjetty.pid"
    local env_file="/etc/default/${SERVICE_NAME}"
    local init_script="/etc/init.d/${SERVICE_NAME}"
    local description="Percussion CMS Jetty (${SERVICE_NAME})"

    echo "Installing systemd unit ${unit_path}"
    substitute_unit_template "$unit_template" "$unit_path" \
        "$description" "$pid_file" "$env_file" "$init_script"
    chmod 644 "$unit_path"

    systemctl daemon-reload
    systemctl enable "${SERVICE_NAME}.service"
    echo "Enabled ${SERVICE_NAME}.service (not started). Start with: systemctl start ${SERVICE_NAME}"
}

distVersion=$(cat /proc/version 2>&1 || true)

JETTY_ROOT=$(dirname "$(dirname "$(readlink -f "$0")")")
JETTY_HOME=${JETTY_ROOT}/upstream
JETTY_BASE=${JETTY_ROOT}/base
JETTY_DEFAULTS=${JETTY_ROOT}/defaults
rxDir=$(dirname "${JETTY_ROOT}")
RX_USER=$(ls -ld "${rxDir}" | awk '{print $3}')
RX_GROUP=$(ls -ld "${rxDir}" | awk '{print $4}')
JETTY_RUN=/var/run/rxjetty/${SERVICE_NAME}

if [ "$uninstall" != "true" ]; then
    # ----- install -----
    # cleanupJBoss installs nothing (it only removes legacy JBoss scripts),
    # so it gets its own branch: never gated on systemd, and it must never
    # trigger legacy Jetty migration, the systemd-unit refusal, or fall
    # through into a Jetty install. checkForJbossService exits 0 itself
    # after cleaning up a found JBoss service.
    if [ "$cleanupJBoss" = "true" ]; then
        checkForJbossService
        exit 0
    fi

    # GH-1976 fail-closed: require systemd BEFORE any mutation (legacy
    # migration, helper/defaults writes, tree chown) so a non-systemd host
    # keeps a working legacy service untouched instead of aborting midway.
    use_systemd_install

    if [ -f "/etc/systemd/system/${SERVICE_NAME}.service" ]; then
        echo "Service ${SERVICE_NAME} already installed (systemd unit present). Uninstall first."
        exit 1
    fi
    # GH-1976: a legacy init.d-only install (helper, no unit) is migrated
    # in place instead of requiring a manual uninstall first. Validation is
    # read-only here; destructive teardown runs after all pre-flight checks
    # below (checkForJbossService/JettyService, java resolution, operator
    # prompt, template checks) succeed.
    validateLegacyInitdInstall

    checkForJbossService
    checkForJettyService
    if [ ! -z "$currentService" ]; then
        echo "A service with configuration at /etc/default/${currentService} is already set up for this instance. Remove it first."
        exit 1
    fi

    echo "JETTY_ROOT=${JETTY_ROOT}"
    echo "rxDir=${rxDir}"

    # GH-991 / issue #1340: install-time selection wrote <installRoot>/java.properties.
    # Service install MUST use resolve-java-home (java.properties > env > optional
    # legacy JRE|JRE64 > PATH > fail, major 25+). Do NOT require <installRoot>/JRE
    # and do NOT soft-fail into an unvalidated JRE/JRE64 path.
    # See specs/991-system-java-home/contracts/java-home-resolution.md.
    RESOLVER="${JETTY_ROOT}/resolve-java-home.sh"
    if [ ! -f "$RESOLVER" ] || [ ! -r "$RESOLVER" ]; then
        echo "Missing ${RESOLVER}. Re-run the CMS installer or restore resolve-java-home.sh under jetty/." 1>&2
        exit 1
    fi
    # Source into this shell (NOT a subshell) so JAVA_HOME / JAVA / RESOLVE_SOURCE
    # propagate. Hard-fail on resolve failure — the helper prints sources tried.
    # shellcheck disable=SC1090
    source "$RESOLVER" "${rxDir}" || exit 1
    if [ -z "${JAVA_HOME:-}" ] || [ ! -x "${JAVA_HOME}/bin/java" ]; then
        echo "resolve-java-home did not set a usable JAVA_HOME; check ${rxDir}/java.properties or JAVA_HOME." 1>&2
        exit 1
    fi
    echo "Service Java home resolved via ${RESOLVE_SOURCE:-unknown}: ${JAVA_HOME}"

    if [ -f "${JETTY_BASE}/etc/jetty.conf" ]; then
        JETTY_CONF=${JETTY_BASE}/etc/jetty.conf
    else
        JETTY_CONF=${JETTY_DEFAULTS}/etc/jetty.conf
    fi

    echo "Please identify the user id that the percussion service should run as: <default: root>"
    read -r suppliedUser
    if [ -z "$suppliedUser" ]; then
        suppliedUser=root
    fi
    echo "Using user id: ${suppliedUser}"

    # GH-1976 pre-flight: both templates must exist before legacy teardown
    # destroys the working legacy install. Teardown also runs before the
    # rx_user.id write and tree chown below, so a refused stop leaves the
    # legacy install (service, files, ownership) untouched.
    if [ ! -f "${JETTY_DEFAULTS}/bin/rxjetty.sh" ]; then
        echo "Missing Jetty service template: ${JETTY_DEFAULTS}/bin/rxjetty.sh" 1>&2
        exit 1
    fi
    unit_template="$(dirname "$(readlink -f "$0")")/percussion-cms.service.in"
    if [ ! -f "$unit_template" ]; then
        echo "Missing systemd unit template: $unit_template" 1>&2
        exit 1
    fi

    # GH-1976: all pre-flight checks and the operator prompt succeeded —
    # now stop/remove the legacy init.d-only install (no-op when none).
    teardownLegacyInitdInstall

    echo "Generating ${rxDir}/rx_user.id file"
    echo "SYSTEM_USER_ID=${suppliedUser}" > "${rxDir}/rx_user.id"
    RX_USER=${suppliedUser}
    RX_GROUP=${suppliedUser}
    echo "Ensuring permissions match top level ${rxDir} folder user=${RX_USER} group=${RX_GROUP}"
    chown -R "${RX_USER}:${RX_GROUP}" "${rxDir}"

    installInitScriptAndDefaults

    if [ -x "/etc/init.d/${SERVICE_NAME}" ]; then
        "/etc/init.d/${SERVICE_NAME}" check || true
    fi

    if use_systemd_install; then
        echo "Detected systemd — installing native unit (init.d helper kept for ExecStart; SysV boot registration skipped)"
        installSystemdUnit
        echo "********"
        echo "  Start:  systemctl start ${SERVICE_NAME}"
        echo "  Stop:   systemctl stop ${SERVICE_NAME}"
        echo "  Status: systemctl status ${SERVICE_NAME}"
        echo "  Logs:   journalctl -u ${SERVICE_NAME} -n 100 --no-pager"
        echo "  Also:   ${JETTY_BASE}/logs/ (application Log4j2)"
        echo "  TimeoutStartSec=1800 (30m) — override with: systemctl edit ${SERVICE_NAME}"
        echo "********"
    fi

else
    # ----- uninstall -----
    echo "Checking for installed service ${SERVICE_NAME}"
    had_systemd=false
    had_initd=false

    if [ -f "/etc/systemd/system/${SERVICE_NAME}.service" ]; then
        had_systemd=true
        if systemctl is-active --quiet "${SERVICE_NAME}.service" 2>/dev/null; then
            echo "Stopping systemd unit ${SERVICE_NAME}"
            systemctl stop "${SERVICE_NAME}.service" || true
        fi
        removeSystemdUnit "${SERVICE_NAME}"
    fi

    if [ -f "/etc/init.d/${SERVICE_NAME}" ]; then
        had_initd=true
        if cat "/etc/init.d/${SERVICE_NAME}" | grep -q "jetty"; then
            echo "Found service installed to /etc/init.d/${SERVICE_NAME}"
        else
            echo "Service installed to /etc/init.d/${SERVICE_NAME} is not a Rhythmyx Jetty Service"
            exit 1
        fi
        # Stop via systemctl/helper directly (never `service ... status`,
        # which delegates to systemctl on systemd hosts and would miss a
        # running legacy Jetty); refuses rather than deleting files under
        # a still-running JVM.
        stopLegacyJettyService
        removeServiceFromStartup "${SERVICE_NAME}"
    fi

    if [ "$had_systemd" != "true" ] && [ "$had_initd" != "true" ]; then
        echo "Service $SERVICE_NAME not installed"
        exit 1
    fi

    removeServiceScript "${SERVICE_NAME}"
    systemctl daemon-reload 2>/dev/null || true
fi

echo "done"
