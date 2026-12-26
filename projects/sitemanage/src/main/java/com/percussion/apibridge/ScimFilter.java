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

package com.percussion.apibridge;

import com.percussion.rest.scim.ScimException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;

/**
 * Bounded recursive-descent parser and AST evaluator for the SCIM 2.0 filter grammar (RFC 7644
 * section 3.4.2.2), extended with the full comparison operator set ({@code eq}, {@code ne}, {@code
 * co}, {@code sw}, {@code ew}, {@code pr}, {@code gt}, {@code ge}, {@code lt}, {@code le}),
 * boolean logic ({@code and}, {@code or}, {@code not}), and parenthesized grouping (#9195, parent
 * #8977).
 *
 * <p>Precedence matches RFC 7644: {@code not} binds tightest, then {@code and}, then {@code or}.
 * Attribute paths and operators are case-insensitive; string comparisons are case-insensitive
 * (matching the original single-predicate behavior). Absent attributes never satisfy a value
 * comparison (including {@code ne}) or {@code pr}; wrap a comparison in {@code not (...)} to match
 * missing values explicitly.
 *
 * <p>The parser is deliberately bounded so a hostile IdP cannot burn CPU or stack on a crafted
 * {@code filter} query parameter: input length, parenthesis nesting depth, and clause count are
 * capped and every violation returns a SCIM {@code 400} {@code invalidFilter} error.
 */
final class ScimFilter {

  /** Maximum accepted serialized filter length in characters. */
  static final int MAX_FILTER_LENGTH = 4096;

  /** Maximum accepted parenthesis nesting depth (including {@code not (...)} frames). */
  static final int MAX_NESTING_DEPTH = 10;

  /** Maximum accepted comparison/presence clauses in one filter expression. */
  static final int MAX_CLAUSES = 100;

  /** Attribute value type used to validate operators and comparison values. */
  enum Kind {
    STRING,
    BOOLEAN,
    TIMESTAMP
  }

  private final Node root;

  private ScimFilter(Node root) {
    this.root = root;
  }

  /**
   * Parse and validate a filter expression against the supplied attribute schema.
   *
   * @param filter the raw {@code filter} query parameter
   * @param attributeKinds maps a lower-cased attribute path to its {@link Kind}, or {@code null}
   *     when the attribute is unsupported
   * @return the parsed filter, ready to evaluate with {@link #matches(Map)}
   * @throws ScimException {@code 400 invalidFilter} for any malformed or unsupported expression
   */
  static ScimFilter parse(String filter, Function<String, Kind> attributeKinds) {
    if (filter == null) {
      throw invalid("filter is required");
    }
    if (filter.length() > MAX_FILTER_LENGTH) {
      throw invalid("filter exceeds maximum length of " + MAX_FILTER_LENGTH + " characters");
    }
    return new Parser(filter, attributeKinds).parse();
  }

  /** Evaluate the parsed filter against one resource's attribute values. */
  boolean matches(Map<String, Object> values) {
    return root.eval(values == null ? Map.of() : values);
  }

  // ---------------------------------------------------------------------------------------------
  // AST
  // ---------------------------------------------------------------------------------------------

  private interface Node {
    boolean eval(Map<String, Object> values);
  }

  private record AndNode(Node left, Node right) implements Node {
    @Override
    public boolean eval(Map<String, Object> values) {
      return left.eval(values) && right.eval(values);
    }
  }

  private record OrNode(Node left, Node right) implements Node {
    @Override
    public boolean eval(Map<String, Object> values) {
      return left.eval(values) || right.eval(values);
    }
  }

  private record NotNode(Node child) implements Node {
    @Override
    public boolean eval(Map<String, Object> values) {
      return !child.eval(values);
    }
  }

  private record PresentNode(String attribute) implements Node {
    @Override
    public boolean eval(Map<String, Object> values) {
      Object raw = values.get(attribute);
      if (raw == null) {
        return false;
      }
      if (raw instanceof String text) {
        return !text.isBlank();
      }
      return true;
    }
  }

  private enum Operator {
    EQ,
    NE,
    CO,
    SW,
    EW,
    GT,
    GE,
    LT,
    LE
  }

  private record CompareNode(String attribute, Operator operator, Kind kind, Object expected)
      implements Node {
    @Override
    public boolean eval(Map<String, Object> values) {
      Object candidate = normalize(values.get(attribute), kind);
      if (candidate == null) {
        return false;
      }
      return switch (kind) {
        case BOOLEAN -> {
          boolean same = expected.equals(candidate);
          yield operator == Operator.EQ ? same : !same;
        }
        case TIMESTAMP -> {
          int cmp = ((Instant) candidate).compareTo((Instant) expected);
          yield switch (operator) {
            case EQ -> cmp == 0;
            case NE -> cmp != 0;
            case GT -> cmp > 0;
            case GE -> cmp >= 0;
            case LT -> cmp < 0;
            case LE -> cmp <= 0;
            default -> false;
          };
        }
        case STRING -> {
          String actual = (String) candidate;
          String wanted = (String) expected;
          yield switch (operator) {
            case EQ -> actual.equalsIgnoreCase(wanted);
            case NE -> !actual.equalsIgnoreCase(wanted);
            case CO -> lower(actual).contains(lower(wanted));
            case SW -> lower(actual).startsWith(lower(wanted));
            case EW -> lower(actual).endsWith(lower(wanted));
            case GT -> actual.compareToIgnoreCase(wanted) > 0;
            case GE -> actual.compareToIgnoreCase(wanted) >= 0;
            case LT -> actual.compareToIgnoreCase(wanted) < 0;
            case LE -> actual.compareToIgnoreCase(wanted) <= 0;
          };
        }
      };
    }
  }

  private static String lower(String value) {
    return value.toLowerCase(Locale.ROOT);
  }

  private static Object normalize(Object raw, Kind kind) {
    if (raw == null) {
      return null;
    }
    if (kind == Kind.TIMESTAMP) {
      if (raw instanceof Instant instant) {
        return instant;
      }
      return raw instanceof String text ? parseInstantOrNull(text) : null;
    }
    if (kind == Kind.BOOLEAN) {
      if (raw instanceof Boolean bool) {
        return bool;
      }
      if (raw instanceof String text) {
        return parseBooleanOrNull(text);
      }
      return null;
    }
    return raw instanceof String ? raw : null;
  }

  private static Boolean parseBooleanOrNull(String text) {
    if (text == null) {
      return null;
    }
    String trimmed = text.trim();
    if (trimmed.equalsIgnoreCase("true")) {
      return Boolean.TRUE;
    }
    if (trimmed.equalsIgnoreCase("false")) {
      return Boolean.FALSE;
    }
    return null;
  }

  private static Instant parseInstantOrNull(String text) {
    if (text == null) {
      return null;
    }
    String trimmed = text.trim();
    if (trimmed.isEmpty()) {
      return null;
    }
    try {
      return Instant.parse(trimmed);
    } catch (DateTimeParseException ignored) {
      // try offset / local forms below
    }
    try {
      return OffsetDateTime.parse(trimmed).toInstant();
    } catch (DateTimeParseException ignored) {
      // try local date-time (RFC 7643 dateTime always carries an offset; tolerate missing one)
    }
    try {
      return LocalDateTime.parse(trimmed).toInstant(ZoneOffset.UTC);
    } catch (DateTimeParseException ignored) {
      return null;
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Parser
  // ---------------------------------------------------------------------------------------------

  private static ScimException invalid(String reason) {
    return ScimException.invalidFilter("Invalid SCIM filter: " + reason);
  }

  private static final class Parser {
    private final String source;
    private final int length;
    private final Function<String, Kind> attributeKinds;
    private int position;
    private int depth;
    private int clauses;

    private Parser(String source, Function<String, Kind> attributeKinds) {
      this.source = source;
      this.length = source.length();
      this.attributeKinds = attributeKinds == null ? attr -> null : attributeKinds;
    }

    private ScimFilter parse() {
      skipWhitespace();
      if (position >= length) {
        throw invalid("empty filter expression");
      }
      Node root = parseOr();
      skipWhitespace();
      if (position < length) {
        throw invalid("unexpected token at position " + position);
      }
      return new ScimFilter(root);
    }

    private Node parseOr() {
      Node left = parseAnd();
      while (true) {
        int saved = position;
        skipWhitespace();
        if (!eatKeyword("or")) {
          position = saved;
          break;
        }
        Node right = parseAnd();
        left = new OrNode(left, right);
      }
      return left;
    }

    private Node parseAnd() {
      Node left = parseNot();
      while (true) {
        int saved = position;
        skipWhitespace();
        if (!eatKeyword("and")) {
          position = saved;
          break;
        }
        Node right = parseNot();
        left = new AndNode(left, right);
      }
      return left;
    }

    private Node parseNot() {
      skipWhitespace();
      int saved = position;
      if (eatKeyword("not")) {
        skipWhitespace();
        expect('(');
        Node child = parseNestedOr();
        skipWhitespace();
        expect(')');
        return new NotNode(child);
      }
      position = saved;
      return parsePrimary();
    }

    private Node parsePrimary() {
      skipWhitespace();
      if (position >= length) {
        throw invalid("unexpected end of filter");
      }
      if (source.charAt(position) == '(') {
        position++;
        Node inner = parseNestedOr();
        skipWhitespace();
        expect(')');
        return inner;
      }
      return parseAttributeExpression();
    }

    private Node parseNestedOr() {
      depth++;
      if (depth > MAX_NESTING_DEPTH) {
        throw invalid("nesting depth exceeds " + MAX_NESTING_DEPTH);
      }
      try {
        skipWhitespace();
        if (position >= length) {
          throw invalid("unexpected end of filter inside parentheses");
        }
        return parseOr();
      } finally {
        depth--;
      }
    }

    private Node parseAttributeExpression() {
      skipWhitespace();
      String attribute = readWord();
      if (attribute == null) {
        throw invalid("expected attribute name at position " + position);
      }
      String normalizedAttribute = lower(attribute);
      Kind kind = attributeKinds.apply(normalizedAttribute);
      if (kind == null) {
        throw invalid("Unsupported filter attribute: " + attribute);
      }
      skipWhitespace();
      String operatorWord = readWord();
      if (operatorWord == null) {
        throw invalid("expected comparison operator after " + attribute);
      }
      String normalizedOperator = lower(operatorWord);
      if (normalizedOperator.equals("pr")) {
        countClause();
        return new PresentNode(normalizedAttribute);
      }
      Operator operator = toOperator(normalizedOperator);
      if (operator == null) {
        throw invalid("Unsupported filter operator: " + operatorWord);
      }
      validateOperator(kind, operator, operatorWord);
      skipWhitespace();
      Object expected = parseValue(kind);
      countClause();
      return new CompareNode(normalizedAttribute, operator, kind, expected);
    }

    private void countClause() {
      clauses++;
      if (clauses > MAX_CLAUSES) {
        throw invalid("clause count exceeds " + MAX_CLAUSES);
      }
    }

    private Object parseValue(Kind kind) {
      if (position >= length) {
        throw invalid("missing comparison value");
      }
      char c = source.charAt(position);
      if (c == '"') {
        String text = readQuotedString();
        return convertValue(kind, text);
      }
      if (Character.isLetter(c)) {
        String word = readWord();
        String lowerWord = lower(word);
        if (lowerWord.equals("true") || lowerWord.equals("false")) {
          if (kind != Kind.BOOLEAN) {
            throw invalid(
                "boolean literal '" + word + "' is not valid for a " + kind.name().toLowerCase(Locale.ROOT) + " attribute");
          }
          return Boolean.parseBoolean(lowerWord);
        }
        if (lowerWord.equals("null")) {
          throw invalid("null comparison values are not supported");
        }
        throw invalid("Unquoted value '" + word + "' must be a quoted string or boolean literal");
      }
      if (Character.isDigit(c) || c == '-' || c == '+') {
        readNumber();
        throw invalid("numeric comparison values are not supported");
      }
      throw invalid("unexpected character '" + c + "' in comparison value");
    }

    private Object convertValue(Kind kind, String text) {
      return switch (kind) {
        case BOOLEAN -> {
          Boolean parsed = parseBooleanOrNull(text);
          if (parsed == null) {
            throw invalid("boolean attribute requires true or false");
          }
          yield parsed;
        }
        case TIMESTAMP -> {
          Instant parsed = parseInstantOrNull(text);
          if (parsed == null) {
            throw invalid("invalid timestamp value '" + text + "'");
          }
          yield parsed;
        }
        case STRING -> text;
      };
    }

    private void validateOperator(Kind kind, Operator operator, String rawOperator) {
      switch (kind) {
        case BOOLEAN -> {
          if (operator != Operator.EQ && operator != Operator.NE) {
            throw invalid(
                "operator " + rawOperator + " is not supported for boolean attributes (use eq, ne, or pr)");
          }
        }
        case TIMESTAMP -> {
          if (operator == Operator.CO
              || operator == Operator.SW
              || operator == Operator.EW) {
            throw invalid(
                "operator " + rawOperator + " is not supported for timestamp attributes");
          }
        }
        case STRING -> {
          // all comparison operators are meaningful for strings
        }
      }
    }

    private static Operator toOperator(String word) {
      return switch (word) {
        case "eq" -> Operator.EQ;
        case "ne" -> Operator.NE;
        case "co" -> Operator.CO;
        case "sw" -> Operator.SW;
        case "ew" -> Operator.EW;
        case "gt" -> Operator.GT;
        case "ge" -> Operator.GE;
        case "lt" -> Operator.LT;
        case "le" -> Operator.LE;
        default -> null;
      };
    }

    private String readQuotedString() {
      position++; // opening quote
      StringBuilder out = new StringBuilder();
      while (position < length) {
        char c = source.charAt(position++);
        if (c == '"') {
          return out.toString();
        }
        if (c == '\\') {
          if (position >= length) {
            throw invalid("unterminated escape sequence in string literal");
          }
          char escaped = source.charAt(position++);
          switch (escaped) {
            case '"' -> out.append('"');
            case '\\' -> out.append('\\');
            case '/' -> out.append('/');
            case 'b' -> out.append('\b');
            case 'f' -> out.append('\f');
            case 'n' -> out.append('\n');
            case 'r' -> out.append('\r');
            case 't' -> out.append('\t');
            case 'u' -> {
              if (position + 4 > length) {
                throw invalid("incomplete unicode escape sequence");
              }
              String hex = source.substring(position, position + 4);
              if (!hex.matches("[0-9a-fA-F]{4}")) {
                throw invalid("invalid unicode escape sequence");
              }
              out.append((char) Integer.parseInt(hex, 16));
              position += 4;
            }
            default -> throw invalid("invalid escape sequence \\" + escaped);
          }
        } else {
          out.append(c);
        }
      }
      throw invalid("unterminated string literal");
    }

    private String readNumber() {
      int start = position;
      if (position < length && (source.charAt(position) == '-' || source.charAt(position) == '+')) {
        position++;
      }
      while (position < length && Character.isDigit(source.charAt(position))) {
        position++;
      }
      if (position < length && source.charAt(position) == '.') {
        position++;
        while (position < length && Character.isDigit(source.charAt(position))) {
          position++;
        }
      }
      if (position < length
          && (source.charAt(position) == 'e' || source.charAt(position) == 'E')) {
        position++;
        if (position < length
            && (source.charAt(position) == '-' || source.charAt(position) == '+')) {
          position++;
        }
        while (position < length && Character.isDigit(source.charAt(position))) {
          position++;
        }
      }
      return source.substring(start, position);
    }

    private String readWord() {
      if (position >= length) {
        return null;
      }
      if (!Character.isLetter(source.charAt(position))) {
        return null;
      }
      int start = position;
      position++;
      while (position < length && isWordChar(source.charAt(position))) {
        position++;
      }
      return source.substring(start, position);
    }

    private boolean eatKeyword(String keyword) {
      int end = position + keyword.length();
      if (end > length) {
        return false;
      }
      if (!source.regionMatches(true, position, keyword, 0, keyword.length())) {
        return false;
      }
      if (end < length && isWordChar(source.charAt(end))) {
        return false;
      }
      position = end;
      return true;
    }

    private void expect(char expected) {
      skipWhitespace();
      if (position >= length || source.charAt(position) != expected) {
        throw invalid("expected '" + expected + "' at position " + position);
      }
      position++;
    }

    private void skipWhitespace() {
      while (position < length && Character.isWhitespace(source.charAt(position))) {
        position++;
      }
    }

    private static boolean isWordChar(char c) {
      return Character.isLetterOrDigit(c) || c == '_' || c == '.';
    }
  }
}
