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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSAction;
import com.percussion.rest.actions.ActionMenu;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.utils.exceptions.PSORMException;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.ui.IPSUiDesignWs;
import com.percussion.workflow.PSEntryNotFoundException;
import com.percussion.workflow.PSTransitionInfo;
import jakarta.ws.rs.WebApplicationException;
import java.util.HashMap;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

/**
 * {@link ActionMenuAdaptor#findAllowedTransitions} computes allowed workflow transitions via
 * {@link IPSWorkflowService#getAllowedTransitions} for the authenticated user, intersects
 * them across items, and synthesizes {@code MENUITEM} DTOs. Client-supplied assignment types
 * are validated but never trusted to widen the server-computed result.
 */
@Tag("UnitTest")
class ActionMenuAdaptorTransitionsTest {

  private IPSWorkflowService workflowService;
  private ActionMenuAdaptor adaptor;

  @BeforeEach
  void setUp() {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_JSESSIONID, "test-session");
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "alice");
    workflowService = mock(IPSWorkflowService.class);
    adaptor = newTransitionsAdaptor(workflowService);
  }

  @AfterEach
  void tearDown() {
    ActionMenuAdaptor.clearRequestHibernateIndex();
    PSRequestInfo.resetRequestInfo();
  }

  private static ActionMenuAdaptor newTransitionsAdaptor(IPSWorkflowService workflowService) {
    return new ActionMenuAdaptor(
        mock(IPSUiDesignWs.class),
        () -> true,
        () -> List.of(),
        ActionMenuAdaptor.DEFAULT_UI_CONTEXTS_CACHE_TTL_MILLIS,
        () -> workflowService,
        () -> List.of("Author", "Editor"),
        () -> 301);
  }

  private static PSTransitionInfo transition(int id, String trigger) {
    return new PSTransitionInfo(id, trigger + " label", trigger, 9, "optional", false);
  }

  @Test
  void singleItem_returnsSynthesizedMenusInServiceOrder() throws Exception {
    when(workflowService.getAllowedTransitions(eq(101), eq("alice"), anyRoles(), eq(301)))
        .thenReturn(List.of(transition(1, "Approve"), transition(2, "Reject")));

    List<ActionMenu> out = adaptor.findAllowedTransitions(new Integer[] {101}, null);

    assertEquals(2, out.size());
    assertEquals("Approve", out.get(0).getName());
    assertEquals("Approve label", out.get(0).getLabel());
    assertEquals("Reject", out.get(1).getName());
    for (ActionMenu menu : out) {
      assertEquals(-1, menu.getId());
      assertNull(menu.getGuid());
      assertEquals(PSAction.TYPE_MENUITEM, menu.getMenuType());
      assertEquals(PSAction.HANDLER_CLIENT, menu.getHandler());
    }
    assertEquals(1, out.get(0).getSortRank());
    assertEquals(2, out.get(1).getSortRank());
  }

  @Test
  void multipleItems_intersectsAllowedTriggersKeepingFirstItemOrder() throws Exception {
    when(workflowService.getAllowedTransitions(eq(101), eq("alice"), anyRoles(), eq(301)))
        .thenReturn(
            List.of(transition(1, "Approve"), transition(2, "Reject"), transition(3, "Retire")));
    when(workflowService.getAllowedTransitions(eq(102), eq("alice"), anyRoles(), eq(301)))
        .thenReturn(List.of(transition(4, "Retire"), transition(5, "Approve")));

    List<ActionMenu> out = adaptor.findAllowedTransitions(new Integer[] {101, 102}, null);

    assertEquals(List.of("Approve", "Retire"), out.stream().map(ActionMenu::getName).toList());
  }

  @Test
  void noAllowedTransitions_returnsEmpty() throws Exception {
    when(workflowService.getAllowedTransitions(eq(101), eq("alice"), anyRoles(), eq(301)))
        .thenReturn(List.of());

    assertTrue(adaptor.findAllowedTransitions(new Integer[] {101}, null).isEmpty());
  }

  @Test
  void disabledTransition_isExcluded() throws Exception {
    when(workflowService.getAllowedTransitions(eq(101), eq("alice"), anyRoles(), eq(301)))
        .thenReturn(
            List.of(
                transition(1, "Approve"),
                new PSTransitionInfo(2, "Publish label", "Publish", 9, "optional", true)));

    List<ActionMenu> out = adaptor.findAllowedTransitions(new Integer[] {101}, null);

    assertEquals(List.of("Approve"), out.stream().map(ActionMenu::getName).toList());
  }

  @Test
  void unknownContentItem_is404WithoutEchoingId() throws Exception {
    when(workflowService.getAllowedTransitions(eq(999), eq("alice"), anyRoles(), eq(301)))
        .thenThrow(new PSEntryNotFoundException("no CONTENTSTATUS row"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.findAllowedTransitions(new Integer[] {999}, null));

    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Content item not found", ex.getMessage());
  }

  @Test
  void workflowServiceFailure_isIllegalState() throws Exception {
    when(workflowService.getAllowedTransitions(eq(101), eq("alice"), anyRoles(), eq(301)))
        .thenThrow(new PSORMException("hibernate down"));

    assertThrows(
        IllegalStateException.class,
        () -> adaptor.findAllowedTransitions(new Integer[] {101}, null));
  }

  @Test
  void blankCurrentUser_is403AndServiceNeverCalled() throws Exception {
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "  ");

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.findAllowedTransitions(new Integer[] {101}, null));

    assertEquals(403, ex.getResponse().getStatus());
    verify(workflowService, never()).getAllowedTransitions(Mockito.anyInt(), Mockito.any(), Mockito.any(), Mockito.anyInt());
  }

  @Test
  void invalidContentIds_areRejected() {
    assertThrows(IllegalArgumentException.class, () -> adaptor.findAllowedTransitions(null, null));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.findAllowedTransitions(new Integer[0], null));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.findAllowedTransitions(new Integer[] {0}, null));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.findAllowedTransitions(new Integer[] {-1}, null));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.findAllowedTransitions(new Integer[] {101, null}, null));
  }

  @Test
  void invalidAssignmentTypes_areRejected() {
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.findAllowedTransitions(new Integer[] {101}, new Integer[] {-1}));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.findAllowedTransitions(new Integer[] {101}, new Integer[] {5}));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.findAllowedTransitions(new Integer[] {101}, new Integer[] {null}));
  }

  @Test
  void clientAssignmentClaim_doesNotWidenServerResult() throws Exception {
    // Even an Admin (4) assignment claim must not invent transitions the workflow service
    // did not allow for this user.
    when(workflowService.getAllowedTransitions(eq(101), eq("alice"), anyRoles(), eq(301)))
        .thenReturn(List.of(transition(1, "Approve")));

    List<ActionMenu> out =
        adaptor.findAllowedTransitions(new Integer[] {101}, new Integer[] {4});

    assertEquals(List.of("Approve"), out.stream().map(ActionMenu::getName).toList());
  }

  @Test
  void duplicateContentIds_areEvaluatedOnce() throws Exception {
    when(workflowService.getAllowedTransitions(eq(101), eq("alice"), anyRoles(), eq(301)))
        .thenReturn(List.of(transition(1, "Approve")));

    List<ActionMenu> out = adaptor.findAllowedTransitions(new Integer[] {101, 101}, null);

    assertEquals(1, out.size());
    verify(workflowService, times(1))
        .getAllowedTransitions(eq(101), eq("alice"), anyRoles(), eq(301));
  }

  @Test
  void clearsRequestHibernateIndexOnSuccess() throws Exception {
    adaptor.requestHibernateIndex();
    assertTrue(ActionMenuAdaptor.isRequestHibernateIndexBound());
    when(workflowService.getAllowedTransitions(eq(101), eq("alice"), anyRoles(), eq(301)))
        .thenReturn(List.of(transition(1, "Approve")));

    adaptor.findAllowedTransitions(new Integer[] {101}, null);

    assertFalse(ActionMenuAdaptor.isRequestHibernateIndexBound());
  }

  @Test
  void nullRolesFromSupplier_treatedAsNoRoles() throws Exception {
    ActionMenuAdaptor noRoles =
        new ActionMenuAdaptor(
            mock(IPSUiDesignWs.class),
            () -> true,
            () -> List.of(),
            ActionMenuAdaptor.DEFAULT_UI_CONTEXTS_CACHE_TTL_MILLIS,
            () -> workflowService,
            () -> null,
            () -> 301);
    when(workflowService.getAllowedTransitions(eq(101), eq("alice"), eq(List.of()), eq(301)))
        .thenReturn(List.of(transition(1, "Approve")));

    List<ActionMenu> out = noRoles.findAllowedTransitions(new Integer[] {101}, null);

    assertEquals(1, out.size());
  }

  private static java.util.List<String> anyRoles() {
    return eq(List.of("Author", "Editor"));
  }
}
