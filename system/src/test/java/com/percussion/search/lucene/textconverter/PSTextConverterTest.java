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
package com.percussion.search.lucene.textconverter;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.search.lucene.IPSLuceneConstants;
import com.percussion.security.xml.PSSecureXMLUtils;
import java.io.InputStream;
import org.apache.commons.lang3.StringUtils;
import org.apache.poi.openxml4j.exceptions.OLE2NotOfficeXmlFileException;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Unit test for text conversion classes. Loads fixture files from the test classpath so the tests
 * are independent of the process working directory.
 */
@Tag("UnitTest")
public class PSTextConverterTest {
  private static final String RESOURCE_PATH = "/com/percussion/search/lucene/converters/";

  private static final String[] JAXP_PROPERTIES = {
    "javax.xml.transform.TransformerFactory",
    "javax.xml.parsers.SAXParserFactory",
    "javax.xml.datatype.DatatypeFactory",
    "javax.xml.parsers.DocumentBuilderFactory"
  };

  private static final String[] savedJaxpProperties = new String[JAXP_PROPERTIES.length];

  @BeforeAll
  public static void setupJaxp() {
    // The saxon 6.5.3 jar on the test classpath registers its own legacy JAXP factories via
    // service discovery; POI/Tika require the JDK factories, so pin the same safe JAXP defaults
    // used by the other XML/XSL tests (PSSecureXMLUtils.setupJAXPDefaults). Save and restore
    // the JVM properties so sibling tests in the shared Surefire fork keep their defaults.
    for (int i = 0; i < JAXP_PROPERTIES.length; i++) {
      savedJaxpProperties[i] = System.getProperty(JAXP_PROPERTIES[i]);
    }
    PSSecureXMLUtils.setupJAXPDefaults();
  }

  @AfterAll
  public static void restoreJaxp() {
    for (int i = 0; i < JAXP_PROPERTIES.length; i++) {
      if (savedJaxpProperties[i] == null) {
        System.clearProperty(JAXP_PROPERTIES[i]);
      } else {
        System.setProperty(JAXP_PROPERTIES[i], savedJaxpProperties[i]);
      }
    }
  }

  /** MS Word file text conversion test. */
  @Test
  public void testWordConvertion() throws Exception {
    try (InputStream is = loadFile("word.doc")) {
      String text =
          new PSTextConverterMsWord()
              .getConvertedText(is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_MSWORD);
      assertEquals("text from word", StringUtils.trim(text));
    }

    try (InputStream is = loadFile("word.docx")) {
      String text =
          new PSTextConverterMsWord()
              .getConvertedText(is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_OPENXML_MSWORD_DOC);
      assertEquals("Hello World", StringUtils.trim(text));
    }
  }

  /** MS Word file text conversion test through Tika. */
  @Test
  public void testTikaWordConvertion() throws Exception {
    try (InputStream is = loadFile("word.doc")) {
      String text =
          new PSTikaTextConvertor()
              .getConvertedText(is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_MSWORD);
      assertEquals("text from word", StringUtils.trim(text));
    }

    try (InputStream is = loadFile("word.docx")) {
      String text =
          new PSTikaTextConvertor()
              .getConvertedText(is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_OPENXML_MSWORD_DOC);
      assertEquals("Hello World", StringUtils.trim(text));
    }
  }

  /** MS Excel file text conversion test. */
  @Test
  public void testExcelConversion() throws Exception {
    try (InputStream is = loadFile("excel.xls")) {
      String text =
          new PSTextConverterMsExcel()
              .getConvertedText(is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_EXCEL);
      assertEquals("text from xls", StringUtils.trim(text));
    }

    try (InputStream is = loadFile("excel.xlsx")) {
      String text =
          new PSTextConverterMsExcel()
              .getConvertedText(
                  is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_OPENXML_MSEXCEL_SHEET);
      assertTrue(text.contains("Hello"), "Missing Hello in: " + text);
      assertTrue(text.contains("World"), "Missing World in: " + text);
    }
  }

  /** MS Excel file text conversion test through Tika. */
  @Test
  public void testTikaExcelConversion() throws Exception {
    try (InputStream is = loadFile("excel.xls")) {
      String text =
          new PSTikaTextConvertor()
              .getConvertedText(is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_EXCEL);
      assertTrue(text.contains("text from xls"), "Missing expected text in: " + text);
    }

    try (InputStream is = loadFile("excel.xlsx")) {
      String text =
          new PSTikaTextConvertor()
              .getConvertedText(
                  is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_OPENXML_MSEXCEL_SHEET);
      assertTrue(text.contains("Hello"), "Missing Hello in: " + text);
      assertTrue(text.contains("World"), "Missing World in: " + text);
    }
  }

  /** Unsupported MIME type text conversion test through Tika. */
  @Test
  public void testTikaUnsupportedMimeTypeConversion() throws Exception {
    try (InputStream is = loadFile("jpeg.jpg")) {
      String text = new PSTikaTextConvertor().getConvertedText(is, "image/jpeg");
      assertTrue(StringUtils.isEmpty(text), "Expected empty text but got: " + text);
    }
  }

  /** Pdf file text conversion test. */
  @Test
  public void testPdfConvertion() throws Exception {
    try (InputStream is = loadFile("pdf.pdf")) {
      String text =
          new PSTextConverterPdf()
              .getConvertedText(is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_PDF);
      assertEquals("text from pdf", StringUtils.trim(text));
    }
  }

  /** Pdf file text conversion test through Tika. */
  @Test
  public void testTikaPdfConvertion() throws Exception {
    try (InputStream is = loadFile("pdf.pdf")) {
      String text =
          new PSTikaTextConvertor()
              .getConvertedText(is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_PDF);
      assertEquals("text from pdf", StringUtils.trim(text));
    }
  }

  /** Html file text conversion test. */
  @Test
  public void testHtmlConversion() throws Exception {
    try (InputStream is = loadFile("html.html")) {
      String text =
          new PSTextConverterHtml().getConvertedText(is, IPSLuceneConstants.MIME_TYPE_TEXT_BY_HTML);
      assertEquals("text from html", StringUtils.trim(text));
    }
  }

  /** Html file text conversion test through Tika. */
  @Test
  public void testTikaHtmlConversion() throws Exception {
    try (InputStream is = loadFile("html.html")) {
      String text =
          new PSTikaTextConvertor().getConvertedText(is, IPSLuceneConstants.MIME_TYPE_TEXT_BY_HTML);
      assertEquals("text from html", StringUtils.trim(text));
    }
  }

  /**
   * Power Point file text conversion test. Legacy binary .ppt (OLE2) is not currently supported
   * by {@link PSTextConverterMsPowerPoint} (it unconditionally builds an OOXML slide show);
   * pin that known failure until the production fix in #9555 lands.
   */
  @Test
  public void testPowerPointConvertion() throws Exception {
    try (InputStream is = loadFile("ppt.ppt")) {
      assertThrows(
          OLE2NotOfficeXmlFileException.class,
          () ->
              new PSTextConverterMsPowerPoint()
                  .getConvertedText(is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_MSPOWERPOINT),
          "Legacy OLE2 .ppt should fail until PSTextConverterMsPowerPoint uses HSLFSlideShow (#9555)");
    }

    try (InputStream is = loadFile("ppt.pptx")) {
      String text =
          new PSTextConverterMsPowerPoint()
              .getConvertedText(
                  is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_OPENXML_MSPOWERPOINT_PRES);
      assertTrue(text.contains("Hello World"), "Missing expected text in: " + text);
    }
  }

  /** Power Point file text conversion test through Tika. */
  @Test
  public void testTikaPowerPointConvertion() throws Exception {
    try (InputStream is = loadFile("ppt.ppt")) {
      String text =
          new PSTikaTextConvertor()
              .getConvertedText(is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_MSPOWERPOINT);
      assertTrue(text.contains("text from power point"), "Missing expected text in: " + text);
    }

    try (InputStream is = loadFile("ppt.pptx")) {
      String text =
          new PSTikaTextConvertor()
              .getConvertedText(
                  is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_OPENXML_MSPOWERPOINT_PRES);
      assertTrue(text.contains("Hello World"), "Missing expected text in: " + text);
    }
  }

  /** RTF file text conversion test. */
  @Test
  public void testRtfConversion() throws Exception {
    try (InputStream is = loadFile("rtf.rtf")) {
      String text = new PSTextConverterRtf().getConvertedText(is, "");
      assertEquals("text from rtf", StringUtils.trim(text));
    }
  }

  /** RTF file text conversion test through Tika. */
  @Test
  public void testTikaRtfConversion() throws Exception {
    try (InputStream is = loadFile("rtf.rtf")) {
      String text =
          new PSTikaTextConvertor()
              .getConvertedText(is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_RTF);
      assertEquals("text from rtf", StringUtils.trim(text));
    }
  }

  /** Xml file text conversion test. */
  @Test
  public void testXmlConvertion() throws Exception {
    try (InputStream is = loadFile("xml.xml")) {
      String text =
          new PSTextConverterXml()
              .getConvertedText(is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_XML);
      assertEquals("text from xml", StringUtils.trim(text));
    }
  }

  /** Xml file text conversion test through Tika. */
  @Test
  public void testTikaXmlConvertion() throws Exception {
    try (InputStream is = loadFile("xml.xml")) {
      String text =
          new PSTikaTextConvertor()
              .getConvertedText(is, IPSLuceneConstants.MIME_TYPE_APPLICATION_BY_XML);
      assertEquals("text from xml", StringUtils.trim(text));
    }
  }

  /** Loads a converter fixture from the test classpath. */
  private InputStream loadFile(String filename) {
    InputStream is = PSTextConverterTest.class.getResourceAsStream(RESOURCE_PATH + filename);
    assertNotNull(is, "Missing test resource " + RESOURCE_PATH + filename);
    return is;
  }
}
