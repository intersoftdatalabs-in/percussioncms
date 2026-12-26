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

package com.percussion.share.dao.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.PSAssemblyServiceLocator;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.content.data.PSItemSummary;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.share.service.IPSDataItemSummaryService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.content.IPSContentWs;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

/**
 * Regression test for #9154: a page whose {@code rx:templateid} is a base/assembly TEMPLATE guid
 * ({@code 0-4-1016}) made {@code findItemPropertiesById} fail with "id must be an instance of
 * PSLegacyGuid" because {@code contentWs.findItems} only accepts legacy guids. Site-impact owner
 * enrichment therefore dropped every such page, leaving widget-asset usage lists empty. Legacy
 * template guids (finder-form {@code 16777215-101-<id>} and legacy-form {@code 1-101-<id>}) must
 * keep resolving via {@code findItems}; base templates must resolve via the assembly service; and
 * any failure must fall back to the item label instead of failing enrichment.
 */
@Tag("UnitTest")
class PSFolderHelperTemplateNameTest {

  private static final String FALLBACK = "Page";

  @Mock private IPSContentWs contentWs;
  @Mock private IPSDataItemSummaryService dataItemSummaryService;
  @Mock private IPSContentDesignWs contentDesignWs;
  @Mock private IPSIdMapper idMapper;
  @Mock private IPSPublisherService pubService;
  @Mock private IPSSystemService sysService;
  @Mock private IPSSiteManager siteMgr;
  @Mock private IPSWorkflowService workflowService;

  private PSFolderHelper helper;

  @BeforeEach
  void setUp() {
    MockitoAnnotations.openMocks(this);
    helper =
        new PSFolderHelper(
            contentWs,
            dataItemSummaryService,
            contentDesignWs,
            idMapper,
            pubService,
            sysService,
            null,
            siteMgr,
            workflowService,
            null);
  }

  @Test
  void finderFormLegacyTemplate_ResolvesViaFindItems() throws Exception {
    var guid = new PSLegacyGuid(201, -1);
    when(idMapper.getGuid("16777215-101-201")).thenReturn(guid);
    var summary = new PSItemSummary();
    summary.setName("My Template");
    when(contentWs.findItems(anyList(), eq(false))).thenReturn(List.of(summary));

    assertEquals("My Template", helper.resolveTemplateName("16777215-101-201", FALLBACK));
    verify(contentWs).findItems(List.of(guid), false);
  }

  @Test
  void legacyFormTemplate_ResolvesViaFindItems() throws Exception {
    var guid = new PSLegacyGuid(201, 1);
    when(idMapper.getGuid("1-101-201")).thenReturn(guid);
    var summary = new PSItemSummary();
    summary.setName("My Template");
    when(contentWs.findItems(anyList(), eq(false))).thenReturn(List.of(summary));

    assertEquals("My Template", helper.resolveTemplateName("1-101-201", FALLBACK));
    verify(contentWs).findItems(List.of(guid), false);
  }

  @Test
  void baseTemplate_ResolvesViaAssemblyService_AndNeverCallsFindItems() throws Exception {
    var guid = new PSGuid(PSTypeEnum.TEMPLATE, "0-4-1016");
    when(idMapper.getGuid("0-4-1016")).thenReturn(guid);
    var assemblyService = mock(IPSAssemblyService.class);
    var tpl = mock(IPSAssemblyTemplate.class);
    when(tpl.getName()).thenReturn("perc.base.Box");
    when(assemblyService.loadUnmodifiableTemplate(guid)).thenReturn(tpl);

    try (var locator = mockStatic(PSAssemblyServiceLocator.class)) {
      locator.when(PSAssemblyServiceLocator::getAssemblyService).thenReturn(assemblyService);
      assertEquals("perc.base.Box", helper.resolveTemplateName("0-4-1016", FALLBACK));
    }
    verify(contentWs, never()).findItems(anyList(), eq(false));
  }

  @Test
  void baseTemplate_AssemblyUnavailable_FallsBackToLabel() {
    var guid = new PSGuid(PSTypeEnum.TEMPLATE, "0-4-1016");
    when(idMapper.getGuid("0-4-1016")).thenReturn(guid);

    try (var locator = mockStatic(PSAssemblyServiceLocator.class)) {
      locator
          .when(PSAssemblyServiceLocator::getAssemblyService)
          .thenThrow(new IllegalStateException("no assembly service in test"));
      assertEquals(FALLBACK, helper.resolveTemplateName("0-4-1016", FALLBACK));
    }
    verify(contentWs, never()).findItems(anyList(), eq(false));
  }

  @Test
  void legacyTemplateNotFound_FallsBackToLabel() throws Exception {
    var guid = new PSLegacyGuid(999, -1);
    when(idMapper.getGuid("16777215-101-999")).thenReturn(guid);
    when(contentWs.findItems(anyList(), eq(false))).thenReturn(Collections.emptyList());

    assertEquals(FALLBACK, helper.resolveTemplateName("16777215-101-999", FALLBACK));
  }

  @Test
  void blankTemplateId_FallsBackToLabel() {
    assertEquals(FALLBACK, helper.resolveTemplateName(null, FALLBACK));
    assertEquals(FALLBACK, helper.resolveTemplateName("  ", FALLBACK));
  }
}
