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

package com.percussion.rest.configcatalog;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Wire shape for the schema-driven constraint metadata on {@link ConfigurationCatalogEntry}
 * (#9397): optional fields serialize only when populated (non-null), enum values as a JSON
 * array, and numeric bounds as JSON numbers.
 */
@Tag("UnitTest")
class ConfigurationCatalogConstraintMetadataTest {

  private final ObjectMapper mapper = JsonMapper.builder().build();

  @Test
  void unconstrainedEntryOmitsConstraintFields() throws Exception {
    ConfigurationCatalogEntry entry = new ConfigurationCatalogEntry();
    entry.setKey("domain");
    entry.setDataType("string");

    String json = mapper.writeValueAsString(entry);
    assertFalse(json.contains("allowedValues"), json);
    assertFalse(json.contains("allowEmpty"), json);
    assertFalse(json.contains("minValue"), json);
    assertFalse(json.contains("maxValue"), json);
  }

  @Test
  void enumMetadataSerializesAllowedValuesAndAllowEmpty() throws Exception {
    ConfigurationCatalogEntry entry = new ConfigurationCatalogEntry();
    entry.setKey("proxyProtocol");
    entry.setDataType("string");
    entry.setAllowedValues(List.of("http", "https"));
    entry.setAllowEmpty(true);

    String json = mapper.writeValueAsString(entry);
    assertTrue(json.contains("\"allowedValues\":[\"http\",\"https\"]"), json);
    assertTrue(json.contains("\"allowEmpty\":true"), json);
    assertFalse(json.contains("minValue"), json);
    assertFalse(json.contains("maxValue"), json);
    assertEquals(List.of("http", "https"), entry.getAllowedValues());
    assertEquals(Boolean.TRUE, entry.getAllowEmpty());
  }

  @Test
  void numericBoundsSerializeAsNumbers() throws Exception {
    ConfigurationCatalogEntry entry = new ConfigurationCatalogEntry();
    entry.setKey("bindPort");
    entry.setDataType("integer");
    entry.setMinValue(1L);
    entry.setMaxValue(65535L);
    entry.setAllowEmpty(false);

    String json = mapper.writeValueAsString(entry);
    assertTrue(json.contains("\"minValue\":1"), json);
    assertTrue(json.contains("\"maxValue\":65535"), json);
    assertTrue(json.contains("\"allowEmpty\":false"), json);
    assertFalse(json.contains("allowedValues"), json);
    assertEquals(1L, entry.getMinValue());
    assertEquals(65535L, entry.getMaxValue());
  }

  @Test
  void entriesUnconstrainedMetadataGettersDefaultToNull() {
    ConfigurationCatalogEntry entry = new ConfigurationCatalogEntry();
    assertNull(entry.getAllowedValues());
    assertNull(entry.getAllowEmpty());
    assertNull(entry.getMinValue());
    assertNull(entry.getMaxValue());
  }
}
