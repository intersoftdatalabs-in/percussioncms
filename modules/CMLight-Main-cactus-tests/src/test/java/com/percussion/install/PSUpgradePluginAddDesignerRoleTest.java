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

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.PSBaseServiceLocator;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.security.IPSBackEndRoleMgr;
import com.percussion.services.security.PSRoleMgrLocator;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.PSWorkflowServiceLocator;
import com.percussion.services.workflow.data.PSAssignedRole;
import com.percussion.services.workflow.data.PSAssignmentTypeEnum;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSTransitionRole;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.services.workflow.data.PSWorkflowRole;
import com.percussion.utils.guid.IPSGuid;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.xml.sax.SAXException;

/**
 * Adjudicated under #9372 (parent #4530, batch 3). The original test ran as a live Spring context
 * test whose plugin constructor required real workflow/role/GUID services. The restored test stubs
 * the service locators and loads the workflow XML fixture from the module test resources; the two
 * unused live-service maintenance helpers ({@code updateDefaultWorkflow}/{@code
 * updateLocalWorkflow}) were removed because they mutated seeded workflows in a live CMS and were
 * not tests.
 */
public class PSUpgradePluginAddDesignerRoleTest {

  private static final IPSGuid DESIGNER_ROLE_ID = new PSGuid(PSTypeEnum.WORKFLOW_ROLE, 77);

  @Test
  public void test() throws IOException, SAXException {
    IPSWorkflowService wfService = mock(IPSWorkflowService.class);
    IPSBackEndRoleMgr roleMgr = mock(IPSBackEndRoleMgr.class);
    IPSGuidManager guidMgr = mock(IPSGuidManager.class);
    when(guidMgr.createGuid(PSTypeEnum.WORKFLOW_ROLE)).thenReturn(DESIGNER_ROLE_ID);
    stubAddRoleToWorkflow(wfService);

    try (MockedStatic<PSBaseServiceLocator> base = mockStatic(PSBaseServiceLocator.class);
        MockedStatic<PSWorkflowServiceLocator> wfLocator =
            mockStatic(PSWorkflowServiceLocator.class);
        MockedStatic<PSRoleMgrLocator> roleLocator = mockStatic(PSRoleMgrLocator.class);
        MockedStatic<PSGuidManagerLocator> guidLocator =
            mockStatic(PSGuidManagerLocator.class)) {
      base.when(PSBaseServiceLocator::isInitialized).thenReturn(true);
      wfLocator.when(PSWorkflowServiceLocator::getWorkflowService).thenReturn(wfService);
      roleLocator.when(PSRoleMgrLocator::getBackEndRoleManager).thenReturn(roleMgr);
      guidLocator.when(PSGuidManagerLocator::getGuidMgr).thenReturn(guidMgr);

      PSUpgradePluginAddDesignerRole plugin = new PSUpgradePluginAddDesignerRole();
      plugin.setLogger(System.out);

      PSWorkflow testWF = new PSWorkflow();
      testWF.fromXML(loadResource("/com/percussion/rxupgrade/AddDesignerRoleWorkflow.xml"));

      assertFalse(isDesignerAssignee(testWF));
      plugin.addRoleToWorkflow(testWF);
      assertTrue(isDesignerAssignee(testWF));
      verify(wfService, times(1))
          .addRoleToWorkflow(
              DESIGNER_ROLE_ID, PSUpgradePluginAddDesignerRole.DESIGNER_ROLE_NAME, testWF);

      // Second run keeps the existing Designer role and does not add it twice.
      plugin.addRoleToWorkflow(testWF);
      assertTrue(isDesignerAssignee(testWF));
      verify(wfService, times(1)).addRoleToWorkflow(any(), anyString(), any());
    }
  }

  private static String loadResource(String path) throws IOException {
    try (InputStream in = PSUpgradePluginAddDesignerRoleTest.class.getResourceAsStream(path)) {
      assertNotNull(in, "Missing test resource " + path);
      return new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }
  }

  /**
   * Mimics {@code PSWorkflowService.addRoleToWorkflow}: registers the role on the workflow and adds
   * a READER assigned role to every state, which the plugin then promotes to ASSIGNEE.
   */
  private static void stubAddRoleToWorkflow(IPSWorkflowService wfService) {
    doAnswer(
            inv -> {
              IPSGuid roleId = inv.getArgument(0);
              String roleName = inv.getArgument(1);
              PSWorkflow workflow = inv.getArgument(2);
              PSWorkflowRole role = new PSWorkflowRole();
              role.setGUID(roleId);
              role.setName(roleName);
              role.setWorkflowId(workflow.getGUID().getUUID());
              workflow.addRole(role);
              for (PSState state : workflow.getStates()) {
                PSAssignedRole assignedRole = new PSAssignedRole();
                assignedRole.setGUID(roleId);
                assignedRole.setWorkflowId(workflow.getGUID().getUUID());
                assignedRole.setAssignmentType(PSAssignmentTypeEnum.READER);
                assignedRole.setDoNotify(false);
                state.addAssignedRole(assignedRole);
              }
              return null;
            })
        .when(wfService)
        .addRoleToWorkflow(any(), anyString(), any());
  }

  /**
   * Check that the designer role is an assignee of every state, and has a transition role for every
   * transition in the supplied workflow.
   *
   * @param workflow The workflow to check, assumed not <code>null</code>.
   * @return <code>true</code> if so, <code>false</code> if not.
   */
  private boolean isDesignerAssignee(PSWorkflow workflow) {
    List<PSWorkflowRole> roles = workflow.getRoles();
    IPSGuid roleId = null;
    for (PSWorkflowRole role : roles) {
      if (role.getName().equals(PSUpgradePluginAddDesignerRole.DESIGNER_ROLE_NAME)) {
        roleId = role.getGUID();
        break;
      }
    }

    if (roleId == null) return false;

    List<PSState> states = workflow.getStates();
    for (PSState state : states) {
      boolean hasStateRole = false;
      List<PSAssignedRole> stateRoles = state.getAssignedRoles();
      for (PSAssignedRole stateRole : stateRoles) {
        if (stateRole.getGUID().equals(roleId)) {
          if (stateRole.getAssignmentType().equals(PSAssignmentTypeEnum.ASSIGNEE)) {
            hasStateRole = true;
            break;
          }
        }
      }

      if (!hasStateRole) return false;

      List<PSTransition> transitions = state.getTransitions();
      for (PSTransition transition : transitions) {
        boolean hasTransRole = false;
        List<PSTransitionRole> transRoles = transition.getTransitionRoles();
        for (PSTransitionRole transRole : transRoles) {
          if (transRole.getRoleId() == roleId.getUUID()) {
            hasTransRole = true;
            break;
          }
        }

        if (!hasTransRole) return false;
      }
    }

    return true;
  }
}
