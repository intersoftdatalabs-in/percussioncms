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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSPageTemplateService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.share.async.IPSAsyncJobService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.IPSFolderPath;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.sitemanage.data.PSSiteSummary;
import com.percussion.sitemanage.service.IPSSiteSectionMetaDataService;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * sites-by-template lookup for read-only base/assembly templates (#9157). Base templates are stored
 * by TEMPLATE-type GUIDs (0-4-N), not legacy content GUIDs, so section lookup used to throw inside
 * {@code validateLegacyGuid} and surface a 500 ERROR. The endpoint must return an empty site list
 * without touching section metadata, while user templates still resolve their assigned sites.
 */
class PSSiteTemplateServiceReadOnlyBaseTest {

  private static final String BASE_TEMPLATE_ID = "0-4-1016";

  private IPSiteDao siteDao;
  private IPSSiteSectionMetaDataService sectionMetaDataService;
  private IPSTemplateService templateService;
  private PSSiteTemplateService service;

  @BeforeEach
  void setUp() {
    siteDao = mock(IPSiteDao.class);
    sectionMetaDataService = mock(IPSSiteSectionMetaDataService.class);
    templateService = mock(IPSTemplateService.class);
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
  }

  private static PSTemplateSummary summary(String id, String name, boolean readOnly) {
    var summary = new PSTemplateSummary();
    summary.setId(id);
    summary.setName(name);
    summary.setReadOnly(readOnly);
    return summary;
  }

  @Test
  void readOnlyBaseTemplateReturnsEmptySitesWithoutSectionLookup() throws Exception {
    when(templateService.find(BASE_TEMPLATE_ID))
        .thenReturn(summary(BASE_TEMPLATE_ID, "perc.base.Box", true));
    when(sectionMetaDataService.findSections(anyString(), anyString()))
        .thenThrow(new IllegalStateException("read-only base template must not resolve sections"));

    var sites = service.findSitesByTemplate(BASE_TEMPLATE_ID);

    assertNotNull(sites);
    assertTrue(sites.isEmpty(), "read-only base template must return an empty site list");
    verify(sectionMetaDataService, never()).findSections(anyString(), anyString());
  }

  @Test
  void userTemplateReturnsAssignedSites() throws Exception {
    var userTemplateId = "0-1-101";
    when(templateService.find(userTemplateId))
        .thenReturn(summary(userTemplateId, "DemoTemplate", false));
    IPSFolderPath section = new PSSiteSectionMetaDataService.SectionPath("//Sites/Demo");
    when(sectionMetaDataService.findSections(
            IPSSiteSectionMetaDataService.TEMPLATES, userTemplateId))
        .thenReturn(List.of(section));
    var assignedSite = new PSSiteSummary();
    assignedSite.setId(userTemplateId + "-site");
    assignedSite.setName("Demo");
    assignedSite.setFolderPath("//Sites/Demo");
    var otherSite = new PSSiteSummary();
    otherSite.setId(userTemplateId + "-other");
    otherSite.setName("Other");
    otherSite.setFolderPath("//Sites/Other");
    when(siteDao.findAllSummaries()).thenReturn(List.of(assignedSite, otherSite));

    var sites = service.findSitesByTemplate(userTemplateId);

    assertEquals(List.of(assignedSite), sites);
    verify(sectionMetaDataService)
        .findSections(IPSSiteSectionMetaDataService.TEMPLATES, userTemplateId);
  }
}
