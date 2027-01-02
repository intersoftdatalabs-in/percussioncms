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
package com.percussion.rest.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.JacksonContextResolver;
import com.percussion.rest.sso.SsoLinkedIdentity;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.services.auth.mfa.PSStepUpRequiredException;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

@Tag("UnitTest")
class AuthReadinessResourceTest {

  @Test
  void getReadinessDelegatesAndReturnsReport() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    AuthReadinessReport expected = new AuthReadinessReport();
    expected.setMfaMode("optional");
    expected.setOverallStatus("PASS");
    when(adaptor.getReadinessReport()).thenReturn(expected);

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    assertSame(expected, resource.getReadinessReport());
  }

  @Test
  void mapsForbiddenAndMissingAdaptorOnReadiness() {
    IAuthReadinessAdaptor forbidden = mock(IAuthReadinessAdaptor.class);
    when(forbidden.getReadinessReport()).thenThrow(new SecurityException("Admin role required"));
    AuthReadinessResource resForbidden = new AuthReadinessResource(forbidden);
    WebApplicationException ex403 =
        assertThrows(WebApplicationException.class, resForbidden::getReadinessReport);
    assertEquals(403, ex403.getResponse().getStatus());

    IAuthReadinessAdaptor failing = mock(IAuthReadinessAdaptor.class);
    when(failing.getReadinessReport()).thenThrow(new RuntimeException("boom"));
    WebApplicationException ex500 =
        assertThrows(
            WebApplicationException.class,
            () -> new AuthReadinessResource(failing).getReadinessReport());
    assertEquals(500, ex500.getResponse().getStatus());

    WebApplicationException ex503 =
        assertThrows(
            WebApplicationException.class, () -> new AuthReadinessResource().getReadinessReport());
    assertEquals(503, ex503.getResponse().getStatus());
  }

  @Test
  void exportReadinessReportStreamsRedactedAttachmentWithSafeHeaders() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    when(adaptor.exportReadinessReport("json"))
        .thenReturn(
            new AuthReadinessExport(
                AuthReadinessExport.FORMAT_JSON,
                AuthReadinessExport.MEDIA_TYPE_JSON,
                "{\"schemaVersion\":1,\"report\":{}}"));
    when(adaptor.exportReadinessReport("csv"))
        .thenReturn(
            new AuthReadinessExport(
                AuthReadinessExport.FORMAT_CSV,
                AuthReadinessExport.MEDIA_TYPE_CSV,
                "section,item,field,value\r\nreport,,overallStatus,PASS\r\n"));
    when(adaptor.exportReadinessReport(null))
        .thenReturn(
            new AuthReadinessExport(
                AuthReadinessExport.FORMAT_JSON,
                AuthReadinessExport.MEDIA_TYPE_JSON,
                "{\"schemaVersion\":1,\"report\":{}}"));

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);

    jakarta.ws.rs.core.Response jsonResp = resource.exportReadinessReport("json");
    assertEquals(200, jsonResp.getStatus());
    assertEquals("{\"schemaVersion\":1,\"report\":{}}", jsonResp.getEntity());
    assertEquals(
        "attachment; filename=\"auth-readiness-report.json\"",
        jsonResp.getHeaderString("Content-Disposition"));
    assertEquals("no-store", jsonResp.getHeaderString("Cache-Control"));
    assertEquals("nosniff", jsonResp.getHeaderString("X-Content-Type-Options"));
    assertEquals(MediaType.APPLICATION_JSON, jsonResp.getMediaType().toString());

    jakarta.ws.rs.core.Response csvResp = resource.exportReadinessReport("csv");
    assertEquals(200, csvResp.getStatus());
    assertEquals("text/csv", csvResp.getMediaType().toString());
    assertEquals(
        "attachment; filename=\"auth-readiness-report.csv\"",
        csvResp.getHeaderString("Content-Disposition"));
    assertEquals("no-store", csvResp.getHeaderString("Cache-Control"));
    assertEquals(
        "section,item,field,value\r\nreport,,overallStatus,PASS\r\n", csvResp.getEntity());

    // Absent format delegates to the adaptor default (json) — never echoed into a filename.
    jakarta.ws.rs.core.Response defaultResp = resource.exportReadinessReport(null);
    assertEquals(
        "attachment; filename=\"auth-readiness-report.json\"",
        defaultResp.getHeaderString("Content-Disposition"));
  }

  @Test
  void exportReadinessReportMapsStatusesAndRejectsInvalidFormat() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    doThrow(new IllegalArgumentException("format must be json or csv"))
        .when(adaptor)
        .exportReadinessReport("xml");
    doThrow(new SecurityException("Admin role required"))
        .when(adaptor)
        .exportReadinessReport("forbidden");
    doThrow(new RuntimeException("boom")).when(adaptor).exportReadinessReport("broken");
    when(adaptor.exportReadinessReport("empty")).thenReturn(null);

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> resource.exportReadinessReport("xml"))
            .getResponse()
            .getStatus());
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class, () -> resource.exportReadinessReport("forbidden"))
            .getResponse()
            .getStatus());
    assertEquals(
        500,
        assertThrows(WebApplicationException.class, () -> resource.exportReadinessReport("broken"))
            .getResponse()
            .getStatus());
    assertEquals(
        500,
        assertThrows(WebApplicationException.class, () -> resource.exportReadinessReport("empty"))
            .getResponse()
            .getStatus());
    assertEquals(
        503,
        assertThrows(
                WebApplicationException.class,
                () -> new AuthReadinessResource().exportReadinessReport("json"))
            .getResponse()
            .getStatus());
  }

  @Test
  void sendTestEmailValidatesAndMapsStatuses() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    AuthMailTestRequest req = new AuthMailTestRequest("admin@example.com");
    AuthMailTestResult ok = new AuthMailTestResult(true, "admin@example.com", "SERVER_PROPERTIES", "OK");
    when(adaptor.sendTestEmail(req)).thenReturn(ok);

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    assertSame(ok, resource.sendTestEmail(req));

    WebApplicationException exNull =
        assertThrows(WebApplicationException.class, () -> resource.sendTestEmail(null));
    assertEquals(400, exNull.getResponse().getStatus());

    doThrow(new IllegalArgumentException("bad recipient")).when(adaptor).sendTestEmail(req);
    WebApplicationException ex400 =
        assertThrows(WebApplicationException.class, () -> resource.sendTestEmail(req));
    assertEquals(400, ex400.getResponse().getStatus());

    doThrow(new SecurityException("Admin role required")).when(adaptor).sendTestEmail(req);
    WebApplicationException ex403 =
        assertThrows(WebApplicationException.class, () -> resource.sendTestEmail(req));
    assertEquals(403, ex403.getResponse().getStatus());

    doThrow(new RuntimeException("unexpected")).when(adaptor).sendTestEmail(req);
    WebApplicationException ex500 =
        assertThrows(WebApplicationException.class, () -> resource.sendTestEmail(req));
    assertEquals(500, ex500.getResponse().getStatus());

    WebApplicationException ex503 =
        assertThrows(
            WebApplicationException.class, () -> new AuthReadinessResource().sendTestEmail(req));
    assertEquals(503, ex503.getResponse().getStatus());
  }

  @Test
  void jacksonContextResolverUsesWrapRootValueAndArrayShape() {
    ObjectMapper mapper = new JacksonContextResolver().getContext(AuthReadinessReport.class);
    ObjectMapper treeMapper = JsonMapper.builder().build();

    AuthReadinessReport report = new AuthReadinessReport();
    report.setGeneratedAt(Instant.parse("2026-11-19T00:00:00Z"));
    report.setMfaMode("optional");
    report.setPasswordMinLength(12);
    report.setMailConfigured(true);
    report.setMailSource("SERVER_PROPERTIES");
    report.setOverallStatus("PASS");
    report.setInfraChecks(
        List.of(new AuthInfraCheck("AUTH_MAIL", "Auth Mail", "PASS", "Configured", "")));

    AuthAccountReadinessItem item = new AuthAccountReadinessItem();
    item.setUserName("editor1");
    item.setProviderType("INTERNAL");
    item.setIssues(List.of("MISSING_EMAIL"));
    report.setAccountIssues(List.of(item));

    String json = mapper.writeValueAsString(report);
    JsonNode root = treeMapper.readTree(json);
    assertTrue(root.has("AuthReadinessReport"));
    JsonNode inner = root.get("AuthReadinessReport");
    assertTrue(inner.get("infraChecks").isArray());
    assertTrue(inner.get("accountIssues").isArray());

    AuthMailTestRequest decoded =
        mapper.readValue(
            "{\"AuthMailTestRequest\":{\"recipient\":\"admin@example.com\"}}",
            AuthMailTestRequest.class);
    assertEquals("admin@example.com", decoded.getRecipient());

    String resultJson =
        mapper.writeValueAsString(
            new AuthMailTestResult(true, "admin@example.com", "SERVER_PROPERTIES", "Sent"));
    assertTrue(treeMapper.readTree(resultJson).has("AuthMailTestResult"));
  }

  @Test
  void initiateAdminRecoveryDelegatesAndMapsHttpStatuses() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    AdminRecoveryRequest req =
        new AdminRecoveryRequest("editor1", "Verified via video call #101", false);
    AdminRecoveryResponse ok =
        new AdminRecoveryResponse(
            true,
            "editor1",
            "RECOVERY_LINK",
            "EMAIL",
            "2026-11-19T03:00:00Z",
            "Sent");
    when(adaptor.initiateAdminRecovery(req)).thenReturn(ok);

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    assertSame(ok, resource.initiateAdminRecovery(req));

    WebApplicationException exNull =
        assertThrows(WebApplicationException.class, () -> resource.initiateAdminRecovery(null));
    assertEquals(400, exNull.getResponse().getStatus());

    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(adaptor)
        .initiateAdminRecovery(req);
    WebApplicationException ex428 =
        assertThrows(WebApplicationException.class, () -> resource.initiateAdminRecovery(req));
    assertEquals(428, ex428.getResponse().getStatus());

    doThrow(new SecurityException("Admin role required")).when(adaptor).initiateAdminRecovery(req);
    WebApplicationException ex403 =
        assertThrows(WebApplicationException.class, () -> resource.initiateAdminRecovery(req));
    assertEquals(403, ex403.getResponse().getStatus());

    doThrow(new IllegalStateException("No verified email")).when(adaptor).initiateAdminRecovery(req);
    WebApplicationException ex409 =
        assertThrows(WebApplicationException.class, () -> resource.initiateAdminRecovery(req));
    assertEquals(409, ex409.getResponse().getStatus());
  }

  @Test
  void adminUserFactorsDelegateAndMapStatuses() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    AdminUserFactorsResponse expected = new AdminUserFactorsResponse();
    expected.setUserName("alice");
    when(adaptor.getAdminUserFactors("alice")).thenReturn(expected);

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    assertSame(expected, resource.getAdminUserFactors("alice"));

    doThrow(new SecurityException("Admin role required")).when(adaptor).getAdminUserFactors("alice");
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, () -> resource.getAdminUserFactors("alice"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalArgumentException("Target user not found: ghost"))
        .when(adaptor)
        .getAdminUserFactors("ghost");
    assertEquals(
        404,
        assertThrows(WebApplicationException.class, () -> resource.getAdminUserFactors("ghost"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalArgumentException("userName is required"))
        .when(adaptor)
        .getAdminUserFactors("");
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> resource.getAdminUserFactors(""))
            .getResponse()
            .getStatus());

    assertEquals(
        503,
        assertThrows(
                WebApplicationException.class,
                () -> new AuthReadinessResource().getAdminUserFactors("alice"))
            .getResponse()
            .getStatus());
  }

  @Test
  void revokeAdminUserPasskeyMapsStepUpNotFoundAndConflict() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    MfaActionResult ok = new MfaActionResult(true, "Passkey revoked for user alice.");
    when(adaptor.revokeAdminUserPasskey("alice", "pk-1")).thenReturn(ok);

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    assertSame(ok, resource.revokeAdminUserPasskey("alice", "pk-1"));

    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(adaptor)
        .revokeAdminUserPasskey("alice", "pk-1");
    assertEquals(
        428,
        assertThrows(
                WebApplicationException.class, () -> resource.revokeAdminUserPasskey("alice", "pk-1"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalArgumentException("Passkey not found for target user: alice"))
        .when(adaptor)
        .revokeAdminUserPasskey("alice", "pk-1");
    assertEquals(
        404,
        assertThrows(
                WebApplicationException.class, () -> resource.revokeAdminUserPasskey("alice", "pk-1"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalStateException("MFA service is unavailable"))
        .when(adaptor)
        .revokeAdminUserPasskey("alice", "pk-1");
    assertEquals(
        409,
        assertThrows(
                WebApplicationException.class, () -> resource.revokeAdminUserPasskey("alice", "pk-1"))
            .getResponse()
            .getStatus());
  }

  @Test
  void adminUserPolicyDelegateAndMapEnrichedStatuses() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    AdminUserPolicyResponse expected =
        new AdminUserPolicyResponse(
            "alice",
            "INTERNAL",
            "SSO_EXTERNAL_MFA",
            "pilot-2026",
            "ENROLLED",
            false,
            "2026-01-01T00:00:00Z");
    when(adaptor.getAdminUserPolicy("alice")).thenReturn(expected);
    AdminUserPolicyRequest updateReq =
        new AdminUserPolicyRequest("SSO_EXTERNAL_MFA", "pilot-2026");
    when(adaptor.updateAdminUserPolicy("alice", updateReq)).thenReturn(expected);

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    assertSame(expected, resource.getAdminUserPolicy("alice"));
    assertSame(expected, resource.updateAdminUserPolicy("alice", updateReq));

    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> resource.updateAdminUserPolicy("alice", null))
            .getResponse()
            .getStatus());

    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(adaptor)
        .updateAdminUserPolicy("alice", updateReq);
    assertEquals(
        428,
        assertThrows(
                WebApplicationException.class,
                () -> resource.updateAdminUserPolicy("alice", updateReq))
            .getResponse()
            .getStatus());

    doThrow(new IllegalArgumentException("Target user not found: ghost"))
        .when(adaptor)
        .updateAdminUserPolicy("ghost", updateReq);
    assertEquals(
        404,
        assertThrows(
                WebApplicationException.class,
                () -> resource.updateAdminUserPolicy("ghost", updateReq))
            .getResponse()
            .getStatus());

    doThrow(new IllegalArgumentException("accountPolicy must be one of ..."))
        .when(adaptor)
        .updateAdminUserPolicy("alice", updateReq);
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () -> resource.updateAdminUserPolicy("alice", updateReq))
            .getResponse()
            .getStatus());

    doThrow(new IllegalStateException("System service accounts keep forced policy"))
        .when(adaptor)
        .updateAdminUserPolicy("alice", updateReq);
    assertEquals(
        409,
        assertThrows(
                WebApplicationException.class,
                () -> resource.updateAdminUserPolicy("alice", updateReq))
            .getResponse()
            .getStatus());

    doThrow(new SecurityException("Admin role required"))
        .when(adaptor)
        .getAdminUserPolicy("alice");
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, () -> resource.getAdminUserPolicy("alice"))
            .getResponse()
            .getStatus());

    assertEquals(
        503,
        assertThrows(
                WebApplicationException.class,
                () -> new AuthReadinessResource().getAdminUserPolicy("alice"))
            .getResponse()
            .getStatus());
    assertEquals(
        503,
        assertThrows(
                WebApplicationException.class,
                () -> new AuthReadinessResource().updateAdminUserPolicy("alice", updateReq))
            .getResponse()
            .getStatus());
  }

  @Test
  void resetAdminUserTotpDelegatesAndMapsNotFound() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    MfaActionResult ok = new MfaActionResult(true, "TOTP factors reset for user alice.");
    when(adaptor.resetAdminUserTotp("alice")).thenReturn(ok);

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    assertSame(ok, resource.resetAdminUserTotp("alice"));

    doThrow(new IllegalArgumentException("Target user not found: ghost"))
        .when(adaptor)
        .resetAdminUserTotp("ghost");
    assertEquals(
        404,
        assertThrows(WebApplicationException.class, () -> resource.resetAdminUserTotp("ghost"))
            .getResponse()
            .getStatus());

    doThrow(new SecurityException("Admin role required")).when(adaptor).resetAdminUserTotp("alice");
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, () -> resource.resetAdminUserTotp("alice"))
            .getResponse()
            .getStatus());
  }

  @Test
  void revokeAdminUserTrustedDevicesDelegateAndMapStatuses() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    MfaActionResult ok = new MfaActionResult(true, "Trusted device revoked for user alice.");
    when(adaptor.revokeAdminUserTrustedDevice("alice", "td-1")).thenReturn(ok);
    when(adaptor.revokeAllAdminUserTrustedDevices("alice"))
        .thenReturn(new MfaActionResult(true, "All trusted devices revoked for user alice."));

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    assertSame(ok, resource.revokeAdminUserTrustedDevice("alice", "td-1"));
    assertEquals(
        true, resource.revokeAllAdminUserTrustedDevices("alice").isSuccess());

    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(adaptor)
        .revokeAdminUserTrustedDevice("alice", "td-1");
    assertEquals(
        428,
        assertThrows(
                WebApplicationException.class,
                () -> resource.revokeAdminUserTrustedDevice("alice", "td-1"))
            .getResponse()
            .getStatus());

    doThrow(new SecurityException("Admin role required"))
        .when(adaptor)
        .revokeAllAdminUserTrustedDevices("alice");
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class,
                () -> resource.revokeAllAdminUserTrustedDevices("alice"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalArgumentException("Trusted device not found for target user: alice"))
        .when(adaptor)
        .revokeAdminUserTrustedDevice("alice", "td-1");
    assertEquals(
        404,
        assertThrows(
                WebApplicationException.class,
                () -> resource.revokeAdminUserTrustedDevice("alice", "td-1"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalStateException("MFA service is unavailable"))
        .when(adaptor)
        .revokeAdminUserTrustedDevice("alice", "td-1");
    assertEquals(
        409,
        assertThrows(
                WebApplicationException.class,
                () -> resource.revokeAdminUserTrustedDevice("alice", "td-1"))
            .getResponse()
            .getStatus());

    assertEquals(
        503,
        assertThrows(
                WebApplicationException.class,
                () -> new AuthReadinessResource().revokeAdminUserTrustedDevice("alice", "td-1"))
            .getResponse()
            .getStatus());
  }

  @Test
  void adminUserPolicyGetAndPutDelegateAndMapStatuses() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    AdminUserPolicyResponse current =
        new AdminUserPolicyResponse(
            "alice", "INTERACTIVE_MFA_REQUIRED", "pilot", false);
    when(adaptor.getAdminUserPolicy("alice")).thenReturn(current);
    AdminUserPolicyRequest req =
        new AdminUserPolicyRequest("SSO_EXTERNAL_MFA", "pilot");
    AdminUserPolicyResponse updated =
        new AdminUserPolicyResponse("alice", "SSO_EXTERNAL_MFA", "pilot", false);
    when(adaptor.updateAdminUserPolicy("alice", req)).thenReturn(updated);

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    assertSame(current, resource.getAdminUserPolicy("alice"));
    assertSame(updated, resource.updateAdminUserPolicy("alice", req));

    // GET status mapping.
    doThrow(new SecurityException("Admin role required")).when(adaptor).getAdminUserPolicy("alice");
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, () -> resource.getAdminUserPolicy("alice"))
            .getResponse()
            .getStatus());
    doThrow(new IllegalArgumentException("Target user not found: ghost"))
        .when(adaptor)
        .getAdminUserPolicy("ghost");
    assertEquals(
        404,
        assertThrows(WebApplicationException.class, () -> resource.getAdminUserPolicy("ghost"))
            .getResponse()
            .getStatus());
    assertEquals(
        503,
        assertThrows(
                WebApplicationException.class, () -> new AuthReadinessResource().getAdminUserPolicy("alice"))
            .getResponse()
            .getStatus());

    // PUT status mapping.
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> resource.updateAdminUserPolicy("alice", null))
            .getResponse()
            .getStatus());
    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(adaptor)
        .updateAdminUserPolicy("alice", req);
    assertEquals(
        428,
        assertThrows(WebApplicationException.class, () -> resource.updateAdminUserPolicy("alice", req))
            .getResponse()
            .getStatus());
    doThrow(new SecurityException("Admin role required"))
        .when(adaptor)
        .updateAdminUserPolicy("alice", req);
    assertEquals(
        403,
        assertThrows(WebApplicationException.class, () -> resource.updateAdminUserPolicy("alice", req))
            .getResponse()
            .getStatus());
    doThrow(new IllegalArgumentException("accountPolicy must be one of ..."))
        .when(adaptor)
        .updateAdminUserPolicy("alice", req);
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> resource.updateAdminUserPolicy("alice", req))
            .getResponse()
            .getStatus());
    doThrow(new IllegalArgumentException("Target user not found: ghost"))
        .when(adaptor)
        .updateAdminUserPolicy("ghost", req);
    assertEquals(
        404,
        assertThrows(WebApplicationException.class, () -> resource.updateAdminUserPolicy("ghost", req))
            .getResponse()
            .getStatus());
    doThrow(new IllegalStateException("Account policy was modified concurrently"))
        .when(adaptor)
        .updateAdminUserPolicy("alice", req);
    assertEquals(
        409,
        assertThrows(WebApplicationException.class, () -> resource.updateAdminUserPolicy("alice", req))
            .getResponse()
            .getStatus());
  }

  @Test
  void getAdminUserSsoLinksDelegatesAndMapsStatuses() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    SsoLinkedIdentity link = new SsoLinkedIdentity();
    link.setProviderId("corp");
    link.setProviderType(SsoProviderType.OIDC);
    link.setSubject("sub-123");
    link.setLinkedAtEpochMs(1_767_225_600_000L);
    when(adaptor.getAdminUserSsoLinks("alice")).thenReturn(List.of(link));

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    List<SsoLinkedIdentity> links = resource.getAdminUserSsoLinks("alice");
    assertEquals(1, links.size());
    assertEquals("corp", links.get(0).getProviderId());
    assertEquals("sub-123", links.get(0).getSubject());

    when(adaptor.getAdminUserSsoLinks("empty")).thenReturn(null);
    assertEquals(List.of(), resource.getAdminUserSsoLinks("empty"));

    doThrow(new SecurityException("Admin role required"))
        .when(adaptor)
        .getAdminUserSsoLinks("alice");
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class, () -> resource.getAdminUserSsoLinks("alice"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalArgumentException("Target user not found: ghost"))
        .when(adaptor)
        .getAdminUserSsoLinks("ghost");
    assertEquals(
        404,
        assertThrows(
                WebApplicationException.class, () -> resource.getAdminUserSsoLinks("ghost"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalArgumentException("userName is required"))
        .when(adaptor)
        .getAdminUserSsoLinks("");
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class, () -> resource.getAdminUserSsoLinks(""))
            .getResponse()
            .getStatus());

    doThrow(new RuntimeException("boom")).when(adaptor).getAdminUserSsoLinks("error");
    assertEquals(
        500,
        assertThrows(
                WebApplicationException.class, () -> resource.getAdminUserSsoLinks("error"))
            .getResponse()
            .getStatus());

    assertEquals(
        503,
        assertThrows(
                WebApplicationException.class,
                () -> new AuthReadinessResource().getAdminUserSsoLinks("alice"))
            .getResponse()
            .getStatus());
  }

  @Test
  void unlinkAdminUserSsoLinkDelegatesAndMapsStatuses() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    MfaActionResult ok = new MfaActionResult(true, "SSO account link unlinked for user alice.");
    when(adaptor.unlinkAdminUserSsoLink("alice", "corp", "sub-1")).thenReturn(ok);

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    assertSame(ok, resource.unlinkAdminUserSsoLink("alice", "corp", "sub-1"));
    verify(adaptor).unlinkAdminUserSsoLink("alice", "corp", "sub-1");

    // Blank/absent provider or subject is rejected before touching the adaptor.
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () -> resource.unlinkAdminUserSsoLink("alice", "corp", " "))
            .getResponse()
            .getStatus());
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () -> resource.unlinkAdminUserSsoLink("alice", " ", "sub-1"))
            .getResponse()
            .getStatus());

    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(adaptor)
        .unlinkAdminUserSsoLink("alice", "corp", "sub-1");
    assertEquals(
        428,
        assertThrows(
                WebApplicationException.class,
                () -> resource.unlinkAdminUserSsoLink("alice", "corp", "sub-1"))
            .getResponse()
            .getStatus());

    doThrow(new SecurityException("Admin role required"))
        .when(adaptor)
        .unlinkAdminUserSsoLink("alice", "corp", "sub-1");
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class,
                () -> resource.unlinkAdminUserSsoLink("alice", "corp", "sub-1"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalArgumentException("SSO account link not found for target user: alice"))
        .when(adaptor)
        .unlinkAdminUserSsoLink("alice", "corp", "sub-1");
    assertEquals(
        404,
        assertThrows(
                WebApplicationException.class,
                () -> resource.unlinkAdminUserSsoLink("alice", "corp", "sub-1"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalArgumentException("Invalid identity provider id"))
        .when(adaptor)
        .unlinkAdminUserSsoLink("alice", "corp", "sub-1");
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () -> resource.unlinkAdminUserSsoLink("alice", "corp", "sub-1"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalStateException("SSO account-link service is unavailable"))
        .when(adaptor)
        .unlinkAdminUserSsoLink("alice", "corp", "sub-1");
    assertEquals(
        409,
        assertThrows(
                WebApplicationException.class,
                () -> resource.unlinkAdminUserSsoLink("alice", "corp", "sub-1"))
            .getResponse()
            .getStatus());

    doThrow(new RuntimeException("boom"))
        .when(adaptor)
        .unlinkAdminUserSsoLink("alice", "corp", "sub-1");
    assertEquals(
        500,
        assertThrows(
                WebApplicationException.class,
                () -> resource.unlinkAdminUserSsoLink("alice", "corp", "sub-1"))
            .getResponse()
            .getStatus());

    assertEquals(
        503,
        assertThrows(
                WebApplicationException.class,
                () -> new AuthReadinessResource().unlinkAdminUserSsoLink("alice", "corp", "sub-1"))
            .getResponse()
            .getStatus());
  }

  @Test
  void getAdminUserSsoSessionsDelegatesAndMapsStatuses() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    AdminSsoSessionSummary session =
        new AdminSsoSessionSummary(
            "OIDC", "corp", "0123abcdef45", 1_767_225_600_000L, 1_767_312_000_000L);
    when(adaptor.getAdminUserSsoSessions("alice")).thenReturn(List.of(session));

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    List<AdminSsoSessionSummary> sessions = resource.getAdminUserSsoSessions("alice");
    assertEquals(1, sessions.size());
    assertEquals("OIDC", sessions.get(0).getProtocol());
    assertEquals("corp", sessions.get(0).getProviderId());
    assertEquals("0123abcdef45", sessions.get(0).getRegistrationIdHashPrefix());
    assertEquals(1_767_225_600_000L, sessions.get(0).getCreatedAtEpochMs());

    when(adaptor.getAdminUserSsoSessions("empty")).thenReturn(null);
    assertEquals(List.of(), resource.getAdminUserSsoSessions("empty"));

    doThrow(new SecurityException("Admin role required"))
        .when(adaptor)
        .getAdminUserSsoSessions("alice");
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class, () -> resource.getAdminUserSsoSessions("alice"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalArgumentException("Target user not found: ghost"))
        .when(adaptor)
        .getAdminUserSsoSessions("ghost");
    assertEquals(
        404,
        assertThrows(
                WebApplicationException.class, () -> resource.getAdminUserSsoSessions("ghost"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalArgumentException("userName is required"))
        .when(adaptor)
        .getAdminUserSsoSessions("");
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class, () -> resource.getAdminUserSsoSessions(""))
            .getResponse()
            .getStatus());

    assertEquals(
        503,
        assertThrows(
                WebApplicationException.class,
                () -> new AuthReadinessResource().getAdminUserSsoSessions("alice"))
            .getResponse()
            .getStatus());
  }

  @Test
  void revokeAllAdminUserSsoSessionsDelegatesAndMapsStatuses() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    MfaActionResult ok =
        new MfaActionResult(true, "Signed out 2 active SSO sessions for user alice everywhere.");
    when(adaptor.revokeAllAdminUserSsoSessions("alice")).thenReturn(ok);

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    assertSame(ok, resource.revokeAllAdminUserSsoSessions("alice"));
    verify(adaptor).revokeAllAdminUserSsoSessions("alice");

    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(adaptor)
        .revokeAllAdminUserSsoSessions("alice");
    assertEquals(
        428,
        assertThrows(
                WebApplicationException.class,
                () -> resource.revokeAllAdminUserSsoSessions("alice"))
            .getResponse()
            .getStatus());

    doThrow(new SecurityException("Admin role required"))
        .when(adaptor)
        .revokeAllAdminUserSsoSessions("alice");
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class,
                () -> resource.revokeAllAdminUserSsoSessions("alice"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalArgumentException("Target user not found: alice"))
        .when(adaptor)
        .revokeAllAdminUserSsoSessions("alice");
    assertEquals(
        404,
        assertThrows(
                WebApplicationException.class,
                () -> resource.revokeAllAdminUserSsoSessions("alice"))
            .getResponse()
            .getStatus());

    doThrow(
            new IllegalArgumentException(
                "System service accounts cannot be signed out here; their service sessions are"
                    + " not interactive SSO sessions."))
        .when(adaptor)
        .revokeAllAdminUserSsoSessions("alice");
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () -> resource.revokeAllAdminUserSsoSessions("alice"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalStateException("SSO session store is unavailable"))
        .when(adaptor)
        .revokeAllAdminUserSsoSessions("alice");
    assertEquals(
        409,
        assertThrows(
                WebApplicationException.class,
                () -> resource.revokeAllAdminUserSsoSessions("alice"))
            .getResponse()
            .getStatus());

    assertEquals(
        503,
        assertThrows(
                WebApplicationException.class,
                () -> new AuthReadinessResource().revokeAllAdminUserSsoSessions("alice"))
            .getResponse()
            .getStatus());
  }

  @Test
  void revokeAdminUserSsoSessionDelegatesAndMapsStatuses() {
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    MfaActionResult ok = new MfaActionResult(true, "Revoked 1 active SSO session for user alice.");
    when(adaptor.revokeAdminUserSsoSession("alice", "abcdef012345")).thenReturn(ok);

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    assertSame(ok, resource.revokeAdminUserSsoSession("alice", "abcdef012345"));
    verify(adaptor).revokeAdminUserSsoSession("alice", "abcdef012345");

    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(adaptor)
        .revokeAdminUserSsoSession("alice", "abcdef012345");
    assertEquals(
        428,
        assertThrows(
                WebApplicationException.class,
                () -> resource.revokeAdminUserSsoSession("alice", "abcdef012345"))
            .getResponse()
            .getStatus());

    doThrow(new SecurityException("Admin role required"))
        .when(adaptor)
        .revokeAdminUserSsoSession("alice", "abcdef012345");
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class,
                () -> resource.revokeAdminUserSsoSession("alice", "abcdef012345"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalArgumentException("SSO session not found for user alice"))
        .when(adaptor)
        .revokeAdminUserSsoSession("alice", "abcdef012345");
    assertEquals(
        404,
        assertThrows(
                WebApplicationException.class,
                () -> resource.revokeAdminUserSsoSession("alice", "abcdef012345"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalArgumentException("Valid session handle is required"))
        .when(adaptor)
        .revokeAdminUserSsoSession("alice", "bad!");
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () -> resource.revokeAdminUserSsoSession("alice", "bad!"))
            .getResponse()
            .getStatus());

    doThrow(new IllegalStateException("Session handle matches multiple sessions"))
        .when(adaptor)
        .revokeAdminUserSsoSession("alice", "abcdef012345");
    assertEquals(
        409,
        assertThrows(
                WebApplicationException.class,
                () -> resource.revokeAdminUserSsoSession("alice", "abcdef012345"))
            .getResponse()
            .getStatus());

    assertEquals(
        503,
        assertThrows(
                WebApplicationException.class,
                () -> new AuthReadinessResource().revokeAdminUserSsoSession("alice", "abcdef012345"))
            .getResponse()
            .getStatus());
  }

  @Test
  void revokeAllAdminUserSsoSessionsMapsPendingLoginCancellationFailureToRetryable409() {
    // #9751: the adaptor surfaces a failed pending-login-tx cancellation as
    // IllegalStateException; the resource must answer a retryable 409, never a 200 success.
    IAuthReadinessAdaptor adaptor = mock(IAuthReadinessAdaptor.class);
    doThrow(
            new IllegalStateException(
                "Failed to cancel pending login transactions for user alice; the force sign-out"
                    + " did not fully complete — retry it."))
        .when(adaptor)
        .revokeAllAdminUserSsoSessions("alice");

    AuthReadinessResource resource = new AuthReadinessResource(adaptor);
    WebApplicationException thrown =
        assertThrows(
            WebApplicationException.class, () -> resource.revokeAllAdminUserSsoSessions("alice"));

    assertEquals(409, thrown.getResponse().getStatus());
  }
}
