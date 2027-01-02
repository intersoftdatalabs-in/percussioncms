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

package com.percussion.rest.sso;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.JacksonContextResolver;
import com.percussion.services.auth.mfa.PSStepUpRequiredException;
import java.util.Map;
import tools.jackson.databind.ObjectMapper;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
public class SsoIdpConfigsResourceTest {

  private ISsoIdpConfigAdaptor adaptor;
  private SsoIdpConfigsResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(ISsoIdpConfigAdaptor.class);
    resource = new SsoIdpConfigsResource(adaptor);
  }

  private static SsoIdpConfig config(String id) {
    SsoIdpConfig cfg = new SsoIdpConfig();
    cfg.setId(id);
    cfg.setType(SsoProviderType.OIDC);
    cfg.setIssuer("https://idp.example.com");
    cfg.setClientId("cms");
    cfg.setClientSecretConfigured(true);
    return cfg;
  }

  @Test
  public void listConfigsDelegatesToAdaptor() {
    when(adaptor.listConfigs()).thenReturn(List.of(config("okta")));

    List<SsoIdpConfig> out = resource.listConfigs();

    assertEquals(1, out.size());
    assertEquals("okta", out.get(0).getId());
    // Secrets are write-only: the read DTO must never carry the secret value.
    assertNull(out.get(0).getClientSecret());
    verify(adaptor).listConfigs();
  }

  @Test
  public void listConfigsForbiddenPreserved() {
    when(adaptor.listConfigs())
        .thenThrow(new WebApplicationException("Admin required", 403));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listConfigs());
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void listConfigsWithoutInjectionIs503() {
    SsoIdpConfigsResource bare = new SsoIdpConfigsResource();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, bare::listConfigs);
    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  public void getConfigMissingIs404() {
    when(adaptor.getConfig(eq("missing"))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getConfig("missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void getConfigInvalidIdIs400() {
    when(adaptor.getConfig(eq("../evil")))
        .thenThrow(new IllegalArgumentException("Invalid identity provider id"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getConfig("../evil"));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void saveConfigDelegatesAndReturnsStored() {
    SsoIdpConfig body = config("okta");
    body.setClientSecret("s3cr3t-value");
    when(adaptor.saveConfig(eq("okta"), any())).thenReturn(config("okta"));

    SsoIdpConfig out = resource.saveConfig("okta", body);

    assertEquals("okta", out.getId());
    assertNull(out.getClientSecret());
    verify(adaptor).saveConfig(eq("okta"), any());
  }

  @Test
  public void saveConfigValidationIs400() {
    when(adaptor.saveConfig(eq("okta"), any()))
        .thenThrow(new IllegalArgumentException("OIDC issuer is required"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.saveConfig("okta", config("okta")));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void saveConfigStepUpRequiredIs428() {
    when(adaptor.saveConfig(eq("okta"), any()))
        .thenThrow(new PSStepUpRequiredException("Recent MFA verification is required"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.saveConfig("okta", config("okta")));
    assertEquals(428, ex.getResponse().getStatus());
    assertEquals("STEP_UP_REQUIRED", ((Map<?, ?>) ex.getResponse().getEntity()).get("error"));
  }

  @Test
  public void deleteConfigStepUpRequiredIs428() {
    doThrow(new PSStepUpRequiredException("Recent MFA verification is required"))
        .when(adaptor)
        .deleteConfig("okta");

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteConfig("okta"));
    assertEquals(428, ex.getResponse().getStatus());
    assertEquals("STEP_UP_REQUIRED", ((Map<?, ?>) ex.getResponse().getEntity()).get("error"));
  }

  @Test
  public void importSamlMetadataStepUpRequiredIs428() {
    SsoSamlMetadataImportRequest body = new SsoSamlMetadataImportRequest();
    body.setMetadataXml("<md:EntityDescriptor/>");
    when(adaptor.importSamlMetadata(eq("adfs"), eq("<md:EntityDescriptor/>")))
        .thenThrow(new PSStepUpRequiredException("Recent MFA verification is required"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.importSamlMetadata("adfs", body));
    assertEquals(428, ex.getResponse().getStatus());
    assertEquals("STEP_UP_REQUIRED", ((Map<?, ?>) ex.getResponse().getEntity()).get("error"));
  }

  @Test
  public void refreshOidcDiscoveryStepUpRequiredIs428() {
    when(adaptor.refreshOidcDiscovery(eq("okta")))
        .thenThrow(new PSStepUpRequiredException("Recent MFA verification is required"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.refreshOidcDiscovery("okta"));
    assertEquals(428, ex.getResponse().getStatus());
    assertEquals("STEP_UP_REQUIRED", ((Map<?, ?>) ex.getResponse().getEntity()).get("error"));
  }

  @Test
  public void refreshSamlMetadataStepUpRequiredIs428() {
    SsoSamlMetadataRefreshRequest body = new SsoSamlMetadataRefreshRequest();
    body.setMetadataUrl("https://idp.example.com/metadata.xml");
    when(adaptor.refreshSamlMetadata(eq("adfs"), eq("https://idp.example.com/metadata.xml")))
        .thenThrow(new PSStepUpRequiredException("Recent MFA verification is required"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.refreshSamlMetadata("adfs", body));
    assertEquals(428, ex.getResponse().getStatus());
    assertEquals("STEP_UP_REQUIRED", ((Map<?, ?>) ex.getResponse().getEntity()).get("error"));
  }

  @Test
  public void importBundleStepUpRequiredIs428() {
    SsoIdpConfigImportRequest body = new SsoIdpConfigImportRequest();
    body.setDryRun(false);
    when(adaptor.importBundle(any()))
        .thenThrow(new PSStepUpRequiredException("Recent MFA verification is required"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.importBundle(body));
    assertEquals(428, ex.getResponse().getStatus());
    assertEquals("STEP_UP_REQUIRED", ((Map<?, ?>) ex.getResponse().getEntity()).get("error"));
  }

  @Test
  public void saveConfigNullBodyIs400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.saveConfig("okta", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void deleteConfigReturns204() {
    assertEquals(204, resource.deleteConfig("okta").getStatus());
    verify(adaptor).deleteConfig("okta");
  }

  @Test
  public void deleteConfigUnknownIs404() {
    doThrow(new WebApplicationException("not found", 404)).when(adaptor).deleteConfig("missing");

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteConfig("missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  /**
   * Production wire contract (#8978 Codex P1): the CXF {@link JacksonContextResolver} mapper
   * unwraps the {@code SsoIdpConfig} root on PUT and wraps it on reads, and the write-only
   * secret must never serialize. A flat PUT body (or a leaked secret) fails here.
   */
  @Test
  public void wireContractWrappedPutAndSecretNeverSerialized() throws Exception {
    ObjectMapper mapper = new JacksonContextResolver().getContext(SsoIdpConfig.class);

    String putJson =
        "{\"SsoIdpConfig\":{\"id\":\"okta\",\"type\":\"OIDC\","
            + "\"issuer\":\"https://idp.example.com\",\"clientId\":\"cms\","
            + "\"tokenEndpointAuthMethod\":\"client_secret_basic\","
            + "\"clientSecret\":\"wire-secret-value\"}}";
    SsoIdpConfig decoded = mapper.readValue(putJson, SsoIdpConfig.class);
    assertEquals("okta", decoded.getId());
    assertEquals("wire-secret-value", decoded.getClientSecret());
    assertEquals("client_secret_basic", decoded.getTokenEndpointAuthMethod());

    SsoIdpConfig readBack = config("okta");
    readBack.setClientSecret("wire-secret-value");
    readBack.setTokenEndpointAuthMethod(SsoIdpConfig.TOKEN_AUTH_METHOD_CLIENT_SECRET_BASIC);
    String readJson = mapper.writeValueAsString(readBack);
    assertEquals(true, readJson.contains("\"SsoIdpConfig\""), readJson);
    assertEquals(false, readJson.contains("wire-secret-value"), readJson);
    assertEquals(false, readJson.contains("\"clientSecret\":"), readJson);
    assertEquals(true, readJson.contains("\"clientSecretConfigured\":true"), readJson);
    assertEquals(
        true, readJson.contains("\"tokenEndpointAuthMethod\":\"client_secret_basic\""), readJson);
  }

  /**
   * Auth-method provenance wire contract (#9332): the flag round-trips on PUT and is serialized
   * on reads so the Admin UI can preserve discovery-derived provenance across ordinary saves.
   */
  @Test
  public void tokenEndpointAuthMethodExplicitRoundTripsOnWire() throws Exception {
    ObjectMapper mapper = new JacksonContextResolver().getContext(SsoIdpConfig.class);

    String putJson =
        "{\"SsoIdpConfig\":{\"id\":\"okta\",\"type\":\"OIDC\","
            + "\"tokenEndpointAuthMethod\":\"client_secret_post\","
            + "\"tokenEndpointAuthMethodExplicit\":false}}";
    SsoIdpConfig decoded = mapper.readValue(putJson, SsoIdpConfig.class);
    assertEquals("client_secret_post", decoded.getTokenEndpointAuthMethod());
    assertEquals(Boolean.FALSE, decoded.getTokenEndpointAuthMethodExplicit());

    SsoIdpConfig readBack = config("okta");
    readBack.setTokenEndpointAuthMethod("client_secret_post");
    readBack.setTokenEndpointAuthMethodExplicit(false);
    String readJson = mapper.writeValueAsString(readBack);
    assertEquals(
        true, readJson.contains("\"tokenEndpointAuthMethodExplicit\":false"), readJson);
  }

  /**
   * Display-order wire contract (#9567): the integer decodes on PUT, serializes on reads when
   * configured, and is omitted (NON_NULL) for unordered legacy configs.
   */
  @Test
  public void displayOrderRoundTripsOnWireAndOmittedWhenUnset() throws Exception {
    ObjectMapper mapper = new JacksonContextResolver().getContext(SsoIdpConfig.class);

    String putJson =
        "{\"SsoIdpConfig\":{\"id\":\"okta\",\"type\":\"OIDC\",\"displayOrder\":-2}}";
    SsoIdpConfig decoded = mapper.readValue(putJson, SsoIdpConfig.class);
    assertEquals(Integer.valueOf(-2), decoded.getDisplayOrder());

    SsoIdpConfig readBack = config("okta");
    readBack.setDisplayOrder(-2);
    String readJson = mapper.writeValueAsString(readBack);
    assertEquals(true, readJson.contains("\"displayOrder\":-2"), readJson);

    SsoIdpConfig unordered = config("adfs");
    String unorderedJson = mapper.writeValueAsString(unordered);
    assertEquals(false, unorderedJson.contains("displayOrder"), unorderedJson);
  }

  /**
   * SP encryption keypair wire contract (#9272): the encryption private key is write-only (never
   * serialized), the public encryption certificate round-trips, and the clear instruction decodes
   * on PUT but is never persisted/echoed on reads.
   */
  @Test
  public void encryptionKeyWireContractNeverSerializedAndClearDecodes() throws Exception {
    ObjectMapper mapper = new JacksonContextResolver().getContext(SsoIdpConfig.class);

    String putJson =
        "{\"SsoIdpConfig\":{\"id\":\"adfs\",\"type\":\"SAML\","
            + "\"entityId\":\"https://idp.example.com/saml\","
            + "\"ssoServiceUrl\":\"https://idp.example.com/saml/sso\","
            + "\"idpCertificate\":\"MIICertIdp\","
            + "\"encryptionCertificate\":\"MIICertEnc\","
            + "\"encryptionPrivateKey\":\"enc-private-key-value\","
            + "\"clearEncryptionKeypair\":true}}";
    SsoIdpConfig decoded = mapper.readValue(putJson, SsoIdpConfig.class);
    assertEquals("MIICertEnc", decoded.getEncryptionCertificate());
    assertEquals("enc-private-key-value", decoded.getEncryptionPrivateKey());
    assertEquals(true, decoded.getClearEncryptionKeypair());

    SsoIdpConfig readBack = config("adfs");
    readBack.setType(SsoProviderType.SAML);
    readBack.setEncryptionCertificate("MIICertEnc");
    readBack.setEncryptionPrivateKey("enc-private-key-value");
    readBack.setEncryptionPrivateKeyConfigured(true);
    readBack.setClearEncryptionKeypair(true);
    String readJson = mapper.writeValueAsString(readBack);
    assertEquals(false, readJson.contains("enc-private-key-value"), readJson);
    assertEquals(false, readJson.contains("\"encryptionPrivateKey\":"), readJson);
    assertEquals(true, readJson.contains("\"encryptionCertificate\":\"MIICertEnc\""), readJson);
    assertEquals(
        true, readJson.contains("\"encryptionPrivateKeyConfigured\":true"), readJson);
    assertEquals(false, readJson.contains("clearEncryptionKeypair"), readJson);
  }

  /**
   * Primary SP signing keypair clear wire contract (#9485): {@code clearSigningKeypair} decodes
   * on PUT, the signing private key is write-only (never serialized), and manual endpoint
   * bindings round-trip; the clear instruction is never persisted/echoed on reads.
   */
  @Test
  public void signingKeyClearWireContractNeverSerializedAndBindingsRoundTrip() throws Exception {
    ObjectMapper mapper = new JacksonContextResolver().getContext(SsoIdpConfig.class);

    String putJson =
        "{\"SsoIdpConfig\":{\"id\":\"adfs\",\"type\":\"SAML\","
            + "\"entityId\":\"https://idp.example.com/saml\","
            + "\"ssoServiceUrl\":\"https://idp.example.com/saml/sso\","
            + "\"ssoServiceBinding\":\"post\","
            + "\"sloServiceUrl\":\"https://idp.example.com/saml/slo\","
            + "\"sloServiceBinding\":\"redirect\","
            + "\"idpCertificate\":\"MIICertIdp\","
            + "\"signingCertificate\":\"MIICertSp\","
            + "\"signingPrivateKey\":\"signing-private-key-value\","
            + "\"clearSigningKeypair\":true}}";
    SsoIdpConfig decoded = mapper.readValue(putJson, SsoIdpConfig.class);
    assertEquals("post", decoded.getSsoServiceBinding());
    assertEquals("redirect", decoded.getSloServiceBinding());
    assertEquals("signing-private-key-value", decoded.getSigningPrivateKey());
    assertEquals(true, decoded.getClearSigningKeypair());

    SsoIdpConfig readBack = config("adfs");
    readBack.setType(SsoProviderType.SAML);
    readBack.setSsoServiceBinding("post");
    readBack.setSloServiceBinding("redirect");
    readBack.setSigningCertificate("MIICertSp");
    readBack.setSigningPrivateKey("signing-private-key-value");
    readBack.setSigningPrivateKeyConfigured(true);
    readBack.setClearSigningKeypair(true);
    String readJson = mapper.writeValueAsString(readBack);
    assertEquals(false, readJson.contains("signing-private-key-value"), readJson);
    assertEquals(false, readJson.contains("\"signingPrivateKey\":"), readJson);
    assertEquals(true, readJson.contains("\"signingCertificate\":\"MIICertSp\""), readJson);
    assertEquals(true, readJson.contains("\"signingPrivateKeyConfigured\":true"), readJson);
    assertEquals(false, readJson.contains("clearSigningKeypair"), readJson);
    assertEquals(true, readJson.contains("\"ssoServiceBinding\":\"post\""), readJson);
    assertEquals(true, readJson.contains("\"sloServiceBinding\":\"redirect\""), readJson);
  }

  /**
   * SAML protocol options and staged SP keypair wire contract (#9317): options and secondary
   * certificates round-trip, staged private keys and clear instructions decode on PUT but
   * never serialize, and {@code forceAuthn} survives the wire in both directions (regression:
   * an {@code isForceAuthn()} helper was autodetected by Jackson as a second getter for the
   * property and silently dropped the value on PUT — found by live Playwright proof).
   */
  @Test
  public void samlProtocolOptionsWireContractRoundTripsAndStagedKeysNeverSerialized()
      throws Exception {
    ObjectMapper mapper = new JacksonContextResolver().getContext(SsoIdpConfig.class);

    String putJson =
        "{\"SsoIdpConfig\":{\"id\":\"adfs\",\"type\":\"SAML\","
            + "\"entityId\":\"https://idp.example.com/saml\","
            + "\"ssoServiceUrl\":\"https://idp.example.com/saml/sso\","
            + "\"idpCertificate\":\"MIICertIdp\","
            + "\"stableAttribute\":\"uid\","
            + "\"nameIdFormat\":\"urn:oasis:names:tc:SAML:2.0:nameid-format:persistent\","
            + "\"forceAuthn\":true,"
            + "\"authnContextClassRef\":\"urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport\","
            + "\"secondarySigningCertificate\":\"MIICertSp2\","
            + "\"secondarySigningPrivateKey\":\"staged-signing-key-value\","
            + "\"clearSecondarySigningKeypair\":true,"
            + "\"secondaryEncryptionCertificate\":\"MIICertEnc2\","
            + "\"secondaryEncryptionPrivateKey\":\"staged-encryption-key-value\","
            + "\"clearSecondaryEncryptionKeypair\":true}}";
    SsoIdpConfig decoded = mapper.readValue(putJson, SsoIdpConfig.class);
    assertEquals("uid", decoded.getStableAttribute());
    assertEquals("uid", decoded.effectiveStableAttribute());
    assertEquals(
        "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent", decoded.getNameIdFormat());
    assertEquals(true, decoded.getForceAuthn());
    assertTrue(decoded.effectiveForceAuthn());
    assertEquals(
        "urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport",
        decoded.getAuthnContextClassRef());
    assertEquals("MIICertSp2", decoded.getSecondarySigningCertificate());
    assertEquals("staged-signing-key-value", decoded.getSecondarySigningPrivateKey());
    assertEquals(true, decoded.getClearSecondarySigningKeypair());
    assertEquals("MIICertEnc2", decoded.getSecondaryEncryptionCertificate());
    assertEquals("staged-encryption-key-value", decoded.getSecondaryEncryptionPrivateKey());
    assertEquals(true, decoded.getClearSecondaryEncryptionKeypair());

    SsoIdpConfig readBack = config("adfs");
    readBack.setType(SsoProviderType.SAML);
    readBack.setStableAttribute("uid");
    readBack.setNameIdFormat("urn:oasis:names:tc:SAML:2.0:nameid-format:persistent");
    readBack.setForceAuthn(true);
    readBack.setAuthnContextClassRef(
        "urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport");
    readBack.setSecondarySigningCertificate("MIICertSp2");
    readBack.setSecondarySigningPrivateKey("staged-signing-key-value");
    readBack.setSecondarySigningPrivateKeyConfigured(true);
    readBack.setClearSecondarySigningKeypair(true);
    readBack.setSecondaryEncryptionCertificate("MIICertEnc2");
    readBack.setSecondaryEncryptionPrivateKey("staged-encryption-key-value");
    readBack.setSecondaryEncryptionPrivateKeyConfigured(true);
    readBack.setClearSecondaryEncryptionKeypair(true);
    String readJson = mapper.writeValueAsString(readBack);
    assertEquals(false, readJson.contains("staged-signing-key-value"), readJson);
    assertEquals(false, readJson.contains("\"secondarySigningPrivateKey\":"), readJson);
    assertEquals(false, readJson.contains("staged-encryption-key-value"), readJson);
    assertEquals(false, readJson.contains("\"secondaryEncryptionPrivateKey\":"), readJson);
    assertEquals(false, readJson.contains("clearSecondarySigningKeypair"), readJson);
    assertEquals(false, readJson.contains("clearSecondaryEncryptionKeypair"), readJson);
    assertEquals(true, readJson.contains("\"forceAuthn\":true"), readJson);
    assertEquals(true, readJson.contains("\"stableAttribute\":\"uid\""), readJson);
    assertEquals(
        true,
        readJson.contains(
            "\"nameIdFormat\":\"urn:oasis:names:tc:SAML:2.0:nameid-format:persistent\""),
        readJson);
    assertEquals(true, readJson.contains("\"secondarySigningCertificate\":\"MIICertSp2\""), readJson);
    assertEquals(
        true, readJson.contains("\"secondaryEncryptionCertificate\":\"MIICertEnc2\""), readJson);
  }

  @Test
  public void testConfigDelegatesAndMissingIs404() {
    SsoIdpConfigTestResult expected = new SsoIdpConfigTestResult();
    expected.setId("okta");
    expected.setType(SsoProviderType.OIDC);
    expected.setValid(true);
    when(adaptor.testConfig(eq("okta"), eq(false))).thenReturn(expected);
    when(adaptor.testConfig(eq("missing"), eq(false))).thenReturn(null);

    assertEquals(true, resource.testConfig("okta", false).getValid());
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.testConfig("missing", false));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void refreshOidcDiscoveryDelegatesAndMissingIs404() {
    SsoOidcDiscoveryRefreshResult expected = new SsoOidcDiscoveryRefreshResult();
    expected.setId("okta");
    expected.setType(SsoProviderType.OIDC);
    expected.setChanged(true);
    expected.setChanges(
        List.of(
            new SsoOidcDiscoveryChange(
                "authorizationEndpoint", null, "https://idp.example.com/oauth2/authorize")));
    when(adaptor.refreshOidcDiscovery(eq("okta"))).thenReturn(expected);
    when(adaptor.refreshOidcDiscovery(eq("missing"))).thenReturn(null);

    SsoOidcDiscoveryRefreshResult out = resource.refreshOidcDiscovery("okta");
    assertEquals("okta", out.getId());
    assertEquals(Boolean.TRUE, out.getChanged());
    assertEquals(1, out.getChanges().size());
    assertEquals(
        "authorizationEndpoint", out.getChanges().get(0).getField());
    verify(adaptor).refreshOidcDiscovery(eq("okta"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.refreshOidcDiscovery("missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void refreshOidcDiscoveryPreserves403AndNonOidc400() {
    when(adaptor.refreshOidcDiscovery(eq("okta")))
        .thenThrow(new WebApplicationException("Admin required", 403));
    when(adaptor.refreshOidcDiscovery(eq("adfs")))
        .thenThrow(
            new IllegalArgumentException(
                "OIDC discovery refresh is only available for OIDC providers"));

    WebApplicationException forbidden =
        assertThrows(WebApplicationException.class, () -> resource.refreshOidcDiscovery("okta"));
    assertEquals(403, forbidden.getResponse().getStatus());
    WebApplicationException badRequest =
        assertThrows(WebApplicationException.class, () -> resource.refreshOidcDiscovery("adfs"));
    assertEquals(400, badRequest.getResponse().getStatus());
  }

  @Test
  public void metadataImportDelegatesAndNullBodyIs400() {
    SsoSamlMetadataImportRequest body = new SsoSamlMetadataImportRequest();
    body.setMetadataXml("<md:EntityDescriptor/>");
    SsoIdpConfig updated = config("adfs");
    updated.setType(SsoProviderType.SAML);
    when(adaptor.importSamlMetadata(eq("adfs"), eq("<md:EntityDescriptor/>")))
        .thenReturn(updated);

    assertEquals("adfs", resource.importSamlMetadata("adfs", body).getId());
    verify(adaptor).importSamlMetadata(eq("adfs"), eq("<md:EntityDescriptor/>"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.importSamlMetadata("adfs", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void metadataRefreshDelegatesAndMissingIs404() {
    SsoSamlMetadataRefreshRequest body = new SsoSamlMetadataRefreshRequest();
    body.setMetadataUrl("https://idp.example.com/metadata.xml");
    when(adaptor.refreshSamlMetadata(eq("adfs"), eq("https://idp.example.com/metadata.xml")))
        .thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.refreshSamlMetadata("adfs", body));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void testConfigLiveDelegatesLiveFlag() {
    SsoIdpConfigTestResult expected = new SsoIdpConfigTestResult();
    expected.setId("adfs");
    expected.setType(SsoProviderType.SAML);
    expected.setValid(true);
    expected.setLive(true);
    when(adaptor.testConfig(eq("adfs"), eq(true))).thenReturn(expected);

    SsoIdpConfigTestResult result = resource.testConfig("adfs", true);
    assertEquals(true, result.getValid());
    assertEquals(true, result.getLive());
    verify(adaptor).testConfig(eq("adfs"), eq(true));
  }

  // ------------------------------------------------ OIDC JWKS diagnostics (#9192)

  @Test
  public void getJwksDiagnosticsDelegatesAndMissingIs404() {
    SsoJwksDiagnostics expected = new SsoJwksDiagnostics();
    expected.setId("okta");
    expected.setType(SsoProviderType.OIDC);
    expected.setCached(true);
    expected.setKeyIds(List.of("kid-1"));
    when(adaptor.getJwksDiagnostics(eq("okta"))).thenReturn(expected);
    when(adaptor.getJwksDiagnostics(eq("missing"))).thenReturn(null);

    SsoJwksDiagnostics out = resource.getJwksDiagnostics("okta");
    assertEquals(true, out.getCached());
    assertEquals(List.of("kid-1"), out.getKeyIds());
    verify(adaptor).getJwksDiagnostics(eq("okta"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getJwksDiagnostics("missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void getJwksDiagnosticsForbiddenAndNonOidcPreserved() {
    when(adaptor.getJwksDiagnostics(eq("okta")))
        .thenThrow(new WebApplicationException("Admin required", 403));
    when(adaptor.getJwksDiagnostics(eq("adfs")))
        .thenThrow(
            new IllegalArgumentException("JWKS diagnostics are only available for OIDC providers"));

    WebApplicationException forbidden =
        assertThrows(WebApplicationException.class, () -> resource.getJwksDiagnostics("okta"));
    assertEquals(403, forbidden.getResponse().getStatus());
    WebApplicationException badRequest =
        assertThrows(WebApplicationException.class, () -> resource.getJwksDiagnostics("adfs"));
    assertEquals(400, badRequest.getResponse().getStatus());
  }

  // ------------------------------------------------ claim-mapping dry-run preview (#9241)

  private static SsoClaimMappingPreviewRequest previewRequest() {
    SsoClaimMappingPreviewRequest request = new SsoClaimMappingPreviewRequest();
    request.setClaimsJson(
        "{\"preferred_username\":\"preview.user\",\"email_verified\":true,"
            + "\"groups\":[\"cms-editors\"]}");
    return request;
  }

  @Test
  public void previewClaimMappingDelegatesAndMissingIs404() {
    SsoClaimMappingPreviewResult expected = new SsoClaimMappingPreviewResult();
    expected.setId("okta");
    expected.setType(SsoProviderType.OIDC);
    expected.setResolvedUserName("preview.user");
    expected.setMatchedRoles(java.util.List.of("Editor"));
    when(adaptor.previewClaimMapping(eq("okta"), any())).thenReturn(expected);
    when(adaptor.previewClaimMapping(eq("missing"), any())).thenReturn(null);

    SsoClaimMappingPreviewResult out = resource.previewClaimMapping("okta", previewRequest());
    assertEquals("preview.user", out.getResolvedUserName());
    assertEquals(java.util.List.of("Editor"), out.getMatchedRoles());
    verify(adaptor).previewClaimMapping(eq("okta"), any());

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.previewClaimMapping("missing", previewRequest()));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void previewClaimMappingNullBodyIs400AndForbiddenPreserved() {
    WebApplicationException badRequest =
        assertThrows(
            WebApplicationException.class, () -> resource.previewClaimMapping("okta", null));
    assertEquals(400, badRequest.getResponse().getStatus());

    when(adaptor.previewClaimMapping(eq("okta"), any()))
        .thenThrow(new WebApplicationException("Admin required", 403));
    WebApplicationException forbidden =
        assertThrows(
            WebApplicationException.class,
            () -> resource.previewClaimMapping("okta", previewRequest()));
    assertEquals(403, forbidden.getResponse().getStatus());
  }

  /**
   * Claim-override + preview wire contract (#9241): the config overrides round-trip on PUT, the
   * preview request keeps JSON types (boolean/array claims), and the result serializes with the
   * wrapped root.
   */
  @Test
  public void claimOverridesAndPreviewWireContract() throws Exception {
    ObjectMapper mapper = new JacksonContextResolver().getContext(SsoIdpConfig.class);

    String putJson =
        "{\"SsoIdpConfig\":{\"id\":\"okta\",\"type\":\"OIDC\","
            + "\"issuer\":\"https://idp.example.com\",\"clientId\":\"cms\","
            + "\"usernameClaim\":\"upn\",\"emailClaim\":\"mail\",\"groupsClaim\":\"memberOf\"}}";
    SsoIdpConfig decoded = mapper.readValue(putJson, SsoIdpConfig.class);
    assertEquals("upn", decoded.getUsernameClaim());
    assertEquals("mail", decoded.getEmailClaim());
    assertEquals("memberOf", decoded.getGroupsClaim());

    // Claims travel as a raw JSON string: the production CXF provider does not bind Map
    // fields reliably (verified live #9241), while string fields bind under every provider.
    String requestJson =
        "{\"SsoClaimMappingPreviewRequest\":{"
            + "\"claimsJson\":\"{\\\"preferred_username\\\":\\\"preview.user\\\","
            + "\\\"email_verified\\\":true,\\\"groups\\\":[\\\"cms-editors\\\"]}\","
            + "\"usernameClaim\":\"\"}}";
    SsoClaimMappingPreviewRequest request =
        mapper.readValue(requestJson, SsoClaimMappingPreviewRequest.class);
    assertEquals(true, request.getClaimsJson().contains("preview.user"), request.getClaimsJson());
    assertEquals(true, request.getClaimsJson().contains("cms-editors"), request.getClaimsJson());
    // Explicit blank is preserved (three-state override semantics), unlike an absent field.
    assertEquals("", request.getUsernameClaim());
    assertNull(request.getEmailClaim());

    // SAML preview samples travel as raw JSON/string fields too (#9564).
    String samlRequestJson =
        "{\"SsoClaimMappingPreviewRequest\":{"
            + "\"samlAttributesJson\":\"{\\\"uid\\\":\\\"jdoe\\\","
            + "\\\"groups\\\":[\\\"cms-editors\\\"]}\","
            + "\"nameId\":\"jdoe\",\"stableAttribute\":\"\"}}";
    SsoClaimMappingPreviewRequest samlRequest =
        mapper.readValue(samlRequestJson, SsoClaimMappingPreviewRequest.class);
    assertEquals(
        true, samlRequest.getSamlAttributesJson().contains("jdoe"), samlRequest.getSamlAttributesJson());
    assertEquals("jdoe", samlRequest.getNameId());
    assertEquals("", samlRequest.getStableAttribute());
    assertNull(samlRequest.getClaimsJson());

    SsoClaimMappingPreviewResult result = new SsoClaimMappingPreviewResult();
    result.setId("okta");
    result.setType(SsoProviderType.OIDC);
    result.setResolvedUserName("preview.user");
    result.setUserNameSource("preferred_username");
    result.setMatchedRoles(java.util.List.of("Editor"));
    String readJson = mapper.writeValueAsString(result);
    assertEquals(true, readJson.contains("\"SsoClaimMappingPreviewResult\""), readJson);
    assertEquals(true, readJson.contains("\"resolvedUserName\":\"preview.user\""), readJson);
    assertEquals(true, readJson.contains("\"matchedRoles\":[\"Editor\"]"), readJson);

    SsoClaimMappingPreviewResult samlResult = new SsoClaimMappingPreviewResult();
    samlResult.setId("adfs");
    samlResult.setType(SsoProviderType.SAML);
    samlResult.setResolvedUserName("jdoe");
    samlResult.setUserNameSource("stableAttribute");
    samlResult.setResolvedDisplayName("Jane Doe");
    samlResult.setEffectiveStableAttribute("uid");
    String samlReadJson = mapper.writeValueAsString(samlResult);
    assertEquals(true, samlReadJson.contains("\"type\":\"SAML\""), samlReadJson);
    assertEquals(
        true, samlReadJson.contains("\"resolvedDisplayName\":\"Jane Doe\""), samlReadJson);
    assertEquals(
        true, samlReadJson.contains("\"effectiveStableAttribute\":\"uid\""), samlReadJson);
  }

  @Test
  public void refreshJwksDelegatesAndMissingIs404() {
    SsoJwksDiagnostics expected = new SsoJwksDiagnostics();
    expected.setId("okta");
    expected.setCached(true);
    expected.setLastFetchAt("2026-12-26T12:00:00Z");
    when(adaptor.refreshJwks(eq("okta"))).thenReturn(expected);
    when(adaptor.refreshJwks(eq("missing"))).thenReturn(null);

    SsoJwksDiagnostics out = resource.refreshJwks("okta");
    assertEquals("2026-12-26T12:00:00Z", out.getLastFetchAt());
    verify(adaptor).refreshJwks(eq("okta"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.refreshJwks("missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void getSpJwksDelegatesRawJsonAndMissingIs404() {
    String jwks = "{\"keys\":[{\"kty\":\"RSA\",\"kid\":\"thumbprint-1\",\"use\":\"sig\"}]}";
    when(adaptor.getSpJwks(eq("okta"))).thenReturn(jwks);
    when(adaptor.getSpJwks(eq("missing"))).thenReturn(null);

    jakarta.ws.rs.core.Response out = resource.getSpJwks("okta");
    assertEquals(200, out.getStatus());
    assertEquals(jwks, out.getEntity());
    assertTrue(
        out.getMediaType().toString().contains("application/json"), out.getMediaType().toString());
    verify(adaptor).getSpJwks(eq("okta"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getSpJwks("missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void getSpSigningCertificateDelegatesPemWithDownloadDisposition() {
    String pem = "-----BEGIN CERTIFICATE-----\nMIICert\n-----END CERTIFICATE-----\n";
    when(adaptor.getSpSigningCertificatePem(eq("okta"), eq(false))).thenReturn(pem);
    when(adaptor.getSpSigningCertificatePem(eq("missing"), eq(false))).thenReturn(null);

    jakarta.ws.rs.core.Response out = resource.getSpSigningCertificate("okta", null);
    assertEquals(200, out.getStatus());
    assertEquals(pem, out.getEntity());
    assertTrue(
        out.getMediaType().toString().contains("text/plain"), out.getMediaType().toString());
    assertEquals(
        "attachment; filename=\"sp-signing-certificate-okta.pem\"",
        out.getStringHeaders().getFirst("Content-Disposition"));
    verify(adaptor).getSpSigningCertificatePem(eq("okta"), eq(false));

    // Explicit ?role=primary is the same historical download.
    jakarta.ws.rs.core.Response primary = resource.getSpSigningCertificate("okta", "primary");
    assertEquals(200, primary.getStatus());
    assertEquals(
        "attachment; filename=\"sp-signing-certificate-okta.pem\"",
        primary.getStringHeaders().getFirst("Content-Disposition"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.getSpSigningCertificate("missing", null));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void getSpSigningCertificateSecondaryRoleDownloadsStagedPem() {
    String pem = "-----BEGIN CERTIFICATE-----\nMIICertSecondary\n-----END CERTIFICATE-----\n";
    when(adaptor.getSpSigningCertificatePem(eq("okta"), eq(true))).thenReturn(pem);

    jakarta.ws.rs.core.Response out = resource.getSpSigningCertificate("okta", "secondary");
    assertEquals(200, out.getStatus());
    assertEquals(pem, out.getEntity());
    assertEquals(
        "attachment; filename=\"sp-secondary-signing-certificate-okta.pem\"",
        out.getStringHeaders().getFirst("Content-Disposition"));
    verify(adaptor).getSpSigningCertificatePem(eq("okta"), eq(true));

    // Role matching is case-insensitive and trimmed.
    jakarta.ws.rs.core.Response mixedCase = resource.getSpSigningCertificate("okta", " Secondary ");
    assertEquals(200, mixedCase.getStatus());
  }

  @Test
  public void getSpSigningCertificateRejectsUnknownRoleBeforeAdaptorCall() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.getSpSigningCertificate("okta", "issuer"));
    assertEquals(400, ex.getResponse().getStatus());
    verify(adaptor, org.mockito.Mockito.never())
        .getSpSigningCertificatePem(org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyBoolean());
  }

  @Test
  public void spPublicationForbiddenAndValidationPreserved() {
    when(adaptor.getSpJwks(eq("okta")))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    when(adaptor.getSpSigningCertificatePem(eq("adfs"), eq(false)))
        .thenThrow(new IllegalArgumentException("SP JWKS publication is only available for OIDC providers"));

    WebApplicationException forbidden =
        assertThrows(WebApplicationException.class, () -> resource.getSpJwks("okta"));
    assertEquals(403, forbidden.getResponse().getStatus());

    WebApplicationException badRequest =
        assertThrows(
            WebApplicationException.class, () -> resource.getSpSigningCertificate("adfs", null));
    assertEquals(400, badRequest.getResponse().getStatus());
  }

  @Test
  public void promoteSigningKeypairDelegatesAndMissingIs404() {
    SsoIdpConfig promoted = config("okta");
    promoted.setSigningCertificate("MIICertPrimaryNew");
    promoted.setSigningPrivateKeyConfigured(true);
    promoted.setSecondarySigningPrivateKeyConfigured(false);
    when(adaptor.promoteSigningKeypair(eq("okta"))).thenReturn(promoted);
    when(adaptor.promoteSigningKeypair(eq("missing"))).thenReturn(null);

    SsoIdpConfig out = resource.promoteSigningKeypair("okta");

    assertEquals("okta", out.getId());
    assertEquals("MIICertPrimaryNew", out.getSigningCertificate());
    assertEquals(Boolean.FALSE, out.getSecondarySigningPrivateKeyConfigured());
    verify(adaptor).promoteSigningKeypair(eq("okta"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.promoteSigningKeypair("missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void promoteEncryptionKeypairDelegatesAndMissingIs404() {
    SsoIdpConfig promoted = config("adfs");
    promoted.setType(SsoProviderType.SAML);
    promoted.setEncryptionCertificate("MIICertEncPrimaryNew");
    when(adaptor.promoteEncryptionKeypair(eq("adfs"))).thenReturn(promoted);
    when(adaptor.promoteEncryptionKeypair(eq("missing"))).thenReturn(null);

    SsoIdpConfig out = resource.promoteEncryptionKeypair("adfs");

    assertEquals("adfs", out.getId());
    assertEquals("MIICertEncPrimaryNew", out.getEncryptionCertificate());
    verify(adaptor).promoteEncryptionKeypair(eq("adfs"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.promoteEncryptionKeypair("missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void promoteKeypairStepUpRequiredIs428() {
    when(adaptor.promoteSigningKeypair(eq("okta")))
        .thenThrow(new PSStepUpRequiredException("Recent MFA verification is required"));
    when(adaptor.promoteEncryptionKeypair(eq("adfs")))
        .thenThrow(new PSStepUpRequiredException("Recent MFA verification is required"));

    WebApplicationException signing =
        assertThrows(WebApplicationException.class, () -> resource.promoteSigningKeypair("okta"));
    assertEquals(428, signing.getResponse().getStatus());
    WebApplicationException encryption =
        assertThrows(WebApplicationException.class, () -> resource.promoteEncryptionKeypair("adfs"));
    assertEquals(428, encryption.getResponse().getStatus());
  }

  @Test
  public void promoteKeypairConflictValidationAndForbiddenPreserved() {
    when(adaptor.promoteSigningKeypair(eq("okta")))
        .thenThrow(
            new WebApplicationException(
                "No staged secondary SP signing keypair to promote", 409));
    when(adaptor.promoteEncryptionKeypair(eq("okta")))
        .thenThrow(
            new IllegalArgumentException(
                "SP encryption keypair promotion is only available for SAML providers"));
    when(adaptor.promoteEncryptionKeypair(eq("adfs")))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    when(adaptor.promoteSigningKeypair(eq("../evil")))
        .thenThrow(new IllegalArgumentException("Invalid identity provider id"));

    WebApplicationException conflict =
        assertThrows(WebApplicationException.class, () -> resource.promoteSigningKeypair("okta"));
    assertEquals(409, conflict.getResponse().getStatus());
    WebApplicationException nonSaml =
        assertThrows(
            WebApplicationException.class, () -> resource.promoteEncryptionKeypair("okta"));
    assertEquals(400, nonSaml.getResponse().getStatus());
    WebApplicationException forbidden =
        assertThrows(
            WebApplicationException.class, () -> resource.promoteEncryptionKeypair("adfs"));
    assertEquals(403, forbidden.getResponse().getStatus());
    WebApplicationException invalidId =
        assertThrows(WebApplicationException.class, () -> resource.promoteSigningKeypair("../evil"));
    assertEquals(400, invalidId.getResponse().getStatus());
  }

  @Test
  public void exportBundleRedactsSecretsAndSetsDownloadHeaders() throws Exception {
    SsoIdpConfig cfg = config("okta");
    cfg.setClientSecret("must-never-export-this-secret");
    SsoIdpConfigBundle bundle =
        new SsoIdpConfigBundle(
            SsoIdpConfigBundle.FORMAT,
            SsoIdpConfigBundle.SCHEMA_VERSION,
            "2026-12-31T00:00:00Z",
            List.of(cfg));
    when(adaptor.exportBundle()).thenReturn(bundle);

    jakarta.ws.rs.core.Response out = resource.exportBundle();

    assertEquals(200, out.getStatus());
    assertEquals(
        "attachment; filename=\"sso-idp-configs-export.json\"",
        out.getStringHeaders().getFirst("Content-Disposition"));
    assertEquals("no-store", out.getStringHeaders().getFirst("Cache-Control"));
    assertTrue(
        out.getMediaType().toString().contains("application/json"),
        out.getMediaType().toString());
    String body = String.valueOf(out.getEntity());
    assertFalse(body.contains("must-never-export-this-secret"), "secret leaked in export body");
    tools.jackson.databind.JsonNode root =
        tools.jackson.databind.json.JsonMapper.builder().build().readTree(body);
    tools.jackson.databind.JsonNode provider = root.path("providers").get(0);
    assertEquals(SsoIdpConfigBundle.REDACTED, provider.path("clientSecret").asString());
    assertTrue(provider.path("clientSecretConfigured").asBoolean());
    verify(adaptor).exportBundle();
  }

  @Test
  public void exportBundleNullAdaptorResultIsEmptyEnvelope() {
    when(adaptor.exportBundle()).thenReturn(null);

    jakarta.ws.rs.core.Response out = resource.exportBundle();

    assertEquals(200, out.getStatus());
    String body = String.valueOf(out.getEntity());
    assertTrue(body.contains(SsoIdpConfigBundle.FORMAT));
    assertTrue(body.contains("\"providers\":[]") || body.contains("\"providers\" : [ ]"));
  }

  @Test
  public void exportBundleForbiddenPreservedAndMissingAdaptorIs503() {
    when(adaptor.exportBundle())
        .thenThrow(new WebApplicationException("Admin role required", 403));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.exportBundle());
    assertEquals(403, ex.getResponse().getStatus());

    SsoIdpConfigsResource bare = new SsoIdpConfigsResource();
    WebApplicationException ex2 =
        assertThrows(WebApplicationException.class, bare::exportBundle);
    assertEquals(503, ex2.getResponse().getStatus());
  }

  private static SsoIdpConfigImportResult previewResult() {
    SsoIdpConfigImportResult result = new SsoIdpConfigImportResult();
    SsoIdpConfigImportRow row = new SsoIdpConfigImportRow();
    row.setId("okta");
    row.setAction(SsoIdpConfigImportRow.ACTION_CREATE);
    result.setDryRun(Boolean.TRUE);
    result.setApplied(Boolean.FALSE);
    result.setCreatedCount(1);
    result.setUpdatedCount(0);
    result.setErrorCount(0);
    result.setAppliedCount(0);
    result.setRows(List.of(row));
    return result;
  }

  @Test
  public void importBundleDelegatesAndReturnsPreviewResult() {
    SsoIdpConfigImportRequest body = new SsoIdpConfigImportRequest();
    body.setProviders(List.of(config("okta")));
    when(adaptor.importBundle(any())).thenReturn(previewResult());

    SsoIdpConfigImportResult out = resource.importBundle(body);

    assertEquals(Boolean.TRUE, out.getDryRun());
    assertEquals(Boolean.FALSE, out.getApplied());
    assertEquals(1, out.getCreatedCount());
    assertEquals(1, out.getRows().size());
    assertEquals(SsoIdpConfigImportRow.ACTION_CREATE, out.getRows().get(0).getAction());
    verify(adaptor).importBundle(any());
  }

  @Test
  public void importBundleNullBodyIs400AndValidationIs400() {
    WebApplicationException nullBody =
        assertThrows(WebApplicationException.class, () -> resource.importBundle(null));
    assertEquals(400, nullBody.getResponse().getStatus());

    SsoIdpConfigImportRequest body = new SsoIdpConfigImportRequest();
    when(adaptor.importBundle(any()))
        .thenThrow(new IllegalArgumentException("Import rejected: 1 provider entry(ies) failed validation; nothing was written"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.importBundle(body));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void importBundleForbiddenIs403AndNullResultIs500() {
    SsoIdpConfigImportRequest body = new SsoIdpConfigImportRequest();
    when(adaptor.importBundle(any())).thenReturn(null);
    WebApplicationException nullResult =
        assertThrows(WebApplicationException.class, () -> resource.importBundle(body));
    assertEquals(500, nullResult.getResponse().getStatus());

    doThrow(new WebApplicationException("Admin role required", 403))
        .when(adaptor)
        .importBundle(any());
    WebApplicationException forbidden =
        assertThrows(WebApplicationException.class, () -> resource.importBundle(body));
    assertEquals(403, forbidden.getResponse().getStatus());
  }

  @Test
  public void importBundleNormalizesMissingCountsAndDefaults() {
    SsoIdpConfigImportRequest body = new SsoIdpConfigImportRequest();
    SsoIdpConfigImportResult sparse = new SsoIdpConfigImportResult();
    when(adaptor.importBundle(any())).thenReturn(sparse);

    SsoIdpConfigImportResult out = resource.importBundle(body);

    assertEquals(0, out.getCreatedCount());
    assertEquals(0, out.getUpdatedCount());
    assertEquals(0, out.getErrorCount());
    assertEquals(0, out.getAppliedCount());
    assertTrue(out.getRows().isEmpty());
    assertEquals(Boolean.TRUE, out.getDryRun(), "dryRun defaults to true when absent");
    assertEquals(Boolean.FALSE, out.getApplied());
  }

  @Test
  public void getActiveSessionsDelegatesAndMapsFailures() {
    SsoIdpSessionSummary one =
        new SsoIdpSessionSummary("OIDC", "alice", "abcdef012345", 100L, 200L);
    when(adaptor.getActiveSessions("okta"))
        .thenReturn(new SsoIdpActiveSessions("okta", 1, List.of(one)));

    SsoIdpActiveSessions out = resource.getActiveSessions("okta");

    assertEquals("okta", out.getId());
    assertEquals(1, out.getCount());
    assertEquals("alice", out.getSessions().get(0).getUserName());
    verify(adaptor).getActiveSessions("okta");

    when(adaptor.getActiveSessions("ghost")).thenReturn(null);
    WebApplicationException missing =
        assertThrows(WebApplicationException.class, () -> resource.getActiveSessions("ghost"));
    assertEquals(404, missing.getResponse().getStatus());

    when(adaptor.getActiveSessions("1bad"))
        .thenThrow(new IllegalArgumentException("Invalid identity provider id"));
    WebApplicationException invalid =
        assertThrows(WebApplicationException.class, () -> resource.getActiveSessions("1bad"));
    assertEquals(400, invalid.getResponse().getStatus());

    when(adaptor.getActiveSessions("sso"))
        .thenThrow(new PSStepUpRequiredException("Recent MFA verification is required"));
    WebApplicationException stepUp =
        assertThrows(WebApplicationException.class, () -> resource.getActiveSessions("sso"));
    assertEquals(428, stepUp.getResponse().getStatus());

    when(adaptor.getActiveSessions("forbidden"))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException forbidden =
        assertThrows(WebApplicationException.class, () -> resource.getActiveSessions("forbidden"));
    assertEquals(403, forbidden.getResponse().getStatus());

    WebApplicationException bare503 =
        assertThrows(
            WebApplicationException.class,
            () -> new SsoIdpConfigsResource().getActiveSessions("okta"));
    assertEquals(503, bare503.getResponse().getStatus());
  }

  @Test
  public void revokeAllSessionsDelegatesAndMapsFailures() {
    when(adaptor.revokeAllActiveSessions("okta"))
        .thenReturn(
            new SsoIdpSessionRevocationResult(
                true,
                "okta",
                3,
                2,
                1,
                1,
                "Signed out 3 active SSO sessions for identity provider okta."));

    SsoIdpSessionRevocationResult out = resource.revokeAllSessions("okta");

    assertTrue(out.isSuccess());
    assertEquals(3, out.getRegistrationsRemoved());
    assertEquals(2, out.getAffectedUsers());
    verify(adaptor).revokeAllActiveSessions("okta");

    when(adaptor.revokeAllActiveSessions("stepup"))
        .thenThrow(new PSStepUpRequiredException("Recent MFA verification is required"));
    WebApplicationException stepUp =
        assertThrows(WebApplicationException.class, () -> resource.revokeAllSessions("stepup"));
    assertEquals(428, stepUp.getResponse().getStatus());
    assertEquals("STEP_UP_REQUIRED", ((Map<?, ?>) stepUp.getResponse().getEntity()).get("error"));

    when(adaptor.revokeAllActiveSessions("ghost"))
        .thenThrow(new WebApplicationException("Identity provider not found", 404));
    WebApplicationException missing =
        assertThrows(WebApplicationException.class, () -> resource.revokeAllSessions("ghost"));
    assertEquals(404, missing.getResponse().getStatus());

    when(adaptor.revokeAllActiveSessions("1bad"))
        .thenThrow(new IllegalArgumentException("Invalid identity provider id"));
    WebApplicationException invalid =
        assertThrows(WebApplicationException.class, () -> resource.revokeAllSessions("1bad"));
    assertEquals(400, invalid.getResponse().getStatus());

    when(adaptor.revokeAllActiveSessions("outage"))
        .thenThrow(new IllegalStateException("SSO session store is unavailable"));
    WebApplicationException conflict =
        assertThrows(WebApplicationException.class, () -> resource.revokeAllSessions("outage"));
    assertEquals(409, conflict.getResponse().getStatus());
    assertEquals("SSO session store is unavailable", conflict.getMessage());

    when(adaptor.revokeAllActiveSessions("nullresult")).thenReturn(null);
    WebApplicationException nullResult =
        assertThrows(WebApplicationException.class, () -> resource.revokeAllSessions("nullresult"));
    assertEquals(500, nullResult.getResponse().getStatus());

    WebApplicationException bare503 =
        assertThrows(
            WebApplicationException.class,
            () -> new SsoIdpConfigsResource().revokeAllSessions("okta"));
    assertEquals(503, bare503.getResponse().getStatus());
  }

  @Test
  public void providerSessionWireContractCarriesOnlyMetadataSummaries() throws Exception {
    ObjectMapper mapper = new JacksonContextResolver().getContext(SsoIdpActiveSessions.class);
    SsoIdpSessionSummary summary =
        new SsoIdpSessionSummary("OIDC", "alice", "abcdef012345", 1000L, 2000L);
    String json =
        mapper.writeValueAsString(new SsoIdpActiveSessions("okta", 1, List.of(summary)));
    assertTrue(json.contains("SsoIdpActiveSessions"), json);
    assertTrue(json.contains("\"userName\":\"alice\""), json);
    assertTrue(json.contains("\"registrationIdHashPrefix\":\"abcdef012345\""), json);
    assertFalse(json.contains("subject"), json);
    assertFalse(json.contains("sessionKey"), json);
    assertFalse(json.contains("clientSecret"), json);
    assertFalse(json.contains("sid"), json);

    ObjectMapper revokeMapper =
        new JacksonContextResolver().getContext(SsoIdpSessionRevocationResult.class);
    String revokeJson =
        revokeMapper.writeValueAsString(
            new SsoIdpSessionRevocationResult(
                true, "okta", 3, 2, 1, 1, "Signed out 3 active SSO sessions."));
    assertTrue(revokeJson.contains("SsoIdpSessionRevocationResult"), revokeJson);
    assertTrue(revokeJson.contains("\"registrationsRemoved\":3"), revokeJson);
    assertTrue(revokeJson.contains("\"affectedUsers\":2"), revokeJson);
    assertFalse(revokeJson.contains("subject"), revokeJson);
  }
}
