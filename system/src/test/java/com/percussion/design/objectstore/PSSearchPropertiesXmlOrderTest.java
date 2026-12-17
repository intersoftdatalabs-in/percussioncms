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

package com.percussion.design.objectstore;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.xml.PSXmlDocumentBuilder;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;

/**
 * Regression for #8348: {@link PSSearchProperties#fromXml} must apply the explicit {@code
 * visibleToGlobalQuery} attribute after {@code enableTransformation} so an independent flag
 * combination round-trips through XML. {@code setEnableTransformation(true)} marks the field
 * visible to the global query, which previously overwrote a serialized {@code
 * visibleToGlobalQuery="no"} whenever transformation was enabled.
 */
public class PSSearchPropertiesXmlOrderTest {

  @Test
  public void fromXml_preservesVisibleFalseWhenTransformationEnabled() throws Exception {
    PSSearchProperties sp = new PSSearchProperties();
    sp.setEnableTransformation(true);
    sp.setVisibleToGlobalQuery(false);
    sp.setTokenizeSearchContent(true);

    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    PSSearchProperties back = new PSSearchProperties();
    back.fromXml(sp.toXml(doc), null, null);

    assertTrue(back.isEnableTransformation());
    assertFalse(back.isVisibleToGlobalQuery());
    assertTrue(back.isTokenizeSearchContent());
    assertEquals(sp, back);
  }

  @Test
  public void fromXml_defaultsVisibleTrueWhenAttributeMissing() throws Exception {
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    org.w3c.dom.Element el = doc.createElement(PSSearchProperties.XML_NODE_NAME);
    el.setAttribute("id", "0");
    el.setAttribute("userSearchable", "yes");
    el.setAttribute("enableTransformation", "yes");

    PSSearchProperties back = new PSSearchProperties();
    back.fromXml(el, null, null);

    assertTrue(back.isEnableTransformation());
    assertTrue(back.isVisibleToGlobalQuery());
  }
}
