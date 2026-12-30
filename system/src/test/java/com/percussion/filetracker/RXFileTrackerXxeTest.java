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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.filetracker;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import java.io.StringReader;
import java.nio.file.Files;
import java.nio.file.Path;
import javax.xml.parsers.DocumentBuilder;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.w3c.dom.Document;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;

/**
 * Regression test for code-scanning alerts #668/#669 ({@code java/xxe}):
 * {@code PSFUDApplication} and {@code PSFUDFileNode} parse remote/snapshot documents through
 * {@link RXFileTracker#getDocumentBuilder()}, which must never resolve external entities, while
 * still parsing the plain and internal-DTD document shapes the filetracker client consumes.
 */
class RXFileTrackerXxeTest {

  @Test
  void plainDocumentParses() throws Exception {
    DocumentBuilder builder = RXFileTracker.getDocumentBuilder();
    Document doc =
        builder.parse(
            new InputSource(
                new StringReader(
                    "<psrxfudapplication><category id=\"1\" name=\"News\"/></psrxfudapplication>")));

    assertNotNull(doc);
    assertEquals(1, doc.getElementsByTagName("category").getLength());
    assertEquals(
        "News",
        doc.getElementsByTagName("category")
            .item(0)
            .getAttributes()
            .getNamedItem("name")
            .getNodeValue());
  }

  @Test
  void internalDtdDocumentStillParses() throws Exception {
    DocumentBuilder builder = RXFileTracker.getDocumentBuilder();
    String payload =
        "<?xml version=\"1.0\"?>"
            + "<!DOCTYPE psrxfudapplication [<!ENTITY greeting \"hello\">]>"
            + "<psrxfudapplication><category id=\"1\" name=\"&greeting;\"/></psrxfudapplication>";
    Document doc = builder.parse(new InputSource(new StringReader(payload)));

    assertEquals(
        "hello",
        doc.getElementsByTagName("category")
            .item(0)
            .getAttributes()
            .getNamedItem("name")
            .getNodeValue());
  }

  @Test
  void externalEntityIsNotResolved(@TempDir Path tempDir) throws Exception {
    Path secret = tempDir.resolve("secret.txt");
    Files.writeString(secret, "XXE_SECRET_MUST_NOT_LEAK");
    String payload =
        "<?xml version=\"1.0\"?>"
            + "<!DOCTYPE psrxfudapplication [<!ENTITY xxe SYSTEM \""
            + secret.toUri()
            + "\">]>"
            + "<psrxfudapplication><category id=\"1\">&xxe;</category></psrxfudapplication>";

    DocumentBuilder builder = RXFileTracker.getDocumentBuilder();
    Document doc = builder.parse(new InputSource(new StringReader(payload)));

    assertNotNull(doc);
    assertFalse(
        doc.getDocumentElement().getTextContent().contains("XXE_SECRET_MUST_NOT_LEAK"),
        "external entity must not be resolved into the parsed document");
  }

  @Test
  void externalParameterEntityIsNeverResolved(@TempDir Path tempDir) throws Exception {
    Path dtd =
        tempDir.resolve("evil.dtd");
    Files.writeString(
        dtd, "<!ENTITY xxe \"XXE_SECRET_MUST_NOT_LEAK\">");
    // The document references &xxe;, which only the external DTD declares:
    // if the parameter entity were loaded, the canary would land in the
    // parsed text; with external parameter entities disabled the parse
    // either fails closed or leaves the value empty — canary absent either way.
    String payload =
        "<?xml version=\"1.0\" standalone=\"yes\"?>"
            + "<!DOCTYPE Size [<!ENTITY % pe SYSTEM \""
            + dtd.toUri()
            + "\"> %pe;]>"
            + "<Size><Value>&xxe;</Value></Size>";

    DocumentBuilder builder = RXFileTracker.getDocumentBuilder();
    try {
      Document doc = builder.parse(new InputSource(new StringReader(payload)));
      assertFalse(
          doc.getDocumentElement().getTextContent().contains("XXE_SECRET_MUST_NOT_LEAK"),
          "external parameter entity must never be loaded");
    } catch (SAXException e) {
      assertFalse(
          String.valueOf(e.getMessage()).contains("XXE_SECRET_MUST_NOT_LEAK"),
          "external parameter entity content must never leak via the parse error");
    }
  }

}
