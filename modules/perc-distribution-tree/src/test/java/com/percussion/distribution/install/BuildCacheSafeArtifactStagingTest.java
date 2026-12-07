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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.distribution.install;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Guards against re-introducing direct {@code target/classes} references to sibling modules ({@code
 * system} and {@code perc-common-ui-bundle}) in {@code installDistributionFiles.xml}. When {@code
 * maven-build-cache-extension} gets a cache hit (or during standalone module builds), sibling
 * {@code target/classes/} directories are not populated; resources must be unpacked from packaged
 * JARs via {@code maven-dependency-plugin}.
 */
class BuildCacheSafeArtifactStagingTest {

  private static final Path POM_XML = Path.of("pom.xml");

  private static final Path INSTALL_DISTRIBUTION_FILES =
      Path.of("src", "main", "resources", "installDistributionFiles.xml");

  @Test
  @DisplayName("installDistributionFiles.xml must not read sibling system or common-ui target/classes")
  void assemblyScriptDoesNotReadSiblingTargetClasses() throws Exception {
    assertTrue(
        Files.isRegularFile(INSTALL_DISTRIBUTION_FILES),
        () -> "missing " + INSTALL_DISTRIBUTION_FILES.toAbsolutePath().normalize());
    String xml = Files.readString(INSTALL_DISTRIBUTION_FILES, StandardCharsets.UTF_8);
    assertFalse(
        xml.contains("system/target/classes"),
        "installDistributionFiles.xml must not read system/target/classes directly");
    assertFalse(
        xml.contains("perc-common-ui-bundle/target/classes"),
        "installDistributionFiles.xml must not read perc-common-ui-bundle/target/classes directly");
    assertFalse(
        xml.contains("secure-membership/target/dependency"),
        "installDistributionFiles.xml must not read secure-membership/target/dependency directly");
    assertFalse(
        xml.contains("secure-membership/target/classes"),
        "installDistributionFiles.xml must not read secure-membership/target/classes directly");
  }

  @Test
  @DisplayName("pom.xml declares perc-common-ui-bundle and unpacks Version.properties and common UI JS")
  void pomUnpacksSiblingArtifacts() throws Exception {
    assertTrue(
        Files.isRegularFile(POM_XML), () -> "missing " + POM_XML.toAbsolutePath().normalize());
    String pom = Files.readString(POM_XML, StandardCharsets.UTF_8);
    assertTrue(
        pom.contains("<artifactId>perc-common-ui-bundle</artifactId>"),
        "pom.xml must declare perc-common-ui-bundle dependency for reactor ordering");
    assertTrue(
        pom.contains("com/percussion/util/Version.properties"),
        "pom.xml must unpack com/percussion/util/Version.properties from perc-system");
    assertTrue(
        pom.contains("META-INF/resources/cm/common/js/perc_common_ui.js"),
        "pom.xml must unpack perc_common_ui.js from perc-common-ui-bundle");
    assertTrue(
        pom.contains("META-INF/resources/cm/common/js/perc_common_ui_slim.js"),
        "pom.xml must unpack perc_common_ui_slim.js from perc-common-ui-bundle");
    assertTrue(
        pom.contains("<artifactId>perc-secure-membership</artifactId>"),
        "pom.xml must declare perc-secure-membership dependency for reactor ordering");
    assertTrue(
        pom.contains("<classifier>webapp-deps</classifier>"),
        "pom.xml must unpack perc-secure-membership webapp-deps zip");
  }
}
