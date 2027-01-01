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
package com.percussion.sitemanage.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSPageTemplateService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.impl.PSPageManagementUtils;
import com.percussion.queue.IPSPageImportQueue;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.share.async.IPSAsyncJobService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.IPSFolderPath;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.share.spring.PSSpringWebApplicationContextUtils;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.sitemanage.data.PSSite;
import com.percussion.sitemanage.service.IPSSiteSectionMetaDataService;
import com.percussion.sitemanage.service.PSPageToTemplatePair;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.web.context.WebApplicationContext;

/**
 * Create-template-from-page contract (#9802, parent #8960): the page's {@code
 * additionalHeadContent} is captured before it is cleared on the page so the new template's
 * persisted {@code htmlHeader} receives it (the previous clear-then-read order always wrote
 * {@code ""}); the other head slots transfer and clear the same way; the page is switched to
 * the new template; an operator-supplied name is validated and duplicate-checked before any
 * write, and a blank name keeps the legacy generated-name behavior.
 */
@Tag("UnitTest")
class PSSiteTemplateServiceCreateFromPageTest {

  private static final String PAGE_ID = "42";
  private static final String SITE_ID = "SiteA";
  private static final String SOURCE_TEMPLATE_ID = "7";
  private static final String NEW_TEMPLATE_ID = "99";
  private static final String HEAD_CONTENT = "<meta name=\"generator\" content=\"perc\">";

  private IPSiteDao siteDao;
  private IPSSiteSectionMetaDataService siteSectionMetaDataService;
  private IPSTemplateService templateService;
  private IPSPageService pageService;
  private IPSItemWorkflowService itemWorkflowService;
  private IPSPageTemplateService pageTemplateService;
  private PSSiteTemplateService service;

  @BeforeEach
  void setUp() {
    siteDao = mock(IPSiteDao.class);
    siteSectionMetaDataService = mock(IPSSiteSectionMetaDataService.class);
    templateService = mock(IPSTemplateService.class);
    pageService = mock(IPSPageService.class);
    itemWorkflowService = mock(IPSItemWorkflowService.class);
    pageTemplateService = mock(IPSPageTemplateService.class);
    service =
        new PSSiteTemplateService(
            siteDao,
            siteSectionMetaDataService,
            templateService,
            mock(IPSAsyncJobService.class),
            pageService,
            mock(IPSAssetService.class),
            itemWorkflowService,
            mock(IPSWidgetAssetRelationshipService.class),
            pageTemplateService,
            mock(IPSSiteManager.class),
            mock(IPSFolderHelper.class));
  }

  @Test
  void htmlHeaderPreservationAndPageSwitch() throws Exception {
    PSPage page = page();
    PSTemplate template = new PSTemplate();
    template.setId(NEW_TEMPLATE_ID);
    PSTemplateSummary summary = summary(NEW_TEMPLATE_ID, "MyTpl");

    when(pageService.find(PAGE_ID)).thenReturn(page);
    when(templateService.createTemplate(eq("MyTpl"), eq(SOURCE_TEMPLATE_ID), eq(SITE_ID)))
        .thenReturn(summary);
    when(templateService.load(NEW_TEMPLATE_ID)).thenReturn(template);
    when(templateService.save(template)).thenReturn(template);
    when(pageService.save(page)).thenReturn(page);
    IPSPageImportQueue importQueue = mock(IPSPageImportQueue.class);

    PSTemplateSummary result;
    try (var spring = mockStatic(PSSpringWebApplicationContextUtils.class)) {
      var appCtx = mock(WebApplicationContext.class);
      when(appCtx.getBean("pageImportQueue")).thenReturn(importQueue);
      spring.when(PSSpringWebApplicationContextUtils::getWebApplicationContext).thenReturn(appCtx);
      result = service.createTemplateFromPage(pair("MyTpl"));
    }

    assertEquals(NEW_TEMPLATE_ID, result.getId());
    assertEquals("MyTpl", result.getName());
    // The #9802 regression: htmlHeader is the persisted head-content field
    // and must receive the page's additionalHeadContent, not "".
    assertEquals(HEAD_CONTENT, template.getHtmlHeader());
    assertEquals(HEAD_CONTENT, template.getAdditionalHeadContent());
    assertEquals("after-body", template.getAfterBodyStartContent());
    assertEquals("before-body", template.getBeforeBodyCloseContent());
    assertEquals("page description", template.getDescription());
    // Page-owned slots are cleared after the move.
    assertEquals("", page.getAdditionalHeadContent());
    assertEquals("", page.getAfterBodyStartContent());
    assertEquals("", page.getBeforeBodyCloseContent());
    assertEquals("", page.getDescription());
    // Page switched to the new template under its own checkout.
    verify(itemWorkflowService).checkOut(PAGE_ID);
    verify(pageTemplateService).changeTemplate(PAGE_ID, NEW_TEMPLATE_ID);
    verify(itemWorkflowService).checkIn(PAGE_ID);
    verify(importQueue).removeImportPage(SITE_ID, PAGE_ID);
  }

  @Test
  void blankTemplateNameKeepsGeneratedNameBehavior() throws Exception {
    PSPage page = page();
    PSTemplate template = new PSTemplate();
    template.setId(NEW_TEMPLATE_ID);

    when(pageService.find(PAGE_ID)).thenReturn(page);
    when(templateService.createTemplate(anyString(), eq(SOURCE_TEMPLATE_ID), eq(SITE_ID)))
        .thenReturn(summary(NEW_TEMPLATE_ID, "Template"));
    when(templateService.load(NEW_TEMPLATE_ID)).thenReturn(template);
    when(templateService.save(template)).thenReturn(template);
    when(pageService.save(page)).thenReturn(page);

    try (var spring = mockStatic(PSSpringWebApplicationContextUtils.class)) {
      var appCtx = mock(WebApplicationContext.class);
      when(appCtx.getBean("pageImportQueue")).thenReturn(mock(IPSPageImportQueue.class));
      spring.when(PSSpringWebApplicationContextUtils::getWebApplicationContext).thenReturn(appCtx);
      service.createTemplateFromPage(pair(null));
    }

    var nameCaptor = ArgumentCaptor.forClass(String.class);
    verify(templateService).createTemplate(nameCaptor.capture(), eq(SOURCE_TEMPLATE_ID), eq(SITE_ID));
    assertTrue(
        nameCaptor.getValue().startsWith(PSPageManagementUtils.TEMPLATE_NAME),
        "blank requested name must generate from TEMPLATE_NAME, got: " + nameCaptor.getValue());
    assertEquals(HEAD_CONTENT, template.getHtmlHeader());
  }

  @Test
  void duplicateTemplateNameFailsCleanlyBeforeAnyWrite() throws Exception {
    stubSiteWithExistingTemplate("MyTpl");

    var ex =
        assertThrows(WebApplicationException.class, () -> service.createTemplateFromPage(pair("mytpl")));

    assertTrue(
        ex.getMessage().contains("already exists"),
        "duplicate must surface an actionable message, got: " + ex.getMessage());
    verify(templateService, never()).createTemplate(anyString(), anyString(), anyString());
    verify(pageService, never()).find(anyString());
  }

  @Test
  void invalidTemplateNameFailsCleanlyBeforeAnyWrite() throws Exception {
    var ex =
        assertThrows(
            WebApplicationException.class, () -> service.createTemplateFromPage(pair("bad name")));

    assertTrue(
        ex.getMessage().contains("cannot contain spaces"),
        "invalid name must surface the validation rule, got: " + ex.getMessage());
    verify(templateService, never()).createTemplate(anyString(), anyString(), anyString());
    verify(pageService, never()).find(anyString());
  }

  @Test
  void missingPageIdKeepsActionableMessage() {
    var pair = pair("MyTpl");
    pair.setPageId(null);

    var ex = assertThrows(WebApplicationException.class, () -> service.createTemplateFromPage(pair));

    assertTrue(
        ex.getMessage().contains("Page ID can not be null"),
        "missing page id must surface its guard message, got: " + ex.getMessage());
  }

  private void stubSiteWithExistingTemplate(String existingName) throws Exception {
    var site = mock(PSSite.class);
    when(site.getFolderPath()).thenReturn("/Sites/" + SITE_ID);
    when(site.getName()).thenReturn(SITE_ID);
    when(siteDao.find(SITE_ID)).thenReturn(site);
    var item = mock(IPSItemSummary.class);
    when(item.getId()).thenReturn("55");
    when(siteSectionMetaDataService.findItems(any(IPSFolderPath.class), eq(IPSSiteSectionMetaDataService.TEMPLATES)))
        .thenReturn(List.of(item));
    when(templateService.loadUserTemplateSummaries(List.of("55"), SITE_ID))
        .thenReturn(List.of(summary("55", existingName)));
  }

  private static PSPage page() {
    var page = new PSPage();
    page.setId(PAGE_ID);
    page.setTemplateId(SOURCE_TEMPLATE_ID);
    page.setAdditionalHeadContent(HEAD_CONTENT);
    page.setAfterBodyStartContent("after-body");
    page.setBeforeBodyCloseContent("before-body");
    page.setDescription("page description");
    return page;
  }

  private static PSTemplateSummary summary(String id, String name) {
    var summary = new PSTemplateSummary();
    summary.setId(id);
    summary.setName(name);
    return summary;
  }

  private static PSPageToTemplatePair pair(String templateName) {
    var pair = new PSPageToTemplatePair();
    pair.setPageId(PAGE_ID);
    pair.setSiteId(SITE_ID);
    pair.setTemplateName(templateName);
    return pair;
  }
}
