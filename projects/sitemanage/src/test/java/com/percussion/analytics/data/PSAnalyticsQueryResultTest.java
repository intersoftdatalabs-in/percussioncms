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
package com.percussion.analytics.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.analytics.data.IPSAnalyticsQueryResult.DataType;
import com.percussion.analytics.data.impl.PSAnalyticsQueryResult;
import com.percussion.analytics.error.PSAnalyticsQueryResultException;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9281): restored hermetic coverage for {@link PSAnalyticsQueryResult}, which was
 * previously a disabled placeholder. Pins value storage by runtime type, case-insensitive keys,
 * cross-type numeric conversion, date handling, and the rejection contracts.
 */
class PSAnalyticsQueryResultTest {

  private PSAnalyticsQueryResult sample() {
    var result = new PSAnalyticsQueryResult();
    result.put("StringKey", "hello");
    result.put("IntKey", 7);
    result.put("LongKey", 1_000_000_000_000L);
    result.put("FloatKey", 2.5f);
    result.put("DateKey", new Date(123456789L));
    return result;
  }

  @Test
  void put_storesValueAndDataTypeCaseInsensitively() {
    var result = sample();

    assertEquals(DataType.STRING, result.getDataType("stringkey"));
    assertEquals(DataType.INT, result.getDataType("INTKEY"));
    assertEquals(DataType.LONG, result.getDataType("longkey"));
    assertEquals(DataType.FLOAT, result.getDataType("floatkey"));
    assertEquals(DataType.DATE, result.getDataType("datekey"));
    assertEquals("hello", result.getString("STRINGKEY"));
    assertEquals(7, result.getInt("intkey"));
    assertEquals(1_000_000_000_000L, result.getLong("longkey"));
    assertEquals(2.5f, result.getFloat("floatkey"));
  }

  @Test
  void keySet_containsLowerCasedKeysAndHasValueReflectsPresence() {
    var result = sample();

    Set<String> keys = result.keySet();
    assertTrue(keys.contains("stringkey"));
    assertTrue(keys.contains("datekey"));
    assertTrue(result.hasValue("FloatKey"));
    assertFalse(result.hasValue("missing"));
  }

  @Test
  void missingKey_returnsNullTypeNullStringAndNumericSentinels() {
    var result = new PSAnalyticsQueryResult();

    assertNull(result.getDataType("missing"));
    assertNull(result.getString("missing"));
    assertNull(result.getDate("missing"));
    assertEquals(-1, result.getInt("missing"));
    assertEquals(-1L, result.getLong("missing"));
    assertEquals(-1f, result.getFloat("missing"));
    assertFalse(result.hasValue("missing"));
  }

  @Test
  void numericConversions_matchDocumentedTypeMatrix() {
    var result = sample();

    assertEquals(7.0f, result.getFloat("intkey"));
    assertEquals(7L, result.getLong("intkey"));
    assertEquals(2, result.getInt("floatkey"));
    assertEquals(2L, result.getLong("floatkey"));
    assertEquals(1_000_000_000_000f, result.getFloat("longkey"));
    assertEquals(123456789L, result.getLong("datekey"));
    assertEquals("2.5", result.getString("floatkey"));
  }

  @Test
  void stringAndDateConversions_areRejectedForNumericAccessors() {
    var result = sample();

    assertThrows(PSAnalyticsQueryResultException.class, () -> result.getInt("stringkey"));
    assertThrows(PSAnalyticsQueryResultException.class, () -> result.getFloat("stringkey"));
    assertThrows(PSAnalyticsQueryResultException.class, () -> result.getLong("stringkey"));
    assertThrows(PSAnalyticsQueryResultException.class, () -> result.getInt("datekey"));
    assertThrows(PSAnalyticsQueryResultException.class, () -> result.getFloat("datekey"));
    assertThrows(PSAnalyticsQueryResultException.class, () -> result.getDate("intkey"));
    assertThrows(PSAnalyticsQueryResultException.class, () -> result.getDate("floatkey"));
    assertThrows(PSAnalyticsQueryResultException.class, () -> result.getDate("longkey"));
  }

  @Test
  void getDate_returnsStoredDateAndGetStringFormatsIt() {
    var result = sample();

    assertEquals(new Date(123456789L), result.getDate("datekey"));
    assertNotNull(result.getString("datekey"));
  }

  @Test
  void putAll_copiesMapValues() {
    Map<String, Object> values = new HashMap<>();
    values.put("A", 1);
    values.put("B", "two");

    var result = new PSAnalyticsQueryResult(values);

    assertEquals(1, result.getInt("a"));
    assertEquals("two", result.getString("b"));
  }

  @Test
  void invalidKeysAndValues_areRejected() {
    var result = new PSAnalyticsQueryResult();

    assertThrows(IllegalArgumentException.class, () -> result.put(null, "x"));
    assertThrows(IllegalArgumentException.class, () -> result.put("  ", "x"));
    assertThrows(IllegalArgumentException.class, () -> result.getString(null));
    assertThrows(NullPointerException.class, () -> result.put("key", null));
    assertThrows(NullPointerException.class, () -> result.putAll(null));
    assertThrows(PSAnalyticsQueryResultException.class, () -> result.put("key", new Object()));
  }
}
