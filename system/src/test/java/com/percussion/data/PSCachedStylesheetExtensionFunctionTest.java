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

package com.percussion.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.ByteArrayOutputStream;
import java.io.StringReader;
import java.io.StringWriter;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import javax.xml.transform.Templates;
import javax.xml.transform.Transformer;
import javax.xml.transform.stream.StreamResult;
import javax.xml.transform.stream.StreamSource;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.w3c.dom.Document;
import org.xml.sax.InputSource;

/**
 * Regression coverage for #9646: trusted CMS stylesheets (contentEdit.xsl -> sys_Security.xsl)
 * call Java extension functions, which JDK 25 disables by default. Loading and applying such a
 * stylesheet through {@link PSCachedStylesheet} / {@link PSXslStyleSheetMerger} must not fail and
 * must produce the extension function output.
 */
public class PSCachedStylesheetExtensionFunctionTest {

  private static final String CONTENT_EDIT_STYLESHEET =
      "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
          + "<xsl:stylesheet version=\"1.1\""
          + " xmlns:xsl=\"http://www.w3.org/1999/XSL/Transform\""
          + " xmlns:sec=\"xalan://com.percussion.data.PSCachedStylesheetExtensionFunctionTest\""
          + " extension-element-prefixes=\"sec\""
          + " exclude-result-prefixes=\"sec\">"
          + "<xsl:output method=\"text\" omit-xml-declaration=\"yes\" encoding=\"UTF-8\"/>"
          + "<xsl:template match=\"/\">"
          + "<xsl:variable name=\"csrfHeader\">"
          + "<xsl:value-of select=\"sec:csrfTokenName()\"/>"
          + "</xsl:variable>"
          + "<xsl:value-of"
          + " select=\"concat('header=', $csrfHeader, ';body=', /ContentEditor/Body)\"/>"
          + "</xsl:template>"
          + "</xsl:stylesheet>";

  /** Public static extension function mirroring {@code PSSecureXSLUtils}. */
  public static String csrfTokenName() {
    return "X-CSRF-Header";
  }

  @TempDir Path tempDir;

  private URL writeContentEditStylesheet() throws Exception {
    Path main = tempDir.resolve("contentEdit.xsl");
    Files.writeString(main, CONTENT_EDIT_STYLESHEET, StandardCharsets.UTF_8);
    return main.toUri().toURL();
  }

  @Test
  void cachedStylesheetResolvesImportedExtensionFunction() throws Exception {
    URL stylesheetUrl = writeContentEditStylesheet();
    PSCachedStylesheet cachedStylesheet = new PSCachedStylesheet(stylesheetUrl);

    Templates template = cachedStylesheet.getStylesheetTemplate("UTF-8");
    Transformer transformer = template.newTransformer();
    StringWriter out = new StringWriter();
    transformer.transform(
        new StreamSource(new StringReader("<ContentEditor><Body>preview</Body></ContentEditor>")),
        new StreamResult(out));

    assertTrue(
        out.toString().contains("header=X-CSRF-Header;body=preview"),
        () -> "unexpected transform output: " + out);
    PSTransformErrorListener listener =
        (PSTransformErrorListener) cachedStylesheet.getErrorListener();
    assertEquals(0, listener.numErrors());
    assertEquals(0, listener.numFatalErrors());
  }

  // Regression (#9673): a stylesheet that relatively imports a sibling stylesheet
  // (<xsl:import href="security.xsl"/>) must compile through PSCachedStylesheet. Before the
  // PSCatalogResolver fix this recursed to StackOverflowError.
  @Test
  void cachedStylesheetResolvesRelativeImportAgainstBase() throws Exception {
    Path imported = tempDir.resolve("security.xsl");
    Files.writeString(
        imported,
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
            + "<xsl:stylesheet version=\"1.1\""
            + " xmlns:xsl=\"http://www.w3.org/1999/XSL/Transform\">"
            + "<xsl:template name=\"secGreeting\"><xsl:text>imported-ok</xsl:text></xsl:template>"
            + "</xsl:stylesheet>",
        StandardCharsets.UTF_8);
    Path main = tempDir.resolve("main.xsl");
    Files.writeString(
        main,
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
            + "<xsl:stylesheet version=\"1.1\""
            + " xmlns:xsl=\"http://www.w3.org/1999/XSL/Transform\">"
            + "<xsl:import href=\"security.xsl\"/>"
            + "<xsl:output method=\"text\" omit-xml-declaration=\"yes\" encoding=\"UTF-8\"/>"
            + "<xsl:template match=\"/\"><xsl:call-template name=\"secGreeting\"/></xsl:template>"
            + "</xsl:stylesheet>",
        StandardCharsets.UTF_8);

    PSCachedStylesheet cachedStylesheet = new PSCachedStylesheet(main.toUri().toURL());
    Templates template = cachedStylesheet.getStylesheetTemplate("UTF-8");
    Transformer transformer = template.newTransformer();
    StringWriter out = new StringWriter();
    transformer.transform(
        new StreamSource(new StringReader("<Root/>")), new StreamResult(out));

    assertTrue(
        out.toString().contains("imported-ok"),
        () -> "unexpected transform output: " + out);
    PSTransformErrorListener listener =
        (PSTransformErrorListener) cachedStylesheet.getErrorListener();
    assertEquals(0, listener.numErrors());
    assertEquals(0, listener.numFatalErrors());
  }

  @Test
  void stylesheetMergerAppliesImportedExtensionFunction() throws Exception {
    URL stylesheetUrl = writeContentEditStylesheet();
    Document doc =
        PSXmlDocumentBuilder.createXmlDocument(
            new InputSource(
                new StringReader("<ContentEditor><Body>preview</Body></ContentEditor>")),
            false);

    ByteArrayOutputStream out = new ByteArrayOutputStream();
    new PSXslStyleSheetMerger().merge(null, doc, out, stylesheetUrl, null, "UTF-8");

    String html = out.toString(StandardCharsets.UTF_8);
    assertTrue(
        html.contains("header=X-CSRF-Header;body=preview"),
        () -> "unexpected merge output: " + html);
  }
}
