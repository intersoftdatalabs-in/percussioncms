/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

package com.percussion.pagemanagement.service;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.service.impl.PSPageService;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.services.legacy.IPSCmsObjectMgrInternal;
import com.percussion.services.legacy.PSCmsObjectMgrLocator;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSDataItemSummaryService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSBeanValidationException;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.publishing.IPSPublishingWs;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Behavioral tests for {@link PSPageService#validate(PSPage)} name/folder rules. Restored
 * (#9201): the previous version of this file was a disabled placeholder with no assertions.
 * All collaborators are mocks; validation runs against a real {@link PSPage} bean.
 */
class PSPageServiceValidationTest {

  private IPSContentWs contentWs;
  private PSPageService service;
  private MockedStatic<PSCmsObjectMgrLocator> cmsObjectMgrLocator;

  @BeforeEach
  void setUp() {
    // PSPageService's constructor registers a PSPageChangeHandler whose field initializer
    // resolves the CMS object manager through a static service locator (Spring context in
    // production). Static-mock that single lookup so the handler can be constructed hermetically.
    cmsObjectMgrLocator = mockStatic(PSCmsObjectMgrLocator.class);
    cmsObjectMgrLocator
        .when(PSCmsObjectMgrLocator::getObjectManager)
        .thenReturn(mock(IPSCmsObjectMgrInternal.class));
    contentWs = mock(IPSContentWs.class);
    service =
        new PSPageService(
            mock(IPSFolderHelper.class),
            mock(IPSContentDesignWs.class),
            contentWs,
            mock(IPSIdMapper.class),
            mock(IPSPageDao.class),
            mock(IPSWidgetAssetRelationshipService.class),
            mock(IPSWidgetService.class),
            mock(IPSItemWorkflowService.class),
            mock(IPSPublishingWs.class),
            mock(IPSPageDaoHelper.class),
            mock(IPSContentItemDao.class),
            mock(IPSTemplateDao.class),
            mock(IPSiteDao.class),
            mock(IPSPageTemplateService.class),
            mock(IPSRecycleService.class),
            mock(IPSDataItemSummaryService.class));
  }

  @AfterEach
  void tearDown() {
    cmsObjectMgrLocator.close();
  }

  private static PSPage page(String name, String id) {
    var page = new PSPage();
    page.setName(name);
    page.setTitle("Title");
    page.setLinkTitle("Title");
    page.setTemplateId("template-1");
    page.setFolderPath("//Sites/TestSite");
    page.setId(id);
    return page;
  }

  private static boolean hasCode(PSBeanValidationException ex, String code) {
    return ex.getAllErrors().stream().anyMatch(error -> code.equals(error.getCode()));
  }

  @Test
  void reservedPageNameIsRejected() {
    var ex =
        assertThrows(
            PSBeanValidationException.class,
            () -> service.validate(page(".htaccess", "page-1")));
    assertTrue(hasCode(ex, "page.reservedName"), ex.getAllErrors().toString());
  }

  @Test
  void invalidPageNameIsRejected() {
    var ex =
        assertThrows(
            PSBeanValidationException.class, () -> service.validate(page("..", "page-1")));
    assertTrue(hasCode(ex, "page.invalidName"), ex.getAllErrors().toString());
  }

  @Test
  void existingValidPagePassesValidation() throws Exception {
    assertNotNull(service.validate(page("index", "page-1")));
  }

  @Test
  void newPageWithExistingPathIsRejected() throws Exception {
    when(contentWs.getIdByPath(anyString())).thenReturn(mock(IPSGuid.class));
    var ex =
        assertThrows(
            PSBeanValidationException.class, () -> service.validate(page("newpage", null)));
    assertTrue(hasCode(ex, "page.alreadyExists"), ex.getAllErrors().toString());
  }

  @Test
  void newPageWithUnverifiablePathIsRejected() throws Exception {
    when(contentWs.getIdByPath(anyString())).thenThrow(new RuntimeException("ws down"));
    var ex =
        assertThrows(
            PSBeanValidationException.class, () -> service.validate(page("newpage", null)));
    assertTrue(hasCode(ex, "page.badFolderPath"), ex.getAllErrors().toString());
  }
}
