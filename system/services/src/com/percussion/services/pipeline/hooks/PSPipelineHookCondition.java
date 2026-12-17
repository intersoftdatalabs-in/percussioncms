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

package com.percussion.services.pipeline.hooks;

import java.math.BigDecimal;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;

/**
 * Fail-closed condition evaluator for pipeline lifecycle hooks (parent #1690, CND-03).
 *
 * <p>Grammar (single predicate, blank condition = always run):
 *
 * <pre>
 *   condition := subject operator [ operand ]
 *   subject   := key | "param." key | "meta." key
 *   operator  := "exists" | "notExists" | "==" | "!=" | "&gt;" | "&gt;=" | "&lt;" | "&lt;=" | "contains"
 *   operand   := quoted-string | bare-token
 * </pre>
 *
 * <p>Bare subjects resolve request parameters; {@code meta.<key>} resolves result metadata (post
 * hooks only). Quoted operands support {@code '...'} or {@code "..."} with backslash escapes.
 * Numeric comparison applies when both sides parse as decimals; otherwise comparison is
 * case-sensitive string comparison. An absent/null subject never satisfies a comparison (use
 * {@code exists} / {@code notExists} to test presence).
 */
public final class PSPipelineHookCondition {

  private static final Pattern KEY = Pattern.compile("[A-Za-z_][A-Za-z0-9_.-]*");

  private PSPipelineHookCondition() {}

  /**
   * Validate condition syntax (blank is valid and means always run).
   *
   * @param condition condition expression, may be null or blank
   * @throws IllegalArgumentException when the expression is malformed
   */
  public static void validate(String condition) {
    parse(condition);
  }

  /**
   * Evaluate a condition against request parameters and optional result metadata.
   *
   * @param condition condition expression, blank/null means always true
   * @param requestParams request parameters, may be null
   * @param resultMeta result metadata map for post hooks, may be null
   * @return true when the hook should execute
   * @throws IllegalArgumentException when the condition expression is malformed
   */
  public static boolean matches(
      String condition, Map<String, Object> requestParams, Map<String, Object> resultMeta) {
    Parsed parsed = parse(condition);
    if (parsed == null) {
      return true;
    }
    Lookup lookup = resolveSubject(parsed, requestParams, resultMeta);
    if (Operation.EXISTS.equals(parsed.operation)) {
      return lookup.present;
    }
    if (Operation.NOT_EXISTS.equals(parsed.operation)) {
      return !lookup.present;
    }
    if (!lookup.present || lookup.value == null) {
      return false;
    }
    return compare(lookup.value, parsed.operand, parsed.operation);
  }

  private static Lookup resolveSubject(
      Parsed parsed, Map<String, Object> requestParams, Map<String, Object> resultMeta) {
    if (parsed.meta) {
      if (resultMeta == null || !resultMeta.containsKey(parsed.key)) {
        return Lookup.absent();
      }
      Object v = resultMeta.get(parsed.key);
      return v == null ? Lookup.absent() : Lookup.of(v);
    }
    if (requestParams == null || !requestParams.containsKey(parsed.key)) {
      return Lookup.absent();
    }
    Object v = requestParams.get(parsed.key);
    return v == null ? Lookup.absent() : Lookup.of(v);
  }

  private static boolean compare(Object leftValue, String operand, Operation op) {
    String left = String.valueOf(leftValue);
    if (Operation.CONTAINS.equals(op)) {
      return left.contains(operand);
    }
    BigDecimal leftNum = tryDecimal(left);
    BigDecimal rightNum = tryDecimal(operand);
    int cmp;
    if (leftNum != null && rightNum != null) {
      cmp = leftNum.compareTo(rightNum);
    } else {
      cmp = left.compareTo(operand);
    }
    return switch (op) {
      case EQ -> cmp == 0;
      case NE -> cmp != 0;
      case GT -> cmp > 0;
      case GTE -> cmp >= 0;
      case LT -> cmp < 0;
      case LTE -> cmp <= 0;
      default -> false;
    };
  }

  private static BigDecimal tryDecimal(String raw) {
    if (raw == null) {
      return null;
    }
    String trimmed = raw.trim();
    if (trimmed.isEmpty()) {
      return null;
    }
    try {
      return new BigDecimal(trimmed);
    } catch (NumberFormatException e) {
      return null;
    }
  }

  private static Parsed parse(String condition) {
    if (StringUtils.isBlank(condition)) {
      return null;
    }
    String text = condition.trim();
    if (text.length() > 500) {
      throw invalid("condition exceeds 500 characters");
    }
    Cursor cursor = new Cursor(text);
    String rawSubject = cursor.word("subject");
    String opToken = cursor.word("operator").toLowerCase(Locale.ROOT);
    Operation op = Operation.fromToken(opToken);
    if (op == null) {
      throw invalid("unsupported operator '" + opToken + "'");
    }
    boolean meta = false;
    String key = rawSubject;
    if (rawSubject.startsWith("param.")) {
      key = rawSubject.substring("param.".length());
    } else if (rawSubject.startsWith("meta.")) {
      meta = true;
      key = rawSubject.substring("meta.".length());
    }
    if (!KEY.matcher(key).matches()) {
      throw invalid("invalid subject '" + rawSubject + "'");
    }
    String operand = null;
    if (!Operation.EXISTS.equals(op) && !Operation.NOT_EXISTS.equals(op)) {
      operand = cursor.operand();
    }
    cursor.requireEnd();
    return new Parsed(meta, key, op, operand);
  }

  private static IllegalArgumentException invalid(String detail) {
    return new IllegalArgumentException("Invalid hook condition: " + detail);
  }

  private enum Operation {
    EXISTS,
    NOT_EXISTS,
    EQ,
    NE,
    GT,
    GTE,
    LT,
    LTE,
    CONTAINS;

    static Operation fromToken(String token) {
      return switch (token) {
        case "exists" -> EXISTS;
        case "notexists", "not-exists" -> NOT_EXISTS;
        case "==" -> EQ;
        case "!=" -> NE;
        case ">" -> GT;
        case ">=" -> GTE;
        case "<" -> LT;
        case "<=" -> LTE;
        case "contains" -> CONTAINS;
        default -> null;
      };
    }
  }

  private record Parsed(boolean meta, String key, Operation operation, String operand) {}

  private record Lookup(boolean present, Object value) {
    static Lookup absent() {
      return new Lookup(false, null);
    }

    static Lookup of(Object value) {
      return new Lookup(true, value);
    }
  }

  private static final class Cursor {
    private final String text;
    private int pos;

    Cursor(String text) {
      this.text = text;
    }

    private void skipSpace() {
      while (pos < text.length() && Character.isWhitespace(text.charAt(pos))) {
        pos++;
      }
    }

    String word(String what) {
      skipSpace();
      int start = pos;
      while (pos < text.length() && !Character.isWhitespace(text.charAt(pos))) {
        pos++;
      }
      if (start == pos) {
        throw invalid("missing " + what);
      }
      return text.substring(start, pos);
    }

    String operand() {
      skipSpace();
      if (pos >= text.length()) {
        throw invalid("missing operand");
      }
      char c = text.charAt(pos);
      if (c != '\'' && c != '"') {
        return bareOperand();
      }
      return quotedOperand(c);
    }

    private String bareOperand() {
      int start = pos;
      while (pos < text.length() && !Character.isWhitespace(text.charAt(pos))) {
        pos++;
      }
      return text.substring(start, pos);
    }

    private String quotedOperand(char quote) {
      pos++;
      StringBuilder out = new StringBuilder();
      while (pos < text.length()) {
        char ch = text.charAt(pos++);
        if (ch == '\\') {
          if (pos >= text.length()) {
            throw invalid("unterminated escape");
          }
          out.append(text.charAt(pos++));
        } else if (ch == quote) {
          return out.toString();
        } else {
          out.append(ch);
        }
      }
      throw invalid("unterminated quoted operand");
    }

    void requireEnd() {
      skipSpace();
      if (pos < text.length()) {
        throw invalid("unexpected trailing token '" + text.substring(pos) + "'");
      }
    }
  }
}
