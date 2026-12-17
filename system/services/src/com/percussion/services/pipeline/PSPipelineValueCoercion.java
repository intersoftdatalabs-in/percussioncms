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

import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.WhereClauseIr;
import java.lang.reflect.Array;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Typed-literal coercion (VAL-02) and request-context operand resolution (VAL-03..VAL-05, VAL-08)
 * shared by the SQL planner and the in-memory filter evaluator (#8351).
 *
 * <p>Resolution reads only the server-trusted context maps on {@link PipelineExecuteRequest} plus
 * request params; the REST adaptor overwrites the context maps from the authenticated session and
 * servlet request before execution, so body-supplied context can never spoof a binding. Coerced
 * values are always handed to JDBC as binds (or compared in memory) — never concatenated into SQL.
 */
public final class PSPipelineValueCoercion {

  /** CMS item status tables classic {@code PSContentItemStatus} accepts (VAL-05). */
  public static final Set<String> CMS_ITEM_STATUS_TABLES =
      Set.of("CONTENTSTATUS", "WORKFLOWAPPS", "STATES");

  private PSPipelineValueCoercion() {}

  /** Normalized operator text (upper-case, collapsed whitespace). */
  public static String normalizedOperator(String operator) {
    if (operator == null) {
      return "";
    }
    return operator.trim().replaceAll("\\s+", " ").toUpperCase(Locale.ROOT);
  }

  public static boolean isCollectionOperator(String operator) {
    String op = normalizedOperator(operator);
    return WhereClauseIr.OP_IN.equals(op) || WhereClauseIr.OP_NOT_IN.equals(op);
  }

  /**
   * Coerce one raw operand value to its declared {@code valueType}. Null/STRING preserves the raw
   * value (existing string binds stay byte-identical). NUMBER yields {@link BigDecimal}, BOOLEAN
   * yields {@link Boolean}, DATE yields {@link Timestamp}; unparsable input fails closed.
   */
  public static Object coerce(Object raw, String valueType) throws PSPipelineIrException {
    if (raw == null || valueType == null || valueType.isBlank()) {
      return raw;
    }
    String type = valueType.trim().toUpperCase(Locale.ROOT);
    if (WhereClauseIr.TYPE_STRING.equals(type)) {
      return raw;
    }
    String text = String.valueOf(raw).trim();
    try {
      switch (type) {
        case WhereClauseIr.TYPE_NUMBER:
          return coerceNumber(raw, text);
        case WhereClauseIr.TYPE_BOOLEAN:
          return coerceBoolean(raw, text);
        case WhereClauseIr.TYPE_DATE:
          return toTimestamp(raw, text);
        default:
          throw new PSPipelineIrException(
              "Unsupported valueType '" + valueType + "' (expected STRING, NUMBER, BOOLEAN, DATE)");
      }
    } catch (NumberFormatException e) {
      throw new PSPipelineIrException(
          "Value '" + raw + "' is not a NUMBER literal", e);
    }
  }

  private static BigDecimal coerceNumber(Object raw, String text) {
    if (raw instanceof Number n) {
      return new BigDecimal(n.toString());
    }
    return new BigDecimal(text);
  }

  private static Boolean coerceBoolean(Object raw, String text) throws PSPipelineIrException {
    if (raw instanceof Boolean b) {
      return b;
    }
    if ("true".equalsIgnoreCase(text) || "1".equals(text)) {
      return Boolean.TRUE;
    }
    if ("false".equalsIgnoreCase(text) || "0".equals(text)) {
      return Boolean.FALSE;
    }
    throw new PSPipelineIrException("Value '" + raw + "' is not a BOOLEAN literal");
  }

  private static Timestamp toTimestamp(Object raw, String text) throws PSPipelineIrException {
    if (raw instanceof Timestamp ts) {
      return ts;
    }
    if (raw instanceof java.util.Date d) {
      return new Timestamp(d.getTime());
    }
    try {
      return Timestamp.from(Instant.parse(text));
    } catch (RuntimeException ignored) {
      // fall through to the offset/local forms below
    }
    try {
      return Timestamp.from(OffsetDateTime.parse(text).toInstant());
    } catch (RuntimeException ignored) {
      // fall through
    }
    try {
      return Timestamp.valueOf(LocalDateTime.parse(text));
    } catch (RuntimeException ignored) {
      // fall through
    }
    try {
      return Timestamp.valueOf(LocalDate.parse(text).atStartOfDay());
    } catch (RuntimeException e) {
      throw new PSPipelineIrException(
          "Value '" + raw + "' is not an ISO DATE/DATE-TIME literal", e);
    }
  }

  /**
   * Resolve the clause right operand to typed bind values. COLLECTION prefers {@code rightValues};
   * with none declared it reads the multi-valued source named by {@code right} from request params.
   * Collection/array sources flatten element-wise; a PARAM comma-separated string splits for
   * {@code IN}/{@code NOT IN}. Returns an empty list when the source is absent (callers apply
   * omitWhenNull / missing-param rules).
   */
  public static List<Object> resolveValues(WhereClauseIr clause, PipelineExecuteRequest request)
      throws PSPipelineIrException {
    PipelineExecuteRequest req = request != null ? request : PipelineExecuteRequest.empty();
    String kind = normalizedRightKind(clause);
    List<Object> values = new ArrayList<>();
    // Typed coercion applies only to authored LITERAL/COLLECTION values; request-context
    // sources keep their server-provided runtime types (no stale valueType surprises).
    String effectiveType = effectiveValueType(kind, clause);
    if (WhereClauseIr.KIND_COLLECTION.equals(kind)) {
      return resolveCollectionValues(clause, req, effectiveType);
    }
    SourcedOperand operand = sourceForKind(kind, clause, req);
    if (operand == null) {
      return values;
    }
    flattenInto(values, operand.value(), clause, operand.splitComma(), effectiveType);
    return values;
  }

  private record SourcedOperand(Object value, boolean splitComma) {}

  private static String normalizedRightKind(WhereClauseIr clause) {
    return clause.getRightKind() != null
        ? clause.getRightKind().trim().toUpperCase(Locale.ROOT)
        : "";
  }

  private static String effectiveValueType(String kind, WhereClauseIr clause) {
    if (WhereClauseIr.KIND_LITERAL.equals(kind)
        || WhereClauseIr.KIND_COLLECTION.equals(kind)) {
      return clause.getValueType();
    }
    return null;
  }

  private static List<Object> resolveCollectionValues(
      WhereClauseIr clause, PipelineExecuteRequest req, String effectiveType)
      throws PSPipelineIrException {
    List<Object> values = new ArrayList<>();
    List<String> declared = declaredCollectionValues(clause);
    if (!declared.isEmpty()) {
      for (String element : declared) {
        values.add(coerce(element, effectiveType));
      }
      return values;
    }
    // Source-named collection: multi-valued request param (classic PSHtmlParameter parity).
    Object sourced = lookupIgnoreCase(req.getParams(), clause.getRight());
    flattenInto(values, sourced, clause, true, effectiveType);
    return values;
  }

  private static List<String> declaredCollectionValues(WhereClauseIr clause) {
    List<String> declared = new ArrayList<>();
    if (clause.getRightValues() == null) {
      return declared;
    }
    for (String element : clause.getRightValues()) {
      if (element != null && !element.isBlank()) {
        declared.add(element);
      }
    }
    return declared;
  }

  private static SourcedOperand sourceForKind(
      String kind, WhereClauseIr clause, PipelineExecuteRequest req) {
    return switch (kind) {
      case WhereClauseIr.KIND_LITERAL -> new SourcedOperand(clause.getRight(), false);
      case WhereClauseIr.KIND_PARAM -> new SourcedOperand(
          lookupIgnoreCase(req.getParams(), clause.getRight()),
          isCollectionOperator(clause.getOperator()));
      case WhereClauseIr.KIND_USER_CONTEXT -> new SourcedOperand(
          lookupIgnoreCase(req.getUserContext(), clause.getRight()), false);
      case WhereClauseIr.KIND_HEADER -> new SourcedOperand(
          lookupHeader(req.getHeaders(), clause.getRight()), false);
      case WhereClauseIr.KIND_COOKIE -> new SourcedOperand(
          lookupIgnoreCase(req.getCookies(), clause.getRight()), false);
      case WhereClauseIr.KIND_CMS_ITEM_STATUS -> new SourcedOperand(
          lookupIgnoreCase(req.getCmsItemStatus(), clause.getRight()), false);
      default -> null;
    };
  }

  private static void flattenInto(
      List<Object> values,
      Object sourced,
      WhereClauseIr clause,
      boolean splitComma,
      String effectiveType)
      throws PSPipelineIrException {
    if (sourced == null) {
      return;
    }
    if (sourced instanceof Collection<?> collection) {
      flattenCollection(values, collection, effectiveType);
      return;
    }
    if (sourced.getClass().isArray()) {
      flattenArray(values, sourced, effectiveType);
      return;
    }
    if (splitComma && sourced instanceof String text && text.contains(",")) {
      flattenCommaSeparated(values, text, effectiveType);
      return;
    }
    values.add(coerce(sourced, effectiveType));
  }

  private static void flattenCollection(
      List<Object> values, Collection<?> collection, String effectiveType)
      throws PSPipelineIrException {
    for (Object element : collection) {
      if (element != null) {
        values.add(coerce(element, effectiveType));
      }
    }
  }

  private static void flattenArray(List<Object> values, Object sourced, String effectiveType)
      throws PSPipelineIrException {
    int length = Array.getLength(sourced);
    for (int i = 0; i < length; i++) {
      Object element = Array.get(sourced, i);
      if (element != null) {
        values.add(coerce(element, effectiveType));
      }
    }
  }

  private static void flattenCommaSeparated(
      List<Object> values, String text, String effectiveType) throws PSPipelineIrException {
    for (String part : text.split(",")) {
      String trimmed = part.trim();
      if (!trimmed.isEmpty()) {
        values.add(coerce(trimmed, effectiveType));
      }
    }
  }

  /** Exact-then-case-insensitive map lookup (headers/params tolerate case variants). */
  public static Object lookupIgnoreCase(Map<String, ?> map, String name) {
    if (map == null || name == null) {
      return null;
    }
    if (map.containsKey(name)) {
      return map.get(name);
    }
    for (Map.Entry<String, ?> e : map.entrySet()) {
      if (e.getKey() != null && e.getKey().equalsIgnoreCase(name)) {
        return e.getValue();
      }
    }
    return null;
  }

  /**
   * Header lookup tolerant of classic CGI names: {@code HTTP_X_QA_TYPE} (and {@code X_QA_TYPE})
   * resolve against the {@code X-QA-Type} servlet header (agy review #8351 BLOCK 1).
   */
  public static Object lookupHeader(Map<String, ?> headers, String name) {
    Object direct = lookupIgnoreCase(headers, name);
    if (direct != null || headers == null || name == null) {
      return direct;
    }
    String normalized = normalizeCgiHeaderName(name);
    if (!normalized.equals(name)) {
      return lookupIgnoreCase(headers, normalized);
    }
    return null;
  }

  /** {@code HTTP_X_QA_TYPE} → {@code X-QA-Type}; other names pass through (trimmed). */
  public static String normalizeCgiHeaderName(String cgiName) {
    if (cgiName == null) {
      return null;
    }
    String trimmed = cgiName.trim();
    if (trimmed.regionMatches(true, 0, "HTTP_", 0, 5)) {
      trimmed = trimmed.substring(5);
    }
    StringBuilder out = new StringBuilder();
    boolean capitalize = true;
    for (int i = 0; i < trimmed.length(); i++) {
      char c = trimmed.charAt(i);
      if (c == '_') {
        out.append('-');
        capitalize = true;
      } else {
        out.append(capitalize ? Character.toUpperCase(c) : Character.toLowerCase(c));
        capitalize = false;
      }
    }
    return out.toString();
  }

  /** Validate a {@code TABLE.COLUMN} CMS item status reference against the classic table catalog. */
  public static boolean isSupportedCmsItemStatus(String reference) {
    if (reference == null) {
      return false;
    }
    int dot = reference.trim().indexOf('.');
    if (dot <= 0 || dot == reference.trim().length() - 1) {
      return false;
    }
    String table = reference.trim().substring(0, dot).toUpperCase(Locale.ROOT);
    return CMS_ITEM_STATUS_TABLES.contains(table);
  }
}
