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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.auth.AuthReadinessReport;
import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.data.PSAccountSecurity;
import com.percussion.services.auth.mail.IPSAuthMailService;
import com.percussion.services.auth.mail.PSAuthMailConfig;
import com.percussion.services.auth.mail.PSAuthMailConfig.ConfigSource;
import com.percussion.services.auth.readiness.IPSAuthReadinessService;
import com.percussion.services.auth.readiness.PSAuthCheckStatus;
import com.percussion.services.auth.readiness.PSAuthInfraCheck;
import com.percussion.services.auth.readiness.PSAuthInfraReport;
import com.percussion.services.auth.readiness.PSScimStorageReadinessInput;
import com.percussion.services.auth.readiness.PSSsoIdpConfigReadinessInput;
import com.percussion.services.auth.scim.IPSScimStateStore;
import com.percussion.services.auth.scim.PSScimConfigState;
import com.percussion.services.auth.scim.PSScimTokenRecord;
import com.percussion.user.data.PSUser;
import com.percussion.user.data.PSUserList;
import com.percussion.user.data.PSUserProviderType;
import com.percussion.user.service.IPSUserService;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Auth &amp; MFA Readiness HA storage checks for SSO IdP configurations and SCIM provisioning
 * state (#9798): the sitemanage adaptor projects secret-free storage snapshots onto the system
 * readiness inputs and appends the SSO_IDP_CONFIG_STORAGE and SSO_SCIM_STORAGE checks to the
 * report, degrading safely when a snapshot source fails.
 */
@Tag("UnitTest")
class AuthReadinessAdaptorHaStorageTest {

  private static PSAuthInfraReport sampleInfra(PSAuthCheckStatus status) {
    return new PSAuthInfraReport(
        Instant.parse("2026-12-31T00:00:00Z"),
        "optional",
        12,
        true,
        ConfigSource.SERVER_PROPERTIES,
        "sha256:0123456789ab",
        List.of(new PSAuthInfraCheck("AUTH_MAIL", "Auth Mail", status, "OK", "")),
        Map.of("PSX_ACCOUNT_SECURITY", true));
  }

  private static AuthReadinessAdaptor readyAdaptor(IPSAuthReadinessService readiness)
      throws Exception {
    IPSAuthSecurityDao dao = mock(IPSAuthSecurityDao.class);
    IPSUserService users = mock(IPSUserService.class);
    PSUserList list = new PSUserList();
    list.setUsers(List.of("readyUser"));
    when(users.getUsers()).thenReturn(list);
    PSUser user = new PSUser();
    user.setName("readyUser");
    user.setProviderType(PSUserProviderType.INTERNAL);
    user.setEmail("ready@example.com");
    when(users.find("readyUser")).thenReturn(user);
    PSAccountSecurity readySec = new PSAccountSecurity();
    readySec.setUserName("readyUser");
    readySec.setEmailNormalized("ready@example.com");
    readySec.setEmailVerified(true);
    readySec.setMfaEnrollmentState(PSAccountSecurity.MFA_STATE_ENROLLED);
    when(dao.findAllAccountSecurity()).thenReturn(List.of(readySec));
    when(dao.countActiveTotpByUsers()).thenReturn(Map.of("readyUser", 1));
    when(dao.countActivePasskeysByUsers()).thenReturn(Map.of());
    when(dao.countUnusedRecoveryCodesByUsers()).thenReturn(Map.of("readyUser", 10));
    return new AuthReadinessAdaptor(
        readiness,
        mock(IPSAuthMailService.class),
        dao,
        users,
        () -> List.of("Admin"),
        () -> "admin1");
  }

  @Test
  void readinessReportAppendsIdpConfigAndScimStorageHaChecks() throws Exception {
    IPSAuthReadinessService readiness = mock(IPSAuthReadinessService.class);
    when(readiness.evaluateInfrastructure()).thenReturn(sampleInfra(PSAuthCheckStatus.PASS));
    PSAuthInfraCheck idpWarn =
        new PSAuthInfraCheck(
            "SSO_IDP_CONFIG_STORAGE",
            "SSO IdP Configurations (HA Storage)",
            PSAuthCheckStatus.WARN,
            "SSO identity-provider configurations are stored in the node-local legacy JSON registry.",
            "Apply the database schema upgrade (PSX_SSO_IDP_CONFIG).");
    PSAuthInfraCheck scimPass =
        new PSAuthInfraCheck(
            "SSO_SCIM_STORAGE",
            "SCIM Provisioning State (HA Storage)",
            PSAuthCheckStatus.PASS,
            "SCIM provisioning state is stored in the shared database (1 bearer token(s) configured).",
            "");
    when(readiness.evaluateSsoIdpConfigStorageHealth(
            org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any()))
        .thenReturn(List.of(idpWarn));
    when(readiness.evaluateScimStorageHealth(
            org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any()))
        .thenReturn(List.of(scimPass));

    AuthReadinessAdaptor adaptor = readyAdaptor(readiness);
    adaptor.setSsoIdpConfigStorageSupplier(
        () -> new PSSsoIdpConfigReadinessInput(false, false, false, 2));
    org.mockito.ArgumentCaptor<PSScimStorageReadinessInput> scimCaptor =
        org.mockito.ArgumentCaptor.forClass(PSScimStorageReadinessInput.class);
    adaptor.setScimStoreSupplier(() -> new ScimConfigStore(dbScimStore(true, 1)));

    AuthReadinessReport report = adaptor.getReadinessReport();
    assertEquals("WARN", report.getOverallStatus());
    assertTrue(
        report.getInfraChecks().stream()
            .anyMatch(
                c ->
                    "SSO_IDP_CONFIG_STORAGE".equals(c.getCode())
                        && "WARN".equals(c.getStatus())
                        && c.getSummary().contains("node-local legacy JSON registry")));
    assertTrue(
        report.getInfraChecks().stream()
            .anyMatch(
                c ->
                    "SSO_SCIM_STORAGE".equals(c.getCode())
                        && "PASS".equals(c.getStatus())
                        && c.getSummary().contains("shared database")));

    org.mockito.ArgumentCaptor<PSSsoIdpConfigReadinessInput> idpCaptor =
        org.mockito.ArgumentCaptor.forClass(PSSsoIdpConfigReadinessInput.class);
    verify(readiness)
        .evaluateSsoIdpConfigStorageHealth(idpCaptor.capture(), org.mockito.ArgumentMatchers.any());
    assertFalse(idpCaptor.getValue().databaseBacked());
    assertFalse(idpCaptor.getValue().legacyImportRecorded());
    assertFalse(idpCaptor.getValue().legacyMigrationRequired());
    assertEquals(2, idpCaptor.getValue().providerCount());

    verify(readiness)
        .evaluateScimStorageHealth(scimCaptor.capture(), org.mockito.ArgumentMatchers.any());
    assertTrue(scimCaptor.getValue().databaseBacked());
    assertTrue(scimCaptor.getValue().legacyImportRecorded());
    assertEquals(1, scimCaptor.getValue().tokenCount());
  }

  @Test
  void snapshotFailureDegradesToNoStorageCheckInsteadOfFailingTheReport() throws Exception {
    IPSAuthReadinessService readiness = mock(IPSAuthReadinessService.class);
    when(readiness.evaluateInfrastructure()).thenReturn(sampleInfra(PSAuthCheckStatus.PASS));

    AuthReadinessAdaptor adaptor = readyAdaptor(readiness);
    adaptor.setSsoIdpConfigStorageSupplier(
        () -> {
          throw new IllegalStateException("IdP store unreadable");
        });
    adaptor.setScimStoreSupplier(
        () -> {
          throw new IllegalStateException("SCIM store unreadable");
        });

    AuthReadinessReport report = adaptor.getReadinessReport();
    assertEquals("PASS", report.getOverallStatus());
    assertFalse(
        report.getInfraChecks().stream()
            .anyMatch(
                c ->
                    "SSO_IDP_CONFIG_STORAGE".equals(c.getCode())
                        || "SSO_SCIM_STORAGE".equals(c.getCode())));
  }

  @Test
  void snapshotProjectionsReadOnlyStorageModeAndCounts() {
    IPSScimStateStore scimStore = dbScimStore(true, 3);
    PSScimStorageReadinessInput scim = AuthReadinessAdaptor.toScimStorageReadinessInput(
        new ScimConfigStore(scimStore));
    assertTrue(scim.databaseBacked());
    assertTrue(scim.legacyImportRecorded());
    assertEquals(3, scim.tokenCount());

    ScimConfigStore fileStore = new ScimConfigStore(() -> null);
    PSScimStorageReadinessInput fileScim = AuthReadinessAdaptor.toScimStorageReadinessInput(fileStore);
    assertFalse(fileScim.databaseBacked());
    assertFalse(fileScim.legacyImportRecorded());
    assertEquals(0, fileScim.tokenCount());

    assertNull(AuthReadinessAdaptor.toScimStorageReadinessInput(null));

    SsoIdpConfigAdaptor idpAdaptor = mock(SsoIdpConfigAdaptor.class);
    when(idpAdaptor.isDatabaseBacked()).thenReturn(true);
    when(idpAdaptor.isLegacyImportRecorded()).thenReturn(true);
    when(idpAdaptor.isLegacyMigrationRequired()).thenReturn(false);
    when(idpAdaptor.providerCountForReadiness()).thenReturn(5);
    PSSsoIdpConfigReadinessInput idp =
        AuthReadinessAdaptor.toSsoIdpConfigReadinessInput(idpAdaptor);
    assertTrue(idp.databaseBacked());
    assertTrue(idp.legacyImportRecorded());
    assertFalse(idp.legacyMigrationRequired());
    assertEquals(5, idp.providerCount());
  }

  @Test
  void scimTokenCountIsUnknownWhenDatabaseLoadFailsEvenThoughMarkerQuerySucceeds() {
    // Regression (#9825 review): load() fails closed to EMPTY on a database outage, so the
    // readiness count must bypass load() through a failure-preserving seam and report -1
    // (unknown) instead of a healthy-looking zero.
    IPSScimStateStore outage = mock(IPSScimStateStore.class);
    when(outage.isLegacyImportRecorded()).thenReturn(true);
    when(outage.loadConfig()).thenThrow(new IllegalStateException("database unavailable"));
    ScimConfigStore store = new ScimConfigStore(outage);

    assertEquals(-1, store.tokenCountForReadiness());
    assertTrue(store.load().tokens().isEmpty(), "load() itself still fails closed to empty");

    PSScimStorageReadinessInput snapshot = AuthReadinessAdaptor.toScimStorageReadinessInput(store);
    assertTrue(snapshot.databaseBacked());
    assertTrue(snapshot.legacyImportRecorded());
    assertEquals(-1, snapshot.tokenCount());
  }

  @Test
  void scimSnapshotProjectsUnknownCountWhenMarkerQueryAlsoFails() {
    // A full outage must still produce a snapshot (database-backed, marker unknown -> false,
    // count unknown -> -1) that readiness reports as WARN, instead of throwing out of the
    // projection and dropping the check from the report entirely.
    IPSScimStateStore outage = mock(IPSScimStateStore.class);
    when(outage.isLegacyImportRecorded()).thenThrow(new IllegalStateException("db down"));
    when(outage.loadConfig()).thenThrow(new IllegalStateException("db down"));
    ScimConfigStore store = new ScimConfigStore(outage);

    assertFalse(store.isLegacyImportRecorded());
    PSScimStorageReadinessInput snapshot = AuthReadinessAdaptor.toScimStorageReadinessInput(store);
    assertTrue(snapshot.databaseBacked());
    assertFalse(snapshot.legacyImportRecorded());
    assertEquals(-1, snapshot.tokenCount());
  }

  @Test
  void scimTokenCountForFileStoreIsUnknownOnCorruptRegistryAndZeroWhenAbsent(@TempDir Path dir)
      throws Exception {
    Path missing = dir.resolve("scim-config.json");
    assertEquals(0, new ScimConfigStore(() -> missing).tokenCountForReadiness());

    Path corrupt = dir.resolve("corrupt-scim-config.json");
    Files.writeString(corrupt, "{not-json");
    assertEquals(-1, new ScimConfigStore(() -> corrupt).tokenCountForReadiness());

    Path valid = dir.resolve("valid-scim-config.json");
    Files.writeString(
        valid,
        "{\"enabled\":true,\"tokens\":[{\"id\":\"tok-1\",\"name\":\"One\","
            + "\"tokenHash\":\"abc123\"}]}");
    assertEquals(1, new ScimConfigStore(() -> valid).tokenCountForReadiness());
  }

  private static IPSScimStateStore dbScimStore(boolean importRecorded, int tokenCount) {
    IPSScimStateStore store = mock(IPSScimStateStore.class);
    when(store.isLegacyImportRecorded()).thenReturn(importRecorded);
    List<PSScimTokenRecord> tokens = new java.util.ArrayList<>();
    for (int i = 0; i < tokenCount; i++) {
      tokens.add(
          new PSScimTokenRecord(
              "tok-" + i,
              "Token " + i,
              List.of("users:read"),
              "hash-" + i,
              "2026-12-01T00:00:00Z",
              null,
              null));
    }
    when(store.loadConfig()).thenReturn(new PSScimConfigState(true, tokens, 1L));
    return store;
  }
}
