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
package com.percussion.distribution.gcm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Lockstep guard for GCM native staging (pom property/dependency + ANT available/include).
 *
 * <p>Analogous to JDBC {@code BundledJdbcDrivers} / {@code InstallXmlDeleteSetTest}: a version or
 * platform-path rename must update every contract site in the same commit.
 *
 * <p>Adjudicated for #9329: {@code mkd-gcm-natives} staging is currently commented out in both
 * {@code pom.xml} (dependency + {@code stage-gcm-natives} unpack) and {@code
 * installDistributionFiles.xml} (ANT block) until the artifact is on Maven Central, so the
 * original active-staging assertions cannot pass. This test therefore pins the <em>consistent
 * disabled state</em> instead: the version property stays declared, every staging piece stays
 * commented in both files, and the commented fragments still match the {@link BundledGcmNatives}
 * platform contract. Re-enabling staging on Central will fail {@link
 * #stagingConsistentlyDisabled()} by design — at that point delete that test and restore the
 * active lockstep assertions in the same commit that uncomments the staging.
 */
class BundledGcmNativesLockstepTest {

  private static final Pattern POM_PROPERTY =
      Pattern.compile(
          "<"
              + Pattern.quote(BundledGcmNatives.POM_VERSION_PROPERTY)
              + ">([^<]+)</"
              + Pattern.quote(BundledGcmNatives.POM_VERSION_PROPERTY)
              + ">");

  private static final Pattern XML_COMMENT = Pattern.compile("(?s)<!--.*?-->");

  @Test
  @DisplayName("pom property for the re-enable stays declared and non-blank")
  void pomPropertyRetainedForReEnable() throws Exception {
    String pom = Files.readString(resolveModulePom(), StandardCharsets.UTF_8);
    Matcher prop = POM_PROPERTY.matcher(pom);
    assertTrue(
        prop.find(), "pom.xml must declare <" + BundledGcmNatives.POM_VERSION_PROPERTY + ">");
    assertFalse(prop.group(1).isBlank(), "mkd.gcm.version must not be blank");
  }

  @Test
  @DisplayName("GCM staging is consistently commented out in pom and ANT while disabled")
  void stagingConsistentlyDisabled() throws Exception {
    String pom = Files.readString(resolveModulePom(), StandardCharsets.UTF_8);
    String ant = Files.readString(resolveInstallAnt(), StandardCharsets.UTF_8);

    assertTrue(pom.contains("TEMP DISABLED"), "pom must marker-comment the disabled GCM staging");
    assertTrue(
        ant.contains("TEMP DISABLED"), "ANT must marker-comment the disabled GCM staging");

    String activePom = XML_COMMENT.matcher(pom).replaceAll("");
    assertFalse(
        activePom.contains(BundledGcmNatives.ARTIFACT_ID),
        "mkd-gcm-natives dependency must stay commented until it is on Maven Central");
    assertFalse(
        activePom.contains("stage-gcm-natives"),
        "stage-gcm-natives unpack must stay commented until it is on Maven Central");

    String activeAnt = XML_COMMENT.matcher(ant).replaceAll("");
    assertFalse(
        activeAnt.contains("_gcm-native-stage"),
        "ANT GCM staging must stay commented until it is on Maven Central");
    for (String filename : BundledGcmNatives.INCLUDE_FILENAMES) {
      assertFalse(
          activeAnt.contains(filename),
          "ANT must not actively stage GCM native " + filename + " while staging is disabled");
    }
  }

  @Test
  @DisplayName("commented staging fragments still match the BundledGcmNatives contract")
  void commentedStagingMatchesBundledSet() throws Exception {
    String pom = Files.readString(resolveModulePom(), StandardCharsets.UTF_8);
    assertTrue(
        pom.contains("<groupId>" + BundledGcmNatives.GROUP_ID + "</groupId>"),
        "commented pom dependency must keep groupId " + BundledGcmNatives.GROUP_ID);
    assertTrue(
        pom.contains("<artifactId>" + BundledGcmNatives.ARTIFACT_ID + "</artifactId>"),
        "commented pom dependency must keep artifactId " + BundledGcmNatives.ARTIFACT_ID);
    assertTrue(
        pom.contains("<version>${" + BundledGcmNatives.POM_VERSION_PROPERTY + "}</version>"),
        "commented pom dependency version must be ${"
            + BundledGcmNatives.POM_VERSION_PROPERTY
            + "}");
    assertTrue(
        pom.contains("<id>stage-gcm-natives</id>"),
        "commented stage-gcm-natives execution id must be retained for re-enable");
    assertTrue(
        pom.contains("dev/monkeyking/gcm/native/**"),
        "commented stage-gcm-natives must unpack the native/** layout");

    String ant = Files.readString(resolveInstallAnt(), StandardCharsets.UTF_8);
    assertTrue(ant.contains("Staging mkd_gcm_ffi natives"), "GCM staging block must be present");
    for (Map.Entry<String, String> platform : BundledGcmNatives.PLATFORM_TO_FILENAME.entrySet()) {
      // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #9329) — the needle is matched
      // against ANT file *content*, and ANT/zip logical paths always use '/' on every platform; this is
      // not a filesystem join (File.separator would break the match on Windows).
      String relPath = platform.getKey() + "/" + platform.getValue();
      assertTrue(
          ant.contains(relPath),
          "commented ANT staging must still fail-check staging path " + relPath);
      assertTrue(
          ant.contains("**/" + platform.getValue()),
          "commented ANT staging must still flatten **/" + platform.getValue());
    }
    assertEquals(
        BundledGcmNatives.PLATFORM_TO_FILENAME.size(),
        BundledGcmNatives.INCLUDE_FILENAMES.size(),
        "every platform must contribute exactly one include filename");

    // Guard against inventing Darwin paths without updating BundledGcmNatives.
    assertFalse(
        ant.contains("darwin") || ant.contains("macos") || ant.contains("osx"),
        "Do not stage macOS paths until BundledGcmNatives and upstream natives ship them");
  }

  private static Path resolveModulePom() throws IOException {
    return resolveModuleFile("pom.xml");
  }

  private static Path resolveInstallAnt() throws IOException {
    return resolveModuleFile("src/main/resources/installDistributionFiles.xml");
  }

  private static Path resolveModuleFile(String relative) throws IOException {
    Path cwd = Paths.get("").toAbsolutePath().normalize();
    Path moduleRoot = findDistributionTreeModuleRoot(cwd);
    Path target = moduleRoot.resolve(relative).normalize();
    if (!Files.isRegularFile(target)) {
      throw new IOException(
          "Could not locate " + relative + " under " + moduleRoot + " (cwd=" + cwd + ")");
    }
    if (relative.endsWith("pom.xml")) {
      String text = Files.readString(target, StandardCharsets.UTF_8);
      if (!text.contains("<artifactId>perc-distribution-tree</artifactId>")) {
        throw new IOException("Resolved pom is not perc-distribution-tree: " + target);
      }
    }
    return target;
  }

  /** Walk up from cwd until modules/perc-distribution-tree is found (module or repo root). */
  private static Path findDistributionTreeModuleRoot(Path start) throws IOException {
    Path dir = start;
    while (dir != null) {
      Path asModule = dir.resolve("pom.xml");
      if (Files.isRegularFile(asModule)) {
        String text = Files.readString(asModule, StandardCharsets.UTF_8);
        if (text.contains("<artifactId>perc-distribution-tree</artifactId>")) {
          return dir;
        }
      }
      Path nested = dir.resolve("modules").resolve("perc-distribution-tree");
      Path nestedPom = nested.resolve("pom.xml");
      if (Files.isRegularFile(nestedPom)) {
        return nested;
      }
      dir = dir.getParent();
    }
    throw new IOException("Could not find modules/perc-distribution-tree from " + start);
  }
}
