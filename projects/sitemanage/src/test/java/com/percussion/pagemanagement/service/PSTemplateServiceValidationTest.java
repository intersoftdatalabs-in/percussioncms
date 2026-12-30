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
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.dao.IPSWidgetDao;
import com.percussion.pagemanagement.data.PSRegion;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSRegionWidgets;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSWidgetItem;
import com.percussion.pagemanagement.service.impl.PSTemplateService;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.share.service.IPSDataService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSBeanValidationException;
import com.percussion.theme.service.IPSThemeService;
import com.percussion.webservices.content.IPSContentDesignWs;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for {@link PSTemplateService#validate(PSTemplate)} widget-name and
 * region-association rules. Restored (#9201): the previous version of this file was a disabled
 * placeholder with no assertions.
 */
class PSTemplateServiceValidationTest {

  private PSTemplateService service;

  @BeforeEach
  void setUp() throws Exception {
    var widgetService = mock(IPSWidgetService.class);
    // Empty error container: every widget item is individually valid.
    when(widgetService.validateWidgetItem(any(PSWidgetItem.class)))
        .thenReturn(new PSBeanValidationException(null, "validateWidgetItem"));
    service =
        new PSTemplateService(
            mock(IPSTemplateDao.class),
            mock(IPSWidgetAssetRelationshipService.class),
            mock(IPSPageDao.class),
            mock(IPSPageDaoHelper.class),
            widgetService,
            mock(IPSWorkflowHelper.class),
            mock(IPSWidgetDao.class),
            mock(IPSAssemblyService.class),
            mock(IPSIdMapper.class),
            mock(IPSContentDesignWs.class),
            mock(IPSThemeService.class));
  }

  private static PSWidgetItem widget(String id, String name) {
    var item = new PSWidgetItem();
    item.setId(id);
    item.setDefinitionId("def-" + id);
    item.setName(name);
    return item;
  }

  private static PSRegionWidgets regionWidgets(String regionId, PSWidgetItem... items) {
    var widgets = new PSRegionWidgets();
    widgets.setRegionId(regionId);
    widgets.setWidgetItems(List.of(items));
    return widgets;
  }

  private static PSTemplate template(PSRegionWidgets... associations) {
    var template = new PSTemplate();
    template.setId("template-1");
    template.setName("Test Template");
    var regionTree = new PSRegionTree();
    var rootRegion = new PSRegion();
    rootRegion.setRegionId("root");
    regionTree.setRootRegion(rootRegion);
    regionTree.setRegionWidgetAssociations(Set.of(associations));
    template.setRegionTree(regionTree);
    return template;
  }

  @Test
  void uniqueWidgetNamesPassValidation() throws Exception {
    var template =
        template(
            regionWidgets("main", widget("101", "Hero"), widget("102", "Footer")),
            regionWidgets("sidebar", widget("103", "Promo")));
    assertNotNull(service.validate(template));
  }

  @Test
  void duplicateWidgetNamesAreRejected() {
    var template =
        template(
            regionWidgets("main", widget("101", "Hero")),
            regionWidgets("sidebar", widget("102", "Hero")));
    IPSDataService.DataServiceSaveException ex =
        assertThrows(
            IPSDataService.DataServiceSaveException.class, () -> service.validate(template));
    assertTrue(ex.getMessage().contains("already in use"), ex.getMessage());
  }

  @Test
  void blankWidgetNamesDoNotCollide() throws Exception {
    var template =
        template(
            regionWidgets("main", widget("101", null)),
            regionWidgets("sidebar", widget("102", null)));
    assertNotNull(service.validate(template));
  }

  @Test
  void duplicateRegionIdsAreRejected() {
    var template =
        template(
            regionWidgets("main", widget("101", "Hero")),
            regionWidgets("main", widget("102", "Footer")));
    PSBeanValidationException ex =
        assertThrows(PSBeanValidationException.class, () -> service.validate(template));
    assertTrue(
        ex.getAllErrors().stream()
            .anyMatch(error -> "regionWidgetAssocations.dupIds".equals(error.getCode())),
        ex.getAllErrors().toString());
  }
}
