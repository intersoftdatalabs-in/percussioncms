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

package com.percussion.sitemanage.json;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import jakarta.xml.bind.annotation.XmlRootElement;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.SerializationFeature;

/**
 * Non-SCIM contract of {@link JacksonContextResolver} (#9282 Batch E): every non-SCIM type (and a
 * {@code null} type) resolves to the one shared wrap/unwrap mapper. The SCIM flat mapper is pinned
 * by {@code JacksonContextResolverScimTest}; this class pins the shared-mapper features and a
 * root-wrapped round trip so the CMS wire shape cannot silently flip.
 */
@Tag("UnitTest")
class ContextResolverTest {

  private final JacksonContextResolver resolver = new JacksonContextResolver();

  /** Public-field bean: the shared mapper uses PUBLIC_ONLY field visibility. */
  @XmlRootElement(name = "Widget")
  public static class Widget {
    public String name;
    public String note;
  }

  @Test
  void nullAndNonScimTypesResolveToSameSharedMapper() {
    ObjectMapper shared = resolver.getContext(Widget.class);
    assertSame(shared, resolver.getContext(null));
    assertSame(shared, resolver.getContext(String.class));
    assertSame(shared, resolver.getContext(Object.class));
  }

  @Test
  void sharedMapperWrapsRootsAndToleratesUnknownProperties() {
    ObjectMapper mapper = resolver.getContext(Widget.class);
    assertTrue(mapper.isEnabled(SerializationFeature.WRAP_ROOT_VALUE));
    assertTrue(mapper.isEnabled(DeserializationFeature.UNWRAP_ROOT_VALUE));
    assertFalse(mapper.isEnabled(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES));
    assertTrue(mapper.isEnabled(SerializationFeature.INDENT_OUTPUT));
  }

  @Test
  void roundTripWrapsRootOmitsNullsAndIgnoresUnknownMembers() throws Exception {
    ObjectMapper mapper = resolver.getContext(Widget.class);
    Widget widget = new Widget();
    widget.name = "hero";
    // note stays null: NON_NULL inclusion must omit it from the wire form.

    String json = mapper.writeValueAsString(widget);
    assertTrue(json.contains("\"Widget\""), json);
    assertTrue(json.contains("\"name\""), json);
    assertFalse(json.contains("note"), json);

    Widget parsed =
        mapper.readValue("{\"Widget\":{\"name\":\"hero\",\"unknownExtension\":42}}", Widget.class);
    assertEquals("hero", parsed.name);
    assertNull(parsed.note);
  }

  @Test
  void emptyStringIsAcceptedAsNullObjectByFlag() {
    // ACCEPT_EMPTY_STRING_AS_NULL_OBJECT applies where a POJO value is expected without root
    // unwrapping; at the resolver level pin the feature flag on the shared mapper.
    ObjectMapper mapper = resolver.getContext(Widget.class);
    assertTrue(mapper.isEnabled(DeserializationFeature.ACCEPT_EMPTY_STRING_AS_NULL_OBJECT));
  }

  @Test
  void nullTypeStillResolvesToUsableMapper() {
    // getContext(null) must not NPE on the package-name SCIM branch.
    assertNotSame(null, resolver.getContext(null));
    assertSame(resolver.getContext(null), resolver.getContext(Widget.class));
  }
}
