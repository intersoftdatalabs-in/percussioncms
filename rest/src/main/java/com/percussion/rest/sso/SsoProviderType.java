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

import io.swagger.v3.oas.annotations.media.Schema;

/** Identity provider protocols supported by the SSO configuration model (#8978). */
@Schema(description = "SSO identity provider protocol")
public enum SsoProviderType {
  /** OpenID Connect 1.0 (Authorization Code + PKCE login lands in #8979). */
  @Schema(description = "OpenID Connect 1.0 provider")
  OIDC,

  /** SAML 2.0 WebSSO Service Provider profile (login lands in #8980). */
  @Schema(description = "SAML 2.0 identity provider")
  SAML
}
