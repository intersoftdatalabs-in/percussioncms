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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.dao.IPSWidgetDao;
import com.percussion.pagemanagement.data.PSHtmlMetadata;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.theme.service.IPSThemeService;
import com.percussion.webservices.content.IPSContentDesignWs;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Description round-trip through template HTML metadata load/save (#9803). */
class PSTemplateServiceHtmlMetadataDescriptionTest {

  private static final String TEMPLATE_ID = "1-101-7";

  private IPSTemplateDao templateDao;
  private IPSWidgetAssetRelationshipService widgetAssetRelationshipService;
  private IPSWorkflowHelper workflowHelper;
  private PSTemplateService service;

  @BeforeEach
  void setUp() {
    templateDao = mock(IPSTemplateDao.class);
    widgetAssetRelationshipService = mock(IPSWidgetAssetRelationshipService.class);
    workflowHelper = mock(IPSWorkflowHelper.class);
    service =
        new PSTemplateService(
            templateDao,
            widgetAssetRelationshipService,
            mock(IPSPageDao.class),
            mock(IPSPageDaoHelper.class),
            mock(IPSWidgetService.class),
            workflowHelper,
            mock(IPSWidgetDao.class),
            mock(IPSAssemblyService.class),
            mock(IPSIdMapper.class),
            mock(IPSContentDesignWs.class),
            mock(IPSThemeService.class));
  }

  private PSTemplate storedTemplate(String description) {
    PSTemplate template = new PSTemplate();
    template.setId(TEMPLATE_ID);
    template.setName("qa.template");
    template.setLabel("QA Template");
    template.setDescription(description);
    return template;
  }

  @Test
  void loadHtmlMetadataReturnsStoredDescription() throws Exception {
    when(templateDao.find(TEMPLATE_ID)).thenReturn(storedTemplate("Stored description"));

    PSHtmlMetadata metadata = service.loadHtmlMetadata(TEMPLATE_ID);

    assertEquals("Stored description", metadata.getDescription());
    assertEquals(TEMPLATE_ID, metadata.getId());
  }

  @Test
  void saveHtmlMetadataPersistsDescriptionToTemplate() throws Exception {
    PSTemplate stored = storedTemplate("Old description");
    when(templateDao.find(TEMPLATE_ID)).thenReturn(stored);
    when(templateDao.save(any(PSTemplate.class), any())).thenAnswer(inv -> inv.getArgument(0));

    PSHtmlMetadata metadata = new PSHtmlMetadata();
    metadata.setId(TEMPLATE_ID);
    metadata.setDescription("New description");
    metadata.setAdditionalHeadContent("<meta name=\"head\">");

    service.saveHtmlMetadata(metadata);

    assertEquals("New description", stored.getDescription());
    assertEquals("<meta name=\"head\">", stored.getAdditionalHeadContent());
    verify(templateDao).save(stored, null);
  }

  @Test
  void saveKeepsStoredDescriptionWhenLayoutSaveOmitsIt() throws Exception {
    PSTemplate stored = storedTemplate("Kept description");
    when(templateDao.find(TEMPLATE_ID)).thenReturn(stored);
    when(templateDao.save(any(PSTemplate.class), any())).thenAnswer(inv -> inv.getArgument(0));

    PSTemplate incoming = storedTemplate(null);

    PSTemplate saved = service.save(incoming, null, null);

    assertEquals("Kept description", saved.getDescription());
    verify(templateDao).save(any(PSTemplate.class), any());
  }
}
