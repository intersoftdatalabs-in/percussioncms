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
package com.percussion.utils.xml;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import com.percussion.security.xml.PSSecureXMLUtils;
import com.percussion.security.xml.PSXmlSecurityOptions;
import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.SAXParser;
import javax.xml.parsers.SAXParserFactory;
import javax.xml.stream.XMLOutputFactory;
import javax.xml.stream.XMLStreamWriter;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.xml.sax.InputSource;

/**
 * Tests the copier by parsing an external file and comparing the original document with the
 * document created by the sax copier. The external file should be maintained to include all types
 * of elements copied.
 *
 * <p>Note that the comparison method doesn't allow certain elements to be tested so don't add this.
 * The current known list:
 *
 * <ul>
 *   <li>Comments
 * </ul>
 *
 * @author dougrand
 */
public class PSSaxCopierTest {
  /** Test file in the unit resources tree */
  private static final String TEST_FILE_RESOURCE =
      "/com/percussion/utils/xml/SaxCopierInput.xml";

  /**
   * Do the test
   *
   * @throws Exception
   */
  @Test
  public void testCopier() throws Exception {
    PSXmlSecurityOptions options = new PSXmlSecurityOptions(true, true, true, false, true, false);
    DocumentBuilderFactory dbf = PSSecureXMLUtils.getSecuredDocumentBuilderFactory(options);

    // The test classpath includes legacy Saxon 6.5.3, whose SPI SAXParserFactory (AElfred)
    // cannot parse this input. Use the explicit Xerces factory so the test exercises PSSaxCopier
    // deterministically regardless of classpath SPI ordering.
    SAXParserFactory spf =
        PSSecureXMLUtils.getSecuredSaxParserFactory(
            "org.apache.xerces.jaxp.SAXParserFactoryImpl", null, options);
    StringWriter stringWriter = new StringWriter();

    DocumentBuilder db = dbf.newDocumentBuilder();
    SAXParser sp = spf.newSAXParser();

    Document doc;
    try (InputStream in = openResource()) {
      doc = db.parse(new InputSource(in));
    }

    XMLOutputFactory ofact = XMLOutputFactory.newInstance();
    XMLStreamWriter writer = ofact.createXMLStreamWriter(stringWriter);
    PSSaxCopier copier = new PSSaxCopier(writer, new HashMap<String, String>(), true);
    try (InputStream in = openResource()) {
      sp.parse(new InputSource(in), copier);
    }
    writer.close();
    stringWriter.close();

    Document doc2 =
        db.parse(
            new ByteArrayInputStream(
                stringWriter.toString().getBytes(StandardCharsets.UTF_8)));
    String first = PSXmlDocumentBuilder.toString(doc);
    String second = PSXmlDocumentBuilder.toString(doc2);
    assertEquals(first, second);
  }

  private static InputStream openResource() {
    InputStream in = PSSaxCopierTest.class.getResourceAsStream(TEST_FILE_RESOURCE);
    assertNotNull(in, "missing test resource: " + TEST_FILE_RESOURCE);
    return in;
  }


  private static final String ms_tcomments =
      "<!-- a comment --><document>" + "<![CDATA[some cdata characters]]></document>";

  /**
   * Do the test
   *
   * @throws Exception
   */
  @Test
  public void testHelper() throws Exception {
    Map<String, String> renames = new HashMap<String, String>();
    String output = PSSaxHelper.parseWithXMLWriter(ms_tcomments, PSSaxCopier.class, renames, true);
    assertEquals(ms_tcomments, output);
  }
}
