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

package com.percussion.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.design.objectstore.PSConditional;
import com.percussion.design.objectstore.PSDateLiteral;
import com.percussion.design.objectstore.PSDisplayTextLiteral;
import com.percussion.design.objectstore.PSLiteralSet;
import com.percussion.design.objectstore.PSNumericLiteral;
import com.percussion.design.objectstore.PSTextLiteral;
import com.percussion.error.PSEvaluationException;
import com.percussion.util.PSCollection;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.math.BigDecimal;
import java.text.DecimalFormat;
import java.util.Date;
import java.util.List;
import org.apache.commons.lang3.time.FastDateFormat;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests pinning the current (pre-refactor) semantics of the private comparison
 * evaluators in {@link PSConditionalEvaluator} that were extracted into helpers for issue
 * #9377.
 *
 * <p>These tests live in their own class and reach the private static evaluators by
 * reflection. Cases are chosen where the literal-set semantics restored by #9279 coincide
 * with the behavior pinned for the #9377 helper extraction (non-member IN/NOTIN and
 * out-of-range BETWEEN/NOTBETWEEN), so the assertions pin observable behavior of the
 * restored membership/range computation.
 */
class PSConditionalEvaluatorBehaviorTest {

  @Test
  void numericScalarComparisons() throws Exception {
    Object ten = new BigDecimal(10);
    Object twenty = new BigDecimal(20);

    assertTrue(makeComparable2Obj(ten, new BigDecimal(10), PSConditionalEvaluator.OPCODE_EQUALS));
    assertFalse(makeComparable2Obj(ten, twenty, PSConditionalEvaluator.OPCODE_EQUALS));
    assertFalse(makeComparable2Obj(ten, new BigDecimal(10), PSConditionalEvaluator.OPCODE_NOTEQUALS));
    assertTrue(makeComparable2Obj(ten, twenty, PSConditionalEvaluator.OPCODE_NOTEQUALS));
    assertTrue(makeComparable2Obj(ten, twenty, PSConditionalEvaluator.OPCODE_LESSTHAN));
    assertFalse(makeComparable2Obj(ten, twenty, PSConditionalEvaluator.OPCODE_GREATERTHAN));
    assertTrue(makeComparable2Obj(twenty, ten, PSConditionalEvaluator.OPCODE_GREATERTHANOREQUALS));
    assertTrue(makeComparable2Obj(ten, new BigDecimal(10), PSConditionalEvaluator.OPCODE_LESSTHANOREQUALS));
  }

  @Test
  void stringScalarComparisons() throws Exception {
    assertTrue(makeComparable2Obj("abc", "abc", PSConditionalEvaluator.OPCODE_EQUALS));
    assertFalse(makeComparable2Obj("abc", "abd", PSConditionalEvaluator.OPCODE_EQUALS));
    assertTrue(makeComparable2Obj("abc", "abd", PSConditionalEvaluator.OPCODE_NOTEQUALS));
    assertTrue(makeComparable2Obj("abc", "abd", PSConditionalEvaluator.OPCODE_LESSTHAN));
    assertTrue(makeComparable2Obj("abd", "abc", PSConditionalEvaluator.OPCODE_GREATERTHANOREQUALS));
  }

  @Test
  void dateScalarComparisons() throws Exception {
    Date earlier = new Date(1000);
    Date later = new Date(2000);

    assertTrue(makeComparable2Obj(earlier, later, PSConditionalEvaluator.OPCODE_LESSTHAN));
    assertFalse(makeComparable2Obj(earlier, later, PSConditionalEvaluator.OPCODE_EQUALS));
    assertTrue(makeComparable2Obj(earlier, new Date(1000), PSConditionalEvaluator.OPCODE_EQUALS));
    assertTrue(makeComparable2Obj(later, earlier, PSConditionalEvaluator.OPCODE_GREATERTHAN));
  }

  @Test
  void nullOperatorsFollowLeftType() throws Exception {
    // Java-null and empty-string left operands are null for ISNULL purposes.
    assertTrue(makeComparable2Obj(null, "x", PSConditionalEvaluator.OPCODE_ISNULL));
    assertFalse(makeComparable2Obj(null, "x", PSConditionalEvaluator.OPCODE_ISNOTNULL));
    assertTrue(makeComparable2Obj("", "x", PSConditionalEvaluator.OPCODE_ISNULL));
    assertFalse(makeComparable2Obj("", "x", PSConditionalEvaluator.OPCODE_ISNOTNULL));

    // Non-null left operands invert the result.
    assertFalse(makeComparable2Obj("x", "x", PSConditionalEvaluator.OPCODE_ISNULL));
    assertTrue(makeComparable2Obj("x", "x", PSConditionalEvaluator.OPCODE_ISNOTNULL));
    assertTrue(makeComparable2Obj(new BigDecimal(1), "x", PSConditionalEvaluator.OPCODE_ISNOTNULL));
  }

  @Test
  void betweenRequiresExactlyTwoRightItems() throws Exception {
    PSLiteralSet three = numericSet(10, 20, 30);
    assertThrows(
        PSEvaluationException.class,
        () -> makeComparable2Obj(new BigDecimal(5), three, PSConditionalEvaluator.OPCODE_BETWEEN));
    assertThrows(
        PSEvaluationException.class,
        () ->
            makeComparable2Obj(new BigDecimal(5), three, PSConditionalEvaluator.OPCODE_NOTBETWEEN));

    // Out-of-range values agree between the current set stub and true range semantics.
    assertFalse(
        makeComparable2Obj(
            new BigDecimal(5), numericSet(10, 20), PSConditionalEvaluator.OPCODE_BETWEEN));
    assertTrue(
        makeComparable2Obj(
            new BigDecimal(5), numericSet(10, 20), PSConditionalEvaluator.OPCODE_NOTBETWEEN));
  }

  @Test
  void numericSetMembershipForNonMember() throws Exception {
    assertFalse(
        makeComparable2Obj(new BigDecimal(99), numericSet(10, 20), PSConditionalEvaluator.OPCODE_IN));
    assertTrue(
        makeComparable2Obj(
            new BigDecimal(99), numericSet(10, 20), PSConditionalEvaluator.OPCODE_NOTIN));
  }

  @Test
  void textSetMembershipViaMakeComparable2Obj() throws Exception {
    PSLiteralSet textSet = new PSLiteralSet(PSTextLiteral.class);
    textSet.add(new PSTextLiteral("1000"));
    textSet.add(new PSTextLiteral("2000"));

    assertTrue(makeComparable2Obj("1000", textSet, PSConditionalEvaluator.OPCODE_IN));
    assertFalse(makeComparable2Obj("1000", textSet, PSConditionalEvaluator.OPCODE_NOTIN));
    assertFalse(makeComparable2Obj("9999", textSet, PSConditionalEvaluator.OPCODE_IN));
    assertTrue(makeComparable2Obj("9999", textSet, PSConditionalEvaluator.OPCODE_NOTIN));
  }

  @Test
  void textSetDirectMembershipByLiteralKind() throws Exception {
    PSLiteralSet textSet = new PSLiteralSet(PSTextLiteral.class);
    textSet.add(new PSTextLiteral("1000"));
    textSet.add(new PSTextLiteral("2000"));
    assertTrue(compareWithTextSet(PSConditionalEvaluator.OPCODE_IN, "2000", textSet));
    assertFalse(compareWithTextSet(PSConditionalEvaluator.OPCODE_NOTIN, "2000", textSet));
    assertFalse(compareWithTextSet(PSConditionalEvaluator.OPCODE_IN, "9999", textSet));
    assertTrue(compareWithTextSet(PSConditionalEvaluator.OPCODE_NOTIN, "9999", textSet));

    // Numeric literals render via BigDecimal.toString().
    assertTrue(compareWithTextSet(PSConditionalEvaluator.OPCODE_IN, "1000", numericSet(1000, 2000)));

    // Date literals render via Date.toString().
    Date day = new Date(1000);
    PSLiteralSet dateSet = new PSLiteralSet(PSDateLiteral.class);
    dateSet.add(new PSDateLiteral(day, FastDateFormat.getInstance()));
    assertTrue(compareWithTextSet(PSConditionalEvaluator.OPCODE_IN, day.toString(), dateSet));
    assertFalse(compareWithTextSet(PSConditionalEvaluator.OPCODE_NOTIN, day.toString(), dateSet));
  }

  @Test
  void textSetRejectsWrongOperatorEmptySetAndUnknownLiteralKind() {
    PSLiteralSet textSet = new PSLiteralSet(PSTextLiteral.class);
    textSet.add(new PSTextLiteral("1000"));

    assertThrows(
        PSEvaluationException.class,
        () -> compareWithTextSet(PSConditionalEvaluator.OPCODE_EQUALS, "1000", textSet));
    assertThrows(
        PSEvaluationException.class,
        () -> compareWithTextSet(PSConditionalEvaluator.OPCODE_BETWEEN, "1000", textSet));

    PSLiteralSet empty = new PSLiteralSet(PSTextLiteral.class);
    assertThrows(
        PSEvaluationException.class,
        () -> compareWithTextSet(PSConditionalEvaluator.OPCODE_IN, "1000", empty));

    PSLiteralSet displaySet = new PSLiteralSet(PSDisplayTextLiteral.class);
    displaySet.add(new PSDisplayTextLiteral("display", "value"));
    assertThrows(
        PSEvaluationException.class,
        () -> compareWithTextSet(PSConditionalEvaluator.OPCODE_IN, "value", displaySet));
  }

  @Test
  void numericSetDirectValidationAndOutOfRangeBetween() throws Exception {
    PSLiteralSet set = numericSet(10, 20);

    assertThrows(
        PSEvaluationException.class,
        () ->
            compareWithNumericSet(
                PSConditionalEvaluator.OPCODE_EQUALS, new BigDecimal(10), set, null));

    PSLiteralSet empty = new PSLiteralSet(PSNumericLiteral.class);
    assertThrows(
        PSEvaluationException.class,
        () ->
            compareWithNumericSet(
                PSConditionalEvaluator.OPCODE_IN, new BigDecimal(10), empty, null));

    assertThrows(
        PSEvaluationException.class,
        () ->
            compareWithNumericSet(
                PSConditionalEvaluator.OPCODE_BETWEEN, new BigDecimal(5), numericSet(10), null));
    assertThrows(
        PSEvaluationException.class,
        () ->
            compareWithNumericSet(
                PSConditionalEvaluator.OPCODE_NOTBETWEEN,
                new BigDecimal(5),
                numericSet(10, 20, 30),
                null));

    // Out-of-range values agree between the current set stub and true range semantics.
    assertFalse(
        compareWithNumericSet(
            PSConditionalEvaluator.OPCODE_BETWEEN, new BigDecimal(5), set, null));
    assertTrue(
        compareWithNumericSet(
            PSConditionalEvaluator.OPCODE_NOTBETWEEN, new BigDecimal(5), set, null));
    assertFalse(
        compareWithNumericSet(PSConditionalEvaluator.OPCODE_IN, new BigDecimal(99), set, null));
    assertTrue(
        compareWithNumericSet(PSConditionalEvaluator.OPCODE_NOTIN, new BigDecimal(99), set, null));
  }

  @Test
  void numericSetDirectTextBoundDateConversionPath() throws Exception {
    // A date left operand with a text-literal set and a date format exercises the
    // convertTextLiteralToDate preparation and bound-conversion helpers.
    FastDateFormat format = FastDateFormat.getInstance("yyyy.MM.dd");
    PSLiteralSet textSet = new PSLiteralSet(PSTextLiteral.class);
    textSet.add(new PSTextLiteral("1999.08.12"));
    textSet.add(new PSTextLiteral("1999.08.13"));

    Date left = format.parse("1990.01.01");
    assertFalse(
        compareWithNumericSet(PSConditionalEvaluator.OPCODE_BETWEEN, left, textSet, format));
    assertTrue(
        compareWithNumericSet(PSConditionalEvaluator.OPCODE_NOTBETWEEN, left, textSet, format));
  }

  @Test
  void numericSetDirectStringLeftParsedWithDateFormat() throws Exception {
    // A string left operand with a date-literal set and a date format exercises the
    // parse-left branch of the preparation helper. Since #9279 restored the stubbed
    // BETWEEN comparison, an unparseable string (which falls through with the original
    // left value) now fails with the declared PSEvaluationException from the data
    // converter instead of the former stubbed NOTBETWEEN outcome.
    FastDateFormat format = FastDateFormat.getInstance("yyyy.MM.dd");
    PSLiteralSet dateSet = new PSLiteralSet(PSDateLiteral.class);
    dateSet.add(new PSDateLiteral(new Date(1000), format));
    dateSet.add(new PSDateLiteral(new Date(2000), format));

    assertThrows(
        PSEvaluationException.class,
        () ->
            compareWithNumericSet(
                PSConditionalEvaluator.OPCODE_NOTBETWEEN, "not-a-date", dateSet, format));
    assertThrows(
        PSEvaluationException.class,
        () ->
            compareWithNumericSet(
                PSConditionalEvaluator.OPCODE_BETWEEN, "not-a-date", dateSet, format));

    // A parseable string is converted to a date by the preparation helper and then
    // evaluated with true range semantics.
    PSLiteralSet parseableSet = new PSLiteralSet(PSDateLiteral.class);
    parseableSet.add(new PSDateLiteral(format.parse("1999.08.12"), format));
    parseableSet.add(new PSDateLiteral(format.parse("1999.08.13"), format));

    assertTrue(
        compareWithNumericSet(
            PSConditionalEvaluator.OPCODE_BETWEEN, "1999.08.12", parseableSet, format));
    assertFalse(
        compareWithNumericSet(
            PSConditionalEvaluator.OPCODE_NOTBETWEEN, "1999.08.12", parseableSet, format));
    assertFalse(
        compareWithNumericSet(
            PSConditionalEvaluator.OPCODE_BETWEEN, "1990.01.01", parseableSet, format));
    assertTrue(
        compareWithNumericSet(
            PSConditionalEvaluator.OPCODE_NOTBETWEEN, "1990.01.01", parseableSet, format));
  }

  @Test
  void intOpBoolMapsEveryConditionalOperator() throws Exception {
    assertEquals(PSConditionalEvaluator.OPCODE_EQUALS, intOpBool(PSConditional.OPTYPE_EQUALS));
    assertEquals(PSConditionalEvaluator.OPCODE_NOTEQUALS, intOpBool(PSConditional.OPTYPE_NOTEQUALS));
    assertEquals(PSConditionalEvaluator.OPCODE_LESSTHAN, intOpBool(PSConditional.OPTYPE_LESSTHAN));
    assertEquals(
        PSConditionalEvaluator.OPCODE_LESSTHANOREQUALS,
        intOpBool(PSConditional.OPTYPE_LESSTHANOREQUALS));
    assertEquals(
        PSConditionalEvaluator.OPCODE_GREATERTHAN, intOpBool(PSConditional.OPTYPE_GREATERTHAN));
    assertEquals(
        PSConditionalEvaluator.OPCODE_GREATERTHANOREQUALS,
        intOpBool(PSConditional.OPTYPE_GREATERTHANOREQUALS));
    assertEquals(PSConditionalEvaluator.OPCODE_ISNULL, intOpBool(PSConditional.OPTYPE_ISNULL));
    assertEquals(PSConditionalEvaluator.OPCODE_ISNOTNULL, intOpBool(PSConditional.OPTYPE_ISNOTNULL));
    assertEquals(PSConditionalEvaluator.OPCODE_BETWEEN, intOpBool(PSConditional.OPTYPE_BETWEEN));
    assertEquals(
        PSConditionalEvaluator.OPCODE_NOTBETWEEN, intOpBool(PSConditional.OPTYPE_NOTBETWEEN));
    assertEquals(PSConditionalEvaluator.OPCODE_IN, intOpBool(PSConditional.OPTYPE_IN));
    assertEquals(PSConditionalEvaluator.OPCODE_NOTIN, intOpBool(PSConditional.OPTYPE_NOTIN));
    assertEquals(PSConditionalEvaluator.OPCODE_LIKE, intOpBool(PSConditional.OPTYPE_LIKE));
    assertEquals(PSConditionalEvaluator.OPCODE_NOTLIKE, intOpBool(PSConditional.OPTYPE_NOTLIKE));
    assertEquals(PSConditionalEvaluator.OPCODE_AND, intOpBool(PSConditional.OPBOOL_AND));
    assertEquals(PSConditionalEvaluator.OPCODE_OR, intOpBool(PSConditional.OPBOOL_OR));

    // lookup remains case-insensitive
    assertEquals(
        PSConditionalEvaluator.OPCODE_BETWEEN, intOpBool(PSConditional.OPTYPE_BETWEEN.toLowerCase()));

    assertThrows(IllegalArgumentException.class, () -> intOpBool("no-such-operator"));
  }

  @Test
  void tokenizeRejectsWrongCollectionMemberType() {
    PSCollection<Object> wrong = new PSCollection<>(String.class);
    wrong.add("not-a-conditional");
    IllegalArgumentException error =
        assertThrows(IllegalArgumentException.class, () -> new PSConditionalEvaluator(wrong));
    assertTrue(error.getMessage().contains("coll bad content type, Conditional Handler: "));
  }

  @Test
  void emptyListPairMembershipAndBetweenShape() throws Exception {
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            List.of(), List.of(), PSConditionalEvaluator.OPCODE_IN));
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            List.of(), List.of(), PSConditionalEvaluator.OPCODE_NOTIN));
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            List.of(), List.of(), PSConditionalEvaluator.OPCODE_EQUALS));
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            List.of(), List.of(), PSConditionalEvaluator.OPCODE_NOTEQUALS));

    assertThrows(
        PSEvaluationException.class,
        () ->
            PSConditionalEvaluator.makeComparable2(
                List.of("a"), List.of("b"), PSConditionalEvaluator.OPCODE_BETWEEN));
  }

  private static PSLiteralSet numericSet(long... values) {
    PSLiteralSet set = new PSLiteralSet(PSNumericLiteral.class);
    DecimalFormat format = new DecimalFormat();
    for (long value : values) {
      set.add(new PSNumericLiteral(new BigDecimal(value), format));
    }
    return set;
  }

  private static int intOpBool(String opType) throws Exception {
    PSCollection<PSConditional> empty = new PSCollection<>(PSConditional.class);
    PSConditionalEvaluator evaluator = new PSConditionalEvaluator(empty);
    Method method = PSConditionalEvaluator.class.getDeclaredMethod("intOpBool", String.class);
    method.setAccessible(true);
    try {
      return (Integer) method.invoke(evaluator, opType);
    } catch (InvocationTargetException e) {
      throw unwrap(e);
    }
  }

  private static boolean makeComparable2Obj(Object left, Object right, int opCode) throws Exception {
    return invokeBoolean("makeComparable2Obj", left, right, opCode);
  }

  private static boolean compareWithTextSet(int opCode, Object left, Object right) throws Exception {
    return invokeBoolean("compareWithTextSet", opCode, left, right);
  }

  private static boolean compareWithNumericSet(int opCode, Object left, Object right, FastDateFormat dateFormat)
      throws Exception {
    Method method =
        PSConditionalEvaluator.class.getDeclaredMethod(
            "compareWithNumericSet", int.class, Object.class, Object.class, FastDateFormat.class);
    method.setAccessible(true);
    try {
      return (Boolean) method.invoke(null, opCode, left, right, dateFormat);
    } catch (InvocationTargetException e) {
      throw unwrap(e);
    }
  }

  private static boolean invokeBoolean(String methodName, Object... args) throws Exception {
    Class<?>[] types = new Class<?>[args.length];
    for (int i = 0; i < args.length; i++) {
      types[i] = (args[i] instanceof Integer) ? int.class : Object.class;
    }
    Method method = PSConditionalEvaluator.class.getDeclaredMethod(methodName, types);
    method.setAccessible(true);
    try {
      return (Boolean) method.invoke(null, args);
    } catch (InvocationTargetException e) {
      throw unwrap(e);
    }
  }

  private static Exception unwrap(InvocationTargetException e) {
    Throwable cause = e.getCause();
    return (cause instanceof Exception exception) ? exception : e;
  }
}
