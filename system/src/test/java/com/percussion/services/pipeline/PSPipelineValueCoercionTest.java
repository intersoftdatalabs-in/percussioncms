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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.WhereClauseIr;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Behavior-preservation tests for the #8447 cognitive-complexity refactor of {@link
 * PSPipelineValueCoercion}: helpers extracted from {@code coerce}, {@code resolveValues} and
 * {@code flattenInto} must keep the exact pre-refactor outcomes (including fail-closed errors).
 */
@DisplayName("Pipeline value coercion and operand resolution")
class PSPipelineValueCoercionTest {

  @Test
  void coerce_nullAndStringPreserveRawValue() throws Exception {
    assertEquals(null, PSPipelineValueCoercion.coerce(null, WhereClauseIr.TYPE_NUMBER));
    Object raw = new Object();
    assertSame(raw, PSPipelineValueCoercion.coerce(raw, null));
    assertSame(raw, PSPipelineValueCoercion.coerce(raw, "  "));
    assertSame(raw, PSPipelineValueCoercion.coerce(raw, WhereClauseIr.TYPE_STRING));
  }

  @Test
  void coerce_numberFromNumberAndTrimmedText() throws Exception {
    assertEquals(
        new BigDecimal("3"), PSPipelineValueCoercion.coerce(3, WhereClauseIr.TYPE_NUMBER));
    assertEquals(
        new BigDecimal("3.50"),
        PSPipelineValueCoercion.coerce(" 3.50 ", WhereClauseIr.TYPE_NUMBER));
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineValueCoercion.coerce("not-a-number", WhereClauseIr.TYPE_NUMBER));
    assertTrue(ex.getMessage().contains("NUMBER"), ex.getMessage());
  }

  @Test
  void coerce_booleanFormsAndInvalidLiteral() throws Exception {
    assertEquals(Boolean.TRUE, PSPipelineValueCoercion.coerce(Boolean.TRUE, "BOOLEAN"));
    assertEquals(Boolean.TRUE, PSPipelineValueCoercion.coerce("true", "BOOLEAN"));
    assertEquals(Boolean.TRUE, PSPipelineValueCoercion.coerce("1", "BOOLEAN"));
    assertEquals(Boolean.FALSE, PSPipelineValueCoercion.coerce("false", "BOOLEAN"));
    assertEquals(Boolean.FALSE, PSPipelineValueCoercion.coerce("0", "BOOLEAN"));
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineValueCoercion.coerce("yes", "BOOLEAN"));
    assertTrue(ex.getMessage().contains("BOOLEAN"), ex.getMessage());
  }

  @Test
  void coerce_dateFormsAndInvalidLiteral() throws Exception {
    Timestamp ts = Timestamp.from(Instant.parse("2026-01-15T10:30:00Z"));
    assertSame(ts, PSPipelineValueCoercion.coerce(ts, "DATE"));
    assertEquals(
        new Timestamp(0L),
        PSPipelineValueCoercion.coerce(new java.util.Date(0L), "DATE"));
    assertEquals(ts, PSPipelineValueCoercion.coerce("2026-01-15T10:30:00Z", "DATE"));
    assertEquals(
        Timestamp.from(Instant.parse("2026-01-15T10:30:00Z")),
        PSPipelineValueCoercion.coerce("2026-01-15T12:30:00+02:00", "DATE"));
    assertEquals(
        Timestamp.valueOf("2026-01-15 10:30:00"),
        PSPipelineValueCoercion.coerce("2026-01-15T10:30:00", "DATE"));
    assertEquals(
        Timestamp.valueOf("2026-01-15 00:00:00"),
        PSPipelineValueCoercion.coerce("2026-01-15", "DATE"));
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class, () -> PSPipelineValueCoercion.coerce("bogus", "DATE"));
    assertTrue(ex.getMessage().contains("DATE"), ex.getMessage());
  }

  @Test
  void coerce_unsupportedValueTypeFailsClosed() {
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineValueCoercion.coerce("x", "OBJECT"));
    assertTrue(ex.getMessage().contains("Unsupported valueType"), ex.getMessage());
  }

  @Test
  void resolveValues_literalCoercesButRequestContextKeepsRuntimeType() throws Exception {
    WhereClauseIr literal = clause(WhereClauseIr.KIND_LITERAL, "=", "3");
    literal.setValueType(WhereClauseIr.TYPE_NUMBER);
    assertEquals(
        List.of(new BigDecimal("3")),
        PSPipelineValueCoercion.resolveValues(literal, PipelineExecuteRequest.empty()));

    WhereClauseIr param = clause(WhereClauseIr.KIND_PARAM, "=", "qty");
    param.setValueType(WhereClauseIr.TYPE_NUMBER);
    PipelineExecuteRequest req = PipelineExecuteRequest.ofParams(Map.of("qty", "3"));
    // Request-context sources keep server-provided runtime types (no typed coercion).
    assertEquals(List.of("3"), PSPipelineValueCoercion.resolveValues(param, req));
  }

  @Test
  void resolveValues_declaredCollectionFiltersBlanksAndCoerces() throws Exception {
    WhereClauseIr coll = clause(WhereClauseIr.KIND_COLLECTION, "IN", null);
    coll.setRightValues(Arrays.asList("1", " ", null, "2"));
    coll.setValueType(WhereClauseIr.TYPE_NUMBER);
    assertEquals(
        List.of(new BigDecimal("1"), new BigDecimal("2")),
        PSPipelineValueCoercion.resolveValues(coll, PipelineExecuteRequest.empty()));
  }

  @Test
  void resolveValues_sourceNamedCollectionFlattensParamsSkippingNulls() throws Exception {
    WhereClauseIr coll = clause(WhereClauseIr.KIND_COLLECTION, "IN", "skus");
    PipelineExecuteRequest listReq =
        PipelineExecuteRequest.ofParams(
            Map.of("skus", Arrays.asList("SKU-1", null, "SKU-2")));
    assertEquals(
        List.of("SKU-1", "SKU-2"),
        PSPipelineValueCoercion.resolveValues(coll, listReq));

    PipelineExecuteRequest arrayReq =
        PipelineExecuteRequest.ofParams(Map.of("skus", new String[] {"SKU-1", null, "SKU-9"}));
    assertEquals(
        List.of("SKU-1", "SKU-9"),
        PSPipelineValueCoercion.resolveValues(coll, arrayReq));
  }

  @Test
  void resolveValues_paramCommaSplitsOnlyForCollectionOperators() throws Exception {
    PipelineExecuteRequest req =
        PipelineExecuteRequest.ofParams(Map.of("skus", "SKU-1, SKU-2,, "));
    WhereClauseIr in = clause(WhereClauseIr.KIND_PARAM, "IN", "skus");
    assertEquals(
        List.of("SKU-1", "SKU-2"), PSPipelineValueCoercion.resolveValues(in, req));

    WhereClauseIr eq = clause(WhereClauseIr.KIND_PARAM, "=", "skus");
    assertEquals(
        List.of("SKU-1, SKU-2,, "), PSPipelineValueCoercion.resolveValues(eq, req));
  }

  @Test
  void resolveValues_trustedContextKindsAndAbsentSources() throws Exception {
    PipelineExecuteRequest req = PipelineExecuteRequest.empty();
    req.setUserContext(Map.of("name", "Loopback Widget"));
    req.setHeaders(Map.of("X-QA-Type", "workflow"));
    req.setCookies(Map.of("qaQty", "3"));
    req.setCmsItemStatus(Map.of("CONTENTSTATUS.STATEID", "3"));

    assertEquals(
        List.of("Loopback Widget"),
        PSPipelineValueCoercion.resolveValues(
            clause(WhereClauseIr.KIND_USER_CONTEXT, "=", "name"), req));
    assertEquals(
        List.of("workflow"),
        PSPipelineValueCoercion.resolveValues(
            clause(WhereClauseIr.KIND_HEADER, "=", "HTTP_X_QA_TYPE"), req));
    assertEquals(
        List.of("3"),
        PSPipelineValueCoercion.resolveValues(
            clause(WhereClauseIr.KIND_COOKIE, "=", "qaQty"), req));
    assertEquals(
        List.of("3"),
        PSPipelineValueCoercion.resolveValues(
            clause(WhereClauseIr.KIND_CMS_ITEM_STATUS, "=", "CONTENTSTATUS.STATEID"), req));
    assertEquals(
        List.of(),
        PSPipelineValueCoercion.resolveValues(
            clause(WhereClauseIr.KIND_PARAM, "=", "missing"), req));
    assertEquals(
        List.of(),
        PSPipelineValueCoercion.resolveValues(
            clause(WhereClauseIr.KIND_OTHER, "=", "x"), req));
  }

  private static WhereClauseIr clause(String rightKind, String operator, String right) {
    WhereClauseIr clause = new WhereClauseIr();
    clause.setLeftKind(WhereClauseIr.KIND_COLUMN);
    clause.setLeft("sku");
    clause.setRightKind(rightKind);
    clause.setOperator(operator);
    clause.setRight(right);
    return clause;
  }
}
