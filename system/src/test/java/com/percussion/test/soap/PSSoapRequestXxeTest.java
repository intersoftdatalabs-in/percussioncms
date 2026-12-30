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
package com.percussion.test.soap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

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
 * Regression test for code-scanning alert #2137 ({@code java/xxe}):
 * {@link PSSoapRequest#sendRequest()} parses the SOAP response envelope through {@link
 * PSSoapRequest#createSecuredDocumentBuilder()}, which must reject DOCTYPE/external-entity
 * payloads while still parsing a plain SOAP envelope (the only shape this test helper consumes).
 */
class PSSoapRequestXxeTest {

  @Test
  void plainSoapEnvelopeParses() throws Exception {
    DocumentBuilder builder = PSSoapRequest.createSecuredDocumentBuilder();
    Document doc =
        builder.parse(
            new InputSource(
                new StringReader(
                    "<Envelope xmlns=\"http://schemas.xmlsoap.org/soap/envelope/\">"
                        + "<Body><Response/></Body></Envelope>")));

    assertEquals("Envelope", doc.getDocumentElement().getLocalName());
    assertEquals(1, doc.getElementsByTagNameNS("*", "Response").getLength());
  }

  @Test
  void xxeDoctypeIsRejectedAndExternalEntityNeverResolved(@TempDir Path tempDir) throws Exception {
    Path secret = tempDir.resolve("secret.txt");
    Files.writeString(secret, "XXE_SECRET_MUST_NOT_LEAK");
    // The entity reference sits in element content, which is well-formed for an unsecured
    // parser, so rejection can only come from the secured builder disallowing DOCTYPE.
    // (An attribute-value reference would be illegal even unsecured and would prove nothing.)
    String payload =
        "<?xml version=\"1.0\"?>"
            + "<!DOCTYPE Envelope [<!ENTITY xxe SYSTEM \""
            + secret.toUri()
            + "\">]>"
            + "<Envelope><Body>&xxe;</Body></Envelope>";

    DocumentBuilder builder = PSSoapRequest.createSecuredDocumentBuilder();
    SAXException thrown =
        assertThrows(
            SAXException.class, () -> builder.parse(new InputSource(new StringReader(payload))));
    assertFalse(String.valueOf(thrown.getMessage()).contains("XXE_SECRET_MUST_NOT_LEAK"));
  }

  @Test
  void internalDtdEntityDeclarationIsRejected() throws Exception {
    String payload =
        "<?xml version=\"1.0\"?>"
            + "<!DOCTYPE Envelope [<!ENTITY internal \"expanded\">]>"
            + "<Envelope><Body>&internal;</Body></Envelope>";

    DocumentBuilder builder = PSSoapRequest.createSecuredDocumentBuilder();
    assertThrows(
        SAXException.class, () -> builder.parse(new InputSource(new StringReader(payload))));
  }
}
