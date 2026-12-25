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

import java.io.Serializable;

/**
 * Server-side pending SAML login state (#8980).
 *
 * <p>Holds the AuthnRequest ID ({@code InResponseTo}), RelayState, post-login target, locale, and
 * creation time for one in-flight SAML handshake. Never rendered to the browser and removed on
 * first callback use by the servlet (single-use).
 *
 * @param providerId provider id the login was started for
 * @param requestId AuthnRequest ID expected in {@code InResponseTo}
 * @param relayState single-use RelayState correlating the ACS callback
 * @param postLoginRedirect post-login target to honor after success (may be null)
 * @param locale locale tag to apply on session finalization (may be null)
 * @param createdAtEpochMs creation time in epoch milliseconds
 */
public record PSSsoSamlLoginState(
    String providerId,
    String requestId,
    String relayState,
    String postLoginRedirect,
    String locale,
    long createdAtEpochMs,
    String linkingUserName)
    implements Serializable {

  /** Back-compat constructor for plain (non-linking) login starts predating #8981. */
  public PSSsoSamlLoginState(
      String providerId,
      String requestId,
      String relayState,
      String postLoginRedirect,
      String locale,
      long createdAtEpochMs) {
    this(providerId, requestId, relayState, postLoginRedirect, locale, createdAtEpochMs, null);
  }
}
