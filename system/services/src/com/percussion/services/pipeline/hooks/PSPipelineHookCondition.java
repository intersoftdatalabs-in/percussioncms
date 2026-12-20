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

import com.percussion.services.pipeline.PSPipelineValueCoercion;
import com.percussion.services.pipeline.model.PipelineExecuteRequest;
import java.math.BigDecimal;
import java.util.Collection;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;

/**
 * Fail-closed condition evaluator for pipeline lifecycle hooks (parent #1690, CND-03, #8552).
 *
 * <p>Grammar (single predicate, blank condition = always run):
 *
 * <pre>
 *   condition := subject operator [ operand ]
 *   subject   := key | "param." key | "meta." key
 *              | "user." key | "header." key | "cookie." key | "cms." TABLE.COLUMN
 *   operator  := "exists" | "notExists" | "==" | "!=" | "&gt;" | "&gt;=" | "&lt;" | "&lt;=" | "contains"
 *   operand   := quoted-string | bare-token
 * </pre>
 *
 * <p>Bare subjects and {@code param.<key>} resolve request parameters; {@code meta.<key>}
 * resolves result metadata (post hooks only). The server-trusted Value-system subjects resolve
 * from the execute request's trusted context maps: {@code user.<key>} (user context, e.g. {@code
 * user.roles contains Admin}), {@code header.<key>} (request headers, CGI {@code HTTP_*} names
 * accepted), {@code cookie.<key>} (request cookies), and {@code cms.TABLE.COLUMN} (CMS item
 * status over {@code CONTENTSTATUS}/{@code WORKFLOWAPPS}/{@code STATES}). Quoted operands support
 * {@code '...'} or {@code "..."} with backslash escapes. Numeric comparison applies when both
 * sides parse as decimals; otherwise comparison is case-sensitive string comparison. An
 * absent/null subject never satisfies a comparison (use {@code exists} / {@code notExists} to
 * test presence).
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
    return matches(condition, requestParams, resultMeta, null);
  }

  /**
   * Request-aware overload (#8552): resolves the Value-system subject prefixes ({@code user.},
   * {@code header.}, {@code cookie.}, {@code cms.}) from the server-trusted context maps on the
   * execute request while preserving request-parameter and result-meta behavior.
   *
   * @param condition condition expression, blank/null means always true
   * @param requestParams request parameters, may be null
   * @param resultMeta result metadata map for post hooks, may be null
   * @param request execute request supplying trusted context maps, may be null
   * @return true when the hook should execute
   * @throws IllegalArgumentException when the condition expression is malformed
   */
  public static boolean matches(
      String condition,
      Map<String, Object> requestParams,
      Map<String, Object> resultMeta,
      PipelineExecuteRequest request) {
    Parsed parsed = parse(condition);
    if (parsed == null) {
      return true;
    }
    Lookup lookup = resolveSubject(parsed, requestParams, resultMeta, request);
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
      Parsed parsed,
      Map<String, Object> requestParams,
      Map<String, Object> resultMeta,
      PipelineExecuteRequest request) {
    return switch (parsed.source) {
      case META -> mapLookup(resultMeta, parsed.key);
      case PARAM -> mapLookup(requestParams, parsed.key);
      case USER_CONTEXT -> request == null
          ? Lookup.absent()
          : valueLookup(
              PSPipelineValueCoercion.lookupIgnoreCase(request.getUserContext(), parsed.key));
      case HEADER -> request == null
          ? Lookup.absent()
          : valueLookup(PSPipelineValueCoercion.lookupHeader(request.getHeaders(), parsed.key));
      case COOKIE -> request == null
          ? Lookup.absent()
          : valueLookup(
              PSPipelineValueCoercion.lookupIgnoreCase(request.getCookies(), parsed.key));
      case CMS_ITEM_STATUS -> request == null
          ? Lookup.absent()
          : valueLookup(
              PSPipelineValueCoercion.lookupIgnoreCase(request.getCmsItemStatus(), parsed.key));
    };
  }

  private static Lookup mapLookup(Map<String, Object> map, String key) {
    if (map == null || !map.containsKey(key)) {
      return Lookup.absent();
    }
    return valueLookup(map.get(key));
  }

  private static Lookup valueLookup(Object value) {
    return value == null ? Lookup.absent() : Lookup.of(value);
  }

  private static boolean compare(Object leftValue, String operand, Operation op) {
    String left = String.valueOf(leftValue);
    if (Operation.CONTAINS.equals(op)) {
      return containsOperand(leftValue, operand);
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

  /** {@code contains}: collection values (e.g. user roles) match when any element matches. */
  private static boolean containsOperand(Object leftValue, String operand) {
    if (leftValue instanceof Collection<?> collection) {
      for (Object element : collection) {
        if (element != null && String.valueOf(element).contains(operand)) {
          return true;
        }
      }
      return false;
    }
    return String.valueOf(leftValue).contains(operand);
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
    SubjectRef subject = parseSubject(rawSubject);
    validateSubject(subject, rawSubject);
    String operand = parseOperand(cursor, op);
    cursor.requireEnd();
    return new Parsed(subject.source(), subject.key(), op, operand);
  }

  /** Splits a raw subject token into its source and key by recognized prefix. */
  private static SubjectRef parseSubject(String rawSubject) {
    if (rawSubject.startsWith("param.")) {
      return new SubjectRef(Source.PARAM, rawSubject.substring("param.".length()));
    }
    if (rawSubject.startsWith("meta.")) {
      return new SubjectRef(Source.META, rawSubject.substring("meta.".length()));
    }
    if (rawSubject.startsWith("user.")) {
      return new SubjectRef(Source.USER_CONTEXT, rawSubject.substring("user.".length()));
    }
    if (rawSubject.startsWith("header.")) {
      return new SubjectRef(Source.HEADER, rawSubject.substring("header.".length()));
    }
    if (rawSubject.startsWith("cookie.")) {
      return new SubjectRef(Source.COOKIE, rawSubject.substring("cookie.".length()));
    }
    if (rawSubject.startsWith("cms.")) {
      return new SubjectRef(Source.CMS_ITEM_STATUS, rawSubject.substring("cms.".length()));
    }
    return new SubjectRef(Source.PARAM, rawSubject);
  }

  private static void validateSubject(SubjectRef subject, String rawSubject) {
    if (!KEY.matcher(subject.key()).matches()) {
      throw invalid("invalid subject '" + rawSubject + "'");
    }
    if (subject.source() == Source.CMS_ITEM_STATUS
        && !PSPipelineValueCoercion.isSupportedCmsItemStatus(subject.key())) {
      throw invalid(
          "CMS subject must be TABLE.COLUMN over CONTENTSTATUS, WORKFLOWAPPS, or STATES: "
              + rawSubject);
    }
  }

  /** Operand is present for every operator except {@code exists} / {@code notExists}. */
  private static String parseOperand(Cursor cursor, Operation op) {
    if (Operation.EXISTS.equals(op) || Operation.NOT_EXISTS.equals(op)) {
      return null;
    }
    return cursor.operand();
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

  private enum Source {
    PARAM,
    META,
    USER_CONTEXT,
    HEADER,
    COOKIE,
    CMS_ITEM_STATUS
  }

  private record SubjectRef(Source source, String key) {}

  private record Parsed(Source source, String key, Operation operation, String operand) {}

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
