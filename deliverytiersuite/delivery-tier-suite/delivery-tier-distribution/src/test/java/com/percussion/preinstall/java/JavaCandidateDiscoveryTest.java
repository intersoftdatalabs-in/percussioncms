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

package com.percussion.preinstall.java;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** T028: candidate discovery / filter tests. */
class JavaCandidateDiscoveryTest {

  @TempDir Path tempDir;

  @Test
  void discoversRunningJvmAndEnvAndPaths() throws IOException {
    String launcher = launcherForCurrentPlatform();
    Path jdk26 = makeHome(tempDir.resolve("jdk26"), "26", launcher);
    Path jdk25 = makeHome(tempDir.resolve("jdk25"), "25", launcher);
    Path jdk8 = makeHome(tempDir.resolve("jdk8"), "1.8", launcher);
    Map<String, String> env = Map.of("JAVA_HOME", jdk26.toString());
    // PATH includes jdk8 and jdk25 bins so discovery considers them via PATH.
    String path = jdk8.resolve("bin") + java.io.File.pathSeparator + jdk25.resolve("bin");
    List<JavaCandidateDiscovery.Candidate> raw =
        JavaCandidateDiscovery.discover(env, jdk26.toString(), path);

    assertNotNull(raw);
    // Running JVM and JAVA_HOME both point at jdk26; we expect jdk26 to appear
    // once and jdk8/jdk25 to appear via PATH launcher inference.
    long jdk26Count =
        raw.stream().filter(c -> c.path().toString().equals(jdk26.toString())).count();
    long jdk8Count = raw.stream().filter(c -> c.path().toString().equals(jdk8.toString())).count();
    long jdk25Count =
        raw.stream().filter(c -> c.path().toString().equals(jdk25.toString())).count();
    assertEquals(1, jdk26Count, "jdk26 deduplicated across running JVM + env");
    assertTrue(jdk8Count >= 1, "jdk8 discovered via PATH launcher");
    assertTrue(jdk25Count >= 1, "jdk25 discovered via PATH launcher");

    List<JavaCandidateDiscovery.Candidate> eligible = JavaCandidateDiscovery.eligible(raw);
    assertTrue(
        eligible.stream()
            .allMatch(c -> JavaCandidateDiscovery.Candidate.meetsMinimumMajor(c.versionDisplay())),
        "all eligible candidates meet minimum major 25");
    assertTrue(
        eligible.stream().anyMatch(c -> c.path().toString().equals(jdk26.toString())),
        "jdk26 must be eligible");
    assertTrue(
        eligible.stream().anyMatch(c -> c.path().toString().equals(jdk25.toString())),
        "jdk25 must be eligible (25+)");
    assertFalse(
        eligible.stream().anyMatch(c -> c.path().toString().equals(jdk8.toString())),
        "jdk8 must not be eligible");
  }

  @Test
  void meetsMinimumMajorAccepts25PlusRejectsOlder() {
    assertTrue(JavaCandidateDiscovery.Candidate.meetsMinimumMajor("25"));
    assertTrue(JavaCandidateDiscovery.Candidate.meetsMinimumMajor("26"));
    assertFalse(JavaCandidateDiscovery.Candidate.meetsMinimumMajor("21"));
    assertFalse(JavaCandidateDiscovery.Candidate.meetsMinimumMajor("17"));
    assertFalse(JavaCandidateDiscovery.Candidate.meetsMinimumMajor("1.8"));
    assertFalse(JavaCandidateDiscovery.Candidate.meetsMinimumMajor(""));
    assertFalse(JavaCandidateDiscovery.Candidate.meetsMinimumMajor(null));
  }

  private static String launcherForCurrentPlatform() {
    String os = System.getProperty("os.name", "");
    return os.toLowerCase(java.util.Locale.ROOT).contains("win") ? "java.exe" : "java";
  }

  @Test
  void pathLauncherHelperDetectsHomesUnderBin() throws IOException {
    Path home = makeHome(tempDir.resolve("realjdk"), "25", "java");
    // Sanity: inferHomeFromLauncher returns the parent of bin.
    Path launcher = home.resolve("bin").resolve("java");
    assertEquals(home, JavaHomeResolver.inferHomeFromLauncher(launcher));
  }

  // ---- helpers ----

  static Path makeHome(Path target, String majorMinor, String launcherName) throws IOException {
    Files.createDirectories(target.resolve("bin"));
    Files.writeString(
        target.resolve("release"),
        "JAVA_VERSION=\"" + majorMinor + ".0.1\"",
        StandardCharsets.UTF_8);
    Path launcher = target.resolve("bin").resolve(launcherName);
    Files.createFile(launcher);
    // Eligibility requires an executable launcher on non-Windows hosts.
    launcher.toFile().setExecutable(true, false);
    return target;
  }
}
