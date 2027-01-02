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

import com.percussion.search.objectstore.PSWSSearchField;
import com.percussion.searchmanagement.data.PSSearchCriteria;
import com.percussion.security.SecureStringUtils;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.apache.commons.lang3.StringUtils;

/**
 * Pure date-range criteria support for {@link PSSearchService} (#9917). Kept in its own class so
 * the validation and Lucene range mapping are testable without the Spring application context the
 * service's static locators require.
 *
 * <p>{@code PSSearchService.searchForIds} sends every search field through {@code
 * PSSearchHandler.searchAndGetContentIds}, whose {@code getFieldQueries} hands each external field
 * value to Lucene's {@code QueryParser} as that field's query (operators are not forwarded on this
 * path), so inclusive {@code >=}/{@code <=} bounds are expressed as Lucene range values ({@code
 * [from TO to]}, {@code [from TO *]}, {@code [* TO to]}) on the date field name.
 */
final class PSSearchDateRangeCriteria {
  static final String CREATED_DATE_FIELD = "sys_contentcreateddate";
  static final String MODIFIED_DATE_FIELD = "sys_contentlastmodifieddate";

  private PSSearchDateRangeCriteria() {}

  /**
   * Builds the external search fields for the criteria: exact {@code "="} rows from {@code
   * searchFields} plus the typed created/modified date ranges. A typed range wins over a
   * same-named exact map entry. Package-visible for unit tests.
   */
  static List<PSWSSearchField> buildWsSearchFields(PSSearchCriteria criteria) {
    validateDateRangeCriteria(criteria);
    String createdRange = dateRangeFilterValue(criteria.getCreatedFrom(), criteria.getCreatedTo());
    String modifiedRange =
        dateRangeFilterValue(criteria.getModifiedFrom(), criteria.getModifiedTo());
    Map<String, PSWSSearchField> fields = new LinkedHashMap<>();
    var searchFields = criteria.getSearchFields();
    if (searchFields != null) {
      for (var entry : searchFields.entrySet()) {
        String key = entry.getKey();
        if ((createdRange != null && CREATED_DATE_FIELD.equalsIgnoreCase(key))
            || (modifiedRange != null && MODIFIED_DATE_FIELD.equalsIgnoreCase(key))) {
          continue;
        }
        fields.put(
            key, new PSWSSearchField(key, "=", entry.getValue(), PSWSSearchField.CONN_ATTR_AND));
      }
    }
    putRangeField(fields, CREATED_DATE_FIELD, createdRange);
    putRangeField(fields, MODIFIED_DATE_FIELD, modifiedRange);
    return new ArrayList<>(fields.values());
  }

  private static void putRangeField(
      Map<String, PSWSSearchField> fields, String fieldName, String range) {
    if (range == null) {
      return;
    }
    fields.put(
        fieldName,
        new PSWSSearchField(fieldName, "=", range, PSWSSearchField.CONN_ATTR_AND));
  }

  /**
   * Inclusive Lucene range value for one date field, or {@code null} when both bounds are blank.
   * Blank sides become open bounds ({@code *}). Package-visible for unit tests.
   */
  static String dateRangeFilterValue(String from, String to) {
    validateDateBound("createdFrom/modifiedFrom", from);
    validateDateBound("createdTo/modifiedTo", to);
    String f = StringUtils.trimToEmpty(from);
    String t = StringUtils.trimToEmpty(to);
    if (f.isEmpty() && t.isEmpty()) {
      return null;
    }
    if (!f.isEmpty() && !t.isEmpty()) {
      if (LocalDate.parse(f).isAfter(LocalDate.parse(t))) {
        throw new IllegalArgumentException(
            "date range start " + f + " must not be after its end " + t + ".");
      }
      return "[" + f + " TO " + t + "]";
    }
    return f.isEmpty() ? "[* TO " + t + "]" : "[" + f + " TO *]";
  }

  /**
   * Validates the optional typed date-range bounds on the criteria (#9917): each non-blank bound
   * must be an ISO {@code yyyy-MM-dd} date and a range's start must not be after its end. Package
   * visible for unit tests.
   */
  static void validateDateRangeCriteria(PSSearchCriteria criteria) {
    if (criteria == null) {
      return;
    }
    validateDateBound("createdFrom", criteria.getCreatedFrom());
    validateDateBound("createdTo", criteria.getCreatedTo());
    validateDateBound("modifiedFrom", criteria.getModifiedFrom());
    validateDateBound("modifiedTo", criteria.getModifiedTo());
    validateDateOrder(
        "createdFrom", criteria.getCreatedFrom(), "createdTo", criteria.getCreatedTo());
    validateDateOrder(
        "modifiedFrom", criteria.getModifiedFrom(), "modifiedTo", criteria.getModifiedTo());
  }

  private static void validateDateBound(String fieldName, String value) {
    if (StringUtils.isBlank(value)) {
      return;
    }
    if (!SecureStringUtils.isValidDate(value.trim())) {
      throw new IllegalArgumentException(
          fieldName + " must be a valid date in yyyy-MM-dd format.");
    }
  }

  private static void validateDateOrder(
      String fromName, String fromValue, String toName, String toValue) {
    if (StringUtils.isBlank(fromValue) || StringUtils.isBlank(toValue)) {
      return;
    }
    if (LocalDate.parse(fromValue.trim()).isAfter(LocalDate.parse(toValue.trim()))) {
      throw new IllegalArgumentException(fromName + " must not be after " + toName + ".");
    }
  }
}
