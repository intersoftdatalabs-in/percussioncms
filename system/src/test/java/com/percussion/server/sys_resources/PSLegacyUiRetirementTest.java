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

package com.percussion.server.sys_resources;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Guards the issue #8076 retirement of legacy UI artifacts.
 *
 * <p>Covers the two provably-dead references found by the #8076 audit:
 *
 * <ul>
 *   <li>The {@code $appletparams} variable in {@code sys_Compare leftframe.xsl} was defined but
 *       never consumed by any template — the Java-applet help block it described can no longer
 *       run in any supported browser, and nothing in the stylesheet referenced it.
 *   <li>{@code sys_aaPageHeader.html} carried a {@code ps/widget/keyboard.js} script tag for a
 *       file that does not exist anywhere in the repository (dangling 404 in DEBUG_DOJO builds).
 * </ul>
 *
 * <p>The remaining {@code ps/*.js} modules and the {@code <AppletParams>} blocks in
 * {@code cxpage.xsl}, {@code dependencytree.xsl} and {@code itemassembly.xsl} are still wired
 * into live Active Assembly / Content Explorer surfaces (verified by the #8076 audit), so this
 * test pins "zero broken references" instead of pinning their presence: every
 * {@code sys_resources/ps/*.js} script source declared by {@code sys_aaPageHeader.html} must
 * resolve to a file on disk.
 */
@DisplayName("Legacy UI retirement guards (issue #8076)")
class PSLegacyUiRetirementTest {

  private static final Pattern PS_SCRIPT_SRC =
      Pattern.compile("sys_resources/(ps/[A-Za-z0-9_./-]+\\.js)");

  private static Path applicationsDir() {
    Path dir = Path.of(System.getProperty("user.dir")).toAbsolutePath().normalize();
    while (dir != null) {
      Path candidate = dir.resolve("cms").resolve("content").resolve("applications");
      if (Files.isDirectory(candidate)) {
        return candidate;
      }
      // Fallback when tests run with the monorepo root as working directory (IDE runs).
      Path nested =
          dir.resolve("system").resolve("cms").resolve("content").resolve("applications");
      if (Files.isDirectory(nested)) {
        return nested;
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException(
        "Could not locate cms/content/applications from user.dir="
            + System.getProperty("user.dir"));
  }

  private static String readUtf8(Path file) throws IOException {
    assertTrue(Files.isRegularFile(file), "Expected legacy UI file to exist: " + file);
    return Files.readString(file, StandardCharsets.UTF_8);
  }

  @Test
  @DisplayName("sys_Compare leftframe.xsl carries no dead AppletParams block")
  void leftframeHasNoAppletParams() throws IOException {
    Path leftframe =
        applicationsDir()
            .resolve("sys_Compare")
            .resolve("ApplicationFiles")
            .resolve("leftframe.xsl");
    assertFalse(
        readUtf8(leftframe).contains("AppletParams"),
        "Dead $appletparams block retired by #8076 must not return to leftframe.xsl");
  }

  @Test
  @DisplayName("sys_aaPageHeader.html has no dangling ps/*.js script references")
  void aaPageHeaderScriptRefsResolve() throws IOException {
    Path header =
        applicationsDir()
            .resolve("sys_resources")
            .resolve("ApplicationFiles")
            .resolve("html")
            .resolve("sys_aaPageHeader.html");
    String html = readUtf8(header);

    assertFalse(
        html.contains("keyboard.js"),
        "Dangling ps/widget/keyboard.js reference retired by #8076 must not return");

    Path applicationFilesRoot =
        applicationsDir().resolve("sys_resources").resolve("ApplicationFiles");
    Matcher matcher = PS_SCRIPT_SRC.matcher(html);
    List<String> missing = new ArrayList<>();
    int count = 0;
    while (matcher.find()) {
      count++;
      // Resolve segment-by-segment so no platform separator is hardcoded.
      Path target = applicationFilesRoot;
      for (String segment : matcher.group(1).split("/")) {
        target = target.resolve(segment);
      }
      if (!Files.isRegularFile(target)) {
        missing.add(matcher.group(1));
      }
    }
    assertTrue(count > 0, "Expected sys_aaPageHeader.html to declare ps/*.js scripts");
    assertTrue(
        missing.isEmpty(),
        "Dangling ps/*.js script references in sys_aaPageHeader.html: " + missing);
  }
}
