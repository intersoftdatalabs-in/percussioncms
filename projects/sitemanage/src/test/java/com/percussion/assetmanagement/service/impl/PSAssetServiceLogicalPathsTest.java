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

package com.percussion.assetmanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.cms.objectstore.server.PSItemDefManager;
import com.percussion.itemmanagement.service.IPSItemService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.pathmanagement.data.PSFolderProperties;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.share.service.IPSDataItemSummaryService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.IPSNameGenerator;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.workflow.service.IPSSteppedWorkflowMetadata;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Behavioral proof for the CMS content-repository logical-path joins in {@link PSAssetService}
 * adjudicated in issue #9102. Both flagged joins build CMS repository paths (finder/root form
 * handed to {@link IPSFolderHelper#findItem(String)} and {@link IPSContentWs#getIdByPath(String)}),
 * never OS filesystem paths, so the '/' joins are intentional on every platform.
 */
@Tag("UnitTest")
class PSAssetServiceLogicalPathsTest {

  private static final String ASSET_ROOT_SUB = "//Folders/$System$";
  private static final String ASSET_FOLDER = ASSET_ROOT_SUB + "/Assets/my-folder";

  private IPSFolderHelper folderHelper;
  private IPSContentWs contentWs;
  private PSAssetService assetService;

  @BeforeEach
  void setUp() {
    folderHelper = mock(IPSFolderHelper.class);
    contentWs = mock(IPSContentWs.class);
    assetService =
        new PSAssetService(
            mock(IPSIdMapper.class),
            mock(IPSPageService.class),
            mock(IPSTemplateService.class),
            mock(IPSWidgetService.class),
            mock(IPSContentDesignWs.class),
            mock(IPSAssetDao.class),
            mock(IPSDataItemSummaryService.class),
            mock(IPSWidgetAssetRelationshipService.class),
            mock(PSItemDefManager.class),
            mock(IPSWorkflowService.class),
            mock(IPSNameGenerator.class),
            folderHelper,
            contentWs,
            mock(IPSItemWorkflowService.class),
            mock(PSAssetUploadFolderPathMap.class),
            mock(IPSUserService.class),
            mock(IPSSteppedWorkflowMetadata.class),
            mock(IPSItemService.class));
  }

  @Test
  void getWorkflowIdFromFolder_prefixesBareFolderWithRepositoryRootSlashJoin() throws Exception {
    IPSItemSummary folderSummary = mock(IPSItemSummary.class);
    when(folderSummary.getType()).thenReturn("Folder");
    when(folderSummary.getId()).thenReturn("folder-1");
    PSFolderProperties props = new PSFolderProperties();
    when(folderHelper.findItem(ASSET_ROOT_SUB + "/Assets/my-folder")).thenReturn(folderSummary);
    when(folderHelper.findFolderProperties("folder-1")).thenReturn(props);
    when(folderHelper.getValidWorkflowId(props)).thenReturn(7);

    int wfId = invokePrivate("getWorkflowIdFromFolder", new Class<?>[] {String.class}, "Assets/my-folder");

    assertEquals(7, wfId);
    // The ASSET_ROOT_SUB + "/" join must produce the CMS repository path unchanged on every
    // platform (Path.resolve/File.separator would corrupt the repository lookup).
    verify(folderHelper).findItem("//Folders/$System$/Assets/my-folder");
  }

  @Test
  void getWorkflowIdFromFolder_keepsRepositoryQualifiedPathUnchanged() throws Exception {
    String repositoryPath = ASSET_ROOT_SUB + "/Assets/already-qualified";
    IPSItemSummary folderSummary = mock(IPSItemSummary.class);
    when(folderSummary.getType()).thenReturn("Folder");
    when(folderSummary.getId()).thenReturn("folder-2");
    PSFolderProperties props = new PSFolderProperties();
    when(folderHelper.findItem(repositoryPath)).thenReturn(folderSummary);
    when(folderHelper.findFolderProperties("folder-2")).thenReturn(props);
    when(folderHelper.getValidWorkflowId(props)).thenReturn(11);

    int wfId =
        invokePrivate("getWorkflowIdFromFolder", new Class<?>[] {String.class}, repositoryPath);

    assertEquals(11, wfId);
    verify(folderHelper).findItem(repositoryPath);
  }

  @Test
  void getUniqueName_probesChildItemWithRepositorySlashJoin() throws Exception {
    when(contentWs.getIdByPath(ASSET_FOLDER + "/hero.png")).thenReturn(mock(IPSGuid.class));
    when(contentWs.getIdByPath(ASSET_FOLDER + "/hero-1.png")).thenReturn(null);

    String uniqueName =
        invokePrivate(
            "getUniqueName",
            new Class<?>[] {String.class, String.class},
            ASSET_FOLDER,
            "hero.png");

    assertEquals("hero-1.png", uniqueName);
    verify(contentWs).getIdByPath("//Folders/$System$/Assets/my-folder/hero.png");
    verify(contentWs).getIdByPath("//Folders/$System$/Assets/my-folder/hero-1.png");
  }

  @Test
  void getUniqueName_returnsOriginalNameWhenChildDoesNotExist() throws Exception {
    when(contentWs.getIdByPath(ASSET_FOLDER + "/fresh.png")).thenReturn(null);

    String uniqueName =
        invokePrivate(
            "getUniqueName",
            new Class<?>[] {String.class, String.class},
            ASSET_FOLDER,
            "fresh.png");

    assertEquals("fresh.png", uniqueName);
    verify(contentWs).getIdByPath("//Folders/$System$/Assets/my-folder/fresh.png");
    verifyNoMoreInteractions(contentWs);
  }

  @Test
  void logicalPathSourceKeepsHardcodedSepAdjudicationMarkers() throws Exception {
    // Issue #9102: the two '/' joins are CMS content-repository logical paths, not OS paths; pin
    // the in-source suppression markers next to their sinks so a portability sweep cannot strip
    // them and re-introduce the preexisting paths.hardcoded_sep rows.
    List<String> lines = Files.readAllLines(locateAssetServiceSource());
    String slashCharLiteral = "'" + String.valueOf((char) 0x2F) + "'";
    String uniqueNameSink = "folderPath + " + slashCharLiteral + " + newName";
    int markers = 0;
    for (int i = 0; i < lines.size(); i++) {
      if (!lines.get(i).contains("mkd-code-review[paths.hardcoded_sep]")) {
        continue;
      }
      markers++;
      int end = Math.min(i + 5, lines.size());
      String window = String.join("\n", lines.subList(i, end));
      assertTrue(
          window.contains("PSAssetPathItemService.ASSET_ROOT_SUB + \"/\" + parentFolderPath")
              || window.contains(uniqueNameSink),
          "marker at line " + (i + 1) + " is not adjacent to a logical-path sink: " + window);
    }
    assertEquals(2, markers, "both PSAssetService logical-path sinks must keep the marker");
  }

  @SuppressWarnings("unchecked")
  private <T> T invokePrivate(String name, Class<?>[] paramTypes, Object... args)
      throws Exception {
    Method m = PSAssetService.class.getDeclaredMethod(name, paramTypes);
    m.setAccessible(true);
    try {
      return (T) m.invoke(assetService, args);
    } catch (InvocationTargetException e) {
      if (e.getCause() instanceof Exception exception) throw exception;
      throw e;
    }
  }

  private static Path locateAssetServiceSource() {
    Path moduleRel =
        Path.of(
            "src",
            "main",
            "java",
            "com",
            "percussion",
            "assetmanagement",
            "service",
            "impl",
            "PSAssetService.java");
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
    throw new IllegalStateException("PSAssetService.java not found under user.dir");
  }
}
