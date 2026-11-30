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

package com.percussion.packages.manifest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.packages.manifest.PSComponentPackageManifest.SlotAssociation;
import com.percussion.packages.manifest.PSComponentPackageManifest.SlotRef;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;

/**
 * Equals/hashCode contract coverage for {@link SlotRef} (issue #7424).
 *
 * <p>The {@code equals} body was restructured into field-group helpers to lower cognitive
 * complexity; these tests pin the no-behavior-change contract across every compared field.
 */
class PSComponentPackageManifestSlotRefEqualsTest {

  @Test
  void equals_identityAndNullAndOtherType() {
    SlotRef ref = fullyPopulatedSlotRef();
    assertTrue(ref.equals(ref));
    assertFalse(ref.equals(null));
    assertFalse(ref.equals("not-a-slot-ref"));
  }

  @Test
  void equals_fullyPopulatedInstances_areEqualWithSameHashCode() {
    SlotRef left = fullyPopulatedSlotRef();
    SlotRef right = fullyPopulatedSlotRef();
    assertEquals(left, right);
    assertEquals(right, left);
    assertEquals(left.hashCode(), right.hashCode());
  }

  @Test
  void equals_defaults_areEqual() {
    assertEquals(new SlotRef(), new SlotRef());
    assertEquals(new SlotRef().hashCode(), new SlotRef().hashCode());
  }

  @Test
  void equals_eachFieldDifference_breaksEquality() {
    assertFieldBreaksEquality(r -> r.setName("other"));
    assertFieldBreaksEquality(r -> r.setAllowedContentTypes(List.of("otherType")));
    assertFieldBreaksEquality(r -> r.setLayout(Map.of("orientation", "horizontal")));
    assertFieldBreaksEquality(r -> r.setStyles(Map.of("theme", "dark")));
    assertFieldBreaksEquality(r -> r.setLabel("other label"));
    assertFieldBreaksEquality(r -> r.setDescription("other description"));
    assertFieldBreaksEquality(r -> r.setGuid("0-5-999"));
    assertFieldBreaksEquality(r -> r.setFinderName("otherFinder"));
    assertFieldBreaksEquality(r -> r.setFinderArguments("other-args"));
    assertFieldBreaksEquality(r -> r.setRelationshipName("otherRelationship"));
    assertFieldBreaksEquality(r -> r.setSlotType(Integer.valueOf(7)));
    assertFieldBreaksEquality(r -> r.setSystemSlot(Boolean.TRUE));
    assertFieldBreaksEquality(r -> r.setVersion(Integer.valueOf(9)));
  }

  @Test
  void equals_associationDifference_breaksEquality() {
    SlotRef left = fullyPopulatedSlotRef();
    SlotRef right = fullyPopulatedSlotRef();
    SlotAssociation extra = new SlotAssociation();
    extra.setSlotId(1);
    extra.setTemplateId(2);
    extra.setContentTypeId(3);
    right.setAssociations(List.of(extra));
    assertNotEquals(left, right);
  }

  private static void assertFieldBreaksEquality(Consumer<SlotRef> mutate) {
    SlotRef left = fullyPopulatedSlotRef();
    SlotRef right = fullyPopulatedSlotRef();
    mutate.accept(right);
    assertNotEquals(left, right, "mutated field must break SlotRef equality");
    assertNotEquals(right, left, "SlotRef inequality must be symmetric");
  }

  private static SlotRef fullyPopulatedSlotRef() {
    SlotRef ref = new SlotRef();
    ref.setName("navSlot");
    ref.setAllowedContentTypes(List.of("percPage", "percImage"));
    ref.setLayout(new LinkedHashMap<>(Map.of("orientation", "vertical")));
    ref.setStyles(new LinkedHashMap<>(Map.of("theme", "light")));
    ref.setLabel("Nav Image");
    ref.setDescription("Legacy nav slot");
    ref.setGuid("0-5-513");
    ref.setFinderName("Java/global/percussion/slotcontentfinder/sys_RelationshipContentFinder");
    ref.setFinderArguments("finder-args");
    ref.setRelationshipName("ActiveAssembly");
    ref.setSlotType(Integer.valueOf(0));
    ref.setSystemSlot(Boolean.FALSE);
    ref.setVersion(Integer.valueOf(2));
    SlotAssociation association = new SlotAssociation();
    association.setSlotId(513);
    association.setTemplateId(514);
    association.setContentTypeId(515);
    ref.setAssociations(List.of(association));
    return ref;
  }
}
