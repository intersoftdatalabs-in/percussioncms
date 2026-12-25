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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.data.PSAssetWidgetRelationship;
import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.design.objectstore.PSRelationship;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.rest.assets.Asset;
import com.percussion.rest.assets.IAssetAdaptor;
import com.percussion.rest.pages.Widget;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.IPSNameGenerator;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import com.percussion.user.service.IPSUserService;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * Behavioral proof for the CMS logical-path joins in {@link PageAdaptor} adjudicated in issue
 * #9066. Every path handed to {@link IPSPathService} is a CMS repository (finder-form) path, never
 * an OS filesystem path, so the '/' joins are intentional and must remain unchanged.
 */
@Tag("UnitTest")
class PageAdaptorLogicalPathsTest {

  private static final URI BASE = URI.create("http://localhost/rest");
  private static final String PAGE_ID = "1-101-7";
  private static final String ASSET_ID = "1-101-55";
  private static final String PAGE_A = "1-101-201";
  private static final String PAGE_B = "1-101-202";

  private IPSPathService pathService;
  private IPSWorkflowHelper wfHelper;
  private IPSItemWorkflowService itemWorkflowService;
  private IPSAssetService assetService;
  private PageAdaptor adaptor;

  @BeforeEach
  void setUp() {
    pathService = mock(IPSPathService.class);
    wfHelper = mock(IPSWorkflowHelper.class);
    itemWorkflowService = mock(IPSItemWorkflowService.class);
    assetService = mock(IPSAssetService.class);
    adaptor =
        new PageAdaptor(
            pathService,
            mock(IPSFolderHelper.class),
            mock(IPSSiteSectionService.class),
            mock(IPSIdMapper.class),
            mock(IPSPageService.class),
            mock(IPSTemplateService.class),
            wfHelper,
            mock(IPSContentItemDao.class),
            mock(IPSWidgetService.class),
            mock(IPSWidgetAssetRelationshipService.class),
            mock(IPSNameGenerator.class),
            itemWorkflowService,
            assetService,
            mock(IPSUserService.class),
            mock(IAssetAdaptor.class));
  }

  private static PSPathItem pathItem(String id, String name, String type) {
    PSPathItem item = new PSPathItem();
    item.setId(id);
    item.setName(name);
    item.setType(type);
    return item;
  }

  @Test
  void updateSharedAsset_joinsFolderAndNameAsCmsLogicalPathForFind() throws Exception {
    when(pathService.find("/Assets/shared/hero.png"))
        .thenReturn(pathItem(ASSET_ID, "hero.png", "percImageAsset"));

    PSPage page = new PSPage();
    page.setId(PAGE_ID);
    Widget widget = new Widget();
    widget.setId("42");
    widget.setType("percImageWidget");
    Asset asset = new Asset();
    asset.setFolderPath("/Assets/shared");
    asset.setName("hero.png");

    // updateSharedAsset is private (reached from savePage widget handling); invoke it directly
    // to pin the exact path form handed to IPSPathService.find.
    Method update =
        PageAdaptor.class.getDeclaredMethod(
            "updateSharedAsset", PSPage.class, Widget.class, PSRelationship.class, Asset.class);
    update.setAccessible(true);
    try {
      update.invoke(adaptor, page, widget, null, asset);
    } catch (InvocationTargetException e) {
      fail("updateSharedAsset should not fail for a found shared asset", e.getCause());
    }

    verify(pathService).find("/Assets/shared/hero.png");
    ArgumentCaptor<PSAssetWidgetRelationship> captor =
        ArgumentCaptor.forClass(PSAssetWidgetRelationship.class);
    verify(assetService).createAssetWidgetRelationship(captor.capture());
    assertEquals(PAGE_ID, captor.getValue().getOwnerId());
    assertEquals(42L, captor.getValue().getWidgetId());
    assertEquals(ASSET_ID, captor.getValue().getAssetId());
  }

  @Test
  void approveAllPages_recursionJoinsParentAndChildAsCmsLogicalPath() throws Exception {
    String root = "//Sites/mysite/folder";
    String sub = root + "/sub";
    PSPathItem subFolder = pathItem("folder-sub", "sub", "Folder");
    PSPathItem pageA = pathItem(PAGE_A, "home", "percPage");
    PSPathItem pageB = pathItem(PAGE_B, "landing", "percPage");

    when(pathService.find(root)).thenReturn(pathItem("folder-root", "folder", "Folder"));
    when(pathService.find(sub)).thenReturn(subFolder);
    when(pathService.findChildren(root)).thenReturn(List.of(subFolder, pageA));
    when(pathService.findChildren(sub)).thenReturn(List.of(pageB));
    when(wfHelper.isArchived(PAGE_A)).thenReturn(false);
    when(wfHelper.isArchived(PAGE_B)).thenReturn(false);

    int count = adaptor.approveAllPages(BASE, root);

    assertEquals(2, count);
    // Recursion joins parent and child name with the CMS logical separator, so the
    // finder-form path reaches find/findChildren unchanged on every platform.
    verify(pathService).find(root);
    verify(pathService).find(sub);
    verify(pathService).findChildren(root);
    verify(pathService).findChildren(sub);
    verify(itemWorkflowService).checkIn(PAGE_A);
    verify(itemWorkflowService).checkIn(PAGE_B);
    verify(wfHelper, times(2)).transitionToPending(any());
  }

  @Test
  void logicalPathSourceKeepsHardcodedSepAdjudicationMarkers() throws Exception {
    // Issue #9066: the two "/" joins are CMS logical repository paths, not OS paths; pin the
    // in-source suppression markers next to their sinks so a portability sweep cannot strip
    // them and re-introduce the preexisting paths.hardcoded_sep rows. Issue #8969 adds the
    // third join (promote target path) under the same adjudication.
    List<String> lines = Files.readAllLines(locateAdaptorSource());
    int markers = 0;
    for (int i = 0; i < lines.size(); i++) {
      if (!lines.get(i).contains("mkd-code-review[paths.hardcoded_sep]")) {
        continue;
      }
      markers++;
      int end = Math.min(i + 4, lines.size());
      String window = String.join("\n", lines.subList(i, end));
      assertTrue(
          window.contains("asset.getFolderPath() + \"/\" + asset.getName()")
              || window.contains("path + \"/\" + child.getName()")
              || window.contains("folderPath + \"/\" + name"),
          "marker at line " + (i + 1) + " is not adjacent to a logical-path sink: " + window);
    }
    assertEquals(3, markers, "all PageAdaptor logical-path joins must keep the marker");
  }

  private static Path locateAdaptorSource() {
    Path moduleRel =
        Path.of("src", "main", "java", "com", "percussion", "apibridge", "PageAdaptor.java");
    Path rootRel = Path.of("projects", "sitemanage").resolve(moduleRel);
    Path dir = Path.of(System.getProperty("user.dir")).toAbsolutePath();
    while (dir != null) {
      Path moduleCandidate = dir.resolve(moduleRel);
      if (Files.isRegularFile(moduleCandidate)) {
        return moduleCandidate;
      }
      Path rootCandidate = dir.resolve(rootRel);
      if (Files.isRegularFile(rootCandidate)) {
        return rootCandidate;
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException("PageAdaptor.java not found under user.dir");
  }
}
