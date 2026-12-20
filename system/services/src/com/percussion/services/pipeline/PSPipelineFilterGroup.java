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

import com.percussion.services.pipeline.model.FilterGroupIr;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import com.percussion.services.pipeline.model.WhereClauseIr;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Validate and evaluate nested selector filter groups (AND/OR trees of predicates).
 *
 * <p>SQL execute compiles the same tree to parenthesized WHERE; HTTP execute filters mapped
 * document rows in memory so Test invoke against the bundled fixture honors the nested
 * predicate.
 *
 * <p>Predicate left operands are either backend columns ({@code leftKind=COLUMN}) or
 * allow-listed SQL function expressions over a column ({@code leftKind=FUNCTION}, SEL-07/FN-01;
 * see {@link PSPipelineFunctionCatalog}). Both execute paths evaluate the same function catalog
 * so SQL and in-memory filtering agree, and raw authored text never reaches SQL unvalidated.
 */
public final class PSPipelineFilterGroup {

  /** Product SQL operator set for filter predicates (SEL-02), shared by save and execute. */
  public static final Set<String> SUPPORTED_OPERATORS =
      Set.of(
          "=", "<>", "!=", "<", "<=", ">", ">=", "LIKE", "NOT LIKE", "IN", "NOT IN", "IS NULL",
          "IS NOT NULL");

  private static final Set<String> SUPPORTED_RIGHT_KINDS =
      Set.of(
          WhereClauseIr.KIND_LITERAL,
          WhereClauseIr.KIND_PARAM,
          WhereClauseIr.KIND_COLUMN,
          WhereClauseIr.KIND_USER_CONTEXT,
          WhereClauseIr.KIND_HEADER,
          WhereClauseIr.KIND_COOKIE,
          WhereClauseIr.KIND_CMS_ITEM_STATUS,
          WhereClauseIr.KIND_COLLECTION);

  private static final Set<String> SUPPORTED_VALUE_TYPES =
      Set.of(
          WhereClauseIr.TYPE_STRING,
          WhereClauseIr.TYPE_NUMBER,
          WhereClauseIr.TYPE_BOOLEAN,
          WhereClauseIr.TYPE_DATE);

  private PSPipelineFilterGroup() {}

  public static boolean isPresent(FilterGroupIr group) {
    return group != null;
  }

  /**
   * Fail-closed structural validation for persist and execute.
   *
   * @param group never {@code null}
   */
  public static void validate(FilterGroupIr group) throws PSPipelineIrException {
    Objects.requireNonNull(group, "group");
    int[] nodes = {0};
    validateNode(group, 1, nodes, true);
  }

  private static void validateNode(FilterGroupIr node, int depth, int[] nodes, boolean root)
      throws PSPipelineIrException {
    if (node == null) {
      throw new PSPipelineIrException("Filter group contains a null node");
    }
    nodes[0]++;
    if (nodes[0] > FilterGroupIr.MAX_NODES) {
      throw new PSPipelineIrException(
          "Filter group exceeds " + FilterGroupIr.MAX_NODES + " nodes");
    }
    if (depth > FilterGroupIr.MAX_DEPTH) {
      throw new PSPipelineIrException(
          "Filter group exceeds max nesting depth " + FilterGroupIr.MAX_DEPTH);
    }
    if (root && !node.isGroup()) {
      throw new PSPipelineIrException("Filter group root must be type GROUP");
    }
    if (node.isGroup()) {
      validateGroupNode(node, depth, nodes);
      return;
    }
    if (!node.isPredicate()) {
      throw new PSPipelineIrException(
          "Filter node type must be GROUP or PREDICATE (got " + node.getType() + ")");
    }
    validatePredicateNode(node);
  }

  private static void validateGroupNode(FilterGroupIr node, int depth, int[] nodes)
      throws PSPipelineIrException {
    String op = node.normalizedOp();
    if (!FilterGroupIr.OP_AND.equals(op) && !FilterGroupIr.OP_OR.equals(op)) {
      throw new PSPipelineIrException("Filter group op must be AND or OR (got " + op + ")");
    }
    List<FilterGroupIr> children = node.getChildren();
    if (children == null || children.isEmpty()) {
      throw new PSPipelineIrException("Filter group must have at least one child");
    }
    for (FilterGroupIr child : children) {
      validateNode(child, depth + 1, nodes, false);
    }
  }

  private static void validatePredicateNode(FilterGroupIr node) throws PSPipelineIrException {
    String leftKind = upperOrEmpty(node.getLeftKind());
    boolean functionLeft = WhereClauseIr.KIND_FUNCTION.equals(leftKind);
    if (!WhereClauseIr.KIND_COLUMN.equals(leftKind) && !functionLeft) {
      throw new PSPipelineIrException("Filter predicate leftKind must be COLUMN or FUNCTION");
    }
    validateLeftOperand(node, functionLeft);
    String rawOperator = node.getOperator();
    if (rawOperator == null || rawOperator.isBlank()) {
      throw new PSPipelineIrException("Filter predicate operator is required");
    }
    String rightKind = upperOrEmpty(node.getRightKind());
    validateRightKind(rightKind);
    validateValueType(upperOrEmpty(node.getValueType()));
    String op = normalizeOperator(rawOperator);
    // SEL-02 (parent #1690): enforce the product SQL operator set at save time, not only at
    // execute time in the planner/in-memory evaluator. An unsupported operator previously
    // persisted cleanly and failed later with no authoring feedback.
    if (!SUPPORTED_OPERATORS.contains(op)) {
      throw new PSPipelineIrException(
          "Filter predicate operator not supported: "
              + rawOperator
              + " (supported: =, <>, !=, <, <=, >, >=, LIKE, NOT LIKE, IN, NOT IN, IS NULL,"
              + " IS NOT NULL)");
    }
    validateOperandCombination(node, op, rightKind);
  }

  private static void validateLeftOperand(FilterGroupIr node, boolean functionLeft)
      throws PSPipelineIrException {
    if (node.getLeft() == null || node.getLeft().isBlank()) {
      throw new PSPipelineIrException(
          functionLeft
              ? "Filter predicate SQL function expression is required"
              : "Filter predicate column is required");
    }
    if (functionLeft) {
      try {
        PSPipelineFunctionCatalog.parseExpression(node.getLeft());
      } catch (IllegalArgumentException e) {
        throw new PSPipelineIrException(
            "Filter predicate SQL function is invalid: " + e.getMessage(), e);
      }
    }
  }

  private static void validateRightKind(String rightKind) throws PSPipelineIrException {
    if (!SUPPORTED_RIGHT_KINDS.contains(rightKind)) {
      throw new PSPipelineIrException(
          "Filter predicate rightKind must be LITERAL, PARAM, COLUMN, USER_CONTEXT, HEADER,"
              + " COOKIE, CMS_ITEM_STATUS, or COLLECTION");
    }
  }

  private static void validateValueType(String valueType) throws PSPipelineIrException {
    if (!valueType.isBlank() && !SUPPORTED_VALUE_TYPES.contains(valueType)) {
      throw new PSPipelineIrException(
          "Filter predicate valueType must be STRING, NUMBER, BOOLEAN, or DATE");
    }
  }

  private static void validateOperandCombination(FilterGroupIr node, String op, String rightKind)
      throws PSPipelineIrException {
    if ("IS NULL".equals(op) || "IS NOT NULL".equals(op)) {
      return;
    }
    validateCollectionOperand(node, op, rightKind);
    validateCmsItemStatusOperand(node, rightKind);
    validateRequiredRight(node, rightKind);
  }

  private static void validateCollectionOperand(FilterGroupIr node, String op, String rightKind)
      throws PSPipelineIrException {
    boolean collectionOp = WhereClauseIr.OP_IN.equals(op) || WhereClauseIr.OP_NOT_IN.equals(op);
    if (WhereClauseIr.KIND_COLLECTION.equals(rightKind)) {
      if (!collectionOp) {
        throw new PSPipelineIrException(
            "Filter predicate COLLECTION rightKind requires operator IN or NOT IN");
      }
      if (!hasCollectionValues(node) && (node.getRight() == null || node.getRight().isBlank())) {
        throw new PSPipelineIrException(
            "Filter predicate COLLECTION requires rightValues or a source param name");
      }
    } else if (collectionOp && WhereClauseIr.KIND_COLUMN.equals(rightKind)) {
      throw new PSPipelineIrException(
          "Filter predicate IN/NOT IN cannot use a COLUMN right operand");
    }
  }

  private static boolean hasCollectionValues(FilterGroupIr node) {
    return node.getRightValues() != null
        && node.getRightValues().stream().anyMatch(v -> v != null && !v.isBlank());
  }

  private static void validateCmsItemStatusOperand(FilterGroupIr node, String rightKind)
      throws PSPipelineIrException {
    if (WhereClauseIr.KIND_CMS_ITEM_STATUS.equals(rightKind)
        && !PSPipelineValueCoercion.isSupportedCmsItemStatus(node.getRight())) {
      throw new PSPipelineIrException(
          "Filter predicate CMS_ITEM_STATUS value must be TABLE.COLUMN over CONTENTSTATUS,"
              + " WORKFLOWAPPS, or STATES");
    }
  }

  private static void validateRequiredRight(FilterGroupIr node, String rightKind)
      throws PSPipelineIrException {
    if (!WhereClauseIr.KIND_COLLECTION.equals(rightKind)
        && (node.getRight() == null || node.getRight().isBlank())
        && !node.isOmitWhenNull()) {
      throw new PSPipelineIrException("Filter predicate value is required");
    }
  }

  private static String upperOrEmpty(String value) {
    return value != null ? value.trim().toUpperCase(Locale.ROOT) : "";
  }

  /**
   * Keep rows that match the nested group. Empty result is a real filter outcome (not invented
   * rows).
   */
  public static List<Map<String, Object>> filterRows(
      FilterGroupIr group, List<Map<String, Object>> rows, Map<String, Object> params)
      throws PSPipelineIrException {
    return filterRows(group, rows, PipelineExecuteRequest.ofParams(params));
  }

  /**
   * Request-aware overload (#8351): PARAM reads request params; USER_CONTEXT/HEADER/COOKIE/
   * CMS_ITEM_STATUS read the server-trusted context maps on the execute request.
   */
  public static List<Map<String, Object>> filterRows(
      FilterGroupIr group, List<Map<String, Object>> rows, PipelineExecuteRequest request)
      throws PSPipelineIrException {
    if (group == null) {
      return rows != null ? rows : List.of();
    }
    validate(group);
    if (rows == null || rows.isEmpty()) {
      return List.of();
    }
    PipelineExecuteRequest req = request != null ? request : PipelineExecuteRequest.empty();
    List<Map<String, Object>> out = new ArrayList<>();
    for (Map<String, Object> row : rows) {
      if (matches(group, row, req)) {
        out.add(row);
      }
    }
    return out;
  }

  static boolean matches(
      FilterGroupIr node, Map<String, Object> row, PipelineExecuteRequest request)
      throws PSPipelineIrException {
    if (node == null) {
      return true;
    }
    if (node.isGroup()) {
      return matchesGroup(node, row, request);
    }
    Boolean pred = matchPredicate(node, row, request);
    return pred == null || pred;
  }

  private static boolean matchesGroup(
      FilterGroupIr node, Map<String, Object> row, PipelineExecuteRequest request)
      throws PSPipelineIrException {
    List<FilterGroupIr> children = node.getChildren();
    if (children == null || children.isEmpty()) {
      return true;
    }
    boolean and = FilterGroupIr.OP_AND.equals(node.normalizedOp());
    Boolean acc = null;
    for (FilterGroupIr child : children) {
      Boolean childMatch = child == null ? null : matchOrSkip(child, row, request);
      acc = combineGroupMatch(acc, childMatch, and);
    }
    return acc == null || acc;
  }

  private static Boolean combineGroupMatch(Boolean acc, Boolean childMatch, boolean and) {
    if (childMatch == null) {
      return acc;
    }
    if (acc == null) {
      return childMatch;
    }
    return and ? acc && childMatch : acc || childMatch;
  }

  private static Boolean matchOrSkip(
      FilterGroupIr node, Map<String, Object> row, PipelineExecuteRequest request)
      throws PSPipelineIrException {
    if (node.isGroup()) {
      return matches(node, row, request);
    }
    return matchPredicate(node, row, request);
  }

  /**
   * @return {@code null} when omitWhenNull skipped the predicate
   */
  private static Boolean matchPredicate(
      FilterGroupIr node, Map<String, Object> row, PipelineExecuteRequest request)
      throws PSPipelineIrException {
    String op = normalizeOperator(node.getOperator());
    Object leftVal = leftValue(node, row);
    Boolean unary = matchUnaryOperator(op, leftVal);
    if (unary != null) {
      return unary;
    }
    String rightKind = predicateRightKind(node);
    if (WhereClauseIr.KIND_COLUMN.equals(rightKind)) {
      return matchColumnPredicate(node, op, leftVal, row);
    }
    // Blank LITERAL restores the classic omitWhenNull contract (#8351 agy BLOCK 2): a blank
    // authored literal is skipped when omitWhenNull, else rejected as missing — never compared.
    if (isBlankLiteral(rightKind, node)) {
      return blankLiteralOutcome(node);
    }
    return matchResolvedValues(node, op, leftVal, rightKind, request);
  }

  /**
   * Resolve the predicate left operand: a column lookup, or an allow-listed SQL function applied
   * in memory to the referenced column value (SEL-07/FN-01).
   */
  private static Object leftValue(FilterGroupIr node, Map<String, Object> row)
      throws PSPipelineIrException {
    String leftKind =
        node.getLeftKind() != null
            ? node.getLeftKind().trim().toUpperCase(Locale.ROOT)
            : "";
    if (WhereClauseIr.KIND_FUNCTION.equals(leftKind)) {
      PSPipelineFunctionCatalog.SqlFunctionCall call =
          PSPipelineFunctionCatalog.parseExpression(node.getLeft());
      try {
        return PSPipelineFunctionCatalog.evaluate(call, lookup(row, call.column()));
      } catch (IllegalArgumentException e) {
        throw new PSPipelineIrException(
            "Filter predicate SQL function " + call.name() + " failed: " + e.getMessage(), e);
      }
    }
    return lookup(row, node.getLeft());
  }

  private static Boolean matchUnaryOperator(String op, Object leftVal) {
    if ("IS NULL".equals(op)) {
      return leftVal == null;
    }
    if ("IS NOT NULL".equals(op)) {
      return leftVal != null;
    }
    return null;
  }

  private static String predicateRightKind(FilterGroupIr node) {
    return node.getRightKind() != null
        ? node.getRightKind().trim().toUpperCase(Locale.ROOT)
        : WhereClauseIr.KIND_LITERAL;
  }

  private static boolean matchColumnPredicate(
      FilterGroupIr node, String op, Object leftVal, Map<String, Object> row)
      throws PSPipelineIrException {
    if (PSPipelineValueCoercion.isCollectionOperator(op)) {
      throw new PSPipelineIrException(
          "Filter predicate IN/NOT IN cannot use a COLUMN right operand");
    }
    return compare(leftVal, op, lookup(row, node.getRight()));
  }

  private static boolean isBlankLiteral(String rightKind, FilterGroupIr node) {
    return WhereClauseIr.KIND_LITERAL.equals(rightKind)
        && (node.getRight() == null || node.getRight().isBlank());
  }

  private static Boolean blankLiteralOutcome(FilterGroupIr node) throws PSPipelineIrException {
    if (node.isOmitWhenNull()) {
      return null;
    }
    throw new PSPipelineIrException("Filter predicate value is required");
  }

  private static Boolean matchResolvedValues(
      FilterGroupIr node, String op, Object leftVal, String rightKind,
      PipelineExecuteRequest request)
      throws PSPipelineIrException {
    WhereClauseIr clause = node.toWhereClause();
    List<Object> values = PSPipelineValueCoercion.resolveValues(clause, request);
    if (values.isEmpty()) {
      return missingOperandOutcome(node, rightKind);
    }
    if (PSPipelineValueCoercion.isCollectionOperator(op)) {
      boolean found = values.stream().anyMatch(v -> compareValues(leftVal, v) == 0);
      return WhereClauseIr.OP_IN.equals(op) ? found : !found;
    }
    return compare(leftVal, op, values.get(0));
  }

  private static Boolean missingOperandOutcome(FilterGroupIr node, String rightKind)
      throws PSPipelineIrException {
    if (node.isOmitWhenNull()) {
      return null;
    }
    throw new PSPipelineIrException(
        "Missing value for filter group " + rightKind + " operand: " + node.getRight());
  }

  private static boolean compare(Object left, String op, Object right) throws PSPipelineIrException {
    if ("LIKE".equals(op) || "NOT LIKE".equals(op)) {
      boolean like = like(stringify(left), stringify(right));
      return "LIKE".equals(op) == like;
    }
    int cmp = compareValues(left, right);
    return switch (op) {
      case "=" -> cmp == 0;
      case "<>", "!=" -> cmp != 0;
      case "<" -> cmp < 0;
      case "<=" -> cmp <= 0;
      case ">" -> cmp > 0;
      case ">=" -> cmp >= 0;
      default -> throw new PSPipelineIrException("Unsupported filter operator: " + op);
    };
  }

  private static int compareValues(Object left, Object right) {
    if (left == null && right == null) {
      return 0;
    }
    if (left == null) {
      return -1;
    }
    if (right == null) {
      return 1;
    }
    // DATE-typed literals coerce to Timestamp (#8351 agy BLOCK 3): compare temporally so an
    // ISO date string in a row matches the coerced instant instead of its string form.
    java.time.Instant lt = toInstant(left);
    java.time.Instant rt = toInstant(right);
    if (lt != null && rt != null) {
      return lt.compareTo(rt);
    }
    if (left instanceof Boolean || right instanceof Boolean) {
      return stringify(left).compareToIgnoreCase(stringify(right));
    }
    BigDecimal ln = toNumber(left);
    BigDecimal rn = toNumber(right);
    if (ln != null && rn != null) {
      return ln.compareTo(rn);
    }
    return stringify(left).compareTo(stringify(right));
  }

  private static java.time.Instant toInstant(Object value) {
    java.time.Instant temporal = toInstantFromTemporal(value);
    if (temporal != null) {
      return temporal;
    }
    if (value instanceof String text) {
      return parseInstantString(text.trim());
    }
    return null;
  }

  private static java.time.Instant toInstantFromTemporal(Object value) {
    if (value instanceof java.sql.Timestamp ts) {
      return ts.toInstant();
    }
    // java.sql.Date/Time override toInstant() to throw UnsupportedOperationException (#8440 B1):
    // DATE via its local date at start of day, TIME and generic util.Date via epoch millis.
    if (value instanceof java.sql.Date sqlDate) {
      return sqlDate.toLocalDate().atStartOfDay(java.time.ZoneId.systemDefault()).toInstant();
    }
    if (value instanceof java.sql.Time sqlTime) {
      return java.time.Instant.ofEpochMilli(sqlTime.getTime());
    }
    if (value instanceof java.util.Date d) {
      return java.time.Instant.ofEpochMilli(d.getTime());
    }
    if (value instanceof java.time.Instant instant) {
      return instant;
    }
    if (value instanceof java.time.LocalDateTime ldt) {
      return ldt.atZone(java.time.ZoneId.systemDefault()).toInstant();
    }
    if (value instanceof java.time.LocalDate ld) {
      return ld.atStartOfDay(java.time.ZoneId.systemDefault()).toInstant();
    }
    return null;
  }

  private static java.time.Instant parseInstantString(String trimmed) {
    java.time.Instant parsed = tryParseInstant(trimmed);
    if (parsed != null) {
      return parsed;
    }
    parsed = tryParseOffsetDateTime(trimmed);
    if (parsed != null) {
      return parsed;
    }
    parsed = tryParseLocalDateTime(trimmed);
    if (parsed != null) {
      return parsed;
    }
    return tryParseLocalDate(trimmed);
  }

  private static java.time.Instant tryParseInstant(String trimmed) {
    try {
      return java.time.Instant.parse(trimmed);
    } catch (RuntimeException ignored) {
      return null;
    }
  }

  private static java.time.Instant tryParseOffsetDateTime(String trimmed) {
    try {
      return java.time.OffsetDateTime.parse(trimmed).toInstant();
    } catch (RuntimeException ignored) {
      return null;
    }
  }

  private static java.time.Instant tryParseLocalDateTime(String trimmed) {
    try {
      return java.time.LocalDateTime.parse(trimmed)
          .atZone(java.time.ZoneId.systemDefault())
          .toInstant();
    } catch (RuntimeException ignored) {
      return null;
    }
  }

  private static java.time.Instant tryParseLocalDate(String trimmed) {
    try {
      return java.time.LocalDate.parse(trimmed)
          .atStartOfDay(java.time.ZoneId.systemDefault())
          .toInstant();
    } catch (RuntimeException ignored) {
      return null;
    }
  }

  private static BigDecimal toNumber(Object value) {
    if (value instanceof Number n) {
      return new BigDecimal(n.toString());
    }
    if (value == null) {
      return null;
    }
    String s = stringify(value);
    if (s.isBlank()) {
      return null;
    }
    try {
      return new BigDecimal(s);
    } catch (NumberFormatException e) {
      return null;
    }
  }

  private static boolean like(String value, String pattern) {
    if (pattern == null) {
      return false;
    }
    String v = value != null ? value : "";
    StringBuilder regex = new StringBuilder();
    regex.append('^');
    for (int i = 0; i < pattern.length(); i++) {
      char c = pattern.charAt(i);
      if (c == '%') {
        regex.append(".*");
      } else if (c == '_') {
        regex.append('.');
      } else {
        regex.append(Pattern.quote(String.valueOf(c)));
      }
    }
    regex.append('$');
    return Pattern.compile(regex.toString(), Pattern.DOTALL).matcher(v).matches();
  }

  private static String stringify(Object value) {
    return value == null ? "" : String.valueOf(value);
  }

  private static Object lookup(Map<String, Object> row, String field) {
    if (row == null || field == null || field.isBlank()) {
      return null;
    }
    String key = field.trim();
    if (row.containsKey(key)) {
      return row.get(key);
    }
    for (Map.Entry<String, Object> e : row.entrySet()) {
      if (e.getKey() != null && e.getKey().equalsIgnoreCase(key)) {
        return e.getValue();
      }
    }
    int dot = key.lastIndexOf('.');
    if (dot >= 0 && dot < key.length() - 1) {
      return lookup(row, key.substring(dot + 1));
    }
    return null;
  }

  private static String normalizeOperator(String opRaw) throws PSPipelineIrException {
    if (opRaw == null || opRaw.isBlank()) {
      throw new PSPipelineIrException("Filter predicate operator is required");
    }
    String t = opRaw.trim().replaceAll("\\s+", " ");
    if ("!=".equals(t) || "<>".equals(t) || "=".equals(t) || "<".equals(t) || ">".equals(t)
        || "<=".equals(t) || ">=".equals(t)) {
      return t;
    }
    return t.toUpperCase(Locale.ROOT);
  }

}
