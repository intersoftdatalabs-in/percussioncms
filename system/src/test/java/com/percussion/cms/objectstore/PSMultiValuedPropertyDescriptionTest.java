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
package com.percussion.cms.objectstore;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.xml.PSXmlDocumentBuilder;
import java.util.Iterator;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;

/**
 * A multi-valued property's description is persisted on its contained rows ({@link
 * PSMultiValuedProperty} class doc: "stored in exactly 1 of the rows"), because {@code
 * toXml}/{@code toDbXml} delegate to those rows. Setting the description only on the wrapper
 * silently lost it on save/reload (#9409 erlang-fix round 2); these tests pin the XML
 * round-trip that the database save/load path goes through.
 */
public class PSMultiValuedPropertyDescriptionTest {

  private static PSDFMultiProperty findProperty(PSDisplayFormat format, String name) {
    Iterator<PSDFMultiProperty> props = format.getProperties();
    while (props.hasNext()) {
      PSDFMultiProperty prop = props.next();
      if (prop != null && name.equalsIgnoreCase(prop.getName())) {
        return prop;
      }
    }
    return null;
  }

  private static PSDisplayFormat roundTrip(PSDisplayFormat format) throws Exception {
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    return new PSDisplayFormat(format.toXml(doc));
  }

  @Test
  public void wrapperDescriptionSurvivesXmlRoundTripSingleValued() throws Exception {
    PSDisplayFormat format = new PSDisplayFormat();
    format.setProperty("customKey", "customValue");
    findProperty(format, "customKey").setDescription("about customKey");

    PSDisplayFormat reloaded = roundTrip(format);

    assertEquals("customValue", reloaded.getPropertyValue("customKey"));
    assertEquals("about customKey", findProperty(reloaded, "customKey").getDescription());
  }

  @Test
  public void wrapperDescriptionSurvivesXmlRoundTripMultiValued() throws Exception {
    PSDisplayFormat format = new PSDisplayFormat();
    format.setProperty("multiKey", "alpha");
    format.setProperty("multiKey", "beta", true);
    findProperty(format, "multiKey").setDescription("about multiKey");

    PSDisplayFormat reloaded = roundTrip(format);

    PSDFMultiProperty multi = findProperty(reloaded, "multiKey");
    assertEquals("about multiKey", multi.getDescription());
    assertTrue(multi.contains("alpha"));
    assertTrue(multi.contains("beta"));
  }

  @Test
  public void descriptionSetBeforeAddingValueReachesTheRow() throws Exception {
    PSDFMultiProperty prop = new PSDFMultiProperty("earlyKey");
    prop.setDescription("early description");
    prop.add("v1");

    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    PSDFMultiProperty restored = new PSDFMultiProperty(prop.toXml(doc));

    assertEquals("early description", restored.getDescription());
    assertTrue(restored.contains("v1"));
  }

  @Test
  public void clearingWrapperDescriptionClearsRows() throws Exception {
    PSDisplayFormat format = new PSDisplayFormat();
    format.setProperty("customKey", "customValue");
    PSDFMultiProperty prop = findProperty(format, "customKey");
    prop.setDescription("about customKey");
    prop.setDescription(null);

    PSDisplayFormat reloaded = roundTrip(format);

    assertEquals("customValue", reloaded.getPropertyValue("customKey"));
    assertEquals("", findProperty(reloaded, "customKey").getDescription());
  }
}
