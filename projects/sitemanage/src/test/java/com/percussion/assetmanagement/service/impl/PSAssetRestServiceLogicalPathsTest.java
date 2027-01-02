/*
 * Copyright (c) 2027 Intersoft Data Labs, Inc.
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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.activity.service.IPSActivityService;
import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.assetmanagement.forms.data.PSFormSummary;
import com.percussion.assetmanagement.forms.service.IPSFormDataService;
import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.cms.objectstore.server.PSItemDefManager;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.services.workflow.data.PSState;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.webservices.content.IPSContentWs;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Behavioral proof for the CMS finder-path join in {@link PSAssetRestService#createFormSummary}
 * adjudicated in issue #9881. The flagged join builds a CMS content-repository finder path (
 * {@code PSPathUtils.getFinderPath} form, e.g. {@code /Assets/...}) for {@link PSFormSummary},
 * never an OS filesystem path, so the '/' join is intentional on every platform.
 */
@Tag("UnitTest")
class PSAssetRestServiceLogicalPathsTest {

  private IPSWorkflowHelper workflowHelper;
  private PSAssetRestService restService;

  @BeforeEach
  void setUp() throws Exception {
    workflowHelper = mock(IPSWorkflowHelper.class);
    PSState state = mock(PSState.class);
    when(state.getName()).thenReturn("Live");
    when(workflowHelper.getState("asset-1")).thenReturn(state);
    restService =
        new PSAssetRestService(
            mock(IPSAssetService.class),
            mock(IPSItemWorkflowService.class),
            mock(IPSWidgetAssetRelationshipService.class),
            workflowHelper,
            mock(IPSFormDataService.class),
            mock(IPSIdMapper.class),
            mock(IPSActivityService.class),
            mock(IPSPageService.class),
            mock(PSItemDefManager.class),
            mock(IPSTemplateService.class),
            mock(IPSContentWs.class),
            mock(IPSRecycleService.class),
            mock(IPSFolderHelper.class));
  }

  @Test
  void createFormSummary_joinsAssetFinderPathWithFormNameUsingRepositorySlash() throws Exception {
    PSFormSummary sum =
        invokeCreateFormSummary(
            formAsset("my-form", List.of("//Folders/$System$/Assets/forms")));

    assertEquals("my-form", sum.getName());
    assertEquals("My Form", sum.getTitle());
    assertEquals("Live", sum.getState());
    // The getFinderPath + '/' join must produce the CMS finder path unchanged on every
    // platform (Path.resolve/File.separator would emit backslashes on Windows and corrupt
    // the finder path handed to the UI/REST consumers).
    assertEquals("/Assets/forms/my-form", sum.getPath().orElseThrow());
  }

  @Test
  void createFormSummary_joinsSiteFinderPathWithFormNameUsingRepositorySlash() throws Exception {
    PSFormSummary sum =
        invokeCreateFormSummary(formAsset("contact", List.of("//Sites/mysite/forms")));

    assertEquals("/Sites/mysite/forms/contact", sum.getPath().orElseThrow());
  }

  @Test
  void createFormSummary_leavesPathUnsetWhenAssetHasNoFolderPaths() throws Exception {
    PSFormSummary sum = invokeCreateFormSummary(formAsset("orphan-form", List.of()));

    assertEquals("orphan-form", sum.getName());
    assertFalse(sum.getPath().isPresent());
  }

  @Test
  void finderPathSourceKeepsHardcodedSepAdjudicationMarker() throws Exception {
    // Issue #9881: the '/' join is a CMS finder path, not an OS path; pin the in-source
    // suppression marker next to its sink so a portability sweep cannot strip it and
    // re-introduce the preexisting paths.hardcoded_sep row.
    List<String> lines = Files.readAllLines(locateAssetRestServiceSource());
    String slashCharLiteral = "'" + String.valueOf((char) 0x2F) + "'";
    String sink = "PSPathUtils.getFinderPath(folderPath) + " + slashCharLiteral + " + name";
    int markers = 0;
    for (int i = 0; i < lines.size(); i++) {
      if (!lines.get(i).contains("mkd-code-review[paths.hardcoded_sep]")) {
        continue;
      }
      markers++;
      int end = Math.min(i + 5, lines.size());
      String window = String.join("\n", lines.subList(i, end));
      assertTrue(window.contains(sink), "marker at line " + (i + 1) + " is not adjacent to the finder-path sink: " + window);
      assertTrue(lines.get(i).contains("#9881"), "marker must cite adjudicating issue #9881");
    }
    assertEquals(1, markers, "the PSAssetRestService finder-path sink must keep the marker");
  }

  private PSAsset formAsset(String name, List<String> folderPaths) {
    PSAsset asset = mock(PSAsset.class);
    when(asset.getName()).thenReturn(name);
    when(asset.getId()).thenReturn("asset-1");
    when(asset.getFields()).thenReturn(Map.of("formtitle", "My Form", "description", "Desc"));
    when(asset.getFolderPaths()).thenReturn(folderPaths);
    return asset;
  }

  private PSFormSummary invokeCreateFormSummary(PSAsset asset) throws Exception {
    Method m = PSAssetRestService.class.getDeclaredMethod("createFormSummary", PSAsset.class);
    m.setAccessible(true);
    try {
      return (PSFormSummary) m.invoke(restService, asset);
    } catch (InvocationTargetException e) {
      if (e.getCause() instanceof Exception exception) throw exception;
      throw e;
    }
  }

  private static Path locateAssetRestServiceSource() {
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
            "PSAssetRestService.java");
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
    throw new IllegalStateException("PSAssetRestService.java not found under user.dir");
  }
}
