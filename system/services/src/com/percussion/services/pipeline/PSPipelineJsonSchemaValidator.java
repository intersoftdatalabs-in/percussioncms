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

import com.percussion.services.pipeline.model.PageTankStageIr;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Opt-in JSON Schema contract validation for pipeline payloads (issue #8405, PDT-03/MAP-03; parent
 * #1690).
 *
 * <p>When a resource's page tank carries an enabled inline JSON Schema ({@code jsonSchema}) or an
 * app-file-referenced one ({@code jsonSchemaRef}, resolved by the runtime service to text), every
 * request row and every projected result row is validated before it reaches the backend or the
 * caller. Validation is fail-closed: a malformed schema, an unresolvable reference, or a payload
 * mismatch raises {@link PSPipelineIrException} and the execute does not run / does not return
 * rows.
 *
 * <p>Supported keyword subset (draft-07/2020-12 common core, deliberately dependency-free):
 * {@code type} (single or list), {@code enum}, {@code const}, {@code required}, {@code properties},
 * {@code patternProperties}, {@code additionalProperties}, {@code minProperties}/{@code
 * maxProperties}, {@code items}, {@code minItems}/{@code maxItems}, {@code uniqueItems}, {@code
 * minLength}/{@code maxLength}, {@code pattern}, {@code minimum}/{@code maximum}, {@code
 * exclusiveMinimum}/{@code exclusiveMaximum} (numeric form), {@code multipleOf}, {@code allOf},
 * {@code anyOf}, {@code oneOf}, {@code not}, and local {@code $ref} JSON pointers ({@code
 * #/$defs/...}, {@code #/definitions/...}). Unknown keywords are annotations and ignored;
 * {@code format} is annotation-only. External {@code $ref} targets fail closed.
 */
public final class PSPipelineJsonSchemaValidator {

  private static final int MAX_SCHEMA_DEPTH = 64;
  private static final int MAX_INSTANCE_DEPTH = 64;

  private PSPipelineJsonSchemaValidator() {}

  /**
   * Parse schema JSON text into a map tree.
   *
   * @throws PSPipelineIrException when the text is blank, not a JSON object, or malformed
   */
  public static Map<String, Object> parseSchema(String schemaText) throws PSPipelineIrException {
    if (schemaText == null || schemaText.isBlank()) {
      throw new PSPipelineIrException("JSON Schema contract is empty");
    }
    try {
      JSONObject parsed = new JSONObject(schemaText.trim());
      @SuppressWarnings("unchecked")
      Map<String, Object> schema = (Map<String, Object>) toPlain(parsed);
      return schema;
    } catch (JSONException e) {
      throw new PSPipelineIrException("JSON Schema contract is not a valid JSON object", e);
    }
  }

  /**
   * Fail-closed sanity check used at persist time: the schema parses, known keywords have the
   * shapes this validator understands, and every {@code $ref} is a local pointer.
   *
   * @throws PSPipelineIrException when the schema is malformed or unsupported
   */
  public static void assertValidSchema(String schemaText) throws PSPipelineIrException {
    Map<String, Object> schema = parseSchema(schemaText);
    checkSchema(schema, schema, 0, "$");
  }

  /**
   * Validate instances (request or result rows) when the stage contract is enabled.
   *
   * @param stage page tank stage, may be {@code null}
   * @param schemaText resolved schema text (inline or app-file content), may be blank
   * @param instances row documents to validate; {@code null} elements are skipped
   * @param phase {@code request} or {@code response} (message label only)
   * @throws PSPipelineIrException on the first mismatch, malformed schema, or bad {@code $ref}
   */
  public static void validateRows(
      PageTankStageIr stage, String schemaText, List<?> instances, String phase)
      throws PSPipelineIrException {
    if (stage == null || !stage.isJsonSchemaEnabled()) {
      return;
    }
    if (schemaText == null || schemaText.isBlank()) {
      throw new PSPipelineIrException(
          "JSON Schema contract is enabled but no schema is configured ("
              + phase
              + " validation)");
    }
    Map<String, Object> schema = parseSchema(schemaText);
    checkSchema(schema, schema, 0, "$");
    if (instances == null) {
      return;
    }
    for (Object instance : instances) {
      if (instance == null) {
        continue;
      }
      validate(instance, schema, schema, "$", phase, 0);
    }
  }

  private static void checkSchema(
      Map<String, Object> schema, Map<String, Object> root, int depth, String path)
      throws PSPipelineIrException {
    if (depth > MAX_SCHEMA_DEPTH) {
      throw new PSPipelineIrException("JSON Schema contract is nested too deeply at " + path);
    }
    checkRefKeyword(schema, root, path);
    forEachSubschema(schema, (child, childPath) -> checkSchema(child, root, depth + 1, childPath));
    checkTypeKeyword(schema.get("type"), path);
    checkRequiredKeyword(schema, path);
    checkPatternKeywords(schema, path);
  }

  private static void checkRefKeyword(
      Map<String, Object> schema, Map<String, Object> root, String path)
      throws PSPipelineIrException {
    Object ref = schema.get("$ref");
    if (ref == null) {
      return;
    }
    if (!(ref instanceof String refText) || !refText.startsWith("#")) {
      throw new PSPipelineIrException(
          "JSON Schema $ref must be a local pointer (#/...) at " + path + ": " + ref);
    }
    resolveRef(root, refText, path);
  }

  private static void checkTypeKeyword(Object type, String path) throws PSPipelineIrException {
    if (type == null) {
      return;
    }
    if (type instanceof String typeName) {
      checkTypeName(typeName, path);
      return;
    }
    if (type instanceof List<?> typeList) {
      checkTypeList(typeList, path);
      return;
    }
    throw new PSPipelineIrException("JSON Schema type must be a string or array at " + path);
  }

  private static void checkTypeName(String typeName, String path) throws PSPipelineIrException {
    if (!SUPPORTED_TYPES.contains(typeName)) {
      throw new PSPipelineIrException(
          "JSON Schema type '" + typeName + "' is not supported at " + path);
    }
  }

  private static void checkTypeList(List<?> typeList, String path) throws PSPipelineIrException {
    if (typeList.isEmpty()) {
      // JSON Schema requires type arrays to be non-empty (#8512): fail closed instead of
      // letting an empty type list match every instance.
      throw new PSPipelineIrException("JSON Schema type must be a non-empty array at " + path);
    }
    for (Object t : typeList) {
      if (!(t instanceof String typeName) || !SUPPORTED_TYPES.contains(typeName)) {
        throw new PSPipelineIrException(
            "JSON Schema type '" + t + "' is not supported at " + path);
      }
    }
  }

  private static void checkRequiredKeyword(Map<String, Object> schema, String path)
      throws PSPipelineIrException {
    if (schema.containsKey("required") && !(schema.get("required") instanceof List<?>)) {
      throw new PSPipelineIrException("JSON Schema required must be an array at " + path);
    }
  }

  private static void checkPatternKeywords(Map<String, Object> schema, String path)
      throws PSPipelineIrException {
    if (schema.containsKey("pattern")) {
      requirePattern(schema.get("pattern"), path);
    }
    if (schema.get("patternProperties") instanceof Map<?, ?> patternProps) {
      // Keys are regexes too: an invalid one must fail closed here, not silently never match.
      for (Object key : patternProps.keySet()) {
        requirePattern(String.valueOf(key), path + ".patternProperties");
      }
    }
  }

  private static void requirePattern(Object pattern, String path) throws PSPipelineIrException {
    if (pattern instanceof String text) {
      try {
        java.util.regex.Pattern.compile(text);
      } catch (java.util.regex.PatternSyntaxException e) {
        throw new PSPipelineIrException(
            "JSON Schema pattern is not a valid regular expression at " + path, e);
      }
    }
  }

  private interface SubschemaVisitor {
    void visit(Map<String, Object> subschema, String childPath) throws PSPipelineIrException;
  }

  private static void forEachSubschema(Map<String, Object> schema, SubschemaVisitor visitor)
      throws PSPipelineIrException {
    for (String key : List.of("items", "additionalProperties", "not")) {
      Object child = schema.get(key);
      if (child instanceof Map<?, ?> map) {
        visitor.visit(castMap(map), "$." + key);
      }
    }
    for (String key : List.of("allOf", "anyOf", "oneOf")) {
      Object child = schema.get(key);
      if (child instanceof List<?> list) {
        for (int i = 0; i < list.size(); i++) {
          if (list.get(i) instanceof Map<?, ?> map) {
            visitor.visit(castMap(map), "$." + key + "[" + i + "]");
          }
        }
      }
    }
    for (String key : List.of("properties", "patternProperties", "$defs", "definitions")) {
      Object child = schema.get(key);
      if (child instanceof Map<?, ?> map) {
        for (Map.Entry<?, ?> e : map.entrySet()) {
          if (e.getValue() instanceof Map<?, ?> sub) {
            visitor.visit(castMap(sub), "$." + key + "." + e.getKey());
          }
        }
      }
    }
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> castMap(Map<?, ?> map) {
    return (Map<String, Object>) map;
  }

  private static void validate(
      Object instance,
      Map<String, Object> schema,
      Map<String, Object> root,
      String path,
      String phase,
      int depth)
      throws PSPipelineIrException {
    if (depth > MAX_INSTANCE_DEPTH) {
      throw new DepthExceededException(
          "JSON Schema "
              + phase
              + " validation failed at "
              + path
              + ": instance is nested too deeply");
    }
    Object ref = schema.get("$ref");
    if (ref instanceof String refText) {
      Object target = resolveRef(root, refText, path);
      if (target instanceof Map<?, ?> targetMap) {
        validate(instance, castMap(targetMap), root, path, phase, depth + 1);
      }
    }
    if (schema.containsKey("const") && !jsonEquals(instance, schema.get("const"))) {
      throw fail(path, phase, "value does not equal the required constant");
    }
    Object enumValues = schema.get("enum");
    if (enumValues instanceof List<?> list) {
      boolean hit = false;
      for (Object candidate : list) {
        if (jsonEquals(instance, candidate)) {
          hit = true;
          break;
        }
      }
      if (!hit) {
        throw fail(path, phase, "value is not one of the allowed enum values");
      }
    }
    Object type = schema.get("type");
    if (type != null && !matchesType(instance, type)) {
      throw fail(path, phase, "expected type " + type + " but found " + typeName(instance));
    }
    validateCombinators(instance, schema, root, path, phase, depth);
    if (instance instanceof Map<?, ?> map) {
      validateObject(castMap(map), schema, root, path, phase, depth);
    } else if (instance instanceof Collection<?> collection) {
      validateArray(collection, schema, root, path, phase, depth);
    } else if (instance instanceof String text) {
      validateString(text, schema, path, phase);
    } else if (instance instanceof Number number) {
      validateNumber(number, schema, path, phase);
    }
  }

  private static void validateCombinators(
      Object instance,
      Map<String, Object> schema,
      Map<String, Object> root,
      String path,
      String phase,
      int depth)
      throws PSPipelineIrException {
    if (schema.get("allOf") instanceof List<?> all) {
      for (Object child : all) {
        if (child instanceof Map<?, ?> map) {
          validate(instance, castMap(map), root, path, phase, depth + 1);
        }
      }
    }
    if (schema.get("anyOf") instanceof List<?> any) {
      boolean hit = false;
      for (Object child : any) {
        if (child instanceof Map<?, ?> map && matches(instance, castMap(map), root, phase, depth)) {
          hit = true;
          break;
        }
      }
      if (!hit) {
        throw fail(path, phase, "value matches none of the anyOf schemas");
      }
    }
    if (schema.get("oneOf") instanceof List<?> one) {
      int hits = 0;
      for (Object child : one) {
        if (child instanceof Map<?, ?> map && matches(instance, castMap(map), root, phase, depth)) {
          hits++;
        }
      }
      if (hits != 1) {
        throw fail(path, phase, "value must match exactly one oneOf schema (matched " + hits + ")");
      }
    }
    if (schema.get("not") instanceof Map<?, ?> notMap
        && matches(instance, castMap(notMap), root, phase, depth)) {
      throw fail(path, phase, "value matches the forbidden 'not' schema");
    }
  }

  private static boolean matches(
      Object instance, Map<String, Object> schema, Map<String, Object> root, String phase, int depth)
      throws PSPipelineIrException {
    try {
      validate(instance, schema, root, "$", phase, depth + 1);
      return true;
    } catch (DepthExceededException e) {
      // Depth/cyclic-$ref failures are contract errors, not a mismatch: never fail open
      // inside anyOf/oneOf/not by treating them as "did not match".
      throw e;
    } catch (PSPipelineIrException e) {
      return false;
    }
  }

  /** Depth-limit failure (including cyclic {@code $ref} walks); always fail-closed. */
  private static final class DepthExceededException extends PSPipelineIrException {
    DepthExceededException(String message) {
      super(message);
    }
  }

  private static void validateObject(
      Map<String, Object> instance,
      Map<String, Object> schema,
      Map<String, Object> root,
      String path,
      String phase,
      int depth)
      throws PSPipelineIrException {
    validateRequiredAndCounts(instance, schema, path, phase);
    Map<String, Object> properties = subschemaMap(schema.get("properties"));
    Map<String, Object> patternProperties = subschemaMap(schema.get("patternProperties"));
    Object additional = schema.get("additionalProperties");
    for (Map.Entry<String, Object> e : instance.entrySet()) {
      validateProperty(e, properties, patternProperties, additional, root, path, phase, depth);
    }
  }

  private static void validateRequiredAndCounts(
      Map<String, Object> instance, Map<String, Object> schema, String path, String phase)
      throws PSPipelineIrException {
    if (schema.get("required") instanceof List<?> required) {
      for (Object name : required) {
        if (name instanceof String key && !instance.containsKey(key)) {
          throw fail(path, phase, "missing required property '" + key + "'");
        }
      }
    }
    if (schema.get("minProperties") instanceof Number min && instance.size() < min.intValue()) {
      throw fail(path, phase, "object has fewer than " + min + " properties");
    }
    if (schema.get("maxProperties") instanceof Number max && instance.size() > max.intValue()) {
      throw fail(path, phase, "object has more than " + max + " properties");
    }
  }

  private static void validateProperty(
      Map.Entry<String, Object> entry,
      Map<String, Object> properties,
      Map<String, Object> patternProperties,
      Object additional,
      Map<String, Object> root,
      String path,
      String phase,
      int depth)
      throws PSPipelineIrException {
    String key = entry.getKey();
    String childPath = path + "." + key;
    Object childSchema = properties.get(key);
    boolean declared = childSchema != null;
    if (childSchema instanceof Map<?, ?> childMap) {
      validate(entry.getValue(), castMap(childMap), root, childPath, phase, depth + 1);
    }
    boolean patternMatched = validatePatternProperties(entry, patternProperties, root, childPath, phase, depth);
    if (!declared && !patternMatched) {
      validateAdditionalProperty(entry, additional, root, path, childPath, phase, depth);
    }
  }

  private static boolean validatePatternProperties(
      Map.Entry<String, Object> entry,
      Map<String, Object> patternProperties,
      Map<String, Object> root,
      String childPath,
      String phase,
      int depth)
      throws PSPipelineIrException {
    boolean matched = false;
    for (Map.Entry<String, Object> patternEntry : patternProperties.entrySet()) {
      if (!keyMatchesPattern(entry.getKey(), patternEntry.getKey())) {
        continue;
      }
      matched = true;
      if (patternEntry.getValue() instanceof Map<?, ?> patternMap) {
        validate(entry.getValue(), castMap(patternMap), root, childPath, phase, depth + 1);
      }
    }
    return matched;
  }

  private static void validateAdditionalProperty(
      Map.Entry<String, Object> entry,
      Object additional,
      Map<String, Object> root,
      String path,
      String childPath,
      String phase,
      int depth)
      throws PSPipelineIrException {
    if (additional instanceof Boolean bool && !bool) {
      throw fail(path, phase, "additional property '" + entry.getKey() + "' is not allowed");
    }
    if (additional instanceof Map<?, ?> additionalMap) {
      validate(entry.getValue(), castMap(additionalMap), root, childPath, phase, depth + 1);
    }
  }

  private static void validateArray(
      Collection<?> instance,
      Map<String, Object> schema,
      Map<String, Object> root,
      String path,
      String phase,
      int depth)
      throws PSPipelineIrException {
    List<Object> items = new ArrayList<>(instance);
    if (schema.get("minItems") instanceof Number min && items.size() < min.intValue()) {
      throw fail(path, phase, "array has fewer than " + min + " items");
    }
    if (schema.get("maxItems") instanceof Number max && items.size() > max.intValue()) {
      throw fail(path, phase, "array has more than " + max + " items");
    }
    if (Boolean.TRUE.equals(schema.get("uniqueItems"))) {
      for (int i = 0; i < items.size(); i++) {
        for (int j = i + 1; j < items.size(); j++) {
          if (jsonEquals(items.get(i), items.get(j))) {
            throw fail(path, phase, "array items are not unique");
          }
        }
      }
    }
    if (schema.get("items") instanceof Map<?, ?> itemsMap) {
      Map<String, Object> itemSchema = castMap(itemsMap);
      for (int i = 0; i < items.size(); i++) {
        validate(items.get(i), itemSchema, root, path + "[" + i + "]", phase, depth + 1);
      }
    }
  }

  private static void validateString(
      String instance, Map<String, Object> schema, String path, String phase)
      throws PSPipelineIrException {
    // JSON Schema counts Unicode code points, not UTF-16 code units.
    int codePoints = instance.codePointCount(0, instance.length());
    if (schema.get("minLength") instanceof Number min && codePoints < min.intValue()) {
      throw fail(path, phase, "string is shorter than " + min + " characters");
    }
    if (schema.get("maxLength") instanceof Number max && codePoints > max.intValue()) {
      throw fail(path, phase, "string is longer than " + max + " characters");
    }
    if (schema.get("pattern") instanceof String pattern
        && !java.util.regex.Pattern.compile(pattern).matcher(instance).find()) {
      // JSON Schema pattern is an unanchored search (Matcher.find, not matches).
      throw fail(path, phase, "string does not match pattern '" + pattern + "'");
    }
  }

  private static void validateNumber(
      Number instance, Map<String, Object> schema, String path, String phase)
      throws PSPipelineIrException {
    BigDecimal value = toBigDecimal(instance);
    if (value == null) {
      return;
    }
    if (schema.get("minimum") instanceof Number min && value.compareTo(toBigDecimal(min)) < 0) {
      throw fail(path, phase, "number is below minimum " + min);
    }
    if (schema.get("maximum") instanceof Number max && value.compareTo(toBigDecimal(max)) > 0) {
      throw fail(path, phase, "number exceeds maximum " + max);
    }
    if (schema.get("exclusiveMinimum") instanceof Number exMin
        && value.compareTo(toBigDecimal(exMin)) <= 0) {
      throw fail(path, phase, "number is not above exclusiveMinimum " + exMin);
    }
    if (schema.get("exclusiveMaximum") instanceof Number exMax
        && value.compareTo(toBigDecimal(exMax)) >= 0) {
      throw fail(path, phase, "number is not below exclusiveMaximum " + exMax);
    }
    if (schema.get("multipleOf") instanceof Number divisor) {
      BigDecimal d = toBigDecimal(divisor);
      if (d != null && d.compareTo(BigDecimal.ZERO) != 0
          && value.remainder(d).compareTo(BigDecimal.ZERO) != 0) {
        throw fail(path, phase, "number is not a multiple of " + divisor);
      }
    }
  }

  private static boolean matchesType(Object instance, Object type) {
    List<String> types = new ArrayList<>();
    if (type instanceof String single) {
      types.add(single);
    } else if (type instanceof List<?> list) {
      for (Object t : list) {
        if (t instanceof String s) {
          types.add(s);
        }
      }
    }
    for (String t : types) {
      if (matchesSingleType(instance, t)) {
        return true;
      }
    }
    // Fail closed (#8512): an empty or non-string-only type array (or a type of any other
    // shape) matches nothing instead of every instance. checkSchema rejects these malformed
    // shapes up front; this guard keeps validate() fail-closed if one ever slips through.
    return false;
  }

  private static boolean matchesSingleType(Object instance, String type) {
    return switch (type) {
      case "null" -> instance == null;
      case "boolean" -> instance instanceof Boolean;
      case "string" -> instance instanceof String;
      case "number" -> instance instanceof Number;
      case "integer" -> isIntegral(instance);
      case "object" -> instance instanceof Map<?, ?>;
      case "array" -> instance instanceof List<?> || instance instanceof Collection<?>;
      default -> false;
    };
  }

  private static boolean isIntegral(Object instance) {
    if (instance instanceof BigDecimal bd) {
      // Exact check (doubleValue loses precision beyond 53 bits): 1.000…01 is not an integer.
      return bd.stripTrailingZeros().scale() <= 0;
    }
    if (instance instanceof BigInteger
        || instance instanceof Byte
        || instance instanceof Short
        || instance instanceof Integer
        || instance instanceof Long) {
      return true;
    }
    if (instance instanceof Number number) {
      double d = number.doubleValue();
      return !Double.isNaN(d) && !Double.isInfinite(d) && d == Math.rint(d);
    }
    return false;
  }

  private static String typeName(Object instance) {
    if (instance == null) {
      return "null";
    }
    if (instance instanceof Map<?, ?>) {
      return "object";
    }
    if (instance instanceof List<?> || instance instanceof Collection<?>) {
      return "array";
    }
    if (instance instanceof String) {
      return "string";
    }
    if (instance instanceof Boolean) {
      return "boolean";
    }
    if (instance instanceof Number) {
      return isIntegral(instance) ? "integer" : "number";
    }
    return instance.getClass().getSimpleName();
  }

  private static boolean keyMatchesPattern(String key, String pattern) {
    try {
      return java.util.regex.Pattern.compile(pattern).matcher(key).find();
    } catch (java.util.regex.PatternSyntaxException e) {
      return false;
    }
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> subschemaMap(Object value) {
    if (value instanceof Map<?, ?> map) {
      Map<String, Object> out = new LinkedHashMap<>();
      for (Map.Entry<?, ?> e : map.entrySet()) {
        out.put(String.valueOf(e.getKey()), e.getValue());
      }
      return out;
    }
    return Map.of();
  }

  private static Object resolveRef(Map<String, Object> root, String ref, String path)
      throws PSPipelineIrException {
    if ("#".equals(ref) || ref.isEmpty()) {
      return root;
    }
    if (!ref.startsWith("#/")) {
      throw new PSPipelineIrException("JSON Schema $ref must be a local pointer (#/...) at " + path);
    }
    Object node = root;
    for (String rawSegment : ref.substring(2).split("/", -1)) {
      // RFC 6901 order: percent-decode the URI fragment segment first (preserving a literal
      // '+', unlike form decoding), then apply ~1 -> / and ~0 -> ~ unescaping.
      String decoded =
          percentDecode(rawSegment).replace("~1", "/").replace("~0", "~");
      if (node instanceof Map<?, ?> map && map.containsKey(decoded)) {
        node = map.get(decoded);
      } else if (node instanceof List<?> list) {
        try {
          node = list.get(Integer.parseInt(decoded));
        } catch (RuntimeException e) {
          throw new PSPipelineIrException(
              "JSON Schema $ref '" + ref + "' does not resolve at " + path, e);
        }
      } else {
        throw new PSPipelineIrException(
            "JSON Schema $ref '" + ref + "' does not resolve at " + path);
      }
    }
    if (!(node instanceof Map<?, ?>)) {
      throw new PSPipelineIrException(
          "JSON Schema $ref '" + ref + "' does not name a schema at " + path);
    }
    return node;
  }

  /** Percent-decode a URI fragment segment as UTF-8, preserving literal {@code +} characters. */
  private static String percentDecode(String segment) {
    java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream(segment.length());
    for (int i = 0; i < segment.length(); ) {
      int codePoint = segment.codePointAt(i);
      if (codePoint == '%' && i + 2 < segment.length()) {
        int hi = Character.digit(segment.charAt(i + 1), 16);
        int lo = Character.digit(segment.charAt(i + 2), 16);
        if (hi >= 0 && lo >= 0) {
          bytes.write((hi << 4) + lo);
          i += 3;
          continue;
        }
      }
      byte[] utf8 =
          new String(Character.toChars(codePoint))
              .getBytes(java.nio.charset.StandardCharsets.UTF_8);
      bytes.write(utf8, 0, utf8.length);
      i += Character.charCount(codePoint);
    }
    return new String(bytes.toByteArray(), java.nio.charset.StandardCharsets.UTF_8);
  }

  private static boolean jsonEquals(Object a, Object b) {
    if (a == b) {
      return true;
    }
    if (a == null || b == null) {
      return false;
    }
    if (a instanceof Number na && b instanceof Number nb) {
      BigDecimal da = toBigDecimal(na);
      BigDecimal db = toBigDecimal(nb);
      return da != null && db != null && da.compareTo(db) == 0;
    }
    if (a instanceof Map<?, ?> ma && b instanceof Map<?, ?> mb) {
      if (ma.size() != mb.size()) {
        return false;
      }
      for (Map.Entry<?, ?> e : ma.entrySet()) {
        if (!mb.containsKey(e.getKey()) || !jsonEquals(e.getValue(), mb.get(e.getKey()))) {
          return false;
        }
      }
      return true;
    }
    if (a instanceof List<?> la && b instanceof List<?> lb) {
      if (la.size() != lb.size()) {
        return false;
      }
      for (int i = 0; i < la.size(); i++) {
        if (!jsonEquals(la.get(i), lb.get(i))) {
          return false;
        }
      }
      return true;
    }
    return a.equals(b);
  }

  private static BigDecimal toBigDecimal(Number number) {
    if (number instanceof BigDecimal bd) {
      return bd;
    }
    if (number instanceof BigInteger bi) {
      return new BigDecimal(bi);
    }
    if (number instanceof Double || number instanceof Float) {
      double d = number.doubleValue();
      return Double.isNaN(d) || Double.isInfinite(d) ? null : BigDecimal.valueOf(d);
    }
    return BigDecimal.valueOf(number.longValue());
  }

  /** org.json tree → plain Map/List/scalars (numbers stay as parsed by org.json). */
  private static Object toPlain(Object value) {
    if (value instanceof JSONObject obj) {
      Map<String, Object> map = new LinkedHashMap<>();
      for (String key : obj.keySet()) {
        map.put(key, toPlain(obj.opt(key)));
      }
      return map;
    }
    if (value instanceof JSONArray array) {
      List<Object> list = new ArrayList<>(array.length());
      for (int i = 0; i < array.length(); i++) {
        list.add(toPlain(array.opt(i)));
      }
      return list;
    }
    if (value == JSONObject.NULL) {
      return null;
    }
    return value;
  }

  private static PSPipelineIrException fail(String path, String phase, String message) {
    return new PSPipelineIrException(
        "JSON Schema " + phase + " validation failed at " + path + ": " + message);
  }

  /** Supported type names — exposed for persist-time callers that pre-check {@code type}. */
  static final Set<String> SUPPORTED_TYPES =
      Set.of("null", "boolean", "string", "number", "integer", "object", "array");
}
