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

package com.percussion.services.auth.sso;

/**
 * Transient inability to verify an OIDC Back-Channel Logout {@code logout_token} (#9192, parent
 * #8977 Track A): the provider JWKS (or its discovery document) could not be retrieved, the
 * single-use replay cache is at capacity, or the shared replay store (#9658) is unavailable.
 *
 * <p>Distinct from an invalid token: the servlet answers a retryable HTTP 5xx so the IdP
 * redelivers the same valid token instead of treating it as permanently rejected (and does not
 * consume its replay record).
 */
public class PSSsoBackChannelLogoutUnavailableException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  public PSSsoBackChannelLogoutUnavailableException(String message) {
    super(message);
  }
}
