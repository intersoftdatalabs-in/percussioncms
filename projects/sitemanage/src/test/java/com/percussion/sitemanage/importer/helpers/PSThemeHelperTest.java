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
package com.percussion.sitemanage.importer.helpers;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.sitemanage.data.PSSite;
import com.percussion.sitemanage.data.PSSiteImportCtx;
import com.percussion.sitemanage.error.PSSiteImportException;
import com.percussion.sitemanage.importer.IPSSiteImportLogger;
import com.percussion.sitemanage.importer.IPSSiteImportLogger.PSLogObjectType;
import com.percussion.sitemanage.importer.PSSiteImportLogger;
import com.percussion.sitemanage.importer.helpers.impl.PSThemeHelper;
import com.percussion.theme.data.PSThemeSummary;
import com.percussion.theme.service.IPSThemeService;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Hermetic unit tests for {@link PSThemeHelper} (issue #9200).
 *
 * <p>This file was previously a a disabled migration stub placeholder. The
 * theme service is mocked and all file operations happen under a JUnit {@code @TempDir}, so the
 * tests exercise theme creation, basic-file renaming, failure cleanup, and rollback offline.
 */
class PSThemeHelperTest {

  @TempDir Path themesRoot;

  /** Exposes the protected name transformation for direct assertion. */
  private static final class TestableThemeHelper extends PSThemeHelper {
    private TestableThemeHelper(IPSThemeService themeService) {
      super(themeService);
    }

    private String processNameForTest(String siteName) {
      return processName(siteName);
    }
  }

  @Test
  void processNameReplacesDotsWithDashes() {
    var helper = new TestableThemeHelper(mock(IPSThemeService.class));

    assertEquals("example-com", helper.processNameForTest("example.com"));
    assertEquals("my-site-example-com", helper.processNameForTest("my.site-example.com"));
    assertEquals("plain", helper.processNameForTest("plain"));
  }

  @Test
  void helperMessageAndThemesRootAccessors() {
    var helper = new PSThemeHelper(mock(IPSThemeService.class));

    assertEquals("creating new theme", helper.getHelperMessage());
    assertEquals("creating new theme", helper.getStatusMessage(""));
    assertEquals("Import: creating new theme", helper.getStatusMessage("Import:"));

    helper.setThemesRootDirectory(themesRoot.toString());
    assertEquals(themesRoot.toString(), helper.getThemesRootDirectory());
  }

  @Test
  void processCreatesThemeRenamesBasicFilesAndUpdatesContext() throws Exception {
    IPSThemeService themeService = mock(IPSThemeService.class);
    var summary = new PSThemeSummary();
    summary.setName("example-com");
    when(themeService.createFromDefault("example-com")).thenReturn(summary);

    Path themeDir = Files.createDirectories(themesRoot.resolve("example-com"));
    Files.writeString(themeDir.resolve("theme.css"), "body {}");
    Files.writeString(themeDir.resolve("theme.png"), "png-bytes");

    var helper = new PSThemeHelper(themeService);
    helper.setThemesRootDirectory(themesRoot.toString());

    PSSiteImportCtx context = newContext("example.com");
    helper.process(null, context);

    verify(themeService).createFromDefault("example-com");
    assertTrue(Files.exists(themeDir.resolve("example-com.css")));
    assertTrue(Files.exists(themeDir.resolve("example-com.png")));
    assertFalse(Files.exists(themeDir.resolve("theme.css")));
    assertFalse(Files.exists(themeDir.resolve("theme.png")));
    assertEquals("example-com", context.getThemeSummary().orElseThrow().getName());
    assertEquals(themesRoot.toString(), context.getThemesRootDirectory().orElseThrow());
    assertTrue(context.getLogger().getLog().contains("Create theme: example-com"));
  }

  @Test
  void processFailureLogsErrorAndThrowsSiteImportException() throws Exception {
    IPSThemeService themeService = mock(IPSThemeService.class);
    when(themeService.createFromDefault("example-com"))
        .thenThrow(new IllegalStateException("no default theme"));

    var helper = new PSThemeHelper(themeService);
    helper.setThemesRootDirectory(themesRoot.toString());

    PSSiteImportCtx context = newContext("example.com");

    assertThrows(PSSiteImportException.class, () -> helper.process(null, context));
    assertTrue(context.getLogger().getLog().contains("Couldn't create theme folder."));
    assertTrue(context.getThemeSummary().isEmpty());
  }

  @Test
  void rollbackDeletesCreatedTheme() throws Exception {
    IPSThemeService themeService = mock(IPSThemeService.class);
    var summary = new PSThemeSummary();
    summary.setName("example-com");
    when(themeService.createFromDefault("example-com")).thenReturn(summary);

    Path themeDir = Files.createDirectories(themesRoot.resolve("example-com"));
    Files.writeString(themeDir.resolve("theme.css"), "body {}");
    Files.writeString(themeDir.resolve("theme.png"), "png-bytes");

    var helper = new PSThemeHelper(themeService);
    helper.setThemesRootDirectory(themesRoot.toString());

    // Rollback follows process() in the import lifecycle in the happy path.
    PSSiteImportCtx context = newContext("example.com");
    helper.process(null, context);

    helper.rollback(null, context);

    verify(themeService).delete("example-com");
  }

  @Test
  void rollbackWithoutPriorProcessStillDeletesTheme() throws Exception {
    IPSThemeService themeService = mock(IPSThemeService.class);
    var summary = new PSThemeSummary();
    summary.setName("example-com");
    var context = newContext("example.com");
    context.setThemeSummary(summary);

    // process() never ran on this helper instance, so its logger field is still null.
    var helper = new PSThemeHelper(themeService);

    helper.rollback(null, context);

    verify(themeService).delete("example-com");
    assertTrue(context.getLogger().getLog().contains("Delete new theme: example-com"));
  }

  @Test
  void rollbackWithoutPriorProcessOrContextLoggerStillDeletesTheme() throws Exception {
    IPSThemeService themeService = mock(IPSThemeService.class);
    var summary = new PSThemeSummary();
    summary.setName("example-com");
    var context = new PSSiteImportCtx();
    context.setThemeSummary(summary);

    var helper = new PSThemeHelper(themeService);

    helper.rollback(null, context);

    verify(themeService).delete("example-com");
  }

  @Test
  void rollbackDeletesThemeEvenWhenLoggerThrows() throws Exception {
    IPSThemeService themeService = mock(IPSThemeService.class);
    IPSSiteImportLogger throwingLogger = mock(IPSSiteImportLogger.class);
    doThrow(new IllegalStateException("log failure"))
        .when(throwingLogger)
        .appendLogMessage(any(), anyString(), anyString());
    var summary = new PSThemeSummary();
    summary.setName("example-com");
    var context = new PSSiteImportCtx();
    context.setThemeSummary(summary);
    context.setLogger(throwingLogger);

    var helper = new PSThemeHelper(themeService);

    helper.rollback(null, context);

    verify(themeService).delete("example-com");
  }

  @Test
  void rollbackWithoutThemeSummaryIsNoOp() {
    var helper = new PSThemeHelper(mock(IPSThemeService.class));

    // No theme summary on the context: rollback must not throw.
    helper.rollback(null, new PSSiteImportCtx());
  }

  private PSSiteImportCtx newContext(String siteName) {
    var site = new PSSite();
    site.setName(siteName);
    var context = new PSSiteImportCtx();
    context.setSite(site);
    context.setLogger(new PSSiteImportLogger(PSLogObjectType.SITE));
    return context;
  }
}
