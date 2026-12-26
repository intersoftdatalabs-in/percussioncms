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
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.service.IPSPageCatalogService;
import com.percussion.pathmanagement.service.impl.PSPathUtils;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.sitemanage.data.PSSiteImportCtx;
import com.percussion.sitemanage.importer.helpers.impl.PSLinkExtractionHelper;
import com.percussion.theme.data.PSThemeSummary;
import com.percussion.theme.service.IPSThemeService;
import org.junit.jupiter.api.Test;

/**
 * Hermetic unit tests for {@link PSLinkExtractionHelper} (issue #9200).
 *
 * <p>This file was previously a a disabled migration stub placeholder. The
 * full {@code process(...)} pipeline needs a Spring-managed queue, page catalog, and JCR folder
 * services, so these tests cover the helper's deterministic seams with mocked collaborators: the
 * helper message, the finder-path calculation, and theme root resolution. The HTTP-status
 * cataloging gate is covered separately by {@code PSLinkExtractionHelperCatalogStatusTest} in the
 * {@code impl} package.
 */
class PSLinkExtractionHelperTest {

  /** Exposes protected seams that are pure functions of their arguments. */
  private static final class TestableLinkExtractionHelper extends PSLinkExtractionHelper {
    private TestableLinkExtractionHelper(IPSThemeService themeService) {
      super(
          mock(IPSPageCatalogService.class),
          themeService,
          mock(IPSPageDao.class),
          mock(IPSItemWorkflowService.class),
          mock(IPSFolderHelper.class));
    }

    private String finderPathFor(String siteName, String targetPathUrl) {
      return getFinderPathForTargetItem(siteName, targetPathUrl);
    }

    private String themeRootUrlFor(PSSiteImportCtx context) {
      return getThemeRootUrl(context);
    }

    private String themeRootDirectoryFor(PSSiteImportCtx context) {
      return getThemeRootDirectory(context);
    }
  }

  private static TestableLinkExtractionHelper newHelper(IPSThemeService themeService) {
    return new TestableLinkExtractionHelper(themeService);
  }

  @Test
  void helperMessageIsExtractingLinks() {
    var helper = newHelper(mock(IPSThemeService.class));

    assertEquals("extracting links", helper.getHelperMessage());
    assertEquals("extracting links", helper.getStatusMessage(""));
    assertEquals("Import: extracting links", helper.getStatusMessage("Import:"));
  }

  @Test
  void rollbackIsNoOp() {
    var helper = newHelper(mock(IPSThemeService.class));

    // Rollback is documented as NOOP for this optional helper; it must not throw or need state.
    helper.rollback(null, new PSSiteImportCtx());
  }

  @Test
  void finderPathPrefixesSitesRootAndSiteName() {
    var helper = newHelper(mock(IPSThemeService.class));

    assertEquals(
        PSPathUtils.SITES_FINDER_ROOT + "/example/docs/guide.html",
        helper.finderPathFor("example", "/docs/guide.html"));
    // A target path without a leading slash gets one prepended.
    assertEquals(
        PSPathUtils.SITES_FINDER_ROOT + "/example/docs/guide.html",
        helper.finderPathFor("example", "docs/guide.html"));
    assertEquals(PSPathUtils.SITES_FINDER_ROOT + "/example/", helper.finderPathFor("example", "/"));
  }

  @Test
  void themeRootResolutionDelegatesToThemeServiceWithThemeName() {
    IPSThemeService themeService = mock(IPSThemeService.class);
    when(themeService.getThemeRootUrl("example-theme")).thenReturn("/web_resources/themes/example-theme");
    when(themeService.getThemeRootDirectory("example-theme"))
        .thenReturn("/srv/themes/example-theme");

    var helper = newHelper(themeService);
    var context = new PSSiteImportCtx();
    var summary = new PSThemeSummary();
    summary.setName("example-theme");
    context.setThemeSummary(summary);

    assertEquals("/web_resources/themes/example-theme", helper.themeRootUrlFor(context));
    assertEquals("/srv/themes/example-theme", helper.themeRootDirectoryFor(context));
  }

  @Test
  void themeRootResolutionWithoutThemeSummaryUsesEmptyName() {
    IPSThemeService themeService = mock(IPSThemeService.class);
    when(themeService.getThemeRootUrl("")).thenReturn("/web_resources/themes/");
    when(themeService.getThemeRootDirectory("")).thenReturn("/srv/themes/");

    var helper = newHelper(themeService);

    assertEquals("/web_resources/themes/", helper.themeRootUrlFor(new PSSiteImportCtx()));
    assertEquals(
        "/srv/themes/", helper.themeRootDirectoryFor(new PSSiteImportCtx()));
  }

  @Test
  void assetsDirectoryConstantsKeepCmsLogicalPrefix() {
    // CMS logical folder paths always use '/' regardless of OS (see cross-platform rules);
    // these constants are the prefix/suffix applied to imported image assets.
    assertEquals("/Assets/uploads/", PSLinkExtractionHelper.ASSETS_DIR_PREFIX);
    assertEquals("/import/", PSLinkExtractionHelper.ASSETS_DIR_SUFFIX);
    assertTrue(PSLinkExtractionHelper.ASSETS_DIR_PREFIX.startsWith("/"));
  }
}
