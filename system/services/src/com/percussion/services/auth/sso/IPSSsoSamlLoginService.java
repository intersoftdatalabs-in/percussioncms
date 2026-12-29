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

package com.percussion.services.auth.sso;

/**
 * SAML 2.0 WebSSO Service Provider login service (#8980, parent #8977 Track A).
 *
 * <p>The implementation lives in {@code projects/sitemanage} (it consumes the SSO IdP
 * configuration registry and CMS role directory) and is resolved by bean name {@code
 * sys_ssoSamlLoginService}. No implementation may issue a CMS session; the servlet finalizes
 * sessions only after this contract returns a validated user/role mapping.
 */
public interface IPSSsoSamlLoginService {

  /** Maximum age of a pending login request between login start and ACS callback (10 minutes). */
  long LOGIN_STATE_TTL_MILLIS = 10L * 60L * 1000L;

  /** Bounded clock skew allowed for SAML conditions and subject confirmation windows. */
  long CLOCK_SKEW_MILLIS = 2L * 60L * 1000L;

  /**
   * Build the SP metadata XML for one configured SAML provider.
   *
   * @param providerId configured SAML provider id
   * @param baseUrl external base URL of this CMS installation (no trailing slash required)
   * @return XML metadata document with entityID, ACS URL, SLO URL, and SP signing certificate
   *     when configured
   * @throws PSSsoSamlException when the provider is missing, not SAML, or misconfigured
   */
  String buildSpMetadata(String providerId, String baseUrl) throws PSSsoSamlException;

  /**
   * Start a SAML 2.0 SP-initiated login: build the AuthnRequest, a single-use request ID, and
   * RelayState for HTTP-Redirect or HTTP-POST binding. When the provider has an SP signing
   * certificate/private key pair configured, the redirect query is signed ({@code
   * SigAlg}/{@code Signature}) and the POST request carries an enveloped XML signature;
   * without a signing pair the request stays unsigned (#9078).
   *
   * @param providerId configured SAML provider id
   * @param baseUrl external base URL of this CMS installation
   * @param postLoginRedirect validated post-login target to honor after success (may be blank)
   * @param locale optional locale tag to apply on session finalization (may be null)
   * @param binding {@code redirect} or {@code post}; blank honors the binding recorded for the
   *     stored SSO endpoint (set by metadata import when POST/Redirect Locations differ) and
   *     defaults to {@code redirect} for legacy/manual entries
   * @return redirect URL or HTML form plus pending login state
   * @throws PSSsoSamlException when the provider is missing/disabled/misconfigured
   */
  PSSsoSamlLoginStart startLogin(
      String providerId,
      String baseUrl,
      String postLoginRedirect,
      String locale,
      String binding)
      throws PSSsoSamlException;

  /**
   * Linking-aware login start (#8981): when {@code linkingUserName} is non-blank, the pending
   * state records it so the ACS callback links the validated account-link selector (stable
   * attribute value when configured, otherwise the NameID subject — see
   * {@code PSSsoSamlLoginResult.linkSubject()}, #9422) to that already authenticated CMS user
   * instead of signing in as the NameID-mapped user. Defaults to plain login for back-compat.
   */
  default PSSsoSamlLoginStart startLogin(
      String providerId,
      String baseUrl,
      String postLoginRedirect,
      String locale,
      String binding,
      String linkingUserName)
      throws PSSsoSamlException {
    return startLogin(providerId, baseUrl, postLoginRedirect, locale, binding);
  }

  /**
   * Complete a SAML 2.0 login from an ACS callback: verify the XML signature, XXE-safe parse,
   * Destination, Status, Issuer, Conditions, AudienceRestriction, SubjectConfirmationData
   * (Recipient, InResponseTo, NotOnOrAfter), replay protection, then map NameID and attributes to
   * a CMS user and roles.
   *
   * @param providerId provider id from the callback path
   * @param samlResponse Base64-encoded SAML Response from the {@code SAMLResponse} POST field
   * @param pendingState single-use pending login state previously returned by {@link #startLogin};
   *     {@code null} requests IdP-initiated (unsolicited) completion (#9363), which succeeds only
   *     when the provider opted in via {@code allowIdpInitiated} and the Response and
   *     SubjectConfirmationData carry no {@code InResponseTo}
   * @param baseUrl external base URL of this CMS installation
   * @return mapped CMS user + roles; never {@code null}
   * @throws PSSsoSamlException on any validation/provisioning rejection (no session may be issued)
   */
  PSSsoSamlLoginResult completeLogin(
      String providerId,
      String samlResponse,
      PSSsoSamlLoginState pendingState,
      String baseUrl)
      throws PSSsoSamlException;
}
