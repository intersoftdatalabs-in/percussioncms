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

package com.percussion.rest.sso;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Value equality for {@link ClaimRoleMapping} (#9444): registry reads construct fresh instances,
 * so the sitemanage scheduled-refresh snapshot guard (which compares stored providers whose
 * mapping lists compare element-wise) needs field-value equality, not identity.
 */
@Tag("UnitTest")
public class ClaimRoleMappingTest {

  @Test
  void equalWhenAllFieldsMatchIncludingNullExternalValue() {
    ClaimRoleMapping a = new ClaimRoleMapping("groups", "cms-editors", "Editor");
    ClaimRoleMapping b = new ClaimRoleMapping("groups", "cms-editors", "Editor");
    assertTrue(a.equals(b));
    assertTrue(b.equals(a));
    assertEquals(a.hashCode(), b.hashCode());

    ClaimRoleMapping anyValueA = new ClaimRoleMapping("groups", null, "Editor");
    ClaimRoleMapping anyValueB = new ClaimRoleMapping("groups", null, "Editor");
    assertEquals(anyValueA, anyValueB);
    assertEquals(anyValueA.hashCode(), anyValueB.hashCode());
  }

  @Test
  void notEqualWhenAnyFieldDiffersOrOtherType() {
    ClaimRoleMapping base = new ClaimRoleMapping("groups", "cms-editors", "Editor");
    assertNotEquals(base, new ClaimRoleMapping("roles", "cms-editors", "Editor"));
    assertNotEquals(base, new ClaimRoleMapping("groups", null, "Editor"));
    assertNotEquals(base, new ClaimRoleMapping("groups", "cms-viewers", "Editor"));
    assertNotEquals(base, new ClaimRoleMapping("groups", "cms-editors", "Viewer"));
    assertFalse(base.equals(null));
    assertFalse(base.equals("groups=cms-editors->Editor"));
  }

  @Test
  void listsCompareByValueAcrossFreshInstances() {
    // Mirrors the StoredIdp record snapshot comparison: two registry parses must compare equal.
    List<ClaimRoleMapping> first =
        List.of(
            new ClaimRoleMapping("groups", "cms-editors", "Editor"),
            new ClaimRoleMapping("groups", null, "Viewer"));
    List<ClaimRoleMapping> second =
        List.of(
            new ClaimRoleMapping("groups", "cms-editors", "Editor"),
            new ClaimRoleMapping("groups", null, "Viewer"));
    assertEquals(first, second);
    assertEquals(first.hashCode(), second.hashCode());
  }

  @Test
  void settersFeedValueEquality() {
    ClaimRoleMapping mapping = new ClaimRoleMapping();
    mapping.setSourceClaim("groups");
    mapping.setExternalValue("cms-editors");
    mapping.setRoleName("Editor");
    assertEquals(new ClaimRoleMapping("groups", "cms-editors", "Editor"), mapping);
  }
}
