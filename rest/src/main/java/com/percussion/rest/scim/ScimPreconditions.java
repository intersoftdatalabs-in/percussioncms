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

import java.util.ArrayList;
import java.util.List;

/**
 * SCIM conditional-request precondition evaluation (#9194, #9486, RFC 7644 section 3.14 / RFC
 * 9110 sections 13.1.1–13.1.2): {@code If-Match} optimistic concurrency for mutations and {@code
 * If-None-Match} conditional GETs.
 */
public final class ScimPreconditions {

  /** Maximum accepted serialized length of an {@code If-None-Match} header, in characters. */
  private static final int MAX_IF_NONE_MATCH_LENGTH = 8192;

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

  /**
   * Evaluate an optional {@code If-None-Match} header for a conditional GET (#9486, RFC 9110
   * section 13.1.2). A match means the client's cached representation is current and the resource
   * should answer {@code 304 Not Modified} with the current ETag and no body.
   *
   * <p>Matching uses the weak comparison function (RFC 9110 section 8.8.3.2): a {@code W/} prefix
   * on either side is ignored and the opaque tags must match character-for-character, so a client
   * echoing a weak form of the current strong ETag still matches. The header accepts a
   * comma-separated list of entity-tags (commas inside quoted opaque tags are ignored) and the
   * wildcard {@code *}, which matches any existing representation. A missing/blank header or a
   * header longer than {@link #MAX_IF_NONE_MATCH_LENGTH} never matches, so the request proceeds
   * normally with {@code 200 OK}.
   *
   * @param ifNoneMatch raw header value, may be {@code null}
   * @param currentEtag the current strong ETag (quoted), as produced by {@link ScimEtag}
   * @return {@code true} when the header matches the current resource version
   */
  public static boolean matchesIfNoneMatch(String ifNoneMatch, String currentEtag) {
    if (ifNoneMatch == null || ifNoneMatch.isBlank()) {
      return false;
    }
    if (ifNoneMatch.length() > MAX_IF_NONE_MATCH_LENGTH) {
      return false;
    }
    for (String candidate : splitEntityTags(ifNoneMatch)) {
      String tag = candidate.trim();
      if (tag.isEmpty()) {
        continue;
      }
      if (tag.equals("*")) {
        return currentEtag != null;
      }
      if (currentEtag != null && weakTag(tag).equals(weakTag(currentEtag))) {
        return true;
      }
    }
    return false;
  }

  /** The opaque tag with any weak {@code W/} prefix removed (RFC 9110 section 8.8.3). */
  private static String weakTag(String tag) {
    return tag.startsWith("W/") ? tag.substring(2) : tag;
  }

  /** Split a comma-separated entity-tag list on commas outside quoted opaque tags. */
  private static List<String> splitEntityTags(String header) {
    List<String> tags = new ArrayList<>();
    StringBuilder current = new StringBuilder();
    boolean quoted = false;
    for (int i = 0; i < header.length(); i++) {
      char c = header.charAt(i);
      if (c == '"') {
        quoted = !quoted;
        current.append(c);
      } else if (c == ',' && !quoted) {
        tags.add(current.toString());
        current.setLength(0);
      } else {
        current.append(c);
      }
    }
    tags.add(current.toString());
    return tags;
  }
}
