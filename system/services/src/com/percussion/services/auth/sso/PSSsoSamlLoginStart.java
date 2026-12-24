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
 * Result of starting a SAML 2.0 SP-initiated sign-in (#8980).
 *
 * @param redirectUrl HTTP-Redirect binding URL (null for POST binding)
 * @param postHtml auto-submitting HTML form for HTTP-POST binding (null for Redirect binding)
 * @param state server-side pending login state to keep until the ACS callback (single-use)
 */
public record PSSsoSamlLoginStart(
    String redirectUrl, String postHtml, PSSsoSamlLoginState state) {

  public boolean isPostBinding() {
    return postHtml != null;
  }
}
