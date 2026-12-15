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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.rest.contenttypes.NamedObjectRef;
import com.percussion.rest.sites.Site;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.sitemgr.data.PSSite;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.types.PSPair;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Site detail Templates tab write path (#8177, parent #1690 AS-04): {@code associatedTemplates}
 * replace semantics on {@code PUT /services/sites/{nameOrId}}, plus the {@code toDetailSite}
 * readback from {@code IPSSiteManager.findSiteTemplatesAssociations}.
 */
@Tag("UnitTest")
class SitesAdaptorAssociatedTemplatesTest {

  private IPSSiteManager siteManager;
  private IPSAssemblyService asmSvc;
  private SitesAdaptor adaptor;
  private IPSGuid siteGuid;
  private IPSGuid templateGuid;

  @BeforeEach
  void setUp() {
    siteManager = mock(IPSSiteManager.class);
    asmSvc = mock(IPSAssemblyService.class);
    adaptor = new SitesAdaptor(siteManager);
    adaptor.setAssemblyService(asmSvc);
    siteGuid = new PSGuid(PSTypeEnum.SITE, 7L);
    templateGuid = new PSGuid(PSTypeEnum.TEMPLATE, 42L);
  }

  private PSSite site(String name, IPSGuid guid) {
    PSSite site = new PSSite();
    site.setName(name);
    site.setGUID(guid);
    return site;
  }

  private PSAssemblyTemplate template(IPSGuid guid, String name) {
    PSAssemblyTemplate t = mock(PSAssemblyTemplate.class);
    when(t.getGUID()).thenReturn(guid);
    when(t.getName()).thenReturn(name);
    return t;
  }

  private static NamedObjectRef templateRef(String name) {
    NamedObjectRef ref = new NamedObjectRef();
    ref.setName(name);
    return ref;
  }

  @Test
  void updateSite_replacesAssociatedTemplates() throws Exception {
    PSSite found = site("EI", siteGuid);
    PSSite modifiable = site("EI", siteGuid);
    modifiable.setAssociatedTemplates(new HashSet<>());
    when(siteManager.findSite("EI")).thenReturn(found);
    when(siteManager.loadSiteModifiable(siteGuid)).thenReturn(modifiable);
    PSAssemblyTemplate tpl = template(templateGuid, "site.base");
    when(asmSvc.findTemplateByName("site.base")).thenReturn(tpl);
    when(asmSvc.loadTemplate(templateGuid, false)).thenReturn(tpl);
    // Post-save readback state: the association map includes the new link.
    Map<PSPair<IPSGuid, String>, Collection<IPSGuid>> assoc = new HashMap<>();
    assoc.put(new PSPair<>(siteGuid, "EI"), List.of(templateGuid));
    when(siteManager.findSiteTemplatesAssociations()).thenReturn(assoc);

    Site body = new Site();
    body.setName("EI");
    body.setAssociatedTemplates(List.of(templateRef("site.base")));

    Site out = adaptor.updateSite("EI", body);

    verify(siteManager).saveSite(modifiable);
    verify(siteManager).saveSiteTemplateAssociations(eq(siteGuid), eq(Set.of(templateGuid)));
    assertNotNull(out.getAssociatedTemplates());
    assertEquals(1, out.getAssociatedTemplates().size());
    assertEquals("site.base", out.getAssociatedTemplates().get(0).getName());
  }

  @Test
  void updateSite_emptyListClearsAssociations() throws Exception {
    PSAssemblyTemplate tpl = template(templateGuid, "site.base");
    PSSite found = site("EI", siteGuid);
    PSSite modifiable = site("EI", siteGuid);
    modifiable.setAssociatedTemplates(new HashSet<>(List.of(tpl)));
    when(siteManager.findSite("EI")).thenReturn(found);
    when(siteManager.loadSiteModifiable(siteGuid)).thenReturn(modifiable);
    when(siteManager.findSiteTemplatesAssociations()).thenReturn(new HashMap<>());

    Site body = new Site();
    body.setName("EI");
    body.setAssociatedTemplates(new ArrayList<>());

    Site out = adaptor.updateSite("EI", body);

    verify(siteManager).saveSite(modifiable);
    verify(siteManager).saveSiteTemplateAssociations(eq(siteGuid), eq(Set.of()));
    assertNotNull(out.getAssociatedTemplates());
    assertTrue(out.getAssociatedTemplates().isEmpty());
  }

  @Test
  void updateSite_unknownTemplateIs404AndSavesNothing() throws Exception {
    PSSite found = site("EI", siteGuid);
    PSSite modifiable = site("EI", siteGuid);
    modifiable.setAssociatedTemplates(new HashSet<>());
    when(siteManager.findSite("EI")).thenReturn(found);
    when(siteManager.loadSiteModifiable(siteGuid)).thenReturn(modifiable);
    when(asmSvc.findTemplateByName("Nope")).thenReturn(null);

    Site body = new Site();
    body.setName("EI");
    body.setAssociatedTemplates(List.of(templateRef("Nope")));

    WebApplicationException e =
        assertThrows(WebApplicationException.class, () -> adaptor.updateSite("EI", body));
    assertEquals(Response.Status.NOT_FOUND.getStatusCode(), e.getResponse().getStatus());
    verify(siteManager, never()).saveSite(any());
    verify(siteManager, never()).saveSiteTemplateAssociations(any(), any());
  }

  @Test
  void updateSite_omittedTemplatesPreservesAssociations() throws Exception {
    PSSite found = site("EI", siteGuid);
    PSSite modifiable = site("EI", siteGuid);
    when(siteManager.findSite("EI")).thenReturn(found);
    when(siteManager.loadSiteModifiable(siteGuid)).thenReturn(modifiable);
    when(siteManager.findSiteTemplatesAssociations()).thenReturn(new HashMap<>());

    Site body = new Site();
    body.setName("EI");
    body.setDescription("docs");

    adaptor.updateSite("EI", body);

    verify(siteManager).saveSite(modifiable);
    verifyNoInteractions(asmSvc);
  }

  @Test
  void toDetailSite_listsAssociatedTemplates() throws Exception {
    PSSite site = site("EI", siteGuid);
    PSAssemblyTemplate tpl = template(templateGuid, "site.base");
    when(asmSvc.loadTemplate(templateGuid, false)).thenReturn(tpl);
    Map<PSPair<IPSGuid, String>, Collection<IPSGuid>> assoc = new HashMap<>();
    assoc.put(new PSPair<>(siteGuid, "EI"), List.of(templateGuid));
    when(siteManager.findSite("EI")).thenReturn(site);
    when(siteManager.findSiteTemplatesAssociations()).thenReturn(assoc);

    Site out = adaptor.findByName("EI");

    assertNotNull(out.getAssociatedTemplates());
    assertEquals(1, out.getAssociatedTemplates().size());
    assertEquals("site.base", out.getAssociatedTemplates().get(0).getName());
    assertNull(out.getAssociatedTemplatesGap());
  }

  @Test
  void toDetailSite_fallsBackToUuidWhenCatalogUnavailable() throws Exception {
    PSSite site = site("EI", siteGuid);
    when(asmSvc.loadTemplate(templateGuid, false)).thenThrow(new RuntimeException("catalog down"));
    Map<PSPair<IPSGuid, String>, Collection<IPSGuid>> assoc = new HashMap<>();
    assoc.put(new PSPair<>(siteGuid, "EI"), List.of(templateGuid));
    when(siteManager.findSite("EI")).thenReturn(site);
    when(siteManager.findSiteTemplatesAssociations()).thenReturn(assoc);

    Site out = adaptor.findByName("EI");

    assertNotNull(out.getAssociatedTemplates());
    assertEquals(1, out.getAssociatedTemplates().size());
    assertEquals("42", out.getAssociatedTemplates().get(0).getName());
  }

  @Test
  void toDetailSite_loadFailureSetsGapAndEmptyList() {
    PSSite site = site("EI", siteGuid);
    when(siteManager.findSite("EI")).thenReturn(site);
    when(siteManager.findSiteTemplatesAssociations())
        .thenThrow(new RuntimeException("assoc db down"));

    Site out = adaptor.findByName("EI");

    assertNotNull(out.getAssociatedTemplates());
    assertTrue(out.getAssociatedTemplates().isEmpty());
    assertNotNull(out.getAssociatedTemplatesGap());
  }

  @Test
  void toDetailSite_emptyWhenNoTemplatesUseSite() {
    PSSite site = site("EI", siteGuid);
    when(siteManager.findSite("EI")).thenReturn(site);
    when(siteManager.findSiteTemplatesAssociations()).thenReturn(new HashMap<>());

    Site out = adaptor.findByName("EI");

    assertNotNull(out.getAssociatedTemplates());
    assertTrue(out.getAssociatedTemplates().isEmpty());
  }
}
