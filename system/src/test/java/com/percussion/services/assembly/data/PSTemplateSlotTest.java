/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
package com.percussion.services.assembly.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSTemplateSlot;
import com.percussion.services.assembly.PSAssemblyServiceLocator;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.types.PSPair;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Disabled;
import org.junit.jupiter.api.Test;

/**
 * Unit tests for the template slot data object.
 *
 * <p>XML serialization, finder argument and slot association behavior are verified hermetically.
 * Tests that require a live Rhythmyx assembly repository are documented as external-only.
 *
 * @author dougrand
 */
public class PSTemplateSlotTest {

  /** Test slot name */
  private static final String USER_SLOT_1 = "user_slot_1";

  public PSTemplateSlotTest() {
    super();
  }

  /**
   * Test to and from xml methods for round trip accuracy
   *
   * @throws Exception
   */
  @Test
  public void testSerialization() throws Exception {
    PSTemplateSlot slot = new PSTemplateSlot();
    slot.setFinderName("test1");
    slot.setDescription("My test slot");
    slot.setSystemSlot(true);
    slot.setGUID(new PSGuid(PSTypeEnum.SLOT, 123));
    slot.setName(USER_SLOT_1);
    slot.setLabel(USER_SLOT_1);
    String xml = slot.toXML();
    PSTemplateSlot copy = new PSTemplateSlot();
    copy.fromXML(xml);
    assertEquals(slot, copy);
  }

  /**
   * @throws Exception
   */
  @Test
  public void testSerializationWithParams() throws Exception {
    PSTemplateSlot slot = new PSTemplateSlot();
    setupSlot(slot);
    slot.setGUID(new PSGuid(PSTypeEnum.SLOT, 123));
    String xml = slot.toXML();
    PSTemplateSlot copy = new PSTemplateSlot();
    copy.fromXML(xml);
    assertEquals(slot, copy);
  }

  /**
   * @param slot
   */
  private void setupSlot(IPSTemplateSlot slot) {
    slot.setFinderName("test1");
    slot.setDescription("My test slot");
    slot.setSystemSlot(true);
    slot.setName(USER_SLOT_1);
    slot.setLabel(USER_SLOT_1);
    Map<String, String> args = new HashMap<String, String>();
    args.put("a", "one");
    args.put("b", "two");
    slot.setFinderArguments(args);
    Collection<PSPair<IPSGuid, IPSGuid>> slotAssociations =
        new ArrayList<PSPair<IPSGuid, IPSGuid>>();
    slotAssociations.add(
        new PSPair(new PSGuid(PSTypeEnum.NODEDEF, 1000), new PSGuid(PSTypeEnum.TEMPLATE, 1001)));
    slotAssociations.add(
        new PSPair(new PSGuid(PSTypeEnum.NODEDEF, 1002), new PSGuid(PSTypeEnum.TEMPLATE, 1003)));
    slot.setSlotAssociations(slotAssociations);
  }

  private static PSPair<IPSGuid, IPSGuid> association(long contentTypeId, long templateId) {
    return new PSPair<>(
        new PSGuid(PSTypeEnum.NODEDEF, contentTypeId), new PSGuid(PSTypeEnum.TEMPLATE, templateId));
  }

  private static void assertAssociations(
      Collection<PSPair<IPSGuid, IPSGuid>> actual,
      IPSGuid expectedContentType,
      IPSGuid expectedTemplate) {
    assertEquals(1, actual.size());
    PSPair<IPSGuid, IPSGuid> pair = actual.iterator().next();
    assertEquals(expectedContentType, pair.getFirst());
    assertEquals(expectedTemplate, pair.getSecond());
  }

  /**
   * Persisted CRUD (cached vs non-cached instance identity) needs a live assembly repository.
   *
   * @throws Exception
   */
  @Test
  @Disabled(
      "External-only: requires a live Rhythmyx assembly repository/service context for"
          + " persisted slot CRUD and cache-identity assertions; cannot run hermetically in the"
          + " perc-system suite")
  public void testCRUD() throws Exception {
    IPSAssemblyService assembly = PSAssemblyServiceLocator.getAssemblyService();
    IPSTemplateSlot slot = assembly.createSlot();
    setupSlot(slot);
    assembly.saveSlot(slot);

    // load non-cached slot instances
    slot = assembly.loadSlotModifiable(slot.getGUID());
    IPSTemplateSlot nonCachedSlot = assembly.loadSlotModifiable(slot.getGUID());
    assertTrue(slot != nonCachedSlot);

    // load cached slot instances
    slot = assembly.loadSlot(slot.getGUID());
    IPSTemplateSlot cachedSlot = assembly.loadSlot(slot.getGUID());
    assertTrue(slot == cachedSlot);
    cachedSlot = assembly.findSlot(slot.getGUID());
    assertTrue(slot == cachedSlot);

    IPSTemplateSlot second = assembly.loadSlotModifiable(slot.getGUID());
    assertEquals(slot, second);
    assertEquals(slot.hashCode(), second.hashCode());
    Map<String, String> args = slot.getFinderArguments();
    args.put("c", "three");
    second.setFinderArguments(args);
    assertNotSame(slot, second);
    assembly.saveSlot(second);
    slot = assembly.findSlotByName(USER_SLOT_1);
    args = slot.getFinderArguments();
    args.remove("a");
    second.setFinderArguments(args);
    assembly.saveSlot(slot);

    slot = assembly.findSlot(slot.getGUID());
    assertNotNull(slot);

    assembly.deleteSlot(slot.getGUID());

    slot = assembly.findSlot(slot.getGUID());
    assertNull(slot);
  }

  /**
   * Loading an existing seeded slot requires a live repository.
   *
   * @throws Exception
   */
  @Test
  @Disabled(
      "External-only: requires a live Rhythmyx assembly repository containing the seeded"
          + " 'rffAutoIndex' slot; cannot run hermetically in the perc-system suite")
  public void testLoadExisting() throws Exception {
    IPSAssemblyService assembly = PSAssemblyServiceLocator.getAssemblyService();
    IPSTemplateSlot slot = assembly.findSlotByName("rffAutoIndex");
    String xml = slot.toXML();
    IPSTemplateSlot compare = assembly.createSlot();
    compare.fromXML(xml);
    assertEquals(slot, compare);
  }

  /**
   * Finder argument mutation is tested directly on the data object without service persistence.
   */
  @Test
  public void testFindArgumentChanges() {
    PSTemplateSlot slot = new PSTemplateSlot();
    setupSlot(slot);
    assertEquals(2, slot.getFinderArguments().size());
    assertEquals("one", slot.getFinderArguments().get("a"));
    assertEquals("two", slot.getFinderArguments().get("b"));

    // add a new finder argument
    slot.addFinderArgument("f1", "f1_value");
    Map<String, String> args = slot.getFinderArguments();
    assertEquals(3, args.size());
    assertEquals("f1_value", args.get("f1"));

    // remove the added finder argument
    slot.removeFinderArgument("f1");
    assertEquals(2, slot.getFinderArguments().size());
    assertFalse(slot.getFinderArguments().containsKey("f1"));

    // replace the finder arguments
    slot.removeFinderArgument("a");
    slot.removeFinderArgument("b");
    slot.addFinderArgument("a", "a new value");
    slot.addFinderArgument("b", "b new value");
    assertEquals(2, slot.getFinderArguments().size());
    assertEquals("a new value", slot.getFinderArguments().get("a"));
    assertEquals("b new value", slot.getFinderArguments().get("b"));

    // empty the finder arguments
    slot.removeFinderArgument("a");
    slot.removeFinderArgument("b");
    assertEquals(0, slot.getFinderArguments().size());

    // setFinderArguments replaces the complete map, null clears it
    Map<String, String> replacement = new HashMap<>();
    replacement.put("a", "a_value");
    replacement.put("b", "b_value");
    slot.setFinderArguments(replacement);
    assertEquals(2, slot.getFinderArguments().size());
    assertEquals("a_value", slot.getFinderArguments().get("a"));
    assertEquals("b_value", slot.getFinderArguments().get("b"));

    slot.setFinderArguments(null);
    assertEquals(0, slot.getFinderArguments().size());

    // validation: blank names rejected, blank values ignored
    assertThrows(IllegalArgumentException.class, () -> slot.addFinderArgument(" ", "value"));
    assertThrows(IllegalArgumentException.class, () -> slot.removeFinderArgument(null));
    slot.addFinderArgument("blankValue", " ");
    assertFalse(slot.getFinderArguments().containsKey("blankValue"));
  }

  /**
   * Slot association mutation is tested directly on the data object without service persistence.
   */
  @Test
  public void testAssociationChanges() {
    PSTemplateSlot slot = new PSTemplateSlot();
    slot.setGUID(new PSGuid(PSTypeEnum.SLOT, 123));

    // Read the existing associations and re-add them
    Collection<PSPair<IPSGuid, IPSGuid>> slotAssociations = new ArrayList<>();
    slotAssociations.add(association(1000, 1001));
    slotAssociations.add(association(1002, 1003));
    slot.setSlotAssociations(slotAssociations);
    assertEquals(2, slot.getSlotAssociations().size());
    assertTrue(slot.getSlotAssociations().contains(association(1000, 1001)));
    assertTrue(slot.getSlotAssociations().contains(association(1002, 1003)));

    // Now do the same with a disjoint set
    slot.setSlotAssociations(List.of(association(1002, 1003)));
    assertAssociations(
        slot.getSlotAssociations(),
        new PSGuid(PSTypeEnum.NODEDEF, 1002),
        new PSGuid(PSTypeEnum.TEMPLATE, 1003));

    // Empty set clears all associations
    slot.setSlotAssociations(new ArrayList<>());
    assertEquals(0, slot.getSlotAssociations().size());

    // Null associations are rejected
    assertThrows(NullPointerException.class, () -> slot.setSlotAssociations(null));
  }
}
