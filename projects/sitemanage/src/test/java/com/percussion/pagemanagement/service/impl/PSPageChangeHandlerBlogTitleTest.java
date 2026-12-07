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
package com.percussion.pagemanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.assetmanagement.service.impl.PSWidgetAssetRelationshipService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.services.legacy.IPSCmsObjectMgrInternal;
import com.percussion.services.legacy.PSCmsObjectMgrLocator;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.impl.PSContentItem;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.spring.PSSpringWebApplicationContextUtils;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.springframework.web.context.WebApplicationContext;

/**
 * Behavioral tests for {@code PSPageChangeHandler#updateBlogPostWidgetTitle} (#7819): the page
 * link title is copied into the first blog-post widget found, checkout happens only when needed,
 * and per-asset / relationship failures never escape.
 */
class PSPageChangeHandlerBlogTitleTest {

  private static final String PAGE_TITLE = "New Page Title";

  private MockedStatic<PSCmsObjectMgrLocator> cmsLocator;
  private MockedStatic<PSSpringWebApplicationContextUtils> springUtils;

  private IPSContentItemDao contentItemDao;
  private PSWidgetAssetRelationshipService widgetAssetRelationshipService;
  private IPSItemWorkflowService workFlowService;
  private PSPageChangeHandler handler;

  @BeforeEach
  void setUp() throws Exception {
    cmsLocator = mockStatic(PSCmsObjectMgrLocator.class);
    cmsLocator.when(PSCmsObjectMgrLocator::getObjectManager).thenReturn(mock(IPSCmsObjectMgrInternal.class));

    contentItemDao = mock(IPSContentItemDao.class);
    widgetAssetRelationshipService = mock(PSWidgetAssetRelationshipService.class);
    workFlowService = mock(IPSItemWorkflowService.class);

    WebApplicationContext ctx = mock(WebApplicationContext.class);
    when(ctx.getBean("workflowRestService")).thenReturn(workFlowService);
    springUtils = mockStatic(PSSpringWebApplicationContextUtils.class);
    springUtils.when(PSSpringWebApplicationContextUtils::getWebApplicationContext).thenReturn(ctx);

    handler = new PSPageChangeHandler();
    inject("contentItemDao", contentItemDao);
    inject("widgetAssetRelationshipService", widgetAssetRelationshipService);
  }

  @AfterEach
  void tearDown() {
    springUtils.close();
    cmsLocator.close();
  }

  @Test
  void blogWidgetTitleIsSyncedAndCheckedOutWhenNeeded() throws Exception {
    PSContentItem page = page(PAGE_TITLE);
    PSContentItem blog = asset("asset-1", "percBlogPostAsset", Map.of("displaytitle", "Old"));
    when(widgetAssetRelationshipService.getLocalAssets("page-1")).thenReturn(Set.of("asset-1"));
    when(contentItemDao.find("asset-1")).thenReturn(blog);
    when(workFlowService.isCheckedOutToCurrentUser("asset-1")).thenReturn(false);

    invoke(page);

    assertEquals(PAGE_TITLE, blog.getFields().get("displaytitle"));
    verify(workFlowService).checkOut("asset-1");
    verify(contentItemDao).save(blog);
  }

  @Test
  void checkoutIsSkippedWhenAlreadyCheckedOutToCurrentUser() throws Exception {
    PSContentItem page = page(PAGE_TITLE);
    PSContentItem blog = asset("asset-1", "percBlogPostAsset", Map.of("displaytitle", "Old"));
    when(widgetAssetRelationshipService.getLocalAssets("page-1")).thenReturn(Set.of("asset-1"));
    when(contentItemDao.find("asset-1")).thenReturn(blog);
    when(workFlowService.isCheckedOutToCurrentUser("asset-1")).thenReturn(true);

    invoke(page);

    assertEquals(PAGE_TITLE, blog.getFields().get("displaytitle"));
    verify(workFlowService, never()).checkOut(anyString());
    verify(contentItemDao).save(blog);
  }

  @Test
  void stopsAfterFirstBlogWidget() throws Exception {
    PSContentItem page = page(PAGE_TITLE);
    PSContentItem other = asset("other-1", "percRichTextAsset", Map.of("text", "body"));
    PSContentItem first = asset("blog-1", "percBlogPostAsset", Map.of("displaytitle", "Old 1"));
    PSContentItem second = asset("blog-2", "percBlogPostAsset", Map.of("displaytitle", "Old 2"));
    when(widgetAssetRelationshipService.getLocalAssets("page-1"))
        .thenReturn(new LinkedHashSet<>(List.of("other-1", "blog-1", "blog-2")));
    when(contentItemDao.find("other-1")).thenReturn(other);
    when(contentItemDao.find("blog-1")).thenReturn(first);
    when(workFlowService.isCheckedOutToCurrentUser("blog-1")).thenReturn(true);

    invoke(page);

    assertEquals(PAGE_TITLE, first.getFields().get("displaytitle"));
    assertEquals("Old 2", second.getFields().get("displaytitle"));
    verify(contentItemDao).save(first);
    verify(contentItemDao, never()).find("blog-2");
  }

  @Test
  void widgetWithoutTitleFieldStopsWithoutSave() throws Exception {
    PSContentItem page = page(PAGE_TITLE);
    PSContentItem bare = asset("blog-1", "percBlogPostAsset", Map.of());
    when(widgetAssetRelationshipService.getLocalAssets("page-1"))
        .thenReturn(new LinkedHashSet<>(List.of("blog-1", "blog-2")));
    when(contentItemDao.find("blog-1")).thenReturn(bare);

    invoke(page);

    verify(contentItemDao, never()).save(bare);
    verify(workFlowService, never()).checkOut(anyString());
    verify(contentItemDao, never()).find("blog-2");
  }

  @Test
  void perAssetFailureDoesNotStopLaterAssets() throws Exception {
    PSContentItem page = page(PAGE_TITLE);
    PSContentItem blog = asset("blog-1", "percBlogPostAsset", Map.of("displaytitle", "Old"));
    when(widgetAssetRelationshipService.getLocalAssets("page-1"))
        .thenReturn(new LinkedHashSet<>(List.of("broken-1", "blog-1")));
    when(contentItemDao.find("broken-1")).thenThrow(new PSDataServiceException("gone"));
    when(contentItemDao.find("blog-1")).thenReturn(blog);
    when(workFlowService.isCheckedOutToCurrentUser("blog-1")).thenReturn(true);

    assertDoesNotThrow(() -> invoke(page));

    assertEquals(PAGE_TITLE, blog.getFields().get("displaytitle"));
    verify(contentItemDao).save(blog);
  }

  @Test
  void relationshipFailureIsSwallowed() throws Exception {
    when(widgetAssetRelationshipService.getLocalAssets("page-1"))
        .thenThrow(
            new IPSWidgetAssetRelationshipService.PSWidgetAssetRelationshipServiceException("down"));

    assertDoesNotThrow(() -> invoke(page(PAGE_TITLE)));

    verify(contentItemDao, never()).save(org.mockito.ArgumentMatchers.any());
  }

  private void invoke(PSContentItem page) throws Exception {
    Method m = PSPageChangeHandler.class.getDeclaredMethod("updateBlogPostWidgetTitle", PSContentItem.class);
    m.setAccessible(true);
    m.invoke(handler, page);
  }

  private void inject(String field, Object value) throws Exception {
    Field f = PSPageChangeHandler.class.getDeclaredField(field);
    f.setAccessible(true);
    f.set(handler, value);
  }

  private static PSContentItem page(String linkTitle) {
    PSContentItem page = new PSContentItem();
    page.setId("page-1");
    page.setType("percPage");
    Map<String, Object> fields = new HashMap<>();
    fields.put("resource_link_title", linkTitle);
    page.setFields(fields);
    return page;
  }

  private static PSContentItem asset(String id, String type, Map<String, Object> fields) {
    PSContentItem asset = new PSContentItem();
    asset.setId(id);
    asset.setType(type);
    asset.setFields(new HashMap<>(fields));
    return asset;
  }
}
