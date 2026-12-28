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
package com.percussion.widgetbuilder.utils.validate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.widgetbuilder.data.PSWidgetBuilderDefinitionData;
import com.percussion.widgetbuilder.data.PSWidgetBuilderFieldData;
import com.percussion.widgetbuilder.data.PSWidgetBuilderFieldsListData;
import com.percussion.widgetbuilder.data.PSWidgetBuilderValidationResult;
import java.util.List;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * Hermetic behavioral tests for {@link PSWidgetBuilderDefinitionValidator} (Batch G, #9327),
 * replacing the migration placeholder. The optional icon-path branch is left blank so no
 * {@code PSServer} rxdir lookup is exercised.
 */
class PSWidgetBuilderValidationTest {

  private static final String REQUIRED = "This is a required field.";

  private static PSWidgetBuilderFieldData field(String name, String label) {
    var field = new PSWidgetBuilderFieldData();
    field.setName(name);
    field.setLabel(label);
    field.setType("TEXT");
    return field;
  }

  private static PSWidgetBuilderDefinitionData validDefinition() {
    var data = new PSWidgetBuilderDefinitionData();
    data.setAuthor("Jane Author");
    data.setLabel("Sample");
    data.setPrefix("acme");
    data.setPublisherUrl("https://example.com");
    data.setVersion("1.2.3");
    var fields = new PSWidgetBuilderFieldsListData();
    fields.setFields(List.of(field("TitleText", "Title Text")));
    data.setFieldsList(fields);
    return data;
  }

  private static List<String> summarize(List<PSWidgetBuilderValidationResult> results) {
    return results.stream()
        // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #9327) — "/"
        // joins validation category/name labels in a test summary string, not an OS path.
        .map(r -> r.getCategory() + "/" + r.getName() + ": " + r.getMessage())
        .collect(Collectors.toList());
  }

  private static List<PSWidgetBuilderValidationResult> validate(
      PSWidgetBuilderDefinitionData data) {
    return PSWidgetBuilderDefinitionValidator.validate(data, List.of());
  }

  @Test
  void validDefinitionProducesNoResults() {
    assertTrue(validate(validDefinition()).isEmpty());
  }

  @Test
  void blankRequiredGeneralFieldsAreReported() {
    var data = validDefinition();
    data.setAuthor(" ");
    data.setLabel(null);
    data.setPrefix("");
    data.setPublisherUrl(null);
    data.setVersion(" ");

    assertEquals(
        List.of(
            "GENERAL/author: " + REQUIRED,
            "GENERAL/label: " + REQUIRED,
            "GENERAL/prefix: " + REQUIRED,
            "GENERAL/publisherUrl: " + REQUIRED,
            "GENERAL/version: " + REQUIRED),
        summarize(validate(data)));
  }

  @Test
  void labelStartingWithDigitOrContainingSpaceIsInvalid() {
    var leadingDigit = validDefinition();
    leadingDigit.setLabel("1Sample");
    assertEquals(
        List.of("GENERAL/label: This field contains invalid characters."),
        summarize(validate(leadingDigit)));

    var withSpace = validDefinition();
    withSpace.setPrefix("ac me");
    assertEquals(
        List.of("GENERAL/prefix: This field contains invalid characters."),
        summarize(validate(withSpace)));
  }

  @Test
  void overlongAuthorExceedsMaximumLength() {
    var data = validDefinition();
    data.setAuthor("a".repeat(101));

    assertEquals(
        List.of("GENERAL/author: Exceeded maximum number of characters allowed: 100"),
        summarize(validate(data)));
  }

  @Test
  void malformedVersionIsReported() {
    var data = validDefinition();
    data.setVersion("1.2");

    assertEquals(
        List.of("GENERAL/version: Invalid format, must be of form a.b.c, where a, b and c are numbers"),
        summarize(validate(data)));
  }

  @Test
  void duplicateLabelAndPrefixIsReportedForNewWidgetOnly() {
    var existing = validDefinition();
    var candidate = validDefinition();

    var results = PSWidgetBuilderDefinitionValidator.validate(candidate, List.of(existing));
    assertEquals(
        List.of("GENERAL/label: There is already a widget with this name"), summarize(results));

    // An already-persisted widget (id > 0) is exempt from the uniqueness check.
    candidate.setWidgetId(9);
    assertTrue(
        PSWidgetBuilderDefinitionValidator.validate(candidate, List.of(existing)).isEmpty());
  }

  @Test
  void sameLabelWithDifferentPrefixIsNotDuplicate() {
    var existing = validDefinition();
    var candidate = validDefinition();
    candidate.setPrefix("other");

    assertTrue(
        PSWidgetBuilderDefinitionValidator.validate(candidate, List.of(existing)).isEmpty());
  }

  @Test
  void invalidFieldNamesAreReportedInContentCategory() {
    var data = validDefinition();
    var fields = new PSWidgetBuilderFieldsListData();
    fields.setFields(
        List.of(field("1Title", "Leading digit"), field("Bad Name", "Has space")));
    data.setFieldsList(fields);

    assertEquals(
        List.of(
            "CONTENT/name: Invalid value: 1Title", "CONTENT/name: Invalid value: Bad Name"),
        summarize(validate(data)));
  }

  @Test
  void blankAndOverlongFieldLabelsAreReported() {
    var data = validDefinition();
    var fields = new PSWidgetBuilderFieldsListData();
    fields.setFields(
        List.of(field("TitleText", ""), field("BodyText", "x".repeat(51))));
    data.setFieldsList(fields);

    assertEquals(
        List.of(
            "CONTENT/label: Invalid value: ",
            "CONTENT/label: Invalid value: " + "x".repeat(51)),
        summarize(validate(data)));
  }

  @Test
  void duplicateFieldNamesAreReported() {
    var data = validDefinition();
    var fields = new PSWidgetBuilderFieldsListData();
    fields.setFields(List.of(field("TitleText", "One"), field("TitleText", "Two")));
    data.setFieldsList(fields);

    assertEquals(
        List.of("CONTENT/name: Duplicate Name: TitleText"), summarize(validate(data)));
  }

  @Test
  void tooltipWithSpecialCharactersIsReported() {
    var data = validDefinition();
    data.setToolTipMessage("bad @ tooltip");

    assertEquals(
        List.of("GENERAL/toolTipMessage: This field cannot contain special characters"),
        summarize(validate(data)));
  }
}
