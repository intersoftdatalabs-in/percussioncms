/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.jetty.service;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * GH-962 / GH-1976: installer script contracts (systemd-only, no dual-register).
 *
 * <p>Structural tests that verify the shipped {@code install-jetty-service.sh} honors the
 * systemd-only contract: the installer registers a native unit, skips SysV / chkconfig
 * registration, rejects the removed {@code --initd} flag, and migrates a legacy init.d-only
 * install on install. The uninstall path tracks which registration mechanism was used so
 * cleanup is symmetric with install. Tests are read-only on the script source; they do not
 * actually install or uninstall services.
 */
class InstallJettyServiceScriptTest {

  private static final Path INSTALL_SCRIPT =
      Path.of("src", "main", "jetty", "service", "install-jetty-service.sh");

  private static String script;

  @BeforeAll
  static void load() throws Exception {
    assertTrue(
        Files.isRegularFile(INSTALL_SCRIPT), () -> "missing " + INSTALL_SCRIPT.toAbsolutePath());
    script = Files.readString(INSTALL_SCRIPT, StandardCharsets.UTF_8);
  }

  @Test
  void script_detectsSystemdAndInstallsUnit() {
    assertTrue(script.contains("is_systemd_available"), "systemd detection helper");
    assertTrue(script.contains("/run/systemd/system"), "systemd runtime dir check");
    assertTrue(script.contains("installSystemdUnit"), "native unit install");
    assertTrue(script.contains("percussion-cms.service.in"), "unit template name");
    assertTrue(script.contains("substitute_unit_template"), "safe placeholder substitution");
    assertTrue(script.contains("validate_service_name"), "service name validation");
    assertTrue(script.contains("systemctl enable"), "enable unit");
    assertTrue(script.contains("systemctl daemon-reload"), "daemon-reload");
  }

  @Test
  void script_uninstallTracksHadSystemdAndInitd() {
    assertTrue(script.contains("had_systemd=true") || script.contains("had_systemd=false"));
    assertTrue(script.contains("had_initd"));
    assertTrue(script.contains("had_systemd") && script.contains("had_initd"));
  }

  @Test
  void script_skipsSysVEnableOnSystemdPath() {
    // GH-1976: SysV boot registration path is removed entirely (systemd-only).
    assertFalse(script.contains("enableSysV"), "no SysV enable path (GH-1976 removed)");
    assertTrue(script.contains("use_systemd_install"), "selection helper");
    // Ensure systemd branch message documents skipping SysV boot registration
    assertTrue(
        script.contains("SysV boot registration skipped")
            || script.contains("SysV boot registration"),
        "document no dual-register");
  }

  @Test
  void script_rejectsInitdFlagAndMigratesLegacyInstall() {
    assertTrue(script.contains("--initd is removed"), "--initd removed rejection (GH-1976)");
    assertTrue(script.contains("--systemd"), "force systemd flag");
    assertTrue(script.contains("validateLegacyInitdInstall"), "legacy init.d-only validation");
    assertTrue(script.contains("teardownLegacyInitdInstall"), "legacy init.d-only teardown");
    assertTrue(script.contains("Migrating legacy init.d-only"), "migration log line");
    assertFalse(script.contains("function enableSysV"), "SysV registration removed");
    assertTrue(script.contains("removeSystemdUnit"), "uninstall systemd unit");
    assertTrue(
        script.contains("disable --now") || script.contains("systemctl disable"), "disable unit");
  }

  @Test
  void script_legacyMigrationValidatesBeforeTeardownAndStopsSafely() {
    // Read-only validation (marker + JETTY_BASE ownership) is split from
    // destructive teardown: teardown runs only after checkForJbossService,
    // checkForJettyService, java resolution, the operator prompt, and the
    // template checks, so a failed pre-flight leaves the legacy service up.
    assertTrue(script.contains("function validateLegacyInitdInstall()"), "read-only validation");
    assertTrue(script.contains("function teardownLegacyInitdInstall()"), "deferred teardown");
    int prompt = script.indexOf("read -r suppliedUser");
    int teardown = script.indexOf("\n    teardownLegacyInitdInstall\n");
    assertTrue(prompt > 0 && teardown > prompt, "teardown after operator prompt");
    // Stop detection must not trust `service <name> status` (delegates to
    // systemctl on systemd hosts): is-active first, then the helper's own
    // PID-file status, verified after stop.
    assertTrue(script.contains("function stopLegacyJettyService()"), "legacy stop helper");
    assertTrue(
        script.contains("systemctl is-active --quiet \"${SERVICE_NAME}.service\""),
        "systemctl is-active stop check");
    assertTrue(script.contains("\"$helper\" status"), "direct helper status");
    assertTrue(script.contains("\"$helper\" stop"), "direct helper stop");
    assertFalse(script.contains("if ${serviceCmd} status"), "no service-cmd status probes");
    // cleanupJBoss has its own branch: it must exit before systemd gating,
    // the unit-present refusal, and any legacy migration.
    assertTrue(
        script.contains("if [ \"$cleanupJBoss\" = \"true\" ]; then"), "cleanupJBoss branch");
    assertTrue(
        script.contains("checkForJbossService\n        exit 0"), "cleanupJBoss exits after check");
  }

  @Test
  void script_requiresRoot_noDryRunFlag() {
    // GH-1977: install is root-only; no product --dry-run (docs cover offline review)
    assertTrue(script.contains("id -u"), "root check via id -u");
    assertTrue(
        script.contains("must be run with sudo or as root")
            || script.contains("must be run as root"),
        "root error message");
    assertFalse(script.contains("--dry-run"), "no --dry-run installer flag");
  }

  @Test
  void defaultsFile_doesNotEmbedShellCommands() {
    // Historical bug: mkdir/chown were written into /etc/default and broke EnvironmentFile
    assertFalse(
        script.contains("cat <<-EOF > /etc/default")
            && script.contains("mkdir -p ${JETTY_RUN}\n    chown"),
        "defaults heredoc must not include mkdir/chown shell lines");
    assertTrue(
        script.contains("cat > \"/etc/default/${SERVICE_NAME}\"")
            || script.contains("cat > \"/etc/default/"),
        "writes defaults file");
  }

  @Test
  void script_requiresRxJettyTemplateFromDefaultsBin() {
    // GH-1983: the systemd path calls installInitScriptAndDefaults, which hard-fails
    // without jetty/defaults/bin/rxjetty.sh (sed ${rxjetty_service} into /etc/init.d/<name>).
    assertTrue(script.contains("installInitScriptAndDefaults"), "shared init helper install");
    assertTrue(
        script.contains("${JETTY_DEFAULTS}/bin/rxjetty.sh")
            || script.contains("JETTY_DEFAULTS}/bin/rxjetty.sh"),
        "template path under defaults/bin/rxjetty.sh");
    assertTrue(
        script.contains("s/\\${rxjetty_service}/") || script.contains("${rxjetty_service}"),
        "sed service-name placeholder");
    assertTrue(
        script.contains("Missing Jetty service template")
            || script.contains("Missing Jetty service template:"),
        "hard-fail when template absent");
  }
}
