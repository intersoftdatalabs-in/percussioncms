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

import com.percussion.services.pipeline.hooks.PSPipelineHookCondition;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Conditional-mapping and mapper-transform evaluation for native pipeline mapper rows (MAP-04,
 * MAP-05, CND-01, CND-02, FN-01..FN-03; parent #1690).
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
 * #SUPPORTED_TRANSFORMS} (the FN-01 catalog; FN-02 custom functions register here in code, the
 * same deployment model as built-in lifecycle exits) with literal {@code transformArgs} (FN-03).
 * Transforms are pure value-to-value functions executed after the backend value is read — in the
 * HTTP adapter's {@code mapRows} and in the SQL post-projection step — so no backend-specific
 * function syntax reaches the wire. Unknown names and wrong argument counts fail closed at
 * persist time and at runtime (direct IR edits).
 */
public final class PSPipelineMappingEvaluator {

  /** Built-in transform catalog in UI order. Blank / {@code none} also mean identity. */
  public static final List<String> SUPPORTED_TRANSFORMS =
      List.of(
          "identity", "upper", "lower", "trim", "title", "slug", "length", "default", "prefix",
          "suffix", "replace");

  public static final int MAX_CONDITION_CHARS = 500;
  public static final int MAX_TRANSFORM_ARGS = 8;
  public static final int MAX_TRANSFORM_ARG_CHARS = 1024;

  private PSPipelineMappingEvaluator() {}

  /** Normalized transform name: trimmed lowercase; {@code null} becomes empty (identity). */
  public static String normalizeTransform(String transform) {
    return transform != null ? transform.trim().toLowerCase(Locale.ROOT) : "";
  }

  /** True when the (normalized) transform is blank/identity or a catalog built-in. */
  public static boolean isSupportedTransform(String transform) {
    String name = normalizeTransform(transform);
    return name.isEmpty() || name.equals("none") || SUPPORTED_TRANSFORMS.contains(name);
  }

  /**
   * Validate a transform name plus its literal arguments.
   *
   * @throws IllegalArgumentException when the name is unknown or the argument count/shape is wrong
   */
  public static void validateTransform(String transform, List<String> args) {
    String name = normalizeTransform(transform);
    List<String> safeArgs = args != null ? args : List.of();
    if (safeArgs.size() > MAX_TRANSFORM_ARGS) {
      throw new IllegalArgumentException(
          "Mapping transform '" + name + "' exceeds the maximum of "
              + MAX_TRANSFORM_ARGS + " arguments");
    }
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
    }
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
      default ->
          throw new IllegalArgumentException(
              "Unsupported mapping transform '" + transform + "' (supported: "
                  + String.join(", ", SUPPORTED_TRANSFORMS)
                  + ")");
    }
  }

  private static void requireArgCount(String name, List<String> args, int expected) {
    if (args.size() != expected) {
      throw new IllegalArgumentException(
          "Mapping transform '" + name + "' requires " + expected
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
   * Apply a built-in transform to one backend value. {@code null} passes through unchanged for
   * identity/string transforms; {@code default}/{@code prefix}/{@code suffix} substitute their
   * argument for {@code null} (and {@code default} also for blank strings).
   *
   * @throws IllegalArgumentException when the transform is unknown or its arguments are invalid
   */
  public static Object applyTransform(String transform, List<String> args, Object value) {
    String name = normalizeTransform(transform);
    List<String> safeArgs = args != null ? args : List.of();
    validateTransform(name, safeArgs);
    switch (name) {
      case "", "none", "identity":
        return value;
      case "upper":
        return value == null ? null : String.valueOf(value).toUpperCase(Locale.ROOT);
      case "lower":
        return value == null ? null : String.valueOf(value).toLowerCase(Locale.ROOT);
      case "trim":
        return value == null ? null : String.valueOf(value).trim();
      case "title":
        return value == null ? null : titleCase(String.valueOf(value));
      case "slug":
        return value == null ? null : slugify(String.valueOf(value));
      case "length":
        return value == null ? null : String.valueOf(value).length();
      case "default":
        if (value == null || (value instanceof String s && s.isBlank())) {
          return safeArgs.get(0);
        }
        return value;
      case "prefix":
        return safeArgs.get(0) + (value == null ? "" : String.valueOf(value));
      case "suffix":
        return (value == null ? "" : String.valueOf(value)) + safeArgs.get(0);
      case "replace":
        return value == null
            ? null
            : String.valueOf(value).replace(safeArgs.get(0), safeArgs.get(1));
      default:
        // Unreachable: validateTransform above rejects unknown names.
        throw new IllegalArgumentException("Unsupported mapping transform '" + transform + "'");
    }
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
