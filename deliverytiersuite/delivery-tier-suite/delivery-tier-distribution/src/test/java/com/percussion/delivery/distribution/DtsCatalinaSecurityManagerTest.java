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

package com.percussion.delivery.distribution;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * GH-7950 ([7663/slice-6]): the shipped DTS {@code catalina.sh} must not pass {@code
 * -Djava.security.manager}. JEP 486 removed the Security Manager: on JDK 24+ any such flag
 * hard-fails JVM startup with {@code java.lang.Error}, so the {@code -security} branches start
 * Catalina unsandboxed with a warning instead (warn-and-continue, consistent with the CMS
 * PSServer sandbox guard from #7750).
 */
class DtsCatalinaSecurityManagerTest {

  private static final Path CATALINA_SH =
      Path.of("src", "main", "tomcat11", "bin", "catalina.sh");

  private static final String JEP_486_WARNING =
      "WARNING: Java Security Manager was removed (JEP 486); starting without a sandbox";

  // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7950,
  // same class as #5927/#5898/#5910) — the backslash below is the Java escape for '"'
  // in the shell redirection text '" 1>&2' matched as file content, not an OS path separator.
  private static final String JEP_486_WARNING_STDERR = JEP_486_WARNING + "\" 1>&2";

  private static String catalina;

  @BeforeAll
  static void load() throws Exception {
    assertTrue(Files.isRegularFile(CATALINA_SH), () -> "missing " + CATALINA_SH.toAbsolutePath());
    catalina = Files.readString(CATALINA_SH, StandardCharsets.UTF_8);
  }

  @Test
  void noJavaSecurityManagerFlag() {
    assertFalse(
        catalina.contains("-Djava.security.manager"),
        "catalina.sh must not pass -Djava.security.manager: JVM startup hard-fails on JDK 24+ (JEP 486)");
  }

  @Test
  void noJavaSecurityPolicyFlag() {
    assertFalse(
        catalina.contains("-Djava.security.policy"),
        "catalina.sh must not pass -Djava.security.policy: inert without a Security Manager");
  }

  @Test
  void securityBranches_warnAndContinueUnsandboxed() {
    // One warning per -security branch (debug, run, start); the pre-Java-25
    // "Using Security Manager" message must be gone.
    assertFalse(
        catalina.contains("Using Security Manager"),
        "stale sandbox message must be replaced by the JEP 486 warning");
    assertEquals(
        3,
        countOccurrences(catalina, JEP_486_WARNING),
        "each -security branch (debug/run/start) must warn that startup continues without a sandbox");
    assertEquals(
        3,
        countOccurrences(catalina, JEP_486_WARNING_STDERR),
        "the sandbox warning is security-relevant: it must go to stderr unconditionally,"
            + " not only when a tty is attached (have_tty gate dropped)");
    assertTrue(
        catalina.contains("\"$1\" = \"-security\""),
        "-security must remain an accepted (warn-and-continue) option");
  }

  @Test
  void usageDocumentsUnsupportedSecurityOption() {
    assertTrue(
        catalina.contains("-security") && catalina.contains("starts unsandboxed"),
        "usage text must tell operators -security starts unsandboxed on Java 24+");
  }

  /**
   * The inert {@code catalina.policy} stays packaged (harmless without a Security Manager);
   * this locks the deliberate decision not to rework installer packaging in this slice.
   */
  @Test
  void catalinaPolicyStaysPackaged() throws Exception {
    String pom = Files.readString(Path.of("pom.xml"), StandardCharsets.UTF_8);
    // Match the file name only: POM content always uses '/' separators on every OS,
    // so building this needle with Path/File.separator would be wrong on Windows.
    assertTrue(
        pom.contains("catalina.policy"),
        "delivery-tier-distribution must keep packaging catalina.policy");
  }

  private static int countOccurrences(String haystack, String needle) {
    int count = 0;
    int from = 0;
    while (true) {
      int idx = haystack.indexOf(needle, from);
      if (idx < 0) {
        return count;
      }
      count++;
      from = idx + needle.length();
    }
  }
}
