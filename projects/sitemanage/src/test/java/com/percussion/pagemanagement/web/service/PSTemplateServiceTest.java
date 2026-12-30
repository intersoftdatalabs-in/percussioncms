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
package com.percussion.pagemanagement.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.cms.IPSConstants;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.dao.IPSWidgetDao;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.pagemanagement.service.impl.PSTemplateService;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.share.service.IPSDataService.DataServiceLoadException;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.theme.service.IPSThemeService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentDesignWs;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for {@link PSTemplateService} (restored #9326 from a disabled placeholder):
 * template edit URL resolution, page-association lookups and delete guards, parameter validation,
 * user-template id lookup and load/find delegation using mocked collaborators.
 */
class PSTemplateServiceTest {

  private IPSTemplateDao templateDao;
  private IPSPageDaoHelper pageDaoHelper;
  private IPSIdMapper idMapper;
  private IPSContentDesignWs contentDesignWs;
  private IPSWidgetService widgetService;
  private PSTemplateService service;

  @BeforeEach
  void setUp() throws Exception {
    templateDao = mock(IPSTemplateDao.class);
    pageDaoHelper = mock(IPSPageDaoHelper.class);
    idMapper = mock(IPSIdMapper.class);
    contentDesignWs = mock(IPSContentDesignWs.class);
    widgetService = mock(IPSWidgetService.class);
    service =
        new PSTemplateService(
            templateDao,
            mock(IPSWidgetAssetRelationshipService.class),
            mock(IPSPageDao.class),
            pageDaoHelper,
            widgetService,
            mock(IPSWorkflowHelper.class),
            mock(IPSWidgetDao.class),
            mock(IPSAssemblyService.class),
            idMapper,
            contentDesignWs,
            mock(IPSThemeService.class));
  }

  @Test
  void getTemplateEditUrlFixesRelativeUrlAndPassesContentType() throws Exception {
    IPSGuid guid = mock(IPSGuid.class);
    when(idMapper.getGuid("tpl-1")).thenReturn(guid);
    when(contentDesignWs.getItemEditUrl(
            guid, IPSTemplateService.TPL_CONTENT_TYPE, IPSConstants.SYS_HIDDEN_FIELDS_VIEW_NAME))
        .thenReturn("../item/tpl-1");

    assertEquals("/Rhythmyx/item/tpl-1", service.getTemplateEditUrl("tpl-1"));
  }

  @Test
  void getTemplateEditUrlKeepsAbsoluteUrl() throws Exception {
    IPSGuid guid = mock(IPSGuid.class);
    when(idMapper.getGuid("tpl-1")).thenReturn(guid);
    when(contentDesignWs.getItemEditUrl(
            guid, IPSTemplateService.TPL_CONTENT_TYPE, IPSConstants.SYS_HIDDEN_FIELDS_VIEW_NAME))
        .thenReturn("http://host/edit/tpl-1");

    assertEquals("http://host/edit/tpl-1", service.getTemplateEditUrl("tpl-1"));
  }

  @Test
  void getTemplateEditUrlRejectsBlankIdOrBlankUrl() throws Exception {
    assertThrows(IllegalArgumentException.class, () -> service.getTemplateEditUrl(" "));

    IPSGuid guid = mock(IPSGuid.class);
    when(idMapper.getGuid("tpl-1")).thenReturn(guid);
    when(contentDesignWs.getItemEditUrl(
            guid, IPSTemplateService.TPL_CONTENT_TYPE, IPSConstants.SYS_HIDDEN_FIELDS_VIEW_NAME))
        .thenReturn("  ");
    assertThrows(IllegalArgumentException.class, () -> service.getTemplateEditUrl("tpl-1"));
  }

  @Test
  void isAssociatedToPagesReflectsDaoHelperResultAndRejectsBlankId() throws Exception {
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of(42));
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-2")).thenReturn(List.of());

    assertTrue(service.isAssociatedToPages("tpl-1"));
    assertFalse(service.isAssociatedToPages("tpl-2"));
    assertThrows(PSValidationException.class, () -> service.isAssociatedToPages(" "));
  }

  @Test
  void getPageIdsForTemplateDelegatesToDaoHelper() throws Exception {
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of(1, 2));

    Collection<Integer> pageIds = service.getPageIdsForTemplate("tpl-1");

    assertEquals(List.of(1, 2), new ArrayList<>(pageIds));
  }

  @Test
  void deleteRejectsTemplateUsedByPagesWhenValidating() throws Exception {
    var template = new PSTemplate();
    template.setName("MyTpl");
    when(templateDao.find("tpl-1")).thenReturn(template);
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision("tpl-1")).thenReturn(List.of(7));

    assertThrows(PSValidationException.class, () -> service.delete("tpl-1"));

    verify(templateDao, never()).remove(anyString());
    verify(pageDaoHelper, never()).replaceTemplateForPageInOlderRevisions(anyString());
  }

  @Test
  void deleteForceRemovesAssociatedTemplate() throws Exception {
    var template = new PSTemplate();
    template.setName("MyTpl");
    when(templateDao.find("tpl-1")).thenReturn(template);

    service.delete("tpl-1", true);

    verify(pageDaoHelper).replaceTemplateForPageInOlderRevisions("tpl-1");
    verify(templateDao).remove("tpl-1");
    verify(pageDaoHelper, never()).findPageIdsByTemplateInRecentRevision(anyString());
  }

  @Test
  void deleteRejectsBlankId() throws Exception {
    assertThrows(PSValidationException.class, () -> service.delete(" "));
  }

  @Test
  void createTemplateRejectsBlankNameOrSourceId() throws Exception {
    assertThrows(PSValidationException.class, () -> service.createTemplate(" ", "src-1"));
    assertThrows(PSValidationException.class, () -> service.createTemplate("name", " "));
    verify(templateDao, never()).createTemplate(anyString(), anyString());
  }

  @Test
  void findUserTemplateIdByNameReturnsGuidOrThrowsWhenMissing() throws Exception {
    IPSGuid guid = mock(IPSGuid.class);
    when(templateDao.findUserTemplateIdByName("tpl", "site")).thenReturn(guid);

    assertSame(guid, service.findUserTemplateIdByName("tpl", "site"));
    assertThrows(
        DataServiceLoadException.class,
        () -> service.findUserTemplateIdByName("missing", "site"));
    assertThrows(
        PSValidationException.class, () -> service.findUserTemplateIdByName(" ", "site"));
  }

  @Test
  void loadReturnsTemplateAndFindReturnsNullWhenMissing() throws Exception {
    var template = new PSTemplate();
    template.setId("tpl-1");
    template.setName("MyTpl");
    when(templateDao.find("tpl-1")).thenReturn(template);

    assertSame(template, service.load("tpl-1"));
    assertNull(service.find("missing"));
    assertThrows(PSValidationException.class, () -> service.load(" "));
  }

  @Test
  void getTemplateThumbPathDelegatesToDao() throws Exception {
    var summary = new PSTemplateSummary();
    summary.setId("tpl-1");
    when(templateDao.getTemplateThumbPath(summary, "site")).thenReturn("thumb.png");

    assertEquals("thumb.png", service.getTemplateThumbPath(summary, "site"));
  }

  @Test
  void regionWidgetValidatorReportsRegionTreeField() throws Exception {
    assertNotNull(new PSTemplateService.RegionWidgetValidator(widgetService));
    assertEquals(
        "regionTree", new PSTemplateService.RegionWidgetValidator(widgetService).getField());
  }
}
