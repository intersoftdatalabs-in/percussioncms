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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSAction;
import com.percussion.rest.Guid;
import com.percussion.rest.actions.ActionMenu;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.PSLockErrorException;
import com.percussion.webservices.ui.IPSUiDesignWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * {@link ActionMenuAdaptor#loadActions} bulk-loads persisted menus by action GUID in one
 * unlocked design load: request order is preserved, duplicates are de-duplicated, empty input
 * loads nothing, invalid/wrong-type GUIDs are rejected before any design call, a missing user
 * is 403, an unloadable GUID is a generic 404, and a design lock failure is 409.
 */
@Tag("UnitTest")
class ActionMenuAdaptorLoadActionsTest {

  private IPSUiDesignWs designWs;
  private ActionMenuAdaptor adaptor;

  @BeforeEach
  void setUp() throws Exception {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_JSESSIONID, "test-session");
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "Admin");
    designWs = mock(IPSUiDesignWs.class);
    adaptor = new ActionMenuAdaptor(designWs, () -> true);
  }

  @AfterEach
  void tearDown() {
    ActionMenuAdaptor.clearRequestHibernateIndex();
    PSRequestInfo.resetRequestInfo();
  }

  private static PSAction stubAction(String name, int id) {
    PSAction action = new PSAction(name, name);
    action.setGUID(new PSGuid(PSTypeEnum.ACTION, id));
    return action;
  }

  private static Guid wireGuid(String stringValue) {
    Guid guid = new Guid();
    guid.setStringValue(stringValue);
    return guid;
  }

  private static List<Integer> uuidsOf(List<IPSGuid> guids) {
    List<Integer> uuids = new ArrayList<>(guids.size());
    for (IPSGuid guid : guids) {
      uuids.add(guid.getUUID());
    }
    return uuids;
  }

  @Test
  void load_found_ReturnsDtosInRequestOrderViaOneUnlockedCall() throws Exception {
    PSAction edit = stubAction("Edit", 42);
    PSAction copy = stubAction("Copy", 43);
    // Design WS contract is request order; returning reversed proves the adaptor reorders.
    when(designWs.loadActions(anyList(), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(copy, edit));

    List<ActionMenu> out =
        adaptor.loadActions(List.of(wireGuid("0-107-42"), wireGuid("0-107-43")));

    assertEquals(2, out.size());
    assertEquals("Edit", out.get(0).getName());
    assertEquals("Copy", out.get(1).getName());
    assertTrue(out.get(0).getGuid().getStringValue().endsWith("-107-42"));
    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<IPSGuid>> captor = ArgumentCaptor.forClass(List.class);
    verify(designWs).loadActions(captor.capture(), eq(false), eq(false), eq("test-session"), eq("Admin"));
    assertEquals(List.of(42, 43), uuidsOf(captor.getValue()));
  }

  @Test
  void load_duplicates_AreDedupedFirstSeenOrder() throws Exception {
    when(designWs.loadActions(anyList(), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(stubAction("Edit", 42), stubAction("Copy", 43)));

    List<ActionMenu> out =
        adaptor.loadActions(
            List.of(wireGuid("0-107-42"), wireGuid("0-107-42"), wireGuid("0-107-43")));

    assertEquals(2, out.size());
    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<IPSGuid>> captor = ArgumentCaptor.forClass(List.class);
    verify(designWs).loadActions(captor.capture(), eq(false), eq(false), any(), any());
    assertEquals(List.of(42, 43), uuidsOf(captor.getValue()));
  }

  @Test
  void load_numericIdStringAndUuidFallback_BothResolve() throws Exception {
    when(designWs.loadActions(anyList(), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(stubAction("Edit", 42), stubAction("Copy", 43)));

    Guid byUuid = new Guid();
    byUuid.setUuid(43);
    byUuid.setType((short) PSTypeEnum.ACTION.getOrdinal());

    List<ActionMenu> out = adaptor.loadActions(List.of(wireGuid("42"), byUuid));

    assertEquals(List.of("Edit", "Copy"), out.stream().map(ActionMenu::getName).toList());
  }

  @Test
  void load_nullAndEmpty_ReturnEmptyWithoutDesignCall() throws Exception {
    assertTrue(adaptor.loadActions(null).isEmpty());
    assertTrue(adaptor.loadActions(List.of()).isEmpty());
    verify(designWs, never()).loadActions(anyList(), anyBoolean(), anyBoolean(), any(), any());
  }

  @Test
  void load_emptyWithoutUser_ReturnEmptyNot403() throws Exception {
    // No data is disclosed for empty input, so the empty short-circuit precedes the user gate.
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    assertTrue(adaptor.loadActions(List.of()).isEmpty());
  }

  @Test
  void load_missingGuid_ReturnsGeneric404() throws Exception {
    when(designWs.loadActions(anyList(), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(stubAction("Edit", 42)));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.loadActions(List.of(wireGuid("0-107-42"), wireGuid("0-107-999"))));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Action menu not found", ex.getMessage());
  }

  @Test
  void load_emptyDesignResult_ReturnsGeneric404() throws Exception {
    when(designWs.loadActions(anyList(), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of());

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.loadActions(List.of(wireGuid("0-107-42"))));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void load_invalidGuids_ThrowBeforeDesignCall() throws Exception {
    assertThrows(IllegalArgumentException.class, () -> adaptor.loadActions(List.of(wireGuid("0-18-42"))));
    assertThrows(IllegalArgumentException.class, () -> adaptor.loadActions(List.of(wireGuid("not-a-guid"))));
    assertThrows(IllegalArgumentException.class, () -> adaptor.loadActions(List.of(new Guid())));

    List<Guid> withNullEntry = new ArrayList<>();
    withNullEntry.add(null);
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.loadActions(withNullEntry));
    assertEquals("guids must be action menu GUIDs", ex.getMessage());

    Guid wrongTypeFallback = new Guid();
    wrongTypeFallback.setUuid(42);
    wrongTypeFallback.setType((short) 18);
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.loadActions(List.of(wrongTypeFallback)));

    verify(designWs, never()).loadActions(anyList(), anyBoolean(), anyBoolean(), any(), any());
  }

  @Test
  void load_noUser_Is403BeforeDesignCall() throws Exception {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_JSESSIONID, "test-session");

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.loadActions(List.of(wireGuid("0-107-42"))));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).loadActions(anyList(), anyBoolean(), anyBoolean(), any(), any());
  }

  @Test
  void load_designLockFailure_Is409() throws Exception {
    PSErrorResultsException errors = new PSErrorResultsException();
    errors.addError(
        new PSGuid(PSTypeEnum.ACTION, 42),
        new PSLockErrorException(1, "LOCK_EXTENSION_INVALID_SESSION", "stack", "Admin", 12));
    when(designWs.loadActions(anyList(), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenThrow(errors);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.loadActions(List.of(wireGuid("0-107-42"))));
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().toLowerCase().contains("lock"), ex.getMessage());
  }
}
