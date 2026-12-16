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

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.fastforward.managednav.IPSManagedNavService;
import com.percussion.pagemanagement.assembler.IPSRenderAssemblyBridge;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.pathmanagement.service.IPSPathService.PSPathNotFoundServiceException;
import com.percussion.rest.errors.FolderNotFoundException;
import com.percussion.rest.errors.NotAuthorizedException;
import com.percussion.recent.service.rest.IPSRecentService;
import com.percussion.redirect.service.IPSRedirectService;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.PSDataItemSummary;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.content.IPSContentWs;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.net.URI;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Verifies the FolderAdaptor link/unlink REST contract used by {@code
 * FoldersResource#linkFolderItem} and {@code FoldersResource#unlinkFolderItem}
 * (#8205, parent #4530).
 *
 * <p>Link adds the item to the target folder via {@code
 * IPSContentWs.addFolderChildren} without cloning. Unlink removes it from one
 * folder via {@code removeFolderChildren(..., purge=false)}; unlinking the
 * last remaining folder is HTTP 409, never a silent orphan.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class FolderAdaptorLinkUnlinkTest {

  @Mock private IPSPathService pathService;
  @Mock private IPSFolderHelper folderHelper;
  @Mock private IPSSiteSectionService sectionService;
  @Mock private IPSManagedNavService navSrv;
  @Mock private IPSIdMapper idMapper;
  @Mock private IPSPageService pageService;
  @Mock private IPSTemplateService templateService;
  @Mock private IPSPageDaoHelper pageDaoHelper;
  @Mock private IPSPageDao pageDao;
  @Mock private IPSContentWs contentService;
  @Mock private IPSRenderAssemblyBridge asmBridge;
  @Mock private IPSUserService userService;
  @Mock private IPSRedirectService redirectService;
  @Mock private IPSSiteDataService siteDataService;
  @Mock private IPSRecentService recentService;

  private FolderAdaptor adaptor;
  private final URI base = URI.create("http://localhost/rest");

  private static final String ITEM = "//Folders/$System$/Assets/src/item";
  private static final String TARGET = "//Folders/$System$/Assets/dst";

  @BeforeEach
  void setUp() throws Exception {
    adaptor =
        new FolderAdaptor(
            pathService,
            folderHelper,
            sectionService,
            navSrv,
            idMapper,
            pageService,
            templateService,
            pageDaoHelper,
            pageDao,
            contentService,
            asmBridge,
            userService,
            redirectService,
            siteDataService,
            recentService);
    PSCurrentUser admin = new PSCurrentUser();
    admin.setName("admin1");
    when(userService.getCurrentUser()).thenReturn(admin);
    when(userService.isAdminUser("admin1")).thenReturn(true);
  }

  private PSDataItemSummary asset() {
    PSDataItemSummary source = new PSDataItemSummary();
    source.setId("1-101-7");
    source.setType("percFileAsset");
    return source;
  }

  @Test
  void linkFolderItemAddsChildWithoutCloning() throws Exception {
    PSDataItemSummary source = asset();
    when(folderHelper.findItem(ITEM)).thenReturn(source);
    when(folderHelper.findFolder(TARGET)).thenReturn(source);
    when(folderHelper.findPaths("1-101-7"))
        .thenReturn(Collections.singletonList("//Folders/$System$/Assets/src"));
    PSLegacyGuid guid = new PSLegacyGuid(101, 1);
    when(idMapper.getGuid("1-101-7")).thenReturn(guid);

    assertDoesNotThrow(() -> adaptor.linkFolderItem(base, ITEM, TARGET));

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<IPSGuid>> guidCap = ArgumentCaptor.forClass(List.class);
    verify(contentService).addFolderChildren(eq(TARGET), guidCap.capture());
    assertEquals(Collections.singletonList(guid), guidCap.getValue());
  }

  @Test
  void linkFolderItemAlreadyLinkedIs409WithoutCallingServer() throws Exception {
    PSDataItemSummary source = asset();
    when(folderHelper.findItem(ITEM)).thenReturn(source);
    when(folderHelper.findFolder(TARGET)).thenReturn(source);
    when(folderHelper.findPaths("1-101-7"))
        .thenReturn(Arrays.asList(
            "//Folders/$System$/Assets/src", "//Folders/$System$/Assets/dst"));

    WebApplicationException thrown =
        assertThrows(
            WebApplicationException.class, () -> adaptor.linkFolderItem(base, ITEM, TARGET));
    assertEquals(Response.Status.CONFLICT.getStatusCode(), thrown.getResponse().getStatus());
    verify(contentService, never()).addFolderChildren(anyString(), anyList());
  }

  @Test
  void linkFolderItemMissingSourceIs404() throws Exception {
    when(folderHelper.findItem(ITEM)).thenThrow(new PSPathNotFoundServiceException("nope"));

    assertThrows(
        FolderNotFoundException.class, () -> adaptor.linkFolderItem(base, ITEM, TARGET));
    verify(contentService, never()).addFolderChildren(anyString(), anyList());
  }

  @Test
  void linkFolderItemMissingTargetIs404() throws Exception {
    PSDataItemSummary source = asset();
    when(folderHelper.findItem(ITEM)).thenReturn(source);
    // Real PSFolderHelper.findFolder contract: missing path throws
    // PSDataServiceException ("Item not found."), not PSPathNotFound (#8205).
    when(folderHelper.findFolder(TARGET))
        .thenThrow(new PSDataServiceException("Item not found."));

    assertThrows(
        FolderNotFoundException.class, () -> adaptor.linkFolderItem(base, ITEM, TARGET));
    verify(contentService, never()).addFolderChildren(anyString(), anyList());
  }

  @Test
  void linkFolderItemNonFolderTargetIs409() throws Exception {
    PSDataItemSummary source = asset();
    when(folderHelper.findItem(ITEM)).thenReturn(source);
    when(folderHelper.findFolder(TARGET))
        .thenThrow(new RuntimeException("Item is not a folder."));

    WebApplicationException thrown =
        assertThrows(
            WebApplicationException.class, () -> adaptor.linkFolderItem(base, ITEM, TARGET));
    assertEquals(Response.Status.CONFLICT.getStatusCode(), thrown.getResponse().getStatus());
    verify(contentService, never()).addFolderChildren(anyString(), anyList());
  }

  @Test
  void linkFolderItemDuplicateNameIs409() throws Exception {
    PSDataItemSummary source = asset();
    when(folderHelper.findItem(ITEM)).thenReturn(source);
    when(folderHelper.findFolder(TARGET)).thenReturn(source);
    when(folderHelper.findPaths("1-101-7"))
        .thenReturn(Collections.singletonList("//Folders/$System$/Assets/src"));
    PSLegacyGuid guid = new PSLegacyGuid(101, 1);
    when(idMapper.getGuid("1-101-7")).thenReturn(guid);
    // DUPLICATE_ITEM_NAME (13212) text for a same-name collision (#8205).
    doThrow(
            new PSErrorException(
                "Failed to add child objects to folder Assets. These objects had non-unique"
                    + " names within the target folder."))
        .when(contentService)
        .addFolderChildren(eq(TARGET), anyList());

    WebApplicationException thrown =
        assertThrows(
            WebApplicationException.class, () -> adaptor.linkFolderItem(base, ITEM, TARGET));
    assertEquals(Response.Status.CONFLICT.getStatusCode(), thrown.getResponse().getStatus());
  }

  @Test
  void linkFolderItemNonAdminIs403() throws Exception {
    when(userService.isAdminUser("admin1")).thenReturn(false);

    assertThrows(
        NotAuthorizedException.class, () -> adaptor.linkFolderItem(base, ITEM, TARGET));
    verify(contentService, never()).addFolderChildren(anyString(), anyList());
  }

  @Test
  void unlinkFolderItemRemovesChildWithoutPurge() throws Exception {
    PSDataItemSummary source = asset();
    when(folderHelper.findItem(ITEM)).thenReturn(source);
    when(folderHelper.findFolder(TARGET)).thenReturn(source);
    when(folderHelper.findPaths("1-101-7"))
        .thenReturn(Arrays.asList(TARGET, "//Folders/$System$/Assets/other"));
    PSLegacyGuid guid = new PSLegacyGuid(101, 1);
    when(idMapper.getGuid("1-101-7")).thenReturn(guid);

    assertDoesNotThrow(() -> adaptor.unlinkFolderItem(base, ITEM, TARGET));

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<IPSGuid>> guidCap = ArgumentCaptor.forClass(List.class);
    verify(contentService).removeFolderChildren(eq(TARGET), guidCap.capture(), eq(false));
    assertEquals(Collections.singletonList(guid), guidCap.getValue());
  }

  @Test
  void unlinkFolderItemLastFolderIs409() throws Exception {
    PSDataItemSummary source = asset();
    when(folderHelper.findItem(ITEM)).thenReturn(source);
    when(folderHelper.findFolder(TARGET)).thenReturn(source);
    when(folderHelper.findPaths("1-101-7")).thenReturn(Collections.singletonList(TARGET));

    WebApplicationException thrown =
        assertThrows(
            WebApplicationException.class, () -> adaptor.unlinkFolderItem(base, ITEM, TARGET));
    assertEquals(Response.Status.CONFLICT.getStatusCode(), thrown.getResponse().getStatus());
    verify(contentService, never())
        .removeFolderChildren(anyString(), anyList(), eq(false));
  }

  @Test
  void unlinkFolderItemMissingFolderIs404() throws Exception {
    PSDataItemSummary source = asset();
    when(folderHelper.findItem(ITEM)).thenReturn(source);
    when(folderHelper.findFolder(TARGET))
        .thenThrow(new PSDataServiceException("Item not found."));

    assertThrows(
        FolderNotFoundException.class, () -> adaptor.unlinkFolderItem(base, ITEM, TARGET));
    verify(contentService, never())
        .removeFolderChildren(anyString(), anyList(), eq(false));
  }

  @Test
  void unlinkFolderItemUnrelatedFolderIs404() throws Exception {
    PSDataItemSummary source = asset();
    when(folderHelper.findItem(ITEM)).thenReturn(source);
    when(folderHelper.findFolder(TARGET)).thenReturn(source);
    // Item lives in src + other, not in TARGET (#8205).
    when(folderHelper.findPaths("1-101-7"))
        .thenReturn(
            Arrays.asList(
                "//Folders/$System$/Assets/src", "//Folders/$System$/Assets/other"));

    assertThrows(
        FolderNotFoundException.class, () -> adaptor.unlinkFolderItem(base, ITEM, TARGET));
    verify(contentService, never())
        .removeFolderChildren(anyString(), anyList(), eq(false));
  }

  @Test
  void unlinkFolderItemMissingItemIs404() throws Exception {
    when(folderHelper.findItem(ITEM)).thenThrow(new PSPathNotFoundServiceException("nope"));

    assertThrows(
        FolderNotFoundException.class, () -> adaptor.unlinkFolderItem(base, ITEM, TARGET));
    verify(contentService, never())
        .removeFolderChildren(anyString(), anyList(), eq(false));
  }

  @Test
  void unlinkFolderItemSingleUnrelatedParentIs404Not409() throws Exception {
    PSDataItemSummary source = asset();
    when(folderHelper.findItem(ITEM)).thenReturn(source);
    when(folderHelper.findFolder(TARGET)).thenReturn(source);
    when(folderHelper.findPaths("1-101-7"))
        .thenReturn(Collections.singletonList("//Folders/$System$/Assets/other"));

    assertThrows(
        FolderNotFoundException.class, () -> adaptor.unlinkFolderItem(base, ITEM, TARGET));
    verify(contentService, never())
        .removeFolderChildren(anyString(), anyList(), eq(false));
  }

  @Test
  void unlinkFolderItemNonAdminIs403() throws Exception {
    when(userService.isAdminUser("admin1")).thenReturn(false);

    assertThrows(
        NotAuthorizedException.class, () -> adaptor.unlinkFolderItem(base, ITEM, TARGET));
    verify(contentService, never())
        .removeFolderChildren(anyString(), anyList(), eq(false));
  }
}
