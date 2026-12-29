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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.PSBaseServiceLocator;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.PSWorkflowServiceLocator;
import com.percussion.services.workflow.data.PSNotificationDef;
import com.percussion.services.workflow.data.PSWorkflow;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.xml.sax.SAXException;

/**
 * Loads a test workflow from xml and runs the plugin against it to ensure expected changes are
 * made.
 *
 * <p>Adjudicated under #9372 (parent #4530, batch 3). The original test constructed the plugin
 * without stubbing the Spring-managed workflow service locator. The restored test stubs the
 * service locator and exercises both the pure notification update and the {@code process}
 * entry point hermetically.
 */
public class PSUpgradePluginUpdateWFNotificationTest {

  @Test
  public void test() throws IOException, SAXException {
    IPSWorkflowService wfService = mock(IPSWorkflowService.class);

    try (MockedStatic<PSBaseServiceLocator> base = mockStatic(PSBaseServiceLocator.class);
        MockedStatic<PSWorkflowServiceLocator> wfLocator =
            mockStatic(PSWorkflowServiceLocator.class)) {
      base.when(PSBaseServiceLocator::isInitialized).thenReturn(true);
      wfLocator.when(PSWorkflowServiceLocator::getWorkflowService).thenReturn(wfService);

      PSUpgradePluginUpdateWFNotification plugin = new PSUpgradePluginUpdateWFNotification();
      plugin.setLogger(System.out);

      PSWorkflow testWF = loadWorkflow();
      plugin.updateNotification(testWF);
      checkWorkflowNotification(testWF);

      assertThrows(IllegalArgumentException.class, () -> plugin.updateNotification(null));
    }
  }

  @Test
  public void testProcessUpdatesAndSavesAllWorkflows() throws IOException, SAXException {
    IPSWorkflowService wfService = mock(IPSWorkflowService.class);
    PSWorkflow testWF = loadWorkflow();
    when(wfService.findWorkflowsByName(null)).thenReturn(Collections.singletonList(testWF));

    try (MockedStatic<PSBaseServiceLocator> base = mockStatic(PSBaseServiceLocator.class);
        MockedStatic<PSWorkflowServiceLocator> wfLocator =
            mockStatic(PSWorkflowServiceLocator.class)) {
      base.when(PSBaseServiceLocator::isInitialized).thenReturn(true);
      wfLocator.when(PSWorkflowServiceLocator::getWorkflowService).thenReturn(wfService);

      IPSUpgradeModule module = mock(IPSUpgradeModule.class);
      when(module.getLogStream()).thenReturn(System.out);

      PSUpgradePluginUpdateWFNotification plugin = new PSUpgradePluginUpdateWFNotification();
      PSPluginResponse response = plugin.process(module, null);

      assertEquals(PSPluginResponse.SUCCESS, response.getType());
      checkWorkflowNotification(testWF);
      verify(wfService).saveWorkflow(testWF);
    }
  }

  private PSWorkflow loadWorkflow() throws IOException, SAXException {
    PSWorkflow testWF = new PSWorkflow();
    try (InputStream in =
        PSUpgradePluginUpdateWFNotificationTest.class.getResourceAsStream(
            "/com/percussion/rxupgrade/FixWFNotificationWorkflow.xml")) {
      assertNotNull(in, "Missing FixWFNotificationWorkflow.xml test resource");
      testWF.fromXML(new String(in.readAllBytes(), StandardCharsets.UTF_8));
    }
    return testWF;
  }

  private void checkWorkflowNotification(PSWorkflow testWF) {
    List<PSNotificationDef> notifsDef = testWF.getNotificationDefs();
    PSNotificationDef notifDef = notifsDef.get(0);
    assertEquals(notifDef.getSubject(), PSUpgradePluginUpdateWFNotification.NOTIFICATION_SUBJECT);
    assertEquals(notifDef.getBody(), PSUpgradePluginUpdateWFNotification.NOTIFICATION_BODY);
  }
}
