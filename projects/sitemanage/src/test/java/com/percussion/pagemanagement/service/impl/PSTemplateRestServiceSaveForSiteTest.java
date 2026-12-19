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

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.service.IPSTemplateService;
import org.junit.jupiter.api.Test;

/**
 * Site-filed save backs Design SPA XML import (issue #8540): the REST layer
 * delegates the site id to {@code IPSTemplateService.save(template, siteId)}
 * so the template is created in the site's Templates folder.
 */
class PSTemplateRestServiceSaveForSiteTest {

  @Test
  void saveForSiteDelegatesSiteIdToServiceSave() throws Exception {
    IPSTemplateService templateService = mock(IPSTemplateService.class);
    PSTemplate template = new PSTemplate();
    template.setName("qa.import");
    when(templateService.save(template, "Demo")).thenReturn(template);

    PSTemplateRestService restService = new PSTemplateRestService(templateService);
    PSTemplate saved = restService.saveForSite(template, "Demo");

    assertSame(template, saved);
    verify(templateService).save(template, "Demo");
  }
}
