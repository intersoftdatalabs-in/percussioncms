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

import java.util.List;

/**
 * Self-service adaptor for SSO account links (#8981). Every method acts only on the
 * signed-in user's own links; there is no cross-user surface. Creating a link is never done
 * through this adaptor — links come from validated IdP handshakes (authenticated-session
 * linking flow or verified-email SSO sign-in).
 */
public interface ISsoAccountLinkAdaptor {

  /** Links held by the signed-in user, provider-sorted. Never {@code null}. */
  List<SsoLinkedIdentity> listMyLinks();

  /**
   * Remove one of the signed-in user's own links.
   *
   * <p>When the signed-in user has an enrolled MFA factor without a recent verification, throws
   * {@code PSStepUpRequiredException}; the REST resource maps it to HTTP 428 ({@code
   * STEP_UP_REQUIRED}) so the UI can prompt inline and retry. Unenrolled users unlink immediately.
   *
   * @param providerId provider id of the link
   * @param subject IdP subject of the link
   * @return {@code true} when a link was removed
   */
  boolean unlinkMyLink(String providerId, String subject);
}
