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
package com.percussion.assetmanagement.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.impl.PSAssetNewFolderPathResolver;
import com.percussion.assetmanagement.service.impl.PSAssetNewFolderPathResolver.PSResolvedFolderPath.PSResolvedFolderPathType;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.sitemanage.data.PSSiteSummary;
import com.percussion.sitemanage.service.IPSSiteTemplateService;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for {@link PSAssetNewFolderPathResolver#resolveFolderPath}. Restored
 * (#9201): the previous version of this file was a disabled placeholder with no assertions.
 */
class PSAssetNewFolderPathResolverTest {

  private static final String SITE_PATH = "//Sites/TestSite";
  private static final String IN_SITE_ASSET_PATH = "//Sites/TestSite/Assets";
  private static final String OUTSIDE_ASSET_PATH = "//Assets";
  private static final String PAGE_FOLDER_PATH = "//Sites/TestSite/Pages";

  private IPSPageService pageService;
  private IPSSiteTemplateService siteTemplateService;
  private PSAssetNewFolderPathResolver resolver;

  @BeforeEach
  void setUp() {
    pageService = mock(IPSPageService.class);
    siteTemplateService = mock(IPSSiteTemplateService.class);
    resolver = new PSAssetNewFolderPathResolver(pageService, siteTemplateService);
  }

  private IPSItemSummary item(String type, String id, List<String> folderPaths) {
    var item = mock(IPSItemSummary.class);
    when(item.getType()).thenReturn(type);
    when(item.getId()).thenReturn(id);
    when(item.getFolderPaths()).thenReturn(folderPaths);
    return item;
  }

  private void siteForTemplate(String templateId) {
    var site = new PSSiteSummary();
    site.setFolderPath(SITE_PATH);
    when(siteTemplateService.findSitesByTemplate(templateId)).thenReturn(List.of(site));
  }

  @Test
  void templateOwnerAssetAlreadyInSiteFolder() throws Exception {
    siteForTemplate("tpl-1");
    var owner =
        item(IPSTemplateService.TPL_CONTENT_TYPE, "tpl-1", List.of(SITE_PATH));
    var asset = item("percAsset", "asset-1", List.of(IN_SITE_ASSET_PATH));

    var resolved = resolver.resolveFolderPath(owner, asset);
    assertEquals(PSResolvedFolderPathType.TEMPLATE, resolved.getType());
    assertTrue(resolved.isAlreadyInFolder());
    assertEquals(IN_SITE_ASSET_PATH, resolved.getFolderPath());
  }

  @Test
  void templateOwnerAssetOutsideSiteResolvesToSiteRoot() throws Exception {
    siteForTemplate("tpl-1");
    var owner =
        item(IPSTemplateService.TPL_CONTENT_TYPE, "tpl-1", List.of(SITE_PATH));
    var asset = item("percAsset", "asset-1", List.of(OUTSIDE_ASSET_PATH));

    var resolved = resolver.resolveFolderPath(owner, asset);
    assertEquals(PSResolvedFolderPathType.TEMPLATE, resolved.getType());
    assertFalse(resolved.isAlreadyInFolder());
    assertEquals(SITE_PATH, resolved.getFolderPath());
  }

  @Test
  void templateWithoutSiteIsRejected() {
    when(siteTemplateService.findSitesByTemplate(anyString())).thenReturn(List.of());
    var owner =
        item(IPSTemplateService.TPL_CONTENT_TYPE, "tpl-1", List.of(SITE_PATH));
    var asset = item("percAsset", "asset-1", List.of(OUTSIDE_ASSET_PATH));

    assertThrows(IllegalArgumentException.class, () -> resolver.resolveFolderPath(owner, asset));
  }

  @Test
  void pageOwnerAssetAlreadyInTemplateSite() throws Exception {
    siteForTemplate("tpl-1");
    var page = mock(PSPage.class);
    when(page.getTemplateId()).thenReturn("tpl-1");
    when(pageService.find("page-1")).thenReturn(page);
    var owner = item(IPSPageService.PAGE_CONTENT_TYPE, "page-1", List.of(PAGE_FOLDER_PATH));
    var asset = item("percAsset", "asset-1", List.of(IN_SITE_ASSET_PATH));

    var resolved = resolver.resolveFolderPath(owner, asset);
    assertEquals(PSResolvedFolderPathType.PAGE, resolved.getType());
    assertTrue(resolved.isAlreadyInFolder());
    assertEquals(IN_SITE_ASSET_PATH, resolved.getFolderPath());
  }

  @Test
  void pageOwnerAssetOutsideSiteResolvesToPageFolder() throws Exception {
    siteForTemplate("tpl-1");
    var page = mock(PSPage.class);
    when(page.getTemplateId()).thenReturn("tpl-1");
    when(page.getFolderPath()).thenReturn(PAGE_FOLDER_PATH);
    when(pageService.find("page-1")).thenReturn(page);
    var owner = item(IPSPageService.PAGE_CONTENT_TYPE, "page-1", List.of(PAGE_FOLDER_PATH));
    var asset = item("percAsset", "asset-1", List.of(OUTSIDE_ASSET_PATH));

    var resolved = resolver.resolveFolderPath(owner, asset);
    assertEquals(PSResolvedFolderPathType.PAGE, resolved.getType());
    assertFalse(resolved.isAlreadyInFolder());
    assertEquals(PAGE_FOLDER_PATH, resolved.getFolderPath());
  }

  @Test
  void pageWithoutTemplateIsRejected() throws Exception {
    var page = mock(PSPage.class);
    when(page.getTemplateId()).thenReturn(null);
    when(pageService.find("page-1")).thenReturn(page);
    var owner = item(IPSPageService.PAGE_CONTENT_TYPE, "page-1", List.of(PAGE_FOLDER_PATH));
    var asset = item("percAsset", "asset-1", List.of(OUTSIDE_ASSET_PATH));

    RuntimeException ex =
        assertThrows(RuntimeException.class, () -> resolver.resolveFolderPath(owner, asset));
    assertTrue(ex.getMessage().contains("does not have a template"));
  }

  @Test
  void unsupportedOwnerTypeIsRejected() {
    var owner = item("percFolder", "folder-1", List.of("//Sites"));
    var asset = item("percAsset", "asset-1", List.of(OUTSIDE_ASSET_PATH));

    assertThrows(IllegalStateException.class, () -> resolver.resolveFolderPath(owner, asset));
  }
}
