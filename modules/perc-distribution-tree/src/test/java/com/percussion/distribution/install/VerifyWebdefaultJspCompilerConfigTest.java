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

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Unit tests for the #9383 build-time gate asserting the shipped installer jar's assembled {@code
 * distribution/jetty/upstream/etc/webdefault-ee11.xml} pins the JSP compiler source/target VM.
 */
class VerifyWebdefaultJspCompilerConfigTest {

  private static final String DESCRIPTOR_ENTRY =
      "distribution/jetty/upstream/etc/webdefault-ee11.xml";

  @Test
  @DisplayName("Java 25 descriptor in installer jar → exit 0")
  void validDescriptorExitsZero(@TempDir Path workdir) throws Exception {
    Path jar = jarWithDescriptor(workdir, descriptorXml("25", "25"));
    assertEquals(0, run(jar, "25"));
  }

  @Test
  @DisplayName("Legacy 1.8 descriptor in installer jar → exit 5")
  void legacyJava8DescriptorExitsFive(@TempDir Path workdir) throws Exception {
    Path jar = jarWithDescriptor(workdir, descriptorXml("1.8", "1.8"));
    assertEquals(5, run(jar, "25"));
  }

  @Test
  @DisplayName("Mismatched expected VM → exit 5")
  void mismatchedExpectedVmExitsFive(@TempDir Path workdir) throws Exception {
    Path jar = jarWithDescriptor(workdir, descriptorXml("25", "25"));
    assertEquals(5, run(jar, "21"));
  }

  @Test
  @DisplayName("Missing descriptor entry → exit 3")
  void missingDescriptorEntryExitsThree(@TempDir Path workdir) throws Exception {
    Path jar = workdir.resolve("empty-installer.jar");
    try (ZipOutputStream out = new ZipOutputStream(Files.newOutputStream(jar))) {
      out.putNextEntry(new ZipEntry("readme.txt"));
      out.write("hello".getBytes(StandardCharsets.UTF_8));
      out.closeEntry();
    }
    assertEquals(3, run(jar, "25"));
  }

  @Test
  @DisplayName("Missing artifact → exit 2")
  void missingArtifactExitsTwo(@TempDir Path workdir) {
    assertEquals(2, run(workdir.resolve("does-not-exist.jar"), "25"));
  }

  @Test
  @DisplayName("Descriptor without jsp servlet → exit 4")
  void descriptorWithoutJspServletExitsFour(@TempDir Path workdir) throws Exception {
    Path jar = jarWithDescriptor(workdir, "<web-app><servlet><servlet-name>other</servlet-name>"
        + "</servlet></web-app>");
    assertEquals(4, run(jar, "25"));
  }

  @Test
  @DisplayName("Unknown CLI flag → exit 1")
  void unknownFlagExitsOne() {
    assertEquals(1, VerifyWebdefaultJspCompilerConfig.run(new String[] {"--bogus"}));
  }

  private static int run(Path artifact, String expectedVm) {
    return VerifyWebdefaultJspCompilerConfig.run(
        new String[] {"--artifact", artifact.toString(), "--expected-vm", expectedVm});
  }

  private static Path jarWithDescriptor(Path workdir, String xml) throws IOException {
    Path jar = workdir.resolve("installer.jar");
    try (ZipOutputStream out = new ZipOutputStream(Files.newOutputStream(jar))) {
      out.putNextEntry(new ZipEntry(DESCRIPTOR_ENTRY));
      out.write(xml.getBytes(StandardCharsets.UTF_8));
      out.closeEntry();
    }
    return jar;
  }

  private static String descriptorXml(String sourceVm, String targetVm) {
    return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
        + "<web-app>"
        + "<servlet>"
        + "<servlet-name>jsp</servlet-name>"
        + "<init-param><param-name>compilerTargetVM</param-name><param-value>"
        + targetVm
        + "</param-value></init-param>"
        + "<init-param><param-name>compilerSourceVM</param-name><param-value>"
        + sourceVm
        + "</param-value></init-param>"
        + "</servlet>"
        + "</web-app>";
  }
}
