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

import org.junit.jupiter.api.Test;

/**
 * Regression test for code-scanning alert #2136 ({@code java/xxe}): {@link SamlIdpMetadataParser}
 * parses operator-supplied IdP metadata only through {@code PSSecureXMLUtils} with {@code
 * PSXmlSecurityOptions.secure()} (DOCTYPE disallowed, external entities hard-disabled), behind an
 * explicit DOCTYPE/ENTITY pre-scan and a throwing entity resolver. A plain metadata document still
 * parses; XXE payloads are rejected fail-closed and the external secret is never resolved.
 */
class SamlIdpMetadataParserXxeTest {

  private static final String SSO_POST =
      "<md:SingleSignOnService Binding=\"urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST\""
          + " Location=\"https://idp.example.com/sso\"/>";

  // Self-signed test-only certificate (generated for this fixture, CN=idp.example.com).
  private static final String SIGNING_CERT = "MIIC1zCCAb+gAwIBAgIIEqKlobiokDowDQYJKoZIhvcNAQEMBQAwGjEYMBYGA1UEAxMPaWRwLmV4YW1wbGUuY29tMB4XDTI2MTIzMTA2MzY1NFoXDTM2MTIyODA2MzY1NFowGjEYMBYGA1UEAxMPaWRwLmV4YW1wbGUuY29tMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA0pJ/AZ8BW7TyGH78iNQXq87g/CfmknsNVxVJNSgJBRos21gXUppgzIly5mw6DUd2vWqvnEKbUUqcw/Q+/AkRZUUK2F7XUPCTo4v7kCE+jZyhWQvjSZAxHvxlwUzq8A8OeCO4I88n5PY+MDL1Y/ehTsAqDgzsBrNsdhKaYijB8XYHEPyR1mLZnXqSTT5J1NexwDI2Gyp7aDbddddbdMiT1fGzhbzoiLUxzejNOpA8OqJsrQvF5JIzC84sz634kfYBzgC9rUj1a4vTda+JI4qn7vvND6csJorhIN3twAKH642wYLghH03D7neQpCb50xNNnRh+fIb1LU1gQNXxA4XTVQIDAQABoyEwHzAdBgNVHQ4EFgQUaiUZD58myvgSSBrvnO20UdXGSYIwDQYJKoZIhvcNAQEMBQADggEBAKEMA4Jq4pt7ECV11XFiLLsG7kEZzCgvzWSqUVufA+3HnDhw2EozoWYJzH43UmIUSkWgxB9zNA+fzfuZH7AswYvfjK4Q5Hg1ARNxWnsbC6Uz7d3HRW3nTXfA7/yCViGxr4TuyRe2XpczrRM2A1jlF0/DT7JhrMcnBLS4AItvw7zSaeccaefLy82yW8m+64if9Wm5/UWiYmCoGddO1My2So34D6f2z0cb6Zdkr0vFVm7vuMBh4ijXMT3JDUeTUPAwpKA2+EGIOvR0g+GBr8ZK42mLbFeRC0vOCx4mBFHBhuKOPRJQE6nE/lSA5k3A1pvaTTHjAlQQoyHjYZNWyU9vchA=";

  private static String metadata(String extraProlog, String entityIdValue) {
    return extraProlog
        + "<md:EntityDescriptor xmlns:md=\"urn:oasis:names:tc:SAML:2.0:metadata\" entityID=\""
        + entityIdValue
        + "\">"
        + "<md:IdPSSODescriptor protocolSupportEnumeration=\"urn:oasis:names:tc:SAML:2.0:protocol\">"
        + SSO_POST
        + "<md:KeyDescriptor use=\"signing\"><ds:KeyInfo xmlns:ds=\"http://www.w3.org/2000/09/xmldsig#\">"
        + "<ds:X509Data><ds:X509Certificate>"
        + SIGNING_CERT
        + "</ds:X509Certificate></ds:X509Data></ds:KeyInfo></md:KeyDescriptor>"
        + "</md:IdPSSODescriptor></md:EntityDescriptor>";
  }

  @Test
  void parse_plainMetadata_extractsEntityAndSsoEndpoint() {
    SamlIdpMetadataParser.ParsedMetadata parsed =
        SamlIdpMetadataParser.parse(metadata("", "https://idp.example.com/metadata"));

    assertEquals("https://idp.example.com/metadata", parsed.entityId());
    assertEquals("https://idp.example.com/sso", parsed.ssoServiceUrl());
    assertEquals("post", parsed.ssoServiceBinding());
  }

  @Test
  void parse_xxeDoctypeWithExternalEntity_rejectedAndSecretNeverResolved() {
    String xxe =
        metadata(
            "<!DOCTYPE md:EntityDescriptor [<!ENTITY xxe SYSTEM \"file:///etc/secret-canary\">]>",
            "&xxe;");

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> SamlIdpMetadataParser.parse(xxe));

    assertFalse(ex.getMessage().contains("secret"), "external entity must never be resolved");
    assertTrue(
        ex.getMessage().contains("DOCTYPE") || ex.getMessage().contains("could not be parsed"),
        "XXE payload must fail closed, got: " + ex.getMessage());
  }

  @Test
  void parse_internalEntityDeclaration_rejectedBeforeParse() {
    String payload = metadata("<!DOCTYPE md:EntityDescriptor [<!ENTITY x \"y\">]>", "https://idp.example.com/metadata");

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> SamlIdpMetadataParser.parse(payload));

    assertTrue(ex.getMessage().contains("DOCTYPE"));
  }
}
