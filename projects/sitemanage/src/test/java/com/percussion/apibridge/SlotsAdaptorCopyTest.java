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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.slots.SlotDetail;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSTemplateSlot;
import com.percussion.services.assembly.IPSTemplateSlot.SlotType;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.assembly.IPSAssemblyDesignWs;
import com.percussion.webservices.system.IPSSystemDesignWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * #8402 slot copy: Admin POST copy persists a new slot carrying source finder, relationship,
 * slot type, arguments, and associations. Duplicate name is 409; missing source is null (404 at
 * the resource).
 */
@Tag("UnitTest")
class SlotsAdaptorCopyTest {

  private static final String FINDER =
      "Java/global/percussion/slotcontentfinder/sys_RelationshipContentFinder";

  private IPSAssemblyDesignWs designWs;
  private IPSSystemDesignWs systemDesign;
  private SlotsAdaptor adaptor;
  private IPSGuid guid;
  private IPSGuid copyGuid;

  @BeforeEach
  void setUp() {
    com.percussion.utils.request.PSRequestInfo.resetRequestInfo();
    com.percussion.utils.request.PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    com.percussion.utils.request.PSRequestInfo.setRequestInfo(
        com.percussion.utils.request.PSRequestInfo.KEY_JSESSIONID, "test-session");
    com.percussion.utils.request.PSRequestInfo.setRequestInfo(
        com.percussion.utils.request.PSRequestInfo.KEY_USER, "Admin");
    designWs = mock(IPSAssemblyDesignWs.class);
    systemDesign = mock(IPSSystemDesignWs.class);
    adaptor = new SlotsAdaptor(designWs, () -> true, mock(IPSAssemblyService.class), systemDesign);
    guid = new PSGuid(PSTypeEnum.SLOT, 42L);
    copyGuid = new PSGuid(PSTypeEnum.SLOT, 43L);
    when(designWs.findSlots(any(), isNull())).thenReturn(Collections.emptyList());
  }

  @AfterEach
  void tearDown() {
    com.percussion.utils.request.PSRequestInfo.resetRequestInfo();
  }

  @Test
  void copy_carriesSourceFieldsAndPersists() throws Exception {
    IPSTemplateSlot source = stubSlot("rffList", guid);
    IPSTemplateSlot copy = stubSlot("rffListCopy", copyGuid);
    stubFindAndLoad("rffList", source);
    // First findSlots("rffListCopy") is the uniqueness check (empty); the reload finds it.
    IPSCatalogSummary copySum = mock(IPSCatalogSummary.class);
    when(copySum.getGUID()).thenReturn(copyGuid);
    when(copySum.getName()).thenReturn("rffListCopy");
    when(copySum.getLabel()).thenReturn("rffListCopy");
    when(designWs.findSlots(eq("rffListCopy"), isNull()))
        .thenReturn(Collections.emptyList(), List.of(copySum));
    when(designWs.loadSlots(eq(List.of(copyGuid)), eq(false), eq(false), any(), any()))
        .thenReturn(List.of(copy));
    when(designWs.createSlots(eq(List.of("rffListCopy")), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(copy));
    when(source.getSlottypeEnum()).thenReturn(SlotType.INLINE);
    when(source.getFinderName()).thenReturn(FINDER);
    when(source.getRelationshipName()).thenReturn("ActiveAssembly");
    when(source.getFinderArguments()).thenReturn(Map.of("template", "rffSnTitle"));
    when(source.getDescription()).thenReturn("List slot");

    SlotDetail out = adaptor.copySlot(null, "rffList", "rffListCopy");

    assertEquals("rffListCopy", out.getName());
    verify(copy).setSlottype(SlotType.INLINE);
    verify(copy).setFinderName(FINDER);
    verify(copy).setRelationshipName("ActiveAssembly");
    @SuppressWarnings("unchecked")
    ArgumentCaptor<Map<String, String>> argsCap = ArgumentCaptor.forClass(Map.class);
    verify(copy).setFinderArguments(argsCap.capture());
    assertEquals("rffSnTitle", argsCap.getValue().get("template"));
    verify(copy).setSystemSlot(false);
    verify(designWs)
        .saveSlots(eq(List.of(copy)), eq(true), eq("test-session"), eq("Admin"));
  }

  @Test
  void copy_reloadFailureAfterSave_returnsInHandCopy() throws Exception {
    IPSTemplateSlot source = stubSlot("rffList", guid);
    IPSTemplateSlot copy = stubSlot("rffListCopy", copyGuid);
    stubFindAndLoad("rffList", source);
    // Uniqueness find -> empty; reload find -> design WS error after the copy saved.
    when(designWs.findSlots(eq("rffListCopy"), isNull()))
        .thenReturn(Collections.emptyList())
        .thenThrow(new IllegalStateException("reload boom"));
    when(designWs.createSlots(eq(List.of("rffListCopy")), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(copy));

    SlotDetail out = adaptor.copySlot(null, "rffList", "rffListCopy");

    org.junit.jupiter.api.Assertions.assertNotNull(out);
    assertEquals("rffListCopy", out.getName());
    verify(designWs).saveSlots(eq(List.of(copy)), eq(true), eq("test-session"), eq("Admin"));
  }

  @Test
  void copy_wildcardSource_is400() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.copySlot(null, "rff*", "copy1"));
    assertTrue(ex.getMessage().contains("wildcards"), ex.getMessage());
    verify(designWs, never()).createSlots(anyList(), any(), any());
  }

  @Test
  void copy_duplicateName_is409BeforeCreate() throws Exception {
    IPSTemplateSlot source = stubSlot("rffList", guid);
    stubFindAndLoad("rffList", source);
    IPSCatalogSummary existing = mock(IPSCatalogSummary.class);
    when(existing.getName()).thenReturn("taken");
    when(designWs.findSlots(eq("taken"), isNull())).thenReturn(List.of(existing));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.copySlot(null, "rffList", "taken"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).createSlots(anyList(), any(), any());
  }

  @Test
  void copy_missingSource_returnsNull() throws Exception {
    // findSlots stub returns empty for every name (setUp) -> source resolves to null.
    assertNull(adaptor.copySlot(null, "missing", "newCopy"));
    verify(designWs, never()).createSlots(anyList(), any(), any());
  }

  @Test
  void copy_invalidName_is400() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.copySlot(null, "rffList", "has space"));
    assertTrue(ex.getMessage().contains("whitespace"), ex.getMessage());
    assertThrows(IllegalArgumentException.class, () -> adaptor.copySlot(null, "rffList", "  "));
    verify(designWs, never()).createSlots(anyList(), any(), any());
  }

  @Test
  void copy_nonAdmin_is403() {
    adaptor =
        new SlotsAdaptor(designWs, () -> false, mock(IPSAssemblyService.class), systemDesign);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.copySlot(null, "rffList", "copy1"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  private IPSTemplateSlot stubSlot(String name, IPSGuid slotGuid) {
    IPSTemplateSlot slot = mock(IPSTemplateSlot.class);
    when(slot.getName()).thenReturn(name);
    when(slot.getLabel()).thenReturn(name);
    when(slot.getGUID()).thenReturn(slotGuid);
    when(slot.isSystemSlot()).thenReturn(false);
    return slot;
  }

  private void stubFindAndLoad(String name, IPSTemplateSlot slot) throws Exception {
    IPSGuid slotGuid = slot.getGUID();
    IPSCatalogSummary sum = mock(IPSCatalogSummary.class);
    when(sum.getGUID()).thenReturn(slotGuid);
    when(sum.getName()).thenReturn(name);
    when(sum.getLabel()).thenReturn(name);
    when(designWs.findSlots(eq(name), isNull())).thenReturn(List.of(sum));
    when(designWs.loadSlots(eq(List.of(slotGuid)), eq(false), eq(false), any(), any()))
        .thenReturn(List.of(slot));
  }
}
