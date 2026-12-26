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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.pagemanagement.assembler.IPSRenderLinkContextFactory;
import com.percussion.pagemanagement.assembler.impl.PSLegacyLinkGenerator;
import com.percussion.pagemanagement.assembler.impl.PSResourceInstanceHelper;
import com.percussion.pagemanagement.data.PSResourceDefinitionGroup.PSAssetResource;
import com.percussion.pagemanagement.data.PSResourceDefinitionGroup.PSResourceDefinition;
import com.percussion.pagemanagement.data.PSRenderLinkContext;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSResourceDefinitionService;
import com.percussion.pagemanagement.service.impl.PSRenderLinkService;
import com.percussion.services.linkmanagement.IPSManagedLinkDao;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.IPSLinkableItem;
import com.percussion.share.service.exception.PSBeanValidationException;
import com.percussion.sitemanage.data.PSSiteSummary;
import com.percussion.theme.service.impl.PSThemeService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for {@link PSRenderLinkService} context validation and resource-definition
 * resolution guards. Restored (#9201): the previous version of this file was a disabled
 * placeholder with no assertions. Inline-title and path-injection behavior is covered by
 * {@code PSRenderLinkServiceInlineTitleTest} / {@code PSRenderLinkServicePathInjectionTest}
 * (service.impl package).
 */
class PSRenderLinkServiceTest {

  private IPSResourceDefinitionService resourceDefinitionService;
  private PSRenderLinkService service;

  @BeforeEach
  void setUp() {
    resourceDefinitionService = mock(IPSResourceDefinitionService.class);
    service =
        new PSRenderLinkService(
            mock(IPSIdMapper.class),
            mock(PSLegacyLinkGenerator.class),
            mock(IPSPageService.class),
            mock(IPSRenderLinkContextFactory.class),
            resourceDefinitionService,
            mock(PSResourceInstanceHelper.class),
            mock(PSThemeService.class),
            mock(IPSManagedLinkDao.class));
  }

  private static PSRenderLinkContext context(String folderPath) {
    var context =
        new PSRenderLinkContext() {
          @Override
          public Mode getMode() {
            return Mode.PREVIEW;
          }

          @Override
          public PSSiteSummary getSite() {
            return new PSSiteSummary();
          }
        };
    context.setFolderPath(folderPath);
    return context;
  }

  @Test
  void validLinkContextPassesValidation() throws Exception {
    service.validateLinkContext(context("//Sites/TestSite"));
  }

  @Test
  void nullLinkContextFailsValidation() {
    // The default OVal validator enforces the null-object guard; folderPath constraints in
    // PSRenderLinkContext are declared on the getter and are not field-validated.
    assertThrows(PSBeanValidationException.class, () -> service.validateLinkContext(null));
  }

  @Test
  void resolveFolderPathForNullItemReturnsNull() {
    assertNull(service.resolveFolderPath((IPSItemSummary) null));
  }

  @Test
  void resolveResourceDefinitionRequiresAnArgument() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> service.resolveResourceDefinition(null, null, null));
    assertEquals("One of the arguments must not be null", ex.getMessage());
  }

  @Test
  void resolveResourceDefinitionByIdReturnsAssetResource() throws Exception {
    var assetResource = mock(PSAssetResource.class);
    when(resourceDefinitionService.findResource("def-1")).thenReturn(assetResource);
    assertSame(assetResource, service.resolveResourceDefinition("def-1", null, null));
  }

  @Test
  void resolveResourceDefinitionByIdRejectsNonAssetResource() throws Exception {
    when(resourceDefinitionService.findResource(anyString()))
        .thenReturn(mock(PSResourceDefinition.class));
    assertThrows(
        com.percussion.share.service.exception.PSDataServiceException.class,
        () -> service.resolveResourceDefinition("file-1", null, null));
  }

  @Test
  void renderLinkRequiresResourceDefinitionId() {
    assertThrows(
        NullPointerException.class,
        () -> service.renderLink(context("//Sites/TestSite"), mock(IPSLinkableItem.class), null));
  }
}
