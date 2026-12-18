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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.model.PageTankStageIr;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** Opt-in JSON Schema contract validation (#8405, PDT-03/MAP-03). */
class PSPipelineJsonSchemaValidatorTest {

  private static PageTankStageIr enabledStage() {
    PageTankStageIr stage = new PageTankStageIr();
    stage.setPresent(true);
    stage.setJsonSchemaEnabled(true);
    return stage;
  }

  private static Map<String, Object> addressRow(String city, Object zip) {
    Map<String, Object> address = new LinkedHashMap<>();
    address.put("city", city);
    address.put("zip", zip);
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("address", address);
    return row;
  }

  private static final String SCHEMA =
      """
      {
        "type": "object",
        "required": ["address"],
        "additionalProperties": false,
        "properties": {
          "address": {
            "type": "object",
            "required": ["city"],
            "properties": {
              "city": {"type": "string", "minLength": 2},
              "zip": {"type": ["string", "integer"]}
            }
          }
        }
      }
      """;

  @Test
  void validatesNestedDocumentsWhenEnabled() {
    assertDoesNotThrow(
        () ->
            PSPipelineJsonSchemaValidator.validateRows(
                enabledStage(), SCHEMA, List.of(addressRow("Austin", "78701")), "response"));
  }

  @Test
  void rejectsMissingRequiredNestedProperty() {
    Map<String, Object> row = addressRow("Austin", 78701);
    @SuppressWarnings("unchecked")
    Map<String, Object> address = (Map<String, Object>) row.get("address");
    address.remove("city");
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () ->
                PSPipelineJsonSchemaValidator.validateRows(
                    enabledStage(), SCHEMA, List.of(row), "response"));
    assertTrue(ex.getMessage().contains("city"), ex.getMessage());
  }

  @Test
  void rejectsAdditionalPropertiesAndWrongLeafTypes() {
    Map<String, Object> row = addressRow("Austin", "78701");
    row.put("surprise", true);
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineJsonSchemaValidator.validateRows(
                enabledStage(), SCHEMA, List.of(row), "response"));

    Map<String, Object> badZip = addressRow("Austin", Boolean.TRUE);
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineJsonSchemaValidator.validateRows(
                enabledStage(), SCHEMA, List.of(badZip), "response"));
  }

  @Test
  void disabledContractIsInertAndEnabledWithoutSchemaFailsClosed() {
    PageTankStageIr disabled = new PageTankStageIr();
    assertDoesNotThrow(
        () ->
            PSPipelineJsonSchemaValidator.validateRows(
                disabled, SCHEMA, List.of(Map.of("anything", 1)), "request"));

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () ->
                PSPipelineJsonSchemaValidator.validateRows(
                    enabledStage(), "  ", List.of(Map.of("a", 1)), "request"));
    assertTrue(ex.getMessage().contains("no schema is configured"), ex.getMessage());
  }

  @Test
  void assertValidSchema_rejectsMalformedAndExternalRefs() {
    assertDoesNotThrow(() -> PSPipelineJsonSchemaValidator.assertValidSchema(SCHEMA));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineJsonSchemaValidator.assertValidSchema("{not json"));
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineJsonSchemaValidator.assertValidSchema(
                "{\"$ref\":\"https://example.invalid/schema.json\"}"));
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineJsonSchemaValidator.assertValidSchema(
                "{\"$ref\":\"#/$defs/missing\"}"));
    assertDoesNotThrow(
        () ->
            PSPipelineJsonSchemaValidator.assertValidSchema(
                "{\"$defs\":{\"name\":{\"type\":\"string\"}},"
                    // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8405) —
                    // JSON Pointer fragment (#/$defs/name), not an OS path join.
                    + "\"type\":\"object\",\"properties\":{\"n\":{\"$ref\":\"#/$defs/name\"}}}"));
  }

  @Test
  void enumPatternAndBoundsKeywordsAreEnforced() {
    String schema =
        "{\"type\":\"object\",\"properties\":{"
            // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8405) — JSON text
            // concatenation in a test fixture, not an OS path join.
            + "\"sku\":{\"type\":\"string\",\"pattern\":\"^BK-\"},"
            // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8405) — JSON text
            // concatenation in a test fixture, not an OS path join.
            + "\"qty\":{\"type\":\"integer\",\"minimum\":1,\"maximum\":10},"
            // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8405) — JSON text
            // concatenation in a test fixture, not an OS path join.
            + "\"state\":{\"enum\":[\"open\",\"closed\"]}}}";
    assertDoesNotThrow(
        () ->
            PSPipelineJsonSchemaValidator.validateRows(
                enabledStage(),
                schema,
                List.of(Map.of("sku", "BK-1", "qty", 3, "state", "open")),
                "request"));
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineJsonSchemaValidator.validateRows(
                enabledStage(),
                schema,
                List.of(Map.of("sku", "XX-1", "qty", 3, "state", "open")),
                "request"));
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineJsonSchemaValidator.validateRows(
                enabledStage(),
                schema,
                List.of(Map.of("sku", "BK-1", "qty", 42, "state", "open")),
                "request"));
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineJsonSchemaValidator.validateRows(
                enabledStage(),
                schema,
                List.of(Map.of("sku", "BK-1", "qty", 3, "state", "pending")),
                "request"));
  }

  @Test
  void emptyAndNonStringTypeArraysFailClosed() {
    // #8512: JSON Schema type arrays must be non-empty and string-valued. An empty array
    // previously matched every instance (fail open) in both assertValidSchema and validateRows.
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineJsonSchemaValidator.assertValidSchema("{\"type\":[]}"));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineJsonSchemaValidator.assertValidSchema("{\"type\":[1,2]}"));
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineJsonSchemaValidator.assertValidSchema(
                "{\"type\":\"object\",\"properties\":{\"x\":{\"type\":[]}}}"));
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () ->
                PSPipelineJsonSchemaValidator.validateRows(
                    enabledStage(), "{\"type\":[]}", List.of(Map.of("a", 1)), "response"));
    assertTrue(ex.getMessage().contains("non-empty"), ex.getMessage());
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineJsonSchemaValidator.validateRows(
                enabledStage(), "{\"type\":[1]}", List.of("anything"), "request"));
  }

  @Test
  void invalidPatternPropertiesKeyFailsClosed() {
    // patternProperties keys are regexes: a malformed one must not silently never match.
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineJsonSchemaValidator.assertValidSchema(
                "{\"type\":\"object\",\"patternProperties\":{\"[\":{\"type\":\"string\"}}}"));
    assertDoesNotThrow(
        () ->
            PSPipelineJsonSchemaValidator.assertValidSchema(
                "{\"type\":\"object\",\"patternProperties\":{\"^x-\":{\"type\":\"string\"}}}"));
  }

  @Test
  void assertValidSchema_rejectsMalformedKeywords() {
    PSPipelineIrException nonStringRef =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineJsonSchemaValidator.assertValidSchema("{\"$ref\":42}"));
    assertTrue(nonStringRef.getMessage().contains("local pointer"), nonStringRef.getMessage());

    PSPipelineIrException scalarType =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineJsonSchemaValidator.assertValidSchema("{\"type\":42}"));
    assertTrue(scalarType.getMessage().contains("string or array"), scalarType.getMessage());

    PSPipelineIrException unknownType =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineJsonSchemaValidator.assertValidSchema("{\"type\":\"bogus\"}"));
    assertTrue(unknownType.getMessage().contains("not supported"), unknownType.getMessage());

    PSPipelineIrException nonArrayRequired =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineJsonSchemaValidator.assertValidSchema("{\"required\":\"city\"}"));
    assertTrue(nonArrayRequired.getMessage().contains("required must be an array"),
        nonArrayRequired.getMessage());

    PSPipelineIrException badPattern =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineJsonSchemaValidator.assertValidSchema("{\"pattern\":\"[\"}"));
    assertTrue(badPattern.getMessage().contains("regular expression"), badPattern.getMessage());
  }

  @Test
  void assertValidSchema_rejectsSchemaNestedTooDeep() {
    int depth = 66;
    StringBuilder schema = new StringBuilder();
    for (int i = 0; i < depth; i++) {
      schema.append("{\"items\":");
    }
    schema.append("{\"type\":\"string\"}");
    for (int i = 0; i < depth; i++) {
      schema.append("}");
    }
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineJsonSchemaValidator.assertValidSchema(schema.toString()));
    assertTrue(ex.getMessage().contains("nested too deeply"), ex.getMessage());
  }

  @Test
  void localRefResolvesDuringValidation() {
    String schema =
        "{\"$defs\":{\"address\":{\"type\":\"object\",\"required\":[\"city\"]}},"
            // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8405) —
            // JSON Pointer fragment (#/$defs/address), not an OS path join.
            + "\"type\":\"object\",\"properties\":{\"address\":{\"$ref\":\"#/$defs/address\"}}}";
    assertDoesNotThrow(
        () ->
            PSPipelineJsonSchemaValidator.validateRows(
                enabledStage(), schema, List.of(addressRow("Austin", null)), "response"));
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("address", Map.of("zip", "78701"));
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineJsonSchemaValidator.validateRows(
                enabledStage(), schema, List.of(row), "response"));
  }
}
