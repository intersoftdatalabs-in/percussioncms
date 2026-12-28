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
