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
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.searchmanagement.data.PSSearchCriteria;
import jakarta.ws.rs.WebApplicationException;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Security tests for search criteria sanitization on {@link PSSearchRestService} (restored #9326
 * from a disabled placeholder): HTML escaping, SQL-object-name scrubbing, folder-path validation,
 * default paging/format values and NUL-query refusal.
 */
class PSSearchSecurityTests {

  private final PSSearchRestService service = new PSSearchRestService(null, null, null);

  @Test
  void sanitizeCriteriaEscapesHtmlInQuery() throws Exception {
    var criteria = new PSSearchCriteria();
    criteria.setQuery("<Script>alert();</Script> AND g=1");

    service.sanitizeCriteria(criteria);

    String query = criteria.getQuery();
    assertNotNull(query);
    assertNotEquals("<Script>alert();</Script> AND g=1", query);
    assertFalse(query.contains("<"));
    assertFalse(query.contains(">"));
  }

  @Test
  void sanitizeCriteriaSanitizesSearchFieldsWithoutMutatingCallerMap() throws Exception {
    var criteria = new PSSearchCriteria();
    Map<String, String> original = new HashMap<>();
    original.put("key1", "<Script>alert();</Script> ");
    original.put("key2", "Some data. Yay!!!");
    original.put("key3", "");
    criteria.setSearchFields(original);

    service.sanitizeCriteria(criteria);

    Map<String, String> sanitized = criteria.getSearchFields();
    assertNotEquals("<Script>alert();</Script> ", sanitized.get("key1"));
    assertFalse(sanitized.get("key1").contains("<"));
    assertEquals("Some data. Yay!!!", sanitized.get("key2"));
    assertEquals("", sanitized.get("key3"));
    assertEquals("<Script>alert();</Script> ", original.get("key1"));
  }

  @Test
  void sanitizeCriteriaScrubsSortColumnAndSearchTypeToSqlObjectNames() throws Exception {
    var criteria = new PSSearchCriteria();
    criteria.setSortColumn("IN VALID <script>alert();</script> COLUMN NAME");
    criteria.setSearchType("My<Pages>;");

    service.sanitizeCriteria(criteria);

    String sortColumn = criteria.getSortColumn();
    assertNotEquals("IN VALID <script>alert();</script> COLUMN NAME", sortColumn);
    assertFalse(sortColumn.contains("<"));
    assertFalse(sortColumn.contains(">"));
    assertFalse(sortColumn.contains("/"));
    assertFalse(sortColumn.contains(" "));
    assertEquals("MyPages", criteria.getSearchType());
  }

  @Test
  void sanitizeCriteriaNullsInvalidFolderPath() throws Exception {
    var criteria = new PSSearchCriteria();
    criteria.setFolderPath("//Sites/www.mysite.edu/test/<script>alert()</script>/test");

    service.sanitizeCriteria(criteria);

    assertNull(criteria.getFolderPath());
  }

  @Test
  void sanitizeCriteriaTreatsRootFolderPathsAsUnscoped() throws Exception {
    var slash = new PSSearchCriteria();
    slash.setFolderPath("/");
    service.sanitizeCriteria(slash);
    assertNull(slash.getFolderPath());

    var doubleSlash = new PSSearchCriteria();
    doubleSlash.setFolderPath("//");
    service.sanitizeCriteria(doubleSlash);
    assertNull(doubleSlash.getFolderPath());
  }

  @Test
  void sanitizeCriteriaPreservesValidFolderPath() throws Exception {
    var criteria = new PSSearchCriteria();
    criteria.setFolderPath("//Sites/www.mysite.com/test/index.html");

    service.sanitizeCriteria(criteria);

    assertEquals("//Sites/www.mysite.com/test/index.html", criteria.getFolderPath());
  }

  @Test
  void sanitizeCriteriaAppliesDefaultFormatIdAndStartIndex() throws Exception {
    var criteria = new PSSearchCriteria();

    service.sanitizeCriteria(criteria);

    assertEquals(Integer.valueOf(9), criteria.getFormatId());
    assertEquals(Integer.valueOf(1), criteria.getStartIndex());

    var nonNumericDefaults = new PSSearchCriteria();
    nonNumericDefaults.setFormatId(5);
    nonNumericDefaults.setStartIndex(0);
    service.sanitizeCriteria(nonNumericDefaults);
    assertEquals(Integer.valueOf(5), nonNumericDefaults.getFormatId());
    assertEquals(Integer.valueOf(1), nonNumericDefaults.getStartIndex());
  }

  @Test
  void sanitizeCriteriaIgnoresNullCriteria() throws Exception {
    assertDoesNotThrow(() -> service.sanitizeCriteria(null));
  }

  @Test
  void refuseNulQueryThrowsBadRequestWithMessage() throws Exception {
    var criteria = new PSSearchCriteria();
    criteria.setQuery("abc\0def");

    WebApplicationException exception =
        assertThrows(
            WebApplicationException.class, () -> PSSearchRestService.refuseNulQuery(criteria));

    assertEquals(400, exception.getResponse().getStatus());
    assertTrue(exception.getMessage().contains("character that cannot be stored"));
  }

  @Test
  void refuseNulQueryAllowsNormalAndNullQueries() throws Exception {
    assertDoesNotThrow(
        () -> PSSearchRestService.refuseNulQuery(new PSSearchCriteria()));
    var criteria = new PSSearchCriteria();
    criteria.setQuery("normal query");
    assertDoesNotThrow(() -> PSSearchRestService.refuseNulQuery(criteria));
    assertDoesNotThrow(() -> PSSearchRestService.refuseNulQuery(null));
  }
}
