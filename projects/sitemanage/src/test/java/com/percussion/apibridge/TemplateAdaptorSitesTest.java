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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.DesignGap;
import com.percussion.rest.contenttypes.NamedObjectRef;
import com.percussion.rest.templates.TemplateDetail;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.catalog.data.PSObjectSummary;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.utils.types.PSPair;
import com.percussion.webservices.assembly.IPSAssemblyDesignWs;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.system.IPSSystemDesignWs;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Template detail Sites tab read path (#5742, parent #1690 §7.3): {@code associatedSites}
 * reverse lookup from site/template publishing associations. Read-only first; PUT ignores
 * sites (see {@code TemplateDetailJsonReaderTest}).
 */
@Tag("UnitTest")
class TemplateAdaptorSitesTest {

  private IPSAssemblyService asm;
  private IPSContentWs contentWs;
  private IPSSiteManager siteManager;
  private TemplateAdaptor adaptor;
  private IPSGuid templateGuid;

  @BeforeEach
  void setUp() {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_JSESSIONID, "test-session");
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "Admin");
    asm = mock(IPSAssemblyService.class);
    contentWs = mock(IPSContentWs.class);
    siteManager = mock(IPSSiteManager.class);
    adaptor = new TemplateAdaptor(asm, contentWs, null, null, null, siteManager, () -> true);
    templateGuid = new PSGuid(PSTypeEnum.TEMPLATE, 42L);
  }

  @AfterEach
  void tearDown() {
    PSRequestInfo.resetRequestInfo();
  }

  private PSAssemblyTemplate mockTemplate(String name) {
    PSAssemblyTemplate template = mock(PSAssemblyTemplate.class);
    when(template.getGUID()).thenReturn(templateGuid);
    when(template.getName()).thenReturn(name);
    when(template.getLabel()).thenReturn("Page");
    when(template.getAssembler()).thenReturn("Java/global/percussion/assembly/htmlAssembler");
    when(template.getBindings()).thenReturn(new ArrayList<>());
    when(template.getSlots()).thenReturn(new HashSet<>());
    when(template.getTemplate()).thenReturn("#header");
    return template;
  }

  private Map<PSPair<IPSGuid, String>, Collection<IPSGuid>> assoc(
      String siteName, long siteUuid, IPSGuid... templates) {
    Map<PSPair<IPSGuid, String>, Collection<IPSGuid>> out = new HashMap<>();
    out.put(new PSPair<>(new PSGuid(PSTypeEnum.SITE, siteUuid), siteName), List.of(templates));
    return out;
  }

  private TemplateDetail get(String name) throws Exception {
    // Build the template mock before stubbing asm (avoid nested when/thenReturn
    // UnfinishedStubbing).
    PSAssemblyTemplate template = mockTemplate(name);
    when(asm.findTemplateByName(name)).thenReturn(template);
    return adaptor.getTemplate(null, name);
  }

  @Test
  void getTemplate_listsOnlySitesUsingTemplate() throws Exception {
    Map<PSPair<IPSGuid, String>, Collection<IPSGuid>> all = new HashMap<>();
    all.putAll(assoc("EI", 7L, templateGuid));
    all.putAll(
        assoc(
            "Other",
            9L,
            new PSGuid(PSTypeEnum.TEMPLATE, 777L)));
    when(siteManager.findSiteTemplatesAssociations()).thenReturn(all);

    TemplateDetail out = get("site.base");

    assertNotNull(out);
    assertNotNull(out.getAssociatedSites());
    assertEquals(1, out.getAssociatedSites().size());
    assertEquals("EI", out.getAssociatedSites().get(0).getName());
    assertNotNull(out.getAssociatedSites().get(0).getGuid());
    assertTrue(out.getDesignGaps().isEmpty(), () -> out.getDesignGaps().toString());
  }

  @Test
  void getTemplate_emptySitesWhenNoSiteUsesTemplate() throws Exception {
    when(siteManager.findSiteTemplatesAssociations())
        .thenReturn(assoc("Other", 9L, new PSGuid(PSTypeEnum.TEMPLATE, 777L)));

    TemplateDetail out = get("site.base");

    assertNotNull(out);
    assertNotNull(out.getAssociatedSites());
    assertTrue(out.getAssociatedSites().isEmpty());
    assertTrue(out.getDesignGaps().isEmpty(), () -> out.getDesignGaps().toString());
  }

  @Test
  void getTemplate_siteLoadFailureAddsGap() throws Exception {
    when(siteManager.findSiteTemplatesAssociations())
        .thenThrow(new RuntimeException("site db down"));

    TemplateDetail out = get("site.base");

    assertNotNull(out);
    assertNotNull(out.getAssociatedSites());
    assertTrue(out.getAssociatedSites().isEmpty());
    List<String> codes =
        out.getDesignGaps().stream().map(DesignGap::getCode).collect(Collectors.toList());
    assertTrue(
        codes.contains(TemplateAdaptor.TPL_SITE_ASSOC_LOAD), () -> codes.toString());
  }

  @Test
  void getTemplate_nullSiteManagerYieldsEmptyWithoutGap() throws Exception {
    TemplateAdaptor noSites =
        new TemplateAdaptor(asm, contentWs, null, null, null, null, () -> true);
    PSAssemblyTemplate template = mockTemplate("site.base");
    when(asm.findTemplateByName("site.base")).thenReturn(template);

    TemplateDetail out = noSites.getTemplate(null, "site.base");

    assertNotNull(out);
    assertNotNull(out.getAssociatedSites());
    assertTrue(out.getAssociatedSites().isEmpty());
    assertTrue(out.getDesignGaps().isEmpty(), () -> out.getDesignGaps().toString());
  }

  // Write path (#8177, parent #1690 AS-04): PUT replaces site associations.

  private TemplateAdaptor writeAdaptor() {
    IPSAssemblyDesignWs designWs = mock(IPSAssemblyDesignWs.class);
    IPSSystemDesignWs systemDesign = mock(IPSSystemDesignWs.class);
    PSObjectSummary held = new PSObjectSummary(templateGuid, "site.base");
    held.setLockedInfo("test-session", "Admin", 30);
    try {
      when(systemDesign.isLocked(anyList(), eq("Admin"))).thenReturn(List.of(held));
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
    return new TemplateAdaptor(asm, contentWs, designWs, systemDesign, null, siteManager, () -> true);
  }

  private IPSSite mockSite(String name, long uuid, Set<IPSAssemblyTemplate> templates) {
    IPSSite site = mock(IPSSite.class);
    when(site.getGUID()).thenReturn(new PSGuid(PSTypeEnum.SITE, uuid));
    when(site.getName()).thenReturn(name);
    when(site.getAssociatedTemplates()).thenReturn(templates);
    return site;
  }

  private static NamedObjectRef siteRef(String name) {
    NamedObjectRef ref = new NamedObjectRef();
    ref.setName(name);
    return ref;
  }

  private TemplateDetail update(String name, TemplateDetail body) throws Exception {
    PSAssemblyTemplate template = mockTemplate(name);
    when(asm.findTemplateByName(name)).thenReturn(template);
    when(asm.loadTemplate(templateGuid, false)).thenReturn(template);
    return writeAdaptor().updateTemplate(null, name, body);
  }

  @Test
  void updateTemplate_addsTemplateToNewSite() throws Exception {
    IPSSite site = mockSite("EI", 7L, new HashSet<>());
    when(siteManager.loadSite("EI")).thenReturn(site);

    TemplateDetail body = new TemplateDetail();
    body.setLabel("Page");
    body.setAssociatedSites(List.of(siteRef("EI")));

    TemplateDetail out = update("site.base", body);

    verify(siteManager)
        .saveSiteTemplateAssociations(
            eq(new PSGuid(PSTypeEnum.SITE, 7L)), eq(Set.of(templateGuid)));
    assertNotNull(out.getAssociatedSites());
  }

  @Test
  void updateTemplate_removesTemplateFromDeselectedSite() throws Exception {
    PSAssemblyTemplate template = mockTemplate("site.base");
    IPSSite site = mockSite("EI", 7L, new HashSet<>(Set.of(template)));
    IPSGuid siteGuid = new PSGuid(PSTypeEnum.SITE, 7L);
    when(siteManager.loadSite(siteGuid)).thenReturn(site);
    Map<PSPair<IPSGuid, String>, Collection<IPSGuid>> all = new HashMap<>();
    all.put(new PSPair<>(siteGuid, "EI"), List.of(templateGuid));
    when(siteManager.findSiteTemplatesAssociations()).thenReturn(all);
    when(asm.findTemplateByName("site.base")).thenReturn(template);

    TemplateDetail body = new TemplateDetail();
    body.setLabel("Page");
    body.setAssociatedSites(new ArrayList<>());

    TemplateDetail out = writeAdaptor().updateTemplate(null, "site.base", body);

    verify(siteManager).saveSiteTemplateAssociations(eq(siteGuid), eq(Set.of()));
    assertNotNull(out.getAssociatedSites());
  }

  @Test
  void updateTemplate_unknownSiteIs404AndSavesNothing() throws Exception {
    when(siteManager.loadSite("Nope")).thenThrow(new PSNotFoundException("Nope"));

    TemplateDetail body = new TemplateDetail();
    body.setLabel("Page");
    body.setAssociatedSites(List.of(siteRef("Nope")));

    PSAssemblyTemplate template = mockTemplate("site.base");
    when(asm.findTemplateByName("site.base")).thenReturn(template);
    TemplateAdaptor adaptor = writeAdaptor();

    WebApplicationException e =
        assertThrows(
            WebApplicationException.class, () -> adaptor.updateTemplate(null, "site.base", body));
    assertEquals(Response.Status.NOT_FOUND.getStatusCode(), e.getResponse().getStatus());
    try {
      verify(asm, never()).saveTemplate(any());
    } catch (Exception verifyFailure) {
      throw new IllegalStateException(verifyFailure);
    }
  }

  @Test
  void updateTemplate_omittedSitesPreservesAssociations() throws Exception {
    when(siteManager.findSiteTemplatesAssociations()).thenReturn(new HashMap<>());

    TemplateDetail body = new TemplateDetail();
    body.setLabel("Page");

    update("site.base", body);

    verify(siteManager, never()).saveSiteTemplateAssociations(any(), any());
  }
}
