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
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.templates.TemplateDetail;
import com.percussion.rest.templates.TemplateVersionCompare;
import com.percussion.rest.templates.TemplateVersionDetail;
import com.percussion.rest.templates.TemplateVersionList;
import com.intsof.percussioncms.auditlog.codes.AssemblyErrorCodes;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.assembly.data.PSTemplateBinding;
import com.percussion.services.assembly.data.PSTemplateVersion;
import com.percussion.services.assembly.impl.PSTemplateVersionStore;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.catalog.data.PSObjectSummary;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.system.IPSSystemDesignWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Unit coverage for the template version history/compare/restore adaptor surface (#7569, parent
 * #7546): viewer-role AuthZ, DTO mapping, and restore save flow — all against mocked domain
 * services (same seam style as the other TemplateAdaptor* tests).
 */
@Tag("UnitTest")
class TemplateAdaptorVersionsTest {

  private IPSAssemblyService asm;
  private IPSContentWs contentWs;
  private IPSSystemDesignWs systemDesign;
  private PSTemplateVersionStore store;
  private PSGuid guid;

  @BeforeEach
  void setUp() {
    asm = mock(IPSAssemblyService.class);
    contentWs = mock(IPSContentWs.class);
    systemDesign = mock(IPSSystemDesignWs.class);
    store = mock(PSTemplateVersionStore.class);
    guid = new PSGuid(PSTypeEnum.TEMPLATE, 42L);
  }

  @AfterEach
  void tearDown() {
    PSRequestInfo.resetRequestInfo();
  }

  private TemplateAdaptor viewerAdaptor() {
    TemplateAdaptor adaptor = new TemplateAdaptor(asm, contentWs, null, null, () -> false);
    adaptor.setVersionStore(store);
    adaptor.setUserRolesSupplier(() -> List.of("Editors"));
    adaptor.setRoleViewerChecker(role -> true);
    return adaptor;
  }

  private TemplateAdaptor adminAdaptor() {
    TemplateAdaptor adaptor = new TemplateAdaptor(asm, contentWs, null, systemDesign, () -> true);
    adaptor.setVersionStore(store);
    return adaptor;
  }

  /** Stub the design-WS lock lookup as held by the current test session user. */
  private void stubHeldLock(String name) throws Exception {
    PSObjectSummary held = new PSObjectSummary(guid, name);
    held.setLockedInfo("test-session", "Admin", 30);
    when(systemDesign.isLocked(anyList(), eq("Admin"))).thenReturn(List.of(held));
  }

  private void initDesignSession() {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_JSESSIONID, "test-session");
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "Admin");
  }

  private PSAssemblyTemplate mockTemplate(String name) {
    PSAssemblyTemplate template = mock(PSAssemblyTemplate.class);
    when(template.getGUID()).thenReturn(guid);
    when(template.getName()).thenReturn(name);
    when(template.getLabel()).thenReturn("Label-" + name);
    when(template.getAssembler()).thenReturn("Java/global/percussion/assembly/velocityAssembler");
    when(template.getBindings()).thenReturn(new ArrayList<>());
    when(template.getSlots()).thenReturn(new HashSet<>());
    when(template.getTemplate()).thenReturn("#body");
    return template;
  }

  private static PSTemplateVersion snapshot(long templateId, int revision, String label) {
    return new PSTemplateVersion(
        templateId,
        "perc.page",
        revision,
        "Admin",
        "2026-11-01T12:00:00Z",
        "<assembly-template/>",
        label,
        "velocity",
        "HTML",
        1,
        0,
        6);
  }

  @Test
  void listTemplateVersions_viewerRoleAllowed() throws Exception {
    PSAssemblyTemplate template = mockTemplate("perc.page");
    when(asm.findTemplateByName("perc.page")).thenReturn(template);
    when(store.listVersions(eq(42L), eq(0), eq(50)))
        .thenReturn(List.of(snapshot(42L, 2, "B"), snapshot(42L, 1, "A")));
    when(store.countVersions(42L)).thenReturn(2L);

    TemplateVersionList page = viewerAdaptor().listTemplateVersions(null, "perc.page", 0, 50);

    assertEquals(2, page.getVersions().size());
    assertEquals(2L, page.getTotal());
    assertEquals(2, page.getVersions().get(0).getRevision());
    assertEquals("B", page.getVersions().get(0).getLabel());
  }

  @Test
  void listTemplateVersions_deniedWithoutViewerProperty() throws Exception {
    TemplateAdaptor adaptor = new TemplateAdaptor(asm, contentWs, null, null, () -> false);
    adaptor.setVersionStore(store);
    adaptor.setUserRolesSupplier(() -> List.of("Editors"));
    adaptor.setRoleViewerChecker(role -> false);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.listTemplateVersions(null, "perc.page", 0, 50));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void listTemplateVersions_adminAllowedWithoutRoles() throws Exception {
    PSAssemblyTemplate template = mockTemplate("perc.page");
    when(asm.findTemplateByName("perc.page")).thenReturn(template);
    when(store.listVersions(eq(42L), anyInt(), anyInt())).thenReturn(List.of());
    when(store.countVersions(42L)).thenReturn(0L);
    TemplateAdaptor adaptor = adminAdaptor();
    adaptor.setUserRolesSupplier(List::of);

    TemplateVersionList page = adaptor.listTemplateVersions(null, "perc.page", 0, 50);

    assertTrue(page.getVersions().isEmpty());
  }

  @Test
  void listTemplateVersions_missingTemplateIs404() throws Exception {
    when(asm.findTemplateByName("missing"))
        .thenThrow(
            new PSAssemblyException(AssemblyErrorCodes.TEMPLATE_MISSING.numericCode(), "missing"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> viewerAdaptor().listTemplateVersions(null, "missing", 0, 50));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void getTemplateVersion_returnsDetailWithDesignXml() throws Exception {
    PSAssemblyTemplate template = mockTemplate("perc.page");
    when(asm.findTemplateByName("perc.page")).thenReturn(template);
    when(store.findVersion(42L, 2)).thenReturn(Optional.of(snapshot(42L, 2, "B")));

    TemplateVersionDetail detail = viewerAdaptor().getTemplateVersion(null, "perc.page", 2);

    assertNotNull(detail);
    assertEquals(2, detail.getRevision());
    assertEquals("<assembly-template/>", detail.getDesignXml());
  }

  @Test
  void getTemplateVersion_missingTemplateReturnsNull() throws Exception {
    when(asm.findTemplateByName("missing"))
        .thenThrow(
            new PSAssemblyException(AssemblyErrorCodes.TEMPLATE_MISSING.numericCode(), "missing"));

    assertNull(viewerAdaptor().getTemplateVersion(null, "missing", 1));
  }

  @Test
  void getTemplateVersion_missingRevisionReturnsNull() throws Exception {
    PSAssemblyTemplate template = mockTemplate("perc.page");
    when(asm.findTemplateByName("perc.page")).thenReturn(template);
    when(store.findVersion(42L, 9)).thenReturn(Optional.empty());

    assertNull(viewerAdaptor().getTemplateVersion(null, "perc.page", 9));
  }

  @Test
  void compareTemplateVersions_returnsNotes() throws Exception {
    PSAssemblyTemplate template = mockTemplate("perc.page");
    when(asm.findTemplateByName("perc.page")).thenReturn(template);
    when(store.compare(42L, 1, 2)).thenReturn(List.of("label: 'A' -> 'B'"));

    TemplateVersionCompare compared =
        viewerAdaptor().compareTemplateVersions(null, "perc.page", 1, 2);

    assertEquals(42L, compared.getTemplateId());
    assertEquals(List.of("label: 'A' -> 'B'"), compared.getNotes());
  }

  @Test
  void compareTemplateVersions_missingTemplateIs404() throws Exception {
    when(asm.findTemplateByName("missing"))
        .thenThrow(
            new PSAssemblyException(AssemblyErrorCodes.TEMPLATE_MISSING.numericCode(), "missing"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> viewerAdaptor().compareTemplateVersions(null, "missing", 1, 2));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void compareTemplateVersions_missingRevisionIs404() throws Exception {
    PSAssemblyTemplate template = mockTemplate("perc.page");
    when(asm.findTemplateByName("perc.page")).thenReturn(template);
    when(store.compare(anyLong(), anyInt(), anyInt()))
        .thenThrow(new NoSuchElementException("not stored"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> viewerAdaptor().compareTemplateVersions(null, "perc.page", 1, 9));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void restoreTemplateVersion_appliesStoredXmlAndSavesAsNewRevision() throws Exception {
    initDesignSession();
    stubHeldLock("perc.page");
    PSAssemblyTemplate template = mockTemplate("perc.page");
    when(asm.findTemplateByName("perc.page")).thenReturn(template);
    when(store.findVersion(42L, 1)).thenReturn(Optional.of(snapshot(42L, 1, "A")));

    TemplateDetail out = adminAdaptor().restoreTemplateVersion(null, "perc.page", 1);

    verify(asm).saveTemplate(template);
    assertNotNull(out);
    assertEquals("perc.page", out.getName());
  }

  @Test
  void restoreTemplateVersion_preservesLivePersistenceVersions() throws Exception {
    initDesignSession();
    stubHeldLock("perc.page");
    PSAssemblyTemplate template = mockTemplate("perc.page");
    when(template.getVersion()).thenReturn(5);
    PSTemplateBinding binding = mock(PSTemplateBinding.class);
    when(binding.getId()).thenReturn(11L);
    when(binding.getVersion()).thenReturn(3);
    when(template.getBindings()).thenReturn(new ArrayList<>(List.of(binding)));
    when(asm.findTemplateByName("perc.page")).thenReturn(template);
    when(store.findVersion(42L, 1)).thenReturn(Optional.of(snapshot(42L, 1, "A")));

    adminAdaptor().restoreTemplateVersion(null, "perc.page", 1);

    // fromXML nulls @Version on mocks is a no-op, but the adaptor must still re-apply the live
    // persistence versions so merge updates the existing rows instead of inserting.
    verify(template).setVersion(5);
    verify(binding).setVersion(3);
    verify(asm).saveTemplate(template);
  }

  @Test
  void restoreTemplateVersion_withoutHeldLockIs409() throws Exception {
    initDesignSession();
    PSObjectSummary unlocked = new PSObjectSummary(guid, "perc.page");
    when(systemDesign.isLocked(anyList(), eq("Admin"))).thenReturn(List.of(unlocked));
    PSAssemblyTemplate template = mockTemplate("perc.page");
    when(asm.findTemplateByName("perc.page")).thenReturn(template);
    when(store.findVersion(42L, 1)).thenReturn(Optional.of(snapshot(42L, 1, "A")));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adminAdaptor().restoreTemplateVersion(null, "perc.page", 1));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  void restoreTemplateVersion_reloadsByGuidAfterRename() throws Exception {
    initDesignSession();
    stubHeldLock("new.name");
    PSAssemblyTemplate live = mockTemplate("new.name");
    when(asm.findTemplateByName("new.name")).thenReturn(live);
    when(store.findVersion(42L, 1)).thenReturn(Optional.of(snapshot(42L, 1, "Old")));
    // Stored XML predates a rename: the reload must use the preserved GUID, not the stale
    // request name, or a successful restore would report 404/500.
    PSAssemblyTemplate reloaded = mockTemplate("old.name");
    when(asm.loadTemplate(eq(guid), eq(true))).thenReturn(reloaded);

    TemplateDetail out = adminAdaptor().restoreTemplateVersion(null, "new.name", 1);

    verify(asm).loadTemplate(eq(guid), eq(true));
    assertEquals("old.name", out.getName());
  }

  @Test
  void restoreTemplateVersion_nonAdminIs403() {
    TemplateAdaptor adaptor = new TemplateAdaptor(asm, contentWs, null, null, () -> false);
    adaptor.setVersionStore(store);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.restoreTemplateVersion(null, "perc.page", 1));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void restoreTemplateVersion_missingRevisionIs404() throws Exception {
    initDesignSession();
    stubHeldLock("perc.page");
    PSAssemblyTemplate template = mockTemplate("perc.page");
    when(asm.findTemplateByName("perc.page")).thenReturn(template);
    when(store.findVersion(42L, 9)).thenReturn(Optional.empty());

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adminAdaptor().restoreTemplateVersion(null, "perc.page", 9));
    assertEquals(404, ex.getResponse().getStatus());
  }
}
