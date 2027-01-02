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
package com.percussion.pagemanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.fastforward.managednav.IPSManagedNavService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSTemplate.PSTemplateTypeEnum;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import com.percussion.services.notification.IPSNotificationService;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.share.IPSSitemanageConstants;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.sitemanage.data.PSSiteSummary;
import com.percussion.sitemanage.service.IPSSiteTemplateService;
import com.percussion.utils.guid.IPSGuid;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Unassigned-template theme copy contract (#9973): a FastForward (RXFF) site home page
 * legitimately carries no persisted {@code templateid}. {@code getCatalogTemplateId} must skip
 * the theme copy in that case (no {@code find(null)} validation ERROR, no exception) so the
 * created unassigned template id is returned and cached; a home page with a template still has
 * its theme copied onto the unassigned template.
 */
@Tag("UnitTest")
class PSPageCatalogServiceTest {

  private static final String SITE_ID = "Corporate_Investments";
  private static final String UNASSIGNED_ID = "unassigned-1";
  private static final String BASE_TEMPLATE_GUID = "0-4-1003";

  private IPSFolderHelper folderHelper;
  private IPSPageDao pageDao;
  private IPSTemplateService templateService;
  private PSPageCatalogService service;
  private PSSiteSummary site;

  @BeforeEach
  void setUp() throws Exception {
    folderHelper = mock(IPSFolderHelper.class);
    pageDao = mock(IPSPageDao.class);
    var siteDao = mock(IPSiteDao.class);
    var siteTemplateService = mock(IPSSiteTemplateService.class);
    var templateDao = mock(IPSTemplateDao.class);
    templateService = mock(IPSTemplateService.class);
    var idMapper = mock(IPSIdMapper.class);
    var navService = mock(IPSManagedNavService.class);

    service =
        new PSPageCatalogService(
            folderHelper,
            pageDao,
            siteDao,
            siteTemplateService,
            mock(IPSItemWorkflowService.class),
            templateDao,
            templateService,
            idMapper,
            mock(IPSNotificationService.class),
            mock(IPSPageDaoHelper.class),
            navService,
            mock(IPSSiteManager.class),
            mock(IPSCmsObjectMgr.class));

    site = new PSSiteSummary();
    site.setId(SITE_ID);
    site.setName(SITE_ID);
    site.setSiteId(303L);

    var folder = mock(IPSItemSummary.class);
    when(folder.getId()).thenReturn("folder-1");
    when(folderHelper.findFolder(any())).thenReturn(folder);
    var folderGuid = mock(IPSGuid.class);
    when(idMapper.getGuid(anyString())).thenReturn(folderGuid);
    var navNode = mock(IPSGuid.class);
    var homePageId = mock(IPSGuid.class);
    when(navService.findNavigationIdFromFolder(folderGuid)).thenReturn(navNode);
    when(navService.getLandingPageFromNavnode(navNode)).thenReturn(homePageId);

    var baseTemplate = mock(PSAssemblyTemplate.class);
    when(baseTemplate.getGUID()).thenReturn(mock(IPSGuid.class));
    when(templateDao.loadBaseTemplateByName(IPSSitemanageConstants.PLAIN_BASE_TEMPLATE_NAME))
        .thenReturn(baseTemplate);
    when(idMapper.getString(any(IPSGuid.class))).thenReturn(BASE_TEMPLATE_GUID);

    when(siteTemplateService.findTypedTemplatesBySite(
            anyString(), eq(PSTemplateTypeEnum.UNASSIGNED)))
        .thenReturn(List.of());
    var created = new PSTemplateSummary();
    created.setId(UNASSIGNED_ID);
    created.setName(IPSSitemanageConstants.UNASSIGNED_TEMPLATE_NAME);
    when(templateService.createTemplate(
            eq(IPSSitemanageConstants.UNASSIGNED_TEMPLATE_NAME),
            eq(BASE_TEMPLATE_GUID),
            eq(SITE_ID),
            eq(PSTemplateTypeEnum.UNASSIGNED)))
        .thenReturn(created);
  }

  @Test
  void homePageWithoutTemplateId_skipsThemeCopyAndCaches() throws Exception {
    var homePage = new PSPage();
    homePage.setId("home-1");
    // RXFF home pages carry no persisted templateid (null here).
    when(pageDao.find(anyString())).thenReturn(homePage);

    assertEquals(UNASSIGNED_ID, service.getCatalogTemplateId(site));
    verify(templateService, never()).find(anyString());

    // The created id is cached: a second lookup does not recreate the template.
    assertEquals(UNASSIGNED_ID, service.getCatalogTemplateId(site));
    verify(templateService, times(1))
        .createTemplate(
            eq(IPSSitemanageConstants.UNASSIGNED_TEMPLATE_NAME),
            eq(BASE_TEMPLATE_GUID),
            eq(SITE_ID),
            eq(PSTemplateTypeEnum.UNASSIGNED));
  }

  @Test
  void homePageWithTemplateId_copiesThemeToUnassignedTemplate() throws Exception {
    var homePage = new PSPage();
    homePage.setId("home-1");
    homePage.setTemplateId("home-tpl");
    when(pageDao.find(anyString())).thenReturn(homePage);

    var homeSummary = new PSTemplateSummary();
    homeSummary.setId("home-tpl");
    when(templateService.find("home-tpl")).thenReturn(homeSummary);
    var homeTemplate = new PSTemplate();
    homeTemplate.setId("home-tpl");
    homeTemplate.setTheme("MyTheme");
    var target = new PSTemplate();
    target.setId(UNASSIGNED_ID);
    when(templateService.load("home-tpl")).thenReturn(homeTemplate);
    when(templateService.load(UNASSIGNED_ID)).thenReturn(target);

    assertEquals(UNASSIGNED_ID, service.getCatalogTemplateId(site));
    assertEquals("MyTheme", target.getTheme());
    verify(templateService).save(target);
  }
}
