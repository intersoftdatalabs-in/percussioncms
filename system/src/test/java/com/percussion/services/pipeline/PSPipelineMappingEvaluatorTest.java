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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Conditional mappings + safe built-in mapper transforms (MAP-04/MAP-05, CND-01/CND-02,
 * FN-01..FN-03; parent #1690).
 */
@DisplayName("Pipeline mapping evaluator (conditions + transforms)")
class PSPipelineMappingEvaluatorTest {

  @Test
  @DisplayName("transforms: string built-ins and identity")
  void applyTransform_stringBuiltins() {
    assertEquals(
        "LOOPBACK WIDGET",
        PSPipelineMappingEvaluator.applyTransform("upper", List.of(), "Loopback Widget"));
    assertEquals(
        "loopback widget",
        PSPipelineMappingEvaluator.applyTransform("LOWER", List.of(), "Loopback Widget"));
    assertEquals(
        "padded", PSPipelineMappingEvaluator.applyTransform("trim", List.of(), "  padded  "));
    assertEquals(
        "Loopback Widget",
        PSPipelineMappingEvaluator.applyTransform("title", List.of(), "loopback widget"));
    assertEquals(
        "loopback-widget", PSPipelineMappingEvaluator.applyTransform("slug", List.of(), "Loopback Widget!"));
    assertEquals(5, PSPipelineMappingEvaluator.applyTransform("length", List.of(), "12345"));
    assertEquals("same", PSPipelineMappingEvaluator.applyTransform(null, List.of(), "same"));
    assertEquals("same", PSPipelineMappingEvaluator.applyTransform("identity", List.of(), "same"));
    assertEquals(42, PSPipelineMappingEvaluator.applyTransform("identity", List.of(), 42));
  }

  @Test
  @DisplayName("transforms: argument built-ins")
  void applyTransform_argumentBuiltins() {
    assertEquals(
        "fallback", PSPipelineMappingEvaluator.applyTransform("default", List.of("fallback"), null));
    assertEquals(
        "fallback",
        PSPipelineMappingEvaluator.applyTransform("default", List.of("fallback"), "  "));
    assertEquals(
        "real", PSPipelineMappingEvaluator.applyTransform("default", List.of("fallback"), "real"));
    assertEquals(
        "PRE-SKU-1", PSPipelineMappingEvaluator.applyTransform("prefix", List.of("PRE-"), "SKU-1"));
    assertEquals(
        "SKU-1!", PSPipelineMappingEvaluator.applyTransform("suffix", List.of("!"), "SKU-1"));
    assertEquals(
        "SKU-9",
        PSPipelineMappingEvaluator.applyTransform("replace", List.of("1", "9"), "SKU-1"));
    assertEquals(
        "PRE-", PSPipelineMappingEvaluator.applyTransform("prefix", List.of("PRE-"), null));
  }

  @Test
  @DisplayName("transforms: null passthrough for value transforms")
  void applyTransform_nullPassthrough() {
    assertNull(PSPipelineMappingEvaluator.applyTransform("upper", List.of(), null));
    assertNull(PSPipelineMappingEvaluator.applyTransform("slug", List.of(), null));
    assertNull(PSPipelineMappingEvaluator.applyTransform("length", List.of(), null));
    assertNull(
        PSPipelineMappingEvaluator.applyTransform("replace", List.of("a", "b"), null));
  }

  @Test
  @DisplayName("transforms: unknown names and bad argument shapes fail closed")
  void validateTransform_failsClosed() {
    assertThrows(
        IllegalArgumentException.class,
        () -> PSPipelineMappingEvaluator.validateTransform("evalScript", List.of()));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSPipelineMappingEvaluator.validateTransform("upper", List.of("extra")));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSPipelineMappingEvaluator.validateTransform("default", List.of()));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSPipelineMappingEvaluator.validateTransform("replace", List.of("only")));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSPipelineMappingEvaluator.validateTransform("replace", List.of("", "x")));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSPipelineMappingEvaluator.validateTransform("prefix", java.util.Arrays.asList((String) null)));
    assertTrue(PSPipelineMappingEvaluator.isSupportedTransform(" Upper "));
    assertTrue(PSPipelineMappingEvaluator.isSupportedTransform(""));
    assertFalse(PSPipelineMappingEvaluator.isSupportedTransform("concatAll"));
  }

  @Test
  @DisplayName("conditions: blank always applies; predicates over the source row")
  void matchesCondition_rowPredicates() {
    Map<String, Object> row = Map.of("sku", "SKU-1", "qty", 7, "name", "Loopback Widget");
    assertTrue(PSPipelineMappingEvaluator.matchesCondition(null, row));
    assertTrue(PSPipelineMappingEvaluator.matchesCondition("  ", row));
    assertTrue(PSPipelineMappingEvaluator.matchesCondition("qty > 5", row));
    assertFalse(PSPipelineMappingEvaluator.matchesCondition("qty > 9", row));
    assertTrue(PSPipelineMappingEvaluator.matchesCondition("sku == 'SKU-1'", row));
    assertTrue(PSPipelineMappingEvaluator.matchesCondition("sku != 'SKU-2'", row));
    assertTrue(PSPipelineMappingEvaluator.matchesCondition("name contains Widget", row));
    assertTrue(PSPipelineMappingEvaluator.matchesCondition("qty exists", row));
    assertFalse(PSPipelineMappingEvaluator.matchesCondition("missing exists", row));
    assertTrue(PSPipelineMappingEvaluator.matchesCondition("missing notExists", row));
    // Absent subjects never satisfy comparisons.
    assertFalse(PSPipelineMappingEvaluator.matchesCondition("missing == 'x'", row));
  }

  @Test
  @DisplayName("conditions: malformed expressions fail closed")
  void validateCondition_failsClosed() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> PSPipelineMappingEvaluator.validateCondition("qty >> 5"));
    assertTrue(ex.getMessage().contains("Invalid mapping condition"), ex.getMessage());
    assertThrows(
        IllegalArgumentException.class,
        () -> PSPipelineMappingEvaluator.validateCondition("qty"));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            PSPipelineMappingEvaluator.matchesCondition(
                "qty ~ 5", Map.of("qty", 1)));
  }
}
