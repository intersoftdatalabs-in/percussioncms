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
package com.percussion.sitemanage.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.data.PSRegion;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSPageTemplateService;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.share.async.IPSAsyncJobService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.sitemanage.data.PSSite;
import com.percussion.sitemanage.service.IPSSiteSectionMetaDataService;
import com.percussion.sitemanage.service.PSBlogBaseTemplatesRequest;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Blog base provisioning orchestration (issue #8343): clone the chosen layout templates onto the
 * site, inject the Blog List / Blog Post widget, and reuse an already-eligible template instead
 * of duplicating it.
 */
public class PSSiteTemplateServiceBlogBaseTest {

  private IPSTemplateService templateService;
  private IPSiteDao siteDao;
  private IPSSiteSectionMetaDataService sectionMetaDataService;
  private PSSiteTemplateService service;

  private static PSTemplate template(String id, String name, String presentWidget) {
    var template = new PSTemplate();
    template.setId(id);
    template.setName(name);
    var tree = new PSRegionTree();
    var root = new PSRegion();
    root.setRegionId("root");
    var main = new PSRegion();
    main.setRegionId("main");
    root.setChildren(List.of(main));
    tree.setRootRegion(root);
    template.setRegionTree(tree);
    if (presentWidget != null) {
      var item = new com.percussion.pagemanagement.data.PSWidgetItem();
      item.setId("9");
      item.setName(presentWidget);
      item.setDefinitionId(presentWidget);
      tree.setRegionWidgets("main", List.of(item));
    }
    return template;
  }

  private static PSTemplateSummary summary(String id, String name) {
    var summary = new PSTemplateSummary();
    summary.setId(id);
    summary.setName(name);
    return summary;
  }

  private static PSBlogBaseTemplatesRequest request() {
    var request = new PSBlogBaseTemplatesRequest();
    request.setSiteId("Demo");
    request.setIndexSourceTemplateId("src-index");
    request.setPostSourceTemplateId("src-post");
    return request;
  }

  @BeforeEach
  public void setUp() throws Exception {
    templateService = mock(IPSTemplateService.class);
    siteDao = mock(IPSiteDao.class);
    sectionMetaDataService = mock(IPSSiteSectionMetaDataService.class);
    service =
        new PSSiteTemplateService(
            siteDao,
            sectionMetaDataService,
            templateService,
            mock(IPSAsyncJobService.class),
            mock(IPSPageService.class),
            mock(IPSAssetService.class),
            mock(IPSItemWorkflowService.class),
            mock(IPSWidgetAssetRelationshipService.class),
            mock(IPSPageTemplateService.class),
            mock(IPSSiteManager.class),
            mock(IPSFolderHelper.class));

    var site = new PSSite();
    site.setName("Demo");
    site.setFolderPath("//Sites/Demo");
    when(siteDao.find("Demo")).thenReturn(site);
    when(sectionMetaDataService.findItems(any(), anyString())).thenReturn(List.of());
    when(templateService.loadUserTemplateSummaries(any(), anyString())).thenReturn(List.of());
  }

  @Test
  public void provision_createsEligibleIndexAndPostClones() throws Exception {
    var indexClone = template("101", "BlogIndexBase", null);
    var postClone = template("102", "BlogPostBase", null);
    when(templateService.createTemplate(eq("BlogIndexBase"), eq("src-index"), eq("Demo")))
        .thenReturn(summary("101", "BlogIndexBase"));
    when(templateService.createTemplate(eq("BlogPostBase"), eq("src-post"), eq("Demo")))
        .thenReturn(summary("102", "BlogPostBase"));
    when(templateService.load("101")).thenReturn(indexClone);
    when(templateService.load("102")).thenReturn(postClone);
    when(templateService.find("101")).thenReturn(summary("101", "BlogIndexBase"));
    when(templateService.find("102")).thenReturn(summary("102", "BlogPostBase"));

    var results = service.provisionBlogBaseTemplates(request());

    assertEquals(2, results.size());
    assertEquals("101", results.get(0).getId());
    assertEquals("102", results.get(1).getId());
    assertTrue(indexClone.hasWidget(PSBlogBaseTemplateProvisioner.BLOG_INDEX_WIDGET_ID));
    assertTrue(postClone.hasWidget(PSBlogBaseTemplateProvisioner.BLOG_POST_WIDGET_ID));
    verify(templateService, times(2)).save(any(PSTemplate.class), eq("Demo"));
  }

  @Test
  public void provision_reusesExistingEligibleIndexAndCreatesOnlyPost() throws Exception {
    var existingIndex =
        template("55", "ExistingIndex", PSBlogBaseTemplateProvisioner.BLOG_INDEX_WIDGET_ID);
    var item = mock(IPSItemSummary.class);
    when(item.getId()).thenReturn("55");
    when(sectionMetaDataService.findItems(any(), anyString())).thenReturn(List.of(item));
    when(templateService.loadUserTemplateSummaries(any(), anyString()))
        .thenReturn(List.of(existingIndex));
    var postClone = template("102", "BlogPostBase", null);
    when(templateService.createTemplate(eq("BlogPostBase"), eq("src-post"), eq("Demo")))
        .thenReturn(summary("102", "BlogPostBase"));
    when(templateService.load("102")).thenReturn(postClone);
    when(templateService.find("102")).thenReturn(summary("102", "BlogPostBase"));

    var results = service.provisionBlogBaseTemplates(request());

    assertEquals("55", results.get(0).getId());
    assertEquals("102", results.get(1).getId());
    verify(templateService, never())
        .createTemplate(eq("BlogIndexBase"), eq("src-index"), eq("Demo"));
    verify(templateService, times(1)).save(any(PSTemplate.class), eq("Demo"));
  }

  @Test
  public void blogEligibilityCatalog_reportsWidgetPresencePerUserTemplate() throws Exception {
    var indexTemplate =
        template("55", "BlogIndexBase", PSBlogBaseTemplateProvisioner.BLOG_INDEX_WIDGET_ID);
    var plainTemplate = template("56", "Plain", null);
    when(templateService.findAllUserTemplates())
        .thenReturn(List.of(summary("55", "BlogIndexBase"), summary("56", "Plain")));
    when(templateService.load("55")).thenReturn(indexTemplate);
    when(templateService.load("56")).thenReturn(plainTemplate);

    var rows = service.findBlogTemplateEligibility();

    assertEquals(2, rows.size());
    assertEquals("BlogIndexBase", rows.get(0).getTemplateName());
    assertTrue(rows.get(0).isBlogList());
    assertEquals(false, rows.get(0).isBlogPost());
    assertEquals("Plain", rows.get(1).getTemplateName());
    assertEquals(false, rows.get(1).isBlogList());
    assertEquals(false, rows.get(1).isBlogPost());
  }

  @Test
  public void provision_blankSourceIsBadRequest() {
    var request = request();
    request.setPostSourceTemplateId(" ");

    var ex =
        assertThrows(WebApplicationException.class, () -> service.provisionBlogBaseTemplates(request));

    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void provision_unknownSiteIsNotFound() {
    var request = request();
    request.setSiteId("Missing");

    var ex =
        assertThrows(WebApplicationException.class, () -> service.provisionBlogBaseTemplates(request));

    assertEquals(404, ex.getResponse().getStatus());
  }
}
