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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.intsof.percussioncms.auditlog.codes.AssemblyErrorCodes;
import com.percussion.rest.templateversions.TemplateVersionComparison;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.assembly.data.PSTemplateBinding;
import com.percussion.services.assembly.data.PSTemplateSlot;
import com.percussion.services.assembly.data.PSTemplateVersion;
import com.percussion.services.assembly.impl.PSTemplateVersionStore;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.catalog.data.PSObjectSummary;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.locking.data.PSObjectLockSummary;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfoBase;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.system.IPSSystemDesignWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.HashMap;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

@Tag("UnitTest")
class TemplateVersionAdaptorTest {

  @BeforeEach
  void bindTestSessionUser() {
    PSRequestInfoBase.initRequestInfo(new HashMap<>());
    PSRequestInfoBase.setRequestInfo(PSRequestInfoBase.KEY_JSESSIONID, "test-session");
    PSRequestInfoBase.setRequestInfo(PSRequestInfoBase.KEY_USER, "test-user");
  }

  @AfterEach
  void resetSessionUser() {
    PSRequestInfoBase.resetRequestInfo();
  }

  @Test
  void adminCanListAndGet() throws Exception {
    PSTemplateVersionStore store = mock(PSTemplateVersionStore.class);
    PSTemplateVersion v1 = snapshot(7L, 1);
    PSTemplateVersion v2 = snapshot(7L, 2);
    when(store.listVersions(eq(7L))).thenReturn(List.of(v1, v2));
    when(store.findVersion(eq(7L), eq(2))).thenReturn(Optional.of(v2));

    TemplateVersionAdaptor adaptor = adminAdaptor(store);

    assertEquals(List.of(v1, v2), adaptor.listVersions(7L));
    assertSame(v2, adaptor.getVersion(7L, 2));
  }

  @Test
  void propertyHolderCanReadButCannotRestore() throws Exception {
    PSTemplateVersionStore store = mock(PSTemplateVersionStore.class);
    when(store.listVersions(anyLong())).thenReturn(List.of());
    IPSAssemblyService asmSvc = mock(IPSAssemblyService.class);

    TemplateVersionAdaptor adaptor =
        new TemplateVersionAdaptor(
            store,
            asmSvc,
            () -> List.of("Editor"),
            role -> "Editor".equals(role),
            () -> false,
            mock(IPSSystemDesignWs.class));

    assertNotNull(adaptor.listVersions(7L));
    assertThrows(SecurityException.class, () -> adaptor.restoreVersion(7L, 1));
    verify(asmSvc, never()).saveTemplate(any());
  }

  @Test
  void unauthorizedReadsThrowWithoutTouchingStore() throws Exception {
    PSTemplateVersionStore store = mock(PSTemplateVersionStore.class);
    TemplateVersionAdaptor adaptor =
        new TemplateVersionAdaptor(
            store,
            mock(IPSAssemblyService.class),
            () -> List.of("Author"),
            role -> false,
            () -> false,
            mock(IPSSystemDesignWs.class));

    assertThrows(SecurityException.class, () -> adaptor.listVersions(7L));
    assertThrows(SecurityException.class, () -> adaptor.getVersion(7L, 1));
    assertThrows(SecurityException.class, () -> adaptor.compareVersions(7L, 1, 2));
    assertThrows(SecurityException.class, () -> adaptor.restoreVersion(7L, 1));
    verify(store, never()).listVersions(anyLong());
    verify(store, never()).findVersion(anyLong(), eq(1));
  }

  @Test
  void getMissingReturnsNull() throws Exception {
    PSTemplateVersionStore store = mock(PSTemplateVersionStore.class);
    when(store.findVersion(eq(7L), eq(9))).thenReturn(Optional.empty());

    assertNull(adminAdaptor(store).getVersion(7L, 9));
  }

  @Test
  void compareReturnsFieldNotes() throws Exception {
    PSTemplateVersionStore store = mock(PSTemplateVersionStore.class);
    when(store.findVersion(eq(7L), eq(1))).thenReturn(Optional.of(snapshot(7L, 1, "Old label")));
    when(store.findVersion(eq(7L), eq(2))).thenReturn(Optional.of(snapshot(7L, 2, "New label")));

    TemplateVersionComparison comparison = adminAdaptor(store).compareVersions(7L, 1, 2);

    assertEquals(7L, comparison.getTemplateId());
    assertEquals(1, comparison.getFromRevision());
    assertEquals(2, comparison.getToRevision());
    assertTrue(comparison.getNotes().stream().anyMatch(n -> n.contains("label")));
  }

  @Test
  void compareMissingRevisionThrowsNotFound() throws Exception {
    PSTemplateVersionStore store = mock(PSTemplateVersionStore.class);
    when(store.findVersion(eq(7L), eq(1))).thenReturn(Optional.of(snapshot(7L, 1)));
    when(store.findVersion(eq(7L), eq(9))).thenReturn(Optional.empty());

    assertThrows(NoSuchElementException.class, () -> adminAdaptor(store).compareVersions(7L, 1, 9));
  }

  @Test
  void restoreWritesNewRevisionFromStoredXml() throws Exception {
    PSAssemblyTemplate live = template(7L, "page-template");
    live.setVersion(6);
    PSTemplateBinding liveBinding = new PSTemplateBinding(1, "$sys.var", "'value'");
    liveBinding.setBindingId(5001L);
    liveBinding.setVersion(9);
    live.setBindings(List.of(liveBinding));
    String designXml = live.toXML();
    PSTemplateVersion stored = snapshotWithXml(7L, 2, designXml);

    PSTemplateVersionStore store = mock(PSTemplateVersionStore.class);
    when(store.findVersion(eq(7L), eq(2))).thenReturn(Optional.of(stored));
    PSTemplateVersion created = snapshotWithXml(7L, 7, designXml);
    PSTemplateVersion preSaveHead = snapshotWithXml(7L, 6, designXml);
    // Pre-save head, then the advanced head after the save; the result is content-matched,
    // not head-matched.
    when(store.latestVersion(eq(7L)))
        .thenReturn(Optional.of(preSaveHead), Optional.of(created));
    when(store.listVersions(eq(7L))).thenReturn(List.of(stored, preSaveHead, created));
    IPSAssemblyService asmSvc = mock(IPSAssemblyService.class);
    when(asmSvc.loadTemplate(any(IPSGuid.class), eq(true))).thenReturn(live);

    PSTemplateVersion out = adminAdaptor(store, asmSvc).restoreVersion(7L, 2);

    assertSame(created, out);
    ArgumentCaptor<PSAssemblyTemplate> captor = ArgumentCaptor.forClass(PSAssemblyTemplate.class);
    verify(asmSvc).saveTemplate(captor.capture());
    PSAssemblyTemplate rebuilt = captor.getValue();
    assertEquals(live.getGUID(), rebuilt.getGUID());
    assertEquals(Integer.valueOf(6), rebuilt.getVersion());
    assertEquals("page-template", rebuilt.getName());
    // Stored bindings carry ids but no optimistic-lock versions: the adaptor reconciles the
    // live versions so merge updates instead of duplicate-inserting.
    assertEquals(1, rebuilt.getBindings().size());
    assertEquals(5001L, rebuilt.getBindings().get(0).getBindingId());
    assertEquals(Integer.valueOf(9), rebuilt.getBindings().get(0).getVersion());
  }

  @Test
  void sameDefinitionIgnoresSlotIdOrder() {
    String before =
        "<assembly-template><template-slot-ids><template-slot-id>1</template-slot-id>"
            + "<template-slot-id>2</template-slot-id></template-slot-ids><label>A</label></assembly-template>";
    String reordered =
        "<assembly-template><template-slot-ids><template-slot-id>2</template-slot-id>"
            + "<template-slot-id>1</template-slot-id></template-slot-ids><label>A</label></assembly-template>";
    String differentIds =
        "<assembly-template><template-slot-ids><template-slot-id>1</template-slot-id>"
            + "<template-slot-id>3</template-slot-id></template-slot-ids><label>A</label></assembly-template>";
    String differentBody =
        "<assembly-template><template-slot-ids><template-slot-id>1</template-slot-id>"
            + "<template-slot-id>2</template-slot-id></template-slot-ids><label>B</label></assembly-template>";

    assertTrue(TemplateVersionAdaptor.sameDefinition(before, before));
    assertTrue(TemplateVersionAdaptor.sameDefinition(before, reordered));
    assertFalse(TemplateVersionAdaptor.sameDefinition(before, differentIds));
    assertFalse(TemplateVersionAdaptor.sameDefinition(before, differentBody));
    assertFalse(TemplateVersionAdaptor.sameDefinition(before, null));
    assertFalse(TemplateVersionAdaptor.sameDefinition(null, before));
  }

  @Test
  void restoreReportsFailureWhenNewRevisionNotRecorded() throws Exception {
    PSTemplateVersion stored = snapshotWithXml(7L, 2, template(7L, "page-template").toXML());
    PSTemplateVersion head = snapshotWithXml(7L, 7, template(7L, "page-template").toXML());
    PSTemplateVersionStore store = mock(PSTemplateVersionStore.class);
    when(store.findVersion(eq(7L), eq(2))).thenReturn(Optional.of(stored));
    // Best-effort recording failed: no row newer than the pre-save head.
    when(store.latestVersion(eq(7L))).thenReturn(Optional.of(head));
    when(store.listVersions(eq(7L))).thenReturn(List.of(stored, head));
    IPSAssemblyService asmSvc = mock(IPSAssemblyService.class);
    when(asmSvc.loadTemplate(any(IPSGuid.class), eq(true))).thenReturn(template(7L, "t"));

    assertThrows(
        IllegalStateException.class, () -> adminAdaptor(store, asmSvc).restoreVersion(7L, 2));
  }

  @Test
  void restoreLockedByOtherUserIs409() throws Exception {
    PSTemplateVersion stored = snapshotWithXml(7L, 2, template(7L, "page-template").toXML());
    PSTemplateVersionStore store = mock(PSTemplateVersionStore.class);
    when(store.findVersion(eq(7L), eq(2))).thenReturn(Optional.of(stored));
    IPSAssemblyService asmSvc = mock(IPSAssemblyService.class);
    when(asmSvc.loadTemplate(any(IPSGuid.class), eq(true))).thenReturn(template(7L, "t"));
    IPSSystemDesignWs systemDesign = mock(IPSSystemDesignWs.class);
    PSObjectSummary summary = new PSObjectSummary();
    summary.setLocked(new PSObjectLockSummary("other-session", "other-user", 30));
    when(systemDesign.isLocked(anyList(), eq("test-user"))).thenReturn(List.of(summary));
    TemplateVersionAdaptor adaptor =
        new TemplateVersionAdaptor(
            store, asmSvc, () -> List.of("Admin"), role -> false, () -> true, systemDesign);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.restoreVersion(7L, 2));
    assertEquals(409, ex.getResponse().getStatus());
    verify(asmSvc, never()).saveTemplate(any());
  }

  @Test
  void restoreWithoutLockIs409() throws Exception {
    PSTemplateVersion stored = snapshotWithXml(7L, 2, template(7L, "page-template").toXML());
    PSTemplateVersionStore store = mock(PSTemplateVersionStore.class);
    when(store.findVersion(eq(7L), eq(2))).thenReturn(Optional.of(stored));
    IPSAssemblyService asmSvc = mock(IPSAssemblyService.class);
    when(asmSvc.loadTemplate(any(IPSGuid.class), eq(true))).thenReturn(template(7L, "t"));
    IPSSystemDesignWs systemDesign = mock(IPSSystemDesignWs.class);
    when(systemDesign.isLocked(anyList(), eq("test-user")))
        .thenReturn(List.of(new PSObjectSummary()));
    TemplateVersionAdaptor adaptor =
        new TemplateVersionAdaptor(
            store, asmSvc, () -> List.of("Admin"), role -> false, () -> true, systemDesign);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.restoreVersion(7L, 2));
    assertEquals(409, ex.getResponse().getStatus());
    verify(asmSvc, never()).saveTemplate(any());
  }

  @Test
  void restoreWithoutSessionUserIs403() throws Exception {
    PSRequestInfoBase.resetRequestInfo();
    try {
      PSTemplateVersionStore store = mock(PSTemplateVersionStore.class);
      TemplateVersionAdaptor adaptor = adminAdaptor(store);

      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class, () -> adaptor.restoreVersion(7L, 1));
      assertEquals(403, ex.getResponse().getStatus());
      verify(store, never()).findVersion(anyLong(), eq(1));
    } finally {
      bindTestSessionUser();
    }
  }

  @Test
  void restoreRejectsDanglingSlotReference() throws Exception {
    PSAssemblyTemplate withSlot = template(7L, "page-template");
    withSlot.setTemplateSlotIds(List.of(999L));
    PSTemplateVersion stored = snapshotWithXml(7L, 2, withSlot.toXML());
    PSTemplateVersionStore store = mock(PSTemplateVersionStore.class);
    when(store.findVersion(eq(7L), eq(2))).thenReturn(Optional.of(stored));
    IPSAssemblyService asmSvc = mock(IPSAssemblyService.class);
    when(asmSvc.loadTemplate(any(IPSGuid.class), eq(true))).thenReturn(template(7L, "t"));
    when(asmSvc.loadSlot(any(IPSGuid.class)))
        .thenThrow(new PSAssemblyException(AssemblyErrorCodes.UNKNOWN_ERROR.numericCode(), "gone"));

    assertThrows(
        IllegalArgumentException.class, () -> adminAdaptor(store, asmSvc).restoreVersion(7L, 2));
    verify(asmSvc, never()).saveTemplate(any());
  }

  @Test
  void reconcileChildVersionsPreservesInitializedSlotVersions() throws Exception {
    PSAssemblyTemplate live = template(7L, "page-template");
    live.addSlot(slot(9001L, 3));

    PSAssemblyTemplate rebuilt = template(7L, "page-template");
    // Simulates a slot attached by the XML loader with its live version already initialized:
    // reconciliation must not re-initialize (throws IllegalStateException) and must keep it.
    PSTemplateSlot loaded = slot(9001L, 3);
    rebuilt.addSlot(loaded);
    // A GUID-only placeholder with no version gets the live version filled in.
    PSTemplateSlot placeholder = new PSTemplateSlot();
    placeholder.setGUID(new PSGuid(PSTypeEnum.SLOT, 9002L));
    placeholder.setName("slot-9002");
    rebuilt.addSlot(placeholder);
    PSAssemblyTemplate liveWithBoth = template(7L, "page-template");
    liveWithBoth.addSlot(slot(9001L, 3));
    liveWithBoth.addSlot(slot(9002L, 5));

    TemplateVersionAdaptor.reconcileChildVersions(liveWithBoth, rebuilt);

    assertEquals(Integer.valueOf(3), loaded.getVersion());
    assertEquals(Integer.valueOf(5), placeholder.getVersion());
  }

  @Test
  void reconcileChildVersionsCopiesLiveBindingVersions() throws Exception {
    PSAssemblyTemplate live = template(7L, "page-template");
    PSTemplateBinding liveBinding = new PSTemplateBinding(1, "$sys.var", "'value'");
    liveBinding.setBindingId(5001L);
    liveBinding.setVersion(9);
    live.setBindings(List.of(liveBinding));

    PSAssemblyTemplate rebuilt = template(7L, "page-template");
    PSTemplateBinding kept = new PSTemplateBinding(1, "$sys.var", "'changed'");
    kept.setBindingId(5001L);
    PSTemplateBinding added = new PSTemplateBinding(2, "$sys.other", "'new'");
    added.setBindingId(5002L);
    rebuilt.setBindings(List.of(kept, added));

    TemplateVersionAdaptor.reconcileChildVersions(live, rebuilt);

    assertEquals(Integer.valueOf(9), kept.getVersion());
    assertNull(added.getVersion());
  }

  @Test
  void restoreMissingRevisionThrowsNotFound() throws Exception {
    PSTemplateVersionStore store = mock(PSTemplateVersionStore.class);
    when(store.findVersion(eq(7L), eq(9))).thenReturn(Optional.empty());

    assertThrows(
        NoSuchElementException.class, () -> adminAdaptor(store).restoreVersion(7L, 9));
  }

  @Test
  void restoreMissingTemplateThrowsNotFound() throws Exception {
    PSTemplateVersionStore store = mock(PSTemplateVersionStore.class);
    when(store.findVersion(eq(7L), eq(2))).thenReturn(Optional.of(snapshot(7L, 2)));
    IPSAssemblyService asmSvc = mock(IPSAssemblyService.class);
    when(asmSvc.loadTemplate(any(IPSGuid.class), anyBoolean()))
        .thenThrow(new PSAssemblyException(0, "gone"));

    assertThrows(
        NoSuchElementException.class, () -> adminAdaptor(store, asmSvc).restoreVersion(7L, 2));
    verify(asmSvc, never()).saveTemplate(any());
  }

  @Test
  void restoreUnparseableXmlIsBadRequest() throws Exception {
    PSTemplateVersion bad = snapshotWithXml(7L, 2, "<not-a-template");
    PSTemplateVersionStore store = mock(PSTemplateVersionStore.class);
    when(store.findVersion(eq(7L), eq(2))).thenReturn(Optional.of(bad));
    IPSAssemblyService asmSvc = mock(IPSAssemblyService.class);
    when(asmSvc.loadTemplate(any(IPSGuid.class), eq(true))).thenReturn(template(7L, "t"));

    assertThrows(
        IllegalArgumentException.class, () -> adminAdaptor(store, asmSvc).restoreVersion(7L, 2));
    verify(asmSvc, never()).saveTemplate(any());
  }

  @Test
  void validationRejectsBadIds() throws Exception {
    TemplateVersionAdaptor adaptor = adminAdaptor(mock(PSTemplateVersionStore.class));

    assertThrows(IllegalArgumentException.class, () -> adaptor.listVersions(0L));
    assertThrows(IllegalArgumentException.class, () -> adaptor.getVersion(7L, 0));
    assertThrows(IllegalArgumentException.class, () -> adaptor.compareVersions(7L, 0, 1));
    assertThrows(IllegalArgumentException.class, () -> adaptor.restoreVersion(-3L, 1));
  }

  private static TemplateVersionAdaptor adminAdaptor(PSTemplateVersionStore store)
      throws PSErrorResultsException {
    return adminAdaptor(store, mock(IPSAssemblyService.class));
  }

  private static TemplateVersionAdaptor adminAdaptor(
      PSTemplateVersionStore store, IPSAssemblyService asmSvc) throws PSErrorResultsException {
    IPSSystemDesignWs systemDesign = mock(IPSSystemDesignWs.class);
    PSObjectSummary summary = new PSObjectSummary();
    summary.setLocked(new PSObjectLockSummary("test-session", "test-user", 30));
    when(systemDesign.isLocked(anyList(), eq("test-user"))).thenReturn(List.of(summary));
    return new TemplateVersionAdaptor(
        store, asmSvc, () -> List.of("Admin"), role -> false, () -> true, systemDesign);
  }

  private static PSTemplateVersion snapshot(long templateId, int revision) {
    return snapshot(templateId, revision, "label");
  }

  private static PSTemplateVersion snapshot(long templateId, int revision, String label) {
    return new PSTemplateVersion(
        templateId,
        "template-" + templateId,
        revision,
        "admin",
        "2026-12-02T00:00:00Z",
        "<assembly-template/>",
        label,
        "sys_Assembler",
        "HTML",
        1,
        0,
        10);
  }

  private static PSTemplateVersion snapshotWithXml(long templateId, int revision, String xml) {
    return new PSTemplateVersion(
        templateId,
        "template-" + templateId,
        revision,
        "admin",
        "2026-12-02T00:00:00Z",
        xml,
        "label",
        "sys_Assembler",
        "HTML",
        1,
        0,
        10);
  }

  private static PSTemplateSlot slot(long id, int version) {
    PSTemplateSlot slot = new PSTemplateSlot();
    slot.setGUID(new PSGuid(PSTypeEnum.SLOT, id));
    slot.setName("slot-" + id);
    slot.setVersion(version);
    return slot;
  }

  private static PSAssemblyTemplate template(long id, String name) {
    PSAssemblyTemplate template = new PSAssemblyTemplate();
    template.setGUID(new PSGuid(PSTypeEnum.TEMPLATE, id));
    template.setName(name);
    template.setAssembler("velocity");
    return template;
  }
}
