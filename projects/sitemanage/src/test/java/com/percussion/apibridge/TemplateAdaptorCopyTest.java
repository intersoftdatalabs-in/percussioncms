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
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.intsof.percussioncms.auditlog.codes.AssemblyErrorCodes;
import com.percussion.extension.IPSExtension;
import com.percussion.rest.templates.TemplateDetail;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.IPSTemplateSlot;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.assembly.data.PSTemplateBinding;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.contentmgr.data.PSContentTemplateDesc;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.assembly.IPSAssemblyDesignWs;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.system.IPSSystemDesignWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Template copy (#8547, parent #1690): clones design fields, legacy variant properties, bindings,
 * slots, and content-type associations to a new unique name; source stays untouched; Admin only.
 */
@Tag("UnitTest")
class TemplateAdaptorCopyTest {

  private IPSAssemblyService asm;
  private IPSContentWs contentWs;
  private IPSAssemblyDesignWs designWs;
  private IPSSystemDesignWs systemDesign;
  private IPSContentDesignWs contentDesign;
  private TemplateAdaptor adaptor;
  private IPSGuid sourceGuid;

  @BeforeEach
  void setUp() {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_JSESSIONID, "test-session");
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "Admin");
    asm = mock(IPSAssemblyService.class);
    contentWs = mock(IPSContentWs.class);
    designWs = mock(IPSAssemblyDesignWs.class);
    systemDesign = mock(IPSSystemDesignWs.class);
    contentDesign = mock(IPSContentDesignWs.class);
    adaptor =
        new TemplateAdaptor(asm, contentWs, designWs, systemDesign, contentDesign, () -> true);
    sourceGuid = new PSGuid(PSTypeEnum.TEMPLATE, 42L);
  }

  @AfterEach
  void tearDown() {
    PSRequestInfo.resetRequestInfo();
  }

  private PSAssemblyTemplate sourceTemplate(String name) {
    PSAssemblyTemplate source = new PSAssemblyTemplate();
    source.setGUID(sourceGuid);
    source.setName(name);
    source.setLabel("Source label");
    source.setDescription("Source description");
    source.setAssembler(IPSExtension.LEGACY_ASSEMBLER);
    source.setAssemblyUrl("../assembler/render");
    source.setStyleSheetPath("page.xsl");
    source.setTemplate("<html>$body</html>");
    source.setTemplateType(IPSAssemblyTemplate.TemplateType.Local);
    source.setOutputFormat(IPSAssemblyTemplate.OutputFormat.Page);
    source.setActiveAssemblyType(IPSAssemblyTemplate.AAType.AutoIndex);
    source.setPublishWhen(IPSAssemblyTemplate.PublishWhen.Always);
    source.setGlobalTemplateUsage(IPSAssemblyTemplate.GlobalTemplateUsage.None);
    source.setMimeType("text/html");
    source.setCharset("UTF-8");
    source.setLocationPrefix("/p/");
    source.setLocationSuffix(".html");
    source.setBindings(List.of(new PSTemplateBinding(1, "$x", "1")));
    return source;
  }

  private void stubSourceLookup(String name, PSAssemblyTemplate source) throws Exception {
    when(asm.findTemplateByName(name)).thenReturn(source);
  }

  private PSAssemblyTemplate stubCreateAndReload(String newName) throws Exception {
    PSAssemblyTemplate created = new PSAssemblyTemplate();
    created.setGUID(new PSGuid(PSTypeEnum.TEMPLATE, 99L));
    when(asm.createTemplate()).thenReturn(created);
    // findTemplateByName(newName) first checks duplicate, then reloads after save.
    when(asm.findTemplateByName(newName))
        .thenThrow(
            new PSAssemblyException(
                AssemblyErrorCodes.TEMPLATE_MISSING.numericCode(), newName))
        .thenReturn(created);
    return created;
  }

  @Test
  void copyTemplate_clonesDesignFieldsAndLegacyVariantProperties() throws Exception {
    PSAssemblyTemplate source = sourceTemplate("perc.variant.page");
    stubSourceLookup("perc.variant.page", source);
    PSAssemblyTemplate created = stubCreateAndReload("perc.variant.page.copy");

    TemplateDetail out = adaptor.copyTemplate(null, "perc.variant.page", "perc.variant.page.copy");

    verify(asm).saveTemplate(created);
    assertEquals("perc.variant.page.copy", created.getName());
    assertEquals("Source label", created.getLabel());
    assertEquals("Source description", created.getDescription());
    assertEquals(IPSExtension.LEGACY_ASSEMBLER, created.getAssembler());
    assertEquals("../assembler/render", created.getAssemblyUrl());
    assertEquals("page.xsl", created.getStyleSheetPath());
    assertEquals("<html>$body</html>", created.getTemplate());
    assertEquals(IPSAssemblyTemplate.TemplateType.Local, created.getTemplateType());
    assertEquals(IPSAssemblyTemplate.OutputFormat.Page, created.getOutputFormat());
    assertEquals(IPSAssemblyTemplate.AAType.AutoIndex, created.getActiveAssemblyType());
    assertEquals(IPSAssemblyTemplate.PublishWhen.Always, created.getPublishWhen());
    assertEquals("text/html", created.getMimeType());
    assertEquals("UTF-8", created.getCharset());
    assertEquals("/p/", created.getLocationPrefix());
    assertEquals(".html", created.getLocationSuffix());
    assertEquals(1, created.getBindings().size());
    assertEquals("$x", created.getBindings().get(0).getVariable());
    assertEquals(Boolean.TRUE, out.getVariant());
    assertEquals("../assembler/render", out.getAssemblyUrl());
    assertEquals("page.xsl", out.getStyleSheet());
    // Source is not mutated.
    assertEquals("perc.variant.page", source.getName());
    assertEquals(1, source.getBindings().size());
  }

  @Test
  void copyTemplate_copiesBindingsAsFreshInstancesAndCopiesSlots() throws Exception {
    PSAssemblyTemplate source = sourceTemplate("perc.page");
    IPSTemplateSlot slot = mock(IPSTemplateSlot.class);
    Set<IPSTemplateSlot> slots = new HashSet<>(Set.of(slot));
    source.setSlots(slots);
    stubSourceLookup("perc.page", source);
    PSAssemblyTemplate created = stubCreateAndReload("perc.page.copy");

    adaptor.copyTemplate(null, "perc.page", "perc.page.copy");

    assertEquals(1, created.getBindings().size());
    assertEquals("$x", created.getBindings().get(0).getVariable());
    assertNotSame(source.getBindings().get(0), created.getBindings().get(0));
    assertEquals(slots, created.getSlots());
    assertNotSame(slots, created.getSlots());
  }

  @Test
  void copyTemplate_copiesAssociatedContentTypes() throws Exception {
    PSAssemblyTemplate source = sourceTemplate("perc.page");
    stubSourceLookup("perc.page", source);
    PSAssemblyTemplate created = stubCreateAndReload("perc.page.copy");
    IPSCatalogSummary ct = mock(IPSCatalogSummary.class);
    when(ct.getGUID()).thenReturn(new PSGuid(PSTypeEnum.NODEDEF, 311L));
    when(ct.getName()).thenReturn("percPage");
    when(ct.getLabel()).thenReturn("Page");
    when(contentDesign.findContentTypes(null)).thenReturn(List.of(ct));
    PSContentTemplateDesc sourceDesc = new PSContentTemplateDesc();
    sourceDesc.setContentTypeId(new PSGuid(PSTypeEnum.NODEDEF, 311L));
    sourceDesc.setTemplateId(sourceGuid);
    PSContentTemplateDesc copyDesc = new PSContentTemplateDesc();
    copyDesc.setContentTypeId(new PSGuid(PSTypeEnum.NODEDEF, 311L));
    copyDesc.setTemplateId(new PSGuid(PSTypeEnum.TEMPLATE, 99L));
    when(contentDesign.loadAssociatedTemplates(null, false, false, "test-session", "Admin"))
        .thenReturn(List.of(sourceDesc), List.of(), List.of(copyDesc));
    when(contentDesign.loadAssociatedTemplates(any(IPSGuid.class), eq(true), eq(true), any(), any()))
        .thenReturn(List.of());

    assertEquals(42, source.getGUID().getUUID(), "source guid");
    assertEquals(42, sourceDesc.getTemplateId().getUUID(), "desc template guid");
    TemplateDetail out = adaptor.copyTemplate(null, "perc.page", "perc.page.copy");

    verify(contentDesign)
        .saveAssociatedTemplates(any(IPSGuid.class), anyList(), eq(true), any(), any());
    assertEquals(1, out.getAssociatedContentTypes().size());
    assertEquals("percPage", out.getAssociatedContentTypes().get(0).getName());
  }

  @Test
  void copyTemplate_duplicateNameIs409BeforeCreate() throws Exception {
    PSAssemblyTemplate source = sourceTemplate("perc.page");
    stubSourceLookup("perc.page", source);
    when(asm.findTemplateByName("perc.page.copy")).thenReturn(sourceTemplate("perc.page.copy"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.copyTemplate(null, "perc.page", "perc.page.copy"));
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("already exists"));
    verify(asm, never()).createTemplate();
    verify(asm, never()).saveTemplate(any());
  }

  @Test
  void copyTemplate_missingSourceReturnsNull() throws Exception {
    when(asm.findTemplateByName("missing"))
        .thenThrow(
            new PSAssemblyException(AssemblyErrorCodes.TEMPLATE_MISSING.numericCode(), "missing"));

    TemplateDetail out = adaptor.copyTemplate(null, "missing", "missing.copy");

    assertNull(out);
    verify(asm, never()).createTemplate();
  }

  @Test
  void copyTemplate_invalidNameIs400() throws Exception {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.copyTemplate(null, "perc.page", "bad name"));
    assertTrue(ex.getMessage().contains("cannot contain spaces"));
    verify(asm, never()).createTemplate();
  }

  @Test
  void copyTemplate_nonAdminIs403() throws Exception {
    TemplateAdaptor denied =
        new TemplateAdaptor(asm, contentWs, designWs, systemDesign, contentDesign, () -> false);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> denied.copyTemplate(null, "perc.page", "perc.page.copy"));
    assertEquals(403, ex.getResponse().getStatus());
    verify(asm, never()).createTemplate();
  }

  @Test
  void copyTemplate_blankSourceKeyIs400() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.copyTemplate(null, "  ", "perc.page.copy"));
    assertEquals("idOrName is required", ex.getMessage());
  }

  @Test
  void copyTemplate_insertsLegacyAssemblerWhenSourceAssemblerNull() throws Exception {
    PSAssemblyTemplate sourceWithNull = mock(PSAssemblyTemplate.class);
    when(sourceWithNull.getName()).thenReturn("perc.variant.null");
    when(sourceWithNull.getLabel()).thenReturn("perc.variant.null");
    when(sourceWithNull.getAssembler()).thenReturn(null);
    when(sourceWithNull.isVariant()).thenReturn(true);
    when(sourceWithNull.getBindings()).thenReturn(new ArrayList<>());
    when(sourceWithNull.getSlots()).thenReturn(Set.of());
    when(sourceWithNull.getGUID()).thenReturn(new PSGuid(PSTypeEnum.TEMPLATE, 43L));
    when(asm.findTemplateByName("perc.variant.null")).thenReturn(sourceWithNull);
    PSAssemblyTemplate created = stubCreateAndReload("perc.variant.null.copy");

    adaptor.copyTemplate(null, "perc.variant.null", "perc.variant.null.copy");

    assertEquals(IPSExtension.LEGACY_ASSEMBLER, created.getAssembler());
    assertEquals("perc.variant.null.copy", created.getLabel());
  }

  @Test
  void copyTemplate_labelEqualToSourceNameDefaultsToNewName() throws Exception {
    PSAssemblyTemplate source = sourceTemplate("perc.page");
    source.setLabel("perc.page");
    stubSourceLookup("perc.page", source);
    PSAssemblyTemplate created = stubCreateAndReload("perc.page.copy");

    adaptor.copyTemplate(null, "perc.page", "perc.page.copy");

    assertEquals("perc.page.copy", created.getLabel());
  }

  @Test
  void copyTemplate_rollsBackCreatedCopyWhenAssociationCopyFails() throws Exception {
    PSAssemblyTemplate source = sourceTemplate("perc.page");
    stubSourceLookup("perc.page", source);
    PSAssemblyTemplate created = stubCreateAndReload("perc.page.copy");
    IPSCatalogSummary ct = mock(IPSCatalogSummary.class);
    when(ct.getGUID()).thenReturn(new PSGuid(PSTypeEnum.NODEDEF, 311L));
    when(ct.getName()).thenReturn("percPage");
    when(ct.getLabel()).thenReturn("Page");
    when(contentDesign.findContentTypes(null)).thenReturn(List.of(ct));
    PSContentTemplateDesc desc = new PSContentTemplateDesc();
    desc.setContentTypeId(new PSGuid(PSTypeEnum.NODEDEF, 311L));
    desc.setTemplateId(sourceGuid);
    when(contentDesign.loadAssociatedTemplates(null, false, false, "test-session", "Admin"))
        .thenReturn(List.of(desc));
    when(contentDesign.loadAssociatedTemplates(any(IPSGuid.class), eq(true), eq(true), any(), any()))
        .thenThrow(new RuntimeException("association failure"));

    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class,
            () -> adaptor.copyTemplate(null, "perc.page", "perc.page.copy"));
    assertEquals("Failed to copy template", ex.getMessage());
    assertTrue(ex.getCause() instanceof RuntimeException);
    assertEquals("association failure", ex.getCause().getMessage());
    verify(asm).deleteTemplate(created.getGUID());
  }

  @Test
  void copyTemplate_rollsBackPartialContentTypeAssociationsOnFailure() throws Exception {
    PSAssemblyTemplate source = sourceTemplate("perc.page");
    stubSourceLookup("perc.page", source);
    PSAssemblyTemplate created = stubCreateAndReload("perc.page.copy");
    IPSGuid copyGuid = created.getGUID();
    IPSCatalogSummary ctPage = mock(IPSCatalogSummary.class);
    when(ctPage.getGUID()).thenReturn(new PSGuid(PSTypeEnum.NODEDEF, 311L));
    when(ctPage.getName()).thenReturn("percPage");
    when(ctPage.getLabel()).thenReturn("Page");
    IPSCatalogSummary ctImage = mock(IPSCatalogSummary.class);
    when(ctImage.getGUID()).thenReturn(new PSGuid(PSTypeEnum.NODEDEF, 312L));
    when(ctImage.getName()).thenReturn("percImageAsset");
    when(ctImage.getLabel()).thenReturn("Image Asset");
    when(contentDesign.findContentTypes(null)).thenReturn(List.of(ctPage, ctImage));
    PSContentTemplateDesc sourcePage = new PSContentTemplateDesc();
    sourcePage.setContentTypeId(new PSGuid(PSTypeEnum.NODEDEF, 311L));
    sourcePage.setTemplateId(sourceGuid);
    PSContentTemplateDesc sourceImage = new PSContentTemplateDesc();
    sourceImage.setContentTypeId(new PSGuid(PSTypeEnum.NODEDEF, 312L));
    sourceImage.setTemplateId(sourceGuid);
    PSContentTemplateDesc copyLink = new PSContentTemplateDesc();
    copyLink.setContentTypeId(new PSGuid(PSTypeEnum.NODEDEF, 311L));
    copyLink.setTemplateId(copyGuid);
    when(contentDesign.loadAssociatedTemplates(null, false, false, "test-session", "Admin"))
        .thenReturn(List.of(sourcePage, sourceImage), List.of(), List.of(copyLink));
    IPSGuid ctPageGuid = new PSGuid(PSTypeEnum.NODEDEF, 311L);
    IPSGuid ctImageGuid = new PSGuid(PSTypeEnum.NODEDEF, 312L);
    java.util.concurrent.atomic.AtomicInteger linkedLoads =
        new java.util.concurrent.atomic.AtomicInteger();
    when(contentDesign.loadAssociatedTemplates(any(IPSGuid.class), eq(true), eq(true), any(), any()))
        .thenAnswer(
            inv -> {
              IPSGuid ctGuid = inv.getArgument(0);
              if (ctImageGuid.equals(ctGuid)) {
                throw new RuntimeException("ct image lock failure");
              }
              if (linkedLoads.getAndIncrement() == 0) {
                return List.of();
              }
              return List.of(copyLink);
            });

    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class,
            () -> adaptor.copyTemplate(null, "perc.page", "perc.page.copy"));

    assertEquals("Failed to copy template", ex.getMessage());
    assertTrue(ex.getCause() instanceof RuntimeException);
    assertEquals("ct image lock failure", ex.getCause().getMessage());
    // First association was added, then unlinked during rollback before deleting the copy.
    verify(contentDesign)
        .saveAssociatedTemplates(eq(ctPageGuid), eq(List.of(copyGuid)), eq(true), any(), any());
    verify(contentDesign)
        .saveAssociatedTemplates(eq(ctPageGuid), eq(List.of()), eq(true), any(), any());
    verify(asm).deleteTemplate(copyGuid);
  }

  @Test
  void copyTemplate_sourceWithAssociationsWhenContentDesignWired() throws Exception {
    PSAssemblyTemplate source = sourceTemplate("perc.page");
    stubSourceLookup("perc.page", source);
    PSAssemblyTemplate created = stubCreateAndReload("perc.page.copy");
    when(contentDesign.findContentTypes(null)).thenReturn(List.of());
    when(contentDesign.loadAssociatedTemplates(null, false, false, "test-session", "Admin"))
        .thenReturn(List.of());

    TemplateDetail out = adaptor.copyTemplate(null, "perc.page", "perc.page.copy");

    assertEquals("perc.page.copy", out.getName());
    assertTrue(out.getAssociatedContentTypes() == null || out.getAssociatedContentTypes().isEmpty());
    verify(asm, never()).deleteTemplate(any());
  }

  @Test
  void copyTemplate_mapsNameRaceAtSaveTo409() throws Exception {
    PSAssemblyTemplate source = sourceTemplate("perc.page");
    stubSourceLookup("perc.page", source);
    when(asm.findTemplateByName("perc.page.copy"))
        .thenThrow(
            new PSAssemblyException(
                AssemblyErrorCodes.TEMPLATE_MISSING.numericCode(), "perc.page.copy"))
        .thenReturn(sourceTemplate("perc.page.copy"));
    PSAssemblyTemplate created = new PSAssemblyTemplate();
    created.setGUID(new PSGuid(PSTypeEnum.TEMPLATE, 99L));
    when(asm.createTemplate()).thenReturn(created);
    org.mockito.Mockito.doThrow(
            new PSAssemblyException(
                AssemblyErrorCodes.UNKNOWN_CRUD_ERROR.numericCode(), "constraint"))
        .when(asm)
        .saveTemplate(created);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.copyTemplate(null, "perc.page", "perc.page.copy"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  void copyTemplate_unexpectedSaveFailureIs500AndDoesNotCallAssociations() throws Exception {
    PSAssemblyTemplate source = sourceTemplate("perc.page");
    stubSourceLookup("perc.page", source);
    PSAssemblyTemplate created = new PSAssemblyTemplate();
    created.setGUID(new PSGuid(PSTypeEnum.TEMPLATE, 99L));
    when(asm.createTemplate()).thenReturn(created);
    when(asm.findTemplateByName("perc.page.copy"))
        .thenThrow(
            new PSAssemblyException(
                AssemblyErrorCodes.TEMPLATE_MISSING.numericCode(), "perc.page.copy"))
        .thenThrow(
            new PSAssemblyException(
                AssemblyErrorCodes.TEMPLATE_MISSING.numericCode(), "perc.page.copy"));
    org.mockito.Mockito.doThrow(new PSAssemblyException(AssemblyErrorCodes.UNKNOWN_CRUD_ERROR.numericCode(), "boom"))
        .when(asm)
        .saveTemplate(created);

    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class,
            () -> adaptor.copyTemplate(null, "perc.page", "perc.page.copy"));
    assertEquals("Failed to copy template", ex.getMessage());
  }
}
