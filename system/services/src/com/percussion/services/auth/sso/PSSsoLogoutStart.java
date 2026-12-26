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
 * Result of starting provider Single Logout (#9219 follow-up): a redirect-binding URL or an
 * auto-submitting POST-binding HTML form, mirroring {@link PSSsoSamlLoginStart}. SAML providers
 * whose stored SingleLogoutService Location belongs to the HTTP-POST binding (POST/Redirect
 * Locations differ) are honored with the form instead of a wrong-binding redirect.
 *
 * @param redirectUrl HTTP-Redirect binding URL (null for POST binding)
 * @param postHtml auto-submitting HTML form for HTTP-POST binding (null for Redirect binding)
 */
public record PSSsoLogoutStart(String redirectUrl, String postHtml) {

  public boolean isPostBinding() {
    return postHtml != null;
  }
}
