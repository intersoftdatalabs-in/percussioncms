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
package com.percussion.itemmanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.intsof.percussioncms.auditlog.codes.WebserviceErrorCodes;
import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.recycle.service.IPSRecycleService;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.share.async.IPSAsyncJobService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSDataItemSummaryService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSWebserviceUtils;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.security.IPSSecurityWs;
import com.percussion.webservices.system.IPSSystemWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * {@code GET .../workflow/getTransitions/{id}} status mapping (#9724).
 *
 * <p>Unknown ids (stale Explorer rows, fixture probes) must answer 404 like the delegation
 * lookups in the same service, not leak out as HTTP 500 via the runtime exception mapper.
 * Known ids keep returning their transition set.</p>
 */
class PSItemWorkflowServiceGetTransitionsTest {

  private IPSWorkflowHelper workflowHelper;
  private PSComponentSummary summary;
  private PSItemWorkflowService service;

  @BeforeEach
  void setUp() {
    workflowHelper = mock(IPSWorkflowHelper.class);
    summary = mock(PSComponentSummary.class);

    service =
        new PSItemWorkflowService(
            mock(IPSContentWs.class),
            mock(IPSIdMapper.class),
            mock(IPSSecurityWs.class),
            mock(IPSWidgetAssetRelationshipService.class),
            mock(IPSPageDao.class),
            mock(IPSSystemService.class),
            workflowHelper,
            mock(IPSAssetDao.class),
            mock(IPSDataItemSummaryService.class),
            mock(IPSFolderHelper.class),
            mock(IPSWorkflowService.class),
            mock(IPSiteDao.class),
            mock(IPSSiteManager.class),
            mock(IPSSystemWs.class),
            mock(IPSAsyncJobService.class),
            mock(IPSRecycleService.class));
  }

  private static int statusOf(WebApplicationException e) {
    return e.getResponse().getStatus();
  }

  @Test
  void unknownNumericIdIsNotFoundNotServerError() throws Exception {
    // Well-formed ids for nonexistent items surface as OBJECT_NOT_FOUND from the
    // summary loader (the live getTransitions/42 probe, #9724).
    when(workflowHelper.getComponentSummary("42"))
        .thenThrow(
            new PSErrorException(
                WebserviceErrorCodes.OBJECT_NOT_FOUND, "The requested design object", "test"));
    WebApplicationException e =
        assertThrows(WebApplicationException.class, () -> service.getTransitions("42"));
    assertEquals(404, statusOf(e));
    assertTrue(String.valueOf(e.getMessage()).contains("42"), e.getMessage());
    verify(workflowHelper, never()).getState(any());
  }

  @Test
  void unloadableIdIsNotFound() throws Exception {
    when(workflowHelper.getComponentSummary("42"))
        .thenThrow(new PSValidationException("no such component") {});
    WebApplicationException e =
        assertThrows(WebApplicationException.class, () -> service.getTransitions("42"));
    assertEquals(404, statusOf(e));
    verify(workflowHelper, never()).getState(any());
  }

  @Test
  void missingSummaryIsNotFound() throws Exception {
    when(workflowHelper.getComponentSummary("42")).thenReturn(null);
    WebApplicationException e =
        assertThrows(WebApplicationException.class, () -> service.getTransitions("42"));
    assertEquals(404, statusOf(e));
  }

  @Test
  void knownIdReturnsTransitions() throws Exception {
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary);
    when(summary.getWorkflowAppId()).thenReturn(5);
    when(summary.getContentStateId()).thenReturn(3);
    PSWorkflow workflow = mock(PSWorkflow.class);
    when(workflow.getRoleIds(any())).thenReturn(Set.of());
    PSState state = mock(PSState.class);
    when(state.getTransitions()).thenReturn(List.of());
    when(state.getName()).thenReturn("Draft");
    when(workflowHelper.getState("42")).thenReturn(state);

    try (MockedStatic<PSWebserviceUtils> mocked = mockStatic(PSWebserviceUtils.class)) {
      mocked.when(PSWebserviceUtils::getUserRoles).thenReturn(List.of("Admin"));
      mocked.when(() -> PSWebserviceUtils.getWorkflow(anyInt())).thenReturn(workflow);
      var trans = service.getTransitions("42");
      assertEquals("42", trans.getItemId());
      assertEquals("5", trans.getWorkflowId());
      assertEquals("3", trans.getStateId());
      assertEquals("Draft", trans.getStateName());
      assertTrue(trans.getTransitionTriggers().isEmpty());
    }
  }
}
