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

package test.percussion.pso.relationshipbuilder.exit;

import static org.custommonkey.xmlunit.XMLAssert.*;

import com.percussion.error.PSException;
import com.percussion.pso.relationshipbuilder.IPSRelationshipBuilder;
import com.percussion.pso.relationshipbuilder.exit.PSExtensionHelper;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.system.utils.IPSHtmlParameters;
import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.InputStream;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.custommonkey.xmlunit.XMLUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

public class PSExtensionHelperTest {

  private Set<Integer> m_output;

  // JUnit 5 setup
  // ...existing code...
  @BeforeEach
  public void setUp() throws Exception {
    m_output = new HashSet<Integer>();
    XMLUnit.setControlParser("org.apache.xerces.jaxp.DocumentBuilderFactoryImpl");
    XMLUnit.setTestParser("org.apache.xerces.jaxp.DocumentBuilderFactoryImpl");
    XMLUnit.setSAXParserFactory("org.apache.xerces.jaxp.SAXParserFactoryImpl");
    XMLUnit.setTransformerFactory(
        "com.sun.org.apache.xalan.internal.xsltc.trax.TransformerFactoryImpl");
    XMLUnit.setIgnoreWhitespace(true);
  }

  @Test
  public void testConvertRejectsNullOutput() {
    boolean threw = false;
    try {
      PSExtensionHelper.convert(null, null);
    } catch (IllegalArgumentException e) {
      threw = true;
    }
    assertTrue(threw);
  }

  @Test
  public void testConvertHandlesNullInput() {
    Collection<Object> invalids = PSExtensionHelper.convert(null, m_output);
    assertNotNull(invalids);
    assertEquals(0, invalids.size());
  }

  @Test
  public void testConvertHandlesAllNullsInInput() {
    Object[] input = new Object[] {null, null};
    Collection<Object> invalids = PSExtensionHelper.convert(input, m_output);
    assertNotNull(invalids);
    assertEquals(2, invalids.size());
  }

  @Test
  public void testConvertHandlesNullsInInput() {
    Object[] input = new Object[] {"700", null, 301};
    Collection<Object> invalids = PSExtensionHelper.convert(input, m_output);
    assertNotNull(invalids);
    assertEquals(1, invalids.size());
    assertEquals(2, m_output.size());
  }

  @Test
  public void testConvertHandlesEmptysInInput() {
    Object[] input = new Object[] {"700", "", 301};
    Collection<Object> invalids = PSExtensionHelper.convert(input, m_output);
    assertNotNull(invalids);
    assertEquals(1, invalids.size());
    assertEquals(2, m_output.size());
  }

  @Test
  public void testConvertSingleEmptyString() {
    Object[] input = new Object[] {""};
    Collection<Object> invalids = PSExtensionHelper.convert(input, m_output);
    assertNotNull(invalids);
    assertEquals(1, invalids.size());
    assertEquals(0, m_output.size());
    if (invalids.size() == 1 && invalids.contains("")) {

    } else {
      fail();
    }
  }

  /**
   * Loads a fixture document from the test classpath (src/test/resources), which is portable
   * across working directories and operating systems — unlike the former cwd-relative {@code
   * src/test/...} file path, which did not exist relative to the module basedir.
   */
  private Document loadFixture(String fileName) throws Exception {
    String resource =
        "/test/percussion/pso/relationshipbuilder/exit/" + fileName;
    try (InputStream stream = PSExtensionHelperTest.class.getResourceAsStream(resource)) {
      org.junit.jupiter.api.Assertions.assertNotNull(stream, "missing test fixture " + resource);
      return PSXmlDocumentBuilder.createXmlDocument(stream, false);
    }
  }

  /** Returns the values of display entries marked {@code selected="yes"} in the document. */
  private Set<String> selectedValues(Document doc) {
    Set<String> selected = new HashSet<String>();
    NodeList entries = doc.getElementsByTagName("DisplayEntry");
    for (int i = 0; i < entries.getLength(); i++) {
      Element entry = (Element) entries.item(i);
      if ("yes".equals(entry.getAttribute("selected"))) {
        NodeList values = entry.getElementsByTagName("Value");
        if (values.getLength() > 0) {
          selected.add(values.item(0).getTextContent().trim());
        }
      }
    }
    return selected;
  }

  @Test
  public void testUpdateDisplayChoicesSelectAll() throws Exception {
    Map<String, String> params = new HashMap<String, String>();
    params.put(PSExtensionHelper.IDS_FIELD_NAME, "tree");
    params.put(IPSHtmlParameters.SYS_CONTENTID, "100");
    IPSRelationshipBuilder builder =
        new IPSRelationshipBuilder() {
          public Collection<Integer> retrieve(int sourceId)
              throws PSAssemblyException, PSException {
            return null;
          }

          public void synchronize(int sourceId, Set<Integer> targetIds)
              throws PSAssemblyException, PSException {}

          public void addRelationships(Collection<Integer> ids)
              throws PSAssemblyException, PSException {}
        };
    PSExtensionHelper helper = new PSExtensionHelper(builder, params, null);
    Document actual = loadFixture("BeforeCe.xml");
    Document expected = loadFixture("ExpectedSelectAllCe.xml");
    helper.updateDisplayChoices(actual, true);
    assertEquals(selectedValues(expected), selectedValues(actual));
    assertEquals(new HashSet<String>(Arrays.asList("307", "309", "318")), selectedValues(actual));
  }

  @Test
  public void testUpdateDisplayChoices() throws Exception {
    Map<String, String> params = new HashMap<String, String>();
    params.put(PSExtensionHelper.IDS_FIELD_NAME, "tree");
    params.put(IPSHtmlParameters.SYS_CONTENTID, "100");

    IPSRelationshipBuilder stub =
        new IPSRelationshipBuilder() {

          public Collection<Integer> retrieve(int sourceId)
              throws PSAssemblyException, PSException {
            if (sourceId != 100) throw new IllegalStateException("Content id is wrong");
            return Arrays.asList(307, 318);
          }

          public void synchronize(int sourceId, Set<Integer> targetIds)
              throws PSAssemblyException, PSException {
            throw new IllegalStateException("Should not be called");
          }

          public void addRelationships(Collection<Integer> ids)
              throws PSAssemblyException, PSException {}
        };

    PSExtensionHelper helper = new PSExtensionHelper(stub, params, null);
    Document actual = loadFixture("BeforeCe.xml");
    Document expected = loadFixture("ExpectedCe.xml");
    helper.updateDisplayChoices(actual, false);

    assertEquals(selectedValues(expected), selectedValues(actual));
    // Only the ids returned by the builder (307, 318) are selected; 309 is not.
    assertEquals(new HashSet<String>(Arrays.asList("307", "318")), selectedValues(actual));

  }
}
