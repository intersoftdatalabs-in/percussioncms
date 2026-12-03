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
package com.percussion.distribution.install;

import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Regression guard for slice #7610 (parent #2626): the installer ships {@code
 * migration_legacy_definition_xml.xml} with a self-contained {@code ant.deps} path (nested {@code
 * <ant>} does not apply {@code inheritRefs} until after the child project is configured), and both
 * install/upgrade chains invoke it. The gate is warn-not-fail-closed, so the wiring must also stay
 * fail-open on partial layouts. Uses relative {@link Path} only (cross-platform). Mirrors {@link
 * I18nLocaleMigrationWiringTest}.
 */
@Tag("UnitTest")
class LegacyDefinitionXmlGateWiringTest {

  private static final Path INSTALLER =
      Path.of("src", "main", "resources", "distribution", "rxconfig", "Installer");

  private static final Path MIGRATION_XML =
      INSTALLER.resolve("migration_legacy_definition_xml.xml");
  private static final Path INSTALL_XML = INSTALLER.resolve("install.xml");

  /** Local path id in the nested migration project (not a parent-only inheritRefs dependency). */
  private static final Pattern LOCAL_ANT_DEPS_PATH =
      Pattern.compile("<path\\s+id\\s*=\\s*[\"']ant\\.deps[\"']", Pattern.CASE_INSENSITIVE);

  private static final Pattern CLASSPATHREF_ANT_DEPS =
      Pattern.compile("classpathref\\s*=\\s*[\"']ant\\.deps[\"']", Pattern.CASE_INSENSITIVE);

  @Test
  void migrationScriptIsShipped() throws IOException {
    assertTrue(Files.isRegularFile(MIGRATION_XML), "missing " + MIGRATION_XML);
    String body = Files.readString(MIGRATION_XML, StandardCharsets.UTF_8);
    assertTrue(body.contains("PSLegacyDefinitionXmlGate"), "migration must use Ant task");
    assertTrue(body.contains("checkLegacyDefinitionXml"), "default target name");
    assertTrue(body.contains("legacy.definition.xml.waived"), "waiver property");
    assertTrue(body.contains("perc-packages-*.jar"), "gate jar on local path");
  }

  @Test
  void migrationScriptDefinesLocalAntDepsPath() throws IOException {
    assertTrue(Files.isRegularFile(MIGRATION_XML), "missing " + MIGRATION_XML);
    String body = Files.readString(MIGRATION_XML, StandardCharsets.UTF_8);

    assertTrue(
        LOCAL_ANT_DEPS_PATH.matcher(body).find(),
        "migration_legacy_definition_xml.xml must define <path id=\"ant.deps\"> locally");
    assertTrue(
        CLASSPATHREF_ANT_DEPS.matcher(body).find(),
        "migration must use classpathref=\"ant.deps\" for PSLegacyDefinitionXmlGate taskdef");

    assertTrue(
        body.contains("erroronmissingdir=\"false\"") || body.contains("erroronmissingdir='false'"),
        "local ant.deps filesets must set erroronmissingdir=\"false\" for partial layouts");
    int filesetCount = 0;
    int searchFrom = 0;
    while ((searchFrom = body.indexOf("<fileset", searchFrom)) >= 0) {
      filesetCount++;
      searchFrom += "<fileset".length();
    }
    int missingDirFalseCount = 0;
    searchFrom = 0;
    while (true) {
      int dqi = body.indexOf("erroronmissingdir=\"false\"", searchFrom);
      int sqi = body.indexOf("erroronmissingdir='false'", searchFrom);
      int next;
      if (dqi < 0 && sqi < 0) {
        break;
      }
      if (dqi < 0) {
        next = sqi;
      } else if (sqi < 0) {
        next = dqi;
      } else {
        next = Math.min(dqi, sqi);
      }
      missingDirFalseCount++;
      searchFrom = next + "erroronmissingdir=".length();
    }
    assertTrue(
        filesetCount > 0 && missingDirFalseCount >= filesetCount,
        "every ant.deps fileset needs erroronmissingdir=\"false\" (filesets="
            + filesetCount
            + ", attrs="
            + missingDirFalseCount
            + ")");

    assertTrue(
        body.contains("${install.dir}") || body.contains("${install.src}"),
        "local ant.deps should resolve jars under install.dir and/or install.src");
  }

  @Test
  void gateStaysFailOpen() throws IOException {
    String body = Files.readString(MIGRATION_XML, StandardCharsets.UTF_8);
    assertTrue(
        body.contains("failOnError=\"false\""),
        "gate task must run warn-not-fail-closed in the installer chains");
    assertTrue(
        body.contains("setonempty=\"false\"") || body.contains("skip"),
        "partial layouts without the gate jar must skip loudly, not fail");
  }

  @Test
  void installAndUpgradeChainsInvokeMigration() throws IOException {
    assertTrue(Files.isRegularFile(INSTALL_XML), "missing " + INSTALL_XML);
    String body = Files.readString(INSTALL_XML, StandardCharsets.UTF_8);
    assertTrue(
        body.contains("migration_legacy_definition_xml.xml"),
        "install.xml must reference migration_legacy_definition_xml.xml");
    int idx = 0;
    int hits = 0;
    while ((idx = body.indexOf("migration_legacy_definition_xml.xml", idx)) >= 0) {
      hits++;
      idx += "migration_legacy_definition_xml.xml".length();
    }
    assertTrue(hits >= 2, "expected install.chain + upgrade.chain wiring, hits=" + hits);

    assertTrue(body.contains("install.chain"), "install.chain target must remain");
    assertTrue(body.contains("upgrade.chain"), "upgrade.chain target must remain");
  }
}
