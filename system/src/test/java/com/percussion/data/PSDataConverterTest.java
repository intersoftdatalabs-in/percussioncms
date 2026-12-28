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

import com.percussion.design.objectstore.PSLiteralSet;
import com.percussion.design.objectstore.PSNumericLiteral;
import com.percussion.design.objectstore.PSTextLiteral;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Date;
import java.util.GregorianCalendar;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * The PSDataConverterTest class is for unit test of PSDataConverter class.
 *
 * @author Jian Huang
 * @version 1.0
 * @since 1.0
 */
public class PSDataConverterTest {

  // this class is used to keep track of expected parse results for dates
  private static class DateTest {
    public DateTest(
        String dateText,
        int year,
        int month,
        int day,
        int hours,
        int minutes,
        int seconds,
        long milliseconds) {
      this.dateText = dateText;
      this.month = month;
      this.year = year;
      this.day = day;
      this.hours = hours;
      this.minutes = minutes;
      this.seconds = seconds;
      this.milliseconds = milliseconds;
    }

    public String dateText;
    public int month; // 0-11
    public int year; // whatever
    public int day; // 1-31

    public int hours; // 0-23
    public int minutes; // 0-59
    public int seconds; // 0-59
    public long milliseconds;
  }

  // test date conversion with many popular formats
  // TODO: For every format used in PSDataConverter.ms_datePatternArray,
  // compose several dates using that format
  @Test
  public void testDateConversion() throws Exception {
    // a bunch of dates, all earlier than today
    DateTest[] myTests = {
      new DateTest("1999", 1999, 0, 1, 0, 0, 0, 0),
      new DateTest("1999-08-20 AD at 02:33:45", 1999, 7, 20, 2, 33, 45, 0),
      new DateTest("1900/03/31 02:30", 1900, 2, 31, 2, 30, 0, 0),
      new DateTest("1999-02-23 23:23:23.123", 1999, 1, 23, 23, 23, 23, 123),
      new DateTest("Friday, August 20, 1999", 1999, 7, 20, 0, 0, 0, 0),
      new DateTest("May 1999", 1999, 4, 1, 0, 0, 0, 0),
      new DateTest("1999.July.20 at 8:34 PM", 1999, 6, 20, 20, 34, 0, 0),
      new DateTest("1999.July.20 at 8:34 AM", 1999, 6, 20, 8, 34, 0, 0)
    };

    for (int i = 0; i < myTests.length; i++) {
      DateTest t = myTests[i];
      Date day = com.percussion.util.PSDataTypeConverter.parseStringToDate(t.dateText);
      Calendar cal = new GregorianCalendar();
      cal.setTime(day);
      assertEquals(t.year, cal.get(Calendar.YEAR), "For year in  " + t.dateText);
      assertEquals(t.month, cal.get(Calendar.MONTH), "For month in " + t.dateText);
      assertEquals(t.day, cal.get(Calendar.DAY_OF_MONTH), "For day in  " + t.dateText);
      assertEquals(t.hours, cal.get(Calendar.HOUR_OF_DAY), "For hours in " + t.dateText);
      assertEquals(t.minutes, cal.get(Calendar.MINUTE), "For minutes in  " + t.dateText);
      assertEquals(t.seconds, cal.get(Calendar.SECOND), "For seconds in " + t.dateText);
      // TODO: test milliseconds
    }
  }

  /**
   * Regression (Erlang review 6524444166, PR #9350): empty-string elements in a LIST must convert
   * to PSTextLiteral elements (not fall through to returning the raw List), and a leading empty
   * element must not mistype the resulting set as NULLTEXT|SET_FLAG.
   */
  @Test
  public void testConvertToSetListWithEmptyStringElements() {
    // trailing empty element
    Object result = PSDataConverter.convertToSet(List.of("a", ""));
    assertInstanceOf(PSLiteralSet.class, result);
    PSLiteralSet set = (PSLiteralSet) result;
    assertEquals(2, set.size());
    assertEquals("a", ((PSTextLiteral) set.get(0)).getText());
    assertEquals("", ((PSTextLiteral) set.get(1)).getText());
    assertEquals(PSDataConverter.DATATYPE_TEXTSET, PSDataConverter.getDataType(result));

    // only an empty element
    result = PSDataConverter.convertToSet(List.of(""));
    assertInstanceOf(PSLiteralSet.class, result);
    set = (PSLiteralSet) result;
    assertEquals(1, set.size());
    assertEquals("", ((PSTextLiteral) set.get(0)).getText());
    assertEquals(PSDataConverter.DATATYPE_TEXTSET, PSDataConverter.getDataType(result));

    // leading empty element: set type normalizes to TEXTSET
    result = PSDataConverter.convertToSet(List.of("", "a"));
    assertInstanceOf(PSLiteralSet.class, result);
    set = (PSLiteralSet) result;
    assertEquals(2, set.size());
    assertEquals("", ((PSTextLiteral) set.get(0)).getText());
    assertEquals("a", ((PSTextLiteral) set.get(1)).getText());
    assertEquals(PSDataConverter.DATATYPE_TEXTSET, PSDataConverter.getDataType(result));

    // null element represents DB null (""), same as an empty string
    result = PSDataConverter.convertToSet(Arrays.asList("a", null));
    assertInstanceOf(PSLiteralSet.class, result);
    set = (PSLiteralSet) result;
    assertEquals(2, set.size());
    assertEquals("", ((PSTextLiteral) set.get(1)).getText());
  }

  @Test
  public void testGetDataTypeSetWithLeadingEmptyElement() {
    assertEquals(
        PSDataConverter.DATATYPE_TEXTSET, PSDataConverter.getDataType(List.of("", "a")));
    assertEquals(PSDataConverter.DATATYPE_TEXTSET, PSDataConverter.getDataType(List.of("")));

    PSLiteralSet set = new PSLiteralSet(PSTextLiteral.class);
    set.add(new PSTextLiteral(""));
    set.add(new PSTextLiteral("a"));
    assertEquals(PSDataConverter.DATATYPE_TEXTSET, PSDataConverter.getDataType(set));
  }

  /**
   * Regression (Erlang re-review follow-up, PR #9350): {@code double} list elements must use the
   * canonical {@code BigDecimal.valueOf} form (same as scalar conversion), not the exact-binary
   * {@code BigDecimal(double)} form, and a null element in a numeric-first list converts to an
   * empty text literal without breaking the set conversion.
   */
  @Test
  public void testConvertToSetDoubleAndMixedNumericNullList() {
    Object result = PSDataConverter.convertToSet(List.of(0.1));
    assertInstanceOf(PSLiteralSet.class, result);
    PSLiteralSet set = (PSLiteralSet) result;
    assertEquals(1, set.size());
    assertInstanceOf(PSNumericLiteral.class, set.get(0));
    assertEquals(BigDecimal.valueOf(0.1), ((PSNumericLiteral) set.get(0)).getNumber());

    result = PSDataConverter.convertToSet(Arrays.asList(1, null));
    assertInstanceOf(PSLiteralSet.class, result);
    set = (PSLiteralSet) result;
    assertEquals(2, set.size());
    assertInstanceOf(PSNumericLiteral.class, set.get(0));
    assertInstanceOf(PSTextLiteral.class, set.get(1));
    assertEquals("", ((PSTextLiteral) set.get(1)).getText());
  }

  /**
   * Regression (Erlang BLOCK #4, PR #9350): a DATATYPE_NULL left operand compares as null, not
   * as the right operand's type (which left a null value to fail unchecked in TEXT comparison).
   */
  @Test
  public void testGetBestComparisonTypeWithNullLeftType() {
    assertEquals(
        PSDataConverter.DATATYPE_NULL,
        PSDataConverter.getBestComparisonType(
            PSDataConverter.DATATYPE_NULL, PSDataConverter.DATATYPE_TEXT));
    assertEquals(
        PSDataConverter.DATATYPE_NULL,
        PSDataConverter.getBestComparisonType(
            PSDataConverter.DATATYPE_NULL, PSDataConverter.DATATYPE_TEXTSET));
    assertEquals(
        PSDataConverter.DATATYPE_NULL,
        PSDataConverter.getBestComparisonType(
            PSDataConverter.DATATYPE_NULL, PSDataConverter.DATATYPE_NUMERIC));
  }

  /**
   * Regression (Erlang BLOCK, PR #9350): mixed numeric wrapper comparisons must not throw.
   * Float/Short/Byte (and BigInteger) previously classified as DATATYPE_UNKNOWN, so converting
   * them to NUMERIC returned the raw wrapper, the numeric branch was skipped, and the strict
   * text-only fallback threw "unsupported comparison: UNKNOWN ..." — where the pre-table-driven
   * code compared them via the string fallback. They must classify and compare numerically,
   * while a genuinely unsupported mixed comparison (numeric vs non-numeric text) still throws.
   */
  @Test
  public void testCompareMixedNumericWrappers() {
    // Float vs Double
    assertEquals(0, PSDataConverter.compare(Float.valueOf(1), Double.valueOf(1)));
    assertTrue(PSDataConverter.compare(Float.valueOf(2), Double.valueOf(1)) > 0);
    assertTrue(PSDataConverter.compare(Float.valueOf(1), Double.valueOf(2)) < 0);
    assertTrue(PSDataConverter.compare(Double.valueOf(2), Float.valueOf(1)) > 0);
    assertTrue(PSDataConverter.compare(Double.valueOf(1), Float.valueOf(2)) < 0);
    // Canonical float form: 0.1f equals Double 0.1 (the pre-regression string fallback agreed)
    assertEquals(0, PSDataConverter.compare(Float.valueOf(0.1f), Double.valueOf(0.1)));

    // Short vs Integer
    assertEquals(0, PSDataConverter.compare(Short.valueOf((short) 1), Integer.valueOf(1)));
    assertTrue(PSDataConverter.compare(Short.valueOf((short) 2), Integer.valueOf(1)) > 0);
    assertTrue(PSDataConverter.compare(Integer.valueOf(1), Short.valueOf((short) 2)) < 0);

    // Byte vs Long
    assertEquals(0, PSDataConverter.compare(Byte.valueOf((byte) 1), Long.valueOf(1)));
    assertTrue(PSDataConverter.compare(Byte.valueOf((byte) 1), Long.valueOf(2)) < 0);
    assertTrue(PSDataConverter.compare(Long.valueOf(2), Byte.valueOf((byte) 1)) > 0);

    // Float vs BigDecimal
    assertEquals(
        0, PSDataConverter.compare(Float.valueOf(1.5f), new BigDecimal("1.5")));
    assertTrue(PSDataConverter.compare(Float.valueOf(2.5f), new BigDecimal("1.5")) > 0);
    assertTrue(
        PSDataConverter.compare(new BigDecimal("1.5"), Float.valueOf(2.5f)) < 0);

    // Controls: already-supported pairs are unchanged, unsupported pairs still throw.
    assertEquals(0, PSDataConverter.compare(Integer.valueOf(1), Long.valueOf(1)));
    assertTrue(PSDataConverter.compare(Float.valueOf(1), Float.valueOf(2)) < 0);
    assertThrows(
        IllegalArgumentException.class,
        () -> PSDataConverter.compare(Float.valueOf(1), "invalidNumberValue"));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSDataConverter.compare(Short.valueOf((short) 1), "invalidNumberValue"));
  }

  /**
   * Regression (Erlang BLOCK, PR #9350): the numeric wrappers classify as numeric types, convert
   * to the canonical BigDecimal for DATATYPE_NUMERIC, and the best-comparison table resolves a
   * Float/Short/Byte operand against every other numeric operand to the numeric path — so the
   * conditional-evaluator path (convert both sides to the best type, then compareTo) also holds.
   */
  @Test
  public void testNumericWrapperClassificationAndConversion() {
    assertEquals(PSDataConverter.DATATYPE_NUMERIC, PSDataConverter.getDataType(Float.valueOf(1)));
    assertEquals(
        PSDataConverter.DATATYPE_NUMERIC, PSDataConverter.getDataType(Short.valueOf((short) 1)));
    assertEquals(
        PSDataConverter.DATATYPE_NUMERIC, PSDataConverter.getDataType(Byte.valueOf((byte) 1)));
    assertEquals(
        PSDataConverter.DATATYPE_NUMERIC, PSDataConverter.getDataType(BigInteger.valueOf(1)));

    assertEquals(
        new BigDecimal("1.5"), PSDataConverter.convert(Float.valueOf(1.5f), PSDataConverter.DATATYPE_NUMERIC));
    assertEquals(
        new BigDecimal("0.1"), PSDataConverter.convert(Float.valueOf(0.1f), PSDataConverter.DATATYPE_NUMERIC));
    assertEquals(
        BigDecimal.valueOf(2),
        PSDataConverter.convert(Short.valueOf((short) 2), PSDataConverter.DATATYPE_NUMERIC));
    assertEquals(
        BigDecimal.valueOf(3),
        PSDataConverter.convert(Byte.valueOf((byte) 3), PSDataConverter.DATATYPE_NUMERIC));
    assertEquals(
        new BigDecimal("42"),
        PSDataConverter.convert(BigInteger.valueOf(42), PSDataConverter.DATATYPE_NUMERIC));
    assertEquals("1.5", PSDataConverter.convert(Float.valueOf(1.5f), PSDataConverter.DATATYPE_TEXT));

    // Mixed numeric pairs resolve to the BigDecimal (NUMERIC) best type on either side.
    assertEquals(
        PSDataConverter.DATATYPE_NUMERIC,
        PSDataConverter.getBestComparisonType(
            PSDataConverter.getDataType(Float.valueOf(1)),
            PSDataConverter.getDataType(Double.valueOf(1))));
    assertEquals(
        PSDataConverter.DATATYPE_NUMERIC,
        PSDataConverter.getBestComparisonType(
            PSDataConverter.getDataType(Short.valueOf((short) 1)),
            PSDataConverter.getDataType(Integer.valueOf(1))));
    assertEquals(
        PSDataConverter.DATATYPE_NUMERIC,
        PSDataConverter.getBestComparisonType(
            PSDataConverter.getDataType(Byte.valueOf((byte) 1)),
            PSDataConverter.getDataType(Long.valueOf(1))));

    // A list of Float elements converts with the canonical decimal form, not the
    // exact-binary expansion PSNumericLiteral(Number) would build for a raw Float.
    Object result = PSDataConverter.convertToSet(List.of(Float.valueOf(0.1f)));
    assertInstanceOf(PSLiteralSet.class, result);
    PSLiteralSet set = (PSLiteralSet) result;
    assertEquals(1, set.size());
    assertInstanceOf(PSNumericLiteral.class, set.get(0));
    assertEquals(new BigDecimal("0.1"), ((PSNumericLiteral) set.get(0)).getNumber());
    assertEquals(PSDataConverter.DATATYPE_NUMERICSET, PSDataConverter.getDataType(result));
  }

  /** Regression: an empty LIST converts to an empty PSLiteralSet (typed DATATYPE_NULL). */
  @Test
  public void testConvertToSetEmptyList() {
    Object result = PSDataConverter.convertToSet(List.of());
    assertInstanceOf(PSLiteralSet.class, result);
    assertEquals(0, ((PSLiteralSet) result).size());
    assertEquals(PSDataConverter.DATATYPE_NULL, PSDataConverter.getDataType(result));
    assertEquals(PSDataConverter.DATATYPE_NULL, PSDataConverter.getDataType(List.of()));
  }
}
