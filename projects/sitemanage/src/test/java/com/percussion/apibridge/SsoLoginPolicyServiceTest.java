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

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoLoginPolicy;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.services.auth.sso.PSSsoLocalLoginPolicy;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** SSO_ONLY / break-glass local-login policy (#8981). */
@Tag("UnitTest")
class SsoLoginPolicyServiceTest {

  private static final SsoIdpConfigAdaptor.SecretCipher FAKE_CIPHER =
      new SsoIdpConfigAdaptor.SecretCipher() {
        @Override
        public String encrypt(String plaintext) {
          return "ENCFAKE:"
              + Base64.getEncoder().encodeToString(plaintext.getBytes(StandardCharsets.UTF_8));
        }

        @Override
        public String decrypt(String ciphertext) {
          if (ciphertext == null || !ciphertext.startsWith("ENCFAKE:")) {
            return null;
          }
          return new String(
              Base64.getDecoder().decode(ciphertext.substring("ENCFAKE:".length())),
              StandardCharsets.UTF_8);
        }
      };

  @TempDir Path tempDir;
  private SsoIdpConfigAdaptor adaptor;
  private Map<String, List<String>> rolesByUser;
  private AtomicReference<String> breakGlassOverride;
  private SsoLoginPolicyService service;

  @BeforeEach
  void setUp() {
    AtomicReference<Path> registryFile = new AtomicReference<>(tempDir.resolve("idp-configs.json"));
    adaptor = new SsoIdpConfigAdaptor(registryFile::get, () -> true, FAKE_CIPHER);
    rolesByUser =
        Map.of(
            "root-admin", List.of("Admin"),
            "editor", List.of("Editor"));
    breakGlassOverride = new AtomicReference<>(null);
    service =
        new SsoLoginPolicyService(
            adaptor,
            user -> rolesByUser.getOrDefault(user, List.of()),
            breakGlassOverride::get);
  }

  private void saveOidc(String id, SsoLoginPolicy policy, Boolean breakGlass) {
    SsoIdpConfig body = new SsoIdpConfig();
    body.setType(SsoProviderType.OIDC);
    body.setDisplayName(id);
    body.setEnabled(true);
    body.setPolicy(policy);
    body.setBreakGlassLocalAdminEnabled(breakGlass);
    body.setIssuer("https://idp.example.com");
    body.setClientId("cms");
    body.setClientSecret("secret");
    adaptor.saveConfig(id, body);
  }

  @Test
  void noProvidersKeepsHybridLocalSignIn() {
    PSSsoLocalLoginPolicy policy = service.publicLoginPolicy();
    assertFalse(policy.ssoOnly());
    assertTrue(policy.localPasswordAllowed());
    assertTrue(service.isLocalPasswordAllowedFor("editor"));
    assertTrue(service.isLocalPasswordAllowedFor("root-admin"));
  }

  @Test
  void hybridProviderKeepsLocalSignInForEveryone() {
    saveOidc("corp", SsoLoginPolicy.HYBRID, true);

    assertFalse(service.publicLoginPolicy().ssoOnly());
    assertTrue(service.isLocalPasswordAllowedFor("editor"));
  }

  @Test
  void ssoOnlyAllowsOnlyBreakGlassAdmins() {
    saveOidc("corp", SsoLoginPolicy.SSO_ONLY, true);

    PSSsoLocalLoginPolicy policy = service.publicLoginPolicy();
    assertTrue(policy.ssoOnly());
    assertFalse(policy.localPasswordAllowed());
    assertTrue(policy.breakGlassAdminAllowed());

    assertTrue(service.isLocalPasswordAllowedFor("root-admin"));
    assertFalse(service.isLocalPasswordAllowedFor("editor"));
    assertFalse(service.isLocalPasswordAllowedFor("unknown"));
  }

  @Test
  void ssoOnlyWithBreakGlassDisabledDeniesEveryoneLocally() {
    saveOidc("corp", SsoLoginPolicy.SSO_ONLY, false);

    assertFalse(service.publicLoginPolicy().breakGlassAdminAllowed());
    assertFalse(service.isLocalPasswordAllowedFor("root-admin"));
  }

  @Test
  void serverPropertyOverrideReEnablesBreakGlass() {
    saveOidc("corp", SsoLoginPolicy.SSO_ONLY, false);
    breakGlassOverride.set("true");

    assertTrue(service.publicLoginPolicy().breakGlassAdminAllowed());
    assertTrue(service.isLocalPasswordAllowedFor("root-admin"));
    assertFalse(service.isLocalPasswordAllowedFor("editor"));
  }

  @Test
  void serverPropertyOverrideCanDisableBreakGlass() {
    saveOidc("corp", SsoLoginPolicy.SSO_ONLY, true);
    breakGlassOverride.set("false");

    assertFalse(service.isLocalPasswordAllowedFor("root-admin"));
  }

  @Test
  void disabledSsoOnlyProviderDoesNotGateLocalSignIn() {
    saveOidc("corp", SsoLoginPolicy.SSO_ONLY, false);
    SsoIdpConfig disabled = adaptor.getConfig("corp");
    disabled.setEnabled(false);
    disabled.setClientSecret(null);
    adaptor.saveConfig("corp", disabled);

    assertFalse(service.publicLoginPolicy().ssoOnly());
    assertTrue(service.isLocalPasswordAllowedFor("editor"));
  }
}
