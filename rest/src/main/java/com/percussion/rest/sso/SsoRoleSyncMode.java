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

/**
 * How SSO sign-in reconciles a pre-provisioned user's existing CMS roles with the roles mapped
 * from the current IdP claims (#9316, parent #8977).
 *
 * <p>{@link #ADDITIVE} (default, including configs stored before this setting existed) only ever
 * adds mapped roles. {@link #AUTHORITATIVE} additionally revokes roles targeted by this
 * provider's claim-role mappings when the current claims no longer map them, while preserving
 * the protected local {@code Admin} role and roles this provider does not map.
 */
@Schema(description = "SSO claim-driven role sync mode for existing CMS users")
public enum SsoRoleSyncMode {
  /** Existing roles are kept and mapped roles are added (default; historical behavior). */
  @Schema(description = "Keep existing CMS roles and add mapped roles (default)")
  ADDITIVE,

  /** Mapped roles that no longer match the IdP claims are revoked; local Admin is preserved. */
  @Schema(description = "Revoke mapped CMS roles removed at the IdP, preserving local Admin")
  AUTHORITATIVE
}
