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
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.intsof.percussioncms.auditlog.AuditModule;
import com.intsof.percussioncms.auditlog.AuditRecord;
import com.intsof.percussioncms.auditlog.DefaultAuditLogService;
import com.intsof.percussioncms.auditlog.spi.ConcurrentMemoryAuditLogRepository;
import com.percussion.rest.auth.MfaActionResult;
import com.percussion.rest.sso.SsoLinkedIdentity;
import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.account.IPSAccountSecurityService;
import com.percussion.services.auth.mail.IPSAuthMailService;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.mfa.PSStepUpRequiredException;
import com.percussion.services.auth.readiness.IPSAuthReadinessService;
import com.percussion.services.auth.recovery.IPSAccountRecoveryService;
import com.percussion.user.data.PSUser;
import com.percussion.user.data.PSUserProviderType;
import com.percussion.user.service.IPSUserService;
import jakarta.servlet.http.HttpSession;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Admin SSO account-link inspector and force-unlink (#9401, parent #8977): Admin RBAC, strict
 * provider/subject validation, recent Admin step-up MFA, selective removal, and structured audit
 * attribution without leaking raw subjects.
 */
@Tag("UnitTest")
class AuthReadinessAdaptorSsoLinksTest {

  @TempDir Path tempDir;

  private SsoAccountLinkService links;
  private IPSAuthSecurityDao dao;
  private IPSUserService users;
  private IPSMfaService mfa;
  private HttpSession session;

  @BeforeEach
  void setUp() {
    links = new SsoAccountLinkService(() -> tempDir.resolve("account-links.json"));
    dao = mock(IPSAuthSecurityDao.class);
    users = mock(IPSUserService.class);
    mfa = mock(IPSMfaService.class);
    session = mock(HttpSession.class);
  }

  @AfterEach
  void resetAuditHolder() {
    DefaultAuditLogService.Holder.resetToDefault();
  }

  private static PSUser user(String name) {
    PSUser user = new PSUser();
    user.setName(name);
    user.setProviderType(PSUserProviderType.INTERNAL);
    user.setEmail(name + "@example.com");
    return user;
  }

  private AuthReadinessAdaptor adaptor(List<String> roles, String currentUser) {
    AuthReadinessAdaptor adaptor =
        new AuthReadinessAdaptor(
            mock(IPSAuthReadinessService.class),
            mock(IPSAuthMailService.class),
            dao,
            users,
            mock(IPSAccountRecoveryService.class),
            mfa,
            mock(IPSAccountSecurityService.class),
            () -> roles,
            () -> currentUser,
            () -> session,
            () -> "10.0.0.1");
    adaptor.setSsoAccountLinkService(links);
    return adaptor;
  }

  private ConcurrentMemoryAuditLogRepository captureAudit() {
    ConcurrentMemoryAuditLogRepository repo = new ConcurrentMemoryAuditLogRepository();
    DefaultAuditLogService.Holder.set(DefaultAuditLogService.create(repo));
    return repo;
  }

  @Test
  void rejectsNonAdminBeforeTouchingServices() {
    AuthReadinessAdaptor editor = adaptor(List.of("Editor"), "editor1");

    assertThrows(SecurityException.class, () -> editor.getAdminUserSsoLinks("alice"));
    assertThrows(
        SecurityException.class,
        () -> editor.unlinkAdminUserSsoLink("alice", "corp", "sub-1"));
    verifyNoInteractions(dao, users, mfa);
  }

  @Test
  void listsTargetUserLinksSortedMetadataOnly() throws Exception {
    links.link("corp", "OIDC", "sub-1", "alice");
    links.link("acme", "SAML", "name-id-2", "alice");
    links.link("corp", "OIDC", "sub-other", "bob");
    when(users.find("alice")).thenReturn(user("alice"));

    AuthReadinessAdaptor admin = adaptor(List.of("Admin"), "admin1");
    List<SsoLinkedIdentity> out = admin.getAdminUserSsoLinks("alice");

    assertEquals(2, out.size());
    assertEquals("acme", out.get(0).getProviderId());
    assertEquals("SAML", String.valueOf(out.get(0).getProviderType()));
    assertEquals("name-id-2", out.get(0).getSubject());
    assertTrue(out.get(0).getLinkedAtEpochMs() > 0);
    assertEquals("corp", out.get(1).getProviderId());
    assertEquals("sub-1", out.get(1).getSubject());
    // Only the target's links are returned; another user's subject never crosses.
    assertFalse(out.stream().anyMatch(l -> "sub-other".equals(l.getSubject())));

    when(users.find("ghost")).thenReturn(null);
    IllegalArgumentException missing =
        assertThrows(
            IllegalArgumentException.class, () -> admin.getAdminUserSsoLinks("ghost"));
    assertTrue(missing.getMessage().contains("not found"));
  }

  @Test
  void listingDegradesToEmptyWhenLinkServiceUnavailable() throws Exception {
    when(users.find("alice")).thenReturn(user("alice"));
    AuthReadinessAdaptor admin =
        new AuthReadinessAdaptor(
            mock(IPSAuthReadinessService.class),
            mock(IPSAuthMailService.class),
            dao,
            users,
            mock(IPSAccountRecoveryService.class),
            mfa,
            mock(IPSAccountSecurityService.class),
            () -> List.of("Admin"),
            () -> "admin1",
            () -> session,
            () -> "10.0.0.1");

    assertEquals(List.of(), admin.getAdminUserSsoLinks("alice"));
  }

  @Test
  void unlinkRequiresStepUpValidationAndRemovesOnlyTheTargetLink() throws Exception {
    links.link("corp", "OIDC", "sub-1", "alice");
    links.link("corp", "OIDC", "sub-2", "alice");
    links.link("corp", "OIDC", "sub-bob", "bob");
    when(users.find("alice")).thenReturn(user("alice"));
    when(users.find("admin1")).thenReturn(user("admin1"));

    AuthReadinessAdaptor admin = adaptor(List.of("Admin"), "admin1");

    // Step-up missing: nothing is removed.
    doThrow(new PSStepUpRequiredException("Step-up required"))
        .when(mfa)
        .requireStepUp("admin1", session);
    assertThrows(
        PSStepUpRequiredException.class,
        () -> admin.unlinkAdminUserSsoLink("alice", "corp", "sub-3"));
    assertEquals(2, links.linksForUser("alice").size());

    // Unenrolled administrator: blocked with a conflict until an MFA factor is enrolled.
    doThrow(new IllegalStateException("Enroll an MFA factor before making this security change."))
        .when(mfa)
        .requireStepUp("admin1", session);
    assertThrows(
        IllegalStateException.class,
        () -> admin.unlinkAdminUserSsoLink("alice", "corp", "sub-1"));
    assertEquals(2, links.linksForUser("alice").size());

    // Step-up satisfied; self-target and invalid input are rejected before any mutation.
    org.mockito.Mockito.doNothing().when(mfa).requireStepUp("admin1", session);
    assertThrows(
        IllegalArgumentException.class,
        () -> admin.unlinkAdminUserSsoLink("admin1", "corp", "sub-1"));
    assertThrows(
        IllegalArgumentException.class,
        () -> admin.unlinkAdminUserSsoLink("alice", "../evil", "sub-1"));
    assertThrows(
        IllegalArgumentException.class,
        () -> admin.unlinkAdminUserSsoLink("alice", "corp", "  "));
    IllegalArgumentException missing =
        assertThrows(
            IllegalArgumentException.class,
            () -> admin.unlinkAdminUserSsoLink("alice", "corp", "sub-missing"));
    assertTrue(missing.getMessage().contains("not found"));
    assertEquals(2, links.linksForUser("alice").size());

    // Success removes only (corp, sub-1) for alice; her other link and bob's link remain.
    ConcurrentMemoryAuditLogRepository audit = captureAudit();
    audit.clear();
    MfaActionResult result = admin.unlinkAdminUserSsoLink("alice", "corp", "sub-1");
    assertTrue(result.isSuccess());
    assertEquals(1, links.linksForUser("alice").size());
    assertEquals("sub-2", links.linksForUser("alice").get(0).subject());
    assertEquals("bob", links.resolveLinkedUserName("corp", "sub-bob").orElseThrow());
    assertTrue(links.findLink("corp", "sub-1").isEmpty());

    // Structured SSO audit: acting administrator, target user, digest only — no raw subject.
    List<AuditRecord> records =
        audit.findAll().stream()
            .filter(r -> "SSO-2006".equals(r.code().qualifiedCode()))
            .toList();
    assertEquals(1, records.size());
    AuditRecord record = records.get(0);
    assertEquals(AuditModule.SSO, record.code().module());
    assertEquals("admin1", record.actor().orElseThrow());
    assertEquals("alice", record.target().orElseThrow());
    String detail = record.attributes().get("detail");
    assertTrue(detail.contains("provider=corp"));
    assertTrue(detail.contains("admin=true"));
    assertTrue(detail.contains("subjectDigest="));
    assertFalse(detail.contains("sub-1"));
  }

  @Test
  void unlinkFailsWithConflictWhenLinkServiceUnavailable() throws Exception {
    when(users.find("alice")).thenReturn(user("alice"));
    AuthReadinessAdaptor admin =
        new AuthReadinessAdaptor(
            mock(IPSAuthReadinessService.class),
            mock(IPSAuthMailService.class),
            dao,
            users,
            mock(IPSAccountRecoveryService.class),
            mfa,
            mock(IPSAccountSecurityService.class),
            () -> List.of("Admin"),
            () -> "admin1",
            () -> session,
            () -> "10.0.0.1");

    assertThrows(
        IllegalStateException.class,
        () -> admin.unlinkAdminUserSsoLink("alice", "corp", "sub-1"));
    verifyNoInteractions(mfa, dao);
  }
}
