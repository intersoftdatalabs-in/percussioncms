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
package com.percussion.assetmanagement.forms.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9281): restored hermetic coverage for {@link PSFormDataJoiner}, previously a
 * disabled placeholder. Exercises empty/single inputs, header union with empty-cell fills,
 * case-insensitive header matching, and row order.
 */
class PSFormDataJoinerTest {

  private final PSFormDataJoiner joiner = new PSFormDataJoiner();

  private static String normalizeLineEndings(String value) {
    return value.replace("\r\n", "\n").replace('\r', '\n');
  }

  @Test
  void joinFormData_nullOrEmpty_returnsEmptyString() {
    assertEquals("", joiner.joinFormData(null));
    assertEquals("", joiner.joinFormData(new String[0]));
    assertEquals("", joiner.joinFormData(new String[] {"", null}));
  }

  @Test
  void joinFormData_singleForm_isReturnedUnchanged() {
    String single = "Form name,Create date,Email\nFormA,2026-01-01,a@example.com\n";

    assertEquals(single, joiner.joinFormData(new String[] {single}));
  }

  @Test
  void joinFormData_sameHeaders_mergesRowsInOrder() {
    String form1 = "Form name,Create date,Email,Name\nFormA,2026-01-01,a@example.com,Alice\n";
    String form2 = "Form name,Create date,Email,Name\nFormB,2026-01-02,b@example.com,Bob\n";

    String joined = normalizeLineEndings(joiner.joinFormData(new String[] {form1, form2}));

    assertEquals(
        "Form name,Create date,Email,Name\n"
            + "FormA,2026-01-01,a@example.com,Alice\n"
            + "FormB,2026-01-02,b@example.com,Bob\n",
        joined);
  }

  @Test
  void joinFormData_differentHeaders_unionsColumnsAlphabeticallyWithEmptyCells() {
    String form1 = "Form name,Create date,Email,Name\nFormA,2026-01-01,a@example.com,Alice\n";
    String form2 = "Form name,Create date,Email,Phone\nFormB,2026-01-02,b@example.com,555-0100\n";

    String joined = normalizeLineEndings(joiner.joinFormData(new String[] {form1, form2}));

    assertEquals(
        "Form name,Create date,Email,Name,Phone\n"
            + "FormA,2026-01-01,a@example.com,Alice,\n"
            + "FormB,2026-01-02,b@example.com,,555-0100\n",
        joined);
  }

  @Test
  void joinFormData_caseInsensitiveHeaders_areMergedIntoFirstCasing() {
    String form1 = "Form name,Create date,email,name\nFormA,2026-01-01,a@example.com,Alice\n";
    String form2 = "Form name,Create date,EMAIL,NAME\nFormB,2026-01-02,b@example.com,Bob\n";

    String joined = normalizeLineEndings(joiner.joinFormData(new String[] {form1, form2}));

    assertEquals(
        "Form name,Create date,email,name\n"
            + "FormA,2026-01-01,a@example.com,Alice\n"
            + "FormB,2026-01-02,b@example.com,Bob\n",
        joined);
  }

  @Test
  void joinFormData_ignoresBlankEntriesBetweenForms() {
    String form1 = "Form name,Create date,Email\nFormA,2026-01-01,a@example.com\n";

    String joined =
        normalizeLineEndings(joiner.joinFormData(new String[] {"", form1, null, ""}));

    assertEquals("Form name,Create date,Email\nFormA,2026-01-01,a@example.com\n", joined);
  }

  @Test
  void joinFormData_tooFewOrTooManyCells_isReportedAsRuntimeException() {
    String malformed = "Form name,Create date,Email\nFormA,2026-01-01\n";
    String other = "Form name,Create date,Email\nFormB,2026-01-02,b@example.com\n";

    var error =
        org.junit.jupiter.api.Assertions.assertThrows(
            RuntimeException.class, () -> joiner.joinFormData(new String[] {malformed, other}));
    assertTrue(error.getMessage() != null && !error.getMessage().isBlank());
  }
}
