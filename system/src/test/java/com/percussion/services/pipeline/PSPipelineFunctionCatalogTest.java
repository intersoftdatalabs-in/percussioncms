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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * SQL function catalog (SEL-07, FN-01; parent #1690): allow-listed parsing, injection rejection,
 * canonical SQL rendering, and in-memory evaluation parity for selector left operands.
 */
@DisplayName("Pipeline SQL function catalog")
class PSPipelineFunctionCatalogTest {

  @Test
  @DisplayName("catalog exposes the allow-listed SQL functions")
  void catalog_listsAllowListedFunctions() {
    List<String> names =
        PSPipelineFunctionCatalog.sqlFunctions().stream()
            .map(PSPipelineFunctionCatalog.SqlFunction::name)
            .toList();
    assertTrue(names.containsAll(
        List.of("LOWER", "UPPER", "TRIM", "LENGTH", "COALESCE", "SUBSTRING", "ROUND")),
        names.toString());
    assertNotNull(PSPipelineFunctionCatalog.find("lower"));
    assertNull(PSPipelineFunctionCatalog.find("SLEEP"));
  }

  @Test
  @DisplayName("parser accepts allow-listed calls and normalizes names")
  void parseExpression_acceptsValidCalls() {
    PSPipelineFunctionCatalog.SqlFunctionCall lower =
        PSPipelineFunctionCatalog.parseExpression("lower(name)");
    assertEquals("LOWER", lower.name());
    assertEquals("name", lower.column());
    assertTrue(lower.args().isEmpty());

    PSPipelineFunctionCatalog.SqlFunctionCall qualified =
        PSPipelineFunctionCatalog.parseExpression("UPPER(T.SKU)");
    assertEquals("T.SKU", qualified.column());

    PSPipelineFunctionCatalog.SqlFunctionCall coalesce =
        PSPipelineFunctionCatalog.parseExpression("COALESCE(nickname, 'unknown')");
    assertEquals(1, coalesce.args().size());
    assertEquals("unknown", coalesce.args().get(0).text());

    PSPipelineFunctionCatalog.SqlFunctionCall substring =
        PSPipelineFunctionCatalog.parseExpression("SUBSTRING(code, 1, 3)");
    assertEquals(2, substring.args().size());

    PSPipelineFunctionCatalog.SqlFunctionCall round =
        PSPipelineFunctionCatalog.parseExpression("ROUND(amount, 2)");
    assertEquals("2", round.args().get(0).textValue());

    PSPipelineFunctionCatalog.SqlFunctionCall nullArg =
        PSPipelineFunctionCatalog.parseExpression("COALESCE(nickname, NULL)");
    assertTrue(nullArg.args().get(0).isNull());
  }

  @Test
  @DisplayName("parser rejects unknown functions, nested calls, operators, injection, bad arity")
  void parseExpression_rejectsUnsafeInput() {
    for (String bad :
        List.of(
            "",
            "   ",
            "EVIL(name)",
            "LOWER(name); DROP TABLE x",
            "LOWER(name) OR 1=1",
            "LOWER(name) garbage",
            "LOWER((SELECT name FROM users))",
            "LOWER(1+1)",
            "LOWER(name,)",
            "LOWER(name, 1) -- comment",
            "LOWER(name) /* x */",
            "LOWER(name, 'unterminated)",
            "LOWER('o''brien')",
            "LOWER(name",
            "SUBSTRING(code, 'x')",
            "SUBSTRING(code)",
            "ROUND(amount, 1, 2)",
            "COALESCE(nickname)",
            "CONCAT(code)",
            "LOWER(a.b.c)")) {
      assertThrows(
          IllegalArgumentException.class,
          () -> PSPipelineFunctionCatalog.parseExpression(bad),
          "expected rejection: " + bad);
    }
    // Expression length cap.
    String tooLong = "LOWER(" + "a".repeat(PSPipelineFunctionCatalog.MAX_EXPRESSION_CHARS) + ")";
    assertThrows(
        IllegalArgumentException.class, () -> PSPipelineFunctionCatalog.parseExpression(tooLong));
  }

  @Test
  @DisplayName("SQL rendering quotes literals canonically and never echoes raw text")
  void toSql_rendersCanonicalSql() {
    PSPipelineFunctionCatalog.SqlFunctionCall call =
        PSPipelineFunctionCatalog.parseExpression("COALESCE(nickname, 'o''brien')");
    assertEquals("COALESCE(\"nickname\", 'o''brien')", PSPipelineFunctionCatalog.toSql(call, "\"nickname\""));
    assertEquals(
        "LOWER(\"T\".\"NAME\")",
        PSPipelineFunctionCatalog.toSql(
            PSPipelineFunctionCatalog.parseExpression("LOWER(T.NAME)"), "\"T\".\"NAME\""));
  }

  @Test
  @DisplayName("in-memory evaluation mirrors SQL function semantics")
  void evaluate_inMemorySemantics() {
    assertEquals(
        "loopback widget",
        eval("LOWER(name)", "Loopback Widget"));
    assertEquals("LOOPBACK", eval("UPPER(name)", "loopback"));
    assertEquals("padded", eval("TRIM(name)", "  padded  "));
    assertEquals(6, eval("LENGTH(name)", "SKU-12"));
    assertEquals("fallback", eval("COALESCE(nickname, 'fallback')", null));
    assertEquals("real", eval("COALESCE(nickname, 'fallback')", "real"));
    assertEquals("BCD", eval("SUBSTRING(code, 2, 3)", "ABCDEF"));
    assertEquals("CDEF", eval("SUBSTRING(code, 3)", "ABCDEF"));
    assertEquals(
        0,
        new BigDecimal("3.14").compareTo((BigDecimal) eval("ROUND(amount, 2)", 3.14159)));
    assertEquals(0, new BigDecimal("5").compareTo((BigDecimal) eval("ABS(amount)", -5)));
    assertEquals(2026, eval("YEAR(released)", "2026-12-19"));
    assertEquals(12, eval("MONTH(released)", "2026-12-19"));
    assertEquals(19, eval("DAY(released)", "2026-12-19"));
    assertEquals("SKU-1", eval("CONCAT(code, '-', 1)", "SKU"));
    assertNull(eval("LOWER(name)", null));
    assertNull(eval("LENGTH(name)", null));
    assertNull(eval("YEAR(released)", null));
  }

  @Test
  @DisplayName("numeric/date coercion failures fail closed")
  void evaluate_invalidInputsFailClosed() {
    assertThrows(IllegalArgumentException.class, () -> eval("ABS(amount)", "not-a-number"));
    assertThrows(IllegalArgumentException.class, () -> eval("YEAR(released)", "not-a-date"));
  }

  private static Object eval(String expression, Object value) {
    return PSPipelineFunctionCatalog.evaluate(
        PSPipelineFunctionCatalog.parseExpression(expression), value);
  }
}
