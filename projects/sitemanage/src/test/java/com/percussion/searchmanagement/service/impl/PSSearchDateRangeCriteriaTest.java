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
package com.percussion.searchmanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.search.objectstore.PSWSSearchField;
import com.percussion.searchmanagement.data.PSSearchCriteria;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * Date-range criteria contract backing {@link PSSearchService} (#9917): typed {@code createdFrom} /
 * {@code createdTo} / {@code modifiedFrom} / {@code modifiedTo} bounds map to Lucene inclusive
 * range field queries, reject invalid dates and reversed ranges, and take precedence over
 * same-named exact {@code searchFields} rows.
 */
class PSSearchDateRangeCriteriaTest {

  @Test
  void buildWsSearchFieldsMapsTypedDateRangesToLuceneRangeValues() {
    var criteria = new PSSearchCriteria();
    criteria.setCreatedFrom("2026-01-01");
    criteria.setCreatedTo("2026-01-31");
    criteria.setModifiedFrom("2026-02-01");
    criteria.setSearchFields(Map.of("sys_contenttypename", "Page"));

    var fields = PSSearchDateRangeCriteria.buildWsSearchFields(criteria);
    var byName =
        fields.stream()
            .collect(Collectors.toMap(PSWSSearchField::getName, Function.identity()));

    assertEquals(3, fields.size());
    assertEquals("[2026-01-01 TO 2026-01-31]", byName.get("sys_contentcreateddate").getValue());
    assertEquals("[2026-02-01 TO *]", byName.get("sys_contentlastmodifieddate").getValue());
    assertEquals("Page", byName.get("sys_contenttypename").getValue());
    for (var field : fields) {
      assertTrue(field.isExternal(), "external field expected for Lucene field queries");
      assertEquals(PSWSSearchField.CONN_ATTR_AND, field.getConnector());
    }
  }

  @Test
  void dateRangeFilterValueSupportsInclusiveAndOpenBounds() {
    assertNull(PSSearchDateRangeCriteria.dateRangeFilterValue(null, null));
    assertNull(PSSearchDateRangeCriteria.dateRangeFilterValue("   ", ""));
    assertEquals(
        "[2026-01-01 TO 2026-01-31]",
        PSSearchDateRangeCriteria.dateRangeFilterValue("2026-01-01", "2026-01-31"));
    assertEquals(
        "[* TO 2026-03-31]", PSSearchDateRangeCriteria.dateRangeFilterValue("", "2026-03-31"));
    assertEquals(
        "[2026-01-01 TO *]", PSSearchDateRangeCriteria.dateRangeFilterValue("2026-01-01", null));
    assertEquals(
        "[2026-04-05 TO 2026-04-05]",
        PSSearchDateRangeCriteria.dateRangeFilterValue("2026-04-05", "2026-04-05"));
  }

  @Test
  void typedDateRangeOverridesSameNamedExactSearchField() {
    var criteria = new PSSearchCriteria();
    criteria.setSearchFields(
        Map.of(
            "sys_contentcreateddate", "2020-01-01",
            "sys_contentlastmodifieddate", "2020-02-02",
            "sys_contenttypename", "Page"));
    criteria.setCreatedFrom("2026-01-01");
    criteria.setCreatedTo("2026-01-31");
    criteria.setModifiedFrom("2026-03-01");

    var fields = PSSearchDateRangeCriteria.buildWsSearchFields(criteria);
    var byName =
        fields.stream()
            .collect(Collectors.toMap(PSWSSearchField::getName, Function.identity()));

    assertEquals(3, fields.size());
    assertEquals("[2026-01-01 TO 2026-01-31]", byName.get("sys_contentcreateddate").getValue());
    assertEquals("[2026-03-01 TO *]", byName.get("sys_contentlastmodifieddate").getValue());
    assertEquals("Page", byName.get("sys_contenttypename").getValue());
  }

  @Test
  void validateDateRangeCriteriaAcceptsBlankOneSidedAndEqualBounds() {
    assertDoesNotThrow(
        () -> PSSearchDateRangeCriteria.validateDateRangeCriteria(new PSSearchCriteria()));
    assertDoesNotThrow(() -> PSSearchDateRangeCriteria.validateDateRangeCriteria(null));

    var criteria = new PSSearchCriteria();
    criteria.setCreatedFrom("2026-01-01");
    criteria.setModifiedTo("2026-02-28");
    assertDoesNotThrow(() -> PSSearchDateRangeCriteria.validateDateRangeCriteria(criteria));

    var equal = new PSSearchCriteria();
    equal.setCreatedFrom("2026-04-05");
    equal.setCreatedTo("2026-04-05");
    assertDoesNotThrow(() -> PSSearchDateRangeCriteria.validateDateRangeCriteria(equal));
  }

  @Test
  void validateDateRangeCriteriaRejectsInvalidFormatsAndReversedRanges() {
    var badCreatedFrom = new PSSearchCriteria();
    badCreatedFrom.setCreatedFrom("01/02/2026");
    var badFromEx =
        assertThrows(
            IllegalArgumentException.class,
            () -> PSSearchDateRangeCriteria.validateDateRangeCriteria(badCreatedFrom));
    assertTrue(badFromEx.getMessage().contains("createdFrom"));

    var badModifiedTo = new PSSearchCriteria();
    badModifiedTo.setModifiedTo("2026-13-40");
    var badToEx =
        assertThrows(
            IllegalArgumentException.class,
            () -> PSSearchDateRangeCriteria.validateDateRangeCriteria(badModifiedTo));
    assertTrue(badToEx.getMessage().contains("modifiedTo"));

    var reversedCreated = new PSSearchCriteria();
    reversedCreated.setCreatedFrom("2026-02-01");
    reversedCreated.setCreatedTo("2026-01-01");
    var createdEx =
        assertThrows(
            IllegalArgumentException.class,
            () -> PSSearchDateRangeCriteria.validateDateRangeCriteria(reversedCreated));
    assertTrue(createdEx.getMessage().contains("createdFrom"));
    assertTrue(createdEx.getMessage().contains("createdTo"));

    var reversedModified = new PSSearchCriteria();
    reversedModified.setModifiedFrom("2026-05-01");
    reversedModified.setModifiedTo("2026-04-30");
    var modifiedEx =
        assertThrows(
            IllegalArgumentException.class,
            () -> PSSearchDateRangeCriteria.validateDateRangeCriteria(reversedModified));
    assertTrue(modifiedEx.getMessage().contains("modifiedFrom"));
    assertTrue(modifiedEx.getMessage().contains("modifiedTo"));
  }

  @Test
  void buildWsSearchFieldsRejectsReversedRange() {
    var criteria = new PSSearchCriteria();
    criteria.setModifiedFrom("2026-05-01");
    criteria.setModifiedTo("2026-04-30");

    assertThrows(
        IllegalArgumentException.class,
        () -> PSSearchDateRangeCriteria.buildWsSearchFields(criteria));
  }

  @Test
  void dateRangeCriteriaMakesCriteriaNonEmpty() {
    var blank = new PSSearchCriteria();
    assertTrue(blank.isEmpty());

    var ranged = new PSSearchCriteria();
    ranged.setModifiedFrom("2026-01-01");
    assertFalse(ranged.isEmpty());

    var toOnly = new PSSearchCriteria();
    toOnly.setCreatedTo("2026-01-31");
    assertFalse(toOnly.isEmpty());
  }

  @Test
  void buildWsSearchFieldsKeepsExactRowsWithoutDateRanges() {
    var criteria = new PSSearchCriteria();
    criteria.setSearchFields(Map.of("sys_statename", "Live"));

    List<PSWSSearchField> fields = PSSearchDateRangeCriteria.buildWsSearchFields(criteria);

    assertEquals(1, fields.size());
    var field = fields.get(0);
    assertNotNull(field);
    assertEquals("sys_statename", field.getName());
    assertEquals("Live", field.getValue());
  }
}
