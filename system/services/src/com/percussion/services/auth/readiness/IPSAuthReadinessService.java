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
package com.percussion.services.auth.readiness;

import java.time.Instant;
import java.util.List;

/** Evaluates infrastructure prerequisites for MFA, WebAuthn, email verification, and recovery. */
public interface IPSAuthReadinessService {

  PSAuthInfraReport evaluateInfrastructure();

  /**
   * Evaluates SSO provider health (#9276, #9484) for the supplied secret-free provider snapshots:
   * SAML IdP certificate expiry (expired, expiring within 30 days, unparseable, and rollover
   * single-valid-certificate states), SAML SP signing/encryption certificate expiry (primary and
   * staged secondary keypairs distinguished; expired FAIL, soon-expiring/unparseable WARN), SAML
   * scheduled metadata-refresh health (failed or stale refresh relative to the configured
   * interval), and OIDC configuration completeness. Disabled providers are ignored. The default
   * implementation returns no checks so existing stubs keep compiling; the production service
   * overrides it and the sitemanage adaptor appends the checks to the readiness report.
   */
  default List<PSAuthInfraCheck> evaluateSsoHealth(
      List<PSSsoProviderReadinessInput> providers, Instant now) {
    return List.of();
  }

  /**
   * Evaluates SCIM provisioning bearer token expiry health (#9433): an enabled SCIM configuration
   * with a token that is expired (or carries an unparseable expiry) is FAIL; a token expiring
   * within 30 days — including a migrated previous-overlap grace token whose deadline closes in
   * that window — is WARN. Disabled provisioning, no configured tokens, and tokens that never
   * expire are PASS. The supplied snapshot is secret-free (expiry instants and counts only; no
   * token material or hashes). The default implementation returns no checks so existing stubs keep
   * compiling; the production service overrides it and the sitemanage adaptor appends the check to
   * the readiness report.
   */
  default List<PSAuthInfraCheck> evaluateScimHealth(
      PSScimProvisioningReadinessInput input, Instant now) {
    return List.of();
  }

  /**
   * Evaluates SSO account-link HA storage health (#9706): database-backed links with the legacy
   * JSON import recorded are PASS; the legacy node-local JSON registry, a database store whose
   * legacy import is not yet recorded, and an unavailable snapshot are WARN (single-node file
   * mode still works, but multi-node clusters would diverge). The supplied snapshot is
   * secret-free (storage mode, import flag, and link count only). The default implementation
   * returns no checks so existing stubs keep compiling; the production service overrides it and
   * the sitemanage adaptor appends the check to the readiness report.
   */
  default List<PSAuthInfraCheck> evaluateSsoAccountLinkHealth(
      PSSsoAccountLinkReadinessInput input, Instant now) {
    return List.of();
  }

  /**
   * Evaluates SSO IdP configuration HA storage health (#9798): database-backed providers with the
   * legacy JSON import recorded are PASS; the legacy node-local JSON registry, a database store
   * whose legacy import is not yet recorded, and an unavailable snapshot are WARN (single-node
   * file mode still works, but multi-node clusters would diverge). The supplied snapshot is
   * secret-free (storage mode, import flag, and provider count only). The default implementation
   * returns no checks so existing stubs keep compiling; the production service overrides it and
   * the sitemanage adaptor appends the check to the readiness report.
   */
  default List<PSAuthInfraCheck> evaluateSsoIdpConfigStorageHealth(
      PSSsoIdpConfigReadinessInput input, Instant now) {
    return List.of();
  }

  /**
   * Evaluates SCIM provisioning state HA storage health (#9798): database-backed SCIM state with
   * the legacy JSON import recorded are PASS; the legacy node-local JSON registries, a database
   * store whose legacy import is not yet recorded, and an unavailable snapshot are WARN. The
   * supplied snapshot is secret-free (storage mode, import flag, and token count only). The
   * default implementation returns no checks so existing stubs keep compiling; the production
   * service overrides it and the sitemanage adaptor appends the check to the readiness report.
   */
  default List<PSAuthInfraCheck> evaluateScimStorageHealth(
      PSScimStorageReadinessInput input, Instant now) {
    return List.of();
  }
}
