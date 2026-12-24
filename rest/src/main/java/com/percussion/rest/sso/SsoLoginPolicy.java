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

/** Whether local password sign-in remains available alongside SSO (#8978). */
@Schema(description = "Local password sign-in policy when SSO is enabled")
public enum SsoLoginPolicy {
  /** Local passwords and SSO both work (default). */
  @Schema(description = "Local password sign-in remains available (default)")
  HYBRID,

  /** Only SSO sign-in is offered for this provider's population. */
  @Schema(description = "SSO-only sign-in (local passwords hidden for the SSO population)")
  SSO_ONLY
}
