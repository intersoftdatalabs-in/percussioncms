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
package com.percussion.rest.test.apibridge;

import com.percussion.rest.auth.AdminRecoveryRequest;
import com.percussion.rest.auth.AdminRecoveryResponse;
import com.percussion.rest.auth.AdminSsoSessionSummary;
import com.percussion.rest.auth.AdminTotpFactorSummary;
import com.percussion.rest.auth.AdminUserFactorsResponse;
import com.percussion.rest.auth.AdminUserPolicyRequest;
import com.percussion.rest.auth.AdminUserPolicyResponse;
import com.percussion.rest.auth.AuthAccountReadinessSummary;
import com.percussion.rest.auth.AuthMailTestRequest;
import com.percussion.rest.auth.AuthMailTestResult;
import com.percussion.rest.auth.AuthReadinessExport;
import com.percussion.rest.auth.AuthReadinessReport;
import com.percussion.rest.auth.IAuthReadinessAdaptor;
import com.percussion.rest.auth.MfaActionResult;
import com.percussion.rest.auth.PasskeySummary;
import com.percussion.rest.auth.TrustedDeviceSummary;
import com.percussion.rest.sso.SsoLinkedIdentity;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Component;

/** Spring test stub for {@link IAuthReadinessAdaptor} (MainTest / shared rest context). */
@Component
public class TestAuthReadinessAdaptor implements IAuthReadinessAdaptor {

  @Override
  public AuthReadinessReport getReadinessReport() {
    AuthReadinessReport report = new AuthReadinessReport();
    report.setGeneratedAt(Instant.now());
    report.setMfaMode("optional");
    report.setPasswordMinLength(12);
    report.setMailConfigured(false);
    report.setMailSource("UNCONFIGURED");
    report.setOverallStatus("WARN");
    report.setInfraChecks(List.of());
    report.setAccountSummary(new AuthAccountReadinessSummary());
    report.setAccountIssues(List.of());
    return report;
  }

  @Override
  public AuthReadinessExport exportReadinessReport(String format) {
    boolean csv =
        AuthReadinessExport.FORMAT_CSV.equalsIgnoreCase(
            format == null ? "" : format.trim());
    if (csv) {
      return new AuthReadinessExport(
          AuthReadinessExport.FORMAT_CSV,
          AuthReadinessExport.MEDIA_TYPE_CSV,
          "section,item,field,value\r\nreport,,overallStatus,WARN\r\n");
    }
    return new AuthReadinessExport(
        AuthReadinessExport.FORMAT_JSON,
        AuthReadinessExport.MEDIA_TYPE_JSON,
        "{\"schemaVersion\":1,\"report\":{\"overallStatus\":\"WARN\"}}");
  }

  @Override
  public AuthMailTestResult sendTestEmail(AuthMailTestRequest request) {
    String recipient = request != null ? request.getRecipient() : "";
    return new AuthMailTestResult(true, recipient, "TEST_STUB", "Test stub OK");
  }

  @Override
  public AdminRecoveryResponse initiateAdminRecovery(AdminRecoveryRequest request) {
    String target = request != null ? request.getTargetUserName() : "";
    boolean immediate = request != null && request.isResetImmediately();
    return new AdminRecoveryResponse(
        true,
        target,
        immediate ? "IMMEDIATE_MFA_RESET" : "RECOVERY_LINK",
        immediate ? "DIRECT" : "EMAIL",
        "",
        "Test stub OK");
  }

  @Override
  public AdminUserFactorsResponse getAdminUserFactors(String userName) {
    String target = userName != null ? userName : "";
    return new AdminUserFactorsResponse(
        target,
        "INTERNAL",
        "ENROLLED",
        List.of(
            new PasskeySummary(
                "test-passkey-1",
                "Test stub passkey",
                "",
                List.of("internal"),
                false,
                false,
                "2026-01-01T00:00:00Z",
                null)),
        List.of(
            new AdminTotpFactorSummary(
                "test-totp-1",
                "Test stub authenticator",
                "SHA1",
                6,
                30,
                "ACTIVE",
                "2026-01-01T00:00:00Z",
                "2026-01-01T00:01:00Z",
                null)),
        List.of(
            new TrustedDeviceSummary(
                "test-trusted-device-1",
                "Test stub browser",
                "2026-01-02T00:00:00Z",
                "2026-02-01T00:00:00Z",
                null)),
        10L);
  }

  @Override
  public MfaActionResult revokeAdminUserPasskey(String userName, String passkeyId) {
    return new MfaActionResult(true, "Test stub passkey revoked for " + userName + ".");
  }

  @Override
  public MfaActionResult resetAdminUserTotp(String userName) {
    return new MfaActionResult(true, "Test stub TOTP factors reset for " + userName + ".");
  }

  @Override
  public MfaActionResult revokeAdminUserTrustedDevice(String userName, String deviceId) {
    return new MfaActionResult(true, "Test stub trusted device revoked for " + userName + ".");
  }

  @Override
  public MfaActionResult revokeAllAdminUserTrustedDevices(String userName) {
    return new MfaActionResult(true, "Test stub trusted devices revoked for " + userName + ".");
  }

  @Override
  public AdminUserPolicyResponse getAdminUserPolicy(String userName) {
    String target = userName != null ? userName : "";
    return new AdminUserPolicyResponse(
        target, "INTERACTIVE_MFA_REQUIRED", "test-cohort", false);
  }

  @Override
  public AdminUserPolicyResponse updateAdminUserPolicy(
      String userName, AdminUserPolicyRequest request) {
    String target = userName != null ? userName : "";
    String policy =
        request != null && request.getAccountPolicy() != null
            ? request.getAccountPolicy()
            : "INTERACTIVE_MFA_REQUIRED";
    String cohort = request != null ? request.getMfaEnforcementCohort() : null;
    return new AdminUserPolicyResponse(target, policy, cohort, false);
  }

  @Override
  public List<SsoLinkedIdentity> getAdminUserSsoLinks(String userName) {
    SsoLinkedIdentity link = new SsoLinkedIdentity();
    link.setProviderId("test-idp");
    link.setProviderType(com.percussion.rest.sso.SsoProviderType.OIDC);
    link.setSubject("test-subject");
    link.setLinkedAtEpochMs(1_767_225_600_000L);
    return List.of(link);
  }

  @Override
  public MfaActionResult unlinkAdminUserSsoLink(
      String userName, String providerId, String subject) {
    return new MfaActionResult(
        true, "Test stub SSO link unlinked for " + userName + " (" + providerId + ").");
  }

  @Override
  public List<AdminSsoSessionSummary> getAdminUserSsoSessions(String userName) {
    return List.of(
        new AdminSsoSessionSummary(
            "OIDC", "test-idp", "0123abcdef45", 1_767_225_600_000L, 1_767_312_000_000L));
  }

  @Override
  public MfaActionResult revokeAllAdminUserSsoSessions(String userName) {
    return new MfaActionResult(
        true, "Test stub SSO sessions revoked for " + userName + ".");
  }

  @Override
  public MfaActionResult revokeAdminUserSsoSession(String userName, String sessionHandle) {
    return new MfaActionResult(
        true, "Test stub SSO session revoked for " + userName + ".");
  }
}
