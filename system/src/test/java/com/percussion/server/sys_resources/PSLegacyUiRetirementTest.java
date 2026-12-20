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

package com.percussion.server.sys_resources;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Guards legacy UI retirement (#8076, extended by #8541).
 *
 * <p>#8076 retired the dead {@code $appletparams} variable in {@code sys_Compare
 * leftframe.xsl} (defined but never consumed; the Java-applet help block it described can no
 * longer run in any supported browser).
 *
 * <p>#8541 retired the remaining broken Dojo 0.4.3 / {@code ps.*} runtime: the vendor {@code
 * dojo/dojo.js} was already deleted (#1197), the WebUI Dojo dialog fragments were deleted
 * (#8344), and the SPA Explorer/Assembly surfaces replaced the legacy Active Assembly chrome.
 * The {@code ps/**} modules, {@code sos/widget/ImageGallery.js}, the {@code sys_aaPage*.html}
 * AA fragments, {@code html/tests/testTest.html} and {@code js/editorinline.js} are therefore
 * gone, and the surviving XSL/Java call sites must not reference Dojo or {@code ps.*} again.
 * {@code importTemplate.jsp} stays alive as the {@code common_js.jsp} Playwright host (until
 * #8077); its reflected {@code message} parameter is covered by the WebUI security test.
 *
 * <p>#8686 retired the dead JSF Trinidad helper script {@code js/jsf/Utils.js} (IE6-only
 * {@code psJsfUtil} helpers with zero callers once the JSF layers are gone).
 */
@DisplayName("Legacy UI retirement guards (issues #8076, #8541, #8686)")
class PSLegacyUiRetirementTest {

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

  /** system/ module root: {@code <system>/cms/content/applications} up three levels. */
  private static Path systemDir() {
    return applicationsDir().getParent().getParent().getParent();
  }

  /** Resolve a slash-separated logical path segment-by-segment (no hardcoded separators). */
  private static Path resolveLogical(Path base, String logicalPath) {
    Path target = base;
    for (String segment : logicalPath.split("/")) {
      target = target.resolve(segment);
    }
    return target;
  }

  private static String readUtf8(Path file) throws IOException {
    assertTrue(Files.isRegularFile(file), "Expected legacy UI file to exist: " + file);
    return Files.readString(file, StandardCharsets.UTF_8);
  }

  private static void assertAbsent(Path base, String logicalPath) {
    Path target = resolveLogical(base, logicalPath);
    assertFalse(
        Files.exists(target), "Retired legacy UI artifact must not return: " + logicalPath);
  }

  private static void assertNotContains(Path base, String logicalPath, String... needles)
      throws IOException {
    String content = readUtf8(resolveLogical(base, logicalPath));
    for (String needle : needles) {
      assertFalse(
          content.contains(needle),
          logicalPath + " must not contain retired Dojo/ps reference: " + needle);
    }
  }

  @Test
  @DisplayName("sys_Compare leftframe.xsl carries no dead AppletParams block (#8076)")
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
  @DisplayName("Dojo 0.4.3 ps.* runtime files are removed (#8541)")
  void dojoPsRuntimeFilesAreRemoved() {
    Path applicationFiles =
        resolveLogical(applicationsDir(), "sys_resources/ApplicationFiles");
    assertAbsent(applicationFiles, "ps");
    assertAbsent(applicationFiles, "sos/widget/ImageGallery.js");
    assertAbsent(applicationFiles, "sos/manifest.js");
    assertAbsent(applicationFiles, "html/sys_aaPageHeader.html");
    assertAbsent(applicationFiles, "html/sys_aaPageActionBar.html");
    assertAbsent(applicationFiles, "html/sys_aaPageFooter.html");
    assertAbsent(applicationFiles, "html/tests/testTest.html");
    assertAbsent(applicationFiles, "js/editorinline.js");
  }

  @Test
  @DisplayName("Dead JSF Trinidad IE6 helper script is removed (#8686)")
  void deadJsfUtilScriptIsRemoved() {
    Path applicationFiles =
        resolveLogical(applicationsDir(), "sys_resources/ApplicationFiles");
    assertAbsent(applicationFiles, "js/jsf/Utils.js");
    assertFalse(
        Files.exists(resolveLogical(applicationFiles, "js/jsf")),
        "js/jsf directory must not return once the dead JSF helper is retired");
  }

  @Test
  @DisplayName("Surviving XSL call sites carry no Dojo/ps references (#8541)")
  void xslCallSitesHaveNoDojoReferences() throws IOException {
    assertNotContains(
        applicationsDir(),
        "sys_rcSupport/ApplicationFiles/rceditor.xsl",
        "dojo/dojo.js",
        "sys_resources/ps/",
        "ps.io.Actions",
        "ps.util.");
    assertNotContains(
        applicationsDir(),
        "sys_resources/ApplicationFiles/stylesheets/singleFieldEdit.xsl",
        "dojoType",
        "ps.aa.controller",
        "psDojoButtons");
    assertNotContains(
        applicationsDir(),
        "sys_resources/ApplicationFiles/stylesheets/activeEdit.xsl",
        "dojoType",
        "ps.aa.controller",
        "escapedTitle");
    assertNotContains(
        applicationsDir(),
        "sys_searchSupport/ApplicationFiles/getQuery.xsl",
        "dojoType");
    assertNotContains(
        applicationsDir(),
        "sys_resources/ApplicationFiles/vm/sys_assembly.vm",
        "ps.aa.controller",
        "DivActionHelper");
  }

  @Test
  @DisplayName("Java AA handlers emit no Dojo markup and load no AA fragments (#8541)")
  void javaHandlersHaveNoDojoReferences() throws IOException {
    assertNotContains(
        systemDir(),
        "services/src/com/percussion/services/aaclient/PSActionBar.java",
        "dojoType");
    assertNotContains(
        systemDir(),
        "services/src/com/percussion/services/aaclient/PSPageTree.java",
        "dojoType");
    assertNotContains(
        systemDir(),
        "services/src/com/percussion/services/aaclient/PSAAStubUtil.java",
        "sys_aaPageHeader",
        "sys_aaPageActionBar",
        "sys_aaPageFooter");
    assertNotContains(
        systemDir(),
        "services/src/com/percussion/services/assembly/impl/PSAssemblyServlet.java",
        "getAaPageHeader",
        "getAaPageActionBar",
        "getAaPageFooter",
        "ps.aa.controller");
    // #8556: ContentUI snippet-template action emitted dead ps.aa.controller onclick handlers
    // for the legacy AA picker retired in #8541; the decorated HTML must stay inert.
    assertNotContains(
        repoRootDir(),
        "modules/ContentUI/src/main/java/com/percussion/content/ui/aa/actions/impl/"
            + "PSGetAllowedSnippetTemplatesAction.java",
        "ps.aa.controller");
  }

  /** Repo root: walk up from the system module dir until {@code modules/ContentUI} is found. */
  private static Path repoRootDir() {
    Path dir = systemDir();
    while (dir != null) {
      Path candidate = dir.resolve("modules").resolve("ContentUI");
      if (Files.isDirectory(candidate)) {
        return dir;
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException(
        "Could not locate repo root (modules/ContentUI) from system dir=" + systemDir());
  }
}
