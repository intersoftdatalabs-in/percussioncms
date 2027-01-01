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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Behavior pin for the table-driven integer ranges in {@code ConfigurationCatalog} (#9167):
 * {@code validateInteger} was refactored from a per-key switch ladder (cognitive 24) to lookup
 * tables (on current {@code main} this is the shared {@code NUMERIC_RULES} table from #9397,
 * which subsumed this PR's integer-only table at rebase), and these tests prove every rule
 * group's bounds, the exact rejection messages, the {@code auth.password.minLength} upper bound,
 * and integer canonicalization are unchanged.
 */
@Tag("UnitTest")
class ConfigurationCatalogValidateIntegerTest {

  private static String validate(String key, String value) {
    ConfigurationCatalog.Definition definition = ConfigurationCatalog.findByKey(key);
    assertNotNull(definition, "catalog definition for " + key);
    return ConfigurationCatalog.validateAndNormalize(definition, value);
  }

  private static void assertValid(String key, String value) {
    assertEquals(value, validate(key, value), "key " + key + " value '" + value + "'");
  }

  private static void assertInvalid(String key, String value, String rule) {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> validate(key, value),
            "key " + key + " value '" + value + "'");
    assertEquals("Invalid value for '" + key + "': " + rule, ex.getMessage());
  }

  @Test
  void portKeysRequireOneToSixtyFiveThousandFiveHundredThirtyFive() {
    assertValid("bindPort", "1");
    assertValid("bindPort", "9992");
    assertValid("bindPort", "65535");
    assertValid("proxyPort", "8080");
    assertValid("auth.mail.port", "587");
    assertInvalid("bindPort", "0", "must be a port number between 1 and 65535");
    assertInvalid("bindPort", "65536", "must be a port number between 1 and 65535");
    assertInvalid("auth.mail.port", "-1", "must be a port number between 1 and 65535");
  }

  @Test
  void atLeastMinusOneKeysAllowMinusOneButNotBelow() {
    assertValid("requestQueueDepthMax", "-1");
    assertValid("requestQueueDepthMax", "0");
    assertValid("maxSearchResult", "100");
    assertValid("MAX_SUMMARY_CACHE_SIZE", "10000");
    assertInvalid("requestQueueDepthMax", "-2", "must be -1 or greater");
    assertInvalid("importPageMax", "-2", "must be -1 or greater");
  }

  @Test
  void defaultActiveAssemblyModeAcceptsOnlyZeroOrOne() {
    assertValid("defaultActiveAssemblyMode", "0");
    assertValid("defaultActiveAssemblyMode", "1");
    assertInvalid(
        "defaultActiveAssemblyMode",
        "-1",
        "must be 0 (icons and borders) or 1 (no icons and borders)");
    assertInvalid(
        "defaultActiveAssemblyMode",
        "2",
        "must be 0 (icons and borders) or 1 (no icons and borders)");
  }

  @Test
  void atLeastOneKeysRejectZeroAndNegatives() {
    assertValid("requestTimeMax", "1");
    assertValid("consoleColumns", "110");
    assertValid("auth.mfa.maxFailedAttempts", "5");
    assertValid("auth.rateLimit.mfaVerifyPerIpPerMinute", "5");
    assertInvalid("requestTimeMax", "0", "must be at least 1");
    assertInvalid("auth.token.passwordResetTtlMinutes", "-5", "must be at least 1");
  }

  @Test
  void passwordMinLengthKeepsBothBoundsAndTheirMessages() {
    // Lower bound comes from the at-least-1 rule; the tighter upper bound is the former
    // post-switch check, applied only after the lower-bound rule passes.
    assertValid("auth.password.minLength", "1");
    assertValid("auth.password.minLength", "128");
    assertInvalid("auth.password.minLength", "0", "must be at least 1");
    assertInvalid("auth.password.minLength", "129", "must be at most 128");
  }

  @Test
  void authHousekeepingIntervalAcceptsOneTo1440Minutes() {
    assertValid("auth.housekeeping.intervalMinutes", "1");
    assertValid("auth.housekeeping.intervalMinutes", "60");
    assertValid("auth.housekeeping.intervalMinutes", "1440");
    assertInvalid("auth.housekeeping.intervalMinutes", "0", "must be at least 1");
    assertInvalid("auth.housekeeping.intervalMinutes", "1441", "must be at most 1440");
  }

  @Test
  void rememberDeviceDaysAcceptsZeroToNinety() {
    assertValid("auth.mfa.rememberDeviceDays", "0");
    assertValid("auth.mfa.rememberDeviceDays", "90");
    assertInvalid("auth.mfa.rememberDeviceDays", "-1", "must be 0 (disabled) to 90 days");
    assertInvalid("auth.mfa.rememberDeviceDays", "91", "must be 0 (disabled) to 90 days");
  }

  @Test
  void responseCloseDelayRequiresAtLeastTen() {
    assertValid("responseCloseDelay", "10");
    assertValid("responseCloseDelay", "250");
    assertInvalid("responseCloseDelay", "9", "must be at least 10");
  }

  @Test
  void zeroOrGreaterKeysRejectNegatives() {
    assertValid("userThreadMin", "0");
    assertValid("userThreadMax", "0");
    assertValid("userSessionTimeout", "1800");
    assertValid("stricttransportsecuritymaxage", "31536000");
    assertInvalid("userThreadMin", "-1", "must be 0 or greater");
    assertInvalid("auth.mfa.lockoutMinutes", "-1", "must be 0 or greater");
  }

  /**
   * Every key in every rule group rejects just outside its bound, so a key accidentally dropped
   * from the production table (which would silently fall back to generic-integer acceptance) fails
   * here. Group representatives above pin the valid side and exact messages.
   */
  @Test
  void everyTableKeyRejectsBelowItsBound() {
    String[][] groups = {
      {"bindPort", "proxyPort", "auth.mail.port"},
      {"requestQueueDepthMax", "maxSearchResult", "catalogPageMax", "importPageMax", "MAX_SUMMARY_CACHE_SIZE"},
      {"requestTimeMax", "consoleColumns", "fileCopyBufferSize", "imageThumbnailWidth",
        "auth.password.minLength", "maxIndexWriterRamBeforeFlush", "auth.mail.connectTimeoutMs",
        "auth.mail.socketTimeoutMs", "auth.mfa.maxFailedAttempts", "auth.mfa.challengeTtlMinutes",
        "auth.token.adminBreakGlassTtlMinutes", "auth.token.emailVerifyTtlMinutes",
        "auth.token.passwordResetTtlMinutes", "auth.rateLimit.emailVerifyResendPerUserPerHour",
        "auth.rateLimit.forgotUsernamePerEmailPerHour", "auth.rateLimit.forgotUsernamePerIpPerHour",
        "auth.rateLimit.mfaVerifyPerIpPerMinute", "auth.rateLimit.mfaVerifyPerUserPerMinute",
        "auth.rateLimit.passwordResetPerAccountPerHour", "auth.rateLimit.passwordResetPerIpPerHour",
        "auth.scim.rateLimit.failedAuthPerIpPerMinute",
        "auth.scim.rateLimit.requestsPerTokenPerMinute",
        "auth.scim.rateLimit.bulkPerTokenPerMinute",
        "auth.sso.rateLimit.requestsPerIpPerMinute",
        "auth.sso.rateLimit.loginPerProviderPerMinute",
        "auth.housekeeping.intervalMinutes", "configCatalog.audit.maxEntries"},
      {"responseCloseDelay"},
      {"userThreadMin", "userThreadMax", "userThreadTimeout", "userSessionTimeout", "importTimeOut",
        "clientSessionWarning", "maxUsersAllowed", "secureKeyRotationTime",
        "systemAuditLogRetentionDays", "auth.mfa.totpAllowedDriftSteps", "auth.mfa.lockoutMinutes",
        "auth.mfa.stepUpWindowMinutes", "stricttransportsecuritymaxage",
        "configCatalog.audit.maxAgeDays", "configCatalog.audit.rotatedMaxEntries"},
    };
    String[] belowBounds = {"0", "-2", "0", "9", "-1"};
    String[] messages = {
      "must be a port number between 1 and 65535",
      "must be -1 or greater",
      "must be at least 1",
      "must be at least 10",
      "must be 0 or greater",
    };
    for (int g = 0; g < groups.length; g++) {
      for (String key : groups[g]) {
        assertInvalid(key, belowBounds[g], messages[g]);
      }
    }
    // Bounded-above groups reject just above the bound for every key.
    assertInvalid("proxyPort", "65536", "must be a port number between 1 and 65535");
    assertInvalid("auth.mail.port", "65536", "must be a port number between 1 and 65535");
    assertInvalid(
        "defaultActiveAssemblyMode",
        "2",
        "must be 0 (icons and borders) or 1 (no icons and borders)");
  }

  /**
   * Audit retention keys (#9839 / #9868 Erlang BLOCK-1): catalog maxima mirror the store ceilings
   * in {@code ConfigurationCatalogAuditStore} (100000 entries, 36500 days) so an accepted value
   * never exceeds what {@code RetentionPolicy.sanitized()} delivers.
   */
  @Test
  void auditRetentionKeysAcceptStoreCeilingsAndRejectAbove() {
    assertValid("configCatalog.audit.maxEntries", "1");
    assertValid("configCatalog.audit.maxEntries", "2000");
    assertValid("configCatalog.audit.maxEntries", "100000");
    assertInvalid("configCatalog.audit.maxEntries", "0", "must be at least 1");
    assertInvalid("configCatalog.audit.maxEntries", "100001", "must be at most 100000");

    assertValid("configCatalog.audit.maxAgeDays", "0");
    assertValid("configCatalog.audit.maxAgeDays", "36500");
    assertInvalid("configCatalog.audit.maxAgeDays", "-1", "must be 0 or greater");
    assertInvalid("configCatalog.audit.maxAgeDays", "36501", "must be at most 36500");

    assertValid("configCatalog.audit.rotatedMaxEntries", "0");
    assertValid("configCatalog.audit.rotatedMaxEntries", "2000");
    assertValid("configCatalog.audit.rotatedMaxEntries", "100000");
    assertInvalid("configCatalog.audit.rotatedMaxEntries", "-1", "must be 0 or greater");
    assertInvalid("configCatalog.audit.rotatedMaxEntries", "100001", "must be at most 100000");
  }

  @Test
  void genericIntegerKeysAcceptAnyInRangeInteger() {
    ConfigurationCatalog.Definition generic =
        new ConfigurationCatalog.Definition(
            "some.discovered.integer",
            "Discovered integer",
            "Synthetic generic integer key (no range rule)",
            "Test",
            ConfigurationCatalog.SOURCE_SERVER_PROPERTIES,
            "integer",
            null,
            false,
            false,
            "admin",
            false);
    assertEquals("-42", ConfigurationCatalog.validateAndNormalize(generic, "-42"));
    assertEquals("0", ConfigurationCatalog.validateAndNormalize(generic, "0"));
  }

  @Test
  void nonNumericEmptyAndOutOfIntRangeValuesKeepTheirMessages() {
    assertInvalid("bindPort", "", "must be an integer value");
    assertInvalid("bindPort", "abc", "must be an integer value");
    assertInvalid("bindPort", "12.5", "must be an integer value");
    assertInvalid("bindPort", "9999999999", "integer value out of range");
    assertInvalid("bindPort", "-9999999999", "integer value out of range");
  }

  @Test
  void integerValuesAreCanonicalized() {
    assertEquals("7", validate("userThreadMin", "007"));
    assertEquals("9992", validate("bindPort", "  9992  "));
  }
}
