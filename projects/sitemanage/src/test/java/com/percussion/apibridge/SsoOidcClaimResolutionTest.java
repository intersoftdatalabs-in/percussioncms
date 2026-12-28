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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Opaque-{@code sub} fallbacks in shared claim resolution (#9417): a subject that is not a CMS
 * user name must never resolve to a user name here (so it can never become a JIT account name);
 * account-link/linking resolution at sign-in is what admits opaque subjects.
 */
@Tag("UnitTest")
class SsoOidcClaimResolutionTest {

  private static final String OPAQUE_SUB = "YWxpY2U=";

  @Test
  void opaqueSubAloneDoesNotResolveToUserName() {
    SsoOidcClaimResolution.UserNameResolution resolution =
        SsoOidcClaimResolution.resolveUserName(Map.of("sub", OPAQUE_SUB), null, null);

    assertNull(resolution.userName());
    assertNull(resolution.source());
  }

  @Test
  void usernameClaimPointedAtSubStillRejectsOpaqueSub() {
    SsoOidcClaimResolution.UserNameResolution resolution =
        SsoOidcClaimResolution.resolveUserName(Map.of("sub", OPAQUE_SUB), "sub", null);

    assertNull(resolution.userName());
    assertNull(resolution.source());
  }

  @Test
  void opaqueSubFallsThroughToUsablePreferredUsername() {
    Map<String, Object> claims = new LinkedHashMap<>();
    claims.put("sub", OPAQUE_SUB);
    claims.put("preferred_username", "oidc-editor");

    SsoOidcClaimResolution.UserNameResolution resolution =
        SsoOidcClaimResolution.resolveUserName(claims, null, null);

    assertEquals("oidc-editor", resolution.userName());
    assertEquals(SsoOidcClaimResolution.SOURCE_PREFERRED_USERNAME, resolution.source());
  }

  @Test
  void userNameShapedSubStillResolvesAsLastResortFallback() {
    SsoOidcClaimResolution.UserNameResolution resolution =
        SsoOidcClaimResolution.resolveUserName(Map.of("sub", "sub-123"), null, null);

    assertEquals("sub-123", resolution.userName());
    assertEquals(SsoOidcClaimResolution.SOURCE_SUB, resolution.source());
  }
}
