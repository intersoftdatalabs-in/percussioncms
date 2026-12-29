/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
package com.percussion.install;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.services.PSBaseServiceLocator;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.PSWorkflowServiceLocator;
import com.percussion.services.workflow.data.PSAssignedRole;
import com.percussion.services.workflow.data.PSNotification;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSWorkflow;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.xml.sax.SAXException;

/**
 * Loads a test workflow from xml and runs the plugin against it to ensure expected changes are
 * made.
 *
 * <p>Adjudicated under #9372 (parent #4530, batch 3). The original test initialized the live
 * workflow service locator in {@code @BeforeEach} and also carried a non-test maintenance method
 * ({@code fixDefaultWorkflow()}) that loaded and saved the live Default Workflow. The restored test
 * stubs the service locator (only {@code createNotification} is used by the pure fixup logic) and
 * removes the live-maintenance method.
 */
public class PSUpgradePluginFixWFNotificationTest {

  private static final String LIVE = "Live";
  private static final String QUICK_EDIT = "Quick Edit";
  private static final String PENDING = "Pending";
  private static final String ADMIN_ROLE_GUID = "0-25-9";

  @Test
  public void test() throws IOException, SAXException {
    IPSWorkflowService wfService = mock(IPSWorkflowService.class);
    when(wfService.createNotification(any(), any())).thenAnswer(inv -> new PSNotification());

    try (MockedStatic<PSBaseServiceLocator> base = mockStatic(PSBaseServiceLocator.class);
        MockedStatic<PSWorkflowServiceLocator> wfLocator =
            mockStatic(PSWorkflowServiceLocator.class)) {
      base.when(PSBaseServiceLocator::isInitialized).thenReturn(true);
      wfLocator.when(PSWorkflowServiceLocator::getWorkflowService).thenReturn(wfService);

      PSUpgradePluginFixWFNotification plugin = new PSUpgradePluginFixWFNotification();
      plugin.setLogger(System.out);

      PSWorkflow testWF = new PSWorkflow();
      testWF.fromXML(loadResource("/com/percussion/rxupgrade/FixWFNotificationWorkflow.xml"));

      // before, admin, pending=true, qe/live=false, means false
      setWFNotifForApproveStep(testWF, ADMIN_ROLE_GUID, true, false, false);
      plugin.fixWorkflow(testWF);
      // check that all transitions now have notification
      ensureNotificationsSet(testWF);
      checkWFNotifForApproveStep(testWF, ADMIN_ROLE_GUID, false, false, false);

      // before, admin, all true, means true (notify pending)
      setWFNotifForApproveStep(testWF, ADMIN_ROLE_GUID, true, true, true);
      plugin.fixWorkflow(testWF);
      checkWFNotifForApproveStep(testWF, ADMIN_ROLE_GUID, true, false, false);

      // before, admin, all false, means false
      setWFNotifForApproveStep(testWF, ADMIN_ROLE_GUID, false, false, false);
      plugin.fixWorkflow(testWF);
      checkWFNotifForApproveStep(testWF, ADMIN_ROLE_GUID, false, false, false);
    }
  }

  private static String loadResource(String path) throws IOException {
    try (InputStream in =
        PSUpgradePluginFixWFNotificationTest.class.getResourceAsStream(path)) {
      assertNotNull(in, "Missing test resource " + path);
      return new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }
  }

  private void ensureNotificationsSet(PSWorkflow testWF) {
    List<PSState> states = testWF.getStates();
    for (PSState state : states) {
      List<PSTransition> transitions = state.getTransitions();
      for (PSTransition transition : transitions) {
        List<PSNotification> notifications = transition.getNotifications();
        assertTrue(!notifications.isEmpty());
        assertEquals(
            testWF.getNotificationDefs().get(0).getGUID().getUUID(),
            notifications.get(0).getNotificationId());
      }
    }
  }

  private void setWFNotifForApproveStep(
      PSWorkflow workflow,
      String roleId,
      boolean notifyPending,
      boolean notifyQE,
      boolean notifyLive) {
    List<PSState> states = workflow.getStates();
    for (PSState state : states) {
      if (!(state.getName().equals(PENDING)
          || state.getName().equals(QUICK_EDIT)
          || state.getName().equals(LIVE))) continue;

      List<PSAssignedRole> roles = state.getAssignedRoles();
      for (PSAssignedRole role : roles) {
        if (role.getGUID().toString().equals(roleId)) {
          if (state.getName().equals(PENDING)) role.setDoNotify(notifyPending);
          else if (state.getName().equals(QUICK_EDIT)) role.setDoNotify(notifyQE);
          else if (state.getName().equals(LIVE)) role.setDoNotify(notifyLive);
        }
      }
    }
  }

  private void checkWFNotifForApproveStep(
      PSWorkflow workflow,
      String roleId,
      boolean notifyPending,
      boolean notifyQE,
      boolean notifyLive) {
    List<PSState> states = workflow.getStates();
    for (PSState state : states) {
      if (!(state.getName().equals(PENDING)
          || state.getName().equals(QUICK_EDIT)
          || state.getName().equals(LIVE))) continue;

      List<PSAssignedRole> roles = state.getAssignedRoles();
      for (PSAssignedRole role : roles) {
        if (role.getGUID().toString().equals(roleId)) {
          if (state.getName().equals(PENDING)) assertEquals(role.isDoNotify(), notifyPending);
          else if (state.getName().equals(QUICK_EDIT)) assertEquals(role.isDoNotify(), notifyQE);
          else if (state.getName().equals(LIVE)) assertEquals(role.isDoNotify(), notifyLive);
        }
      }
    }
  }
}
