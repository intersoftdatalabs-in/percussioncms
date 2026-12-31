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

package com.percussion.security.xml;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.StringReader;
import java.io.StringWriter;
import javax.xml.XMLConstants;
import javax.xml.transform.Templates;
import javax.xml.transform.Transformer;
import javax.xml.transform.TransformerException;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.stream.StreamResult;
import javax.xml.transform.stream.StreamSource;
import org.junit.jupiter.api.Test;

/**
 * Verifies the secured TransformerFactory variants: the default factory keeps XSLT extension
 * functions disabled (JDK 25 default), while the trusted CMS stylesheet factory enables them for
 * functions such as {@code psxSecurity:PSSecureXSLUtils} (#9646).
 */
class PSSecureXMLUtilsTransformerTest {

  private static final String EXTENSION_NAMESPACE = "xalan://" + ExtensionFunctions.class.getName();

  private static final String EXTENSION_STYLESHEET =
      "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
          + "<xsl:stylesheet version=\"1.0\""
          + " xmlns:xsl=\"http://www.w3.org/1999/XSL/Transform\""
          + " xmlns:ext=\""
          + EXTENSION_NAMESPACE
          + "\" extension-element-prefixes=\"ext\">"
          + "<xsl:output method=\"text\"/>"
          + "<xsl:template match=\"/\">"
          + "<xsl:value-of select=\"ext:csrfTokenName()\"/>"
          + "</xsl:template>"
          + "</xsl:stylesheet>";

  /** Public static extension target mirroring {@code PSSecureXSLUtils}. */
  public static final class ExtensionFunctions {
    private ExtensionFunctions() {}

    public static String csrfTokenName() {
      return "X-CSRF-Header";
    }
  }

  private static String transform(TransformerFactory factory) throws Exception {
    Templates templates =
        factory.newTemplates(new StreamSource(new StringReader(EXTENSION_STYLESHEET)));
    Transformer transformer = templates.newTransformer();
    StringWriter out = new StringWriter();
    transformer.transform(new StreamSource(new StringReader("<root/>")), new StreamResult(out));
    return out.toString();
  }

  @Test
  void defaultSecuredTransformerFactoryKeepsExtensionFunctionsDisabled() {
    TransformerFactory factory = PSSecureXMLUtils.getSecuredTransformerFactory();

    assertFalse(factory.getFeature(PSSecureXMLUtils.EXTENSION_FUNCTIONS_FEATURE));
    assertTrue(factory.getFeature(XMLConstants.FEATURE_SECURE_PROCESSING));
    assertThrows(TransformerException.class, () -> transform(factory));
  }

  @Test
  void securedStylesheetTransformerFactoryAllowsExtensionFunctionsAndProducesOutput()
      throws Exception {
    TransformerFactory factory = PSSecureXMLUtils.getSecuredStylesheetTransformerFactory();

    assertTrue(factory.getFeature(PSSecureXMLUtils.EXTENSION_FUNCTIONS_FEATURE));
    assertTrue(factory.getFeature(XMLConstants.FEATURE_SECURE_PROCESSING));
    assertEquals("X-CSRF-Header", transform(factory));
  }
}
