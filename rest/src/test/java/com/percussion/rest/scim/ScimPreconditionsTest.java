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

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * SCIM conditional-request preconditions: {@code If-Match} strong comparison (#9194) and {@code
 * If-None-Match} weak comparison / wildcard / comma lists (#9486).
 */
@Tag("UnitTest")
public class ScimPreconditionsTest {

  @Test
  public void ifNoneMatchMatchesStrongWeakListAndWildcard() {
    String etag = "\"abc123\"";
    assertTrue(ScimPreconditions.matchesIfNoneMatch(etag, etag));
    assertTrue(ScimPreconditions.matchesIfNoneMatch("W/" + etag, etag));
    assertTrue(ScimPreconditions.matchesIfNoneMatch(etag, "W/" + etag));
    assertTrue(ScimPreconditions.matchesIfNoneMatch("\"other\", " + etag, etag));
    assertTrue(ScimPreconditions.matchesIfNoneMatch("\"other\",W/" + etag + ",\"third\"", etag));
    assertTrue(ScimPreconditions.matchesIfNoneMatch("*", etag));
  }

  @Test
  public void ifNoneMatchRejectsMismatchBlankAndMissingCurrentEtag() {
    String etag = "\"abc123\"";
    assertFalse(ScimPreconditions.matchesIfNoneMatch(null, etag));
    assertFalse(ScimPreconditions.matchesIfNoneMatch("  ", etag));
    assertFalse(ScimPreconditions.matchesIfNoneMatch("\"other\"", etag));
    assertFalse(ScimPreconditions.matchesIfNoneMatch(etag, null));
    assertFalse(ScimPreconditions.matchesIfNoneMatch("*", null));
    // Weak comparison ignores only the W/ prefix; opaque tags compare exactly.
    assertFalse(ScimPreconditions.matchesIfNoneMatch("\"ABC123\"", etag));
  }

  @Test
  public void ifNoneMatchIgnoresCommasInsideQuotedOpaqueTags() {
    // RFC 9110 etagc allows commas inside a quoted opaque tag.
    assertTrue(ScimPreconditions.matchesIfNoneMatch("\"a,b\"", "\"a,b\""));
    assertFalse(ScimPreconditions.matchesIfNoneMatch("\"a,b\"", "\"a\""));
  }

  @Test
  public void ifNoneMatchOversizedHeaderDoesNotMatch() {
    StringBuilder huge = new StringBuilder();
    for (int i = 0; i < 9000; i++) {
      huge.append(' ');
    }
    huge.append("\"abc123\"");
    assertFalse(ScimPreconditions.matchesIfNoneMatch(huge.toString(), "\"abc123\""));
  }
}
