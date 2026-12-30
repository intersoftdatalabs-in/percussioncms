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
package com.percussion.webservices.transformation.converter;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.webservices.common.Reference;
import com.percussion.webservices.transformation.impl.PSTransformerFactory;
import java.util.List;
import java.util.Set;
import org.apache.commons.beanutils.Converter;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Hermetic coverage for the JAXB list request conversion path (issue #9594).
 *
 * <p>JAX-WS/JAXB generated request types expose {@code List} getters (for example
 * {@code SaveItemsRequest.getPSItem()}), but {@link PSArrayToListConverter} historically accepted
 * array sources only and rejected every list with "value must be of type array". These tests pin
 * the list, array, empty and null inputs for the list/set converters registered by {@link
 * PSTransformerFactory}, plus the {@code ChildField} wrapper unwrapping in {@link
 * PSContentTypeSummaryChildConverter}.
 */
@Tag("UnitTest")
class PSArrayToListConverterTest {

  private static com.percussion.webservices.content.PSItemStatus wsItemStatus(long id) {
    var status = new com.percussion.webservices.content.PSItemStatus();
    status.setId(id);
    status.setDidCheckout(Boolean.TRUE);
    status.setDidTransition(Boolean.FALSE);
    var fromState = new Reference();
    fromState.setId(7L);
    fromState.setName("Draft");
    status.setFromState(fromState);
    return status;
  }

  private static void assertConvertedItemStatus(Object converted) {
    var serverStatus = assertInstanceOfItemStatus(converted);
    assertEquals(new PSLegacyGuid(301L).getContentId(), serverStatus.getId());
    assertTrue(serverStatus.isDidCheckout());
    assertEquals(Boolean.FALSE, serverStatus.isDidTransition() ? Boolean.TRUE : Boolean.FALSE);
    assertEquals(7L, serverStatus.getFromStateId());
    assertEquals("Draft", serverStatus.getFromState());
  }

  private static com.percussion.services.content.data.PSItemStatus assertInstanceOfItemStatus(
      Object converted) {
    assertNotNull(converted);
    assertTrue(
        converted instanceof com.percussion.services.content.data.PSItemStatus,
        "expected server PSItemStatus but got " + converted.getClass().getName());
    return (com.percussion.services.content.data.PSItemStatus) converted;
  }

  @Test
  void listInputIsConvertedElementWise() {
    Converter converter = PSTransformerFactory.getInstance().getConverter(List.class);

    Object converted = converter.convert(List.class, List.of(wsItemStatus(301L)));

    assertTrue(converted instanceof List<?>);
    List<?> result = (List<?>) converted;
    assertEquals(1, result.size());
    assertConvertedItemStatus(result.get(0));
  }

  @Test
  void arrayInputIsStillConvertedForBackwardCompatibility() {
    Converter converter = PSTransformerFactory.getInstance().getConverter(List.class);
    var arrayInput =
        new com.percussion.webservices.content.PSItemStatus[] {wsItemStatus(301L)};

    Object converted = converter.convert(List.class, arrayInput);

    assertTrue(converted instanceof List<?>);
    List<?> result = (List<?>) converted;
    assertEquals(1, result.size());
    assertConvertedItemStatus(result.get(0));
  }

  @Test
  void emptyListInputConvertsToEmptyList() {
    Converter converter = PSTransformerFactory.getInstance().getConverter(List.class);

    Object converted = converter.convert(List.class, List.of());

    assertNotNull(converted);
    assertTrue(converted instanceof List<?>);
    assertTrue(((List<?>) converted).isEmpty());
  }

  @Test
  void nullInputConvertsToNull() {
    Converter converter = PSTransformerFactory.getInstance().getConverter(List.class);

    assertNull(converter.convert(List.class, null));
  }

  @Test
  void nonCollectionNonArrayInputIsRejected() {
    Converter converter = PSTransformerFactory.getInstance().getConverter(List.class);

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> converter.convert(List.class, "not-a-collection"));
    assertEquals("value must be of type array or Collection", ex.getMessage());
  }

  @Test
  void setConverterAcceptsListInput() {
    Converter converter = PSTransformerFactory.getInstance().getConverter(Set.class);

    Object converted = converter.convert(Set.class, List.of(wsItemStatus(301L)));

    assertTrue(converted instanceof Set<?>);
    Set<?> result = (Set<?>) converted;
    assertEquals(1, result.size());
    assertConvertedItemStatus(result.iterator().next());
  }

  @Test
  void contentTypeSummaryChildConverterUnwrapsChildFieldList() {
    Converter converter =
        PSTransformerFactory.getInstance()
            .getConverter(com.percussion.webservices.content.PSContentTypeSummaryChild.class);
    var orig = new com.percussion.webservices.content.PSContentTypeSummaryChild();
    orig.setName("child1");
    orig.setChildField(new com.percussion.webservices.content.PSContentTypeSummaryChild.ChildField());

    Object converted =
        converter.convert(com.percussion.services.content.data.PSContentTypeSummaryChild.class, orig);

    var dest = (com.percussion.services.content.data.PSContentTypeSummaryChild) converted;
    assertEquals("child1", dest.getName());
    assertNotNull(dest.getChildFields());
    assertTrue(dest.getChildFields().isEmpty());
  }

  @Test
  void contentTypeSummaryChildConverterHandlesMissingChildField() {
    Converter converter =
        PSTransformerFactory.getInstance()
            .getConverter(com.percussion.webservices.content.PSContentTypeSummaryChild.class);
    var orig = new com.percussion.webservices.content.PSContentTypeSummaryChild();
    orig.setName("child1");

    Object converted =
        converter.convert(com.percussion.services.content.data.PSContentTypeSummaryChild.class, orig);

    var dest = (com.percussion.services.content.data.PSContentTypeSummaryChild) converted;
    assertEquals("child1", dest.getName());
    assertNotNull(dest.getChildFields());
    assertTrue(dest.getChildFields().isEmpty());
  }
}
