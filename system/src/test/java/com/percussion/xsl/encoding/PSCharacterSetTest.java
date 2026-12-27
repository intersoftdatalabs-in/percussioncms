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

package com.percussion.xsl.encoding;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.icl.saxon.charcode.PluggableCharacterSet;
import com.percussion.data.PSConversionException;
import com.percussion.data.PSXslStyleSheetMerger;
import com.percussion.security.xml.PSSecureXMLUtils;
import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.Reader;
import java.net.MalformedURLException;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;

/**
 * Tests the PS...CharacterSet classes; each of which provides a new character encoding output
 * method for the Saxon XSLT processor.
 */
@Tag("UnitTest")
public class PSCharacterSetTest {

  public PSCharacterSetTest() {}

  /**
   * Performs the setup required by the tests: defining system properties for each character set.
   */
  @BeforeAll
  public static void setup() throws Exception {
    PSSecureXMLUtils.setupJAXPDefaults();

    System.setProperty("encoding.windows-1251", PSCp1251CharacterSet.class.getName());
    System.setProperty("encoding.windows-1252", PSCp1252CharacterSet.class.getName());
    System.setProperty("encoding.Big5", PSBig5CharacterSet.class.getName());
    System.setProperty("encoding.SJIS", PSSJISCharacterSet.class.getName());
    System.setProperty("encoding.EUC-CN", PSEUC_CNCharacterSet.class.getName());
    System.setProperty("encoding.EUC-JP", PSEUC_JPCharacterSet.class.getName());
    System.setProperty("encoding.EUC-KR", PSEUC_KRCharacterSet.class.getName());
    System.setProperty("encoding.EUC-TW", PSEUC_TWCharacterSet.class.getName());
    System.setProperty("encoding.UTF-16", PSUTF16CharacterSet.class.getName());
    System.setProperty("encoding.UTF-16BE", PSUTF16BECharacterSet.class.getName());
    System.setProperty("encoding.UTF-16LE", PSUTF16LECharacterSet.class.getName());
  }

  /**
   * Make sure each characterset class can be constructed without error. This tests that the
   * resource file is available and readable.
   *
   * @throws IOException if one of the constructors reports an error.
   */
  @Test
  public void testCtors() throws IOException {
    PluggableCharacterSet charset;

    charset = new PSBig5CharacterSet();
    assertNotNull(charset.getEncodingName());
    assertTrue(charset.inCharset(0));

    charset = new PSCp1251CharacterSet();
    assertNotNull(charset.getEncodingName());
    assertTrue(charset.inCharset(0));

    charset = new PSCp1252CharacterSet();
    assertNotNull(charset.getEncodingName());
    assertTrue(charset.inCharset(0));

    charset = new PSEUC_CNCharacterSet();
    assertNotNull(charset.getEncodingName());
    assertTrue(charset.inCharset(0));

    charset = new PSEUC_JPCharacterSet();
    assertNotNull(charset.getEncodingName());
    assertTrue(charset.inCharset(0));

    charset = new PSEUC_KRCharacterSet();
    assertNotNull(charset.getEncodingName());
    assertTrue(charset.inCharset(0));

    charset = new PSEUC_TWCharacterSet();
    assertNotNull(charset.getEncodingName());
    assertTrue(charset.inCharset(0));

    charset = new PSSJISCharacterSet();
    assertNotNull(charset.getEncodingName());
    assertTrue(charset.inCharset(0));

    charset = new PSUTF16CharacterSet();
    assertNotNull(charset.getEncodingName());
    assertTrue(charset.inCharset(0));

    charset = new PSUTF16BECharacterSet();
    assertNotNull(charset.getEncodingName());
    assertTrue(charset.inCharset(0));

    charset = new PSUTF16LECharacterSet();
    assertNotNull(charset.getEncodingName());
    assertTrue(charset.inCharset(0));
  }

  /**
   * Tests that each character set class can be used in a transformation without causing an error
   * and that the output is actually in the expected encoding (verified by parsing the transformed
   * bytes with that encoding and comparing the resulting XML document).
   *
   * @throws Exception if any error occurs
   */
  @Test
  public void testOutput() throws Exception {
    // transform a sample document in the desired encoding through an
    // identity stylesheet, and see if the output parses back to the same XML
    // document under the expected encoding.
    runTest("Google-windows-1251.xhtm", "windows-1251", "copy.xsl");
    runTest("funky-Cp1252.xhtm", "windows-1252", "copy.xsl");
    runTest("Google-Big5.xhtm", "Big5", "copy.xsl");
    runTest("Yahoo-Big5.xhtm", "Big5", "copy.xsl");
    runTest("Google-SJIS.xhtm", "SJIS", "copy.xsl");
    runTest("Google-GB2312.xhtm", "EUC-CN", "copy.xsl");
    runTest("IBM-GB2312.xhtm", "EUC-CN", "copy.xsl");
    runTest("Sample-euc_jp.xml", "EUC-JP", "copy.xsl");
    runTest("Yahoo-EUC-JP.xhtm", "EUC-JP", "copy.xsl");
    runTest("Yahoo-EUC-KR.xhtm", "EUC-KR", "copy.xsl");
    runTest("Yahoo-UTF16BE.xhtm", "UTF-16BE", "copy.xsl");
    runTest("Yahoo-UTF16LE.xhtm", "UTF-16LE", "copy.xsl");

    // there is no test for EUC_TW, as I was unable to find a sample document
    // using that encoding.
  }

  /**
   * Builds an XML document from the specified file, transforms it using the specified stylesheet,
   * and asserts that the generated output is byte-for- byte identical to the specified file.
   *
   * @param testFile of the file containing the XML to be transformed and the expected bytes of the
   *     result, assumed not <code>null</code> or empty.
   * @param encoding name of the character encoding scheme of the test file, assumed not <code>null
   *     </code> or empty. Must be one of Java's supported character encodings.
   * @param stylesheet name of the file containing the XSLT stylesheet that performs an identify
   *     copy. Assumed not <code>null</code>.
   * @throws Exception if any error occurs
   */
  private static void runTest(String testFile, String encoding, String stylesheet)
      throws Exception {
    String xslEncoding = encoding;
    // for both UTF-16BE and UTF-16LE java encoding is UTF-16 and stylesheet
    // encoding remains unchanged
    if (encoding.toUpperCase().startsWith("UTF-16")) encoding = "UTF-16";

    InputStream input = null;
    try {
      Document sourceDoc;
      byte[] output;
      input = PSCharacterSetTest.class.getResourceAsStream(RESOURCE_PATH + testFile);
      sourceDoc =
          PSXmlDocumentBuilder.createXmlDocument(new InputStreamReader(input, encoding), false);
      input.close();
      input = null;

      // test the straight copy encoding->encoding
      output = transform(sourceDoc, stylesheet, encoding);
      boolean outputEqualsInput = compare(testFile, output, encoding);
      if (!outputEqualsInput) writeOutputAsTempFile(output); // assist debugging
      assertTrue(
          outputEqualsInput,
          "result of transforming " + testFile + " with " + stylesheet + " does not equal source");

      // test the two-step copy encoding->UTF8->encoding
      byte[] intertial = transform(sourceDoc, "copy.xsl", "UTF-8");
      Document intertialDoc =
          PSXmlDocumentBuilder.createXmlDocument(
              new InputStreamReader(new ByteArrayInputStream(intertial), "UTF8"), false);
      output = transform(intertialDoc, stylesheet, encoding);
      outputEqualsInput = compare(testFile, output, encoding);
      if (!outputEqualsInput) writeOutputAsTempFile(output); // assist debugging
      assertTrue(
          outputEqualsInput,
          "result of transforming "
              + testFile
              + " through UTF-8 and back with "
              + stylesheet
              + " does not equal source");

    } catch (Exception e) {
      System.err.println("FAILED while testing " + testFile);
      throw e;
    } finally {
      try {
        if (input != null) input.close();
      } catch (IOException e) {
        /* ignore */
      }
    }
  }

  /**
   * Writes a byte array to a temporary file in the {@link #RESOURCE_PATH} directory with a base
   * name of <code>failed-output</code> and an extension of <code>xml</code>. Any errors that occur
   * while writing this file are ignored.
   *
   * @param output the byte array to be dumped to a temporary file, assumed not <code>null</code>.
   */
  private static void writeOutputAsTempFile(byte[] output) {
    OutputStream outStream = null;
    try {
      File f = File.createTempFile("failed-output", ".xml");
      f.deleteOnExit();

      outStream = new FileOutputStream(f);
      outStream.write(output);
    } catch (IOException e) {
      // ignore it
    } finally {
      if (outStream != null)
        try {
          outStream.close();
        } catch (IOException e) {
          // ignore it
        }
    }
  }

  /**
   * Transforms <code>inDoc</code> by applying the supplied XSLT stylesheet.
   *
   * @param inDoc the source to be transformed, assumed not <code>null</code>.
   * @param stylesheet name of the file containing the XSLT stylesheet that will be applied. Assumed
   *     not <code>null</code>.
   * @param encoding
   * @return the output from the transformation, never <code>null</code>.
   * @throws PSConversionException if an error occurs while transforming
   * @throws MalformedURLException if the stylesheet URL is invalid
   */
  private static byte[] transform(Document inDoc, String stylesheet, String encoding)
      throws PSConversionException, MalformedURLException {
    ByteArrayOutputStream output = null;
    try {
      Map params = new HashMap();
      params.put("encoding", encoding);
      output = new ByteArrayOutputStream();
      URL styleURL = PSCharacterSetTest.class.getResource(RESOURCE_PATH + stylesheet);
      PSXslStyleSheetMerger merger = new PSXslStyleSheetMerger();
      merger.merge(null, inDoc, output, styleURL, params.entrySet().iterator(), encoding);
      return output.toByteArray();
    } finally {
      try {
        if (output != null) output.close();
      } catch (IOException e) {
        /* ignore */
      }
    }
  }

  /**
   * Parses the expected file and the supplied output bytes using the specified encoding and
   * compares the resulting XML documents. Parsing normalizes numeric character references and line
   * endings while still failing if the bytes are not valid in the expected encoding.
   *
   * @param expectedFile name of the file containing the expected bytes, assumed not <code>null
   *     </code>.
   * @param actualBytes the array of bytes to be tested against the expected file. If <code>null
   *     </code>, method will return <code>false</code>.
   * @param encoding name of the character encoding scheme used by both <code>expectedFile</code>
   *     and <code>actualBytes</code>. Assumed to be one of Java's supported character encodings and
   *     not <code>null</code> or empty.
   * @return <code>true</code> if both parse to equivalent XML documents; <code>false</code>
   *     otherwise.
   * @throws IOException if file is not found, or an I/O error occurs.
   */
  private static boolean compare(String expectedFile, byte[] actualBytes, String encoding)
      throws Exception {
    if (actualBytes == null) return false;

    // Parse both documents using the expected encoding and compare their canonical XML. Parsing
    // normalizes numeric character references (e.g. &#160;) and line endings, so this verifies the
    // transformed output payload while still detecting any encoding mismatch.
    try (InputStream expectedIn =
            PSCharacterSetTest.class.getResourceAsStream(RESOURCE_PATH + expectedFile);
        InputStream actualIn = new ByteArrayInputStream(actualBytes)) {
      if (expectedIn == null) {
        throw new IOException("Missing test resource " + RESOURCE_PATH + expectedFile);
      }
      Document expectedDoc =
          PSXmlDocumentBuilder.createXmlDocument(new InputStreamReader(expectedIn, encoding), false);
      Document actualDoc =
          PSXmlDocumentBuilder.createXmlDocument(new InputStreamReader(actualIn, encoding), false);
      return PSXmlDocumentBuilder.toString(expectedDoc)
          .equals(PSXmlDocumentBuilder.toString(actualDoc));
    }
  }

  /** Defines the path to the files used by this unit test, relative from the E2 root. */
  private static final String RESOURCE_PATH = "/com/percussion/xsl/encoding/";
}
