/*
 * Copyright (c) 2027 Intersoft Data Labs, Inc.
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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.sso.SsoIdpConfig;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Extended SAML NameID canonicalization (#9952): valid forms canonicalize deterministically
 * (so one principal asserted with different casing/spacing yields one account-link key) and
 * malformed forms are rejected fail-closed without echoing the asserted value.
 */
@Tag("UnitTest")
class SsoSamlNameIdCanonicalizerTest {

  private static final String KERBEROS = SsoIdpConfig.NAMEID_FORMAT_KERBEROS;
  private static final String X509 = SsoIdpConfig.NAMEID_FORMAT_X509_SUBJECT_NAME;
  private static final String WINDOWS = SsoIdpConfig.NAMEID_FORMAT_WINDOWS_DOMAIN_QUALIFIED_NAME;

  // ------------------------------------------------------------ kerberos

  @Test
  void kerberosRealmCanonicalizesToUpperCasePrincipalPreserved() {
    assertEquals("alice@EXAMPLE.COM", SsoSamlNameIdCanonicalizer.canonicalize(KERBEROS, "alice@example.com"));
    assertEquals(
        "Alice/Admin@EXAMPLE.COM",
        SsoSamlNameIdCanonicalizer.canonicalize(KERBEROS, "Alice/Admin@Example.Com"));
    assertEquals(
        "alice@EXAMPLE.COM", SsoSamlNameIdCanonicalizer.canonicalize(KERBEROS, "  alice@EXAMPLE.COM  "));
  }

  @Test
  void kerberosMalformedValuesAreRejected() {
    String[] malformed = {
      "alice", // no realm
      "alice@", // empty realm
      "@EXAMPLE.COM", // empty principal
      "alice@@EXAMPLE.COM", // two separators
      "alice@EXAMPLE@COM", // separator inside realm
      "alice/", // instance separator without realm
      "alice/@EXAMPLE.COM", // empty instance
      "/admin@EXAMPLE.COM", // empty name
      "alice/a/b@EXAMPLE.COM", // too many components
      "ali ce@EXAMPLE.COM", // whitespace in principal
      "alice@EXAMPLE COM", // whitespace in realm
      "alice\\@EXAMPLE.COM", // escaped separator is not a plain principal
    };
    for (String bad : malformed) {
      IllegalArgumentException ex =
          assertThrows(
              IllegalArgumentException.class,
              () -> SsoSamlNameIdCanonicalizer.canonicalize(KERBEROS, bad),
              bad);
      assertTrue(
          ex.getMessage().contains("kerberos"),
          bad + " -> " + ex.getMessage());
      assertTrue(
          bad.isEmpty() || !ex.getMessage().contains(bad),
          "rejection must not echo the asserted value: " + ex.getMessage());
    }
  }

  // ------------------------------------------------------------ X509SubjectName

  @Test
  void x509DnSpacingAndTypeCaseCanonicalize() {
    assertEquals(
        "CN=Alice Adams,OU=People,DC=example,DC=com",
        SsoSamlNameIdCanonicalizer.canonicalize(
            X509, "cn = Alice Adams , ou=People, dc=example, dc=com"));
    assertEquals(
        "CN=Alice Adams,OU=People,DC=example,DC=com",
        SsoSamlNameIdCanonicalizer.canonicalize(
            X509, "CN=Alice Adams,OU=People,DC=example,DC=com"));
  }

  @Test
  void x509DnOidTypesMapToShortNamesAndMultiValuedRdnsSort() {
    assertEquals(
        "CN=Alice,DC=example,DC=com",
        SsoSamlNameIdCanonicalizer.canonicalize(X509, "2.5.4.3=Alice,0.9.2342.19200300.100.1.25=example,DC=com"));
    assertEquals(
        "CN=Alice+OU=People,DC=example,DC=com",
        SsoSamlNameIdCanonicalizer.canonicalize(
            X509, "OU=People+CN=Alice,DC=example,DC=com"));
  }

  @Test
  void x509DnEscapedCommasSurvive() {
    assertEquals(
        "CN=Adams\\, Alice,DC=example,DC=com",
        SsoSamlNameIdCanonicalizer.canonicalize(X509, "CN=Adams\\, Alice,DC=example,DC=com"));
  }

  @Test
  void x509MalformedDnsAreRejected() {
    String[] malformed = {
      "not-a-dn", // no attribute type
      "CN=", // empty value
      "=Alice", // empty type
      "CN=Alice,,DC=com", // empty RDN
      "CN=Alice,", // trailing separator
      "CN=Alice+OU", // multi-valued component without value
    };
    for (String bad : malformed) {
      IllegalArgumentException ex =
          assertThrows(
              IllegalArgumentException.class,
              () -> SsoSamlNameIdCanonicalizer.canonicalize(X509, bad),
              bad);
      assertTrue(
          ex.getMessage().contains("X509SubjectName"),
          bad + " -> " + ex.getMessage());
    }
  }

  // ------------------------------------------------------------ WindowsDomainQualifiedName

  @Test
  void windowsDomainCanonicalizesToUpperCaseUserPreserved() {
    assertEquals(
        "EXAMPLE\\alice", SsoSamlNameIdCanonicalizer.canonicalize(WINDOWS, "example\\alice"));
    assertEquals(
        "CERN\\Alice.Admin",
        SsoSamlNameIdCanonicalizer.canonicalize(WINDOWS, "CERN\\Alice.Admin"));
  }

  @Test
  void windowsMalformedValuesAreRejected() {
    String[] malformed = {
      "EXAMPLEalice", // no separator
      "EXAMPLE/alice", // forward slash is not this format's separator
      "\\alice", // empty domain
      "EXAMPLE\\", // empty user
      "EXAMPLE\\a\\b", // two separators
      "EXAMPLE\\alice/bob", // slash forbidden in the user part
      "EXAMPLE\\alice bob", // whitespace in user part
      "EXAMPLE\\alice;admin", // Windows-forbidden character
      "exam ple\\alice", // whitespace in domain
    };
    for (String bad : malformed) {
      IllegalArgumentException ex =
          assertThrows(
              IllegalArgumentException.class,
              () -> SsoSamlNameIdCanonicalizer.canonicalize(WINDOWS, bad),
              bad);
      assertTrue(
          ex.getMessage().contains("WindowsDomainQualifiedName"),
          bad + " -> " + ex.getMessage());
    }
  }


  @Test
  void blankValuesAreRejectedForEveryExtendedFormat() {
    for (String format : new String[] {KERBEROS, X509, WINDOWS}) {
      assertThrows(
          IllegalArgumentException.class,
          () -> SsoSamlNameIdCanonicalizer.canonicalize(format, "  "));
    }
  }

  // ------------------------------------------------------------ non-extended formats

  @Test
  void nonExtendedFormatsReturnNullSoRawHandlingIsUnchanged() {
    assertNull(
        SsoSamlNameIdCanonicalizer.canonicalize(
            SsoIdpConfig.NAMEID_FORMAT_PERSISTENT, "alice@EXAMPLE.COM"));
    assertNull(
        SsoSamlNameIdCanonicalizer.canonicalize(SsoIdpConfig.NAMEID_FORMAT_UNSPECIFIED, "alice"));
    assertNull(SsoSamlNameIdCanonicalizer.canonicalize(null, "alice"));
  }
}
