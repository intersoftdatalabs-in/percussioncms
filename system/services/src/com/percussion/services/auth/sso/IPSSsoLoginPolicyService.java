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
 * Evaluates the {@code SSO_ONLY} / break-glass local-admin policy (#8981, parent #8977).
 *
 * <p>The implementation lives in {@code projects/sitemanage} (bean {@code
 * sys_ssoLoginPolicyService}) next to the IdP configuration registry it reads. Callers are
 * the local login servlet (server-side enforcement after credential verification) and the
 * login-page bootstrap (form visibility). Implementations fail open to {@link
 * PSSsoLocalLoginPolicy#HYBRID_DEFAULT} on configuration errors so an IdP misconfiguration
 * can never lock local administrators out.
 */
public interface IPSSsoLoginPolicyService {

  /** Public login-page policy (no user evaluated yet). Never {@code null}. */
  PSSsoLocalLoginPolicy publicLoginPolicy();

  /**
   * Whether {@code userName} — already credential-verified by the caller — may complete a
   * local password sign-in. Under {@code SSO_ONLY} this is {@code true} only for break-glass
   * administrators (CMS {@code Admin} role while break-glass is enabled).
   */
  boolean isLocalPasswordAllowedFor(String userName);
}
