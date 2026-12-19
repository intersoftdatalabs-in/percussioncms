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
package com.percussion.share.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.monitor.process.PSThumbnailProcessMonitor;
import com.percussion.share.service.impl.PSThumbnailRunner.Function;
import com.percussion.sitemanage.data.PSSiteSummary;
import com.percussion.utils.io.PathUtils;
import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Portable filesystem-path behavior for {@link PSThumbnailRunner} (issue #8558).
 *
 * <p>The template-images probes/writes are real filesystem sinks under the CMS root returned by
 * {@code PSSiteConfigUtils.getRootDirectory()}, so they must resolve with NIO {@link Path} APIs
 * (portable on Windows and Unix) instead of string concatenation plus separator replacement.
 * Tests point the CMS root at a {@link TempDir} with the thread-only RxDir override (precedent:
 * {@code PSAntEditionTaskTest}); a global {@code PSServer.setRxDir(previous)} restore can throw
 * on clean CI when the auto-detected fallback directory does not exist, and must never skip the
 * queue cleanup below.
 */
class PSThumbnailRunnerPathTest {

  @TempDir Path tempDir;

  private final List<String> scheduledIds = new ArrayList<>();

  @BeforeEach
  void setRxRoot() {
    PathUtils.setThreadOnlyRxDir(tempDir.toFile());
  }

  @AfterEach
  void restoreRxRootAndQueue() throws Exception {
    try {
      // checkForPageThumbnail schedules a job (inProcess map + monitor count) when the file is
      // missing; undo both so other tests sharing this JVM see a clean static queue/counter.
      Field inProcessField = PSThumbnailRunner.class.getDeclaredField("inProcess");
      inProcessField.setAccessible(true);
      @SuppressWarnings("unchecked")
      Map<Object, Object> inProcess = (Map<Object, Object>) inProcessField.get(null);
      for (String id : scheduledIds) {
        if (inProcess.remove(id) != null) {
          PSThumbnailProcessMonitor.decrementCount();
        }
      }
    } finally {
      PathUtils.unsetThreadOnlyRxDir(tempDir.toFile());
    }
  }

  @Test
  void resolveHelpersResolveUnderRootWithPortableSegments() {
    assertEquals(
        tempDir.resolve(Path.of("rx_resources", "images", "TemplateImages")),
        PSThumbnailRunner.resolveTemplateImagesDir(tempDir));
    assertEquals(
        tempDir.resolve(Path.of("rx_resources", "images", "TemplateImages", "MySite")),
        PSThumbnailRunner.resolveSiteThumbnailDir(tempDir, "MySite"));
    assertEquals(
        tempDir.resolve(
            Path.of("rx_resources", "images", "TemplateImages", "MySite", "42-page.jpg")),
        PSThumbnailRunner.resolvePageThumbnailFile(tempDir, "MySite", "42"));
  }

  @Test
  void checkForPageThumbnailLeavesFunctionWhenThumbnailExists() throws Exception {
    Path thumbnail = PSThumbnailRunner.resolvePageThumbnailFile(tempDir, "MySite", "42");
    Files.createDirectories(thumbnail.getParent());
    Files.writeString(thumbnail, "thumb");

    PSWorkPackage work = workPackage("42", Function.CHECK_FOR_PAGE_THUMBNAIL);
    newRunner().checkForPageThumbnail(work);

    assertEquals(Function.CHECK_FOR_PAGE_THUMBNAIL, work.getFunction());
  }

  @Test
  void checkForPageThumbnailSchedulesGenerationWhenThumbnailMissing() {
    PSWorkPackage work = workPackage("43", Function.CHECK_FOR_PAGE_THUMBNAIL);
    scheduledIds.add("43");

    newRunner().checkForPageThumbnail(work);

    assertEquals(Function.GENERATE_PAGE_THUMBNAIL, work.getFunction());
  }

  @Test
  void deleteRemovesOnlyMatchingThumbnailsUnderTemplateImages() throws Exception {
    Path templateThumb = createThumbnail("MySite", "123-template.jpg");
    Path pageThumb = createThumbnail("MySite", "123-page.jpg");
    Path otherPageThumb = createThumbnail("MySite", "999-page.jpg");
    Path notes = createThumbnail("MySite", "notes.txt");

    newRunner().delete(workPackage("123", Function.DELETE_PAGE_THUMBNAIL));

    assertFalse(Files.exists(templateThumb));
    assertFalse(Files.exists(pageThumb));
    assertTrue(Files.exists(otherPageThumb));
    assertTrue(Files.exists(notes));
  }

  @Test
  void getSiteFolderCreatesSiteThumbnailDirectoryUnderRoot() throws Exception {
    PSWorkPackage work = workPackage("42", Function.GENERATE_PAGE_THUMBNAIL);

    String folder = newRunner().getSiteFolder(work);

    assertEquals(
        tempDir.resolve(Path.of("rx_resources", "images", "TemplateImages", "MySite")),
        Path.of(folder));
    assertTrue(Files.isDirectory(Path.of(folder)));
    // Second call is idempotent: the directory already exists.
    assertEquals(folder, newRunner().getSiteFolder(work));
  }

  private Path createThumbnail(String siteName, String fileName) throws Exception {
    Path dir = PSThumbnailRunner.resolveSiteThumbnailDir(tempDir, siteName);
    Files.createDirectories(dir);
    Path file = dir.resolve(fileName);
    Files.writeString(file, "thumb");
    return file;
  }

  private PSWorkPackage workPackage(String id, Function function) {
    PSWorkPackage work = new PSWorkPackage(id, function);
    PSSiteSummary site = new PSSiteSummary();
    site.setName("MySite");
    work.setSite(site);
    return work;
  }

  private PSThumbnailRunner newRunner() {
    // delete/check/getSiteFolder do not dereference the services when the site is preset.
    return new PSThumbnailRunner(null, null, null, false, Map.of());
  }
}
