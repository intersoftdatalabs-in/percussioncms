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

package com.percussion.rest.scim;

/**
 * {@code If-Match} optimistic-concurrency precondition evaluation for SCIM mutations (#9194,
 * RFC 7644 section 3.14 / RFC 9110 section 13.1.1).
 */
public final class ScimPreconditions {

  private ScimPreconditions() {}

  /**
   * Enforce an optional {@code If-Match} header against the current resource version.
   *
   * <p>A missing/blank header means the client opted out of optimistic concurrency and the
   * mutation proceeds unconditionally. When the header is present, one of its comma-separated
   * entity-tags must equal {@code currentEtag} (strong comparison) or be {@code *}.
   *
   * @param ifMatch raw header value, may be {@code null}
   * @param currentEtag the current strong ETag (quoted), as produced by {@link ScimEtag}
   * @throws ScimException 412 when the header is present and no tag matches
   */
  public static void checkIfMatch(String ifMatch, String currentEtag) {
    if (ifMatch == null || ifMatch.isBlank()) {
      return;
    }
    for (String candidate : ifMatch.split(",")) {
      String tag = candidate.trim();
      if (tag.isEmpty()) {
        continue;
      }
      if (tag.equals("*") || (currentEtag != null && tag.equals(currentEtag))) {
        return;
      }
    }
    throw ScimException.preconditionFailed(
        "If-Match header does not match the current resource version");
  }
}
