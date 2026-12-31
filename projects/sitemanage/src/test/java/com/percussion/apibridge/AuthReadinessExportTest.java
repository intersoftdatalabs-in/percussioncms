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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.rest.auth.AuthAccountReadinessItem;
import com.percussion.rest.auth.AuthAccountReadinessSummary;
import com.percussion.rest.auth.AuthInfraCheck;
import com.percussion.rest.auth.AuthReadinessExport;
import com.percussion.rest.auth.AuthReadinessReport;
import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.mail.IPSAuthMailService;
import com.percussion.services.auth.mail.PSAuthMailConfig.ConfigSource;
import com.percussion.services.auth.readiness.IPSAuthReadinessService;
import com.percussion.services.auth.readiness.PSAuthCheckStatus;
import com.percussion.services.auth.readiness.PSAuthInfraCheck;
import com.percussion.services.auth.readiness.PSAuthInfraReport;
import com.percussion.user.data.PSUser;
import com.percussion.user.data.PSUserList;
import com.percussion.user.data.PSUserProviderType;
import com.percussion.user.service.IPSUserService;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Admin AuthReadiness report export (#9566): format normalization, Admin RBAC before format
 * validation, secret redaction, and RFC 4180 CSV formula-injection neutralization.
 */
@Tag("UnitTest")
class AuthReadinessExportTest {

  private static AuthReadinessReport sampleReport() {
    AuthReadinessReport report = new AuthReadinessReport();
    report.setGeneratedAt(Instant.parse("2026-12-30T12:00:00Z"));
    report.setMfaMode("optional");
    report.setPasswordMinLength(12);
    report.setMailConfigured(true);
    report.setMailSource("SERVER_PROPERTIES");
    report.setClusterKeyFingerprint("sha256:0123456789ab");
    report.setOverallStatus("WARN");
    report.setInfraChecks(
        List.of(
            new AuthInfraCheck(
                "AUTH_MAIL",
                "Auth Mail",
                "FAIL",
                "SMTP password=hunter2 rejected for admin@example.com",
                "Set auth.mail.password=supersecret in server.properties"),
            new AuthInfraCheck(
                "SSO_TOKEN",
                "SSO Token",
                "WARN",
                "Authorization: Bearer eyJhbGciOi.payload.sig; token=abc123; "
                    + "otpauth://totp/CMS:alice?secret=JBSWY3DPEHPK3PXP",
                // mkd-code-review[secrets.heuristic]: false positive (#9566) — test
                // fixture whose literal dummy PEM block proves the exporter masks
                // private keys; recorded in docs/ai-generated/code-reviews/issue-9566-erlang.md.
                "PEM -----BEGIN PRIVATE KEY-----MIIEvQIBADANBg-----END PRIVATE KEY-----")));
    AuthAccountReadinessSummary summary = new AuthAccountReadinessSummary();
    summary.setTotalAccounts(3);
    summary.setInternalAccounts(3);
    summary.setMissingEmailCount(1);
    report.setAccountSummary(summary);

    AuthAccountReadinessItem item = new AuthAccountReadinessItem();
    item.setUserName("=cmd|' /C calc'!A0");
    item.setProviderType("INTERNAL");
    item.setEmail("+evil@example.com");
    item.setEmailVerified(false);
    item.setMfaEnrollmentState("-NONE");
    item.setTotpCount(0);
    item.setPasskeyCount(0);
    item.setRecoveryCodeCount(0);
    item.setIssues(List.of("MISSING_EMAIL", "NO_MFA_ENROLLED"));
    report.setAccountIssues(List.of(item));
    return report;
  }

  @Test
  void normalizeFormatDefaultsBlankToJsonAndRejectsUnknown() {
    assertEquals(AuthReadinessExport.FORMAT_JSON, AuthReadinessExportFormatter.normalizeFormat(null));
    assertEquals(AuthReadinessExport.FORMAT_JSON, AuthReadinessExportFormatter.normalizeFormat("  "));
    assertEquals(AuthReadinessExport.FORMAT_JSON, AuthReadinessExportFormatter.normalizeFormat("JSON"));
    assertEquals(AuthReadinessExport.FORMAT_CSV, AuthReadinessExportFormatter.normalizeFormat(" csv "));
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> AuthReadinessExportFormatter.normalizeFormat("xml"));
    assertTrue(ex.getMessage().contains("json or csv"));
  }

  @Test
  void jsonExportIsRedactedEnvelopeWithReportFields() throws Exception {
    String json = AuthReadinessExportFormatter.toJson(sampleReport());

    // No credential material survives into the JSON body.
    assertFalse(json.contains("hunter2"));
    assertFalse(json.contains("supersecret"));
    assertFalse(json.contains("eyJhbGciOi.payload.sig"));
    assertFalse(json.contains("abc123"));
    assertFalse(json.contains("JBSWY3DPEHPK3PXP"));
    assertFalse(json.contains("MIIEvQIBADANBg"));
    assertFalse(json.contains("otpauth://"));
    // Non-secret identifiers stay readable for support tickets.
    assertTrue(json.contains("admin@example.com"));
    assertTrue(json.contains("sha256:0123456789ab"));
    assertTrue(json.contains("password=********"));

    ObjectMapper mapper = JsonMapper.builder().build();
    JsonNode root = mapper.readTree(json);
    assertEquals(1, root.get("schemaVersion").asInt());
    JsonNode report = root.get("report");
    assertTrue(report.get("infraChecks").isArray());
    assertEquals(2, report.get("infraChecks").size());
    assertTrue(report.get("accountIssues").isArray());
    assertEquals(1, report.get("accountIssues").size());
    assertTrue(report.get("accountSummary").get("totalAccounts").isNumber());
    assertEquals(12, report.get("passwordMinLength").asInt());
  }

  @Test
  void csvExportNeutralizesFormulaPrefixesAndRedactsSecrets() {
    String csv = AuthReadinessExportFormatter.toCsv(sampleReport());
    String[] lines = csv.split("\r\n");
    assertEquals("section,item,field,value", lines[0]);
    assertTrue(csv.endsWith("\r\n"));

    // Report-level rows.
    assertTrue(csv.contains("report,,mfaMode,optional\r\n"));
    assertTrue(csv.contains("report,,passwordMinLength,12\r\n"));
    assertTrue(csv.contains("report,,clusterKeyFingerprint,sha256:0123456789ab\r\n"));
    assertTrue(csv.contains("report,,overallStatus,WARN\r\n"));
    assertTrue(csv.contains("accountSummary,,totalAccounts,3\r\n"));

    // Secrets are redacted before the CSV is emitted.
    assertFalse(csv.contains("hunter2"));
    assertFalse(csv.contains("supersecret"));
    assertFalse(csv.contains("eyJhbGciOi.payload.sig"));
    assertFalse(csv.contains("abc123"));
    assertFalse(csv.contains("JBSWY3DPEHPK3PXP"));
    assertFalse(csv.contains("MIIEvQIBADANBg"));
    assertFalse(csv.contains("otpauth://"));
    assertTrue(csv.contains("SMTP password=******** rejected for admin@example.com"));

    // Formula-leading cells (user, email, enrollment state) are prefixed with a quote.
    assertTrue(csv.contains("accountIssue,'=cmd|' /C calc'!A0,providerType,INTERNAL\r\n"));
    assertTrue(csv.contains("accountIssue,'=cmd|' /C calc'!A0,email,'+evil@example.com\r\n"));
    assertTrue(
        csv.contains("accountIssue,'=cmd|' /C calc'!A0,mfaEnrollmentState,'-NONE\r\n"));
    assertTrue(
        csv.contains(
            "accountIssue,'=cmd|' /C calc'!A0,issues,MISSING_EMAIL|NO_MFA_ENROLLED\r\n"));
  }

  @Test
  void csvEscapesRfc4180FieldsAndNeutralizesEachDangerousPrefix() {
    assertEquals("'=1+1", AuthReadinessExportFormatter.neutralizeFormula("=1+1"));
    assertEquals("'+1", AuthReadinessExportFormatter.neutralizeFormula("+1"));
    assertEquals("'-1", AuthReadinessExportFormatter.neutralizeFormula("-1"));
    assertEquals("'@SUM(A1)", AuthReadinessExportFormatter.neutralizeFormula("@SUM(A1)"));
    assertEquals("'  =1", AuthReadinessExportFormatter.neutralizeFormula("  =1"));
    assertEquals("'\t=1", AuthReadinessExportFormatter.neutralizeFormula("\t=1"));
    assertEquals("'\r=1", AuthReadinessExportFormatter.neutralizeFormula("\r=1"));
    assertEquals("safe value", AuthReadinessExportFormatter.neutralizeFormula("safe value"));

    // Commas, quotes, and newlines force RFC 4180 quoting with doubled quotes.
    assertEquals("\"a,b\"", AuthReadinessExportFormatter.escapeCsvField("a,b"));
    assertEquals("\"say \"\"hi\"\"\"", AuthReadinessExportFormatter.escapeCsvField("say \"hi\""));
    assertEquals("\"line1\nline2\"", AuthReadinessExportFormatter.escapeCsvField("line1\nline2"));
    // Formula neutralization happens before quoting.
    assertEquals("\"'=a,b\"", AuthReadinessExportFormatter.escapeCsvField("=a,b"));
  }

  @Test
  void redactMasksCredentialShapesOnly() {
    assertEquals(
        "password=********", AuthReadinessExportFormatter.redact("password=hunter2"));
    assertEquals(
        "client_secret: ********", AuthReadinessExportFormatter.redact("client_secret: s3cr3t"));
    assertEquals(
        "Authorization: Bearer ********",
        AuthReadinessExportFormatter.redact("Authorization: Bearer abc.def.ghi"));
    assertEquals(
        "[redacted-otpauth]",
        AuthReadinessExportFormatter.redact("otpauth://totp/CMS:alice?secret=ABCD"));
    assertEquals(
        "key=[redacted-private-key]",
        AuthReadinessExportFormatter.redact(
            // mkd-code-review[secrets.heuristic]: false positive (#9566) — redaction
            // test fixture proving PEM private-key blocks are masked.
            "key=-----BEGIN PRIVATE KEY-----AAAA-----END PRIVATE KEY-----"));
    // Non-credential text is untouched.
    assertEquals("admin@example.com", AuthReadinessExportFormatter.redact("admin@example.com"));
    assertEquals(
        "sha256:0123456789ab", AuthReadinessExportFormatter.redact("sha256:0123456789ab"));
    assertEquals("Enabled SCIM tokens: 2", AuthReadinessExportFormatter.redact("Enabled SCIM tokens: 2"));
  }

  @Test
  void adaptorExportRejectsNonAdminBeforeFormatValidationAndServices() {
    IPSAuthReadinessService readiness = mock(IPSAuthReadinessService.class);
    IPSAuthMailService mail = mock(IPSAuthMailService.class);
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);

    AuthReadinessAdaptor editor =
        new AuthReadinessAdaptor(
            readiness, mail, dao, users, () -> List.of("Editor"), () -> "editor1");

    // Even with an invalid format the non-admin sees 403 (SecurityException), not 400.
    assertThrows(
        SecurityException.class, () -> editor.exportReadinessReport("xml"));
    assertThrows(
        SecurityException.class, () -> editor.exportReadinessReport("json"));
    verifyNoInteractions(readiness, mail, dao, users);
  }

  @Test
  void adaptorExportValidatesFormatAfterAdminAndBeforeEvaluatingReport() {
    IPSAuthReadinessService readiness = mock(IPSAuthReadinessService.class);
    IPSAuthMailService mail = mock(IPSAuthMailService.class);
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);

    AuthReadinessAdaptor admin =
        new AuthReadinessAdaptor(
            readiness, mail, dao, users, () -> List.of("Admin"), () -> "admin1");

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> admin.exportReadinessReport("xml"));
    assertTrue(ex.getMessage().contains("json or csv"));
    verify(readiness, never()).evaluateInfrastructure();
  }

  @Test
  void adaptorExportRendersRedactedCsvAndJsonForAdmin() throws Exception {
    IPSAuthReadinessService readiness = mock(IPSAuthReadinessService.class);
    when(readiness.evaluateInfrastructure()).thenReturn(sampleInfra());
    when(readiness.evaluateSsoHealth(any(), any())).thenReturn(List.of());
    when(readiness.evaluateScimHealth(any(), any())).thenReturn(List.of());

    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    when(dao.findAllAccountSecurity()).thenReturn(List.of());
    when(dao.countActiveTotpByUsers()).thenReturn(Map.of());
    when(dao.countActivePasskeysByUsers()).thenReturn(Map.of());
    when(dao.countUnusedRecoveryCodesByUsers()).thenReturn(Map.of());

    IPSUserService users = mock(IPSUserService.class);
    PSUserList list = new PSUserList();
    list.setUsers(List.of("editor1"));
    when(users.getUsers()).thenReturn(list);
    PSUser user = new PSUser();
    user.setName("editor1");
    user.setProviderType(PSUserProviderType.INTERNAL);
    user.setEmail("");
    when(users.find("editor1")).thenReturn(user);

    AuthReadinessAdaptor admin =
        new AuthReadinessAdaptor(
            readiness,
            mock(IPSAuthMailService.class),
            dao,
            users,
            () -> List.of("Admin"),
            () -> "admin1");
    admin.setScimConfigSupplier(() -> new ScimConfigStore.Config(false, List.of()));

    AuthReadinessExport csv = admin.exportReadinessReport("csv");
    assertEquals(AuthReadinessExport.FORMAT_CSV, csv.getFormat());
    assertEquals(AuthReadinessExport.MEDIA_TYPE_CSV, csv.getContentType());
    assertTrue(csv.getBody().startsWith("section,item,field,value\r\n"));
    assertTrue(csv.getBody().contains("infraCheck,AUTH_MAIL,summary,SMTP password=********"));
    assertFalse(csv.getBody().contains("hunter2"));
    assertTrue(csv.getBody().contains("accountIssue,editor1,providerType,INTERNAL\r\n"));

    AuthReadinessExport json = admin.exportReadinessReport(null);
    assertEquals(AuthReadinessExport.FORMAT_JSON, json.getFormat());
    assertEquals(AuthReadinessExport.MEDIA_TYPE_JSON, json.getContentType());
    assertTrue(json.getBody().contains("\"schemaVersion\":1"));
    assertTrue(json.getBody().contains("\"overallStatus\":\"FAIL\""));
    assertTrue(json.getBody().contains("editor1"));
    assertFalse(json.getBody().contains("hunter2"));
  }

  private static PSAuthInfraReport sampleInfra() {
    return new PSAuthInfraReport(
        Instant.parse("2026-12-30T12:00:00Z"),
        "optional",
        12,
        true,
        ConfigSource.SERVER_PROPERTIES,
        "sha256:0123456789ab",
        List.of(
            new PSAuthInfraCheck(
                "AUTH_MAIL",
                "Auth Mail",
                PSAuthCheckStatus.FAIL,
                "SMTP password=hunter2 rejected",
                "Fix auth.mail.password in server.properties")),
        Map.of("PSX_ACCOUNT_SECURITY", true));
  }
}
