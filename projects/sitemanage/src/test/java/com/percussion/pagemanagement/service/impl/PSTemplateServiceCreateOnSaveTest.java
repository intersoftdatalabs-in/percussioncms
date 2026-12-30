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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.dao.IPSWidgetDao;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.theme.service.IPSThemeService;
import com.percussion.webservices.content.IPSContentDesignWs;
import org.junit.jupiter.api.Test;

/**
 * Create-on-save (blank id) backs XML template import (issue #8540): the
 * {@code PSTemplate} bean-validation {@code id} constraint must not reject
 * a not-yet-persisted template, and the DAO assigns the id.
 */
class PSTemplateServiceCreateOnSaveTest {

  private PSTemplateService newService(IPSTemplateDao templateDao) {
    return new PSTemplateService(
        templateDao,
        mock(IPSWidgetAssetRelationshipService.class),
        mock(IPSPageDao.class),
        mock(IPSPageDaoHelper.class),
        mock(IPSWidgetService.class),
        mock(IPSWorkflowHelper.class),
        mock(IPSWidgetDao.class),
        mock(IPSAssemblyService.class),
        mock(IPSIdMapper.class),
        mock(IPSContentDesignWs.class),
        mock(IPSThemeService.class));
  }

  @Test
  void saveWithBlankIdCreatesTemplateWithoutRequiringId() throws Exception {
    IPSTemplateDao templateDao = mock(IPSTemplateDao.class);
    when(templateDao.save(any(PSTemplate.class), any()))
        .thenAnswer(
            inv -> {
              PSTemplate t = inv.getArgument(0);
              t.setId("16777215-101-999");
              return t;
            });
    PSTemplateService service = newService(templateDao);

    PSTemplate imported = new PSTemplate();
    imported.setName("qa.import");
    imported.setLabel("QA Import");

    PSTemplate saved = service.save(imported, null, null);

    assertNotNull(saved);
    assertEquals("16777215-101-999", saved.getId());
    assertEquals("qa.import", saved.getName());
    verify(templateDao, never()).find(anyString());
    verify(templateDao).save(any(PSTemplate.class), any());
  }

  @Test
  void saveWithBlankStringIdNormalizesAndCreates() throws Exception {
    IPSTemplateDao templateDao = mock(IPSTemplateDao.class);
    when(templateDao.save(any(PSTemplate.class), any()))
        .thenAnswer(
            inv -> {
              PSTemplate t = inv.getArgument(0);
              t.setId("16777215-101-1000");
              return t;
            });
    PSTemplateService service = newService(templateDao);

    for (String blankId : new String[] {"", "   "}) {
      PSTemplate imported = new PSTemplate();
      imported.setId(blankId);
      imported.setName("qa.import.blank");
      PSTemplate saved = service.save(imported, null, null);
      assertEquals("16777215-101-1000", saved.getId());
    }
    verify(templateDao, never()).find(anyString());
  }

  @Test
  void saveWithBlankIdStillRejectsBlankName() throws Exception {
    IPSTemplateDao templateDao = mock(IPSTemplateDao.class);
    PSTemplateService service = newService(templateDao);

    PSTemplate invalid = new PSTemplate();
    invalid.setName("");
    assertThrows(Exception.class, () -> service.save(invalid, null, null));
    verify(templateDao, never()).save(any(PSTemplate.class), any());
  }
}
