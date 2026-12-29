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
package com.percussion.fastforward.calendar;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.fail;

import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import org.apache.commons.lang3.time.FastDateFormat;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Tests for {@link PSCalendarMonthModel}. The original jmock-based tests were stripped when jmock
 * was removed (#9329); the remaining assign/last-day/weeks coverage is pure calendar logic with
 * no collaborators to mock, so it is restored hermetically without Mockito.
 */
public class PSCalendarMonthModelTest {

  private PSCalendarMonthModel m_info;
  private Locale savedLocale;

  @BeforeEach
  public void setUp() {
    // PSCalendarMonthModel captures Calendar.getInstance() (default locale) and getWeeks()
    // returns WEEK_OF_MONTH, whose value is locale-defined. Pin US locale so the exact week
    // counts below are deterministic on any CI JVM default locale (#9329).
    savedLocale = Locale.getDefault();
    Locale.setDefault(Locale.US);
    m_info = new PSCalendarMonthModel();
  }

  @AfterEach
  public void tearDown() {
    Locale.setDefault(savedLocale);
  }

  @Test
  public void testIllegalAssign() throws Exception {
    try {
      m_info.assign((Date) null);
      fail("invalid args must throw IllegalArgumentException");
    } catch (IllegalArgumentException e) {
    }

    try {
      m_info.assign((Calendar) null);
      fail("invalid args must throw IllegalArgumentException");
    } catch (IllegalArgumentException e) {
    }

    try {
      m_info.assign(null, null);
      fail("invalid args must throw IllegalArgumentException");
    } catch (IllegalArgumentException e) {
    }

    try {
      m_info.assign("", "");
      fail("invalid args must throw IllegalArgumentException");
    } catch (IllegalArgumentException e) {
    }
  }

  @Test
  public void testAssign() throws Exception {
    FastDateFormat df = FastDateFormat.getInstance("yyyy-MM-dd");
    assertNotNull(m_info.assign(df.parse("2006-04-05")));
    assertNotNull(m_info.assign("yyyy-MM-dd", "2006-04-05"));
    assertNotNull(m_info.assign(Calendar.getInstance()));
    assertNotNull(m_info.assign("yyyy-MM-dd", "April 5th 2006"));

    // resetting assignment should not throw
    m_info.assign(Calendar.getInstance());
  }

  @Test
  public void testLastDay() throws Exception {
    FastDateFormat df = FastDateFormat.getInstance("yyyy-MM-dd");
    m_info.assign(df.parse("2006-04-05"));
    assertEquals(30, m_info.getLastDay());
    m_info.assign(df.parse("2006-05-05"));
    assertEquals(31, m_info.getLastDay());
    m_info.assign(df.parse("2006-02-05"));
    assertEquals(28, m_info.getLastDay());
    m_info.assign(df.parse("2008-02-05"));
    assertEquals(29, m_info.getLastDay());
    m_info.assign(df.parse("2006-03-05"));
    assertEquals(31, m_info.getLastDay());
  }

  @Test
  public void testWeeks() throws Exception {
    FastDateFormat df = FastDateFormat.getInstance("yyyy-MM-dd");
    m_info.assign(df.parse("2006-04-05"));
    assertEquals(6, m_info.getWeeks());
    m_info.assign(df.parse("2006-05-05"));
    assertEquals(5, m_info.getWeeks());
    m_info.assign(df.parse("2006-02-05"));
    // US locale (Sunday start, minimalDays=1): Feb 2006 weeks start Jan29/Feb5/Feb12/Feb19/Feb26,
    // so Feb 28 falls in week 5. The legacy expectation of 4 was locale-dependent drift.
    assertEquals(5, m_info.getWeeks());
  }

  // additional tests can be added here as Mockito versions are created
}
