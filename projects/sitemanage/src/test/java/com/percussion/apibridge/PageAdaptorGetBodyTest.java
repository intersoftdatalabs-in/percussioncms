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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.assetmanagement.service.impl.PSPreviewPageUtils;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.contentmigration.service.IPSContentMigrationService;
import com.percussion.itemmanagement.service.IPSItemService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSRegion;
import com.percussion.pagemanagement.data.PSRegionBranches;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.recent.service.rest.IPSRecentService;
import com.percussion.rest.assets.IAssetAdaptor;
import com.percussion.rest.pages.Page;
import com.percussion.rest.pages.Region;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.PSWorkflowServiceLocator;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.dao.impl.PSContentItem;
import com.percussion.share.data.PSItemProperties;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.IPSNameGenerator;
import com.percussion.sitemanage.data.PSSiteSummary;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.request.PSRequestInfo;
import java.net.URI;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Issue #8756: {@code PageAdaptor.getPage(baseUri, id)} populates the page body regions through
 * {@code getRegionInfo}; the former {@code // TODO: Populate Page} comment after that call was
 * stale.
 */
@Tag("UnitTest")
class PageAdaptorGetBodyTest {

  private static final URI BASE = URI.create("http://localhost/rest");
  private static final String PAGE_ID = "1-101-7";
  private static final String TEMPLATE_ID = "1-102-8";

  private IPSPathService pathService;
  private IPSPageService pageService;
  private IPSTemplateService templateService;
  private IPSWorkflowHelper wfHelper;
  private IPSContentItemDao contentItemDao;
  private IPSSiteDataService siteDataService;
  private IPSUserService userService;
  private PageAdaptor adaptor;

  @BeforeEach
  void setUp() throws Exception {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    pathService = mock(IPSPathService.class);
    IPSFolderHelper folderHelper = mock(IPSFolderHelper.class);
    IPSSiteSectionService sectionService = mock(IPSSiteSectionService.class);
    IPSIdMapper idMapper = mock(IPSIdMapper.class);
    pageService = mock(IPSPageService.class);
    templateService = mock(IPSTemplateService.class);
    wfHelper = mock(IPSWorkflowHelper.class);
    contentItemDao = mock(IPSContentItemDao.class);
    IPSWidgetService widgetService = mock(IPSWidgetService.class);
    IPSWidgetAssetRelationshipService widgetAssetService =
        mock(IPSWidgetAssetRelationshipService.class);
    IPSNameGenerator nameGenerator = mock(IPSNameGenerator.class);
    IPSItemWorkflowService itemWorkflowService = mock(IPSItemWorkflowService.class);
    IPSAssetService assetService = mock(IPSAssetService.class);
    userService = mock(IPSUserService.class);
    IAssetAdaptor assetAdaptor = mock(IAssetAdaptor.class);
    siteDataService = mock(IPSSiteDataService.class);
    PSCurrentUser admin = new PSCurrentUser();
    admin.setName("admin1");
    when(userService.getCurrentUser()).thenReturn(admin);
    when(userService.isAdminUser("admin1")).thenReturn(true);
    adaptor =
        new PageAdaptor(
            pathService,
            folderHelper,
            sectionService,
            idMapper,
            pageService,
            templateService,
            wfHelper,
            contentItemDao,
            widgetService,
            widgetAssetService,
            nameGenerator,
            itemWorkflowService,
            assetService,
            userService,
            assetAdaptor);
    // Constructor does not wire optional collaborators used only by other flows.
    adaptor.setSiteDataService(siteDataService);
    adaptor.setMigrationService(mock(IPSContentMigrationService.class));
    adaptor.setRecentService(mock(IPSRecentService.class));
    adaptor.setItemService(mock(IPSItemService.class));
  }

  @AfterEach
  void tearDown() {
    PSRequestInfo.resetRequestInfo();
  }

  @Test
  void getPageById_populatesBodyRegionsFromTemplateTree() throws Exception {
    PSPage psPage = new PSPage();
    psPage.setId(PAGE_ID);
    psPage.setName("home");
    psPage.setFolderPath("/Sites/mysite");
    psPage.setLinkTitle("Home");
    psPage.setTitle("Home");
    psPage.setTemplateId(TEMPLATE_ID);
    psPage.setWorkflowId(4);
    psPage.setTags(new ArrayList<>());
    psPage.setRegionBranches(new PSRegionBranches());
    when(pageService.load(PAGE_ID)).thenReturn(psPage);

    PSItemProperties props = new PSItemProperties();
    props.setId(PAGE_ID);
    props.setStatus("Draft");
    when(pathService.findItemProperties(anyString())).thenReturn(props);

    PSComponentSummary summ = mock(PSComponentSummary.class);
    when(summ.getCheckoutUserName()).thenReturn(null);
    when(wfHelper.getComponentSummary(PAGE_ID)).thenReturn(summ);

    PSSiteSummary site = mock(PSSiteSummary.class);
    when(site.getName()).thenReturn("mysite");
    when(siteDataService.findByPath(anyString())).thenReturn(site);

    PSTemplate template = new PSTemplate();
    template.setName("tpl1");
    PSRegionTree tree = new PSRegionTree();
    PSRegion rootRegion = new PSRegion();
    rootRegion.setRegionId("root");
    tree.setRootRegion(rootRegion);
    template.setRegionTree(tree);
    when(templateService.load(TEMPLATE_ID)).thenReturn(template);

    PSContentItem contentItem = new PSContentItem();
    contentItem.setFields(new HashMap<String, Object>());
    when(contentItemDao.find(PAGE_ID)).thenReturn(contentItem);

    IPSWorkflowService workflowService = mock(IPSWorkflowService.class);
    PSWorkflow workflow = mock(PSWorkflow.class);
    when(workflow.getName()).thenReturn("Simple Workflow");
    when(workflowService.loadWorkflow(any())).thenReturn(workflow);

    try (var workflowLocator = mockStatic(PSWorkflowServiceLocator.class);
        var previewUtils = mockStatic(PSPreviewPageUtils.class)) {
      workflowLocator
          .when(PSWorkflowServiceLocator::getWorkflowService)
          .thenReturn(workflowService);
      previewUtils
          .when(() -> PSPreviewPageUtils.getUsedPageAssets(any(PSPage.class), any(PSTemplate.class)))
          .thenReturn(Map.of());
      previewUtils
          .when(
              () ->
                  PSPreviewPageUtils.getEmptyTemplateWidgets(any(PSTemplate.class)))
          .thenReturn(Set.of());

      Page page = adaptor.getPage(BASE, PAGE_ID);

      assertEquals("home", page.getName());
      assertEquals("tpl1", page.getTemplateName());
      assertNotNull(page.getBody());
      assertEquals(1, page.getBody().size());
      Region bodyRegion = page.getBody().get(0);
      assertEquals("root", bodyRegion.getName());
      assertEquals("TEMPLATE", bodyRegion.getType());
    }
  }
}
