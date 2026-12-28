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
 * <p>Value-path filters (RFC 7644 section 3.4.2.2, #9315) are supported for multi-valued
 * attributes such as {@code emails}, {@code groups}, and {@code members}: {@code
 * emails[type eq "work"].value eq "alice@example.com"} matches when any entry satisfying the
 * bracketed value filter has a {@code value} satisfying the comparison, and a bare {@code
 * groups[value eq "Editors"]} (or the {@code pr} operator) matches when any entry satisfies the
 * bracketed filter. Nested value-paths inside a value filter are rejected as {@code
 * invalidFilter} so the bracket depth stays bounded.
 *
 * <p>The parser is deliberately bounded so a hostile IdP cannot burn CPU or stack on a crafted
 * {@code filter} query parameter: input length, parenthesis nesting depth, and clause count are
 * capped and every violation returns a SCIM {@code 400} {@code invalidFilter} error.
 *
 * <p>Schema-URN-qualified attribute names ({@code
 * urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department}, #9365) are accepted: the
 * URN prefix up to the last {@code :} is stripped (same leniency as PATCH path and sort parsing)
 * and the remaining attribute path is validated against the resource attribute schema.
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
    TIMESTAMP,
    /** Multi-valued (complex) attribute addressable only via a value-path filter or {@code pr}. */
    MULTI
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
      return isPresentValue(values.get(attribute));
    }
  }

  /** {@code attrPath[valFilter]} / {@code attrPath[valFilter].subAttr pr}: any matching entry. */
  private record ValuePathPresentNode(String attribute, Node valueFilter, String subAttribute)
      implements Node {
    @Override
    public boolean eval(Map<String, Object> values) {
      for (Map<String, Object> entry : entriesOf(values.get(attribute))) {
        if (valueFilter.eval(qualifiedEntry(attribute, entry))
            && (subAttribute == null || isPresentValue(entry.get(subAttribute)))) {
          return true;
        }
      }
      return false;
    }
  }

  /**
   * {@code attrPath[valFilter].subAttr <op> value}: true when any entry satisfying the value
   * filter has a sub-attribute satisfying the comparison (comparison operators use any-match
   * semantics, so {@code ne} is satisfied by a matching entry whose value differs).
   */
  private record ValuePathCompareNode(
      String attribute, Node valueFilter, String subAttribute, Operator operator, Kind kind,
      Object expected)
      implements Node {
    @Override
    public boolean eval(Map<String, Object> values) {
      for (Map<String, Object> entry : entriesOf(values.get(attribute))) {
        if (!valueFilter.eval(qualifiedEntry(attribute, entry))) {
          continue;
        }
        Object candidate = normalize(entry.get(subAttribute), kind);
        if (candidate != null && compareValue(candidate, operator, kind, expected)) {
          return true;
        }
      }
      return false;
    }
  }

  private static boolean isPresentValue(Object raw) {
    if (raw == null) {
      return false;
    }
    if (raw instanceof String text) {
      return !text.isBlank();
    }
    if (raw instanceof java.util.Collection<?> collection) {
      return !collection.isEmpty();
    }
    if (raw instanceof Map<?, ?> map) {
      return !map.isEmpty();
    }
    return true;
  }

  /**
   * Normalize a multi-valued attribute value to entry maps with lower-cased keys. Scalar list
   * items (group/member ids supplied as plain strings) become {@code {"value": item}} entries.
   */
  private static java.util.List<Map<String, Object>> entriesOf(Object raw) {
    if (raw == null) {
      return java.util.List.of();
    }
    java.util.List<?> items;
    if (raw instanceof java.util.List<?> list) {
      items = list;
    } else if (raw instanceof java.util.Collection<?> collection) {
      items = new java.util.ArrayList<>(collection);
    } else {
      items = java.util.List.of(raw);
    }
    java.util.List<Map<String, Object>> out = new java.util.ArrayList<>();
    for (Object item : items) {
      if (item instanceof Map<?, ?> map) {
        Map<String, Object> entry = new java.util.HashMap<>();
        for (Map.Entry<?, ?> e : map.entrySet()) {
          entry.put(lower(String.valueOf(e.getKey())), e.getValue());
        }
        out.add(entry);
      } else if (item != null) {
        out.add(Map.of("value", item));
      }
    }
    return out;
  }

  /** Entry map keyed by both the bare sub-attribute and the qualified {@code base.sub} name. */
  private static Map<String, Object> qualifiedEntry(
      String base, Map<String, Object> entry) {
    Map<String, Object> qualified = new java.util.HashMap<>(entry);
    for (Map.Entry<String, Object> e : entry.entrySet()) {
      qualified.put(base + "." + e.getKey(), e.getValue());
    }
    return qualified;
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
      Object raw = values.get(attribute);
      // Dotted sub-attributes of multi-valued attributes (`groups.value eq "Editors"`) supply
      // every entry's sub-value as a collection; any matching entry satisfies the comparison.
      if (raw instanceof java.util.Collection<?> collection) {
        for (Object item : collection) {
          Object candidate = normalize(item, kind);
          if (candidate != null && compareValue(candidate, operator, kind, expected)) {
            return true;
          }
        }
        return false;
      }
      Object candidate = normalize(raw, kind);
      return candidate != null && compareValue(candidate, operator, kind, expected);
    }
  }

  /** Compare an already-normalized candidate against the expected value. */
  private static boolean compareValue(Object candidate, Operator operator, Kind kind, Object expected) {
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
      case MULTI -> false;
    };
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
    if (kind == Kind.MULTI) {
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
    /** Base attribute of the value-path currently being parsed, or {@code null} outside brackets. */
    private String valuePathBase;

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
      String attribute = readAttributeWord();
      if (attribute == null) {
        throw invalid("expected attribute name at position " + position);
      }
      String normalizedAttribute = lower(stripSchemaPrefix(attribute));
      skipWhitespace();
      if (position < length && source.charAt(position) == '[') {
        return parseValuePathExpression(attribute, normalizedAttribute);
      }
      // Inside a value filter, bare sub-attributes resolve against the qualified schema name
      // (for example `type` inside `emails[...]` looks up `emails.type`).
      String lookupAttribute =
          valuePathBase == null ? normalizedAttribute : valuePathBase + "." + normalizedAttribute;
      Kind kind = attributeKinds.apply(lookupAttribute);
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
        return new PresentNode(lookupAttribute);
      }
      if (kind == Kind.MULTI) {
        throw invalid(
            "multi-valued attribute "
                + attribute
                + " requires a value-path filter or the pr operator");
      }
      Operator operator = toOperator(normalizedOperator);
      if (operator == null) {
        throw invalid("Unsupported filter operator: " + operatorWord);
      }
      validateOperator(kind, operator, operatorWord);
      skipWhitespace();
      Object expected = parseValue(kind);
      countClause();
      return new CompareNode(lookupAttribute, operator, kind, expected);
    }

    /**
     * Parse {@code base[valFilter]} optionally followed by {@code .subAttr} and a comparison. A
     * bare value-path (followed by end of input, {@code and}/{@code or}, or a closing paren) is a
     * presence test for an entry satisfying the value filter; the lookahead word is pushed back so
     * boolean parsing still sees it.
     */
    private Node parseValuePathExpression(String attribute, String normalizedAttribute) {
      if (valuePathBase != null) {
        throw invalid("nested value-path filters are not supported");
      }
      Kind baseKind = attributeKinds.apply(normalizedAttribute);
      if (baseKind == null) {
        throw invalid("Unsupported filter attribute: " + attribute);
      }
      if (baseKind != Kind.MULTI) {
        throw invalid("value-path filter is not supported for attribute: " + attribute);
      }
      position++; // '['
      depth++;
      if (depth > MAX_NESTING_DEPTH) {
        throw invalid("nesting depth exceeds " + MAX_NESTING_DEPTH);
      }
      Node valueFilter;
      valuePathBase = normalizedAttribute;
      try {
        valueFilter = parseOr();
      } finally {
        valuePathBase = null;
        depth--;
      }
      skipWhitespace();
      expect(']');
      String subAttribute = null;
      int beforeDot = position;
      skipWhitespace();
      if (position < length && source.charAt(position) == '.') {
        position++;
        String sub = readWord();
        if (sub == null) {
          throw invalid("expected sub-attribute after '.' in value-path filter");
        }
        subAttribute = lower(sub);
      } else {
        position = beforeDot;
      }
      Kind subKind = null;
      if (subAttribute != null) {
        subKind = attributeKinds.apply(normalizedAttribute + "." + subAttribute);
        if (subKind == null) {
          throw invalid(
              "Unsupported filter attribute: " + attribute + "." + subAttribute);
        }
        if (subKind == Kind.MULTI) {
          throw invalid(
              "value-path sub-attribute " + attribute + "." + subAttribute + " is multi-valued");
        }
      }
      int beforeOperator = position;
      skipWhitespace();
      String operatorWord = readWord();
      if (operatorWord == null
          || lower(operatorWord).equals("and")
          || lower(operatorWord).equals("or")) {
        position = beforeOperator;
        countClause();
        return new ValuePathPresentNode(normalizedAttribute, valueFilter, subAttribute);
      }
      String normalizedOperator = lower(operatorWord);
      if (normalizedOperator.equals("pr")) {
        countClause();
        return new ValuePathPresentNode(normalizedAttribute, valueFilter, subAttribute);
      }
      Operator operator = toOperator(normalizedOperator);
      if (operator == null) {
        throw invalid("Unsupported filter operator: " + operatorWord);
      }
      if (subAttribute == null) {
        throw invalid(
            "value-path comparison on "
                + attribute
                + " requires a sub-attribute (for example "
                + attribute
                + "[...].value)");
      }
      validateOperator(subKind, operator, operatorWord);
      skipWhitespace();
      Object expected = parseValue(subKind);
      countClause();
      return new ValuePathCompareNode(
          normalizedAttribute, valueFilter, subAttribute, operator, subKind, expected);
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
        case MULTI -> throw invalid("multi-valued attributes do not take comparison values");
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
        case MULTI -> throw invalid(
            "operator " + rawOperator + " is not supported for multi-valued attributes");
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

    /**
     * Read an attribute name, additionally allowing {@code :} so a schema-URN-qualified name
     * ({@code urn:...:User:department}) is consumed whole and stripped by {@link
     * #stripSchemaPrefix} (#9365). A trailing colon with no attribute after it yields an empty
     * remainder, which the attribute-schema lookup rejects as unsupported.
     */
    private String readAttributeWord() {
      if (position >= length) {
        return null;
      }
      if (!Character.isLetter(source.charAt(position))) {
        return null;
      }
      int start = position;
      position++;
      while (position < length
          && (isWordChar(source.charAt(position)) || source.charAt(position) == ':')) {
        position++;
      }
      return source.substring(start, position);
    }

    /** Attribute path after the last {@code :} of a schema-URN-qualified name, or the name itself. */
    private static String stripSchemaPrefix(String attribute) {
      int colon = attribute.lastIndexOf(':');
      return colon >= 0 ? attribute.substring(colon + 1) : attribute;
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
