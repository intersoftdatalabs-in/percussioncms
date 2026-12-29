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
package com.percussion.data;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.w3c.dom.Document;

/**
 * Test class used to test methods in {@code PSStylesheetCleanupFilter}.
 *
 * <p>Adjudicated under #9372 (parent #4530, batch 3). The original test called {@code
 * PSStylesheetCleanupFilter.getInstance()}, which resolves {@code
 * rxconfig/Server/stylesheetCleanupFilter.xml} under {@code PSServer.getRxDir()} and fails in a
 * standalone Surefire run with no installed CMS root. The restored test writes the same filter XML
 * to a temporary file, initializes the singleton through the public {@code getInstance(File)}
 * overload, and reloads the same rules per test through the package-protected {@code fromXml}
 * hook so results are independent of singleton initialization order.
 */
public class PSStylesheetCleanupFilterTest {

  @TempDir static Path tempDir;

  private static PSStylesheetCleanupFilter m_filter;

  @BeforeAll
  public static void initFilter() throws Exception {
    Path filterFile = tempDir.resolve("stylesheetCleanupFilter.xml");
    Files.writeString(filterFile, FILTER_XML, StandardCharsets.UTF_8);
    m_filter = PSStylesheetCleanupFilter.getInstance(filterFile.toFile());
  }

  @BeforeEach
  public void loadRules() throws Exception {
    try (ByteArrayInputStream bis =
        new ByteArrayInputStream(FILTER_XML.getBytes(StandardCharsets.UTF_8))) {
      Document doc = PSXmlDocumentBuilder.createXmlDocument(bis, false);
      m_filter.fromXml(doc.getDocumentElement());
    }
  }

  @Test
  public void testIsNSDeclarationAllowed() {
    assertFalse(m_filter.isNSDeclarationAllowed("jsp", "http://java.sun.com/jsp"));
    assertTrue(m_filter.isNSDeclarationAllowed("", "http://www.w3.org/1999/xhtml"));
    assertFalse(m_filter.isNSDeclarationAllowed("", "http://www.w3.org/1999/foo"));
  }

  @Test
  public void testIsNSAttributeAllowed() {
    assertTrue(m_filter.isNSAttributeAllowed("", "foo"));
    assertTrue(m_filter.isNSAttributeAllowed("xml", "lang"));
    assertTrue(m_filter.isNSAttributeAllowed("xml", "space"));
    assertFalse(m_filter.isNSAttributeAllowed("xml", "bar"));
    assertFalse(m_filter.isNSAttributeAllowed("x", "foo"));
    assertTrue(m_filter.isNSAttributeAllowed("jsp", "page"));
  }

  @Test
  public void testIsNSElementAllowed() {
    assertTrue(m_filter.isNSElementAllowed("", "foo"));
    assertFalse(m_filter.isNSElementAllowed("xml", "bar"));
    assertFalse(m_filter.isNSElementAllowed("x", "foo"));
    assertTrue(m_filter.isNSElementAllowed("jsp", "include"));
  }

  /** Test xml filter. */
  private static final String FILTER_XML =
      "<?xml version=\"1.0\" encoding=\"UTF-8\" ?>"
          + "<stylesheetCleanupFilter>"
          + "<allowedNamespace name=\"\" declAllowed=\"true \" declValue=\"*xhtml*\">"
          + "<allowedElement name=\"*\"/>"
          + "<allowedAttribute name=\"*\"/>"
          + "</allowedNamespace>"
          + "<allowedNamespace name=\"xml\" declAllowed=\"false \">"
          + "<allowedAttribute name=\"lang\"/>"
          + "<allowedAttribute name=\"space\"/>"
          + "</allowedNamespace>"
          + "<allowedNamespace name=\"jsp\" declAllowed=\"false \">"
          + "<allowedElement name=\"*\"/>"
          + "<allowedAttribute name=\"*\"/>"
          + "</allowedNamespace>"
          + "</stylesheetCleanupFilter>";
}
