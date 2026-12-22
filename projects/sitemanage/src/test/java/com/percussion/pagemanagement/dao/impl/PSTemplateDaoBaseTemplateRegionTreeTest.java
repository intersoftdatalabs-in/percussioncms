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
package com.percussion.pagemanagement.dao.impl;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.pagemanagement.dao.IPSWidgetItemIdGenerator;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.theme.service.IPSThemeService;
import com.percussion.webservices.assembly.IPSAssemblyDesignWs;
import com.percussion.webservices.content.IPSContentWs;
import java.util.Collections;
import org.junit.jupiter.api.Test;

/**
 * Read-only base assembly templates loaded for page assembly must expose a region tree parsed from
 * their markup. Pages can reference a base template design GUID directly (Architecture Create
 * Section fallbacks; #8859), and the page assembler merges that template's regions.
 */
class PSTemplateDaoBaseTemplateRegionTreeTest {

  @Test
  void findBaseTemplatePopulatesRegionTreeFromBodyMarkup() throws Exception {
    var assemblyDesignWs = mock(IPSAssemblyDesignWs.class);
    var assemblyService = mock(IPSAssemblyService.class);
    var contentItemDao = mock(IPSContentItemDao.class);
    var idMapper = mock(IPSIdMapper.class);
    var widgetItemIdGenerator = mock(IPSWidgetItemIdGenerator.class);
    var siteMgr = mock(IPSSiteManager.class);
    var contentWs = mock(IPSContentWs.class);
    var folderHelper = mock(IPSFolderHelper.class);
    var guidMgr = mock(IPSGuidManager.class);
    var themeService = mock(IPSThemeService.class);
    var dao =
        new PSTemplateDao(
            assemblyDesignWs,
            assemblyService,
            contentItemDao,
            idMapper,
            widgetItemIdGenerator,
            siteMgr,
            contentWs,
            folderHelper,
            guidMgr);
    dao.setThemeService(themeService);

    var baseGuid = new PSGuid(PSTypeEnum.TEMPLATE, "0-4-1016");
    when(idMapper.getGuid("0-4-1016")).thenReturn(baseGuid);
    when(idMapper.getString(baseGuid)).thenReturn("0-4-1016");
    when(themeService.findAll()).thenReturn(Collections.emptyList());
    when(assemblyDesignWs.getTemplateThumbImages(anyList(), anyString()))
        .thenReturn(Collections.emptyList());
    when(assemblyDesignWs.findAssemblyTemplates(
            anyString(), any(), any(), any(), any(), any(), anyString()))
        .thenReturn(Collections.emptyList());

    var baseTemplate = mock(IPSAssemblyTemplate.class);
    when(baseTemplate.getName()).thenReturn("perc.base.Box");
    when(baseTemplate.getLabel()).thenReturn("Box");
    when(baseTemplate.getTemplate())
        .thenReturn("<div class=\"perc-region\" id=\"container\">body</div>");
    when(assemblyService.loadUnmodifiableTemplate(baseGuid)).thenReturn(baseTemplate);

    PSTemplate template = dao.find("0-4-1016");

    assertNotNull(template);
    assertTrue(template.isReadOnly());
    assertNotNull(template.getRegionTree());
    assertNotNull(template.getRegionTree().getRootRegion());
    assertFalse(template.getRegionTree().getRootRegion().getChildren().isEmpty());
  }
}
