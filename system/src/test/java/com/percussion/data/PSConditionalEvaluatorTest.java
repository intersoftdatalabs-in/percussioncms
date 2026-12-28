/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

import static org.junit.jupiter.api.Assertions.*;

import com.percussion.design.objectstore.PSDateLiteral;
import com.percussion.design.objectstore.PSLiteral;
import com.percussion.design.objectstore.PSLiteralSet;
import com.percussion.design.objectstore.PSNumericLiteral;
import com.percussion.design.objectstore.PSTextLiteral;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.apache.commons.lang3.time.FastDateFormat;
import org.junit.jupiter.api.Test;

/**
 * The PSConditionalEvaluatorTest class is for unit test of PSConditionalEvaluator class.
 *
 * @author Jian Huang
 * @version 1.0
 * @since 1.0
 */
public class PSConditionalEvaluatorTest {

  @Test
  public void testMakeComparable2Number() throws Exception {
    // only BigDecimal works for type Number
    java.math.BigDecimal left = new java.math.BigDecimal(10);
    java.math.BigDecimal right = new java.math.BigDecimal(10);

    testTheseCases(left, right);
    testLikeCase(left, right, false, true);
    testEqualCase(left, right);
    testNormalCases(left, right);

    // let left = BigDecimal, right = numiric set, date set, and text set
    java.text.DecimalFormat format = new java.text.DecimalFormat();
    java.math.BigDecimal numOne = new java.math.BigDecimal(10);
    java.math.BigDecimal numTwo = new java.math.BigDecimal(10);

    PSNumericLiteral num1 = new PSNumericLiteral(numOne, format);
    PSNumericLiteral num2 = new PSNumericLiteral(numTwo, format);

    PSLiteralSet literalSet =
        new PSLiteralSet(com.percussion.design.objectstore.PSNumericLiteral.class);
    literalSet.add(num1);
    literalSet.add(num2);

    testLiteralSet(left, literalSet);

    java.util.Date date = new java.util.Date(10);
    FastDateFormat dateFormat = FastDateFormat.getInstance();
    PSDateLiteral day = new PSDateLiteral(date, dateFormat);

    PSLiteralSet dateLiteralSet =
        new PSLiteralSet(com.percussion.design.objectstore.PSDateLiteral.class);
    dateLiteralSet.add(day);
    dateLiteralSet.add(day);

    testLiteralSet(left, dateLiteralSet);

    String left1 = "10";
    String right1 = "10";
    PSTextLiteral text1 = new PSTextLiteral(left1);
    PSTextLiteral text2 = new PSTextLiteral(right1);

    PSLiteralSet textLiteralSet =
        new PSLiteralSet(com.percussion.design.objectstore.PSTextLiteral.class);
    textLiteralSet.add(text1);
    textLiteralSet.add(text2);

    testLiteralSet(left, textLiteralSet);

    // let left = BigDecimal, right = date
    java.util.Date rightDate = new java.util.Date(10);
    testTheseCases(left, rightDate);
    testLikeCase(left, rightDate, false, true);
    testEqualCase(left, rightDate);
    testNormalCases(left, rightDate);

    // let left = BigDecimal, right = String
    String numInString = "10";
    testTheseCases(left, numInString);
    testLikeCase(left, numInString, false, true);
    testEqualCase(left, numInString);
    testNormalCases(left, numInString);

    // let left = BigDecimal, right = PSNumericLiteral
    testTheseCases(left, num1);
    testLikeCase(left, num1, false, true);
    testEqualCase(left, num1);
    testNormalCases(left, num1);

    // let left = BigDecimal, right = PSDateLiteral
    PSDateLiteral dateLiteral = new PSDateLiteral(rightDate, dateFormat);
    testTheseCases(left, dateLiteral);
    testLikeCase(left, dateLiteral, false, true);
    testEqualCase(left, dateLiteral);
    testNormalCases(left, dateLiteral);

    // let left = BigDecimal, right = PSTextLiteral
    PSTextLiteral textLiteral = new PSTextLiteral("10");
    testTheseCases(left, textLiteral);
    testLikeCase(left, textLiteral, false, true);
    testEqualCase(left, textLiteral);
    testNormalCases(left, textLiteral);

    // let left or right = null
    testEqualNullCase(left, null);
    testEqualNullCase(null, right);
    testNormalCases(null, null);
  }

  @Test
  public void testMakeComparable2Date() throws Exception {
    java.util.Date left = new java.util.Date(1000);
    java.util.Date right = new java.util.Date(2000);

    testTheseCases(left, right);
    testLikeCase(left, right, false, false);
    testEqualCase(left, left);
    testNormalCases(left, right);

    // let left = date, right = date set, numeric set, text set
    FastDateFormat format = FastDateFormat.getInstance();
    PSDateLiteral day1 = new PSDateLiteral(left, format);
    PSDateLiteral day2 = new PSDateLiteral(right, format);

    PSLiteralSet literalSet =
        new PSLiteralSet(com.percussion.design.objectstore.PSDateLiteral.class);
    literalSet.add(day1);
    literalSet.add(day2);

    testLiteralSet(left, literalSet);

    java.text.DecimalFormat numFormat = new java.text.DecimalFormat();
    java.math.BigDecimal numOne = new java.math.BigDecimal(1000);
    PSNumericLiteral num1 = new PSNumericLiteral(numOne, numFormat);

    literalSet = new PSLiteralSet(com.percussion.design.objectstore.PSNumericLiteral.class);
    literalSet.add(num1);
    literalSet.add(num1);

    testLiteralSet(left, literalSet);

    String left1 = "1000";
    // left1 = "This will not work";
    // left1 = "1999.08.12 AD at 12:33:44";
    PSTextLiteral text1 = new PSTextLiteral(left1);

    PSLiteralSet textLiteralSet =
        new PSLiteralSet(com.percussion.design.objectstore.PSTextLiteral.class);
    textLiteralSet.add(text1);
    textLiteralSet.add(text1);

    // testLiteralSet(left, textLiteralSet);

    // let left = date, right = PSDateLiteral
    testTheseCases(left, day1);
    testLikeCase(left, day1, false, true);
    testEqualCase(left, day1);
    testNormalCases(left, day2);

    // let left = date, right = numeric
    java.math.BigDecimal rightNum = new java.math.BigDecimal(1000);
    testTheseCases(left, rightNum);
    testLikeCase(left, rightNum, false, true);
    testEqualCase(left, rightNum);
    testNormalCases(left, rightNum);

    // let left = date, right = PSNumericLiteral
    PSNumericLiteral numLiteral = new PSNumericLiteral(rightNum, numFormat);
    testTheseCases(left, numLiteral);
    testLikeCase(left, numLiteral, false, true);
    testEqualCase(left, numLiteral);
    testNormalCases(left, numLiteral);

    // let left = date, right = String, cannot compare normally
    // date format example: 1996.07.10 AD at 15:08:56
    String dateString = "1996.07.10 AD at 15:08:56";
    testNormalCases(left, dateString);
    testTheseCases(left, dateString);
    testLikeCase(left, dateString, false, false);

    // let left = date, right = PSTextLiteral
    PSTextLiteral textLiteral = new PSTextLiteral(dateString);
    testTheseCases(left, textLiteral);
    testLikeCase(left, textLiteral, false, false);
    testNormalCases(left, textLiteral);

    // test either side in null case
    testEqualNullCase(left, null);
    testEqualNullCase(null, right);
  }

  @Test
  public void testMakeComparable2String() throws Exception {
    String left = "This is a test";
    String right = "This is only a test";

    testTheseCases(left, right);
    // testLikeCase(left, right);
    testEqualCase(left, left);

    // let left = String, right = text set
    left = "1000";
    right = "2000";
    PSTextLiteral text1 = new PSTextLiteral(left);
    PSTextLiteral text2 = new PSTextLiteral(right);

    PSLiteralSet literalSet =
        new PSLiteralSet(com.percussion.design.objectstore.PSTextLiteral.class);
    literalSet.add(text1);
    literalSet.add(text2);

    testTextLiteralSet(left, literalSet);

    // let left = String, right = numeric
    java.math.BigDecimal rightNum = new java.math.BigDecimal(1000);
    testTheseCases(left, rightNum);
    testLikeCase(left, rightNum, false, true);
    testEqualCase(left, rightNum);
    testNormalCases(left, rightNum);

    // let left = String, right = PSNumericLiteral
    java.text.DecimalFormat format = new java.text.DecimalFormat();
    PSNumericLiteral numLiteral = new PSNumericLiteral(rightNum, format);
    testTheseCases(left, numLiteral);
    testEqualCase(left, numLiteral);
    testNormalCases(left, numLiteral);

    // let left = String, right = PSDateLiteral,
    java.util.Date oneDay = new java.util.Date(1000);
    String pattern = "yyyy.MM.dd";
    FastDateFormat dateFormat = FastDateFormat.getInstance(pattern);
    PSDateLiteral dateLiteral = new PSDateLiteral(oneDay, dateFormat);

    String myString = "1999.08.12 AD at 14:02:44"; // in pattern
    PSTextLiteral myText = new PSTextLiteral(myString);

    testNormalCasesInverse(myString, dateLiteral);

    // let left = String, right = date
    testTheseCases(myString, oneDay);
    testLikeCase(myString, oneDay, false, false);
    testNormalCasesInverse(myString, oneDay);

    // let left = String, right = PSTextLiteral
    PSTextLiteral textLiteral = new PSTextLiteral("1000");
    testTheseCases(left, textLiteral);
    testEqualCase(left, textLiteral);
    testNormalCases(left, textLiteral);
  }

  @Test
  public void testMakeComparable2PSDateLiteral() throws Exception {
    String pattern = "yyyy.MM.dd G";
    FastDateFormat format = FastDateFormat.getInstance(pattern);
    java.util.Date now = new java.util.Date(1000);
    java.util.Date then = new java.util.Date(2000);

    PSDateLiteral left = new PSDateLiteral(now, format);
    PSDateLiteral right = new PSDateLiteral(then, format);

    testTheseCases(left, right);
    testLikeCase(left, right, false, false);
    testEqualCase(left, left);
    testNormalCases(left, right);

    // let left = PSDateLiteral, right = date set, number set, text set
    PSLiteralSet literalSet =
        new PSLiteralSet(com.percussion.design.objectstore.PSDateLiteral.class);
    literalSet.add(left);
    literalSet.add(right);

    testLiteralSet(left, literalSet);

    java.math.BigDecimal num = new java.math.BigDecimal(1000);
    java.text.DecimalFormat numFormat = new java.text.DecimalFormat();
    PSNumericLiteral rightNum = new PSNumericLiteral(num, numFormat);
    literalSet = new PSLiteralSet(com.percussion.design.objectstore.PSNumericLiteral.class);
    literalSet.add(rightNum);
    literalSet.add(rightNum);

    testLiteralSet(left, literalSet);

    PSTextLiteral text1 = new PSTextLiteral("2000.01.01 BC");
    PSTextLiteral text2 = new PSTextLiteral("2000.01.01 AD");
    literalSet = new PSLiteralSet(com.percussion.design.objectstore.PSTextLiteral.class);
    literalSet.add(text1);
    literalSet.add(text2);

    // testTextLiteralSet(left, literalSet);

    // let left = PSDateLiteral, right = numeric
    testTheseCases(left, num);
    testLikeCase(left, num, false, true);
    testEqualCase(left, num);
    testNormalCases(left, num);

    // let left = PSDateLiteral, right = PSNumericLiteral
    testTheseCases(left, rightNum);
    testLikeCase(left, rightNum, false, true);
    testEqualCase(left, rightNum);
    testNormalCases(left, rightNum);

    // let left = PSDateLiteral, right = date
    testTheseCases(left, now);
    testLikeCase(left, now, false, true);
    testEqualCase(left, now);
    testNormalCases(left, now);

    // let left = PSDateLiteral, right = String or PSTextLiteral
    java.util.Date oneDay = new java.util.Date(1000);
    // pattern = "yyyy.MM.dd G 'at' HH:mm:ss";
    FastDateFormat dateFormat = FastDateFormat.getInstance(pattern);
    PSDateLiteral dateLiteral = new PSDateLiteral(oneDay, dateFormat);

    String myString = "1999.08.12 AD at 14:02:44"; // in pattern
    PSTextLiteral myText = new PSTextLiteral(myString);

    testNormalCases(dateLiteral, myString);
    testNormalCases(dateLiteral, myText);
  }

  @Test
  public void testMakeComparable2PSNumericLiteral() throws Exception {
    java.text.DecimalFormat format = new java.text.DecimalFormat();
    java.math.BigDecimal numOne = new java.math.BigDecimal(10);
    java.math.BigDecimal numTwo = new java.math.BigDecimal(10);

    PSNumericLiteral left = new PSNumericLiteral(numOne, format);
    PSNumericLiteral right = new PSNumericLiteral(numTwo, format);

    testTheseCases(left, right);
    testLikeCase(left, right, false, true);
    testEqualCase(left, left);
    testNormalCases(left, right);

    // let left = PSNumericLiteral, right = numeric set
    PSLiteralSet literalSet =
        new PSLiteralSet(com.percussion.design.objectstore.PSNumericLiteral.class);
    literalSet.add(left);
    literalSet.add(right);

    testLiteralSet(left, literalSet);

    // let left = PSNumericLiteral, right = numeric
    testTheseCases(left, numOne);
    testLikeCase(left, numOne, false, true);
    testEqualCase(left, numOne);
    testNormalCases(left, numOne);

    // let left = PSNumericLiteral, right = date
    java.util.Date now = new java.util.Date(10);
    testTheseCases(left, now);
    testLikeCase(left, now, false, true);
    testEqualCase(left, now);
    testNormalCases(left, now);

    // let left = PSNumericLiteral, right = PSDateLiteral
    FastDateFormat dateFormat = FastDateFormat.getInstance();
    PSDateLiteral day = new PSDateLiteral(now, dateFormat);
    testTheseCases(left, day);
    testLikeCase(left, day, false, true);
    testEqualCase(left, day);
    testNormalCases(left, day);

    // let left = PSNumericLiteral, right = String
    String numString = "10";
    testTheseCases(left, numString);
    testLikeCase(left, numString, false, true);
    testEqualCase(left, numString);
    testNormalCases(left, numString);

    // let left = PSNumericLiteral, right = PSTextliteral
    PSTextLiteral text = new PSTextLiteral(numString);
    testTheseCases(left, text);
    testLikeCase(left, text, false, true);
    testEqualCase(left, text);
    testNormalCases(left, text);

    testNullNullCase(null, null);
  }

  @Test
  public void testMakeComparable2PSTextLiteral() throws Exception {
    PSTextLiteral left = new PSTextLiteral("This is a test");
    PSTextLiteral right = new PSTextLiteral("This is only a test");

    testTheseCases(left, right);
    testEqualCase(left, left);
    testNormalCases(left, left);

    // let left = PSTextLiteral, right = text set
    PSLiteralSet literalSet =
        new PSLiteralSet(com.percussion.design.objectstore.PSTextLiteral.class);
    literalSet.add(left);
    literalSet.add(right);

    testTextLiteralSet(left, literalSet);

    // let left = PSTextLiteral, right = String
    String rightString = "This is a test";
    testTheseCases(left, rightString);
    testEqualCase(left, rightString);

    // let left = PSTextLiteral, right = numeric
    PSTextLiteral text = new PSTextLiteral("10");
    java.math.BigDecimal num = new java.math.BigDecimal(10);
    testTheseCases(text, num);
    testEqualCase(text, num);
    testNormalCases(text, num);

    // let left = PSTextLiteral, right = PSNumericLiteral
    java.text.DecimalFormat format = new java.text.DecimalFormat();
    PSNumericLiteral numLiteral = new PSNumericLiteral(num, format);
    testTheseCases(text, numLiteral);
    testEqualCase(text, numLiteral);
    testNormalCases(text, numLiteral);

    // let left = PSTextLiteral, right = PSDateLiteral
    java.util.Date oneDay = new java.util.Date(1000);
    String pattern = "yyyy.MM.dd G 'at' HH:mm:ss";
    FastDateFormat dateFormat = FastDateFormat.getInstance(pattern);
    PSDateLiteral dateLiteral = new PSDateLiteral(oneDay, dateFormat);

    String myString = "1999.08.12 AD at 14:02:44"; // in pattern
    PSTextLiteral myText = new PSTextLiteral(myString);

    testNormalCasesInverse(myText, dateLiteral);

    // let left = PSTextLiteral, right = date
    testNormalCasesInverse(myText, oneDay);
  }

  @Test
  public void testMakeComparable2Lists() throws Exception {
    ArrayList<Object> left = new ArrayList<>();
    ArrayList<Object> right = new ArrayList<>();

    // both empty
    testIsNull(left, right);
    testEqualCase(right, right);
    testLikeCase(left, right, false, true);

    left.add("abc");
    left.add("abcd");
    left.add("abcde");

    // same list
    testIsNotNull(left, left);
    testEqualCase(left, left);
    testLikeCase(left, left, false, true);

    // one empty
    testIsNotNull(left, right);
    testNotEqualCase(left, right);
    testNotLikeCase(left, right);

    // same size different values
    right.add("abc");
    right.add("abcd");
    right.add("abcdx");
    testIsNotNull(left, right);
    testNotEqualCase(left, right);
    testLikeCase(left, right, false, true);

    // different size
    right.add("abcde");
    right.add("abcdef");
    testNotEqualCase(left, right);
    testLikeCase(left, right, false, true);

    // between case
    left.clear();
    right.clear();

    left.add(Integer.valueOf(1));
    right.add(Integer.valueOf(0));
    right.add(Integer.valueOf(2));
    testBetweenCase(left, right);
    testLikeCase(left, right, false, false);

    right.add(Integer.valueOf(1));
    testLikeCase(left, right, false, true);

    // greater than
    left.clear();
    right.clear();

    left.add(Integer.valueOf(2));
    right.add(Integer.valueOf(0));
    testGreaterThan(left, right);

    // less than
    left.clear();
    right.clear();

    left.add(Integer.valueOf(1));
    right.add(Integer.valueOf(2));
    testLessThan(left, right);
    testLikeCase(left, right, false, false);
  }

  /**
   * Regression (Erlang review 6524444166, PR #9350): a singular value tested against an empty
   * list/set must evaluate membership (IN=false, NOTIN=true) instead of throwing
   * IndexOutOfBoundsException from getDateFormat().
   */
  @Test
  public void testInNotInEmptyListAndSet() throws Exception {
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            "a", List.of(), PSConditionalEvaluator.OPCODE_IN));
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            "a", List.of(), PSConditionalEvaluator.OPCODE_NOTIN));

    PSLiteralSet emptySet = new PSLiteralSet(PSLiteral.class);
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            "a", emptySet, PSConditionalEvaluator.OPCODE_IN));
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            "a", emptySet, PSConditionalEvaluator.OPCODE_NOTIN));
  }

  /**
   * Regression (Erlang review 6524444166, PR #9350): empty-string (DATATYPE_NULLTEXT) elements in
   * a list must convert to text literals so membership evaluates instead of throwing
   * ClassCastException (or a wrong-type PSEvaluationException for a leading empty element).
   */
  @Test
  public void testInNotInListWithEmptyStringElements() throws Exception {
    // trailing empty element
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            "a", List.of("a", ""), PSConditionalEvaluator.OPCODE_IN));
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            "a", List.of("a", ""), PSConditionalEvaluator.OPCODE_NOTIN));
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            "", List.of("a", ""), PSConditionalEvaluator.OPCODE_IN));
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            "b", List.of("a", ""), PSConditionalEvaluator.OPCODE_IN));
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            "b", List.of("a", ""), PSConditionalEvaluator.OPCODE_NOTIN));

    // only an empty element
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            "", List.of(""), PSConditionalEvaluator.OPCODE_IN));
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            "a", List.of(""), PSConditionalEvaluator.OPCODE_IN));
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            "a", List.of(""), PSConditionalEvaluator.OPCODE_NOTIN));

    // leading empty element (set type must normalize to TEXTSET)
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            "a", List.of("", "a"), PSConditionalEvaluator.OPCODE_IN));
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            "", List.of("", "a"), PSConditionalEvaluator.OPCODE_IN));
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            "a", List.of("", "a"), PSConditionalEvaluator.OPCODE_NOTIN));

    // null element represents DB null (""), same as an empty string
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            "", Arrays.asList("a", null), PSConditionalEvaluator.OPCODE_IN));
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            "a", Arrays.asList("a", null), PSConditionalEvaluator.OPCODE_IN));
  }

  /**
   * Regression (Erlang re-review 6524686145 follow-up, PR #9350): a decimal {@code double} list
   * element must convert through the canonical string form ({@code BigDecimal.valueOf}), matching
   * the scalar conversion, so {@code 0.1 IN [0.1]} is true. The exact-binary {@code
   * BigDecimal(double)} form made it false.
   */
  @Test
  public void testInNotInDecimalDoubleList() throws Exception {
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            0.1, List.of(0.1), PSConditionalEvaluator.OPCODE_IN));
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            0.1, List.of(0.1), PSConditionalEvaluator.OPCODE_NOTIN));
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            0.1, List.of(0.2), PSConditionalEvaluator.OPCODE_IN));
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            0.1, List.of(0.2), PSConditionalEvaluator.OPCODE_NOTIN));
    // exact-binary-representable control stays true
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            1.5, List.of(1.5), PSConditionalEvaluator.OPCODE_IN));
  }

  /**
   * Regression (Erlang re-review follow-up, PR #9350): a null DB element (represented as {@code ""}
   * / {@code PSTextLiteral}) in a numeric-first list must not abort membership evaluation with an
   * unchecked {@link ClassCastException}; it evaluates consistently with the empty-string handling
   * for text sets.
   */
  @Test
  public void testInNotInMixedNumericNullList() throws Exception {
    // '' matches the null element: IN true / NOTIN false (evaluates, no ClassCastException)
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            "", Arrays.asList(1, null), PSConditionalEvaluator.OPCODE_IN));
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            "", Arrays.asList(1, null), PSConditionalEvaluator.OPCODE_NOTIN));
    // numeric members/non-members still evaluate against the numeric element
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            1, Arrays.asList(1, null), PSConditionalEvaluator.OPCODE_IN));
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            2, Arrays.asList(1, null), PSConditionalEvaluator.OPCODE_IN));
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            2, Arrays.asList(1, null), PSConditionalEvaluator.OPCODE_NOTIN));
    // leading null element: numeric match later in the list still evaluates
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            1, Arrays.asList(null, 1), PSConditionalEvaluator.OPCODE_IN));
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            "", Arrays.asList(null, 1), PSConditionalEvaluator.OPCODE_IN));
    // empty-string element in a numeric-first list behaves the same as a null element
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            "", Arrays.asList(1, ""), PSConditionalEvaluator.OPCODE_IN));
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            1, Arrays.asList(1, ""), PSConditionalEvaluator.OPCODE_IN));
  }

  /**
   * Regression (Erlang BLOCK #3, PR #9350): a {@code PSDateLiteral} left operand tested against a
   * list whose leading element is null (DB null, converted to an empty text literal) must
   * evaluate membership against the remaining elements instead of aborting when the empty
   * element is routed through the text-to-date conversion branch.
   */
  @Test
  public void testInNotInDateLiteralListWithLeadingNullElement() throws Exception {
    java.util.Date d = new java.util.Date(1000);
    java.util.Date other = new java.util.Date(2000);
    FastDateFormat fmt = FastDateFormat.getInstance("yyyy.MM.dd");

    // exact reproduced shape: PSDateLiteral IN [null, sameDate]
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            new PSDateLiteral(d, fmt),
            Arrays.asList(null, d),
            PSConditionalEvaluator.OPCODE_IN));
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            new PSDateLiteral(d, fmt),
            Arrays.asList(null, d),
            PSConditionalEvaluator.OPCODE_NOTIN));

    // raw Date control with the same leading-null shape
    assertTrue(
        PSConditionalEvaluator.makeComparable2(d, Arrays.asList(null, d), PSConditionalEvaluator.OPCODE_IN));

    // leading empty-string element behaves the same as a leading null element
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            new PSDateLiteral(d, fmt),
            Arrays.asList("", d),
            PSConditionalEvaluator.OPCODE_IN));

    // non-member date still evaluates (false), it does not abort on the null element
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            new PSDateLiteral(d, fmt),
            Arrays.asList(null, other),
            PSConditionalEvaluator.OPCODE_IN));
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            new PSDateLiteral(d, fmt),
            Arrays.asList(null, other),
            PSConditionalEvaluator.OPCODE_NOTIN));
  }

  /**
   * Regression (Erlang BLOCK #4, PR #9350): a null element in a left-hand list compared to a
   * non-null right-hand list must preserve null handling (evaluate false / declared
   * PSEvaluationException) instead of regressing to an unchecked NullPointerException from
   * routing DATATYPE_NULL through the right operand's TEXT type.
   */
  @Test
  public void testEqualsListWithNullElementDoesNotThrowNpe() throws Exception {
    // exact reproduced shape
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            Arrays.asList((Object) null), List.of("a"), PSConditionalEvaluator.OPCODE_EQUALS));

    // numeric right operand took the same unchecked path via compare()
    assertFalse(
        PSConditionalEvaluator.makeComparable2(
            Arrays.asList((Object) null), List.of(1), PSConditionalEvaluator.OPCODE_EQUALS));

    // both elements null still compares as nulls
    assertTrue(
        PSConditionalEvaluator.makeComparable2(
            Arrays.asList((Object) null),
            Arrays.asList((Object) null),
            PSConditionalEvaluator.OPCODE_EQUALS));
  }

  /** BETWEEN against an empty set must fail with the declared PSEvaluationException, not IOOBE. */
  @Test
  public void testBetweenEmptySetThrowsDeclaredException() {
    PSLiteralSet emptySet = new PSLiteralSet(PSLiteral.class);
    assertThrows(
        com.percussion.error.PSEvaluationException.class,
        () ->
            PSConditionalEvaluator.makeComparable2(
                "a", emptySet, PSConditionalEvaluator.OPCODE_BETWEEN));
    assertThrows(
        com.percussion.error.PSEvaluationException.class,
        () ->
            PSConditionalEvaluator.makeComparable2(
                "a", List.of(), PSConditionalEvaluator.OPCODE_BETWEEN));
  }

  private void testTheseCases(Object left, Object right) {
    int intOp = PSConditionalEvaluator.OPCODE_IN;
    boolean didThrow = false;
    try {
      PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(!didThrow);

    intOp = PSConditionalEvaluator.OPCODE_BETWEEN;
    didThrow = false;
    try {
      PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow);

    intOp = PSConditionalEvaluator.OPCODE_ISNULL;
    didThrow = false;
    try {
      PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(!didThrow);
  }

  private void testIsNull(Object left, Object right) {
    int intOp = PSConditionalEvaluator.OPCODE_ISNULL;
    boolean didThrow = false;
    boolean result = false;

    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow == false);
    assertTrue(result == true);
  }

  private void testIsNotNull(Object left, Object right) {
    int intOp = PSConditionalEvaluator.OPCODE_ISNOTNULL;
    boolean didThrow = false;
    boolean result = false;

    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow == false);
    assertTrue(result == true);
  }

  private void testLikeCase(Object left, Object right, boolean expectThrow, boolean expectResult) {
    int intOp = PSConditionalEvaluator.OPCODE_LIKE;
    boolean didThrow = false;
    boolean result = false;

    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }

    assertTrue(didThrow == expectThrow);
    assertTrue(result == expectResult);
  }

  private void testNotLikeCase(Object left, Object right) {
    int intOp = PSConditionalEvaluator.OPCODE_NOTLIKE;
    boolean didThrow = false;
    boolean result = false;
    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow == false);
    assertTrue(result == true);
  }

  private void testBetweenCase(Object left, Object right) {
    int intOp = PSConditionalEvaluator.OPCODE_BETWEEN;
    boolean didThrow = false;
    boolean result = false;
    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow == false);
    assertTrue(result == true);
  }

  private void testLiteralSet(Object left, Object right) {
    int intOp = PSConditionalEvaluator.OPCODE_IN;
    boolean didThrow = false;
    boolean result = false;
    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow == false);
    assertTrue(result == true); // expect true

    intOp = PSConditionalEvaluator.OPCODE_NOTIN;
    didThrow = false;
    result = true;
    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow == false);
    assertTrue(result == false); // expect false

    intOp = PSConditionalEvaluator.OPCODE_BETWEEN;
    didThrow = false;
    result = false;
    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow == false);
    assertTrue(result == true); // expect true

    intOp = PSConditionalEvaluator.OPCODE_NOTBETWEEN;
    didThrow = false;
    result = true;
    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow == false);
    assertTrue(result == false); // expect false

    intOp = PSConditionalEvaluator.OPCODE_ISNULL;
    didThrow = false;
    try {
      PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow == false);
  }

  private void testTextLiteralSet(Object left, Object right) {
    int intOp = PSConditionalEvaluator.OPCODE_IN;
    boolean didThrow = false;
    boolean result = false;
    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow == false);
    assertTrue(result == true); // expect true

    intOp = PSConditionalEvaluator.OPCODE_NOTIN;
    didThrow = false;
    result = true;
    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow == false);
    assertTrue(result == false); // expect false

    intOp = PSConditionalEvaluator.OPCODE_BETWEEN;
    didThrow = false;
    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow);
  }

  private void testEqualCase(Object left, Object right) {
    int intOp = PSConditionalEvaluator.OPCODE_EQUALS;
    boolean didThrow = false;
    boolean result = false;
    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow == false);
    assertTrue(result == true); // expect true
  }

  private void testLessThan(Object left, Object right) {
    int intOp[] = {
      PSConditionalEvaluator.OPCODE_LESSTHAN, PSConditionalEvaluator.OPCODE_LESSTHANOREQUALS
    };

    for (int i = 0; i < intOp.length; i++) {
      boolean didThrow = false;
      boolean result = false;

      try {
        result = PSConditionalEvaluator.makeComparable2(left, right, intOp[i]);
      } catch (com.percussion.error.PSEvaluationException e) {
        didThrow = true;
      }
      assertTrue(didThrow == false);
      assertTrue(result == true); // expect true
    }
  }

  private void testGreaterThan(Object left, Object right) {
    int intOp[] = {
      PSConditionalEvaluator.OPCODE_GREATERTHAN, PSConditionalEvaluator.OPCODE_GREATERTHANOREQUALS
    };

    for (int i = 0; i < intOp.length; i++) {
      boolean didThrow = false;
      boolean result = false;

      try {
        result = PSConditionalEvaluator.makeComparable2(left, right, intOp[i]);
      } catch (com.percussion.error.PSEvaluationException e) {
        didThrow = true;
      }
      assertTrue(didThrow == false);
      assertTrue(result == true); // expect true
    }
  }

  private void testNotEqualCase(Object left, Object right) {
    int intOp = PSConditionalEvaluator.OPCODE_NOTEQUALS;
    boolean didThrow = false;
    boolean result = false;
    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow == false);
    assertTrue(result == true); // expect true
  }

  private void testEqualNullCase(Object left, Object right) {
    int intOp = PSConditionalEvaluator.OPCODE_EQUALS;
    boolean didThrow = false;
    try {
      PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(didThrow);
  }

  private void testNullNullCase(Object left, Object right) {
    int intOp = PSConditionalEvaluator.OPCODE_EQUALS;
    boolean didThrow = false;
    boolean result = false;
    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(!didThrow);
    assertTrue(result == true); // expect true;
  }

  private void testNormalCases(Object left, Object right) {
    int intOp = PSConditionalEvaluator.OPCODE_LESSTHANOREQUALS;
    boolean didThrow = false;
    boolean result = false;
    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(!didThrow);
    assertTrue(result == true); // expect true
  }

  private void testNormalCasesInverse(Object left, Object right) {
    int intOp = PSConditionalEvaluator.OPCODE_GREATERTHANOREQUALS;
    boolean didThrow = false;
    boolean result = false;
    try {
      result = PSConditionalEvaluator.makeComparable2(left, right, intOp);
    } catch (com.percussion.error.PSEvaluationException e) {
      didThrow = true;
    }
    assertTrue(!didThrow);
    assertTrue(result == true); // expect true
  }
  // JUnit 5 uses test discovery; explicit suite() removed.
  // (legacy JUnit3 `suite()` was deleted during migration)

}
