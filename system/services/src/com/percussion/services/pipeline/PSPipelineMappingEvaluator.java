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

import com.percussion.services.pipeline.hooks.PSPipelineHookCondition;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Conditional-mapping and mapper-transform evaluation for native pipeline mapper rows (MAP-04,
 * MAP-05, CND-01, CND-02, FN-01..FN-03, VAL-07; parent #1690).
 *
 * <p><b>Conditions.</b> A mapping {@code condition} is a single predicate over the source row
 * using the same grammar as lifecycle-hook conditions ({@link PSPipelineHookCondition}): blank
 * always applies; otherwise {@code subject operator [operand]} with operators {@code exists},
 * {@code notExists}, {@code ==}, {@code !=}, {@code >}, {@code >=}, {@code <}, {@code <=}, and
 * {@code contains}. The subject resolves against the source-row context map the caller builds
 * (backend column names, document fields, and JSON field names are all acceptable aliases —
 * callers populate the variants). A false condition omits the mapped document field for that
 * row; a malformed condition fails closed.
 *
 * <p><b>Transforms.</b> A mapping {@code transform} names a safe built-in function from {@link
 * #SUPPORTED_TRANSFORMS} (the FN-01 catalog), a registered custom UDF from {@link
 * PSPipelineUdfRegistry} (FN-02 — extension-backed {@code IPSUdfProcessor} entries or in-code
 * registrations), or an identity name. Arguments ({@code transformArgs}) are either literal text
 * or <em>Value-system operands</em> (FN-03, VAL-07) resolved against the current source row and
 * execute request:
 *
 * <ul>
 *   <li>{@code field:NAME} — source-row field (backend/document aliases populated by the caller)
 *   <li>{@code param:NAME} — request parameter
 *   <li>{@code user:NAME} — server-trusted user-context value
 *   <li>{@code header:NAME} — request header (CGI {@code HTTP_X_Y} names accepted)
 *   <li>{@code cookie:NAME} — request cookie
 *   <li>{@code cms:TABLE.COLUMN} — CMS item status over CONTENTSTATUS/WORKFLOWAPPS/STATES
 *   <li>{@code literal:TEXT} — literal text even when it begins with a reserved prefix
 * </ul>
 *
 * Multi-field computed expressions (Scenario P1 {@code total}) use the argument-driven transforms
 * {@code multiply}, {@code add}, {@code subtract}, {@code divide}, {@code concat}, and {@code
 * coalesce} with {@code field:} operands. Transforms are pure value-to-value functions executed
 * after the backend value is read — in the HTTP adapter's {@code mapRows} and in the SQL
 * post-projection step — so no backend-specific function syntax reaches the wire. Unknown names
 * and wrong argument counts fail closed at persist time and at runtime (direct IR edits).
 */
public final class PSPipelineMappingEvaluator {

  /** Built-in transform catalog in UI order. Blank / {@code none} also mean identity. */
  public static final List<String> SUPPORTED_TRANSFORMS =
      List.of(
          "identity",
          "upper",
          "lower",
          "trim",
          "title",
          "slug",
          "length",
          "default",
          "prefix",
          "suffix",
          "replace",
          "coalesce",
          "concat",
          "multiply",
          "add",
          "subtract",
          "divide");

  /** Value-system operand prefixes accepted in {@code transformArgs} (FN-03, VAL-07). */
  public static final List<String> ARG_OPERAND_PREFIXES =
      List.of("literal:", "field:", "param:", "user:", "header:", "cookie:", "cms:");

  public static final int MAX_CONDITION_CHARS = 500;
  public static final int MAX_TRANSFORM_ARGS = 8;
  public static final int MAX_TRANSFORM_ARG_CHARS = 1024;

  private PSPipelineMappingEvaluator() {}

  /** Normalized transform name: trimmed lowercase; {@code null} becomes empty (identity). */
  public static String normalizeTransform(String transform) {
    return transform != null ? transform.trim().toLowerCase(Locale.ROOT) : "";
  }

  /**
   * True when the (normalized) transform is blank/identity, a catalog built-in, or a registered
   * custom UDF name.
   */
  public static boolean isSupportedTransform(String transform) {
    String name = normalizeTransform(transform);
    return name.isEmpty()
        || name.equals("none")
        || SUPPORTED_TRANSFORMS.contains(name)
        || PSPipelineUdfRegistry.find(name) != null;
  }

  /**
   * Validate a transform name plus its argument list. Arguments may be literal text or
   * Value-system operand tokens ({@code field:}, {@code param:}, {@code user:}, {@code header:},
   * {@code cookie:}, {@code cms:}, {@code literal:}).
   *
   * @throws IllegalArgumentException when the name is unknown (built-in or registered UDF) or the
   *     argument count/shape is wrong
   */
  public static void validateTransform(String transform, List<String> args) {
    String name = normalizeTransform(transform);
    List<String> safeArgs = args != null ? args : List.of();
    if (safeArgs.size() > MAX_TRANSFORM_ARGS) {
      throw new IllegalArgumentException(
          "Mapping transform '" + name + "' exceeds the maximum of "
              + MAX_TRANSFORM_ARGS + " arguments");
    }
    validateArgTokens(name, safeArgs);
    if (name.isEmpty() || name.equals("none") || name.equals("identity")) {
      requireArgCount(name.isEmpty() ? "identity" : name, safeArgs, 0);
      return;
    }
    switch (name) {
      case "upper", "lower", "trim", "title", "slug", "length" ->
          requireArgCount(name, safeArgs, 0);
      case "default", "prefix", "suffix" -> requireArgCount(name, safeArgs, 1);
      case "replace" -> {
        requireArgCount(name, safeArgs, 2);
        if (safeArgs.get(0) == null || safeArgs.get(0).isEmpty()) {
          throw new IllegalArgumentException(
              "Mapping transform 'replace' requires a non-empty search argument");
        }
      }
      case "coalesce", "concat" -> requireArgRange(name, safeArgs, 1);
      case "multiply", "add" -> requireArgRange(name, safeArgs, 2);
      case "subtract", "divide" -> requireArgCount(name, safeArgs, 2);
      default -> {
        if (PSPipelineUdfRegistry.find(name) == null) {
          PSPipelineUdfRegistry.ensureServerExtensionDiscovery();
        }
        if (PSPipelineUdfRegistry.find(name) == null) {
          throw new IllegalArgumentException(
              "Unsupported mapping transform '" + transform + "' (supported: "
                  + String.join(", ", SUPPORTED_TRANSFORMS)
                  + ", plus registered UDFs)");
        }
        PSPipelineUdfRegistry.validate(name, safeArgs);
      }
    }
  }

  private static void validateArgTokens(String name, List<String> safeArgs) {
    for (String arg : safeArgs) {
      if (arg == null) {
        throw new IllegalArgumentException(
            "Mapping transform '" + name + "' argument must not be null");
      }
      if (arg.length() > MAX_TRANSFORM_ARG_CHARS) {
        throw new IllegalArgumentException(
            "Mapping transform '" + name + "' argument exceeds "
                + MAX_TRANSFORM_ARG_CHARS + " characters");
      }
      validateArgToken(name, arg.trim());
    }
  }

  private static void validateArgToken(String name, String token) {
    String prefix = operandPrefix(token);
    if (prefix == null) {
      return;
    }
    String value = token.substring(prefix.length()).trim();
    // literal: payloads are values, not names — empty/whitespace literals are valid
    // (e.g. literal: as an empty replacement or literal:  as a concat separator).
    if (value.isEmpty() && !"literal:".equals(prefix)) {
      throw new IllegalArgumentException(
          "Mapping transform '" + name + "' operand '" + prefix + "' requires a name");
    }
    if ("cms:".equals(prefix) && !PSPipelineValueCoercion.isSupportedCmsItemStatus(value)) {
      throw new IllegalArgumentException(
          "Mapping transform '" + name + "' CMS operand must be TABLE.COLUMN over CONTENTSTATUS,"
              + " WORKFLOWAPPS, or STATES");
    }
  }

  private static String operandPrefix(String token) {
    for (String prefix : ARG_OPERAND_PREFIXES) {
      if (token.length() >= prefix.length()
          && token.regionMatches(true, 0, prefix, 0, prefix.length())) {
        return token.substring(0, prefix.length()).toLowerCase(Locale.ROOT);
      }
    }
    return null;
  }

  private static void requireArgCount(String name, List<String> args, int expected) {
    if (args.size() != expected) {
      throw new IllegalArgumentException(
          "Mapping transform '" + name + "' requires " + expected
              + " argument(s), got " + args.size());
    }
  }

  private static void requireArgRange(String name, List<String> args, int min) {
    if (args.size() < min || args.size() > MAX_TRANSFORM_ARGS) {
      throw new IllegalArgumentException(
          "Mapping transform '" + name + "' requires " + min + ".." + MAX_TRANSFORM_ARGS
              + " argument(s), got " + args.size());
    }
  }

  /**
   * Validate a mapping condition expression (blank is valid and means "always apply").
   *
   * @throws IllegalArgumentException when malformed or overlong
   */
  public static void validateCondition(String condition) {
    if (condition != null && condition.length() > MAX_CONDITION_CHARS) {
      throw new IllegalArgumentException(
          "Mapping condition exceeds " + MAX_CONDITION_CHARS + " characters");
    }
    try {
      PSPipelineHookCondition.validate(condition);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("Invalid mapping condition: " + conditionDetail(e), e);
    }
  }

  /**
   * Evaluate a mapping condition against a source-row context (backend/document/json field
   * aliases as keys). Blank/null conditions always match.
   *
   * @throws IllegalArgumentException when the condition is malformed
   */
  public static boolean matchesCondition(String condition, Map<String, Object> context) {
    try {
      return PSPipelineHookCondition.matches(condition, context, null);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("Invalid mapping condition: " + conditionDetail(e), e);
    }
  }

  private static String conditionDetail(IllegalArgumentException e) {
    String message = e.getMessage() != null ? e.getMessage() : "malformed condition";
    String prefix = "Invalid hook condition:";
    return message.startsWith(prefix) ? message.substring(prefix.length()).trim() : message;
  }

  /**
   * Apply a built-in transform (or registered UDF) to one backend value with literal arguments
   * only. See {@link #applyTransform(String, List, Object, Map, PipelineExecuteRequest)} for
   * Value-system operand resolution.
   *
   * @throws IllegalArgumentException when the transform is unknown or its arguments are invalid
   */
  public static Object applyTransform(String transform, List<String> args, Object value) {
    return applyTransform(transform, args, value, Map.of(), PipelineExecuteRequest.empty());
  }

  /**
   * Apply a transform to one backend value, resolving Value-system operand arguments (FN-03,
   * VAL-07) against the source-row context and the execute request. {@code context} carries the
   * source-row aliases (backend/document/JSON field names) the caller already builds for mapping
   * conditions; {@code request} supplies request params and server-trusted context maps.
   *
   * @throws IllegalArgumentException when the transform is unknown, its arguments are invalid, or
   *     a registered UDF fails
   */
  public static Object applyTransform(
      String transform,
      List<String> args,
      Object value,
      Map<String, Object> context,
      PipelineExecuteRequest request) {
    String name = normalizeTransform(transform);
    List<String> safeArgs = args != null ? args : List.of();
    validateTransform(name, safeArgs);
    List<Object> resolved = resolveArguments(safeArgs, context, request);
    return switch (name) {
      case "", "none", "identity" -> value;
      case "upper", "lower", "trim", "title", "slug", "length" ->
          applyStringTransform(name, value);
      case "default", "prefix", "suffix", "replace", "coalesce", "concat" ->
          applyArgTransform(name, resolved, value);
      case "multiply", "add", "subtract", "divide" -> arithmetic(resolved, name);
      default -> PSPipelineUdfRegistry.invoke(name, value, resolved, context, request);
    };
  }

  /** Value transforms that map one backend value without arguments. */
  private static Object applyStringTransform(String name, Object value) {
    if (value == null) {
      return null;
    }
    String text = String.valueOf(value);
    return switch (name) {
      case "upper" -> text.toUpperCase(Locale.ROOT);
      case "lower" -> text.toLowerCase(Locale.ROOT);
      case "trim" -> text.trim();
      case "title" -> titleCase(text);
      case "slug" -> slugify(text);
      case "length" -> text.length();
      default -> value;
    };
  }

  /** Transforms driven by resolved argument values (literal text or Value-system operands). */
  private static Object applyArgTransform(String name, List<Object> resolved, Object value) {
    return switch (name) {
      case "default" ->
          value == null || (value instanceof String s && s.isBlank()) ? resolved.get(0) : value;
      case "prefix" -> stringArg(resolved.get(0)) + (value == null ? "" : String.valueOf(value));
      case "suffix" -> (value == null ? "" : String.valueOf(value)) + stringArg(resolved.get(0));
      case "replace" -> replaceTransform(resolved, value);
      case "coalesce" -> coalesceTransform(resolved, value);
      case "concat" -> concatTransform(resolved);
      default -> value;
    };
  }

  private static String stringArg(Object arg) {
    return arg == null ? "" : String.valueOf(arg);
  }

  private static Object replaceTransform(List<Object> resolved, Object value) {
    if (value == null) {
      return null;
    }
    Object search = resolved.get(0);
    if (search == null || String.valueOf(search).isEmpty()) {
      throw new IllegalArgumentException(
          "Mapping transform 'replace' search argument resolved empty");
    }
    return String.valueOf(value).replace(String.valueOf(search), stringArg(resolved.get(1)));
  }

  private static Object coalesceTransform(List<Object> resolved, Object value) {
    if (value != null && !(value instanceof String s && s.isBlank())) {
      return value;
    }
    for (Object arg : resolved) {
      if (arg == null) {
        continue;
      }
      if (arg instanceof String s && s.isBlank()) {
        continue;
      }
      return arg;
    }
    return value;
  }

  private static Object concatTransform(List<Object> resolved) {
    StringBuilder out = new StringBuilder();
    for (Object arg : resolved) {
      if (arg != null) {
        out.append(arg);
      }
    }
    return out.toString();
  }

  private static Object arithmetic(List<Object> resolved, String op) {
    List<BigDecimal> numbers = new ArrayList<>(resolved.size());
    for (Object arg : resolved) {
      if (arg == null) {
        // SQL arithmetic with a NULL operand yields NULL.
        return null;
      }
      numbers.add(toDecimal(arg, op));
    }
    BigDecimal acc = numbers.get(0);
    for (int i = 1; i < numbers.size(); i++) {
      BigDecimal operand = numbers.get(i);
      acc =
          switch (op) {
            case "multiply" -> acc.multiply(operand);
            case "add" -> acc.add(operand);
            case "subtract" -> acc.subtract(operand);
            case "divide" -> divide(acc, operand);
            default -> throw new IllegalArgumentException("Unsupported arithmetic transform " + op);
          };
    }
    return normalizeDecimal(acc);
  }

  private static BigDecimal divide(BigDecimal left, BigDecimal right) {
    if (right.signum() == 0) {
      throw new IllegalArgumentException("Mapping transform 'divide' division by zero");
    }
    BigDecimal result = left.divide(right, MathContext.DECIMAL128);
    try {
      return result.stripTrailingZeros();
    } catch (RuntimeException e) {
      return result;
    }
  }

  private static BigDecimal toDecimal(Object value, String op) {
    if (value instanceof BigDecimal bd) {
      return bd;
    }
    if (value instanceof Number n) {
      return new BigDecimal(n.toString());
    }
    String text = String.valueOf(value).trim();
    try {
      return new BigDecimal(text);
    } catch (NumberFormatException e) {
      throw new IllegalArgumentException(
          "Mapping transform '" + op + "' argument '" + value + "' is not numeric", e);
    }
  }

  private static BigDecimal normalizeDecimal(BigDecimal value) {
    BigDecimal stripped = value.stripTrailingZeros();
    return stripped.scale() < 0 ? stripped.setScale(0, RoundingMode.UNNECESSARY) : stripped;
  }

  /**
   * Resolve authored argument tokens: Value-system operand prefixes read the source row /
   * execute request; every other token is a literal string.
   */
  public static List<Object> resolveArguments(
      List<String> args, Map<String, Object> context, PipelineExecuteRequest request) {
    List<Object> out = new ArrayList<>();
    if (args == null) {
      return out;
    }
    Map<String, Object> row = context != null ? context : Map.of();
    PipelineExecuteRequest req = request != null ? request : PipelineExecuteRequest.empty();
    for (String raw : args) {
      if (raw == null) {
        out.add(null);
        continue;
      }
      String token = raw.trim();
      String prefix = operandPrefix(token);
      if (prefix == null) {
        out.add(raw);
        continue;
      }
      if ("literal:".equals(prefix)) {
        // Preserve the literal payload verbatim (including trailing/leading spaces) so callers
        // can escape reserved-prefix text such as "literal:field: " (#8551 codex round 1).
        int start = leadingWhitespaceLength(raw);
        out.add(raw.substring(start + prefix.length()));
        continue;
      }
      String name = token.substring(prefix.length()).trim();
      out.add(
          switch (prefix) {
            case "field:" -> lookupRow(row, name);
            case "param:" -> PSPipelineValueCoercion.lookupIgnoreCase(req.getParams(), name);
            case "user:" -> PSPipelineValueCoercion.lookupIgnoreCase(req.getUserContext(), name);
            case "header:" -> PSPipelineValueCoercion.lookupHeader(req.getHeaders(), name);
            case "cookie:" -> PSPipelineValueCoercion.lookupIgnoreCase(req.getCookies(), name);
            case "cms:" -> PSPipelineValueCoercion.lookupIgnoreCase(req.getCmsItemStatus(), name);
            default -> raw;
          });
    }
    return out;
  }

  private static int leadingWhitespaceLength(String text) {
    int i = 0;
    while (i < text.length() && Character.isWhitespace(text.charAt(i))) {
      i++;
    }
    return i;
  }

  /** Row lookup mirrored from the filter-group evaluator (case-insensitive + last-dot alias). */
  private static Object lookupRow(Map<String, Object> row, String field) {
    if (row == null || field == null || field.isBlank()) {
      return null;
    }
    String key = field.trim();
    if (row.containsKey(key)) {
      return row.get(key);
    }
    // Nested source path (pricing.price / pricing/price): traverse structured row values before
    // falling back to the final column-name segment, mirroring the HTTP adapter lookup.
    List<String> nestedPath = PSPipelineNestedJson.parsePath(key);
    if (nestedPath.size() >= 2) {
      Object nested = PSPipelineNestedJson.findNested(row, nestedPath);
      if (nested != PSPipelineNestedJson.ABSENT) {
        return nested;
      }
    }
    for (Map.Entry<String, Object> e : row.entrySet()) {
      if (e.getKey() != null && e.getKey().equalsIgnoreCase(key)) {
        return e.getValue();
      }
    }
    int dot = key.lastIndexOf('.');
    if (dot >= 0 && dot < key.length() - 1) {
      return lookupRow(row, key.substring(dot + 1));
    }
    return null;
  }

  private static String titleCase(String text) {
    String lower = text.toLowerCase(Locale.ROOT);
    StringBuilder out = new StringBuilder(lower.length());
    boolean wordStart = true;
    for (int i = 0; i < lower.length(); i++) {
      char c = lower.charAt(i);
      if (Character.isWhitespace(c)) {
        wordStart = true;
        out.append(c);
      } else if (wordStart) {
        out.append(Character.toUpperCase(c));
        wordStart = false;
      } else {
        out.append(c);
      }
    }
    return out.toString();
  }

  private static String slugify(String text) {
    String lower = text.toLowerCase(Locale.ROOT);
    StringBuilder out = new StringBuilder(lower.length());
    boolean lastWasDash = true; // also trims a leading dash
    for (int i = 0; i < lower.length(); i++) {
      char c = lower.charAt(i);
      if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) {
        out.append(c);
        lastWasDash = false;
      } else if (!lastWasDash) {
        out.append('-');
        lastWasDash = true;
      }
    }
    if (!out.isEmpty() && out.charAt(out.length() - 1) == '-') {
      out.deleteCharAt(out.length() - 1);
    }
    return out.toString();
  }
}
