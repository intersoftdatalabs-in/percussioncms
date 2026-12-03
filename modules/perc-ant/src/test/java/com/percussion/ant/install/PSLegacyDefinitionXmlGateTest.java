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

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.apache.tools.ant.BuildException;
import org.apache.tools.ant.Project;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Behavioral tests for {@link PSLegacyDefinitionXmlGate} (parent #2626, slice #7610).
 *
 * <p>Covers the installer-wiring acceptance: warn-not-fail-closed on legacy definition XML
 * (legacy presence never throws), the explicit waiver recorded in the install log, and the
 * default vs explicit log-file resolution.
 */
@Tag("UnitTest")
class PSLegacyDefinitionXmlGateTest {

  private static final String WIDGET_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Widget>
        <WidgetPrefs title="Customer Widget" contenttype_name="CustomerCT"/>
      </Widget>
      """;

  @TempDir Path installRoot;

  @AfterEach
  void clearWaiverSysProp() {
    System.clearProperty(PSLegacyDefinitionXmlGate.WAIVER_SYS_PROP);
  }

  @Test
  void legacyPresent_warnsFailOpen_recordsVerdictInDefaultLog() throws Exception {
    Path widgets = installRoot.resolve("rxconfig").resolve("Widgets");
    Files.createDirectories(widgets);
    Files.writeString(widgets.resolve("customWidget.xml"), WIDGET_XML, StandardCharsets.UTF_8);

    PSLegacyDefinitionXmlGate task = newTask(false, null);
    task.execute();

    Path log =
        installRoot.resolve("rxconfig").resolve("Installer").resolve("install.log");
    assertTrue(Files.isRegularFile(log), "verdict must land in the installer log");
    String content = Files.readString(log, StandardCharsets.UTF_8);
    assertTrue(content.contains("WARN"), content);
    assertTrue(content.contains("customWidget.xml"), content);
    assertTrue(content.contains("--apply"), content);
    assertTrue(content.contains("No waiver passed"), content);
  }

  @Test
  void waiverAttribute_recordedInInstallLog_stillWarns() throws Exception {
    Path widgets = installRoot.resolve("rxconfig").resolve("Widgets");
    Files.createDirectories(widgets);
    Files.writeString(widgets.resolve("customWidget.xml"), WIDGET_XML, StandardCharsets.UTF_8);

    PSLegacyDefinitionXmlGate task = newTask(true, null);
    task.execute();

    Path log =
        installRoot.resolve("rxconfig").resolve("Installer").resolve("install.log");
    String content = Files.readString(log, StandardCharsets.UTF_8);
    assertTrue(content.contains("WARN"), content);
    assertTrue(content.contains("Operator waiver recorded"), content);
  }

  @Test
  void waiverSysProp_overridesAttribute() throws Exception {
    Files.createDirectories(installRoot.resolve("rxconfig").resolve("Widgets"));
    System.setProperty(PSLegacyDefinitionXmlGate.WAIVER_SYS_PROP, "yes");

    PSLegacyDefinitionXmlGate task = newTask(false, null);
    task.execute();

    Path log =
        installRoot.resolve("rxconfig").resolve("Installer").resolve("install.log");
    String content = Files.readString(log, StandardCharsets.UTF_8);
    assertTrue(content.contains("Operator waiver recorded"), content);
  }

  @Test
  void cleanRoot_logsClean_neverThrows() throws Exception {
    Files.createDirectories(installRoot);

    PSLegacyDefinitionXmlGate task = newTask(false, null);
    task.execute();

    Path log =
        installRoot.resolve("rxconfig").resolve("Installer").resolve("install.log");
    String content = Files.readString(log, StandardCharsets.UTF_8);
    assertTrue(content.contains("CLEAN"), content);
    assertFalse(content.contains("WARN"), content);
  }

  @Test
  void unusableRoot_failOpenByDefault_failClosedOnRequest() throws Exception {
    // A child path under a regular file: PSLogger.init mkdirs cannot materialize it, so the
    // scan still sees "not a directory". (A merely-missing dir would be created by init.)
    Path blocker = installRoot.resolve("blocker");
    Files.writeString(blocker, "not a directory", StandardCharsets.UTF_8);
    String unusable = blocker.resolve("child").toString();

    PSLegacyDefinitionXmlGate failOpen = new PSLegacyDefinitionXmlGate();
    failOpen.setProject(new Project());
    failOpen.setRootDir(unusable);
    failOpen.execute();

    PSLegacyDefinitionXmlGate failClosed = new PSLegacyDefinitionXmlGate();
    failClosed.setProject(new Project());
    failClosed.setRootDir(unusable);
    failClosed.setFailOnError(true);
    assertThrows(BuildException.class, failClosed::execute);
  }

  @Test
  void missingRootDir_failOpenByDefault_failClosedOnRequest() throws Exception {
    // ms_rootDir is static on PSAction: clear + restore around the null-root case.
    java.lang.reflect.Field rootField = findRootDirField();
    Object saved = rootField.get(null);
    try {
      rootField.set(null, null);

      PSLegacyDefinitionXmlGate failOpen = new PSLegacyDefinitionXmlGate();
      failOpen.setProject(new Project());
      failOpen.execute();

      PSLegacyDefinitionXmlGate failClosed = new PSLegacyDefinitionXmlGate();
      failClosed.setProject(new Project());
      failClosed.setFailOnError(true);
      assertThrows(BuildException.class, failClosed::execute);
    } finally {
      rootField.set(null, saved);
    }
  }

  private static java.lang.reflect.Field findRootDirField() throws Exception {
    Class<?> cursor = PSLegacyDefinitionXmlGate.class;
    while (cursor != null) {
      try {
        java.lang.reflect.Field field = cursor.getDeclaredField("ms_rootDir");
        field.setAccessible(true);
        return field;
      } catch (NoSuchFieldException e) {
        cursor = cursor.getSuperclass();
      }
    }
    throw new NoSuchFieldException("ms_rootDir");
  }

  @Test
  void resolveLogFile_defaultAndExplicit() {
    Path root = installRoot.toAbsolutePath().normalize();
    assertTrue(
        PSLegacyDefinitionXmlGate.resolveLogFile(root, null).toString().endsWith("install.log"));
    assertTrue(
        PSLegacyDefinitionXmlGate.resolveLogFile(root, " ").toString().endsWith("install.log"));
    Path explicit = installRoot.resolve("custom.log").toAbsolutePath().normalize();
    org.junit.jupiter.api.Assertions.assertEquals(
        explicit, PSLegacyDefinitionXmlGate.resolveLogFile(root, explicit.toString()));
  }

  private PSLegacyDefinitionXmlGate newTask(boolean waived, String installLog) {
    PSLegacyDefinitionXmlGate task = new PSLegacyDefinitionXmlGate();
    task.setProject(new Project());
    task.setRootDir(installRoot.toString());
    task.setWaived(waived);
    if (installLog != null) {
      task.setInstallLog(installLog);
    }
    return task;
  }
}
