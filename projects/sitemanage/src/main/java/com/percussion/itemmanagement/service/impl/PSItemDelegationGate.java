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
package com.percussion.itemmanagement.service.impl;

/**
 * HTTP status for editor-host delegation (assignee change, #7811 / parent #4532).
 *
 * <p>A blank id is a bad request (400). A caller without assignee or admin
 * assignment on the item is forbidden (403). An item whose current state has
 * no ad-hoc-enabled role has nothing to delegate, which is a conflict (409)
 * so the host can ask for a transition instead of claiming the item was
 * delegated. A name that contains a NUL is rejected before the write (400),
 * matching the client gate.</p>
 */
public final class PSItemDelegationGate {

  public static final int ALLOWED = 200;
  public static final int BAD_REQUEST = 400;
  public static final int FORBIDDEN = 403;
  public static final int NO_DELEGATE_TARGET = 409;

  private PSItemDelegationGate() {}

  /**
   * @param idPresent whether the item id was non-blank
   * @param namesClean whether every requested name was non-blank-safe (no NUL);
   *     an empty request is clean (it clears the delegation)
   * @param mayDelegate whether the caller holds assignee or admin assignment
   * @param adhocEnabled whether the current state has an ad-hoc-enabled role
   * @return {@link #BAD_REQUEST}, {@link #FORBIDDEN},
   *     {@link #NO_DELEGATE_TARGET}, or {@link #ALLOWED}
   */
  public static int httpStatus(
      boolean idPresent, boolean namesClean, boolean mayDelegate, boolean adhocEnabled) {
    if (!idPresent || !namesClean) {
      return BAD_REQUEST;
    }
    if (!mayDelegate) {
      return FORBIDDEN;
    }
    if (!adhocEnabled) {
      return NO_DELEGATE_TARGET;
    }
    return ALLOWED;
  }

  /**
   * True when the value contains a NUL. A blank value is not a NUL.
   */
  public static boolean containsNul(String value) {
    return value != null && value.indexOf('\u0000') >= 0;
  }
}
