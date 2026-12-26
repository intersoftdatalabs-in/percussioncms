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
}
