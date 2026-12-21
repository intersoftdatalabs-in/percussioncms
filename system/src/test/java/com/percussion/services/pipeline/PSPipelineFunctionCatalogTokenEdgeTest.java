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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Characterization pins for the issue-8616 behavior-preserving extraction of {@code
 * PSPipelineFunctionCatalog.splitArguments} and {@code parseLiteral}: quoted literal scanning
 * ({@code ''} escapes, embedded commas/parentheses, empty strings), NULL/numeric tokens, and
 * arity boundaries must stay byte-identical.
 */
@DisplayName("Pipeline SQL function catalog token edge cases (#8616)")
class PSPipelineFunctionCatalogTokenEdgeTest {

  @Test
  @DisplayName("quoted literals keep commas, doubled quotes, and parentheses inside one token")
  void quotedLiteralsKeepDelimiters() {
    assertEquals(
        List.of("a,b"),
        literalTexts(PSPipelineFunctionCatalog.parseExpression("COALESCE(name, 'a,b')")));

    PSPipelineFunctionCatalog.SqlFunctionCall trailingQuote =
        PSPipelineFunctionCatalog.parseExpression("COALESCE(name, 'a''')");
    assertEquals("a'", trailingQuote.args().get(0).text());

    PSPipelineFunctionCatalog.SqlFunctionCall empty =
        PSPipelineFunctionCatalog.parseExpression("COALESCE(name, '')");
    assertEquals("", empty.args().get(0).text());
    assertTrue(empty.args().get(0).quoted());

    PSPipelineFunctionCatalog.SqlFunctionCall parens =
        PSPipelineFunctionCatalog.parseExpression("COALESCE(name, 'x)(y')");
    assertEquals("x)(y", parens.args().get(0).text());

    PSPipelineFunctionCatalog.SqlFunctionCall multiple =
        PSPipelineFunctionCatalog.parseExpression("COALESCE(name, 'a''b', 'c,d', NULL)");
    assertEquals(3, multiple.args().size());
    assertEquals("a'b", multiple.args().get(0).text());
    assertEquals("c,d", multiple.args().get(1).text());
    assertTrue(multiple.args().get(2).isNull());
  }

  @Test
  @DisplayName("whitespace around name and tokens is trimmed like the legacy parser")
  void whitespaceAroundTokensIsTrimmed() {
    PSPipelineFunctionCatalog.SqlFunctionCall call =
        PSPipelineFunctionCatalog.parseExpression("  COALESCE ( name , 'x' )  ");
    assertEquals("COALESCE", call.name());
    assertEquals("name", call.column());
    assertEquals("x", call.args().get(0).text());
  }

  @Test
  @DisplayName("NULL keyword and signed decimal literals parse case-insensitively")
  void nullAndNumericLiterals() {
    PSPipelineFunctionCatalog.SqlFunctionCall nullArg =
        PSPipelineFunctionCatalog.parseExpression("coalesce(name, null)");
    assertTrue(nullArg.args().get(0).isNull());

    PSPipelineFunctionCatalog.SqlFunctionCall negative =
        PSPipelineFunctionCatalog.parseExpression("COALESCE(name, -1.5)");
    assertFalse(negative.args().get(0).quoted());
    assertEquals("-1.5", negative.args().get(0).text());
    assertEquals(0, new BigDecimal("-1.5").compareTo((BigDecimal) negative.args().get(0).value()));
  }

  @Test
  @DisplayName("COALESCE arity boundary accepts eight literals and rejects nine")
  void coalesceArityBoundary() {
    List<String> eight = new ArrayList<>();
    for (int i = 0; i < 8; i++) {
      eight.add("'v" + i + "'");
    }
    PSPipelineFunctionCatalog.SqlFunctionCall ok =
        PSPipelineFunctionCatalog.parseExpression(
            "COALESCE(name, " + String.join(", ", eight) + ")");
    assertEquals(8, ok.args().size());

    List<String> nine = new ArrayList<>(eight);
    nine.add("'v8'");
    assertThrows(
        IllegalArgumentException.class,
        () ->
            PSPipelineFunctionCatalog.parseExpression(
                "COALESCE(name, " + String.join(", ", nine) + ")"));
  }

  @Test
  @DisplayName("token splitter rejects trailing commas and unterminated quoted literals")
  void tokenSplitterRejections() {
    for (String bad :
        List.of(
            "LOWER(name, )",
            "COALESCE(name, 'a,b', )",
            "COALESCE(name, 'unterminated)",
            "COALESCE(name, 'a''b)")) {
      IllegalArgumentException ex =
          assertThrows(
              IllegalArgumentException.class,
              () -> PSPipelineFunctionCatalog.parseExpression(bad),
              bad);
      assertTrue(
          ex.getMessage().contains("Missing argument after comma")
              || ex.getMessage().contains("Unterminated string literal"),
          bad + " -> " + ex.getMessage());
    }
  }

  @Test
  @DisplayName("quoted numeric arguments are rejected for numeric-only functions")
  void quotedNumericArgumentRejected() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> PSPipelineFunctionCatalog.parseExpression("ROUND(amount, '2')"));
    assertTrue(ex.getMessage().contains("requires numeric arguments"), ex.getMessage());
  }

  private static List<String> literalTexts(PSPipelineFunctionCatalog.SqlFunctionCall call) {
    return call.args().stream().map(PSPipelineFunctionCatalog.SqlLiteral::text).toList();
  }
}
