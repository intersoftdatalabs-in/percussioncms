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
package com.percussion.share.dao;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.util.PSPurgableTempFile;
import com.percussion.utils.jsr170.PSMultiProperty;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;
import java.util.Map;
import javax.jcr.Node;
import javax.jcr.Property;
import javax.jcr.PropertyIterator;
import javax.jcr.PropertyType;
import javax.jcr.Value;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for {@link PSJcrNodeMap} (restored #9326 from a disabled placeholder): JCR
 * property reads, override writes, binary handling, multi-value properties, entry-set iteration and
 * string rendering against mocked JCR nodes.
 */
class PSJcrNodeMapTest {

  private static Node nodeWithProperty(String name, Property property) throws Exception {
    Node node = mock(Node.class);
    when(node.hasProperty(name)).thenReturn(true);
    when(node.getProperty(name)).thenReturn(property);
    return node;
  }

  @Test
  void getReadsStringPropertyAndStripsRxPrefix() throws Exception {
    Property property = mock(Property.class);
    when(property.getType()).thenReturn(PropertyType.STRING);
    when(property.getString()).thenReturn("hello");
    Node node = nodeWithProperty("title", property);

    var map = new PSJcrNodeMap(node);

    assertEquals("hello", map.get("title"));
    assertEquals("hello", map.get("rx:title"));
  }

  @Test
  void getReturnsNullWhenPropertyMissing() throws Exception {
    Node node = mock(Node.class);
    when(node.hasProperty("missing")).thenReturn(false);

    var map = new PSJcrNodeMap(node);

    assertNull(map.get("missing"));
  }

  @Test
  void putOverridesWithoutAlteringNode() throws Exception {
    Node node = mock(Node.class);
    var map = new PSJcrNodeMap(node);

    assertNull(map.put("rx:title", "override"));
    assertEquals("override", map.get("title"));
    assertEquals("override", map.put("title", "second"));
    assertEquals("second", map.get("title"));
    verifyNoInteractions(node);
  }

  @Test
  void getRejectsNullKeyOnGetAndPut() throws Exception {
    var map = new PSJcrNodeMap(mock(Node.class));

    assertThrows(NullPointerException.class, () -> map.get(null));
    assertThrows(NullPointerException.class, () -> map.put(null, "value"));
  }

  @Test
  void getReturnsEmptyStringForBinaryWhenNotAllowed() throws Exception {
    Property property = mock(Property.class);
    when(property.getType()).thenReturn(PropertyType.BINARY);
    Node node = nodeWithProperty("data", property);

    assertEquals("", new PSJcrNodeMap(node).get("data"));
    assertEquals("", new PSJcrNodeMap(node, false).get("data"));
  }

  @Test
  void getReturnsPurgeableTempFileForBinaryWhenAllowed() throws Exception {
    byte[] payload = "binary-content".getBytes(StandardCharsets.UTF_8);
    Property property = mock(Property.class);
    when(property.getType()).thenReturn(PropertyType.BINARY);
    when(property.getStream()).thenReturn(new ByteArrayInputStream(payload));
    Node node = nodeWithProperty("data", property);

    Object value = new PSJcrNodeMap(node, true).get("data");

    assertInstanceOf(PSPurgableTempFile.class, value);
    assertEquals(
        "binary-content",
        Files.readString(((PSPurgableTempFile) value).toPath(), StandardCharsets.UTF_8));
  }

  @Test
  void getReturnsStringListForMultiValueProperty() throws Exception {
    Value first = mock(Value.class);
    Value second = mock(Value.class);
    when(first.getString()).thenReturn("one");
    when(second.getString()).thenReturn("two");
    PSMultiProperty property = mock(PSMultiProperty.class);
    when(property.getType()).thenReturn(PropertyType.STRING);
    when(property.getValues()).thenReturn(new Value[] {first, second});
    Node node = nodeWithProperty("tags", property);

    assertEquals(List.of("one", "two"), new PSJcrNodeMap(node).get("tags"));
  }

  @Test
  void entrySetIteratesAndReportsSize() throws Exception {
    Property property = mock(Property.class);
    when(property.getName()).thenReturn("rx:title");
    PropertyIterator iterator = mock(PropertyIterator.class);
    when(iterator.hasNext()).thenReturn(true, false);
    when(iterator.nextProperty()).thenReturn(property);
    when(iterator.getSize()).thenReturn(1L);
    Node node = mock(Node.class);
    when(node.getProperties()).thenReturn(iterator);

    var map = new PSJcrNodeMap(node);
    var entries = map.entrySet();

    assertEquals(1, entries.size());
    var elements = entries.iterator();
    assertTrue(elements.hasNext());
    var entry = elements.next();
    assertEquals("title", entry.getKey());
    assertThrows(UnsupportedOperationException.class, elements::remove);
  }

  @Test
  void toStringRendersEmptyAndStringProperties() throws Exception {
    Node emptyNode = mock(Node.class);
    PropertyIterator emptyIterator = mock(PropertyIterator.class);
    when(emptyIterator.hasNext()).thenReturn(false);
    when(emptyNode.getProperties()).thenReturn(emptyIterator);
    assertEquals("{}", new PSJcrNodeMap(emptyNode).toString());

    Property property = mock(Property.class);
    when(property.getName()).thenReturn("rx:title");
    when(property.getType()).thenReturn(PropertyType.STRING);
    when(property.getString()).thenReturn("hello");
    Node node = nodeWithProperty("title", property);
    PropertyIterator iterator = iteratorWith(property);
    when(node.getProperties()).thenReturn(iterator);

    assertEquals("{title=hello}", new PSJcrNodeMap(node).toString());
  }

  @Test
  void toStringRendersBinaryPlaceholder() throws Exception {
    Property property = mock(Property.class);
    when(property.getName()).thenReturn("rx:data");
    when(property.getType()).thenReturn(PropertyType.BINARY);
    Node node = nodeWithProperty("data", property);
    PropertyIterator iterator = iteratorWith(property);
    when(node.getProperties()).thenReturn(iterator);

    assertEquals("{data=<BINARY>}", new PSJcrNodeMap(node).toString());
  }

  private static PropertyIterator iteratorWith(Property property) throws Exception {
    PropertyIterator iterator = mock(PropertyIterator.class);
    when(iterator.hasNext()).thenReturn(true, false);
    when(iterator.nextProperty()).thenReturn(property);
    when(iterator.getSize()).thenReturn(1L);
    return iterator;
  }
}
