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
package com.percussion.workflow;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.server.IPSRequestContext;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.PSWorkflowServiceLocator;
import com.percussion.system.utils.PSCms;
import java.lang.reflect.Field;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Behavioural tests for the #1561 Phase 4d-1c migration in {@link PSExitAddPossibleTransitionsEx}.
 * Pins the migration contract for the three raw-JDBC {@code new PSStateRolesContext(...)} / {@code
 * new PSContentStatusContext(...)} call sites that Phase 4d-1c replaces with the Hibernate-backed
 * {@code PSStateRolesContext.loadFromHibernate(...)} and {@code
 * PSContentStatusContext.loadFromHibernate(...)} factories on the shared session.
 *
 * <p>The migrated paths are reachable through the public legacy {@code
 * PSExitAddPossibleTransitionsEx.getAssignmentType(Connection)} overload (preserved for binary
 * compatibility — see {@code modules/extensions-workflow/AGENTS.md} rule #6). These tests are
 * hermetic: the workflow service locator is backed by a Mockito mock and the folder-permission
 * check ({@link PSCms#canReadInFolders(int)}) is statically mocked per test, so no live database or
 * Spring context is required.
 */
public class PSExitAddPossibleTransitionsExTest {

  private static final int WORKFLOW_ID = 7;
  private static final int CONTENT_ID = 1042;
  private static final int STATE_ID = 5;
  private static final String USER_NAME = "alice";
  private static final String ROLE_NAMES = "Editor,Admin";

  private IPSWorkflowService workflowService;
  private IPSWorkflowService savedWorkflowService;

  @BeforeEach
  void setUp() throws Exception {
    workflowService = mock(IPSWorkflowService.class);
    savedWorkflowService = workflowServiceRef().get();
    workflowServiceRef().set(workflowService);
  }

  @AfterEach
  void tearDown() throws Exception {
    workflowServiceRef().set(savedWorkflowService);
  }

  @SuppressWarnings("unchecked")
  private static AtomicReference<IPSWorkflowService> workflowServiceRef() throws Exception {
    Field f = PSWorkflowServiceLocator.class.getDeclaredField("workflowService");
    f.setAccessible(true);
    return (AtomicReference<IPSWorkflowService>) f.get(null);
  }

  /**
   * Argument-validation guard: the legacy public {@code getAssignmentType(int, int, Connection,
   * int, String, String, IPSRequestContext)} overload must still reject a {@code null} connection
   * at its API surface. This preserves the pre-Phase-4d-1c contract; the migration to the
   * Hibernate-backed {@code loadFromHibernate} factory happens after the null check, so a null
   * connection at the API surface must still fail fast and loud.
   */
  @Test
  void legacyGetAssignmentType_rejectsNullConnection() {
    IPSRequestContext request = null; // null is OK — the null-check fires before the req is touched
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                PSExitAddPossibleTransitionsEx.getAssignmentType(
                    WORKFLOW_ID,
                    CONTENT_ID,
                    /* connection */ (Connection) null,
                    STATE_ID,
                    USER_NAME,
                    ROLE_NAMES,
                    request));
    assertEquals("connection may not be null", ex.getMessage());
  }

  /**
   * Argument-validation guards fire in the documented order: {@code connection -> userName ->
   * roleNameList -> req}. Each guard is reachable because it runs before any database access.
   */
  @Test
  void legacyGetAssignmentType_guardOrdering() throws SQLException {
    Connection connection = mock(Connection.class);
    IPSRequestContext request = mock(IPSRequestContext.class);

    IllegalArgumentException exConn =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                PSExitAddPossibleTransitionsEx.getAssignmentType(
                    WORKFLOW_ID, CONTENT_ID, null, STATE_ID, USER_NAME, ROLE_NAMES, request));
    assertEquals("connection may not be null", exConn.getMessage());

    IllegalArgumentException exUser =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                PSExitAddPossibleTransitionsEx.getAssignmentType(
                    WORKFLOW_ID, CONTENT_ID, connection, STATE_ID, "  ", ROLE_NAMES, request));
    assertEquals("userName may not be null", exUser.getMessage());

    IllegalArgumentException exRoles =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                PSExitAddPossibleTransitionsEx.getAssignmentType(
                    WORKFLOW_ID, CONTENT_ID, connection, STATE_ID, USER_NAME, null, request));
    assertEquals("roleNameList may not be null", exRoles.getMessage());

    IllegalArgumentException exReq =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                PSExitAddPossibleTransitionsEx.getAssignmentType(
                    WORKFLOW_ID, CONTENT_ID, connection, STATE_ID, USER_NAME, ROLE_NAMES, null));
    assertEquals("req may not be null", exReq.getMessage());
  }

  /**
   * A non-positive target state short-circuits before folder/role lookup and reports the legacy
   * "not in workflow" default (used by check-in/check-out when no target state is applied).
   */
  @Test
  void legacyGetAssignmentType_nonPositiveStateReturnsNotInWorkflow() throws SQLException {
    Connection connection = mock(Connection.class);
    IPSRequestContext request = mock(IPSRequestContext.class);

    int assignmentType =
        PSExitAddPossibleTransitionsEx.getAssignmentType(
            WORKFLOW_ID, CONTENT_ID, connection, 0, USER_NAME, ROLE_NAMES, request);

    assertEquals(PSWorkFlowUtils.ASSIGNMENT_TYPE_NOT_IN_WORKFLOW, assignmentType);
  }

  /**
   * When no {@code STATEROLES} row matches, the legacy overload catches {@link
   * PSEntryNotFoundException} from the Hibernate factory and returns the legacy default {@link
   * PSWorkFlowUtils#ASSIGNMENT_TYPE_NOT_IN_WORKFLOW} rather than propagating the exception.
   */
  @Test
  void legacyGetAssignmentType_returnsDefaultWhenStateRolesNotFound() throws SQLException {
    Connection connection = mock(Connection.class);
    IPSRequestContext request = mock(IPSRequestContext.class);
    when(workflowService.findStateRoles(WORKFLOW_ID, STATE_ID, PSWorkFlowUtils.ASSIGNMENT_TYPE_NONE))
        .thenReturn(new ArrayList<>());

    int assignmentType;
    try (MockedStatic<PSCms> cms = mockStatic(PSCms.class)) {
      cms.when(() -> PSCms.canReadInFolders(CONTENT_ID)).thenReturn(true);
      assignmentType =
          PSExitAddPossibleTransitionsEx.getAssignmentType(
              WORKFLOW_ID, CONTENT_ID, connection, STATE_ID, USER_NAME, ROLE_NAMES, request);
    }

    assertEquals(PSWorkFlowUtils.ASSIGNMENT_TYPE_NOT_IN_WORKFLOW, assignmentType);
  }
}
