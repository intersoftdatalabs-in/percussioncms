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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.slots.SlotAssociationSummary;
import com.percussion.rest.slots.SlotDetail;
import com.percussion.services.assembly.IPSTemplateSlot;
import com.percussion.services.assembly.IPSTemplateSlot.SlotType;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.utils.types.PSPair;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.PSErrorsException;
import com.percussion.webservices.assembly.IPSAssemblyDesignWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Direct behavioral tests for the package-private helpers extracted from {@code updateSlot},
 * {@code createSlot}, {@code resolveSlot}, and {@code toDetail} (issue #8494 complexity
 * decomposition). Public-path behavior remains covered by the {@code SlotsAdaptor*Test} suites.
 */
@Tag("UnitTest")
class SlotsAdaptorExtractedHelpersTest {

  private IPSAssemblyDesignWs designWs;
  private SlotsAdaptor adaptor;
  private IPSGuid guid;

  @BeforeEach
  void setUp() {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_JSESSIONID, "test-session");
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "Admin");
    designWs = mock(IPSAssemblyDesignWs.class);
    adaptor = new SlotsAdaptor(designWs, () -> true);
    guid = new PSGuid(PSTypeEnum.SLOT, 42L);
  }

  @AfterEach
  void tearDown() {
    PSRequestInfo.resetRequestInfo();
  }

  // ---- updateSlot helpers ----

  @Test
  void reloadKeyAfterSave_renamedDiffers_returnsNewName() {
    assertEquals("newSlot", SlotsAdaptor.reloadKeyAfterSave("oldSlot", "newSlot", "oldSlot"));
  }

  @Test
  void reloadKeyAfterSave_sameIgnoringCaseOrBlank_returnsTrimmedKey() {
    assertEquals("rffList", SlotsAdaptor.reloadKeyAfterSave("rffList", "RFFLIST", "rffList"));
    assertEquals("rffList", SlotsAdaptor.reloadKeyAfterSave("rffList", "  ", "rffList"));
    assertEquals("rffList", SlotsAdaptor.reloadKeyAfterSave("rffList", null, "rffList"));
  }

  @Test
  void mapUpdateLoadFailure_designWrite_is409WithLockPrefix() {
    RuntimeException mapped =
        SlotsAdaptor.mapUpdateLoadFailure(
            new PSErrorResultsException(), true, "Could not save slot type", "rffList");

    WebApplicationException ex = assertThrows(WebApplicationException.class, () -> {
      throw mapped;
    });
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().startsWith("Could not save slot type"), ex.getMessage());
    assertTrue(ex.getMessage().contains("design lock required"), ex.getMessage());
  }

  @Test
  void mapUpdateLoadFailure_plainWrite_isIllegalStateWithCause() {
    PSErrorResultsException cause = new PSErrorResultsException();

    RuntimeException mapped =
        SlotsAdaptor.mapUpdateLoadFailure(cause, false, "prefix", "rffList");

    IllegalStateException ex = assertThrows(IllegalStateException.class, () -> {
      throw mapped;
    });
    assertEquals("Failed to update slot", ex.getMessage());
    assertSame(cause, ex.getCause());
  }

  @Test
  void mapUpdateSaveFailure_designLockFailure_is409WithLockPrefix() {
    PSErrorsException errors = new PSErrorsException();
    errors.addError(guid, new PSErrorException("slot is locked by another user"));

    RuntimeException mapped =
        SlotsAdaptor.mapUpdateSaveFailure(errors, true, "Could not save slot associations", "x");

    WebApplicationException ex = assertThrows(WebApplicationException.class, () -> {
      throw mapped;
    });
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("Could not save slot associations"), ex.getMessage());
  }

  @Test
  void mapUpdateSaveFailure_designNonLockFailure_isIllegalStateFailedToSave() {
    PSErrorsException errors = new PSErrorsException();
    errors.addError(guid, new PSErrorException("SAVE_FAILED boom"));

    RuntimeException mapped = SlotsAdaptor.mapUpdateSaveFailure(errors, true, "prefix", "x");

    IllegalStateException ex = assertThrows(IllegalStateException.class, () -> {
      throw mapped;
    });
    assertEquals("Failed to save slot", ex.getMessage());
    assertSame(errors, ex.getCause());
  }

  @Test
  void requireWriteAccess_plainWriteWithoutSession_isIllegalState() {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());

    IllegalStateException ex =
        assertThrows(IllegalStateException.class, () -> adaptor.requireWriteAccess(false));
    assertTrue(ex.getMessage().contains("session and user are required"), ex.getMessage());
  }

  @Test
  void requireWriteAccess_designWriteNonAdmin_is403() {
    SlotsAdaptor denied = new SlotsAdaptor(designWs, () -> false);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> denied.requireWriteAccess(true));
    assertEquals(403, ex.getResponse().getStatus());
  }

  // ---- createSlot helpers ----

  @Test
  void validatedCreateName_trimsValidNameAndRejectsInvalidNames() {
    SlotDetail body = new SlotDetail();
    body.setName("  mySlot  ");
    assertEquals("mySlot", SlotsAdaptor.validatedCreateName(body));

    assertThrows(IllegalArgumentException.class, () -> SlotsAdaptor.validatedCreateName(null));
    SlotDetail blank = new SlotDetail();
    blank.setName(" ");
    IllegalArgumentException blankEx =
        assertThrows(IllegalArgumentException.class, () -> SlotsAdaptor.validatedCreateName(blank));
    assertEquals("name is required", blankEx.getMessage());

    SlotDetail spaced = new SlotDetail();
    spaced.setName("has space");
    assertEquals(
        "name cannot contain whitespace",
        assertThrows(
                IllegalArgumentException.class, () -> SlotsAdaptor.validatedCreateName(spaced))
            .getMessage());

    SlotDetail wildcard = new SlotDetail();
    wildcard.setName("wild*card");
    assertEquals(
        "name must not contain wildcards",
        assertThrows(
                IllegalArgumentException.class, () -> SlotsAdaptor.validatedCreateName(wildcard))
            .getMessage());
  }

  @Test
  void requireCreatedSlot_emptyResultsThrowAndValidResultReturnsFirst() {
    assertThrows(IllegalStateException.class, () -> SlotsAdaptor.requireCreatedSlot(null));
    assertThrows(
        IllegalStateException.class, () -> SlotsAdaptor.requireCreatedSlot(Collections.emptyList()));
    List<IPSTemplateSlot> nullFirst = new ArrayList<>();
    nullFirst.add(null);
    assertThrows(IllegalStateException.class, () -> SlotsAdaptor.requireCreatedSlot(nullFirst));

    IPSTemplateSlot slot = mock(IPSTemplateSlot.class);
    assertSame(slot, SlotsAdaptor.requireCreatedSlot(List.of(slot)));
  }

  @Test
  void applyCreateSlotFields_blankLabelFallsBackToNameAndSkipsAbsentOptionals() {
    IPSTemplateSlot slot = mock(IPSTemplateSlot.class);
    SlotDetail body = new SlotDetail();
    body.setLabel("  ");

    SlotsAdaptor.applyCreateSlotFields(slot, body, "mySlot", null);

    verify(slot).setLabel("mySlot");
    verify(slot, never()).setDescription(any());
    verify(slot, never()).setSlottype(any());
  }

  @Test
  void applyCreateSlotFields_presentValuesAreTrimmedAndApplied() {
    IPSTemplateSlot slot = mock(IPSTemplateSlot.class);
    SlotDetail body = new SlotDetail();
    body.setLabel("  My Slot  ");
    body.setDescription("created via REST");

    SlotsAdaptor.applyCreateSlotFields(slot, body, "mySlot", SlotType.INLINE);

    verify(slot).setLabel("My Slot");
    verify(slot).setDescription("created via REST");
    verify(slot).setSlottype(SlotType.INLINE);
  }

  @Test
  void mapCreateGenericFailure_alreadyExistsIs409OtherIsIllegalState() {
    WebApplicationException conflict =
        assertThrows(
            WebApplicationException.class,
            () -> {
              throw SlotsAdaptor.mapCreateGenericFailure(
                  "mySlot", new RuntimeException("slot already exists"));
            });
    assertEquals(409, conflict.getResponse().getStatus());
    assertTrue(conflict.getMessage().contains("Slot already exists: mySlot"), conflict.getMessage());

    RuntimeException boom = new RuntimeException("boom");
    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class,
            () -> {
              throw SlotsAdaptor.mapCreateGenericFailure("mySlot", boom);
            });
    assertEquals("Failed to create slot", ex.getMessage());
    assertSame(boom, ex.getCause());
  }

  // ---- resolveSlot helpers ----

  @Test
  void isGuidLikeSlotId_numericAndCompositeAreGuidLikePlainNamesAreNot() {
    assertTrue(SlotsAdaptor.isGuidLikeSlotId("42"));
    assertTrue(SlotsAdaptor.isGuidLikeSlotId("101-2201"));
    assertTrue(SlotsAdaptor.isGuidLikeSlotId("101-2201-7"));
    assertFalse(SlotsAdaptor.isGuidLikeSlotId("rffList"));
    assertFalse(SlotsAdaptor.isGuidLikeSlotId("101-"));
  }

  @Test
  void loadFirstSlot_returnsFirstLoadedOrNullWhenLoadIsEmpty() throws Exception {
    IPSTemplateSlot slot = mock(IPSTemplateSlot.class);
    when(designWs.loadSlots(anyList(), eq(false), eq(false), any(), any()))
        .thenReturn(Collections.emptyList())
        .thenReturn(List.of(slot));

    assertNull(adaptor.loadFirstSlot(guid, false, "s", "u"));
    assertSame(slot, adaptor.loadFirstSlot(guid, false, "s", "u"));
  }

  @Test
  void resolveSlotByName_skipsNullSummariesAndContinuesPastEmptyLoad() throws Exception {
    IPSTemplateSlot slot = mock(IPSTemplateSlot.class);
    IPSCatalogSummary noGuid = mock(IPSCatalogSummary.class);
    when(noGuid.getGUID()).thenReturn(null);
    IPSCatalogSummary matchEmptyLoad = summary(guid, "rffList", "RFF List");
    IPSCatalogSummary matchLoaded = summary(guid, "other", "rfflist");
    when(designWs.loadSlots(anyList(), eq(false), eq(false), any(), any()))
        .thenReturn(Collections.emptyList())
        .thenReturn(List.of(slot));

    IPSTemplateSlot resolved =
        adaptor.resolveSlotByName(
            listOfNullable(matchEmptyLoad, noGuid, null, matchLoaded), "rffList", false, "s", "u");

    assertSame(slot, resolved);
  }

  @Test
  void loadSingleFallbackSlot_singleResultLoadsMultiOrGuidlessDoesNot() throws Exception {
    IPSTemplateSlot slot = mock(IPSTemplateSlot.class);
    IPSCatalogSummary only = summary(guid, "unrelated", "Unrelated");
    when(designWs.loadSlots(anyList(), eq(false), eq(false), any(), any()))
        .thenReturn(List.of(slot));

    assertSame(slot, adaptor.loadSingleFallbackSlot(List.of(only), false, "s", "u"));
    assertNull(adaptor.loadSingleFallbackSlot(List.of(only, only), false, "s", "u"));

    IPSCatalogSummary guidless = mock(IPSCatalogSummary.class);
    when(guidless.getGUID()).thenReturn(null);
    assertNull(adaptor.loadSingleFallbackSlot(List.of(guidless), false, "s", "u"));
  }

  // ---- toDetail helpers ----

  @Test
  void applySlotGuid_withoutGuidLeavesGuidUnset() {
    IPSTemplateSlot slot = mock(IPSTemplateSlot.class);
    when(slot.getGUID()).thenReturn(null);
    SlotDetail d = new SlotDetail();

    SlotsAdaptor.applySlotGuid(d, slot);

    assertNull(d.getGuid());
  }

  @Test
  void applyFinderArgumentsAndDefinitionMaps_copiesPresentMapsAndNullsEmptyArgs() {
    IPSTemplateSlot slot = mock(IPSTemplateSlot.class);
    Map<String, String> args = Map.of("k", "v");
    Map<String, Object> layout = Map.of("region", "main");
    when(slot.getFinderArguments()).thenReturn(args);
    when(slot.getSlotLayout()).thenReturn(layout);
    when(slot.getSlotStyles()).thenReturn(Collections.emptyMap());
    SlotDetail d = new SlotDetail();

    SlotsAdaptor.applyFinderArgumentsAndDefinitionMaps(d, slot);

    assertEquals(args, d.getFinderArguments());
    assertEquals(layout, d.getSlotLayout());
    assertNull(d.getSlotStyles());

    when(slot.getFinderArguments()).thenReturn(Collections.emptyMap());
    SlotDetail cleared = new SlotDetail();
    SlotsAdaptor.applyFinderArgumentsAndDefinitionMaps(cleared, slot);
    assertNull(cleared.getFinderArguments());
  }

  @Test
  void toAssociationSummaries_nullAssociationsReturnsEmptyWithoutCatalogLookups() {
    IPSTemplateSlot slot = mock(IPSTemplateSlot.class);
    when(slot.getSlotAssociations()).thenReturn(null);

    List<SlotAssociationSummary> out = adaptor.toAssociationSummaries(slot);

    assertTrue(out.isEmpty());
    verify(designWs, never()).findAssemblyTemplates(any(), any(), any(), any(), any(), any(), any());
  }

  @Test
  void toAssociationSummary_nullGuidSideLeavesThatSideUnset() {
    IPSTemplateSlot slot = mock(IPSTemplateSlot.class);
    when(slot.getName()).thenReturn("rffList");
    IPSGuid templateGuid = new PSGuid(PSTypeEnum.TEMPLATE, 77L);

    SlotAssociationSummary a =
        SlotsAdaptor.toAssociationSummary(
            slot,
            new PSPair<>(null, templateGuid),
            Collections.emptyMap(),
            Collections.emptyMap());

    assertNull(a.getContentTypeGuid());
    assertEquals(templateGuid.getUUID(), a.getTemplateGuid().getUuid());
  }

  private IPSCatalogSummary summary(IPSGuid summaryGuid, String name, String label) {
    IPSCatalogSummary sum = mock(IPSCatalogSummary.class);
    when(sum.getGUID()).thenReturn(summaryGuid);
    when(sum.getName()).thenReturn(name);
    when(sum.getLabel()).thenReturn(label);
    return sum;
  }

  @SafeVarargs
  private static <T> List<T> listOfNullable(T... items) {
    List<T> list = new ArrayList<>();
    Collections.addAll(list, items);
    return list;
  }
}
