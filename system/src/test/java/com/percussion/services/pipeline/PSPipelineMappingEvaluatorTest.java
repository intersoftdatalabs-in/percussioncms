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

import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Conditional mappings + safe built-in mapper transforms (MAP-04/MAP-05, CND-01/CND-02,
 * FN-01..FN-03; parent #1690).
 */
@DisplayName("Pipeline mapping evaluator (conditions + transforms)")
class PSPipelineMappingEvaluatorTest {

  @AfterEach
  void clearTestUdfs() {
    PSPipelineUdfRegistry.clear();
  }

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

  @Test
  @DisplayName("transforms: multi-field computed expressions (FN-02/FN-03, Scenario P1 total)")
  void applyTransform_argumentDrivenTransforms() {
    assertEquals(
        0,
        new BigDecimal("6")
            .compareTo(
                (BigDecimal)
                    PSPipelineMappingEvaluator.applyTransform(
                        "multiply", List.of("2", "3"), null)));
    assertEquals(
        0,
        new BigDecimal("7.5")
            .compareTo(
                (BigDecimal)
                    PSPipelineMappingEvaluator.applyTransform(
                        "multiply", List.of("2.5", "3"), null)));
    assertEquals(
        0,
        new BigDecimal("5")
            .compareTo(
                (BigDecimal)
                    PSPipelineMappingEvaluator.applyTransform("add", List.of("2", "3"), null)));
    assertEquals(
        0,
        new BigDecimal("-1")
            .compareTo(
                (BigDecimal)
                    PSPipelineMappingEvaluator.applyTransform(
                        "subtract", List.of("2", "3"), null)));
    assertEquals(
        0,
        new BigDecimal("1.5")
            .compareTo(
                (BigDecimal)
                    PSPipelineMappingEvaluator.applyTransform(
                        "divide", List.of("3", "2"), null)));
    assertNull(
        PSPipelineMappingEvaluator.applyTransform(
            "multiply", List.of("field:qty", "field:price"), 0, Map.of("qty", 3), null));
    assertEquals("fallback", PSPipelineMappingEvaluator.applyTransform("coalesce", List.of("", "fallback"), null));
    assertEquals("real", PSPipelineMappingEvaluator.applyTransform("coalesce", List.of("x"), "real"));
    assertEquals("PRE-SKU", PSPipelineMappingEvaluator.applyTransform("concat", List.of("PRE-", "SKU"), null));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            PSPipelineMappingEvaluator.applyTransform(
                "multiply", List.of("not-numeric", "2"), null));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            PSPipelineMappingEvaluator.applyTransform("divide", List.of("1", "0"), null));
  }

  @Test
  @DisplayName("transforms: Value-system operands resolve from row and trusted request context (VAL-07)")
  void applyTransform_valueSystemOperandsResolve() {
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("qty", 3);
    row.put("price", "2.50");
    row.put("sku", "SKU-1");
    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setParams(Map.of("code", "ABC"));
    req.setUserContext(Map.of("name", "nate"));
    req.setHeaders(Map.of("X-QA-Type", "workflow"));
    req.setCookies(Map.of("session", "s1"));
    req.setCmsItemStatus(Map.of("CONTENTSTATUS.STATEID", "2"));

    assertEquals(
        0,
        new BigDecimal("7.50")
            .compareTo(
                (BigDecimal)
                    PSPipelineMappingEvaluator.applyTransform(
                        "multiply",
                        List.of("field:qty", "field:price"),
                        null,
                        row,
                        req)));
    assertEquals(
        "SKU-1-ABC-nate",
        PSPipelineMappingEvaluator.applyTransform(
            "concat",
            List.of("field:sku", "literal:-", "param:code", "literal:-", "user:name"),
            null,
            row,
            req));
    assertEquals(
        "ABC",
        PSPipelineMappingEvaluator.applyTransform(
            "coalesce", List.of("field:missing", "param:code"), null, row, req));
    assertEquals(
        "workflow",
        PSPipelineMappingEvaluator.applyTransform(
            "concat", List.of("header:X-QA-Type"), null, row, req));
    assertEquals(
        "s1",
        PSPipelineMappingEvaluator.applyTransform(
            "concat", List.of("cookie:session"), null, row, req));
    assertEquals(
        "2",
        PSPipelineMappingEvaluator.applyTransform(
            "concat", List.of("cms:CONTENTSTATUS.STATEID"), null, row, req));
    // Nested source paths (a.b / a/b) traverse structured row values.
    Map<String, Object> nestedRow = Map.of("pricing", Map.of("price", 12), "qty", 2);
    assertEquals(
        0,
        new BigDecimal("24")
            .compareTo(
                (BigDecimal)
                    PSPipelineMappingEvaluator.applyTransform(
                        "multiply",
                        List.of("field:pricing.price", "field:qty"),
                        null,
                        nestedRow,
                        PipelineExecuteRequest.empty())));
    assertEquals(
        "12",
        PSPipelineMappingEvaluator.applyTransform(
            "concat",
            List.of("field:pricing/price"),
            null,
            nestedRow,
            PipelineExecuteRequest.empty()));
    // Missing request operand resolves null; coalesce falls through to the next argument.
    assertEquals(
        "fallback",
        PSPipelineMappingEvaluator.applyTransform(
            "coalesce", List.of("param:absent", "literal:fallback"), null, row, req));
  }

  @Test
  @DisplayName("literal: operand payload preserves whitespace (#8551)")
  void literalOperand_preservesWhitespace() {
    assertEquals(
        "field: ",
        PSPipelineMappingEvaluator.applyTransform(
            "concat", List.of("literal:field: "), null, Map.of(), PipelineExecuteRequest.empty()));
    assertEquals(
        "  -",
        PSPipelineMappingEvaluator.applyTransform(
            "concat", List.of("literal:  -"), null, Map.of(), PipelineExecuteRequest.empty()));
    // Empty / whitespace-only literal payloads are valid values (not missing operand names).
    PSPipelineMappingEvaluator.validateTransform("concat", List.of("literal:", "literal: "));
    assertEquals(
        " ",
        PSPipelineMappingEvaluator.applyTransform(
            "concat", List.of("literal:", "literal: "), null, Map.of(), PipelineExecuteRequest.empty()));
    assertEquals(
        "ab",
        PSPipelineMappingEvaluator.applyTransform(
            "replace", List.of("x", "literal:"), "axb", Map.of(), PipelineExecuteRequest.empty()));
  }

  @Test
  @DisplayName("validation rejects empty operand names, bad CMS refs, and unknown UDFs")
  void validateTransform_operandAndUdfValidation() {
    assertThrows(
        IllegalArgumentException.class,
        () -> PSPipelineMappingEvaluator.validateTransform("concat", List.of("field:")));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            PSPipelineMappingEvaluator.validateTransform(
                "concat", List.of("cms:BOGUS.COLUMN")));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            PSPipelineMappingEvaluator.validateTransform(
                "concat", List.of("param:")));
    // Valid operand tokens pass for the new transforms.
    PSPipelineMappingEvaluator.validateTransform(
        "concat", List.of("field:sku", "param:code", "cms:CONTENTSTATUS.STATEID"));
    assertFalse(PSPipelineMappingEvaluator.isSupportedTransform("shout"));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSPipelineMappingEvaluator.validateTransform("unknownUdf", List.of()));
  }

  @Test
  @DisplayName("registered custom UDF is validated and invoked with value, args, and context (FN-02)")
  void registeredUdf_invokedWithValueArgsAndContext() {
    PSPipelineUdfRegistry.register(
        new PSPipelineUdfRegistry.UdfDescriptor(
            "shout", null, "Upper-case with suffix from args/context", 1, 1, false),
        (value, args, context, request) ->
            String.valueOf(value).toUpperCase()
                + args.get(0)
                + (context.get("sku") != null ? context.get("sku") : ""));
    assertTrue(PSPipelineMappingEvaluator.isSupportedTransform("shout"));
    PSPipelineMappingEvaluator.validateTransform("shout", List.of("!"));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSPipelineMappingEvaluator.validateTransform("shout", List.of()));
    assertEquals(
        "HI!SKU-1",
        PSPipelineMappingEvaluator.applyTransform(
            "shout", List.of("!"), "hi", Map.of("sku", "SKU-1"), PipelineExecuteRequest.empty()));
    // Wrong runtime arity fails closed too.
    assertThrows(
        IllegalArgumentException.class,
        () ->
            PSPipelineMappingEvaluator.applyTransform(
                "shout", List.of("a", "b"), "hi", Map.of(), PipelineExecuteRequest.empty()));
  }
}
