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
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.itemmanagement.data.PSItemUserInfo;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService.PSItemWorkflowServiceException;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.rest.explorer.ItemIdentity;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.workflow.data.PSAssignmentTypeEnum;
import com.percussion.services.workflow.data.PSState;
import com.percussion.server.PSRequest;
import com.percussion.server.PSUserSession;
import com.percussion.servlets.PSSecurityFilter;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.webservices.PSErrorException;
import com.intsof.percussioncms.auditlog.codes.WebserviceErrorCodes;
import jakarta.ws.rs.WebApplicationException;
import java.net.URI;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
@Tag("UnitTest")
class ItemIdentityAdaptorTest {

  @Mock private IPSItemWorkflowService workflow;
  @Mock private IPSWorkflowHelper workflowHelper;
  @Mock private IPSSystemService systemService;

  private ItemIdentityAdaptor adaptor;
  private final URI base = URI.create("http://localhost/rest");

  @BeforeEach
  void init() {
    adaptor = new ItemIdentityAdaptor(workflow, workflowHelper, systemService);
  }

  @Test
  void batchResolvesTokenAndNumericIds() throws Exception {
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "admin", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    List<ItemIdentity> out = lookupWithCommunities("42", List.of("1001"));
    assertEquals(1, out.size());
    ItemIdentity identity = out.get(0);
    assertEquals("42", identity.getId());
    assertEquals("Checked Out By Me", identity.getCheckoutStatus());
    assertEquals(101L, identity.getContentTypeId());
    assertEquals(2, identity.getObjectType());
    assertEquals(5, identity.getWorkflowId());
    assertEquals(1001, identity.getCommunityId());
    // #9666: unstubbed system service / state resolve to null (permissive).
    assertNull(identity.getAssignmentType());
    assertNull(identity.getPublishableType());
  }

  @Test
  void batchPopulatesAssignmentAndPublishableTypes() throws Exception {
    // #9666: a workflow-managed row carries the current user's assignment
    // level (PSAssignmentTypeEnum value) and the state content-valid flag.
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    when(workflowHelper.getState("42")).thenReturn(stateWithContentValid("y"));
    when(systemService.getContentAssignmentTypes(anyList()))
        .thenReturn(List.of(PSAssignmentTypeEnum.ASSIGNEE));
    ItemIdentity identity = lookupWithCommunities("42", List.of("1001")).get(0);
    assertEquals(3, identity.getAssignmentType());
    assertEquals("y", identity.getPublishableType());
  }

  @Test
  void batchMapsEveryAssignmentLevel() throws Exception {
    // #9666: Reader / Assignee / Admin / None map to enum values 2 / 3 / 4 / 1,
    // the ids PSActionVisibilityChecker compares hide-on-match.
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    when(workflowHelper.getState("42")).thenReturn(stateWithContentValid("n"));
    assertEquals(
        2, assignmentFor(PSAssignmentTypeEnum.READER, List.of("1001")));
    assertEquals(
        3, assignmentFor(PSAssignmentTypeEnum.ASSIGNEE, List.of("1001")));
    assertEquals(4, assignmentFor(PSAssignmentTypeEnum.ADMIN, List.of("1001")));
    assertEquals(1, assignmentFor(PSAssignmentTypeEnum.NONE, List.of("1001")));
  }

  @Test
  void batchNonPublishableStateToken() throws Exception {
    // #9666: a non-publishable state surfaces its own flag, not null / "y".
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    when(workflowHelper.getState("42")).thenReturn(stateWithContentValid("n"));
    when(systemService.getContentAssignmentTypes(anyList()))
        .thenReturn(List.of(PSAssignmentTypeEnum.READER));
    ItemIdentity identity = lookupWithCommunities("42", List.of("1001")).get(0);
    assertEquals("n", identity.getPublishableType());
    assertEquals(2, identity.getAssignmentType());
  }

  @Test
  void batchNoWorkflowLeavesAssignmentAndPublishableNull() throws Exception {
    // #9666 null-safe fallback: folders / no-workflow rows never resolve the
    // system service or the workflow state.
    when(workflow.lookupCheckoutOwner("7"))
        .thenReturn(new PSItemUserInfo("Sites", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("7")).thenReturn(summary(0L, 1, 0, -1));
    ItemIdentity identity = adaptor.lookupBatch(base, List.of("7")).get(0);
    assertNull(identity.getAssignmentType());
    assertNull(identity.getPublishableType());
    verify(systemService, never()).getContentAssignmentTypes(anyList());
  }

  @Test
  void batchMissingStateFallsBackToNullPublishable() throws Exception {
    // #9666: no workflow state (or a blank content-valid flag) stays permissive
    // for publishable type while assignment still resolves.
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    when(workflowHelper.getState("42")).thenReturn(null);
    when(systemService.getContentAssignmentTypes(anyList()))
        .thenReturn(List.of(PSAssignmentTypeEnum.READER));
    ItemIdentity identity = lookupWithCommunities("42", List.of("1001")).get(0);
    assertNull(identity.getPublishableType());
    assertEquals(2, identity.getAssignmentType());

    when(workflowHelper.getState("42")).thenReturn(stateWithContentValid("  "));
    assertNull(lookupWithCommunities("42", List.of("1001")).get(0).getPublishableType());
  }

  @Test
  void batchStateLookupFailureFallsBackToNullPublishable() throws Exception {
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    when(workflowHelper.getState("42")).thenThrow(new DeniedValidationException("no state"));
    when(systemService.getContentAssignmentTypes(anyList()))
        .thenReturn(List.of(PSAssignmentTypeEnum.ASSIGNEE));
    ItemIdentity identity = lookupWithCommunities("42", List.of("1001")).get(0);
    assertNull(identity.getPublishableType());
    assertEquals(3, identity.getAssignmentType());
  }

  @Test
  void batchAssignmentFailureFallsBackToNullAssignment() throws Exception {
    // #9666: an assignment-resolution outage must not fail the batch or lose
    // the row; assignment stays null (permissive) and publishable resolves.
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    when(workflowHelper.getState("42")).thenReturn(stateWithContentValid("y"));
    when(systemService.getContentAssignmentTypes(anyList()))
        .thenThrow(new IllegalStateException("sys service down"));
    ItemIdentity identity = lookupWithCommunities("42", List.of("1001")).get(0);
    assertNull(identity.getAssignmentType());
    assertEquals("y", identity.getPublishableType());
  }

  @Test
  void batchOtherUserCheckoutToken() throws Exception {
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "editor", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    assertEquals(
        "Checked Out", lookupWithCommunities("42", List.of("1001")).get(0).getCheckoutStatus());
  }

  @Test
  void batchNoCheckoutIsEmptyToken() throws Exception {
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    assertEquals("", lookupWithCommunities("42", List.of("1001")).get(0).getCheckoutStatus());
  }

  @Test
  void batchNonPositiveIdsMapToNull() throws Exception {
    when(workflow.lookupCheckoutOwner("7"))
        .thenReturn(new PSItemUserInfo("Sites", "", "admin", "Reader"));
    // Folders / all-community rows: workflow 0 and community -1 are "no id", not id 0.
    when(workflowHelper.getComponentSummary("7")).thenReturn(summary(0L, 1, 0, -1));
    ItemIdentity identity = adaptor.lookupBatch(base, List.of("7")).get(0);
    assertNull(identity.getContentTypeId());
    assertNull(identity.getWorkflowId());
    assertNull(identity.getCommunityId());
  }

  @Test
  void batchSkipsFailedRows() throws Exception {
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    when(workflow.lookupCheckoutOwner("missing"))
        .thenThrow(new PSItemWorkflowServiceException("not found"));
    List<ItemIdentity> out;
    try (MockedStatic<PSSecurityFilter> filter = Mockito.mockStatic(PSSecurityFilter.class)) {
      stubSession(filter, List.of("1001"), null);
      out = adaptor.lookupBatch(base, Arrays.asList("42", " ", "missing"));
    }
    assertEquals(1, out.size());
    assertEquals("42", out.get(0).getId());
  }

  @Test
  void batchOmitsUnauthorizedLikeUnknown() throws Exception {
    // Review #6814: an unauthorized id (typed validation failure from the service
    // layer) is omitted exactly like an unknown id — no metadata leaks.
    when(workflow.lookupCheckoutOwner("denied"))
        .thenThrow(new DeniedValidationException("not authorized"));
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    List<ItemIdentity> out;
    try (MockedStatic<PSSecurityFilter> filter = Mockito.mockStatic(PSSecurityFilter.class)) {
      stubSession(filter, List.of("1001"), null);
      out = adaptor.lookupBatch(base, Arrays.asList("42", "denied"));
    }
    assertEquals(1, out.size());
    assertEquals("42", out.get(0).getId());
  }

  @Test
  void batchOmitsUnknownIdObjectNotFound() throws Exception {
    // Issue #7653: an unknown numeric id surfaces from the summary loader as
    // PSErrorException/OBJECT_NOT_FOUND ("... PSComponentSummary ... does not
    // exist"), not PSItemWorkflowServiceException. It must be omitted like any
    // other unknown id — no throw, no ERROR log, HTTP 200 with known ids only.
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    when(workflow.lookupCheckoutOwner("missing"))
        .thenThrow(
            new PSErrorException(
                WebserviceErrorCodes.OBJECT_NOT_FOUND.numericCode(),
                "object of type PSComponentSummary with id 9999 does not exist",
                "stack"));
    List<ItemIdentity> out;
    try (MockedStatic<PSSecurityFilter> filter = Mockito.mockStatic(PSSecurityFilter.class)) {
      stubSession(filter, List.of("1001"), null);
      out = adaptor.lookupBatch(base, Arrays.asList("42", "missing"));
    }
    assertEquals(1, out.size());
    assertEquals("42", out.get(0).getId());
  }

  @Test
  void batchOmitsNonNumericId() throws Exception {
    // #9666 live proof: non-numeric ids make the summary loader throw
    // NumberFormatException (guid parse); omit like any unknown id.
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    when(workflow.lookupCheckoutOwner("no-such-row"))
        .thenThrow(new NumberFormatException("For input string: \"no\""));
    List<ItemIdentity> out;
    try (MockedStatic<PSSecurityFilter> filter = Mockito.mockStatic(PSSecurityFilter.class)) {
      stubSession(filter, List.of("1001"), null);
      out = adaptor.lookupBatch(base, Arrays.asList("42", "no-such-row"));
    }
    assertEquals(1, out.size());
    assertEquals("42", out.get(0).getId());
  }

  @Test
  void batchNonNotFoundWebserviceErrorPropagates() throws Exception {
    // A non-OBJECT_NOT_FOUND webservice failure is a genuine outage, not an
    // unknown id: it must propagate so the resource maps it to HTTP 500
    // instead of silently falling back to permissive visibility.
    when(workflow.lookupCheckoutOwner("42"))
        .thenThrow(
            new PSErrorException(
                WebserviceErrorCodes.SAVE_FAILED.numericCode(), "save failed", "stack"));
    assertThrows(PSErrorException.class, () -> adaptor.lookupBatch(base, List.of("42")));
  }

  @Test
  void batchOmitsNullSummary() throws Exception {
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(null);
    assertTrue(adaptor.lookupBatch(base, List.of("42")).isEmpty());
  }

  @Test
  void batchOmitsOutsideCallerCommunities() throws Exception {
    // Review #6814: summary loaders perform no caller-AuthZ check, so the adaptor
    // omits rows outside the caller's session communities instead of disclosing
    // their content-type / workflow / community ids and checkout owner.
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 9999));
    try (MockedStatic<PSSecurityFilter> filter = Mockito.mockStatic(PSSecurityFilter.class)) {
      PSRequest req = Mockito.mock(PSRequest.class);
      PSUserSession session = Mockito.mock(PSUserSession.class);
      filter.when(PSSecurityFilter::getCurrentRequest).thenReturn(req);
      when(req.getUserSession()).thenReturn(session);
      when(session.getUserCommunities(req)).thenReturn(List.of("1001"));
      assertTrue(adaptor.lookupBatch(base, List.of("42")).isEmpty());
    }
  }

  @Test
  void batchKeepsInsideCallerCommunities() throws Exception {
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    try (MockedStatic<PSSecurityFilter> filter = Mockito.mockStatic(PSSecurityFilter.class)) {
      PSRequest req = Mockito.mock(PSRequest.class);
      PSUserSession session = Mockito.mock(PSUserSession.class);
      filter.when(PSSecurityFilter::getCurrentRequest).thenReturn(req);
      when(req.getUserSession()).thenReturn(session);
      when(session.getUserCommunities(req)).thenReturn(List.of("1001"));
      assertEquals(1, adaptor.lookupBatch(base, List.of("42")).size());
    }
  }

  @Test
  void batchOmitsCommunityScopedRowWithoutRequest() throws Exception {
    // Issue #6852: a missing request must fail closed, not disclose the row.
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    try (MockedStatic<PSSecurityFilter> filter = Mockito.mockStatic(PSSecurityFilter.class)) {
      filter.when(PSSecurityFilter::getCurrentRequest).thenReturn(null);
      assertTrue(adaptor.lookupBatch(base, List.of("42")).isEmpty());
    }
  }

  @Test
  void batchOmitsCommunityScopedRowWithoutSession() throws Exception {
    // Issue #6852: a request with no user session must fail closed.
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    try (MockedStatic<PSSecurityFilter> filter = Mockito.mockStatic(PSSecurityFilter.class)) {
      PSRequest req = Mockito.mock(PSRequest.class);
      filter.when(PSSecurityFilter::getCurrentRequest).thenReturn(req);
      when(req.getUserSession()).thenReturn(null);
      assertTrue(adaptor.lookupBatch(base, List.of("42")).isEmpty());
    }
  }

  @Test
  void batchOmitsCommunityScopedRowWithEmptyCommunities() throws Exception {
    // Issue #6852: a user assigned to no communities sees no community-scoped rows.
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    try (MockedStatic<PSSecurityFilter> filter = Mockito.mockStatic(PSSecurityFilter.class)) {
      stubSession(filter, List.of(), List.of("Editor"));
      assertTrue(adaptor.lookupBatch(base, List.of("42")).isEmpty());
    }
  }

  @Test
  void batchOmitsCommunityScopedRowWithNullCommunities() throws Exception {
    // Issue #6852: a null community list is uncertainty and fails closed.
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    try (MockedStatic<PSSecurityFilter> filter = Mockito.mockStatic(PSSecurityFilter.class)) {
      stubSession(filter, null, List.of());
      assertTrue(adaptor.lookupBatch(base, List.of("42")).isEmpty());
    }
  }

  @Test
  void batchAdminSessionWithEmptyCommunitiesKeepsRow() throws Exception {
    // Issue #6852: only a verified Admin-role session is unrestricted on an
    // empty community list.
    when(workflow.lookupCheckoutOwner("42"))
        .thenReturn(new PSItemUserInfo("Home", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("42")).thenReturn(summary(101L, 2, 5, 1001));
    try (MockedStatic<PSSecurityFilter> filter = Mockito.mockStatic(PSSecurityFilter.class)) {
      stubSession(filter, List.of(), List.of("Admin"));
      assertEquals(1, adaptor.lookupBatch(base, List.of("42")).size());
    }
  }

  @Test
  void batchNonCommunityRowVisibleWithoutRequest() throws Exception {
    // Non-community-scoped rows (community id <= 0) stay visible even with no
    // verifiable caller.
    when(workflow.lookupCheckoutOwner("7"))
        .thenReturn(new PSItemUserInfo("Sites", "", "admin", "Reader"));
    when(workflowHelper.getComponentSummary("7")).thenReturn(summary(0L, 1, 0, -1));
    try (MockedStatic<PSSecurityFilter> filter = Mockito.mockStatic(PSSecurityFilter.class)) {
      filter.when(PSSecurityFilter::getCurrentRequest).thenReturn(null);
      assertEquals(1, adaptor.lookupBatch(base, List.of("7")).size());
    }
  }
  @Test
  void batchUnexpectedFailurePropagatesTo500() throws Exception {
    // Review #6814: a service outage must not masquerade as "not found" (which
    // would silently fall back to permissive visibility). The resource maps the
    // propagated exception to HTTP 500.
    when(workflow.lookupCheckoutOwner("42")).thenThrow(new IllegalStateException("db down"));
    assertThrows(
        IllegalStateException.class, () -> adaptor.lookupBatch(base, List.of("42")));
  }

  @Test
  void batchEmptyIdsIs400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.lookupBatch(base, null));
    assertEquals(400, ex.getResponse().getStatus());
    WebApplicationException empty =
        assertThrows(
            WebApplicationException.class, () -> adaptor.lookupBatch(base, Collections.emptyList()));
    assertEquals(400, empty.getResponse().getStatus());
    assertTrue(true);
  }

  @Test
  void toCheckoutStatusMapping() {
    assertEquals("", ItemIdentityAdaptor.toCheckoutStatus(null, "admin"));
    assertEquals("", ItemIdentityAdaptor.toCheckoutStatus("  ", "admin"));
    assertEquals("Checked Out By Me", ItemIdentityAdaptor.toCheckoutStatus("Admin", "admin"));
    assertEquals("Checked Out", ItemIdentityAdaptor.toCheckoutStatus("editor", "admin"));
    assertEquals("Checked Out", ItemIdentityAdaptor.toCheckoutStatus("editor", null));
  }

  /**
   * Runs a single-id batch lookup with the security filter stubbed to a session carrying the
   * given communities (#6852 fail-closed guard needs a verifiable caller).
   */
  private List<ItemIdentity> lookupWithCommunities(String id, List<String> communities)
      throws Exception {
    try (MockedStatic<PSSecurityFilter> filter = Mockito.mockStatic(PSSecurityFilter.class)) {
      stubSession(filter, communities, null);
      return adaptor.lookupBatch(base, List.of(id));
    }
  }

  /**
   * Stubs the current request/session with the given communities and roles. Roles are only
   * stubbed when non-null: a non-empty community list never consults them, and Mockito
   * strict stubs reject stubbings the code under test does not use.
   */
  private static void stubSession(
      MockedStatic<PSSecurityFilter> filter, List<String> communities, List<String> roles)
      throws Exception {
    PSRequest req = Mockito.mock(PSRequest.class);
    PSUserSession session = Mockito.mock(PSUserSession.class);
    filter.when(PSSecurityFilter::getCurrentRequest).thenReturn(req);
    when(req.getUserSession()).thenReturn(session);
    when(session.getUserCommunities(req)).thenReturn(communities);
    if (roles != null) {
      when(session.getUserRoles()).thenReturn(roles);
    }
  }

  /** Stubs the assignment level, then resolves one identity row (#9666). */
  private Integer assignmentFor(PSAssignmentTypeEnum type, List<String> communities)
      throws Exception {
    when(systemService.getContentAssignmentTypes(anyList())).thenReturn(List.of(type));
    return lookupWithCommunities("42", communities).get(0).getAssignmentType();
  }

  private static PSState stateWithContentValid(String contentValidValue) {
    PSState state = new PSState();
    state.setContentValidValue(contentValidValue);
    return state;
  }

  private static PSComponentSummary summary(
      long contentTypeId, int objectType, int workflowAppId, int communityId) {
    PSComponentSummary summary = new PSComponentSummary();
    summary.setContentTypeId(contentTypeId);
    summary.setObjectType(objectType);
    summary.setWorkflowAppId(workflowAppId);
    summary.setCommunityId(communityId);
    return summary;
  }

  /** Concrete stand-in for the abstract {@link PSValidationException} (unauthorized-id path). */
  private static final class DeniedValidationException extends PSValidationException {
    private static final long serialVersionUID = 1L;

    DeniedValidationException(String message) {
      super(message);
    }
  }
}
