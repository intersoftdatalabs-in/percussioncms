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
package com.percussion.xmldom;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.w3c.dom.Document;
import org.xml.sax.SAXException;

/**
 * Regression test for code-scanning alert #1050 ({@code java/xxe}):
 * {@link PSXmlDomUtils#loadXmlDocument(PSXmlDomContext, String)} parses via
 * the private {@code createXmlDocument} copy, whose builder comes from
 * {@code PSXmlDocumentBuilder.getDocumentBuilder(validate)} — secured with
 * {@code secureWithDtd()} plus a catalog entity resolver, so external
 * entities are never resolved. DTD support itself must stay: this utility
 * parses Word/HTML documents that rely on declared entities (see the
 * doctype header built in {@code loadXmlDocument}).
 */
class PSXmlDomUtilsXxeTest {

  @Test
  void plainDocumentParses() throws Exception {
    String html =
        "<?xml version=\"1.0\"?><html><body>hello-xmldom</body></html>";

    Document doc =
        PSXmlDomUtils.loadXmlDocument(new PSXmlDomContext("xxe-test"), html);

    assertTrue(doc.getDocumentElement().getTextContent().contains("hello-xmldom"));
  }

  @Test
  void externalEntityIsNeverResolved(@TempDir Path tempDir) throws Exception {
    Path secret = tempDir.resolve("secret.txt");
    Files.writeString(secret, "XXE_SECRET_MUST_NOT_LEAK");
    String payload =
        "<?xml version=\"1.0\"?>"
            + "<!DOCTYPE html [<!ENTITY xxe SYSTEM \""
            + secret.toUri()
            + "\">]>"
            + "<html><body>&xxe;</body></html>";

    try {
      Document doc =
          PSXmlDomUtils.loadXmlDocument(new PSXmlDomContext("xxe-test"), payload);
      assertFalse(
          doc.getDocumentElement().getTextContent().contains("XXE_SECRET_MUST_NOT_LEAK"),
          "external entity content must never appear in the parsed document");
    } catch (SAXException e) {
      // Fail-closed parse rejection is equally acceptable: the external
      // entity was not resolved either way.
      assertFalse(
          String.valueOf(e.getMessage()).contains("XXE_SECRET_MUST_NOT_LEAK"),
          "external entity content must never leak via the parse error");
    }
  }
}
