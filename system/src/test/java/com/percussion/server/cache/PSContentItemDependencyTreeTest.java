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

package com.percussion.server.cache;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.design.objectstore.PSRelationship;
import com.percussion.design.objectstore.PSRelationshipConfig;
import com.percussion.design.objectstore.PSRelationshipSet;
import com.percussion.design.objectstore.PSRelationshipTest;
import com.percussion.xml.PSXmlDocumentBuilder;
import com.percussion.xml.PSXmlTreeWalker;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

/** Unit test for the {@link PSContentItemDependencyTree} class. */
@Tag("UnitTest")
public class PSContentItemDependencyTreeTest {
  public PSContentItemDependencyTreeTest() {}

  /**
   * Test all public interfaces including the constructor. Loads the relationship fixture from the
   * test classpath (hermetic) and compares dependent-item results as sets because {@link
   * PSContentItemDependencyTree}'s internal collections are unordered.
   *
   * @throws Exception if any errors occur.
   */
  @Test
  public void testPublicInterface() throws Exception {
    PSRelationshipSet relationships = new PSRelationshipSet();

    PSRelationshipConfig config =
        PSRelationshipTest.getConfigs()
            .getConfigByNameOrCategory(PSRelationshipConfig.TYPE_ACTIVE_ASSEMBLY);
    assertNotNull(config);

    int firstFlags =
        PSXmlTreeWalker.GET_NEXT_ALLOW_CHILDREN | PSXmlTreeWalker.GET_NEXT_RESET_CURRENT;
    int nextFlags =
        PSXmlTreeWalker.GET_NEXT_ALLOW_SIBLINGS | PSXmlTreeWalker.GET_NEXT_RESET_CURRENT;

    try (InputStream is = PSContentItemDependencyTreeTest.class.getResourceAsStream(RESOURCE_PATH + "relatedcontentitemset.xml")) {
      assertNotNull(is, "Missing test resource " + RESOURCE_PATH + "relatedcontentitemset.xml");
      Document doc = PSXmlDocumentBuilder.createXmlDocument(is, false);
      Element sourceNode = doc.getDocumentElement();
      assertNotNull(sourceNode);

      PSXmlTreeWalker tree = new PSXmlTreeWalker(sourceNode);
      Element node = tree.getNextElement(PSRelationship.XML_NODE_NAME, firstFlags);
      while (node != null) {
        PSRelationship relationship =
            new PSRelationship((Element) tree.getCurrent(), null, null, config);
        relationships.add(relationship);
        node = tree.getNextElement(PSRelationship.XML_NODE_NAME, nextFlags);
      }
    }

    PSContentItemDependencyTree item = new PSContentItemDependencyTree(relationships);

    String treeString = item.toString();
    assertTrue(treeString.startsWith("Dependencies("), treeString);
    for (String descriptor : TREE_DESCRIPTORS) {
      assertTrue(treeString.contains(descriptor), "Missing " + descriptor + " in " + treeString);
    }

    assertResult(item.getDependentItems(1, 1, -1), "7:1", "3:1");
    assertResult(item.getDependentItems(7, 1, -1), "1:1", "3:1");
    assertResult(item.getDependentItems(6, 1, -1), "7:1", "1:1", "3:1");
    assertResult(item.getDependentItems(5, 1, -1), "7:1", "2:1", "4:1", "1:1", "3:1");
    assertResult(item.getDependentItems(-1, -1, 100), "7:1", "2:1", "4:1", "1:1", "3:1");

    assertResult(item.updateDependency(1, 4, 2, 5, 100, new HashMap()), "7:1", "2:1", "1:1", "3:1");
    assertResult(
        item.getDependentItems(5, 1, -1), "7:1", "2:1", "1:1", "4:2", "3:1");

    assertResult(
        item.updateDependency(1, 4, 2, 5, 100, new HashMap()), "7:1", "2:1", "1:1", "3:1");

    assertResult(item.addDependency(8, 2, 1, 8, 100, new HashMap()), "7:1", "1:1", "3:1");
    assertResult(item.getDependentItems(8, 1, -1), "7:1", "2:1", "1:1", "3:1");
    assertResult(item.removeDependency(8, new HashMap()), "7:1", "2:1", "1:1", "3:1");
    assertResult(item.getDependentItems(8, 1, -1));
  }

  /** Asserts the returned dependent-item pairs match the expected id:revision set. */
  private static void assertResult(List<String[]> actual, String... expected) {
    List<String> actualItems = new ArrayList<>();
    for (String[] pair : actual) {
      assertNotNull(pair);
      actualItems.add(pair[0] + ":" + pair[1]);
    }
    Collections.sort(actualItems);
    List<String> expectedItems = new ArrayList<>(Arrays.asList(expected));
    Collections.sort(expectedItems);
    assertEquals(expectedItems, actualItems);
  }

  /** Defines the classpath-relative location of the fixture used by this unit test. */
  private static final String RESOURCE_PATH = "/com/percussion/server/cache/";

  /** Expected dependency descriptors in the current PSItemDependency#toString format. */
  private static final String[] TREE_DESCRIPTORS = {
    "key= 5 value= dependency=(#1:(4,1)<-5[100]), )",
    "key= 4 value= dependency=(#2:(2,1)<-4[100]), )",
    "key= 2 value= dependency=(#3:(1,1)<-2[100]), )",
    "key= 6 value= dependency=(#4:(3,1)<-6[100]), )",
    "key= 3 value= dependency=(#5:(1,1)<-3[100]), )",
    "key= 7 value= dependency=(#6:(3,1)<-7[100]), )",
    "key= 1 value= dependency=(#7:(7,1)<-1[100]), )"
  };
}
