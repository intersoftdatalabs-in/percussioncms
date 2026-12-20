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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.services.pipeline;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

/**
 * Resource bootstrap helper for the "From JSON Schema / Sample JSON" creation mode (parent #1690
 * §4, #8552, UI-P-06).
 *
 * <p>Given a sample JSON document (object or array), infers a draft-07 compatible JSON Schema
 * object tree for the inline Page Data Tank contract:
 *
 * <ul>
 *   <li>objects → {@code {"type":"object","properties":{...}}} (no required keys are guessed)
 *   <li>arrays → {@code {"type":"array","items":<schema of first element>}} (empty array = bare
 *       array type)
 *   <li>strings / booleans / integers / numbers / null map to their JSON Schema primitive types
 * </ul>
 *
 * <p>Fail-closed: blank input, malformed JSON, non-object/array roots, depth overflow, or an
 * inferred schema rejected by {@link PSPipelineJsonSchemaValidator#assertValidSchema} raise
 * {@link PSPipelineIrException}. The returned text is serialized through {@link JSONObject} /
 * {@link JSONArray} so the caller receives canonical JSON.
 */
public final class PSPipelineJsonSchemaBootstrap {

  /** Hard cap for sample document text (matches the page tank inline schema cap). */
  public static final int MAX_SAMPLE_JSON_CHARS = 65536;

  private static final int MAX_SAMPLE_DEPTH = 32;

  private PSPipelineJsonSchemaBootstrap() {}

  /**
   * Infer an inline JSON Schema document from a sample JSON object/array document.
   *
   * @param sampleJson sample JSON text
   * @return canonical JSON Schema text, validated by {@link PSPipelineJsonSchemaValidator}
   * @throws PSPipelineIrException when the sample is blank/malformed/too deep or inference fails
   */
  public static String schemaFromSampleJson(String sampleJson) throws PSPipelineIrException {
    if (sampleJson == null || sampleJson.isBlank()) {
      throw new PSPipelineIrException("Sample JSON document is required");
    }
    String trimmed = sampleJson.trim();
    if (trimmed.length() > MAX_SAMPLE_JSON_CHARS) {
      throw new PSPipelineIrException(
          "Sample JSON document must be at most " + MAX_SAMPLE_JSON_CHARS + " characters");
    }
    Object parsed;
    try {
      parsed = new JSONTokener(trimmed).nextValue();
    } catch (JSONException e) {
      throw new PSPipelineIrException("Sample JSON document is not valid JSON", e);
    }
    if (!(parsed instanceof JSONObject) && !(parsed instanceof JSONArray)) {
      throw new PSPipelineIrException("Sample JSON document must be a JSON object or array");
    }
    Map<String, Object> schema = inferSchema(toPlain(parsed), 0);
    String schemaText = toJson(schema).toString();
    PSPipelineJsonSchemaValidator.assertValidSchema(schemaText);
    return schemaText;
  }

  /** Validate an inline JSON Schema supplied directly for bootstrap; returns trimmed text. */
  public static String validateInlineSchema(String schemaJson) throws PSPipelineIrException {
    if (schemaJson == null || schemaJson.isBlank()) {
      throw new PSPipelineIrException("JSON Schema document is required");
    }
    String trimmed = schemaJson.trim();
    PSPipelineJsonSchemaValidator.assertValidSchema(trimmed);
    return trimmed;
  }

  private static Map<String, Object> inferSchema(Object value, int depth)
      throws PSPipelineIrException {
    if (depth > MAX_SAMPLE_DEPTH) {
      throw new PSPipelineIrException("Sample JSON document is nested too deeply");
    }
    if (value == null || value == JSONObject.NULL) {
      return typedSchema("null");
    }
    if (value instanceof Map<?, ?> map) {
      return inferObjectSchema(map, depth);
    }
    if (value instanceof List<?> list) {
      return inferArraySchema(list, depth);
    }
    return inferScalarSchema(value);
  }

  private static Map<String, Object> typedSchema(String type) {
    Map<String, Object> schema = new LinkedHashMap<>();
    schema.put("type", type);
    return schema;
  }

  private static Map<String, Object> inferObjectSchema(Map<?, ?> map, int depth)
      throws PSPipelineIrException {
    Map<String, Object> schema = typedSchema("object");
    Map<String, Object> properties = new LinkedHashMap<>();
    for (Map.Entry<?, ?> e : map.entrySet()) {
      properties.put(String.valueOf(e.getKey()), inferSchema(e.getValue(), depth + 1));
    }
    if (!properties.isEmpty()) {
      schema.put("properties", properties);
    }
    return schema;
  }

  private static Map<String, Object> inferArraySchema(List<?> list, int depth)
      throws PSPipelineIrException {
    Map<String, Object> schema = typedSchema("array");
    if (!list.isEmpty()) {
      schema.put("items", inferSchema(list.get(0), depth + 1));
    }
    return schema;
  }

  private static Map<String, Object> inferScalarSchema(Object value) {
    if (value instanceof Boolean) {
      return typedSchema("boolean");
    }
    if (value instanceof Integer
        || value instanceof Long
        || value instanceof Short
        || value instanceof Byte
        || value instanceof BigInteger) {
      return typedSchema("integer");
    }
    if (value instanceof Number) {
      return typedSchema("number");
    }
    return typedSchema("string");
  }

  private static Object toPlain(Object value) {
    if (value == JSONObject.NULL) {
      return null;
    }
    if (value instanceof JSONObject obj) {
      Map<String, Object> map = new LinkedHashMap<>();
      for (String key : obj.keySet()) {
        map.put(key, toPlain(obj.get(key)));
      }
      return map;
    }
    if (value instanceof JSONArray arr) {
      List<Object> list = new ArrayList<>(arr.length());
      for (int i = 0; i < arr.length(); i++) {
        list.add(toPlain(arr.get(i)));
      }
      return list;
    }
    if (value instanceof BigDecimal || value instanceof BigInteger) {
      return value;
    }
    if (value instanceof Number n && !(value instanceof Double) && !(value instanceof Float)) {
      return n;
    }
    return value;
  }

  private static Object toJson(Object value) {
    if (value instanceof Map<?, ?> map) {
      JSONObject obj = new JSONObject();
      for (Map.Entry<?, ?> e : map.entrySet()) {
        obj.put(String.valueOf(e.getKey()), toJson(e.getValue()));
      }
      return obj;
    }
    if (value instanceof List<?> list) {
      JSONArray arr = new JSONArray();
      for (Object item : list) {
        arr.put(toJson(item));
      }
      return arr;
    }
    return value;
  }
}
