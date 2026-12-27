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
package com.percussion.xml;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.apache.commons.lang3.StringUtils;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Test the xml validator class. */
public class PSXmlValidatorTest {

  @TempDir Path tempDir;

  private Path m_xsdFile;
  private Path m_goodFile;
  private Path m_badFile;

  /** */
  public PSXmlValidatorTest() {
    super();
  }

  @Test
  public void testValidation() throws Exception {
    List<Exception> errors = new ArrayList<Exception>();
    assertTrue(
        PSXmlValidator.validateXmlAgainstSchema(
            m_goodFile.toFile(), m_xsdFile.toFile(), errors),
        "valid document should validate: " + errors);
    assertEquals(0, errors.size());
    errors = new ArrayList<Exception>();
    assertFalse(PSXmlValidator.validateXmlAgainstSchema(m_badFile.toFile(), m_xsdFile.toFile(), errors));
    assertEquals(1, errors.size());
  }

  @BeforeEach
  public void setUp() throws Exception {
    Files.createDirectories(tempDir);
    m_xsdFile = tempDir.resolve("testXsd.xsd");
    m_goodFile = tempDir.resolve("good.xml");
    m_badFile = tempDir.resolve("bad.xml");

    String xsdLocation = m_xsdFile.toUri().toString();
    createFile(m_xsdFile, XSD);
    createFile(m_goodFile, StringUtils.replace(GOOD_XML, "@@XSD_PATH@@", xsdLocation));
    createFile(m_badFile, StringUtils.replace(BAD_XML, "@@XSD_PATH@@", xsdLocation));
  }

  /**
   * Utility method to create a file
   *
   * @param file the file to create
   * @param content the file content
   * @throws Exception if the file cannot be written
   */
  private void createFile(Path file, String content) throws Exception {
    Files.writeString(file, content, StandardCharsets.UTF_8);
  }

  private static final String XSD =
      "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\r\n"
          + "<xs:schema xmlns:xs=\"http://www.w3.org/2001/XMLSchema\""
          + " elementFormDefault=\"qualified\">\r\n"
          + "   <xs:element name=\"bar\" type=\"xs:string\"/>\r\n"
          + "   <xs:element name=\"foo\">\r\n"
          + "      <xs:complexType>\r\n"
          + "         <xs:attribute name=\"name\" type=\"xs:string\" use=\"required\"/>\r\n"
          + "      </xs:complexType>\r\n"
          + "   </xs:element>\r\n"
          + "   <xs:element name=\"testXml\">\r\n"
          + "      <xs:complexType>\r\n"
          + "         <xs:sequence>\r\n"
          + "            <xs:element ref=\"foo\"/>\r\n"
          + "            <xs:element ref=\"bar\"/>\r\n"
          + "         </xs:sequence>\r\n"
          + "      </xs:complexType>\r\n"
          + "   </xs:element>\r\n"
          + "</xs:schema>\r\n";

  private static final String GOOD_XML =
      "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\r\n"
          + "<testXml xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\""
          + " xsi:noNamespaceSchemaLocation=\"@@XSD_PATH@@\">\r\n"
          + "   <foo name=\"hello\"/>\r\n"
          + "   <bar>world</bar>\r\n"
          + "</testXml>\r\n";

  private static final String BAD_XML =
      "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\r\n"
          + "<testXml xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\""
          + " xsi:noNamespaceSchemaLocation=\"@@XSD_PATH@@\">\r\n"
          + "   <foo name=\"hello\"/>\r\n"
          + "   <bar>world</bar>\r\n"
          + "   <dog>bad</dog>\r\n"
          + "</testXml>\r\n";
}
