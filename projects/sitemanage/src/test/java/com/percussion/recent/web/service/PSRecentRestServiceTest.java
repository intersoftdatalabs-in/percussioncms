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
package com.percussion.recent.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.data.PSTemplateSummaryList;
import com.percussion.pagemanagement.data.PSWidgetContentType;
import com.percussion.pagemanagement.data.PSWidgetContentTypeList;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.data.PSPathItemList;
import com.percussion.recent.service.rest.IPSRecentService;
import com.percussion.recent.service.rest.impl.PSRecentRestService;
import com.percussion.share.data.PSItemProperties;
import com.percussion.share.data.PSItemPropertiesList;
import com.percussion.share.service.exception.PSDataServiceException;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Behavioral tests for {@link PSRecentRestService} (issue #9129): recent lookups wrap service
 * results in their list DTO types, write endpoints delegate with the expected arguments, and the
 * asset-type lookup surfaces data-service failures as a web application error.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class PSRecentRestServiceTest {

  @Mock private IPSRecentService recentService;

  private PSRecentRestService restService;

  @BeforeEach
  void setUp() {
    restService = new PSRecentRestService(recentService);
  }

  @Test
  void findRecentItemUsesArchivedFlagFalseAndWrapsList() {
    PSItemProperties item = new PSItemProperties();
    item.setName("Home");
    when(recentService.findRecentItem(false)).thenReturn(List.of(item));

    List<PSItemProperties> result = restService.findRecentItem();

    assertInstanceOf(PSItemPropertiesList.class, result);
    assertEquals(1, result.size());
    assertEquals("Home", result.get(0).getName());
  }

  @Test
  void findRecentNonArchivedItemUsesArchivedFlagTrue() {
    when(recentService.findRecentItem(true)).thenReturn(List.of());

    List<PSItemProperties> result = restService.findRecentNonArchivedItem();

    assertInstanceOf(PSItemPropertiesList.class, result);
    verify(recentService).findRecentItem(true);
  }

  @Test
  void findRecentTemplateWrapsTemplateList() {
    PSTemplateSummary summary = new PSTemplateSummary();
    when(recentService.findRecentTemplate("Site")).thenReturn(List.of(summary));

    List<PSTemplateSummary> result = restService.findRecentTemplate("Site");

    assertInstanceOf(PSTemplateSummaryList.class, result);
    assertEquals(1, result.size());
  }

  @Test
  void findRecentSiteFolderWrapsPathItemList() {
    PSPathItem pathItem = new PSPathItem();
    when(recentService.findRecentSiteFolder("Site")).thenReturn(List.of(pathItem));

    List<PSPathItem> result = restService.findRecentSiteFolder("Site");

    assertInstanceOf(PSPathItemList.class, result);
    assertEquals(1, result.size());
  }

  @Test
  void findRecentAssetFolderWrapsPathItemList() {
    PSPathItem pathItem = new PSPathItem();
    when(recentService.findRecentAssetFolder()).thenReturn(List.of(pathItem));

    List<PSPathItem> result = restService.findRecentAssetFolder();

    assertInstanceOf(PSPathItemList.class, result);
    assertEquals(1, result.size());
  }

  @Test
  void findRecentAssetTypeWrapsWidgetTypeList() throws Exception {
    PSWidgetContentType type = new PSWidgetContentType();
    when(recentService.findRecentAssetType()).thenReturn(List.of(type));

    List<PSWidgetContentType> result = restService.findRecentAssetType();

    assertInstanceOf(PSWidgetContentTypeList.class, result);
    assertEquals(1, result.size());
  }

  @Test
  void findRecentAssetTypeWrapsDataServiceFailure() throws Exception {
    when(recentService.findRecentAssetType()).thenThrow(new PSDataServiceException("failed"));

    assertThrows(WebApplicationException.class, () -> restService.findRecentAssetType());
  }

  @Test
  void addRecentOperationsDelegateWithArguments() {
    restService.addRecentItem("item-1");
    restService.addRecentTemplate("Site", "template-1");
    restService.addRecentSiteFolder("/Sites/folder");
    restService.addRecentAssetFolder("/Assets/folder");
    restService.addRecentItemByUser("alice", "item-2");
    restService.addRecentTemplateByUser("alice", "Site", "template-2");
    restService.addRecentSiteFolderByUser("alice", "/Sites/folder-2");
    restService.addRecentAssetFolderByUser("alice", "/Assets/folder-2");
    restService.addRecentAssetType("type-1");

    verify(recentService).addRecentItem("item-1");
    verify(recentService).addRecentTemplate("Site", "template-1");
    verify(recentService).addRecentSiteFolder("/Sites/folder");
    verify(recentService).addRecentAssetFolder("/Assets/folder");
    verify(recentService).addRecentItemByUser("alice", "item-2");
    verify(recentService).addRecentTemplateByUser("alice", "Site", "template-2");
    verify(recentService).addRecentSiteFolderByUser("alice", "/Sites/folder-2");
    verify(recentService).addRecentAssetFolderByUser("alice", "/Assets/folder-2");
    verify(recentService).addRecentAssetType("type-1");
  }

  @Test
  void deleteOperationsDelegateWithArguments() {
    restService.deleteUserRecent("alice");
    restService.deleteSiteRecent("Site");

    verify(recentService).deleteUserRecent("alice");
    verify(recentService).deleteSiteRecent("Site");
  }
}
