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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Behavior pin for the table-driven enum domains in {@code ConfigurationCatalog} (#9167):
 * {@code validateEnum} was refactored from a per-key branch ladder (cognitive 27 / cyclomatic
 * 24) to a lookup table, and these tests prove the accepted values, case-insensitivity, the
 * proxyProtocol empty-unset allowance, and the exact rejection messages are unchanged.
 */
@Tag("UnitTest")
class ConfigurationCatalogValidateEnumTest {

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
  void logToAcceptsFileOrDbmsCaseInsensitively() {
    assertValid("logTo", "FILE");
    assertValid("logTo", "file");
    assertValid("logTo", "DBMS");
    assertValid("logTo", "dbms");
    assertInvalid("logTo", "URI", "must be FILE or DBMS");
    assertInvalid("logTo", "", "must be FILE or DBMS");
  }

  @Test
  void proxySchemeRequiresHttpOrHttps() {
    assertValid("proxyScheme", "http");
    assertValid("proxyScheme", "HTTPS");
    assertInvalid("proxyScheme", "ftp", "must be http or https");
    assertInvalid("proxyScheme", "", "must be http or https");
  }

  @Test
  void proxyProtocolAllowsEmptyUnsetButOtherwiseRequiresHttpOrHttps() {
    // Unset (empty) is the shipped state when no fronting proxy is used.
    assertValid("proxyProtocol", "");
    assertValid("proxyProtocol", "http");
    assertValid("proxyProtocol", "HtTpS");
    assertInvalid(
        "proxyProtocol", "ftp", "must be http or https, or empty when not behind a proxy");
  }

  @Test
  void sameSiteCookieModeAcceptsNoneStrictLax() {
    assertValid("sameSiteCookieMode", "None");
    assertValid("sameSiteCookieMode", "strict");
    assertValid("sameSiteCookieMode", "LAX");
    assertInvalid("sameSiteCookieMode", "Sometimes", "must be None, Strict, or Lax");
    assertInvalid("sameSiteCookieMode", "", "must be None, Strict, or Lax");
  }

  @Test
  void authMfaModeAcceptsOffDisabledOptionalCohortRequired() {
    assertValid("auth.mfa.mode", "off");
    assertValid("auth.mfa.mode", "disabled");
    assertValid("auth.mfa.mode", "OPTIONAL");
    assertValid("auth.mfa.mode", "cohort");
    assertValid("auth.mfa.mode", "Required");
    assertInvalid(
        "auth.mfa.mode", "sometimes", "must be off, disabled, optional, cohort, or required");
    assertInvalid(
        "auth.mfa.mode", "", "must be off, disabled, optional, cohort, or required");
  }

  @Test
  void authMfaRememberDeviceDaysBoundedZeroToNinety() {
    assertValid("auth.mfa.rememberDeviceDays", "0");
    assertValid("auth.mfa.rememberDeviceDays", "30");
    assertValid("auth.mfa.rememberDeviceDays", "90");
    assertInvalid("auth.mfa.rememberDeviceDays", "91", "must be 0 (disabled) to 90 days");
    assertInvalid("auth.mfa.rememberDeviceDays", "-1", "must be 0 (disabled) to 90 days");
  }

  @Test
  void webauthnUserVerificationAcceptsRequiredPreferredDiscouraged() {
    assertValid("auth.webauthn.userVerification", "required");
    assertValid("auth.webauthn.userVerification", "PREFERRED");
    assertValid("auth.webauthn.userVerification", "discouraged");
    assertInvalid(
        "auth.webauthn.userVerification",
        "maybe",
        "must be required, preferred, or discouraged");
    assertInvalid(
        "auth.webauthn.userVerification", "", "must be required, preferred, or discouraged");
  }

  @Test
  void webauthnAttestationAcceptsNoneOrDirect() {
    assertValid("auth.webauthn.attestation", "none");
    assertValid("auth.webauthn.attestation", "DIRECT");
    assertInvalid("auth.webauthn.attestation", "enterprise", "must be none or direct");
    assertInvalid("auth.webauthn.attestation", "", "must be none or direct");
    // Lowercase-root matching (consumer-matched): dotless-ı lookalike stays rejected.
    assertInvalid("auth.webauthn.attestation", "d\u0131rect", "must be none or direct");
  }

  @Test
  void webauthnAaguidListsRequireUuidEntries() {
    assertValid("auth.webauthn.allowedAaguids", "");
    assertValid(
        "auth.webauthn.allowedAaguids", "adce0002-0356-4696-b27c-304a822c693c");
    assertValid("auth.webauthn.blockedAaguids", "ADCE0002-0356-4696-B27C-304A822C693C");
    assertValid(
        "auth.webauthn.blockedAaguids",
        "adce0002-0356-4696-b27c-304a822c693c, f1d0ec00-2356-4696-b27c-304a822c693d");
    assertInvalid(
        "auth.webauthn.allowedAaguids",
        "not-a-uuid",
        "list entries must be authenticator AAGUID UUIDs");
    assertInvalid(
        "auth.webauthn.blockedAaguids",
        "1-1-1-1-1",
        "list entries must be authenticator AAGUID UUIDs");
  }

  @Test
  void ssoTrustedProxiesListRequiresIpOrCidrEntries() {
    assertValid("auth.sso.rateLimit.trustedProxies", "");
    assertValid("auth.sso.rateLimit.trustedProxies", "10.0.0.0/8");
    assertValid("auth.sso.rateLimit.trustedProxies", "10.0.0.0/8, 192.168.1.10");
    assertValid("auth.sso.rateLimit.trustedProxies", "fe80::/10, 2001:db8::1");
    assertValid("auth.sso.rateLimit.trustedProxies", "::ffff:10.0.0.0/24");
    assertInvalid(
        "auth.sso.rateLimit.trustedProxies",
        "evil.example.com",
        "list entries must be IP addresses or CIDR blocks");
    assertInvalid(
        "auth.sso.rateLimit.trustedProxies",
        "10.0.0.0/33",
        "list entries must be IP addresses or CIDR blocks");
    assertInvalid(
        "auth.sso.rateLimit.trustedProxies",
        "2001:db8::/129",
        "list entries must be IP addresses or CIDR blocks");
    assertInvalid(
        "auth.sso.rateLimit.trustedProxies",
        "10.0.0.0/",
        "list entries must be IP addresses or CIDR blocks");
    assertInvalid(
        "auth.sso.rateLimit.trustedProxies",
        "300.1.1.1",
        "list entries must be IP addresses or CIDR blocks");
    assertInvalid(
        "auth.sso.rateLimit.trustedProxies",
        "2001:db8:::1",
        "list entries must be IP addresses or CIDR blocks");
    assertInvalid(
        "auth.sso.rateLimit.trustedProxies",
        "::ffff:10.0.0.0/120",
        "list entries must be IP addresses or CIDR blocks");
  }

  @Test
  void webauthnTrustAnchorKeystoreTypeAcceptsJksOrPkcs12() {
    assertValid("auth.webauthn.trustAnchors.keystoreType", "JKS");
    assertValid("auth.webauthn.trustAnchors.keystoreType", "pkcs12");
    assertInvalid(
        "auth.webauthn.trustAnchors.keystoreType", "BKS", "must be JKS or PKCS12");
    assertInvalid(
        "auth.webauthn.trustAnchors.keystoreType", "", "must be JKS or PKCS12");
  }

  @Test
  void webauthnTrustAnchorMdsCacheMinutesBoundedOneToSevenDays() {
    assertValid("auth.webauthn.trustAnchors.mdsCacheMinutes", "1");
    assertValid("auth.webauthn.trustAnchors.mdsCacheMinutes", "1440");
    assertValid("auth.webauthn.trustAnchors.mdsCacheMinutes", "10080");
    assertInvalid(
        "auth.webauthn.trustAnchors.mdsCacheMinutes",
        "0",
        "must be between 1 and 10080 minutes");
    assertInvalid(
        "auth.webauthn.trustAnchors.mdsCacheMinutes",
        "10081",
        "must be between 1 and 10080 minutes");
  }

  @Test
  void webauthnTrustAnchorStringKeysAcceptEmptyAndRejectLineBreaks() {
    for (String key :
        new String[] {
          "auth.webauthn.trustAnchors.keystorePath",
          "auth.webauthn.trustAnchors.keystorePassword",
          "auth.webauthn.trustAnchors.mdsMetadataUrl",
          "auth.webauthn.trustAnchors.mdsRootCertificatePath"
        }) {
      assertValid(key, "");
      assertInvalid(key, "value\ninjected", "must not contain line breaks");
    }
    assertValid(
        "auth.webauthn.trustAnchors.keystorePath", "rxconfig/Server/trust-anchors.p12");
    assertValid(
        "auth.webauthn.trustAnchors.mdsMetadataUrl",
        "https://mds.fidoalliance.org/v3/blob.jwt");
  }

  @Test
  void webauthnTrustAnchorKeystorePasswordPreservesSpacedSecretVerbatim() {
    // The resolver deliberately uses the keystore password verbatim
    // (`PSWebAuthnTrustAnchorResolver`
    // preserves `" spaced pw "` and is tested with it), so catalog validation must not trim this
    // secret — while non-secret strings keep trim-then-validate.
    assertEquals(
        " spaced pw ", validate("auth.webauthn.trustAnchors.keystorePassword", " spaced pw "));
    assertEquals(
        " spaced pw", validate("auth.webauthn.trustAnchors.keystorePassword", " spaced pw"));
    assertEquals(
        "rxconfig/trust.p12",
        validate("auth.webauthn.trustAnchors.keystorePath", " rxconfig/trust.p12 "));
    // Line-break injection is still rejected for the verbatim secret.
    assertInvalid(
        "auth.webauthn.trustAnchors.keystorePassword",
        " spaced\npw ",
        "must not contain line breaks");
    assertInvalid(
        "auth.webauthn.trustAnchors.keystorePassword",
        " spaced\rpw ",
        "must not contain line breaks");
    assertInvalid(
        "auth.webauthn.trustAnchors.keystorePassword",
        " spaced\u0000pw ",
        "must not contain line breaks");
  }

  @Test
  void xFrameOptionsAcceptsDenyOrSameOrigin() {
    assertValid("xFrameOptions", "DENY");
    assertValid("xFrameOptions", "sameorigin");
    assertInvalid("xFrameOptions", "ALLOW", "must be DENY or SAMEORIGIN");
    assertInvalid("xFrameOptions", "", "must be DENY or SAMEORIGIN");
  }

  @Test
  void xContentTypeOptionsAcceptsOnlyNosniff() {
    assertValid("xContentTypeOptions", "nosniff");
    assertValid("xContentTypeOptions", "NOSNIFF");
    assertInvalid("xContentTypeOptions", "json", "must be nosniff");
    assertInvalid("xContentTypeOptions", "", "must be nosniff");
  }

  @Test
  void loginAutoCompleteAcceptsOnOrOff() {
    assertValid("loginAutoComplete", "on");
    assertValid("loginAutoComplete", "OFF");
    // "yes" is a boolean token elsewhere, but this string enum only accepts on/off.
    assertInvalid("loginAutoComplete", "yes", "must be on or off");
    assertInvalid("loginAutoComplete", "", "must be on or off");
  }

  @Test
  void authEnumsRejectUnicodeLookalikesThatConsumersWouldDefault() {
    // auth.mfa.mode / auth.webauthn.userVerification were matched by toLowerCase(Locale.ROOT)
    // equality, and their consumers switch on exact lowercase ASCII tokens (an unmatched MFA
    // mode falls back to optional). equalsIgnoreCase would accept the dotless-ı lookalike
    // below (U+0131 uppercases to I) and persist a value the consumer silently defaults;
    // lowercase matching must keep rejecting it.
    assertInvalid(
        "auth.mfa.mode",
        "requ\u0131red",
        "must be off, disabled, optional, cohort, or required");
    assertInvalid(
        "auth.webauthn.userVerification",
        "requ\u0131red",
        "must be required, preferred, or discouraged");
    // Plain ASCII case variation still passes under lowercase matching.
    assertValid("auth.mfa.mode", "REQUIRED");
    assertValid("auth.webauthn.userVerification", "REQUIRED");
  }

  @Test
  void freeFormStringKeysHaveNoEnumConstraint() {
    assertValid("auth.mail.host", "anything.example.com");
    assertValid("auth.mail.host", "");
    assertValid("bindAddress", "127.0.0.1;::1");
  }

  @Test
  void enumValuesAreTrimmedBeforeValidation() {
    assertEquals("https", validate("proxyScheme", "  https  "));
    assertEquals("", validate("proxyProtocol", "   "));
  }
}
