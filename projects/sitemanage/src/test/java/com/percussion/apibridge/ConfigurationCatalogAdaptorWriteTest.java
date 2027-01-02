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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogHistoryEntry;
import com.percussion.util.PSProperties;
import jakarta.ws.rs.WebApplicationException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Typed configuration writes (#9062 Slice 2): validation before any file write, atomic backup /
 * rollback, masked audit, Admin-only RBAC, secret write-only handling, and restart indicators.
 * Runs entirely against {@code @TempDir} backing files — never the real rxconfig tree.
 */
@Tag("UnitTest")
class ConfigurationCatalogAdaptorWriteTest {

  private static final String OLD_SECRET = "old-mail-secret-value";
  private static final String NEW_SECRET = "new-mail-secret-value";

  @TempDir Path tempDir;

  private Path propsPath;
  private Path xmlPath;
  private Map<String, String> propsMap;
  private Map<String, String> xmlMap;
  private List<ConfigurationCatalogAdaptor.ConfigurationChangeAudit> audits;

  @BeforeEach
  void setUp() throws Exception {
    propsPath = tempDir.resolve("server.properties");
    Files.writeString(
        propsPath,
        String.join(
            "\n",
            "# test fixture",
            "bindPort=9992",
            "responseCloseDelay=10",
            "communities_enabled=no",
            "requireHTTPS=false",
            "auth.mail.host=smtp.example.com",
            "auth.mail.password=" + OLD_SECRET,
            ""),
        StandardCharsets.UTF_8);
    xmlPath = tempDir.resolve("config.xml");
    Files.writeString(
        xmlPath,
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<PSXServerConfiguration serverType=\"Both\" installType=\"master\">"
            + "<requestRoot>Rhythmyx</requestRoot>"
            + "<userSessionTimeout>1800</userSessionTimeout>"
            + "<PSXSearchConfig fullTextSearchEnabled=\"yes\" maxSearchResult=\"-1\"/>"
            + "</PSXServerConfiguration>\n",
        StandardCharsets.UTF_8);
    propsMap = new HashMap<>();
    propsMap.put("bindPort", "9992");
    propsMap.put("responseCloseDelay", "10");
    propsMap.put("communities_enabled", "no");
    propsMap.put("requireHTTPS", "false");
    propsMap.put("auth.mail.host", "smtp.example.com");
    propsMap.put("auth.mail.password", OLD_SECRET);
    xmlMap = new HashMap<>();
    xmlMap.put("requestRoot", "Rhythmyx");
    xmlMap.put("userSessionTimeout", "1800");
    audits = new ArrayList<>();
  }

  private ConfigurationCatalogAdaptor adaptor(BooleanSupplier adminChecker) {
    return new ConfigurationCatalogAdaptor(
        () -> true,
        adminChecker,
        propsMap::get,
        () -> xmlMap,
        () -> propsPath,
        () -> xmlPath,
        (key, value) -> {
          ConfigurationCatalog.Definition def = ConfigurationCatalog.findByKey(key);
          Map<String, String> target =
              def != null && ConfigurationCatalog.SOURCE_CONFIG_XML.equals(def.sourceFile())
                  ? xmlMap
                  : propsMap;
          if (value == null) {
            target.remove(key);
          } else {
            target.put(key, value);
          }
        },
        audits::add,
        () -> "adminUser",
        Clock.systemUTC());
  }

  private String persistedProp(String key) throws Exception {
    return new PSProperties(propsPath.toString()).getProperty(key);
  }

  private long backupCount() throws Exception {
    try (Stream<Path> stream = Files.list(tempDir)) {
      return stream.filter(p -> p.getFileName().toString().contains(".bak.")).count();
    }
  }

  @Test
  void validIntegerWritePersistsBacksUpAuditsAndMarksPendingRestart() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry updated = adaptor.updateValue("bindPort", "8080");

    assertEquals("8080", updated.getCurrentValue());
    assertTrue(updated.getRestartRequired());
    assertTrue(updated.getPendingRestart(), "restart-required edit must be flagged pending-restart");
    assertEquals("8080", persistedProp("bindPort"));
    assertEquals("8080", propsMap.get("bindPort"));
    assertTrue(backupCount() >= 1, "prior file must be backed up before write");
    assertTrue(adaptor.findEntryByKey("bindPort").getPendingRestart());

    assertEquals(1, audits.size());
    var audit = audits.get(0);
    assertEquals("UPDATE", audit.action());
    assertEquals("adminUser", audit.actor());
    assertEquals("bindPort", audit.key());
    assertEquals("9992", audit.oldValueMasked());
    assertEquals("8080", audit.newValueMasked());
    assertTrue(audit.restartRequired());
    assertNotNull(audit.backupFileName());
    assertNotNull(audit.timestamp());
  }

  @Test
  void staleExpectationIs409WithoutWriteBackupOrAudit() throws Exception {
    // #9794: a stale plain expectation for a non-secret key is a lost update — 409, and neither
    // the backing file, backups, live map, nor audit log may move.
    byte[] before = Files.readAllBytes(propsPath);
    long backupsBefore = backupCount();
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.updateValue("bindPort", "8080", "1111"));
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("9992"), "409 must carry the masked current state");

    WebApplicationException tokenEx =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.updateValue("bindPort", "8080", "v1.bogus-token"));
    assertEquals(409, tokenEx.getResponse().getStatus());

    assertTrue(
        java.util.Arrays.equals(before, Files.readAllBytes(propsPath)),
        "stale write must not touch the backing file");
    assertEquals(backupsBefore, backupCount(), "stale write must not create a backup");
    assertEquals("9992", propsMap.get("bindPort"));
    assertTrue(audits.isEmpty(), "stale write must not audit");
  }

  @Test
  void matchingPlainAndTokenExpectationsSucceedAndTokenRotates() {
    // #9794 happy paths: exact current value (non-secret) and the opaque entry token both
    // match; the token rotates after every successful change, so a replayed token goes stale.
    // A null expectation (and the legacy two-arg overload) stays unconditional.
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    String tokenAt9992 = adaptor.findEntryByKey("bindPort").getConcurrencyToken();
    assertNotNull(tokenAt9992);
    assertTrue(tokenAt9992.startsWith("v1."), "token must be the opaque v1 form");

    assertEquals("8080", adaptor.updateValue("bindPort", "8080", "9992").getCurrentValue());
    String tokenAt8080 = adaptor.findEntryByKey("bindPort").getConcurrencyToken();
    assertFalse(tokenAt8080.equals(tokenAt9992), "token must rotate when the value changes");

    assertEquals(
        "8081", adaptor.updateValue("bindPort", "8081", tokenAt8080).getCurrentValue());
    assertThrows(
        WebApplicationException.class, () -> adaptor.updateValue("bindPort", "8082", tokenAt8080));

    assertEquals(
        "8082", adaptor.updateValue("bindPort", "8082", null).getCurrentValue());
    assertEquals(3, audits.size(), "only the three successful writes audit");
  }

  @Test
  void secretExpectationUsesOpaqueTokenOnly() throws Exception {
    // #9794 secret guardrail: the entry token never exposes the raw secret; neither the raw
    // secret nor the ******** mask is accepted as an expectation (the mask is identical for
    // every secret, so accepting it would void the check). Only the opaque token rotates it.
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    ConfigurationCatalogEntry secretEntry = adaptor.findEntryByKey("auth.mail.password");
    String token = secretEntry.getConcurrencyToken();
    assertNotNull(token);
    assertFalse(token.contains(OLD_SECRET), "token must never expose the raw secret");
    assertFalse(ConfigurationCatalogEntry.MASKED_VALUE.equals(token));

    for (String badExpectation : List.of("v1.bogus-token", OLD_SECRET, "********")) {
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> adaptor.updateValue("auth.mail.password", NEW_SECRET, badExpectation));
      assertEquals(409, ex.getResponse().getStatus());
      assertFalse(
          ex.getMessage().contains(OLD_SECRET), "409 message must mask the current secret");
      assertTrue(ex.getMessage().contains("********"));
    }
    // Even the no-op secret-keep submission honors a stale expectation as a conflict.
    assertThrows(
        WebApplicationException.class,
        () -> adaptor.updateValue("auth.mail.password", "", "v1.bogus-token"));

    assertEquals(OLD_SECRET, propsMap.get("auth.mail.password"));
    assertTrue(audits.isEmpty());

    ConfigurationCatalogEntry rotated =
        adaptor.updateValue("auth.mail.password", NEW_SECRET, token);
    assertEquals("********", rotated.getCurrentValue());
    assertEquals(NEW_SECRET, propsMap.get("auth.mail.password"));
    assertEquals(1, audits.size());
    assertEquals("********", audits.get(0).oldValueMasked());
    assertEquals("********", audits.get(0).newValueMasked());
    assertFalse(
        rotated.getConcurrencyToken().equals(token), "secret token must rotate after a change");
  }

  // --- Optimistic concurrency on reset-to-default (#9905) ---

  @Test
  void staleResetExpectationIs409WithoutBackupWriteOrAudit() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("responseCloseDelay", "25");
    String token = adaptor.findEntryByKey("responseCloseDelay").getConcurrencyToken();
    assertNotNull(token);
    byte[] before = Files.readAllBytes(propsPath);
    long backupsBefore = backupCount();
    int auditsBefore = audits.size();

    WebApplicationException stale =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.resetToDefault("responseCloseDelay", "v1.stale-token"));

    assertEquals(409, stale.getResponse().getStatus());
    assertTrue(stale.getMessage().contains("responseCloseDelay"), stale.getMessage());
    assertTrue(stale.getMessage().contains("25"), stale.getMessage());
    assertTrue(java.util.Arrays.equals(before, Files.readAllBytes(propsPath)));
    assertEquals(backupsBefore, backupCount(), "stale reset must not back up or write");
    assertEquals(auditsBefore, audits.size(), "stale reset must not audit");
    assertEquals("25", propsMap.get("responseCloseDelay"));

    // Fresh token resets to the shipped default and audits.
    ConfigurationCatalogEntry reset = adaptor.resetToDefault("responseCloseDelay", token);
    assertEquals("10", reset.getCurrentValue());
    assertEquals("10", persistedProp("responseCloseDelay"));
    assertEquals(auditsBefore + 1, audits.size());
    assertEquals("RESET", audits.get(audits.size() - 1).action());

    // Omitted expectation keeps the legacy unconditional reset.
    adaptor.updateValue("responseCloseDelay", "25");
    assertEquals("10", adaptor.resetToDefault("responseCloseDelay").getCurrentValue());
    assertEquals("10", persistedProp("responseCloseDelay"));
  }

  @Test
  void liveReloadKeyWriteIsNotPendingRestart() throws Exception {
    ConfigurationCatalogEntry updated = adaptor(() -> true).updateValue("responseCloseDelay", "25");
    assertEquals("25", updated.getCurrentValue());
    assertFalse(updated.getRestartRequired());
    assertFalse(updated.getPendingRestart());
    assertEquals("25", persistedProp("responseCloseDelay"));
  }

  @Test
  void invalidTypedValuesRejectedBeforeAnyFileWrite() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    assertThrows(IllegalArgumentException.class, () -> adaptor.updateValue("bindPort", "not-a-port"));
    assertThrows(IllegalArgumentException.class, () -> adaptor.updateValue("bindPort", "70000"));
    assertThrows(IllegalArgumentException.class, () -> adaptor.updateValue("bindPort", ""));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("responseCloseDelay", "5")); // catalog minimum is 10
    assertThrows(IllegalArgumentException.class, () -> adaptor.updateValue("requireHTTPS", "maybe"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("enabledCiphers", "TLS_AES_256_GCM_SHA384,"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("auth.mail.host", "smtp.example.com\nbindPort=1"));

    assertEquals(
        new String(before, StandardCharsets.UTF_8),
        Files.readString(propsPath, StandardCharsets.UTF_8));
    assertEquals(0, backupCount(), "rejected writes must not create backups");
    assertTrue(audits.isEmpty(), "rejected writes must not be audited as changes");
    assertEquals("9992", propsMap.get("bindPort"));
  }

  @Test
  void booleanYesNoSemanticsPreservedAndValidated() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    assertEquals("yes", adaptor.updateValue("communities_enabled", "yes").getCurrentValue());
    assertEquals("yes", persistedProp("communities_enabled"));
    assertEquals("true", adaptor.updateValue("requireHTTPS", "TRUE").getCurrentValue());
    assertEquals("true", persistedProp("requireHTTPS"));
  }

  @Test
  void authAndSecurityValidationRules9119() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    // Enum domains pinned to the production consumers.
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("auth.mfa.mode", "sometimes"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("auth.webauthn.userVerification", "maybe"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("xFrameOptions", "ALLOW"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("xContentTypeOptions", "json"));
    // Positive-only numerics: mail timeouts, TTLs, and rate limits fall back to defaults
    // in their consumers at <= 0, so the catalog rejects misleading zero/negative values.
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("auth.mail.connectTimeoutMs", "0"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("auth.token.passwordResetTtlMinutes", "0"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("auth.rateLimit.mfaVerifyPerIpPerMinute", "0"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("auth.mfa.lockoutMinutes", "-1"));
    // Break-glass override: only true/false (or empty-clear) are honored by the consumer.
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("auth.sso.breakGlassLocalAdminEnabled", "yes"));

    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath, StandardCharsets.UTF_8));
    assertEquals(0, backupCount(), "rejected writes must not create backups");
    assertTrue(audits.isEmpty(), "rejected writes must not be audited as changes");
  }

  @Test
  void authKeyWritesAreLiveReloadAndHeaderWritesPendRestart9119() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry mfa = adaptor.updateValue("auth.mfa.mode", "COHORT");
    assertEquals("COHORT", mfa.getCurrentValue());
    assertFalse(mfa.getPendingRestart(), "auth keys are read live per sign-in");
    assertEquals("COHORT", persistedProp("auth.mfa.mode"));

    ConfigurationCatalogEntry frame = adaptor.updateValue("requireXFrameOptions", "true");
    assertTrue(frame.getPendingRestart(), "header values are cached at startup");
    assertEquals("true", persistedProp("requireXFrameOptions"));
  }

  @Test
  void breakGlassOverrideTriState9119() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    assertEquals(
        "true",
        adaptor.updateValue("auth.sso.breakGlassLocalAdminEnabled", "TRUE").getCurrentValue());
    assertEquals("true", persistedProp("auth.sso.breakGlassLocalAdminEnabled"));

    // Empty clears the override so the per-provider flags govern again.
    ConfigurationCatalogEntry cleared =
        adaptor.updateValue("auth.sso.breakGlassLocalAdminEnabled", "");
    assertEquals("", cleared.getCurrentValue());
    assertEquals("", persistedProp("auth.sso.breakGlassLocalAdminEnabled"));
    assertFalse(cleared.getPendingRestart());
  }

  @Test
  void remainingKeysValidationRules9175() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    // Enum domains pinned to the production consumers (PSActionPanelServlet.TargetType,
    // PSServer broken-managed-link options).
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("notificationUrlTarget", "newTab"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("brokenManagedLinkBehavior", "hideLink"));
    // Integer ranges: AA mode is a 0/1 enum, page/summary maxes allow -1 (unlimited) but
    // nothing below, and timeout / warning / width / user-max keys reject negatives.
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("defaultActiveAssemblyMode", "2"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("catalogPageMax", "-2"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("MAX_SUMMARY_CACHE_SIZE", "-2"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("importTimeOut", "-1"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("imageThumbnailWidth", "0"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("maxUsersAllowed", "-1"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("clientSessionWarning", "-1"));
    // True-only / false-only consumers (#9175 codex review): yes/no would be persisted
    // verbatim but read as the opposite setting (e.g. the S3/delivery handlers enable only
    // on the literal "true"; allowTrueInlineTemplates enables on anything but "false").
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("publishNonPageMetadata", "yes"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("optimizePublishWithChecksum", "yes"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("allowTrueInlineTemplates", "no"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateValue("allowExternalAvatarFetch", "no"));

    assertEquals(
        new String(before, StandardCharsets.UTF_8), Files.readString(propsPath, StandardCharsets.UTF_8));
    assertEquals(0, backupCount(), "rejected writes must not create backups");
    assertTrue(audits.isEmpty(), "rejected writes must not be audited as changes");

    // Boundary values the consumers honor are accepted (blank notification target defers
    // to the consumer default).
    assertEquals("", adaptor.updateValue("notificationUrlTarget", "").getCurrentValue());
    assertEquals(
        "actionPanel", adaptor.updateValue("notificationUrlTarget", "actionPanel").getCurrentValue());
    assertEquals("0", adaptor.updateValue("defaultActiveAssemblyMode", "0").getCurrentValue());
    assertEquals("-1", adaptor.updateValue("catalogPageMax", "-1").getCurrentValue());
    assertEquals("removeLink", adaptor.updateValue("brokenManagedLinkBehavior", "removeLink").getCurrentValue());
    assertEquals("removeLink", persistedProp("brokenManagedLinkBehavior"));
  }

  @Test
  void remainingKeysRestartFlags9175() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    // Read per import connection / per publish: live-reload, no restart pending.
    ConfigurationCatalogEntry timeout = adaptor.updateValue("importTimeOut", "45");
    assertFalse(timeout.getPendingRestart(), "importTimeOut is read per connection");
    assertEquals("45", persistedProp("importTimeOut"));

    // Cached by PSSecurityUtility / statically after first read in the consumer: restart pending.
    ConfigurationCatalogEntry cacheControl =
        adaptor.updateValue("cacheControl", "no-cache, must-revalidate");
    assertTrue(cacheControl.getPendingRestart(), "Cache-Control value is cached by PSSecurityUtility");
    assertEquals("no-cache, must-revalidate", persistedProp("cacheControl"));

    ConfigurationCatalogEntry filterRoles =
        adaptor.updateValue("assignmentTypeCalculationFilterCommunityRoles", "true");
    assertTrue(
        filterRoles.getPendingRestart(),
        "assignment filtering flag is cached statically after first read");

    // Existing import queues cache their page limit at creation/init: restart pending.
    ConfigurationCatalogEntry importMax = adaptor.updateValue("importPageMax", "10");
    assertTrue(importMax.getPendingRestart(), "existing import queues cache importPageMax");
    assertEquals("10", persistedProp("importPageMax"));

    // PSVelocityAssembler re-reads noCacheTemplates on every assembly check: live.
    ConfigurationCatalogEntry noCache = adaptor.updateValue("noCacheTemplates", "tplA");
    assertFalse(noCache.getPendingRestart(), "noCacheTemplates is re-read per assembly");
    assertEquals("tplA", persistedProp("noCacheTemplates"));
  }

  @Test
  void secretWriteIsMaskedEverywhereAndBlankKeepsStoredSecret() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry updated = adaptor.updateValue("auth.mail.password", NEW_SECRET);
    assertEquals("********", updated.getCurrentValue());
    assertTrue(updated.getSecretConfigured());
    // The new secret lives only in the backing file (write-only handling).
    assertEquals(NEW_SECRET, persistedProp("auth.mail.password"));
    assertEquals(1, audits.size());
    var audit = audits.get(0);
    assertEquals("********", audit.oldValueMasked());
    assertEquals("********", audit.newValueMasked());
    assertFalse(audit.toString().contains(NEW_SECRET), "audit must never carry a raw secret");
    assertFalse(audit.toString().contains(OLD_SECRET), "audit must never carry a raw secret");

    byte[] afterRotate = Files.readAllBytes(propsPath);
    // Blank = keep stored secret: no write, no new audit row.
    ConfigurationCatalogEntry kept = adaptor.updateValue("auth.mail.password", "");
    assertEquals("********", kept.getCurrentValue());
    assertEquals(
        new String(afterRotate, StandardCharsets.UTF_8),
        Files.readString(propsPath, StandardCharsets.UTF_8));
    assertEquals(1, audits.size());
    // The mask itself must never be persisted as a real secret either.
    adaptor.updateValue("auth.mail.password", "********");
    assertEquals(NEW_SECRET, persistedProp("auth.mail.password"));
    assertEquals(1, audits.size());
  }

  @Test
  void spacedKeystorePasswordRoundTripsVerbatimThroughCatalogWrite() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry updated =
        adaptor.updateValue("auth.webauthn.trustAnchors.keystorePassword", " spaced pw ");

    // Masked on the wire and in the audit log, but persisted (and applied live) verbatim so the
    // keystore loader sees the exact spaced secret the operator entered.
    assertEquals("********", updated.getCurrentValue());
    assertTrue(updated.getSecretConfigured());
    assertEquals(" spaced pw ", persistedProp("auth.webauthn.trustAnchors.keystorePassword"));
    assertEquals(" spaced pw ", propsMap.get("auth.webauthn.trustAnchors.keystorePassword"));
    assertEquals(1, audits.size());
    assertFalse(
        audits.get(0).toString().contains(" spaced pw "), "audit must never carry a raw secret");
  }

  @Test
  void nonAdminWriteIs403BeforeLookupAndWritesNothing() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor denied = adaptor(() -> false);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> denied.updateValue("bindPort", "8080"));
    assertEquals(403, ex.getResponse().getStatus());
    // Unknown keys also 403 first — no existence oracle for non-admins.
    WebApplicationException oracle =
        assertThrows(WebApplicationException.class, () -> denied.updateValue("no.such.key", "x"));
    assertEquals(403, oracle.getResponse().getStatus());
    WebApplicationException rollbackEx =
        assertThrows(WebApplicationException.class, () -> denied.rollback("bindPort"));
    assertEquals(403, rollbackEx.getResponse().getStatus());

    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals("9992", propsMap.get("bindPort"));
    assertTrue(audits.isEmpty());
  }

  @Test
  void unknownKeyUpdateAndRollbackReturnNull() {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    assertNull(adaptor.updateValue("no.such.key", "x"));
    assertNull(adaptor.rollback("no.such.key"));
  }

  @Test
  void rollbackRestoresPriorServerPropertiesValue() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("bindPort", "8080");
    assertEquals("8080", persistedProp("bindPort"));

    ConfigurationCatalogEntry rolled = adaptor.rollback("bindPort");
    assertEquals("9992", rolled.getCurrentValue());
    assertTrue(rolled.getPendingRestart());
    assertEquals("9992", persistedProp("bindPort"));
    assertEquals("9992", propsMap.get("bindPort"));

    assertEquals(2, audits.size());
    assertEquals("ROLLBACK", audits.get(1).action());
    assertEquals("8080", audits.get(1).oldValueMasked());
    assertEquals("9992", audits.get(1).newValueMasked());
  }

  @Test
  void rollbackWithoutBackupIs404() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor(() -> true).rollback("bindPort"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void historyListsBackupsNewestFirstWithKeyLevelDiff() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("bindPort", "8080");
    // An older managed snapshot (distinct stamp avoids same-millisecond collisions).
    Files.writeString(
        tempDir.resolve("server.properties.bak.20200101000000000"),
        "bindPort=7777\n",
        StandardCharsets.UTF_8);

    List<ConfigurationCatalogHistoryEntry> history = adaptor.history("bindPort");

    assertEquals(2, history.size());
    ConfigurationCatalogHistoryEntry newest = history.get(0);
    assertEquals("server.properties", newest.getSourceFile());
    assertTrue(newest.getBackupId().startsWith("server.properties.bak."));
    assertNotNull(newest.getTimestamp());
    assertEquals("8080", newest.getCurrentValue());
    assertEquals("9992", newest.getBackupValue());
    assertTrue(newest.getChanged());
    assertFalse(newest.getSecret());
    ConfigurationCatalogHistoryEntry oldest = history.get(1);
    assertEquals("server.properties.bak.20200101000000000", oldest.getBackupId());
    assertEquals("2020-01-01T00:00:00Z", oldest.getTimestamp());
    assertEquals("7777", oldest.getBackupValue());
    assertEquals("8080", oldest.getCurrentValue());
  }

  @Test
  void historyMasksSecretValuesAndChangedFlagComparesRawInternally() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("auth.mail.password", NEW_SECRET);

    List<ConfigurationCatalogHistoryEntry> history = adaptor.history("auth.mail.password");

    assertEquals(1, history.size());
    ConfigurationCatalogHistoryEntry entry = history.get(0);
    assertTrue(entry.getSecret());
    assertEquals("********", entry.getCurrentValue());
    assertEquals("********", entry.getBackupValue());
    assertTrue(entry.getChanged(), "differing raw secrets still report changed=true");
    String wireValues =
        entry.getKey()
            + entry.getSourceFile()
            + entry.getBackupId()
            + entry.getTimestamp()
            + entry.getCurrentValue()
            + entry.getBackupValue();
    assertFalse(wireValues.contains(OLD_SECRET), "history must never carry a raw secret");
    assertFalse(wireValues.contains(NEW_SECRET), "history must never carry a raw secret");
  }

  @Test
  void historyIsAdminOnlyAndUnknownKeyReturnsNull() {
    ConfigurationCatalogAdaptor denied = adaptor(() -> false);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> denied.history("bindPort"));
    assertEquals(403, ex.getResponse().getStatus());
    // Unknown keys also 403 first — no existence oracle for non-admins.
    WebApplicationException oracle =
        assertThrows(WebApplicationException.class, () -> denied.history("no.such.key"));
    assertEquals(403, oracle.getResponse().getStatus());

    assertNull(adaptor(() -> true).history("no.such.key"));
  }

  @Test
  void targetedRollbackRestoresSpecificBackupAndCreatesSafetyBackup() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("bindPort", "8080");
    String olderBackupId = "server.properties.bak.20200101000000000";
    Files.writeString(
        tempDir.resolve(olderBackupId), "bindPort=7777\n", StandardCharsets.UTF_8);

    ConfigurationCatalogEntry rolled = adaptor.rollback("bindPort", olderBackupId);

    assertEquals("7777", rolled.getCurrentValue());
    assertEquals("7777", persistedProp("bindPort"));
    assertEquals("7777", propsMap.get("bindPort"));
    // #9702 file-wide: the hand-written snapshot holds only bindPort, so every other live
    // server.properties key reverts to unset and is rolled back + audited alongside bindPort
    // (1 UPDATE + 6 ROLLBACK records: bindPort, responseCloseDelay, communities_enabled,
    // requireHTTPS, auth.mail.host, auth.mail.password).
    assertEquals(7, audits.size());
    var audit = audits.get(1);
    assertEquals("ROLLBACK", audit.action());
    assertEquals("8080", audit.oldValueMasked());
    assertEquals("7777", audit.newValueMasked());
    // Sibling rollback records are secret-masked exactly like the requested key's.
    assertTrue(
        audits.stream()
            .filter(a -> "ROLLBACK".equals(a.action()))
            .allMatch(
                a ->
                    !a.oldValueMasked().contains(OLD_SECRET)
                        && !a.newValueMasked().contains(OLD_SECRET)),
        "file-wide rollback audits must never carry a raw secret");
    // A safety backup of the pre-rollback file (bindPort=8080) exists so the targeted
    // rollback can itself be undone by a plain latest rollback.
    boolean safetyBackupExists;
    try (Stream<Path> stream = Files.list(tempDir)) {
      safetyBackupExists =
          stream
              .filter(p -> p.getFileName().toString().contains(".bak."))
              .anyMatch(
                  p -> {
                    try {
                      return Files.readString(p, StandardCharsets.UTF_8).contains("8080");
                    } catch (Exception e) {
                      return false;
                    }
                  });
    }
    assertTrue(safetyBackupExists, "targeted rollback must take a safety backup first");
    assertEquals("8080", adaptor.rollback("bindPort").getCurrentValue());
  }

  @Test
  void targetedRollbackRejectsTraversalAndUnknownBackupIdsWithoutTouchingFile() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("bindPort", "8080");
    byte[] before = Files.readAllBytes(propsPath);

    for (String invalidId :
        List.of(
            "../server.properties.bak.20200101000000000",
            "..\\server.properties.bak.20200101000000000",
            "server.properties.bak.",
            "other.properties.bak.20200101000000000")) {
      assertThrows(
          IllegalArgumentException.class,
          () -> adaptor.rollback("bindPort", invalidId),
          "expected rejection for backupId: " + invalidId);
    }
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.rollback("bindPort", "server.properties.bak.19990101000000000"));
    assertEquals(404, ex.getResponse().getStatus());

    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals("8080", propsMap.get("bindPort"));
    assertEquals(1, audits.size(), "rejected rollbacks must not be audited as changes");
  }

  @Test
  void blankBackupIdRollsBackLatestAndWritesPruneBackupsToBound() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    // Seed more managed backups than the retention bound, then write: the write's backup
    // prunes the oldest beyond the bound while the active file stays intact (#9121).
    int seeded = ConfigurationCatalogFileStore.MAX_BACKUPS_PER_SOURCE + 5;
    for (int i = 0; i < seeded; i++) {
      Files.writeString(
          tempDir.resolve(String.format("server.properties.bak.2020010100000%04d", i)),
          "bindPort=" + (7000 + i) + "\n",
          StandardCharsets.UTF_8);
    }
    adaptor.updateValue("bindPort", "8080");

    List<ConfigurationCatalogHistoryEntry> history = adaptor.history("bindPort");
    assertEquals(ConfigurationCatalogFileStore.MAX_BACKUPS_PER_SOURCE, history.size());
    assertTrue(Files.isRegularFile(propsPath));
    assertEquals("8080", persistedProp("bindPort"));

    // Blank backupId keeps the #9062 latest-backup behavior.
    assertEquals("9992", adaptor.rollback("bindPort", "  ").getCurrentValue());
    assertEquals("9992", persistedProp("bindPort"));
  }

  @Test
  void configXmlWritePersistsAndRollbackRestoresFile() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry session = adaptor.updateValue("userSessionTimeout", "900");
    assertEquals("900", session.getCurrentValue());
    assertFalse(session.getPendingRestart(), "userSessionTimeout is live-reload");
    assertEquals("900", xmlMap.get("userSessionTimeout"));
    assertTrue(Files.readString(xmlPath).contains("900"));

    ConfigurationCatalogEntry root = adaptor.updateValue("requestRoot", "Rhythmyx2");
    assertEquals("Rhythmyx2", root.getCurrentValue());
    assertTrue(root.getPendingRestart());

    ConfigurationCatalogEntry rolled = adaptor.rollback("requestRoot");
    assertEquals("Rhythmyx", rolled.getCurrentValue());
    assertEquals("Rhythmyx", xmlMap.get("requestRoot"));
    // File-level rollback restores the snapshot taken before the requestRoot write,
    // which already contained the session-timeout edit.
    assertEquals("900", xmlMap.get("userSessionTimeout"));
    assertTrue(Files.readString(xmlPath).contains("Rhythmyx"));
    assertEquals("ROLLBACK", audits.get(audits.size() - 1).action());
  }

  @Test
  void failedConfigXmlWriteRestoresPriorFileContent() throws Exception {
    // A config.xml write against a directory-as-file must fail without touching other files.
    Path bogusXml = tempDir.resolve("config.xml");
    Files.delete(bogusXml);
    Files.createDirectory(bogusXml);
    ConfigurationCatalogAdaptor adaptor =
        new ConfigurationCatalogAdaptor(
            () -> true,
            () -> true,
            propsMap::get,
            () -> xmlMap,
            () -> propsPath,
            () -> bogusXml,
            (k, v) -> {},
            audits::add,
            () -> "adminUser",
            Clock.systemUTC());
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.updateValue("requestRoot", "X"));
    assertEquals(500, ex.getResponse().getStatus());
    assertTrue(audits.isEmpty());
  }

  @Test
  void resetRestoresShippedDefaultBacksUpAuditsResetAndMarksPendingRestart9481() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("bindPort", "8080");
    assertEquals("8080", persistedProp("bindPort"));

    ConfigurationCatalogEntry reset = adaptor.resetToDefault("bindPort");

    // bindPort ships with default 9992 (restart-required): restored, persisted, pending restart.
    assertEquals("9992", reset.getCurrentValue());
    assertFalse(reset.getModifiedFromDefault());
    assertTrue(reset.getPendingRestart());
    assertEquals("9992", persistedProp("bindPort"));
    assertEquals("9992", propsMap.get("bindPort"));
    assertTrue(backupCount() >= 2, "update and reset must each back up the prior file first");

    assertEquals(2, audits.size());
    var audit = audits.get(1);
    assertEquals("RESET", audit.action());
    assertEquals("adminUser", audit.actor());
    assertEquals("bindPort", audit.key());
    assertEquals("8080", audit.oldValueMasked());
    assertEquals("9992", audit.newValueMasked());
    assertTrue(audit.restartRequired());
    assertNotNull(audit.backupFileName());
  }

  @Test
  void resetLiveReloadKeyRestoresDefaultWithoutPendingRestart9481() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("responseCloseDelay", "25");

    ConfigurationCatalogEntry reset = adaptor.resetToDefault("responseCloseDelay");

    assertEquals("10", reset.getCurrentValue(), "responseCloseDelay ships with default 10");
    assertFalse(reset.getPendingRestart(), "live-reload key: no restart pending after reset");
    assertEquals("10", persistedProp("responseCloseDelay"));
    assertEquals("RESET", audits.get(audits.size() - 1).action());
  }

  @Test
  void resetNullDefaultKeyRemovesPropertyInsteadOfWritingNull9481() throws Exception {
    // enabledCiphers ships with no default (null = unset; the connector default applies).
    Files.writeString(
        propsPath,
        Files.readString(propsPath, StandardCharsets.UTF_8) + "enabledCiphers=TLS_AES_256_GCM_SHA384\n",
        StandardCharsets.UTF_8);
    propsMap.put("enabledCiphers", "TLS_AES_256_GCM_SHA384");
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry reset = adaptor.resetToDefault("enabledCiphers");

    assertNull(reset.getCurrentValue(), "null default resets to unset, never the literal \"null\"");
    assertFalse(reset.getModifiedFromDefault());
    assertTrue(reset.getPendingRestart(), "enabledCiphers is restart-required");
    assertNull(persistedProp("enabledCiphers"), "the key line must be removed from the file");
    assertFalse(
        Files.readString(propsPath, StandardCharsets.UTF_8).contains("enabledCiphers"),
        "removed key must not linger in the persisted file");
    assertNull(propsMap.get("enabledCiphers"), "live value must be removed too");
    var audit = audits.get(audits.size() - 1);
    assertEquals("RESET", audit.action());
    assertEquals("TLS_AES_256_GCM_SHA384", audit.oldValueMasked());
    assertEquals("<unset>", audit.newValueMasked());
  }

  @Test
  void resetSecretClearsToShippedDefaultMaskedEverywhere9481() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    ConfigurationCatalogEntry reset = adaptor.resetToDefault("auth.mail.password");

    // auth.mail.password ships with an empty default: reset clears the stored secret and the
    // wire/audit shapes stay masked (null current value, ********/<unset> in the audit record).
    assertNull(reset.getCurrentValue());
    assertFalse(reset.getSecretConfigured());
    assertEquals("", persistedProp("auth.mail.password"));
    var audit = audits.get(audits.size() - 1);
    assertEquals("RESET", audit.action());
    assertEquals("********", audit.oldValueMasked());
    assertEquals("<unset>", audit.newValueMasked());
    assertFalse(audit.toString().contains(OLD_SECRET), "audit must never carry a raw secret");
    assertFalse(
        Files.readString(propsPath, StandardCharsets.UTF_8).contains(OLD_SECRET),
        "reset must clear the stored secret from the backing file");
  }

  @Test
  void resetConfigXmlKeyRestoresShippedDefault9481() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    adaptor.updateValue("userSessionTimeout", "900");
    adaptor.updateValue("requestRoot", "Rhythmyx2");

    ConfigurationCatalogEntry session = adaptor.resetToDefault("userSessionTimeout");
    assertEquals("1800", session.getCurrentValue());
    assertFalse(session.getPendingRestart(), "userSessionTimeout is live-reload");
    assertEquals("1800", xmlMap.get("userSessionTimeout"));

    ConfigurationCatalogEntry root = adaptor.resetToDefault("requestRoot");
    assertEquals("Rhythmyx", root.getCurrentValue());
    assertTrue(root.getPendingRestart());
    assertEquals("Rhythmyx", xmlMap.get("requestRoot"));
    assertTrue(Files.readString(xmlPath).contains("Rhythmyx"));
    assertEquals("RESET", audits.get(audits.size() - 1).action());
  }

  @Test
  void resetNonAdminIs403BeforeLookupAndUnknownKeyReturnsNull9481() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor denied = adaptor(() -> false);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> denied.resetToDefault("bindPort"));
    assertEquals(403, ex.getResponse().getStatus());
    // Unknown keys also 403 first — no existence oracle for non-admins.
    WebApplicationException oracle =
        assertThrows(WebApplicationException.class, () -> denied.resetToDefault("no.such.key"));
    assertEquals(403, oracle.getResponse().getStatus());

    assertNull(adaptor(() -> true).resetToDefault("no.such.key"));
    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertTrue(audits.isEmpty());
  }

  @Test
  void resetCorsPairGuardRejectsBeforeAnyWrite9481() throws Exception {
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);
    // An explicit origin list with credentials enabled is valid; resetting allowedOrigins
    // would restore the "*" default and recreate the rejected pair, so it must 400 cleanly.
    adaptor.updateValue("allowedOrigins", "https://example.com");
    adaptor.updateValue("allowCredentials", "true");
    byte[] before = Files.readAllBytes(propsPath);
    int auditCount = audits.size();

    assertThrows(
        IllegalArgumentException.class, () -> adaptor.resetToDefault("allowedOrigins"));

    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals("https://example.com", persistedProp("allowedOrigins"));
    assertEquals(auditCount, audits.size(), "rejected resets must not be audited as changes");
  }

  @Test
  void listValuesWithNullByteAreRejected9481() throws Exception {
    byte[] before = Files.readAllBytes(propsPath);
    ConfigurationCatalogAdaptor adaptor = adaptor(() -> true);

    // Interior NUL in a comma-separated list: rejected (the #9481 gap — list validation only
    // rejected CR/LF while string/path validation already rejected '\0' via rejectLineBreaks).
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("enabledCiphers", "TLS_AES_256_GCM_SHA384,\u0000TLS_CHACHA20"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("allowedOrigins", "https://a\u0000.example.com"));
    // CR/LF in lists remain rejected, and NUL in a free-form string was already rejected.
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("allowedMethods", "GET,\nPOST"));
    assertThrows(
        IllegalArgumentException.class,
        () -> adaptor.updateValue("auth.mail.host", "smtp\u0000.example.com"));

    assertEquals(new String(before, StandardCharsets.UTF_8), Files.readString(propsPath));
    assertEquals(0, backupCount(), "rejected writes must not create backups");
    assertTrue(audits.isEmpty(), "rejected writes must not be audited as changes");
  }
}
