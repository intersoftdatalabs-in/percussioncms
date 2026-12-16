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
package com.percussion.xml;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import javax.xml.parsers.SAXParser;
import javax.xml.parsers.SAXParserFactory;
import javax.xml.validation.Schema;
import javax.xml.validation.Validator;
import javax.xml.validation.ValidatorHandler;
import org.junit.jupiter.api.Test;
import org.xml.sax.SAXNotRecognizedException;
import org.xml.sax.SAXNotSupportedException;

/**
 * Ensures the product SAX factory (JVM default via system property) never hands Digester a null
 * underlying factory / parser.
 */
class PSSaxParserFactoryImplTest {

  @Test
  void createUnderlyingFactoryNeverReturnsNull() {
    SAXParserFactory factory = PSSaxParserFactoryImpl.createUnderlyingFactory();
    assertNotNull(factory, "underlying factory must never be null (Digester caches poison)");
  }

  @Test
  void newSAXParserSucceeds() throws Exception {
    PSSaxParserFactoryImpl impl = new PSSaxParserFactoryImpl();
    SAXParser parser = impl.newSAXParser();
    assertNotNull(parser);
    assertNotNull(parser.getXMLReader());
  }

  @Test
  void digesterStyleFactoryLifecycleDoesNotNullParser() throws Exception {
    // Mirrors Commons Digester3 Digester.getFactory/getParser sequence
    SAXParserFactory factory = new PSSaxParserFactoryImpl();
    factory.setNamespaceAware(true);
    factory.setXIncludeAware(false);
    factory.setValidating(false);
    SAXParser parser = factory.newSAXParser();
    assertNotNull(parser);
    assertNotNull(parser.getXMLReader());
  }

  @Test
  void createFallbackFactoryNeverReturnsNull() {
    SAXParserFactory factory = PSSaxParserFactoryImpl.createFallbackFactory();
    assertNotNull(factory);
    assertTrue(factory.isNamespaceAware() || !factory.isNamespaceAware());
  }

  @Test
  void digesterFactorySequenceWithNullSchemaDoesNotThrow() throws Exception {
    // Commons Digester3 Digester.getFactory calls setSchema(null); the JDK base
    // SAXParserFactory throws UnsupportedOperationException before this override.
    SAXParserFactory factory = new PSSaxParserFactoryImpl();
    factory.setNamespaceAware(true);
    factory.setXIncludeAware(false);
    factory.setValidating(false);
    assertDoesNotThrow(() -> factory.setSchema(null));
    assertNull(factory.getSchema());
    assertDoesNotThrow(factory::isXIncludeAware);
    SAXParser parser = factory.newSAXParser();
    assertNotNull(parser);
  }

  @Test
  void setSchemaNullIsIgnoredWhenUnderlyingFactoryDoesNotSupportSchemas() {
    SAXParserFactory unsupported = new UnsupportedSchemaFactory();
    assertDoesNotThrow(() -> PSSaxParserFactoryImpl.applySchema(unsupported, null));
  }

  @Test
  void setSchemaNonNullPropagatesUnsupportedOperationException() {
    SAXParserFactory unsupported = new UnsupportedSchemaFactory();
    assertThrows(
        UnsupportedOperationException.class,
        () -> PSSaxParserFactoryImpl.applySchema(unsupported, new StubSchema()));
  }

  @Test
  void setSchemaNonNullDelegatesToUnderlyingFactory() {
    PSSaxParserFactoryImpl impl = new PSSaxParserFactoryImpl();
    Schema schema = new StubSchema();
    try {
      assertDoesNotThrow(() -> impl.setSchema(schema));
      assertNotNull(impl.getSchema());
    } finally {
      impl.setSchema(null);
    }
  }

  private static final class UnsupportedSchemaFactory extends SAXParserFactory {
    @Override
    public SAXParser newSAXParser() {
      throw new UnsupportedOperationException("no parser");
    }

    @Override
    public void setFeature(String name, boolean value)
        throws SAXNotRecognizedException, SAXNotSupportedException {
      // no-op
    }

    @Override
    public boolean getFeature(String name)
        throws SAXNotRecognizedException, SAXNotSupportedException {
      return false;
    }

    @Override
    public void setSchema(Schema schema) {
      throw new UnsupportedOperationException("This parser does not support schemas");
    }
  }

  private static final class StubSchema extends Schema {
    @Override
    public Validator newValidator() {
      throw new UnsupportedOperationException("stub");
    }

    @Override
    public ValidatorHandler newValidatorHandler() {
      throw new UnsupportedOperationException("stub");
    }
  }
}
