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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.rest.templates.TemplateSummary;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.webservices.content.IPSContentWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;

/**
 * AS-10 legacy-variant read surface (#7494, parent #1690): {@code
 * listVariantTemplateSummaries} returns only {@code isVariant()} templates with {@code
 * variant=true} stamped on every summary row.
 */
@Tag("UnitTest")
class TemplateAdaptorVariantsTest {

  private IPSAssemblyService asm;
  private TemplateAdaptor adaptor;

  @BeforeEach
  void setUp() {
    asm = mock(IPSAssemblyService.class);
    IPSContentWs contentWs = mock(IPSContentWs.class);
    IPSSiteManager siteManager = mock(IPSSiteManager.class);
    adaptor = new TemplateAdaptor(asm, contentWs, null, null, null, siteManager, () -> true);
  }

  @AfterEach
  void tearDown() {
    com.percussion.utils.request.PSRequestInfo.resetRequestInfo();
  }

  private IPSAssemblyTemplate mockTemplate(String name, long uuid, boolean variant) {
    PSAssemblyTemplate template = mock(PSAssemblyTemplate.class);
    when(template.getGUID()).thenReturn(new PSGuid(PSTypeEnum.TEMPLATE, uuid));
    when(template.getName()).thenReturn(name);
    when(template.getLabel()).thenReturn(name + " label");
    when(template.getDescription()).thenReturn(name + " description");
    when(template.isVariant()).thenReturn(variant);
    return template;
  }

  private void stubSearch(IPSAssemblyTemplate... templates) throws PSAssemblyException {
    when(asm.findTemplates(
            isNull(),
            isNull(),
            ArgumentMatchers.isNull(),
            ArgumentMatchers.isNull(),
            ArgumentMatchers.isNull(),
            ArgumentMatchers.isNull(),
            isNull()))
        .thenReturn(List.of(templates));
  }

  @Test
  void listVariants_returnsOnlyVariantTemplates() throws Exception {
    stubSearch(
        mockTemplate("perc.page", 10L, false),
        mockTemplate("perc.variant.page", 11L, true),
        mockTemplate("perc.page2", 12L, false));

    List<TemplateSummary> out = adaptor.listVariantTemplateSummaries(null);

    assertEquals(1, out.size());
    assertEquals("perc.variant.page", out.get(0).getTemplateName());
    assertEquals(Boolean.TRUE, out.get(0).getVariant());
  }

  @Test
  void listVariants_emptyWhenNoVariants() throws Exception {
    stubSearch(mockTemplate("perc.page", 10L, false));

    List<TemplateSummary> out = adaptor.listVariantTemplateSummaries(null);

    assertTrue(out.isEmpty());
  }

  @Test
  void listVariants_emptyWhenSearchReturnsNull() throws Exception {
    when(asm.findTemplates(
            isNull(),
            isNull(),
            ArgumentMatchers.isNull(),
            ArgumentMatchers.isNull(),
            ArgumentMatchers.isNull(),
            ArgumentMatchers.isNull(),
            isNull()))
        .thenReturn(null);

    List<TemplateSummary> out = adaptor.listVariantTemplateSummaries(null);

    assertTrue(out.isEmpty());
  }

  @Test
  void listVariants_mapsFailureTo500() throws Exception {
    when(asm.findTemplates(
            any(),
            any(),
            any(),
            any(),
            any(),
            any(),
            any()))
        .thenThrow(new PSAssemblyException(0));

    assertThrows(
        WebApplicationException.class, () -> adaptor.listVariantTemplateSummaries(null));
  }

  @Test
  void converterStampsVariantFlag() {
    TemplateSummary summary =
        ApiUtils.convertTemplateSummary(mockTemplate("perc.variant.xsl", 13L, true));

    assertEquals(Boolean.TRUE, summary.getVariant());
    assertEquals("perc.variant.xsl", summary.getTemplateName());
  }
}
