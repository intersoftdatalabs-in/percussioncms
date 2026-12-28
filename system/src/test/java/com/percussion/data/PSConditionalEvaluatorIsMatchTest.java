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

package com.percussion.data;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.design.objectstore.PSConditional;
import com.percussion.design.objectstore.PSCgiVariable;
import com.percussion.design.objectstore.PSTextLiteral;
import com.percussion.server.PSRequest;
import com.percussion.util.PSCollection;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for the restored multi-conditional tokenization in {@link
 * PSConditionalEvaluator} (Erlang BLOCK #3, PR #9350): AND-immediate / deferred-OR emission gives
 * AND higher precedence than OR, and unary operators (IS NULL / IS NOT NULL) skip the value token.
 *
 * <p>Binary conditionals use text literals on both sides (the literal extractor returns the
 * literal, which the comparison helpers unwrap). Unary conditionals use CGI variables backed by
 * request attributes, because the unary branch in {@code isMatch} inspects the extracted scalar
 * directly (absent attribute extracts as {@code null}).
 */
class PSConditionalEvaluatorIsMatchTest {

  /** {@code A OR B AND C} must evaluate as {@code A OR (B AND C)}. */
  @Test
  void andHasPrecedenceOverOr() throws Exception {
    // true OR (true AND false) = true; left-to-right (true OR true) AND false would be false.
    assertTrue(evaluate(eq(true, "OR"), eq(true, "AND"), eq(false, null)));
    assertTrue(evaluate(eq(false, "OR"), eq(true, "AND"), eq(true, null)));
    assertFalse(evaluate(eq(false, "OR"), eq(true, "AND"), eq(false, null)));
    assertFalse(evaluate(eq(false, "OR"), eq(false, "AND"), eq(true, null)));
  }

  /** {@code A AND B OR C} must evaluate as {@code (A AND B) OR C}. */
  @Test
  void andBeforeOr() throws Exception {
    assertTrue(evaluate(eq(true, "AND"), eq(false, "OR"), eq(true, null)));
    assertFalse(evaluate(eq(true, "AND"), eq(false, "OR"), eq(false, null)));
    assertTrue(evaluate(eq(false, "AND"), eq(true, "OR"), eq(true, null)));
  }

  @Test
  void chainedAndAndOr() throws Exception {
    assertTrue(evaluate(eq(true, "AND"), eq(true, "AND"), eq(true, null)));
    assertFalse(evaluate(eq(true, "AND"), eq(false, "AND"), eq(true, null)));
    assertTrue(evaluate(eq(false, "OR"), eq(false, "OR"), eq(true, null)));
    assertFalse(evaluate(eq(false, "OR"), eq(false, "OR"), eq(false, null)));
  }

  /** Unary conditionals mixed with binary ones exercise the tokenize unary branch. */
  @Test
  void unaryMixedWithBinary() throws Exception {
    // true AND (absent IS NULL) = true
    assertTrue(
        evaluateWithCgi(Map.of(), eq(true, "AND"), unary("field", PSConditional.OPTYPE_ISNULL, null)));
    // true AND ("x" IS NULL) = false
    assertFalse(
        evaluateWithCgi(
            Map.of("field", "x"), eq(true, "AND"), unary("field", PSConditional.OPTYPE_ISNULL, null)));
    // ("x" IS NOT NULL) OR false = true
    assertTrue(
        evaluateWithCgi(
            Map.of("field", "x"), unary("field", PSConditional.OPTYPE_ISNOTNULL, "OR"), eq(false, null)));
    // (absent IS NOT NULL) OR false = false
    assertFalse(
        evaluateWithCgi(
            Map.of(), unary("field", PSConditional.OPTYPE_ISNOTNULL, "OR"), eq(false, null)));
  }

  @Test
  void unaryAloneAndEmptyConditionals() throws Exception {
    assertTrue(evaluateWithCgi(Map.of(), unary("field", PSConditional.OPTYPE_ISNULL, null)));
    assertTrue(
        evaluateWithCgi(Map.of("field", ""), unary("field", PSConditional.OPTYPE_ISNULL, null)));
    assertFalse(evaluateWithCgi(Map.of(), unary("field", PSConditional.OPTYPE_ISNOTNULL, null)));
    assertTrue(
        evaluateWithCgi(Map.of("field", "x"), unary("field", PSConditional.OPTYPE_ISNOTNULL, null)));
    assertTrue(evaluate(eq(true, null)));
    assertFalse(evaluate(eq(false, null)));

    PSCollection empty = new PSCollection(PSConditional.class);
    assertTrue(new PSConditionalEvaluator(empty).isMatch(data(Map.of())));
  }

  /** Builds a binary equality conditional that evaluates to {@code result}. */
  private static PSConditional eq(boolean result, String bool) {
    PSTextLiteral one = new PSTextLiteral("1");
    PSTextLiteral two = new PSTextLiteral("2");
    return new PSConditional(
        one, PSConditional.OPTYPE_EQUALS, result ? one : two, bool == null ? "AND" : bool);
  }

  /** Builds a unary IS NULL / IS NOT NULL conditional over the named CGI variable. */
  private static PSConditional unary(String varName, String op, String bool) {
    return new PSConditional(
        new PSCgiVariable(varName), op, null, bool == null ? "AND" : bool);
  }

  private static boolean evaluate(PSConditional... conditionals) throws Exception {
    return evaluateWithCgi(Map.of(), conditionals);
  }

  private static boolean evaluateWithCgi(
      Map<String, String> cgiVars, PSConditional... conditionals) throws Exception {
    PSCollection coll = new PSCollection(PSConditional.class);
    for (PSConditional conditional : conditionals) {
      coll.addElement(conditional);
    }
    return new PSConditionalEvaluator(coll).isMatch(data(cgiVars));
  }

  private static PSExecutionData data(Map<String, String> cgiVars) {
    PSRequest request = new PSRequest(null, null, null, null);
    cgiVars.forEach(request::setCgiVariable);
    return new PSExecutionData(null, null, request);
  }
}
