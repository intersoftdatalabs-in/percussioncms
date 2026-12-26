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
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.pagemanagement.assembler.IPSRenderAssemblyBridge;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.impl.PSRenderService;
import com.percussion.share.service.exception.PSBeanValidationException;
import com.percussion.share.service.exception.PSValidationException;
import jakarta.ws.rs.WebApplicationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * Behavioral tests for {@link PSRenderService} region rendering and HTML parsing. Restored
 * (#9201): the previous version of this file was a disabled placeholder with no assertions.
 * Search-index transaction handling is covered by
 * {@code PSRenderServiceSearchIndexTest} and page-error mapping by {@code
 * PSRenderServiceHtmlErrorMappingTest} (service.impl package).
 */
class PSRenderServiceTest {

  private static final String REGION_HTML =
      "<div class=\"perc-region\" id=\"container\">region body</div>";

  private IPSRenderAssemblyBridge bridge;
  private IPSPageService pageService;
  private IPSTemplateService templateService;
  private PSRenderService service;

  @BeforeEach
  void setUp() throws Exception {
    bridge = mock(IPSRenderAssemblyBridge.class);
    pageService = mock(IPSPageService.class);
    templateService = mock(IPSTemplateService.class);
    when(templateService.validate(any(PSTemplate.class))).thenReturn(null);
    when(pageService.validate(any(PSPage.class))).thenReturn(null);
    service =
        new PSRenderService(
            pageService, bridge, templateService, mock(PlatformTransactionManager.class));
  }

  @Test
  void parseRejectsNullHtml() {
    assertThrows(NullPointerException.class, () -> service.parse(null));
  }

  @Test
  void parseReturnsRootRegionForPercRegionMarkup() {
    var root = service.parse(REGION_HTML);
    assertNotNull(root);
    assertEquals(false, root.getChildren().isEmpty());
  }

  @Test
  void renderRegionAllReturnsBridgeHtml() throws Exception {
    var template = new PSTemplate();
    when(bridge.renderTemplate(eq(template), eq(false))).thenReturn("<html>all</html>");
    assertEquals("<html>all</html>", service.renderRegionAll(template));
  }

  @Test
  void renderRegionAllValidationFailureBecomesWebApplicationException() throws Exception {
    when(templateService.validate(any(PSTemplate.class)))
        .thenThrow(new PSBeanValidationException(null, "validateTemplate"));
    WebApplicationException wae =
        assertThrows(
            WebApplicationException.class, () -> service.renderRegionAll(new PSTemplate()));
    assertInstanceOf(PSValidationException.class, wae.getCause());
  }

  @Test
  void renderRegionRejectsBlankRegionId() {
    WebApplicationException wae =
        assertThrows(
            WebApplicationException.class, () -> service.renderRegion(new PSPage(), "  "));
    assertInstanceOf(PSValidationException.class, wae.getCause());
  }

  @Test
  void renderRegionExtractsNamedRegionFromPageHtml() throws Exception {
    var page = new PSPage();
    when(bridge.renderPage(eq(page), eq(true), eq(false))).thenReturn(REGION_HTML);

    var result = service.renderRegion(page, "container");
    assertEquals("container", result.getRegionId());
    assertNotNull(result.getResult());
  }

  @Test
  void renderTemplateDelegatesToBridge() throws Exception {
    when(bridge.renderTemplate(anyString(), anyBoolean())).thenReturn("<tpl/>");
    assertEquals("<tpl/>", service.renderTemplate("tpl-1"));
  }
}
