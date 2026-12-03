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
package com.percussion.ant.install;

import com.percussion.install.PSLogger;
import com.percussion.packages.shim.PSLegacyDefinitionXmlInstallGate;
import com.percussion.packages.shim.PSLegacyDefinitionXmlInstallGate.GateResult;
import java.nio.file.Path;
import org.apache.tools.ant.BuildException;

/**
 * ANT task that runs the legacy definition-XML install gate during CMS install / upgrade
 * (parent #2626, slice #7610).
 *
 * <p>Delegates the scan to {@link PSLegacyDefinitionXmlInstallGate}: warns (never fails closed)
 * when legacy Widget / Page / Gadget definition XML is still under the install root, names the
 * shim-4 opt-in apply procedure, and records an explicit operator waiver in the install log.
 * Legacy presence never throws — only an unusable install root throws, and only when {@code
 * failOnError} is true (default false, warn-not-fail-closed).
 *
 * <pre>{@code
 * <PSLegacyDefinitionXmlGate rootDir="${install.dir}" waived="${legacy.definition.xml.waived}"/>
 * }</pre>
 *
 * <p>System property {@code legacy.definition.xml.waived} ({@code true} / {@code yes} / {@code
 * 1}) wins over the {@code waived} attribute, so scripted upgrades can pass {@code
 * -Dlegacy.definition.xml.waived=true} without editing ANT XML.
 */
public class PSLegacyDefinitionXmlGate extends PSAction {

  /** System property alternative to the {@code waived} attribute. */
  public static final String WAIVER_SYS_PROP = "legacy.definition.xml.waived";

  /** Creates the install-gate task. */
  public PSLegacyDefinitionXmlGate() {
    super();
  }

  private boolean waived = false;
  private boolean failOnError = false;
  private String installLog;

  /**
   * Sets whether the operator passed the explicit deferral waiver.
   *
   * @param waived when true, the install log records an explicit operator deferral
   */
  public void setWaived(boolean waived) {
    this.waived = waived;
  }

  /**
   * Returns whether the waiver was passed as a task attribute.
   *
   * @return whether the waiver attribute is set
   */
  public boolean isWaived() {
    return waived;
  }

  /**
   * Sets an explicit install-log file receiving the verbatim verdict block. When blank, the
   * block is appended to {@code rxconfig/Installer/install.log} under the install root (the
   * installer log).
   *
   * @param installLog install-log file path (may be null/blank for the default)
   */
  public void setInstallLog(String installLog) {
    this.installLog = installLog;
  }

  /**
   * Returns the explicit install-log file, or null/blank when the default applies.
   *
   * @return explicit install-log path, may be null
   */
  public String getInstallLog() {
    return installLog;
  }

  /**
   * Sets whether an unusable install root aborts the install task. Legacy presence never aborts
   * regardless of this flag (warn, not fail-closed).
   *
   * @param failOnError when true, an unusable root throws {@link BuildException}
   */
  public void setFailOnError(boolean failOnError) {
    this.failOnError = failOnError;
  }

  /**
   * Returns whether an unusable root aborts the install.
   *
   * @return whether failures abort the install
   */
  public boolean isFailOnError() {
    return failOnError;
  }

  @Override
  public void execute() throws BuildException {
    // Intentionally not calling super.execute(): the gate must stay warn-not-fail-closed and
    // side-effect free (no derby.home / SAX factory globals, no PreviousVersion writes), so it
    // initializes only the install logger and otherwise only scans + appends.
    String root = getRootDir();
    if (root == null || root.isBlank()) {
      String msg = "PSLegacyDefinitionXmlGate: rootDir is required";
      if (failOnError) {
        throw new BuildException(msg);
      }
      log(msg);
      return;
    }
    PSLogger.init(root);

    boolean effectiveWaiver = waived || isWaiverSysPropSet();
    Path rootDir = Path.of(root).toAbsolutePath().normalize();
    GateResult result;
    try {
      result = PSLegacyDefinitionXmlInstallGate.check(rootDir, effectiveWaiver);
    } catch (IllegalArgumentException e) {
      String msg = "PSLegacyDefinitionXmlGate: unusable install root " + rootDir;
      PSLogger.logError(msg + " (" + e.getMessage() + ")");
      if (failOnError) {
        throw new BuildException(msg, e);
      }
      return;
    } catch (Exception e) {
      String msg = "PSLegacyDefinitionXmlGate: scan failed (fail-open): " + e;
      PSLogger.logError(msg);
      if (failOnError) {
        throw new BuildException(msg, e);
      }
      return;
    }

    Path logFile = resolveLogFile(rootDir, installLog);
    try {
      PSLegacyDefinitionXmlInstallGate.recordInInstallLog(logFile, result);
    } catch (Exception e) {
      String msg = "PSLegacyDefinitionXmlGate: could not append install log " + logFile;
      PSLogger.logError(msg + " (" + e.getMessage() + ")");
      if (failOnError) {
        throw new BuildException(msg, e);
      }
    }
    if (result.isClean()) {
      PSLogger.logInfo(
          "PSLegacyDefinitionXmlGate: CLEAN — no legacy definition XML under " + rootDir);
    } else {
      PSLogger.logWarn(
          "PSLegacyDefinitionXmlGate: WARN — "
              + result.report().legacy().size()
              + " legacy file(s), "
              + result.report().malformed().size()
              + " malformed file(s) still on disk under "
              + rootDir
              + ". Install continues (warn, not fail-closed). Verdict recorded in "
              + logFile);
    }
  }

  /**
   * Reads the operator-waiver system property without throwing for absent values.
   *
   * @return true when {@value #WAIVER_SYS_PROP} is {@code true} / {@code yes} / {@code 1}
   */
  static boolean isWaiverSysPropSet() {
    String sysWaived = System.getProperty(WAIVER_SYS_PROP);
    if (sysWaived == null) {
      return false;
    }
    String normalized = sysWaived.trim();
    return "true".equalsIgnoreCase(normalized)
        || "yes".equalsIgnoreCase(normalized)
        || "1".equals(normalized);
  }

  /**
   * Resolves the log file the verdict block is appended to, for tests and operators.
   *
   * @param rootDir install root (never null)
   * @param explicit explicit install-log path, may be null/blank for the default
   * @return resolved log file (never null)
   */
  static Path resolveLogFile(Path rootDir, String explicit) {
    if (explicit == null || explicit.isBlank()) {
      return rootDir.resolve("rxconfig").resolve("Installer").resolve("install.log");
    }
    return Path.of(explicit).toAbsolutePath().normalize();
  }
}
