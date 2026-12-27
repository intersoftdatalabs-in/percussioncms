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

package com.percussion.design.objectstore.legacy;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.design.objectstore.PSContentEditor;
import com.percussion.design.objectstore.PSWorkflowInfo;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.catalog.data.PSObjectSummary;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.security.IPSAcl;
import com.percussion.services.security.IPSAclService;
import com.percussion.services.security.PSAclServiceLocator;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.PSWorkflowServiceLocator;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

public class PSAllowAllCtypeWorkflowsUpdaterTest {

  @Test
  public void testUpdateInfo() throws Exception {
    PSObjectSummary wf1 = new PSObjectSummary(new PSGuid(PSTypeEnum.WORKFLOW, 1), "wf1");
    PSObjectSummary wf2 = new PSObjectSummary(new PSGuid(PSTypeEnum.WORKFLOW, 2), "wf2");
    List<PSObjectSummary> summaries = Arrays.asList(wf2, wf1);

    IPSWorkflowService workflowService = mock(IPSWorkflowService.class);
    when(workflowService.findWorkflowSummariesByName(null)).thenReturn(summaries);

    IPSAclService aclService = mock(IPSAclService.class);
    when(aclService.loadAclsForObjects(anyList()))
        .thenReturn(Arrays.asList(mock(IPSAcl.class), mock(IPSAcl.class)));

    PSAllowAllCtypeWorkflowsUpdater updater = new PSAllowAllCtypeWorkflowsUpdater();
    PSWorkflowInfo info = new PSWorkflowInfo(PSWorkflowInfo.TYPE_EXCLUSIONARY, new ArrayList());

    try (MockedStatic<PSWorkflowServiceLocator> wfLocator =
            mockStatic(PSWorkflowServiceLocator.class);
        MockedStatic<PSAclServiceLocator> aclLocator = mockStatic(PSAclServiceLocator.class)) {
      wfLocator.when(PSWorkflowServiceLocator::getWorkflowService).thenReturn(workflowService);
      aclLocator.when(PSAclServiceLocator::getAclService).thenReturn(aclService);

      updater.updateInfo(info);

      assertTrue(PSWorkflowInfo.TYPE_INCLUSIONARY.equals(info.getType()));
      assertFalse(info.isExclusionary());
      Iterator<Integer> values = info.getValues();
      assertTrue(values.hasNext());

      Set<Integer> expectedIds = new HashSet<>();
      for (PSObjectSummary sum : summaries) {
        expectedIds.add(sum.getGUID().getUUID());
      }
      Set<Integer> actualIds = new HashSet<>();
      List<Integer> actualOrder = new ArrayList<>();
      for (Iterator<Integer> it = info.getValues(); it.hasNext(); ) {
        Integer id = it.next();
        actualIds.add(id);
        actualOrder.add(id);
      }
      assertEquals(expectedIds, actualIds);
      // accessor returns sorted ids
      assertEquals(Arrays.asList(1, 2), actualOrder);
    }
  }

  @Test
  public void testCanUpdateComponent() {
    PSAllowAllCtypeWorkflowsUpdater updater = new PSAllowAllCtypeWorkflowsUpdater();
    assertTrue(updater.canUpdateComponent(PSContentEditor.class));
    assertFalse(updater.canUpdateComponent(PSWorkflowInfo.class));
  }
}
