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

package com.percussion.sitemanage.service;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSPageTemplateService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.share.async.IPSAsyncJobService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.exception.PSBeanValidationException;
import com.percussion.share.validation.PSValidationErrors;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.sitemanage.service.impl.PSSiteTemplateService;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Hermetic restoration of the {@code Disabled} stub (#9282 Batch E): {@link
 * PSSiteTemplateService#validate(PSSiteTemplates)} bean-validation contract. A structurally valid
 * request returns the (empty) validation-errors container; blank required members on nested
 * create/assign entries fail with {@link PSBeanValidationException} before any site/template
 * collaborator is touched. Lookup behavior is pinned by the {@code impl} peers.
 */
@Tag("UnitTest")
class PSSiteTemplateServiceValidationTest {

  private PSSiteTemplateService service;

  @BeforeEach
  void setUp() {
    service =
        new PSSiteTemplateService(
            mock(IPSiteDao.class),
            mock(IPSSiteSectionMetaDataService.class),
            mock(IPSTemplateService.class),
            mock(IPSAsyncJobService.class),
            mock(IPSPageService.class),
            mock(IPSAssetService.class),
            mock(IPSItemWorkflowService.class),
            mock(IPSWidgetAssetRelationshipService.class),
            mock(IPSPageTemplateService.class),
            mock(IPSSiteManager.class),
            mock(IPSFolderHelper.class));
  }

  @Test
  void emptyRequestIsValid() throws Exception {
    PSValidationErrors errors = service.validate(new PSSiteTemplates());
    assertNotNull(errors);
  }

  @Test
  void fullyPopulatedRequestIsValid() throws Exception {
    PSSiteTemplates request = new PSSiteTemplates();
    request.setCreateTemplates(List.of(createTemplate("Hero", "300-1-1")));
    request.setAssignTemplates(List.of(assignTemplate("Hero", "300-1-2")));

    assertNotNull(service.validate(request));
  }

  @Test
  void blankAssignTemplateIdFailsValidation() {
    PSSiteTemplates request = new PSSiteTemplates();
    request.setAssignTemplates(List.of(assignTemplate("Hero", " ")));
    assertThrows(PSBeanValidationException.class, () -> service.validate(request));
  }

  @Test
  void blankAssignNameFailsValidation() {
    PSSiteTemplates request = new PSSiteTemplates();
    request.setAssignTemplates(List.of(assignTemplate("", "300-1-2")));
    assertThrows(PSBeanValidationException.class, () -> service.validate(request));
  }

  @Test
  void blankCreateSourceFailsValidation() {
    PSSiteTemplates request = new PSSiteTemplates();
    request.setCreateTemplates(List.of(createTemplate("Hero", "")));
    var ex =
        assertThrows(PSBeanValidationException.class, () -> service.validate(request));
    assertTrue(ex.getValidationErrors() != null, "bean validation must carry the error container");
  }

  private static PSSiteTemplates.CreateTemplate createTemplate(String name, String sourceId) {
    var template = new PSSiteTemplates.CreateTemplate();
    template.setName(name);
    template.setSourceTemplateId(sourceId);
    return template;
  }

  private static AssignTemplate assignTemplate(String name, String templateId) {
    var template = new AssignTemplate();
    template.setName(name);
    template.setTemplateId(templateId);
    return template;
  }
}
