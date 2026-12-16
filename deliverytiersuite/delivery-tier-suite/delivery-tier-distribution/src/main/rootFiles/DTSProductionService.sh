#!/bin/bash
# Install or uninstall Percussion Production DTS as a Linux service.
# GH-962: native systemd unit.
# GH-1976 (slice 4): REPLACE init.d with systemd (written ops decision recorded
# on #1976). --initd / SysV boot registration is removed; a legacy init.d-only
# install is migrated on install. The generated /etc/init.d/<ServiceName> file
# remains only as the ExecStart/ExecStop start helper for the native unit
# (no SysV registration).
#
# Usage:
#   DTSProductionService.sh [ServiceName] install [--systemd]
#   DTSProductionService.sh [ServiceName] uninstall

echo "Script To Install Production DTS Linux Service."

SERVICE_NAME=PercussionProductionDTS
VARIANT=production
PID_BASENAME=PercussionProductionDTS.pid
RUN_PARENT=/var/run/PercussionProductionService
CATALINA_MARKER=catalina

if [ "$(id -u)" != "0" ]; then
	echo "This script must be run with sudo or as root" 1>&2
	exit 1
fi

function usage() {
	echo "Usage: $0 [ Service name default : PercussionProductionDTS ] {install | uninstall} [--systemd]"
	exit 1
}

if [ $# -lt 1 ]; then
	usage
fi

if [ "$1" != "install" ] && [ "$1" != "uninstall" ]; then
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
else
	usage
fi

function validate_service_name() {
	case "$1" in
		'' | *[!A-Za-z0-9_-]* | -* | _*)
			echo "Invalid service name '$1' (use letters, digits, underscore, hyphen; must start with alnum)" 1>&2
			exit 1
			;;
	esac
}

validate_service_name "$SERVICE_NAME"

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
		printf '%s\n' "$line"
	done < "$template" > "$dest"
}

function is_systemd_available() {
	[ -d /run/systemd/system ] && command -v systemctl >/dev/null 2>&1
}

function use_systemd_install() {
	# GH-1976: systemd is the only supported Linux service registration.
	# Fail closed when systemd is absent (no init.d fallback).
	if ! is_systemd_available; then
		echo "systemd is required but not available on this host (GH-1976: init.d install removed; systemd-only)" 1>&2
		exit 1
	fi
}

function abspath() {
	if [ -d "$1" ]; then
		(cd "$1" && pwd)
	elif [ -f "$1" ]; then
		if [[ $1 = /* ]]; then
			echo "$1"
		elif [[ $1 == */* ]]; then
			echo "$(cd "${1%/*}" && pwd)/${1##*/}"
		else
			echo "$(pwd)/$1"
		fi
	fi
}

function checkForDTSService() {
	currentService=
	if ! compgen -G "/etc/default/*" >/dev/null 2>&1; then
		return 0
	fi
	while read -r line; do
		service=$(basename "${line}")
		echo "Found DTS service $service in $line"
		# GH-1976: the legacy install being migrated is this service's own
		# defaults entry; it is torn down after pre-flight, so do not let
		# the already-starts-this-CATALINA_HOME check below refuse it.
		if [ "${legacyMigration:-false}" = "true" ] && [ "$service" = "$SERVICE_NAME" ]; then
			continue
		fi
		serviceHome=$(bash -c "source ${line} >/dev/null 2>&1 ; echo \${CATALINA_HOME}")
		if [ "$serviceHome" == "$CATALINA_HOME" ]; then
			currentService=${service}
		fi
	done < <(grep -l /etc/default/* -e 'CATALINA_HOME' 2>/dev/null || true)
}

function removeServiceFromStartup() {
	echo "Uninstalling SysV service $1 from startup"
	if command -v chkconfig >/dev/null 2>&1; then
		chkconfig "${1}" off || true
	elif command -v update-rc.d >/dev/null 2>&1; then
		update-rc.d -f "${1}" remove || true
	fi
	if [ -d "/etc/rc.d/rc2.d" ]; then
		rm -f /etc/rc.d/rc?.d/S??"${1}" /etc/rc.d/rc?.d/K??"${1}"
	fi
	if [ -d "/etc/rc2.d" ]; then
		rm -f /etc/rc?.d/S??"${1}" /etc/rc?.d/K??"${1}"
	fi
}

function removeSystemdUnit() {
	local name="$1"
	local unit="/etc/systemd/system/${name}.service"
	if [ -f "$unit" ]; then
		echo "Removing systemd unit ${name}.service"
		systemctl disable --now "${name}.service" 2>/dev/null || true
		rm -f "$unit"
		systemctl daemon-reload || true
		systemctl reset-failed "${name}.service" 2>/dev/null || true
	fi
}

function removeServiceScript() {
	echo "Removing files for ${SERVICE_NAME}"
	rm -f "/etc/init.d/${SERVICE_NAME}"
	rm -f "/etc/default/${SERVICE_NAME}"
	rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
	rm -rf "${TOMCAT_RUN}"
}

legacyMigration=false
legacyCatalinaHome=""

function validateLegacyInitdInstall() {
	# GH-1976 (slice 4): recognize a legacy init.d-only install (helper
	# present, no systemd unit) for migration to the native unit instead of
	# refusing with "uninstall first". Ops decision recorded on #1976:
	# REPLACE init.d with systemd; reinstall required; the installer
	# migrates the existing service. READ-ONLY: marker + CATALINA_HOME
	# ownership checks only. Destructive teardown runs later
	# (teardownLegacyInitdInstall), after every pre-flight check succeeds,
	# so a failed pre-flight leaves the working legacy service intact. A
	# pre-existing systemd unit is NOT migrated here - the caller keeps
	# the uninstall-first refusal for that case.
	local helper="/etc/init.d/${SERVICE_NAME}"
	if [ ! -f "$helper" ] || [ -f "/etc/systemd/system/${SERVICE_NAME}.service" ]; then
		return 0
	fi
	if ! grep -q "${CATALINA_MARKER}" "$helper" 2>/dev/null; then
		echo "Service ${SERVICE_NAME} already installed in ${helper} but it is not a Percussion DTS service. Remove it first." 1>&2
		exit 1
	fi
	# Ownership: only migrate a legacy install belonging to this install
	# tree (same CATALINA_HOME). A same-named service from another tree on
	# a co-hosted host keeps the historical uninstall-first refusal.
	legacyCatalinaHome=""
	if [ -f "/etc/default/${SERVICE_NAME}" ]; then
		legacyCatalinaHome=$(bash -c "source \"/etc/default/${SERVICE_NAME}\" >/dev/null 2>&1; echo \${CATALINA_HOME}" 2>/dev/null || true)
	fi
	if [ -n "$legacyCatalinaHome" ] && [ "$legacyCatalinaHome" != "$CATALINA_HOME" ]; then
		echo "Legacy service ${SERVICE_NAME} belongs to a different install tree (CATALINA_HOME=${legacyCatalinaHome} != ${CATALINA_HOME}). Uninstall it first." 1>&2
		exit 1
	fi
	legacyMigration=true
}

function legacyCatalinaPidFile() {
	# CATALINA_PID from the legacy defaults file, falling back to the
	# standard run location. Parsed, not sourced: the defaults file is
	# only read here, the stop subshell below sources it on purpose.
	local pid_file=""
	if [ -f "/etc/default/${SERVICE_NAME}" ]; then
		pid_file=$(grep -E '^[[:space:]]*(export[[:space:]]+)?CATALINA_PID=' "/etc/default/${SERVICE_NAME}" 2>/dev/null | head -n 1 | cut -d '=' -f 2- | sed -e "s/^[[:space:]'\"]*//" -e "s/[[:space:]'\"]*$//")
	fi
	if [ -z "$pid_file" ] || { [ ! -f "$pid_file" ] && [ -f "${TOMCAT_RUN}/${PID_BASENAME}" ]; }; then
		pid_file="${TOMCAT_RUN}/${PID_BASENAME}"
	fi
	printf '%s\n' "$pid_file"
}

function legacyPidAlive() {
	# $1 = pid: alive means kill -0 succeeds and the process is not a
	# zombie (a zombie is already stopped; its parent simply has not
	# reaped it yet, e.g. a session leader that is slow to wait()).
	local pid="$1"
	[ -n "$pid" ] || return 1
	kill -0 "$pid" 2>/dev/null || return 1
	local state=""
	if [ -r "/proc/${pid}/stat" ]; then
		state=$(awk '{print $3}' "/proc/${pid}/stat" 2>/dev/null || true)
	fi
	[ "$state" != "Z" ]
}

function stopLegacyDtsService() {
	# Stop a running legacy DTS Tomcat without trusting
	# `${serviceCmd} status | grep -qi running`: catalina.sh has no
	# `status` subcommand and its usage text contains "running" (always
	# false-positive), while on systemd hosts `service` delegates to
	# `systemctl status` ("inactive (dead)" for an init.d-started
	# process). Use `systemctl is-active` for a generated unit, else the
	# CATALINA_PID file + a direct helper stop. Refuses (exit 1) when the
	# service cannot be stopped.
	local helper="/etc/init.d/${SERVICE_NAME}"
	if systemctl is-active --quiet "${SERVICE_NAME}.service" 2>/dev/null; then
		echo "Legacy service still running (systemd-sysv-generator unit), stopping...."
		if ! systemctl stop "${SERVICE_NAME}.service"; then
			echo "Failed to stop legacy service ${SERVICE_NAME}; refusing to proceed." 1>&2
			exit 1
		fi
		if systemctl is-active --quiet "${SERVICE_NAME}.service" 2>/dev/null; then
			echo "Legacy service ${SERVICE_NAME} still running after stop; refusing to proceed." 1>&2
			exit 1
		fi
		# Fall through to the PID check: a generated unit reporting
		# inactive while Tomcat survived its ExecStop must not let
		# teardown delete files under the still-running process.
	fi
	local pid_file pid
	pid_file="$(legacyCatalinaPidFile)"
	pid=""
	if [ -n "$pid_file" ] && [ -f "$pid_file" ]; then
		pid=$(tr -d ' \t\r\n' < "$pid_file")
	fi
	if legacyPidAlive "$pid"; then
		echo "Legacy service still running (pid ${pid}), stopping...."
		if ! (
			. "/etc/default/${SERVICE_NAME}" >/dev/null 2>&1 || true
			export CATALINA_PID="$pid_file"
			export CATALINA_HOME="${CATALINA_HOME}"
			[ -n "${JAVA_HOME:-}" ] && export JAVA_HOME="${JAVA_HOME}"
			"${helper}" stop 30
		); then
			echo "Failed to stop legacy service ${SERVICE_NAME}; refusing to proceed." 1>&2
			exit 1
		fi
		if legacyPidAlive "$pid"; then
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
	# install AND all pre-flight checks succeeded.
	if [ "$legacyMigration" != "true" ]; then
		return 0
	fi
	local helper="/etc/init.d/${SERVICE_NAME}"
	echo "Migrating legacy init.d-only service ${SERVICE_NAME} to systemd (GH-1976, CATALINA_HOME=${legacyCatalinaHome:-unknown})..."
	stopLegacyDtsService
	removeServiceFromStartup "${SERVICE_NAME}"
	rm -f "$helper" "/etc/default/${SERVICE_NAME}" "${TOMCAT_RUN}/${PID_BASENAME}"
}

function prependLsbHeader() {
	# GH-7324: systemctl enable syncs a same-named SysV script via
	# systemd-sysv-install (update-rc.d), which aborts without LSB
	# Default-Start runlevels and fails the whole enable. catalina.sh
	# carries no LSB block, so prepend one (same shape as the CMS
	# rxjetty.sh template). $1 is the Short-Description.
	local helper="/etc/init.d/${SERVICE_NAME}"
	local description="$1"
	local tmp
	tmp="$(mktemp)" || exit 1
	{
		head -n 1 "$helper"
		cat <<EOF
### BEGIN INIT INFO
# Provides:          ${SERVICE_NAME}
# Required-Start:    \$remote_fs \$syslog
# Required-Stop:     \$remote_fs \$syslog
# Default-Start:     2 3 4 5
# Default-Stop:      0 1 6
# Short-Description: ${description}
### END INIT INFO
EOF
		tail -n +2 "$helper"
	} > "$tmp"
	cat "$tmp" > "$helper"
	rm -f "$tmp"
}

function installInitScriptAndDefaults() {
	echo "Setting up pid folder ${TOMCAT_RUN} user=${RX_USER} group=${RX_GROUP}"
	mkdir -p "${TOMCAT_RUN}"
	chown -R "${RX_USER}:${RX_GROUP}" "${TOMCAT_RUN}"

	if [ ! -f "${CATALINA_HOME}/bin/catalina.sh" ]; then
		echo "Missing ${CATALINA_HOME}/bin/catalina.sh" 1>&2
		exit 1
	fi

	echo "Installing start helper to /etc/init.d/${SERVICE_NAME}"
	# Fresh file each install (avoid append corruption from re-runs)
	sed -e "s/\${PercussionProductionDTS_service}/${SERVICE_NAME}/" \
		"${CATALINA_HOME}/bin/catalina.sh" > "/etc/init.d/${SERVICE_NAME}"
	# Ensure env is set early in the helper script
	sed -i "2 a CATALINA_HOME=${CATALINA_HOME}" "/etc/init.d/${SERVICE_NAME}"
	sed -i "3 a JAVA_HOME=${JAVA_HOME}" "/etc/init.d/${SERVICE_NAME}"
	prependLsbHeader "Percussion Production DTS (${SERVICE_NAME})"
	chmod 755 "/etc/init.d/${SERVICE_NAME}"

	# EnvironmentFile-safe defaults (no shell commands)
	cat > "/etc/default/${SERVICE_NAME}" <<EOF
JAVA_HOME=${JAVA_HOME}
JRE_HOME=${JAVA_HOME}
CATALINA_HOME=${CATALINA_HOME}
CATALINA_BASE=${CATALINA_HOME}
CATALINA_OUT=${CATALINA_HOME}/logs/catalina.log
CATALINA_PID=${TOMCAT_RUN}/${PID_BASENAME}
CATALINA_OPTS=-XX:-UseBASE64Intrinsics
EOF

	echo "Wrote /etc/default/${SERVICE_NAME}"
	cat "/etc/default/${SERVICE_NAME}"
}

function installSystemdUnit() {
	local unit_template
	unit_template="$(dirname "$(abspath "$0")")/dts-tomcat.service.in"
	if [ ! -f "$unit_template" ]; then
		echo "Missing systemd unit template: $unit_template" 1>&2
		exit 1
	fi
	local unit_path="/etc/systemd/system/${SERVICE_NAME}.service"
	local pid_file="${TOMCAT_RUN}/${PID_BASENAME}"
	local env_file="/etc/default/${SERVICE_NAME}"
	local init_script="/etc/init.d/${SERVICE_NAME}"
	local description="Percussion Production DTS Tomcat (${SERVICE_NAME})"

	echo "Installing systemd unit ${unit_path}"
	substitute_unit_template "$unit_template" "$unit_path" \
		"$description" "$pid_file" "$env_file" "$init_script"
	chmod 644 "$unit_path"
	systemctl daemon-reload
	systemctl enable "${SERVICE_NAME}.service"
	echo "Enabled ${SERVICE_NAME}.service (not started). Start with: systemctl start ${SERVICE_NAME}"
}

distVersion=$(cat /proc/version 2>&1 || true)
# Service script is installed at <InstallRoot>/Deployment/Server/ (see installDts.xml).
CATALINA_HOME=$(dirname "$(abspath "$0")")
EXECUTABLE="${CATALINA_HOME}/bin/catalina.sh"
# Product surface root: two levels up from Server. Holds resolve-java-home.sh and
# (after install-time selection) java.properties — not a mandatory JRE folder.
INSTALL_ROOT="$(cd "${CATALINA_HOME}/../.." && pwd)"
# Deployment parent for chown only (do not chown the whole CMS tree when co-located).
rxDir="$(cd "${CATALINA_HOME}/.." && pwd)"
RX_USER=$(ls -ld "${INSTALL_ROOT}" | awk '{print $3}')
RX_GROUP=$(ls -ld "${INSTALL_ROOT}" | awk '{print $4}')
TOMCAT_RUN=${RUN_PARENT}/${SERVICE_NAME}

if [ "$uninstall" != "true" ]; then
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
	# below (checkForDTSService, java resolution, catalina/template checks).
	validateLegacyInitdInstall

	checkForDTSService
	if [ -n "${currentService}" ]; then
		echo "A service at /etc/default/${currentService} already starts this CATALINA_HOME. Remove it first."
		exit 1
	fi

	echo "CATALINA_HOME=${CATALINA_HOME}"
	echo "INSTALL_ROOT=${INSTALL_ROOT}"
	echo "rxDir=${rxDir}"

	# GH-991 / issue #1340: operators pick Java at install time; the preinstall
	# writes <INSTALL_ROOT>/java.properties. Runtime and service install MUST
	# use resolve-java-home (java.properties > env > optional legacy JRE/JRE64 >
	# PATH > fail). Do NOT require <INSTALL_ROOT>/JRE and do NOT soft-fail into
	# an unvalidated JRE path. See specs/991-system-java-home/contracts/.
	RESOLVER="${INSTALL_ROOT}/resolve-java-home.sh"
	if [ ! -f "$RESOLVER" ] || [ ! -r "$RESOLVER" ]; then
		echo "Missing ${RESOLVER}. Re-run the DTS installer or copy resolve-java-home.sh next to TomcatStartup.sh." 1>&2
		exit 1
	fi
	# Source into this shell (NOT a subshell) so JAVA_HOME / JAVA / RESOLVE_SOURCE
	# propagate. Hard-fail on resolve failure — the helper already prints the
	# sources tried and required major 25+.
	# shellcheck disable=SC1090
	source "$RESOLVER" "${INSTALL_ROOT}" || exit 1
	if [ -z "${JAVA_HOME:-}" ] || [ ! -x "${JAVA_HOME}/bin/java" ]; then
		echo "resolve-java-home did not set a usable JAVA_HOME; check ${INSTALL_ROOT}/java.properties or JAVA_HOME." 1>&2
		exit 1
	fi
	echo "Service Java home resolved via ${RESOLVE_SOURCE:-unknown}: ${JAVA_HOME}"

	# GH-1976 pre-flight: catalina.sh and the unit template must exist before
	# legacy teardown destroys the working legacy install.
	if [ ! -f "${CATALINA_HOME}/bin/catalina.sh" ]; then
		echo "Missing ${CATALINA_HOME}/bin/catalina.sh" 1>&2
		exit 1
	fi
	unit_template="$(dirname "$(abspath "$0")")/dts-tomcat.service.in"
	if [ ! -f "$unit_template" ]; then
		echo "Missing systemd unit template: $unit_template" 1>&2
		exit 1
	fi

	# GH-1976: all pre-flight checks succeeded — now stop/remove the legacy
	# init.d-only install (no-op when none).
	teardownLegacyInitdInstall

	echo "Ensuring permissions on ${rxDir} user=${RX_USER} group=${RX_GROUP}"
	chown -R "${RX_USER}:${RX_GROUP}" "${rxDir}"

	installInitScriptAndDefaults

	if use_systemd_install; then
		echo "Detected systemd — installing native unit (SysV boot registration skipped)"
		installSystemdUnit
		echo "********"
		echo "  Start:  systemctl start ${SERVICE_NAME}"
		echo "  Stop:   systemctl stop ${SERVICE_NAME}"
		echo "  Status: systemctl status ${SERVICE_NAME}"
		echo "  Logs:   journalctl -u ${SERVICE_NAME} -n 100 --no-pager"
		echo "  Also:   ${CATALINA_HOME}/logs/"
		echo "  TimeoutStartSec=1800 — override: systemctl edit ${SERVICE_NAME}"
		echo "********"
	fi
else
	echo "Uninstalling ${SERVICE_NAME}"
	had_systemd=false
	had_initd=false

	if [ -f "/etc/systemd/system/${SERVICE_NAME}.service" ]; then
		had_systemd=true
		if systemctl is-active --quiet "${SERVICE_NAME}.service" 2>/dev/null; then
			systemctl stop "${SERVICE_NAME}.service" || true
		fi
		removeSystemdUnit "${SERVICE_NAME}"
	fi

	if [ -f "/etc/init.d/${SERVICE_NAME}" ]; then
		had_initd=true
		if ! grep -q "${CATALINA_MARKER}" "/etc/init.d/${SERVICE_NAME}"; then
			echo "Service at /etc/init.d/${SERVICE_NAME} is not a Percussion Production DTS service"
			exit 1
		fi
		# Stop via systemctl/CATALINA_PID + direct helper (never
		# `${serviceCmd} status`, whose output false-positives on
		# catalina.sh usage text); refuses rather than deleting files
		# under a still-running Tomcat.
		stopLegacyDtsService
		removeServiceFromStartup "${SERVICE_NAME}"
	fi

	if [ "$had_systemd" != "true" ] && [ "$had_initd" != "true" ]; then
		echo "Service ${SERVICE_NAME} not installed"
		exit 1
	fi

	removeServiceScript
	systemctl daemon-reload 2>/dev/null || true
fi

echo "Done"
