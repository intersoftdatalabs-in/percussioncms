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
import com.percussion.rest.configcatalog.ConfigurationCatalogExport;
import jakarta.ws.rs.WebApplicationException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Configuration catalog adaptor (#9029 Slice 1): RBAC read, search/filter, and the hard rule that
 * secret values are never returned raw — only {@code ********} plus a configured flag.
 */
@Tag("UnitTest")
class ConfigurationCatalogAdaptorTest {

  private static final String RAW_SECRET = "s3cr3t-mail-password-value";

  private static ConfigurationCatalogAdaptor adaptor(Map<String, String> props) {
    return adaptor(props, true);
  }

  /** Admin caller sees both visibilities; {@code admin=false} models a Designer-only caller. */
  private static ConfigurationCatalogAdaptor adaptor(Map<String, String> props, boolean admin) {
    return new ConfigurationCatalogAdaptor(
        () -> true,
        () -> admin,
        props::get,
        () -> Map.of("requestRoot", "Rhythmyx", "userSessionTimeout", "900"),
        null,
        null,
        null,
        null,
        null,
        null);
  }

  private static ConfigurationCatalogEntry byKey(
      List<ConfigurationCatalogEntry> entries, String key) {
    return entries.stream()
        .filter(e -> e.getKey().equals(key))
        .findFirst()
        .orElseThrow(() -> new AssertionError("missing entry " + key));
  }

  @Test
  void catalogCoversBothSourceFiles() {
    List<ConfigurationCatalogEntry> all = adaptor(Map.of()).listEntries(null, null, null);
    assertTrue(all.stream().anyMatch(e -> "server.properties".equals(e.getSourceFile())));
    assertTrue(all.stream().anyMatch(e -> "config.xml".equals(e.getSourceFile())));
    assertTrue(all.size() >= 30, "Server/JVM catalog should be substantive, was " + all.size());
    for (ConfigurationCatalogEntry e : all) {
      assertNotNull(e.getKey());
      assertNotNull(e.getCategory());
      assertNotNull(e.getDataType());
      assertNotNull(e.getRestartRequired());
      assertNotNull(e.getVisibility());
    }
  }

  @Test
  void secretValueIsAlwaysMaskedNeverRaw() {
    ConfigurationCatalogAdaptor adaptor = adaptor(Map.of("auth.mail.password", RAW_SECRET));
    ConfigurationCatalogEntry secret = adaptor.findEntryByKey("auth.mail.password");
    assertEquals("********", secret.getCurrentValue());
    assertFalse(secret.getCurrentValue().contains(RAW_SECRET));
    assertTrue(secret.getSecret());
    assertTrue(secret.getSecretConfigured());
    // List path masks identically.
    ConfigurationCatalogEntry listed =
        byKey(adaptor.listEntries(null, null, null), "auth.mail.password");
    assertEquals("********", listed.getCurrentValue());
    // Raw secret must not appear anywhere in the serialized-ish field set.
    for (var field : ConfigurationCatalogEntry.class.getDeclaredFields()) {
      field.setAccessible(true);
      try {
        Object v = field.get(secret);
        if (v instanceof String s) {
          assertFalse(s.contains(RAW_SECRET), "raw secret leaked via field " + field.getName());
        }
      } catch (IllegalAccessException e) {
        throw new AssertionError(e);
      }
    }
  }

  @Test
  void unsetSecretIsNullValueAndNotConfigured() {
    ConfigurationCatalogEntry secret = adaptor(Map.of()).findEntryByKey("auth.mail.password");
    assertNull(secret.getCurrentValue());
    assertFalse(secret.getSecretConfigured());
  }

  @Test
  void passwordPolicyKnobIsNotMasked() {
    // auth.password.minLength mentions "password" but is a public integer policy knob.
    ConfigurationCatalogEntry entry =
        adaptor(Map.of("auth.password.minLength", "14")).findEntryByKey("auth.password.minLength");
    assertFalse(entry.getSecret());
    assertEquals("14", entry.getCurrentValue());
    assertTrue(entry.getModifiedFromDefault());
  }

  @Test
  void nonSecretLiveValueAndModifiedFromDefault() {
    ConfigurationCatalogAdaptor adaptor =
        adaptor(Map.of("bindPort", "8080", "requestTimeMax", "60"));
    ConfigurationCatalogEntry changed = adaptor.findEntryByKey("bindPort");
    assertEquals("8080", changed.getCurrentValue());
    assertEquals("9992", changed.getDefaultValue());
    assertTrue(changed.getModifiedFromDefault());
    assertTrue(changed.getRestartRequired());
    // Same-as-default live value is not "modified".
    assertFalse(adaptor.findEntryByKey("requestTimeMax").getModifiedFromDefault());
    // Absent live value falls back to default for the modified comparison.
    assertFalse(adaptor(Map.of()).findEntryByKey("bindPort").getModifiedFromDefault());
  }

  @Test
  void configXmlValuesComeFromXmlLookupNotProperties() {
    ConfigurationCatalogAdaptor adaptor = adaptor(Map.of("requestRoot", "WRONG"));
    ConfigurationCatalogEntry entry = adaptor.findEntryByKey("requestRoot");
    assertEquals("Rhythmyx", entry.getCurrentValue());
    assertEquals("config.xml", entry.getSourceFile());
    ConfigurationCatalogEntry timeout = adaptor.findEntryByKey("userSessionTimeout");
    assertEquals("900", timeout.getCurrentValue());
    assertTrue(timeout.getModifiedFromDefault());
  }

  @Test
  void searchMatchesKeyDisplayDescriptionCategoryAndSource() {
    ConfigurationCatalogAdaptor adaptor = adaptor(Map.of());
    assertEquals(1, adaptor.listEntries("bindPort", null, null).size());
    assertTrue(adaptor.listEntries("thread", null, null).stream()
        .allMatch(e -> (e.getKey() + e.getDisplayName() + e.getDescription() + e.getCategory())
            .toLowerCase().contains("thread")));
    assertTrue(adaptor.listEntries("zzz-no-match-zzz", null, null).isEmpty());
  }

  @Test
  void categoryAndSourceFileFiltersAreExactCaseInsensitive() {
    ConfigurationCatalogAdaptor adaptor = adaptor(Map.of());
    List<ConfigurationCatalogEntry> security =
        adaptor.listEntries(null, "security", null);
    assertFalse(security.isEmpty());
    assertTrue(security.stream().allMatch(e -> "Security".equals(e.getCategory())));
    List<ConfigurationCatalogEntry> xml =
        adaptor.listEntries(null, null, "CONFIG.XML");
    assertTrue(xml.stream().allMatch(e -> "config.xml".equals(e.getSourceFile())));
    assertTrue(adaptor.listEntries(null, "NoSuchCategory", null).isEmpty());
  }

  @Test
  void catalogContainsSixteenLiveKeysWithAccurateMetadata() {
    // #9067: keys read by production code from server.properties, pinned against the shipped
    // server.properties values / code defaults in system/config/server.properties.
    List<ConfigurationCatalogEntry> all = adaptor(Map.of()).listEntries(null, null, null);
    assertTrue(all.size() >= 53, "37 Server/JVM keys + 16 live keys, was " + all.size());
    String[][] expected =
        {
          {"allowedOrigins", "list", "*"},
          {"allowedMethods", "list", "GET,POST,OPTIONS,HEAD,PUT,DELETE,PATCH"},
          {"allowCredentials", "boolean", "false"},
          {"sameSiteCookieMode", "string", "Lax"},
          {"proxyProtocol", "string", null},
          {"publicCmsHostname", "string", ""},
          {"auth.publicBaseUrl", "string", ""},
          {"disableFolderItemSecurity", "boolean", "false"},
          {"folderSecurityOverridesWorkflowSecurity", "boolean", "true"},
          {"loginAutoComplete", "string", "off"},
          {"allowItemValidationOnPublicItems", "boolean", "false"},
          {"maxIndexWriterRamBeforeFlush", "integer", null},
          {"enableDebugTools", "boolean", "false"},
          {"enableEstimateStatistics", "boolean", "true"},
          {"enablePagination", "boolean", "false"},
          {"domain", "string", null},
        };
    for (String[] row : expected) {
      ConfigurationCatalogEntry entry = byKey(all, row[0]);
      assertEquals(row[1], entry.getDataType(), row[0] + " dataType");
      assertEquals(row[2], entry.getDefaultValue(), row[0] + " defaultValue");
      assertEquals("server.properties", entry.getSourceFile(), row[0] + " sourceFile");
      assertFalse(entry.getSecret(), row[0] + " must not be secret");
      assertNotNull(entry.getCategory(), row[0] + " category");
      assertNotNull(entry.getVisibility(), row[0] + " visibility");
    }
    // CORS filter is initialized once at startup; the rest are read live per request.
    assertTrue(byKey(all, "allowedOrigins").getRestartRequired());
    assertTrue(byKey(all, "allowCredentials").getRestartRequired());
    assertFalse(byKey(all, "sameSiteCookieMode").getRestartRequired());
    assertFalse(byKey(all, "publicCmsHostname").getRestartRequired());
    assertFalse(byKey(all, "enableDebugTools").getRestartRequired());
    // Visibility split: security/CORS/proxy keys are ADMIN, search/diagnostics tuning DEVELOPER.
    assertEquals("ADMIN", byKey(all, "allowedOrigins").getVisibility());
    assertEquals("ADMIN", byKey(all, "auth.publicBaseUrl").getVisibility());
    assertEquals("DEVELOPER", byKey(all, "maxIndexWriterRamBeforeFlush").getVisibility());
    assertEquals("DEVELOPER", byKey(all, "enableDebugTools").getVisibility());
  }

  @Test
  void catalogCoversAuthAndSecurityKeysWithAccurateMetadata() {
    // #9119: the remaining high-value Auth/Mail/MFA/RateLimit/Token/WebAuthn and HTTP
    // security-header keys from the shipped server.properties, pinned against the shipped
    // values in system/config/server.properties. Auth keys are read live per request/mail
    // send (no restart); header values are cached by PSSecurityUtility at startup (restart).
    List<ConfigurationCatalogEntry> all = adaptor(Map.of()).listEntries(null, null, null);
    assertTrue(all.size() >= 104, "53 prior definitions + 51 auth/security keys, was " + all.size());
    String[][] expected =
        {
          {"auth.mail.username", "string", "", "false"},
          {"auth.mail.from", "string", "", "false"},
          {"auth.mail.fromName", "string", "Percussion CMS", "false"},
          {"auth.mail.startTls", "boolean", "true", "false"},
          {"auth.mail.startTlsRequired", "boolean", "true", "false"},
          {"auth.mail.ssl", "boolean", "false", "false"},
          {"auth.mail.sslCheckServerIdentity", "boolean", "true", "false"},
          {"auth.mail.connectTimeoutMs", "integer", "10000", "false"},
          {"auth.mail.socketTimeoutMs", "integer", "10000", "false"},
          {"auth.mail.fallbackWorkflowSmtp", "boolean", "true", "false"},
          {"auth.directory.trustEmailVerified", "boolean", "false", "false"},
          {"auth.email.required", "boolean", "true", "false"},
          {"auth.email.uniqueForRecovery", "boolean", "false", "false"},
          {"auth.mfa.mode", "string", "optional", "false"},
          {"auth.mfa.requiredCohorts", "list", "", "false"},
          {"auth.mfa.issuer", "string", "Percussion CMS", "false"},
          {"auth.mfa.totpAllowedDriftSteps", "integer", "1", "false"},
          {"auth.mfa.maxFailedAttempts", "integer", "5", "false"},
          {"auth.mfa.lockoutMinutes", "integer", "15", "false"},
          {"auth.mfa.challengeTtlMinutes", "integer", "10", "false"},
          {"auth.mfa.stepUpWindowMinutes", "integer", "5", "false"},
          {"auth.mfa.rememberDeviceDays", "integer", "0", "false"},
          {"auth.token.adminBreakGlassTtlMinutes", "integer", "60", "false"},
          {"auth.token.emailVerifyTtlMinutes", "integer", "30", "false"},
          {"auth.token.passwordResetTtlMinutes", "integer", "20", "false"},
          {"auth.rateLimit.forgotUsernamePerIpPerHour", "integer", "15", "false"},
          {"auth.rateLimit.forgotUsernamePerEmailPerHour", "integer", "5", "false"},
          {"auth.rateLimit.emailVerifyResendPerUserPerHour", "integer", "5", "false"},
          {"auth.rateLimit.mfaVerifyPerIpPerMinute", "integer", "20", "false"},
          {"auth.rateLimit.mfaVerifyPerUserPerMinute", "integer", "10", "false"},
          {"auth.rateLimit.passwordResetPerIpPerHour", "integer", "15", "false"},
          {"auth.rateLimit.passwordResetPerAccountPerHour", "integer", "5", "false"},
          {"auth.scim.rateLimit.failedAuthPerIpPerMinute", "integer", "20", "false"},
          {"auth.scim.rateLimit.requestsPerTokenPerMinute", "integer", "600", "false"},
          {"auth.scim.rateLimit.bulkPerTokenPerMinute", "integer", "60", "false"},
          {"auth.sso.rateLimit.requestsPerIpPerMinute", "integer", "60", "false"},
          {"auth.sso.rateLimit.loginPerProviderPerMinute", "integer", "120", "false"},
          {"auth.sso.rateLimit.trustedProxies", "list", "", "false"},
          {"auth.housekeeping.enabled", "boolean", "true", "false"},
          {"auth.housekeeping.intervalMinutes", "integer", "60", "false"},
          {"auth.webauthn.rpId", "string", "", "false"},
          {"auth.webauthn.rpName", "string", "Percussion CMS", "false"},
          {"auth.webauthn.allowedOrigins", "list", "", "false"},
          {"auth.webauthn.userVerification", "string", "preferred", "false"},
          {"auth.webauthn.attestation", "string", "none", "false"},
          {"auth.webauthn.allowedAaguids", "list", "", "false"},
          {"auth.webauthn.blockedAaguids", "list", "", "false"},
          {"auth.sso.breakGlassLocalAdminEnabled", "boolean", null, "false"},
          {"allowedHeaders", "list",
              "Content-Type, Access-Control-Allow-Origin, Access-Control-Allow-Headers,"
                  + " Authorization, X-Requested-With, X-UA-Compatible, OWASP-CSRFTOKEN,User-Agent",
              "true"},
          {"requireContentSecurityPolicy", "boolean", "true", "true"},
          {"requireStrictTransportSecurity", "boolean", "false", "true"},
          {"stricttransportsecuritymaxage", "integer", "300", "true"},
          {"requireXContentTypeOptions", "boolean", "true", "true"},
          {"xContentTypeOptions", "string", "nosniff", "true"},
          {"requireXFrameOptions", "boolean", "false", "true"},
          {"xFrameOptions", "string", "SAMEORIGIN", "true"},
          {"requireXXSSProtection", "boolean", "true", "true"},
          {"xXSSProtection", "string", "1; mode=block", "true"},
          {"sendErrorStackToClient", "boolean", "false", "true"},
        };
    for (String[] row : expected) {
      ConfigurationCatalogEntry entry = byKey(all, row[0]);
      assertEquals(row[1], entry.getDataType(), row[0] + " dataType");
      assertEquals(row[2], entry.getDefaultValue(), row[0] + " defaultValue");
      assertEquals("server.properties", entry.getSourceFile(), row[0] + " sourceFile");
      assertEquals(Boolean.valueOf(row[3]), entry.getRestartRequired(), row[0] + " restartRequired");
      assertEquals("ADMIN", entry.getVisibility(), row[0] + " visibility");
      assertEquals("Security", entry.getCategory(), row[0] + " category");
      assertFalse(entry.getSecret(), row[0] + " must not be secret");
    }
    // The shipped CSP is long; pin its shape instead of duplicating the whole literal.
    ConfigurationCatalogEntry csp = byKey(all, "contentSecurityPolicy");
    assertEquals("string", csp.getDataType());
    assertTrue(csp.getDefaultValue().startsWith("default-src * data: http: https:"));
    assertTrue(csp.getDefaultValue().contains("frame-ancestors * 'self'"));
    // The shipped file escapes colons in object-src (data\\:); Properties.load unescapes
    // them, so the catalog default must be the loaded form or stock installs would
    // falsely report modified-from-default (#9119 agy review).
    assertTrue(csp.getDefaultValue().contains("object-src * 'self' data: blob: http: https:"));
    assertFalse(csp.getDefaultValue().contains("\\:"));
    assertTrue(csp.getRestartRequired());
    assertEquals("ADMIN", csp.getVisibility());
    assertFalse(csp.getSecret());
    // Live values surface verbatim (and flag modified-from-default) for the new keys.
    ConfigurationCatalogAdaptor live =
        adaptor(Map.of("auth.mfa.mode", "required", "auth.mail.connectTimeoutMs", "5000"));
    assertEquals("required", live.findEntryByKey("auth.mfa.mode").getCurrentValue());
    assertTrue(live.findEntryByKey("auth.mfa.mode").getModifiedFromDefault());
    assertEquals("5000", live.findEntryByKey("auth.mail.connectTimeoutMs").getCurrentValue());
  }

  @Test
  void catalogCoversWebAuthnTrustAnchorKeysWithAccurateMetadata9436() {
    List<ConfigurationCatalogEntry> all = adaptor(Map.of()).listEntries(null, null, null);
    String[][] expected = {
      {"auth.webauthn.trustAnchors.keystorePath", "string", "", "false"},
      {"auth.webauthn.trustAnchors.keystorePassword", "string", "", "true"},
      {"auth.webauthn.trustAnchors.keystoreType", "string", "JKS", "false"},
      {"auth.webauthn.trustAnchors.mdsMetadataUrl", "string", "", "false"},
      {"auth.webauthn.trustAnchors.mdsRootCertificatePath", "string", "", "false"},
      {"auth.webauthn.trustAnchors.mdsCacheMinutes", "integer", "1440", "false"},
    };
    for (String[] row : expected) {
      ConfigurationCatalogEntry entry = byKey(all, row[0]);
      assertEquals(row[1], entry.getDataType(), row[0] + " dataType");
      if (Boolean.parseBoolean(row[3])) {
        // Secrets are masked in catalog output, including their default value.
        org.junit.jupiter.api.Assertions.assertNull(
            entry.getDefaultValue(), row[0] + " secret defaultValue must be masked");
      } else {
        assertEquals(row[2], entry.getDefaultValue(), row[0] + " defaultValue");
      }
      assertEquals("server.properties", entry.getSourceFile(), row[0] + " sourceFile");
      assertEquals(Boolean.valueOf(row[3]), entry.getSecret(), row[0] + " secret");
      assertEquals(Boolean.FALSE, entry.getRestartRequired(), row[0] + " restartRequired");
      assertEquals("ADMIN", entry.getVisibility(), row[0] + " visibility");
      assertEquals("Security", entry.getCategory(), row[0] + " category");
    }
  }

  @Test
  void catalogCoversRemainingServerKeysWithAccurateMetadata9175() {
    // #9175: the last 32 shipped server.properties keys, absent from the catalog at the
    // #9119 baseline, pinned against the shipped values in system/config/server.properties.
    // Columns: key, dataType, defaultValue, restartRequired, visibility.
    List<ConfigurationCatalogEntry> all = adaptor(Map.of()).listEntries(null, null, null);
    assertTrue(all.size() >= 133, "101 prior definitions + 32 remaining keys, was " + all.size());
    String[][] expected =
        {
          {"inlineSearchUsesContentBrowser", "boolean", "true", "false", "ADMIN"},
          {"pubLogArchiveLocation", "string", "", "true", "ADMIN"},
          {"defaultActiveAssemblyMode", "integer", "1", "false", "ADMIN"},
          {"notificationUrlTarget", "string", "activeAssembly", "false", "ADMIN"},
          {"allowTrueInlineTemplates", "boolean", "false", "false", "ADMIN"},
          {"catalogPageMax", "integer", "-1", "false", "ADMIN"},
          {"importPageMax", "integer", "-1", "true", "ADMIN"},
          {"importTimeOut", "integer", "30", "false", "ADMIN"},
          {"assignmentTypeCalculationFilterCommunityRoles", "boolean", "false", "true", "ADMIN"},
          {"CLOUD_LICENSES_URL", "string", "https://licensing.percussion.com", "false", "ADMIN"},
          {"isWidgetBuilderActive", "boolean", "true", "false", "ADMIN"},
          {"AUTO_MANAGE_LOCAL_PATHS", "boolean", "true", "false", "ADMIN"},
          {"publishNonPageMetadata", "boolean", "true", "false", "ADMIN"},
          {"clientSessionWarning", "integer", "5", "false", "ADMIN"},
          {"useXMLAssemblerCache", "boolean", "false", "true", "DEVELOPER"},
          {"imageThumbnailWidth", "integer", "50", "false", "DEVELOPER"},
          {"cacheControlRequired", "boolean", "true", "true", "ADMIN"},
          {"cacheControl", "string", "no-cache='Set-Cookie, Set-Cookie2',must-revalidate", "true",
              "ADMIN"},
          {"enableAuditLogging", "boolean", "true", "true", "ADMIN"},
          {"auditLogConfigurationFile", "string", "perc-auditlog.properties", "true", "ADMIN"},
          {"systemAuditLogRetentionDays", "integer", "365", "true", "ADMIN"},
          {"systemAuditLogSeedIfEmpty", "boolean", "true", "true", "ADMIN"},
          {"optimizePublishWithChecksum", "boolean", "false", "false", "ADMIN"},
          {"brokenManagedLinkBehavior", "string", "deadLink", "false", "ADMIN"},
          {"maxUsersAllowed", "integer", "0", "false", "ADMIN"},
          {"secureKeyRotationTime", "integer", "0", "true", "ADMIN"},
          {"noCacheTemplates", "list", "", "false", "DEVELOPER"},
          {"MAX_SUMMARY_CACHE_SIZE", "integer", "10000", "true", "DEVELOPER"},
          {"disableHTMLCleaningExtensions", "boolean", "false", "false", "ADMIN"},
          {"allowLinksToOrphans", "boolean", "true", "false", "ADMIN"},
          {"screenshotCommandLine", "string", "", "true", "DEVELOPER"},
          {"allowExternalAvatarFetch", "boolean", "true", "true", "ADMIN"},
        };
    for (String[] row : expected) {
      ConfigurationCatalogEntry entry = byKey(all, row[0]);
      assertEquals(row[1], entry.getDataType(), row[0] + " dataType");
      assertEquals(row[2], entry.getDefaultValue(), row[0] + " defaultValue");
      assertEquals("server.properties", entry.getSourceFile(), row[0] + " sourceFile");
      assertEquals(
          Boolean.valueOf(row[3]), entry.getRestartRequired(), row[0] + " restartRequired");
      assertEquals(row[4], entry.getVisibility(), row[0] + " visibility");
      assertNotNull(entry.getCategory(), row[0] + " category");
      assertFalse(entry.getSecret(), row[0] + " must not be secret");
      assertFalse(entry.getReadOnly(), row[0] + " must be writable");
    }
    // Every shipped server.properties key is now cataloged: the 32 rows above are exactly
    // the keys missing at the #9119 baseline. DEVELOPER tuning keys stay visible to
    // Designer callers; ADMIN keys remain unprobeable (404 at the resource).
    ConfigurationCatalogAdaptor designer = adaptor(Map.of(), false);
    assertNotNull(designer.findEntryByKey("screenshotCommandLine"));
    assertNotNull(designer.findEntryByKey("MAX_SUMMARY_CACHE_SIZE"));
    assertNull(designer.findEntryByKey("cacheControl"));
    assertNull(designer.findEntryByKey("enableAuditLogging"));
    // Live values surface verbatim and flag modified-from-default for the new keys.
    ConfigurationCatalogAdaptor live = adaptor(Map.of("importTimeOut", "60", "catalogPageMax", "25"));
    assertEquals("60", live.findEntryByKey("importTimeOut").getCurrentValue());
    assertTrue(live.findEntryByKey("importTimeOut").getModifiedFromDefault());
    assertEquals("25", live.findEntryByKey("catalogPageMax").getCurrentValue());
  }

  @Test
  void designerOnlyCallerSeesOnlyDeveloperEntriesAndCannotProbeAdminKeys() {
    ConfigurationCatalogAdaptor designer = adaptor(Map.of("bindPort", "8080"), false);
    List<ConfigurationCatalogEntry> visible = designer.listEntries(null, null, null);
    assertFalse(visible.isEmpty());
    assertTrue(
        visible.stream().allMatch(e -> "DEVELOPER".equals(e.getVisibility())),
        "Designer list must contain only DEVELOPER entries: " + visible.stream().map(ConfigurationCatalogEntry::getKey).toList());
    assertTrue(visible.stream().anyMatch(e -> "consoleColumns".equals(e.getKey())));
    assertTrue(visible.stream().anyMatch(e -> "maxIndexWriterRamBeforeFlush".equals(e.getKey())));
    assertTrue(visible.stream().noneMatch(e -> "bindPort".equals(e.getKey())));
    assertTrue(visible.stream().noneMatch(e -> "allowedOrigins".equals(e.getKey())));
    // Probing an ADMIN key by name is indistinguishable from an unknown key (404 at resource).
    assertNull(designer.findEntryByKey("bindPort"));
    assertNull(designer.findEntryByKey("allowedOrigins"));
    assertNull(designer.findEntryByKey("auth.publicBaseUrl"));
    // #9119: the new ADMIN auth/security keys are equally unprobeable.
    assertNull(designer.findEntryByKey("auth.mfa.mode"));
    assertNull(designer.findEntryByKey("auth.mail.username"));
    assertNull(designer.findEntryByKey("auth.sso.breakGlassLocalAdminEnabled"));
    assertNull(designer.findEntryByKey("requireXFrameOptions"));
    assertTrue(
        visible.stream().noneMatch(e -> e.getKey().startsWith("auth.")),
        "Designer list must not contain any auth.* ADMIN keys");
    assertNull(designer.findEntryByKey("no.such.key"));
    assertNotNull(designer.findEntryByKey("consoleColumns"));
    assertNotNull(designer.findEntryByKey("enableDebugTools"));
  }

  @Test
  void adminCallerSeesBothAdminAndDeveloperEntries() {
    ConfigurationCatalogAdaptor admin = adaptor(Map.of(), true);
    assertNotNull(admin.findEntryByKey("bindPort"));
    assertEquals("ADMIN", admin.findEntryByKey("bindPort").getVisibility());
    assertNotNull(admin.findEntryByKey("allowedOrigins"));
    assertNotNull(admin.findEntryByKey("consoleColumns"));
    assertTrue(admin.listEntries(null, null, null).stream()
        .anyMatch(e -> "ADMIN".equals(e.getVisibility())));
    assertTrue(admin.listEntries(null, null, null).stream()
        .anyMatch(e -> "DEVELOPER".equals(e.getVisibility())));
  }

  @Test
  void unknownKeyReturnsNull() {
    assertNull(adaptor(Map.of()).findEntryByKey("no.such.key"));
    assertNull(adaptor(Map.of()).findEntryByKey(null));
  }

  @Test
  void nonPrivilegedCallerIs403ForListAndDetail() {
    ConfigurationCatalogAdaptor denied =
        new ConfigurationCatalogAdaptor(() -> false, k -> "x", Map::of);
    WebApplicationException listEx = assertThrows(
        WebApplicationException.class, () -> denied.listEntries(null, null, null));
    assertEquals(403, listEx.getResponse().getStatus());
    // Detail must 403 before lookup (no existence oracle for unknown keys).
    WebApplicationException detailEx = assertThrows(
        WebApplicationException.class, () -> denied.findEntryByKey("no.such.key"));
    assertEquals(403, detailEx.getResponse().getStatus());
  }

  @Test
  void exportEnvelopeHasSchemaVersionFixedTimestampAndMaskedSecrets() {
    // #9068: envelope + fixed clock seam pins exportedAt; entries reuse the list masking path,
    // so a configured secret exports as ******** and the raw value appears in no field.
    ConfigurationCatalogAdaptor adaptor =
        new ConfigurationCatalogAdaptor(
            () -> true,
            () -> true,
            Map.of("auth.mail.password", RAW_SECRET)::get,
            () -> Map.of(),
            null,
            null,
            null,
            null,
            null,
            Clock.fixed(Instant.parse("2026-01-02T03:04:05Z"), ZoneOffset.UTC));
    ConfigurationCatalogExport export = adaptor.exportEntries(null, null, null);
    assertEquals(ConfigurationCatalogExport.SCHEMA_VERSION, export.getSchemaVersion());
    assertEquals("2026-01-02T03:04:05Z", export.getExportedAt());
    assertNotNull(export.getEntries());
    assertFalse(export.getEntries().isEmpty());
    ConfigurationCatalogEntry secret = byKey(export.getEntries(), "auth.mail.password");
    assertEquals("********", secret.getCurrentValue());
    for (ConfigurationCatalogEntry e : export.getEntries()) {
      for (var field : ConfigurationCatalogEntry.class.getDeclaredFields()) {
        field.setAccessible(true);
        try {
          Object v = field.get(e);
          if (v instanceof String s) {
            assertFalse(
                s.contains(RAW_SECRET), "raw secret leaked via field " + field.getName());
          }
        } catch (IllegalAccessException ex) {
          throw new AssertionError(ex);
        }
      }
    }
    // Unset secret exports as null, never an empty-string raw value.
    ConfigurationCatalogEntry unset =
        byKey(adaptor(Map.of()).exportEntries(null, null, null).getEntries(), "auth.mail.password");
    assertNull(unset.getCurrentValue());
  }

  @Test
  void exportRespectsFiltersAndDesignerVisibility() {
    ConfigurationCatalogAdaptor admin = adaptor(Map.of("bindPort", "8080"));
    ConfigurationCatalogExport security = admin.exportEntries(null, "Security", null);
    assertFalse(security.getEntries().isEmpty());
    assertTrue(security.getEntries().stream().allMatch(e -> "Security".equals(e.getCategory())));
    ConfigurationCatalogExport xml = admin.exportEntries(null, null, "config.xml");
    assertTrue(xml.getEntries().stream().allMatch(e -> "config.xml".equals(e.getSourceFile())));
    assertEquals(1, admin.exportEntries("bindPort", null, null).getEntries().size());

    // Designer-only export inherits the #9067 list filter: no ADMIN keys at all.
    ConfigurationCatalogAdaptor designer = adaptor(Map.of(), false);
    ConfigurationCatalogExport designerExport = designer.exportEntries(null, null, null);
    assertTrue(
        designerExport.getEntries().stream()
            .allMatch(e -> "DEVELOPER".equals(e.getVisibility())));
    assertTrue(designerExport.getEntries().stream().noneMatch(e -> "bindPort".equals(e.getKey())));
    assertTrue(
        designerExport.getEntries().stream()
            .anyMatch(e -> "consoleColumns".equals(e.getKey())));
  }

  @Test
  void exportForbiddenForNonPrivilegedCaller() {
    ConfigurationCatalogAdaptor denied =
        new ConfigurationCatalogAdaptor(() -> false, k -> "x", Map::of);
    WebApplicationException ex = assertThrows(
        WebApplicationException.class, () -> denied.exportEntries(null, null, null));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void exportBrowseFiltersMatchListExactly() {
    // #9558 AC1: export honors q/category/sourceFile plus modifiedOnly/pendingRestart/readOnly/
    // visibility identically to GET /configcatalog (parity pinned key-for-key below).
    ConfigurationCatalogAdaptor admin = adaptor(Map.of("bindPort", "8080"));

    ConfigurationCatalogExport modified =
        admin.exportEntries(null, null, null, true, null, null, null);
    assertFalse(modified.getEntries().isEmpty());
    assertTrue(
        modified.getEntries().stream()
            .allMatch(e -> Boolean.TRUE.equals(e.getModifiedFromDefault())));
    assertTrue(modified.getEntries().stream().anyMatch(e -> "bindPort".equals(e.getKey())));

    ConfigurationCatalogExport notPending =
        admin.exportEntries(null, null, null, null, false, null, null);
    assertTrue(
        notPending.getEntries().stream()
            .allMatch(e -> !Boolean.TRUE.equals(e.getPendingRestart())));

    // Writable-only exports only writable entries. Read-only-only export must match the
    // read-only list key-for-key: production discovery may find deployed read-only files on a
    // dev machine (for example rxconfig/secure/.key, #9761), so parity — not emptiness — is
    // the invariant (the fixture itself injects no discovery supplier).
    ConfigurationCatalogExport writable =
        admin.exportEntries(null, null, null, null, null, false, null);
    assertTrue(
        writable.getEntries().stream().allMatch(e -> !Boolean.TRUE.equals(e.getReadOnly())));
    assertFalse(writable.getEntries().isEmpty());
    var readOnlyListed = admin.listEntries(null, null, null, null, null, true, null);
    var readOnlyExported =
        admin.exportEntries(null, null, null, null, null, true, null).getEntries();
    assertEquals(
        readOnlyListed.stream().map(ConfigurationCatalogEntry::getKey).toList(),
        readOnlyExported.stream().map(ConfigurationCatalogEntry::getKey).toList());
    assertTrue(
        readOnlyExported.stream().allMatch(e -> Boolean.TRUE.equals(e.getReadOnly())));

    ConfigurationCatalogExport adminOnly =
        admin.exportEntries(null, null, null, null, null, null, "admin");
    assertTrue(adminOnly.getEntries().stream().allMatch(e -> "ADMIN".equals(e.getVisibility())));
    ConfigurationCatalogExport developerOnly =
        admin.exportEntries(null, null, null, null, null, null, "DEVELOPER");
    assertTrue(
        developerOnly.getEntries().stream().allMatch(e -> "DEVELOPER".equals(e.getVisibility())));
    assertFalse(developerOnly.getEntries().isEmpty());

    // Combined-filter parity: export keys == list keys for the same filter set.
    var listed = admin.listEntries("port", null, null, true, false, false, "ADMIN");
    var exported = admin.exportEntries("port", null, null, true, false, false, "ADMIN");
    assertEquals(
        listed.stream().map(ConfigurationCatalogEntry::getKey).toList(),
        exported.getEntries().stream().map(ConfigurationCatalogEntry::getKey).toList());

    // Invalid visibility is 400-bound after RBAC, exactly as on the list path.
    assertThrows(
        IllegalArgumentException.class,
        () -> admin.exportEntries(null, null, null, null, null, null, "ROOT"));

    // Designer-only callers never receive ADMIN entries even when asking for them (#9558 AC1).
    ConfigurationCatalogAdaptor designer = adaptor(Map.of(), false);
    assertTrue(
        designer
            .exportEntries(null, null, null, null, null, null, "ADMIN")
            .getEntries()
            .isEmpty());
  }

  @Test
  void secretHeuristicMasksCredentialLikeKeysButNotTtls() {
    // Direct catalog-level pin for the defense-in-depth heuristic.
    ConfigurationCatalog.Definition credential = new ConfigurationCatalog.Definition(
        "smtpPassword", "SMTP password", "desc", "Security", "server.properties", "string", "",
        false, true, "ADMIN", false);
    assertTrue(ConfigurationCatalog.isSecret(credential));
    ConfigurationCatalog.Definition ttl = new ConfigurationCatalog.Definition(
        "auth.token.passwordResetTtlMinutes", "Reset TTL", "desc", "Security",
        "server.properties", "integer", "20", false, false, "ADMIN", false);
    assertFalse(ConfigurationCatalog.isSecret(ttl));
    // #9119: rate-limit counters mention "password" (passwordResetPer*) but are public
    // integer policy knobs, not credentials.
    ConfigurationCatalog.Definition rateLimit = new ConfigurationCatalog.Definition(
        "auth.rateLimit.passwordResetPerIpPerHour", "Reset limit", "desc", "Security",
        "server.properties", "integer", "15", false, false, "ADMIN", false);
    assertFalse(ConfigurationCatalog.isSecret(rateLimit));
  }
}
