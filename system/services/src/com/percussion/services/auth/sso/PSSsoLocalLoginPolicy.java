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
 * Effective local-password sign-in policy derived from the enabled SSO providers (#8981).
 *
 * <p>Rules: with no enabled {@code SSO_ONLY} provider, local passwords stay available
 * ({@code HYBRID} default). When at least one enabled provider is {@code SSO_ONLY}, local
 * password sign-in is denied except for break-glass administrators (CMS {@code Admin} role)
 * while break-glass is enabled by configuration. A missing/unreadable SSO configuration never
 * locks admins out: it evaluates as {@code HYBRID}.
 *
 * @param localPasswordAllowed whether a local password sign-in may proceed for the evaluated
 *     user (for the public login-page variant: whether the password form is offered at all)
 * @param ssoOnly whether any enabled provider requires SSO-only sign-in
 * @param breakGlassAdminAllowed whether break-glass local admin sign-in is enabled by
 *     configuration (offered on the login page even under {@code SSO_ONLY})
 */
public record PSSsoLocalLoginPolicy(
    boolean localPasswordAllowed, boolean ssoOnly, boolean breakGlassAdminAllowed) {

  /** Default when no SSO provider is configured: local sign-in stays available. */
  public static final PSSsoLocalLoginPolicy HYBRID_DEFAULT = new PSSsoLocalLoginPolicy(true, false, true);

  /**
   * Decision for one already-authenticated user name.
   *
   * @param userIsAdmin whether the verified user holds the CMS {@code Admin} role (exact,
   *     case-insensitive)
   */
  public boolean allowsLocalPasswordFor(boolean userIsAdmin) {
    if (!ssoOnly) {
      return true;
    }
    return breakGlassAdminAllowed && userIsAdmin;
  }
}
