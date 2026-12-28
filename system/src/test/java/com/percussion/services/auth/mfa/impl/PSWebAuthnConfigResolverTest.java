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
package com.percussion.services.auth.mfa.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.auth.mfa.impl.PSWebAuthnConfigResolver.PSWebAuthnRpConfig;
import com.webauthn4j.data.client.Origin;
import java.util.Properties;
import java.util.Set;
import org.junit.jupiter.api.Test;

class PSWebAuthnConfigResolverTest {

  private final PSWebAuthnConfigResolver resolver = new PSWebAuthnConfigResolver();

  @Test
  void resolvesExplicitRpIdAndAllowedHttpsOrigins() {
    Properties props = new Properties();
    props.setProperty(PSWebAuthnConfigResolver.PROP_RP_ID, "example.com");
    props.setProperty(PSWebAuthnConfigResolver.PROP_RP_NAME, "Acme CMS");
    props.setProperty(
        PSWebAuthnConfigResolver.PROP_ALLOWED_ORIGINS,
        "https://cms.example.com:8443/Rhythmyx, https://admin.example.com");
    props.setProperty(PSWebAuthnConfigResolver.PROP_USER_VERIFICATION, "required");

    PSWebAuthnRpConfig cfg = resolver.resolve(props, "https://cms.example.com:8443");
    assertEquals("example.com", cfg.rpId());
    assertEquals("Acme CMS", cfg.rpName());
    assertTrue(cfg.registrationUvRequired());
    assertTrue(cfg.allowedOrigins().contains(Origin.create("https://cms.example.com:8443")));
    assertTrue(cfg.allowedOrigins().contains(Origin.create("https://admin.example.com")));
  }

  @Test
  void rejectsHostMismatchAndNonHttpsOriginsForExplicitRp() {
    Properties mismatch = new Properties();
    mismatch.setProperty(PSWebAuthnConfigResolver.PROP_RP_ID, "cms.example.com");
    mismatch.setProperty(
        PSWebAuthnConfigResolver.PROP_ALLOWED_ORIGINS, "https://evil.example.org");
    assertThrows(IllegalStateException.class, () -> resolver.resolve(mismatch, null));

    Properties httpProd = new Properties();
    httpProd.setProperty(PSWebAuthnConfigResolver.PROP_RP_ID, "cms.example.com");
    httpProd.setProperty(
        PSWebAuthnConfigResolver.PROP_ALLOWED_ORIGINS, "http://cms.example.com");
    assertThrows(IllegalStateException.class, () -> resolver.resolve(httpProd, null));
  }

  @Test
  void fallsBackToPublicBaseUrlThenLocalhostOnlyAndFailsClosedForNonLocalhost() {
    Properties publicBase = new Properties();
    publicBase.setProperty(
        PSWebAuthnConfigResolver.PROP_PUBLIC_BASE_URL, "https://cms.corp.example/Rhythmyx");
    PSWebAuthnRpConfig baseCfg = resolver.resolve(publicBase, null);
    assertEquals("cms.corp.example", baseCfg.rpId());
    assertEquals(1, baseCfg.allowedOrigins().size());
    assertTrue(baseCfg.allowedOrigins().contains(Origin.create("https://cms.corp.example")));
    assertFalse(baseCfg.registrationUvRequired());

    Properties empty = new Properties();
    PSWebAuthnRpConfig localCfg = resolver.resolve(empty, "http://localhost:9992");
    assertEquals("localhost", localCfg.rpId());
    assertTrue(localCfg.allowedOrigins().contains(Origin.create("http://localhost:9992")));

    assertThrows(
        IllegalStateException.class, () -> resolver.resolve(empty, "https://cms.example.com"));
  }

  @Test
  void attestationAndAaguidPolicyDefaultToNoneWithEmptyLists() {
    Properties props = new Properties();
    props.setProperty(PSWebAuthnConfigResolver.PROP_RP_ID, "example.com");
    props.setProperty(PSWebAuthnConfigResolver.PROP_ALLOWED_ORIGINS, "https://cms.example.com");

    PSWebAuthnRpConfig cfg = resolver.resolve(props, null);
    assertEquals("none", cfg.attestation());
    assertTrue(cfg.allowedAaguids().isEmpty());
    assertTrue(cfg.blockedAaguids().isEmpty());
  }

  @Test
  void attestationAndAaguidPolicyParseDirectAndNormalizeUuids() {
    Properties props = new Properties();
    props.setProperty(PSWebAuthnConfigResolver.PROP_RP_ID, "example.com");
    props.setProperty(PSWebAuthnConfigResolver.PROP_ALLOWED_ORIGINS, "https://cms.example.com");
    props.setProperty(PSWebAuthnConfigResolver.PROP_ATTESTATION, " DIRECT ");
    props.setProperty(
        PSWebAuthnConfigResolver.PROP_ALLOWED_AAGUIDS,
        " ADCE0002-0356-4696-B27C-304A822C693C , f1d0ec00-0000-1234-5678-abcdefabcdef ");
    props.setProperty(
        PSWebAuthnConfigResolver.PROP_BLOCKED_AAGUIDS, "00000000-0000-0000-0000-000000000000");

    PSWebAuthnRpConfig cfg = resolver.resolve(props, null);
    assertEquals("direct", cfg.attestation());
    assertEquals(
        Set.of(
            "adce0002-0356-4696-b27c-304a822c693c",
            "f1d0ec00-0000-1234-5678-abcdefabcdef"),
        cfg.allowedAaguids());
    assertEquals(Set.of("00000000-0000-0000-0000-000000000000"), cfg.blockedAaguids());
  }

  @Test
  void attestationAndAaguidPolicyFailClosedOnMalformedValues() {
    Properties badAttestation = baseProps();
    badAttestation.setProperty(PSWebAuthnConfigResolver.PROP_ATTESTATION, "enterprise");
    IllegalStateException attestationEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolve(badAttestation, null));
    assertTrue(attestationEx.getMessage().contains("auth.webauthn.attestation"));

    Properties badAllowed = baseProps();
    badAllowed.setProperty(PSWebAuthnConfigResolver.PROP_ALLOWED_AAGUIDS, "not-a-uuid");
    IllegalStateException allowedEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolve(badAllowed, null));
    assertTrue(allowedEx.getMessage().contains("auth.webauthn.allowedAaguids"));

    Properties badBlocked = baseProps();
    badBlocked.setProperty(
        PSWebAuthnConfigResolver.PROP_BLOCKED_AAGUIDS, "1-1-1-1-1");
    IllegalStateException blockedEx =
        assertThrows(IllegalStateException.class, () -> resolver.resolve(badBlocked, null));
    assertTrue(blockedEx.getMessage().contains("auth.webauthn.blockedAaguids"));

    // Non-blank values made only of blank entries fail closed instead of degrading
    // to an empty (unrestricted) list (#9319 Codex P2), as do trailing commas.
    Properties commasOnly = baseProps();
    commasOnly.setProperty(PSWebAuthnConfigResolver.PROP_ALLOWED_AAGUIDS, " , ,");
    assertThrows(IllegalStateException.class, () -> resolver.resolve(commasOnly, null));

    Properties trailingComma = baseProps();
    trailingComma.setProperty(
        PSWebAuthnConfigResolver.PROP_ALLOWED_AAGUIDS,
        "adce0002-0356-4696-b27c-304a822c693c,");
    assertThrows(IllegalStateException.class, () -> resolver.resolve(trailingComma, null));

    // Blank attestation (operator cleared the key) falls back to the safe default.
    Properties blankAttestation = baseProps();
    blankAttestation.setProperty(PSWebAuthnConfigResolver.PROP_ATTESTATION, "  ");
    assertEquals("none", resolver.resolve(blankAttestation, null).attestation());
  }

  private static Properties baseProps() {
    Properties props = new Properties();
    props.setProperty(PSWebAuthnConfigResolver.PROP_RP_ID, "example.com");
    props.setProperty(PSWebAuthnConfigResolver.PROP_ALLOWED_ORIGINS, "https://cms.example.com");
    return props;
  }
}
