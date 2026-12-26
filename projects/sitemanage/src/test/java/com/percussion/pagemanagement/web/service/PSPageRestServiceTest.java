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
package com.percussion.pagemanagement.web.service;

import static com.percussion.design.objectstore.PSRelationshipConfig.TYPE_FOLDER_CONTENT;
import static com.percussion.design.objectstore.PSRelationshipConfig.TYPE_RECYCLED_CONTENT;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.pagemanagement.data.PSNonSEOPagesRequest;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSPageChangeEvent;
import com.percussion.pagemanagement.data.PSPageChangeEvent.PSPageChangeEventType;
import com.percussion.pagemanagement.data.PSSEOStatistics;
import com.percussion.pagemanagement.data.PSSEOStatisticsList;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.impl.PSPageRestService;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.searchmanagement.data.PSSearchCriteria;
import com.percussion.searchmanagement.service.IPSSearchService;
import com.percussion.services.system.IPSSystemService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.PSNoContent;
import com.percussion.share.data.PSPagedItemList;
import com.percussion.share.data.PSUnassignedResults;
import com.percussion.share.service.IPSDataService;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSParametersValidationException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.share.validation.PSValidationErrors;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Behavioral tests for {@link PSPageRestService} (issue #9129): CRUD delegation, save-time title
 * fallback, validation error passthrough, recycle/restore paths, SEO statistics wrapping, paged
 * search, and error translation for the page REST endpoints.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class PSPageRestServiceTest {

  @Mock private IPSPageService pageService;
  @Mock private IPSRecycleService recycleService;
  @Mock private IPSFolderHelper folderHelper;
  @Mock private IPSSearchService searchService;
  @Mock private IPSSystemService systemService;

  private PSPageRestService restService;

  @BeforeEach
  void setUp() {
    restService =
        new PSPageRestService(
            pageService, recycleService, folderHelper, searchService, systemService);
  }

  @Test
  void deleteDelegatesToPageService() throws Exception {
    restService.delete("page-1");

    verify(pageService).delete("page-1");
  }

  @Test
  void deletePropagatesValidationException() throws Exception {
    doThrow(new PSParametersValidationException(new PSValidationErrors()))
        .when(pageService)
        .delete("page-1");

    assertThrows(PSValidationException.class, () -> restService.delete("page-1"));
  }

  @Test
  void forceDeletePurgeAndForcePurgeDelegateWithFlags() throws Exception {
    restService.forceDelete("page-1");
    restService.purge("page-2");
    restService.forcePurge("page-3");

    verify(pageService).delete("page-1", true);
    verify(pageService).delete("page-2", false, true);
    verify(pageService).delete("page-3", true, true);
  }

  @Test
  void copyDelegatesAndReturnsNewPageId() throws Exception {
    when(pageService.copy("page-1", true)).thenReturn("page-copy");

    assertEquals("page-copy", restService.copy("page-1", true));
  }

  @Test
  void copyWrapsDataServiceFailure() throws Exception {
    when(pageService.copy("page-1", false)).thenThrow(new PSDataServiceException("copy failed"));

    assertThrows(WebApplicationException.class, () -> restService.copy("page-1", false));
  }

  @Test
  void findLoadsPageById() throws Exception {
    PSPage page = new PSPage();
    when(pageService.load("page-1")).thenReturn(page);

    assertSame(page, restService.find("page-1"));
  }

  @Test
  void findWrapsLoadFailure() throws Exception {
    when(pageService.load("page-1"))
        .thenThrow(new IPSDataService.DataServiceLoadException("load failed"));

    assertThrows(WebApplicationException.class, () -> restService.find("page-1"));
  }

  @Test
  void findPageByPathDelegatesAndWrapsPageException() throws Exception {
    PSPage page = new PSPage();
    when(pageService.findPageByPath("/Sites/foo")).thenReturn(page);
    assertSame(page, restService.findPageByPath("/Sites/foo"));

    when(pageService.findPageByPath("/Sites/missing"))
        .thenThrow(new IPSPageService.PSPageException("not found"));

    assertThrows(WebApplicationException.class, () -> restService.findPageByPath("/Sites/missing"));
  }

  @Test
  void saveFallsBackToLinkTitleWhenTitleBlank() throws Exception {
    PSPage page = new PSPage();
    page.setTitle("");
    page.setLinkTitle("Link Title");
    PSPage saved = new PSPage();
    when(pageService.save(any(PSPage.class))).thenReturn(saved);

    PSPage result = restService.save(page);

    assertSame(saved, result);
    ArgumentCaptor<PSPage> captor = ArgumentCaptor.forClass(PSPage.class);
    verify(pageService).save(captor.capture());
    assertEquals("Link Title", captor.getValue().getTitle());
  }

  @Test
  void saveKeepsExistingTitle() throws Exception {
    PSPage page = new PSPage();
    page.setTitle("Page Title");
    page.setLinkTitle("Link Title");
    when(pageService.save(page)).thenReturn(page);

    assertSame(page, restService.save(page));
    assertEquals("Page Title", page.getTitle());
  }

  @Test
  void saveWrapsDataServiceFailureAsInternalServerError() throws Exception {
    PSPage page = new PSPage();
    page.setTitle("Page Title");
    when(pageService.save(any(PSPage.class))).thenThrow(new PSDataServiceException("save failed"));

    WebApplicationException thrown =
        assertThrows(WebApplicationException.class, () -> restService.save(page));

    assertEquals(500, thrown.getResponse().getStatus());
  }

  @Test
  void savePageMetadataNotifiesPageChangeEvent() {
    PSNoContent result = restService.savePageMetadata("page-1");

    ArgumentCaptor<PSPageChangeEvent> captor = ArgumentCaptor.forClass(PSPageChangeEvent.class);
    verify(pageService).notifyPageChange(captor.capture());
    assertEquals("page-1", captor.getValue().getPageId());
    assertEquals(PSPageChangeEventType.PAGE_META_DATA_SAVED, captor.getValue().getType());
    assertNotNull(result);
  }

  @Test
  void savePageMetadataWithNullPageIdDoesNothing() {
    PSNoContent result = restService.savePageMetadata(null);

    verifyNoInteractions(pageService);
    assertNotNull(result);
  }

  @Test
  void changeTemplateDelegatesAndReturnsSuccessNoContent() throws Exception {
    PSNoContent result = restService.changeTemplate("page-1", "template-1");

    verify(pageService).changeTemplate("page-1", "template-1");
    assertEquals("Changed template for page.", result.getOperation());
  }

  @Test
  void changeTemplateRejectsBlankIds() {
    assertThrows(IllegalArgumentException.class, () -> restService.changeTemplate(" ", "t"));
    assertThrows(IllegalArgumentException.class, () -> restService.changeTemplate("p", ""));
    verifyNoInteractions(pageService);
  }

  @Test
  void changeTemplateWrapsDataServiceFailure() throws Exception {
    when(pageService.changeTemplate("page-1", "template-1"))
        .thenThrow(new PSDataServiceException("change failed"));

    assertThrows(
        WebApplicationException.class,
        () -> restService.changeTemplate("page-1", "template-1"));
  }

  @Test
  void restorePageRestoresValidRecycledItem() throws Exception {
    PSPathItem item = new PSPathItem();
    item.setFolderPaths(List.of("//Folders/$System$/Recycling/Sites/foo"));
    when(folderHelper.findItemById("page-1", TYPE_RECYCLED_CONTENT)).thenReturn(item);
    when(folderHelper.isFolderValidForRecycleOrRestore(
            anyString(), anyString(), eq(TYPE_FOLDER_CONTENT), eq(TYPE_RECYCLED_CONTENT)))
        .thenReturn(true);

    PSNoContent result = restService.restorePage("page-1");

    assertEquals("Successfully restored page.", result.getOperation());
    ArgumentCaptor<String> oppositePath = ArgumentCaptor.forClass(String.class);
    verify(folderHelper)
        .isFolderValidForRecycleOrRestore(
            oppositePath.capture(),
            eq("//Folders/$System$/Recycling/Sites/foo"),
            eq(TYPE_FOLDER_CONTENT),
            eq(TYPE_RECYCLED_CONTENT));
    assertEquals("//Sites/foo", oppositePath.getValue());
    verify(recycleService).restoreItem("page-1");
  }

  @Test
  void restorePageFailsWhenFolderIsNotValidForRestore() throws Exception {
    PSPathItem item = new PSPathItem();
    item.setFolderPaths(List.of("//Folders/$System$/Recycling/Sites/foo"));
    when(folderHelper.findItemById("page-2", TYPE_RECYCLED_CONTENT)).thenReturn(item);
    when(folderHelper.isFolderValidForRecycleOrRestore(anyString(), anyString(), anyString(), anyString()))
        .thenReturn(false);

    assertThrows(IPSPageService.PSPageException.class, () -> restService.restorePage("page-2"));
    verify(recycleService, never()).restoreItem(anyString());
  }

  @Test
  void restorePageRejectsBlankPageId() {
    assertThrows(IllegalArgumentException.class, () -> restService.restorePage(" "));
  }

  @Test
  void editAndViewUrlsDelegateAndRejectBlankId() {
    when(pageService.getPageEditUrl("page-1")).thenReturn("/edit/page-1");
    when(pageService.getPageViewUrl("page-1")).thenReturn("/view/page-1");

    assertEquals("/edit/page-1", restService.getPageEditUrl("page-1"));
    assertEquals("/view/page-1", restService.getPageViewUrl("page-1"));
    assertThrows(IllegalArgumentException.class, () -> restService.getPageEditUrl(" "));
    assertThrows(IllegalArgumentException.class, () -> restService.getPageViewUrl(" "));
  }

  @Test
  void validateDelegatesAndReturnsValidationErrors() throws Exception {
    PSPage page = new PSPage();
    PSValidationErrors errors = new PSValidationErrors();
    when(pageService.validate(page)).thenReturn(errors);

    assertSame(errors, restService.validate(page));
  }

  @Test
  void validateDeleteDelegatesAndWrapsResult() throws Exception {
    PSNoContent result = restService.validateDelete("page-1");

    verify(pageService).validateDelete("page-1");
    assertEquals("validateDelete", result.getOperation());
  }

  @Test
  void findNonSEOPagesWrapsInSeoStatisticsList() throws Exception {
    PSNonSEOPagesRequest request = new PSNonSEOPagesRequest();
    PSSEOStatistics stat = mock(PSSEOStatistics.class);
    when(pageService.findNonSEOPages(request)).thenReturn(List.of(stat));

    List<PSSEOStatistics> result = restService.findNonSEOPages(request);

    assertInstanceOf(PSSEOStatisticsList.class, result);
    assertEquals(1, result.size());
  }

  @Test
  void getMigrationEmptyFlagDelegates() throws Exception {
    when(pageService.getMigrationEmptyWidgetFlag("page-1")).thenReturn(true);

    assertTrue(restService.getMigrationEmptyFlag("page-1"));
  }

  @Test
  void getUnassignedPagesBySiteDelegatesAndWrapsPageException() throws Exception {
    PSUnassignedResults results = new PSUnassignedResults();
    when(pageService.getUnassignedPagesBySite("Site", 1, 10)).thenReturn(results);
    assertSame(results, restService.getUnassignedPagesBySite("Site", 1, 10));

    when(pageService.getUnassignedPagesBySite("Missing", 1, 10))
        .thenThrow(new IPSPageService.PSPageException("failed"));

    assertThrows(
        WebApplicationException.class,
        () -> restService.getUnassignedPagesBySite("Missing", 1, 10));
  }

  @Test
  void searchValidatesCriteriaAndReturnsServiceResult() throws Exception {
    PSSearchCriteria criteria = new PSSearchCriteria();
    PSSearchCriteria validated = new PSSearchCriteria();
    PSPagedItemList expected = new PSPagedItemList();
    when(searchService.validateSearchCriteria(criteria)).thenReturn(validated);
    when(searchService.getContentIdsForFetchingByStatus(validated)).thenReturn(List.of(1, 2));
    when(searchService.searchByStatus(validated, List.of(1, 2))).thenReturn(expected);

    assertSame(expected, restService.search(criteria));
  }

  @Test
  void isPageItemAndTemplateMigrationVersionDelegate() throws Exception {
    when(pageService.isPageItem("page-1")).thenReturn(true);

    assertTrue(restService.isPageItem("page-1"));
    restService.updateTemplateMigrationVersion("page-1");

    verify(pageService).updateTemplateMigrationVersion("page-1");
  }

  @Test
  void copyWrapsPathNotFoundFailure() throws Exception {
    when(pageService.copy("page-1", false))
        .thenThrow(new IPSPathService.PSPathNotFoundServiceException("not found"));

    assertThrows(WebApplicationException.class, () -> restService.copy("page-1", false));
  }
}
