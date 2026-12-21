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

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Allow-listed SQL function catalog for selector variable expressions (SEL-07, FN-01, parent
 * #1690).
 *
 * <p><b>Expression grammar (selector predicate left operand, {@code leftKind=FUNCTION}).</b> A
 * single catalog function call whose first argument is a backend column reference ({@code col}
 * or {@code alias.col}) followed by zero or more <em>literal</em> arguments (signed decimal
 * number, single-quoted string with {@code ''} escaping, or {@code NULL}):
 *
 * <pre>
 *   LOWER(name)
 *   UPPER(T.SKU)
 *   COALESCE(nickname, 'unknown')
 *   ROUND(amount, 2)
 * </pre>
 *
 * <p>The catalog is restricted to ANSI/SQL-standard calls that plan unchanged on H2, MySQL,
 * Microsoft SQL Server, and Oracle: {@code LOWER}, {@code UPPER}, {@code TRIM}, {@code ABS},
 * {@code COALESCE} (column plus at least one literal), and {@code ROUND} (always with an
 * explicit decimal count, which SQL Server requires). Functions whose names or signatures differ
 * per database ({@code LENGTH}/{@code LEN}, {@code CEIL}/{@code CEILING}, variadic
 * {@code CONCAT}, {@code SUBSTRING}/{@code SUBSTR}, {@code YEAR}/{@code MONTH}/{@code DAY})
 * stay out of the allow-list until dialect-aware rendering exists.
 *
 * <p>Nested calls, arithmetic, operators, comments, semicolons and every identifier outside the
 * catalog are rejected. The expression is rendered to SQL only from the allow-listed function
 * name, a validated and quoted column reference (by the planner), and canonically rendered
 * literal arguments, so no raw caller text reaches the SQL text. The same parsed call is
 * evaluated in memory for HTTP-adapter row filtering so both adapters agree.
 *
 * <p>Function names are matched case-insensitively and normalized to upper case.
 */
public final class PSPipelineFunctionCatalog {

  /** Maximum authored filter-left expression length. */
  public static final int MAX_EXPRESSION_CHARS = 200;

  /** Bounded ROUND decimal precision range accepted at parse time (prevents heap/CPU abuse). */
  public static final int MAX_ROUND_SCALE = 10;

  private static final Pattern CALL_NAME = Pattern.compile("^[A-Za-z_][A-Za-z0-9_]*$");
  private static final Pattern COLUMN =
      Pattern.compile("^[A-Za-z_][A-Za-z0-9_]*(?:\\.[A-Za-z_][A-Za-z0-9_]*)?$");
  private static final Pattern NUMBER = Pattern.compile("^-?[0-9]+(?:\\.[0-9]+)?$");

  /**
   * One allow-listed SQL function. {@code minArgs}/{@code maxArgs} count the literal arguments
   * <em>after</em> the required leading column operand. {@code numericArgs} restricts every
   * literal argument to a signed number (or {@code NULL}).
   */
  public record SqlFunction(
      String name,
      int minArgs,
      int maxArgs,
      String category,
      String description,
      boolean numericArgs) {}

  /** One literal argument: {@code quoted} strings carry their unescaped text. */
  public record SqlLiteral(boolean quoted, String text) {

    public boolean isNull() {
      return !quoted && text == null;
    }

    /** Typed Java value used by the in-memory evaluator. */
    public Object value() {
      if (isNull()) {
        return null;
      }
      if (quoted) {
        return text;
      }
      try {
        return new BigDecimal(text);
      } catch (NumberFormatException e) {
        return text;
      }
    }

    /** Text form used by string functions (null for SQL NULL). */
    public String textValue() {
      return text;
    }

    /** Exact integer value for integer-typed function parameters (e.g. ROUND precision). */
    public int intValue() {
      return new BigDecimal(text).intValueExact();
    }
  }

  /** Parsed catalog call: function + column operand + literal arguments. */
  public record SqlFunctionCall(SqlFunction function, String column, List<SqlLiteral> args) {

    public SqlFunctionCall {
      args = args != null ? List.copyOf(args) : List.of();
    }

    public String name() {
      return function.name();
    }
  }

  private static final Map<String, SqlFunction> FUNCTIONS = buildFunctions();

  private static Map<String, SqlFunction> buildFunctions() {
    Map<String, SqlFunction> map = new LinkedHashMap<>();
    add(map, new SqlFunction("LOWER", 0, 0, "String", "Lower-case the column value", false));
    add(map, new SqlFunction("UPPER", 0, 0, "String", "Upper-case the column value", false));
    add(map, new SqlFunction("TRIM", 0, 0, "String", "Trim leading/trailing whitespace", false));
    add(map, new SqlFunction("ABS", 0, 0, "Numeric", "Absolute numeric value", false));
    add(
        map,
        new SqlFunction(
            "ROUND",
            1,
            1,
            "Numeric",
            "Round to the given decimal count: ROUND(column, digits)",
            true));
    add(
        map,
        new SqlFunction(
            "COALESCE",
            1,
            8,
            "Null handling",
            "First non-null value: the column, then the literal arguments",
            false));
    return map;
  }

  private static void add(Map<String, SqlFunction> map, SqlFunction function) {
    map.put(function.name(), function);
  }

  private PSPipelineFunctionCatalog() {}

  /** Catalog functions in UI order. */
  public static List<SqlFunction> sqlFunctions() {
    return List.copyOf(FUNCTIONS.values());
  }

  /** Look up one catalog function by case-insensitive name; {@code null} when not allow-listed. */
  public static SqlFunction find(String name) {
    if (name == null) {
      return null;
    }
    return FUNCTIONS.get(name.trim().toUpperCase(Locale.ROOT));
  }

  /**
   * Parse and validate a selector left-operand SQL function expression.
   *
   * @throws IllegalArgumentException when the expression is malformed, not allow-listed, or the
   *     arity/argument shape does not match the function
   */
  public static SqlFunctionCall parseExpression(String expression) {
    if (expression == null || expression.isBlank()) {
      throw new IllegalArgumentException("SQL function expression is required");
    }
    String text = expression.trim();
    if (text.length() > MAX_EXPRESSION_CHARS) {
      throw new IllegalArgumentException(
          "SQL function expression exceeds " + MAX_EXPRESSION_CHARS + " characters");
    }
    int open = text.indexOf('(');
    if (open <= 0 || !text.endsWith(")")) {
      throw new IllegalArgumentException(
          "SQL function expression must be NAME(column[, args...]): " + text);
    }
    String name = text.substring(0, open).trim();
    String inner = text.substring(open + 1, text.length() - 1);
    if (!CALL_NAME.matcher(name).matches()) {
      throw new IllegalArgumentException("Invalid SQL function name: " + name);
    }
    SqlFunction function = find(name);
    if (function == null) {
      throw new IllegalArgumentException(
          "Unsupported SQL function '" + name + "' (supported: "
              + String.join(", ", FUNCTIONS.keySet())
              + ")");
    }
    // Nested calls are rejected below by the column/literal grammar (identifiers and literals
    // cannot contain unquoted parentheses); quoted literals may contain '(' or ')'
    // (e.g. COALESCE(name, 'Unknown (legacy)')).
    List<String> tokens = splitArguments(inner, text);
    if (tokens.isEmpty()) {
      throw new IllegalArgumentException("SQL function '" + name + "' requires a column operand");
    }
    String column = tokens.get(0).trim();
    if (!COLUMN.matcher(column).matches()) {
      throw new IllegalArgumentException(
          "SQL function '" + name + "' column must be a plain column or alias.column: " + column);
    }
    List<SqlLiteral> args = new ArrayList<>();
    for (int i = 1; i < tokens.size(); i++) {
      args.add(parseLiteral(function, tokens.get(i).trim(), text));
    }
    if (args.size() < function.minArgs() || args.size() > function.maxArgs()) {
      throw new IllegalArgumentException(
          "SQL function '" + name + "' requires "
              + arityText(function)
              + " literal argument(s), got " + args.size());
    }
    if ("ROUND".equals(function.name())) {
      validateRoundScale(args.get(0));
    }
    return new SqlFunctionCall(function, column, args);
  }

  private static void validateRoundScale(SqlLiteral scale) {
    if (scale.isNull()) {
      return;
    }
    try {
      int value = new BigDecimal(scale.text()).intValueExact();
      if (value < -MAX_ROUND_SCALE || value > MAX_ROUND_SCALE) {
        throw new IllegalArgumentException(
            "ROUND scale must be between -" + MAX_ROUND_SCALE + " and " + MAX_ROUND_SCALE
                + ", got " + value);
      }
    } catch (ArithmeticException | NumberFormatException e) {
      throw new IllegalArgumentException("ROUND scale must be an integer literal: " + scale.text(), e);
    }
  }

  private static String arityText(SqlFunction function) {
    if (function.minArgs() == function.maxArgs()) {
      return Integer.toString(function.minArgs());
    }
    return function.minArgs() + ".." + function.maxArgs();
  }

  /** Validate an expression; returns the parsed call so callers need not parse twice. */
  public static SqlFunctionCall validate(String expression) {
    return parseExpression(expression);
  }

  private static List<String> splitArguments(String inner, String expression) {
    List<String> tokens = scanSqlFunctionArguments(inner, expression);
    // A trailing comma (empty last token) is malformed; an all-blank body has no column.
    if (!tokens.isEmpty() && tokens.get(tokens.size() - 1).trim().isEmpty()) {
      throw new IllegalArgumentException("Missing argument after comma in: " + expression);
    }
    return tokens;
  }

  /** Split top-level function arguments, rejecting an unterminated string literal. */
  private static List<String> scanSqlFunctionArguments(String inner, String expression) {
    SqlArgumentScan scan = new SqlArgumentScan();
    int i = 0;
    while (i < inner.length()) {
      i = scan.consume(inner, i);
    }
    if (scan.inString) {
      throw new IllegalArgumentException("Unterminated string literal in: " + expression);
    }
    scan.flush();
    return scan.tokens;
  }

  /** Stateful scanner for comma-separated SQL function arguments with quoted literals. */
  private static final class SqlArgumentScan {
    final List<String> tokens = new ArrayList<>();
    final StringBuilder current = new StringBuilder();
    boolean inString;

    /** Consume one character (or a doubled-quote pair) and return the next index. */
    int consume(String inner, int i) {
      char c = inner.charAt(i);
      if (c == '\'') {
        return consumeQuote(inner, i);
      }
      if (c == ',' && !inString) {
        flush();
        return i + 1;
      }
      current.append(c);
      return i + 1;
    }

    private int consumeQuote(String inner, int i) {
      current.append('\'');
      if (inString && isDoubledQuote(inner, i)) {
        // Escaped quote inside a quoted literal: consume both, stay inside the string.
        current.append('\'');
        return i + 2;
      }
      inString = !inString;
      return i + 1;
    }

    private static boolean isDoubledQuote(String inner, int i) {
      return i + 1 < inner.length() && inner.charAt(i + 1) == '\'';
    }

    void flush() {
      tokens.add(current.toString());
      current.setLength(0);
    }
  }

  private static SqlLiteral parseLiteral(SqlFunction function, String token, String expression) {
    if (token.isEmpty()) {
      throw new IllegalArgumentException("Empty SQL function argument in: " + expression);
    }
    if (token.startsWith("'")) {
      return parseQuotedLiteral(function, token, expression);
    }
    if ("NULL".equalsIgnoreCase(token)) {
      return new SqlLiteral(false, null);
    }
    if (!NUMBER.matcher(token).matches()) {
      throw new IllegalArgumentException(
          "SQL function argument must be a number, single-quoted string, or NULL: " + token);
    }
    return new SqlLiteral(false, token);
  }

  private static SqlLiteral parseQuotedLiteral(
      SqlFunction function, String token, String expression) {
    if (token.length() < 2 || !token.endsWith("'")) {
      throw new IllegalArgumentException("Unterminated string literal in: " + expression);
    }
    String body = token.substring(1, token.length() - 1);
    String unescaped = unescapeSqlStringBody(body, token);
    if (function.numericArgs()) {
      throw new IllegalArgumentException(
          "SQL function '" + function.name() + "' requires numeric arguments");
    }
    return new SqlLiteral(true, unescaped);
  }

  private static String unescapeSqlStringBody(String body, String token) {
    StringBuilder unescaped = new StringBuilder();
    for (int i = 0; i < body.length(); i++) {
      char c = body.charAt(i);
      if (c != '\'') {
        unescaped.append(c);
        continue;
      }
      if (i + 1 >= body.length() || body.charAt(i + 1) != '\'') {
        throw new IllegalArgumentException(
            "Unescaped single quote in SQL function argument: " + token);
      }
      unescaped.append('\'');
      i++;
    }
    return unescaped.toString();
  }

  /**
   * Render a parsed call to SQL, binding every literal argument as a JDBC parameter (appended to
   * {@code binds} in placeholder order) so no authored literal text is ever rendered inline —
   * portable across databases with differing string-escaping rules (for example MySQL backslash
   * escapes). SQL {@code NULL} literals stay inline as the keyword; the column SQL fragment must
   * already be a validated/quoted identifier produced by the caller (for example the planner's
   * {@code backendColumnSql}).
   */
  public static String toSql(SqlFunctionCall call, String columnSql, List<Object> binds) {
    StringBuilder out = new StringBuilder();
    out.append(call.function().name()).append('(').append(columnSql);
    for (int i = 0; i < call.args().size(); i++) {
      SqlLiteral arg = call.args().get(i);
      if (arg.isNull()) {
        out.append(", NULL");
      } else {
        out.append(", ?");
        if (binds != null) {
          // ROUND's validated precision binds as an integer (PostgreSQL rejects numeric there).
          binds.add("ROUND".equals(call.function().name()) && i == 0 ? arg.intValue() : arg.value());
        }
      }
    }
    out.append(')');
    return out.toString();
  }

  /**
   * Evaluate a parsed call in memory against one column value (HTTP-adapter row filtering).
   *
   * @param call parsed allow-listed call
   * @param value row value for {@link SqlFunctionCall#column()}; may be {@code null}
   * @return the computed value ({@code null} when SQL semantics yield null)
   * @throws IllegalArgumentException when a numeric/date argument cannot be coerced
   */
  public static Object evaluate(SqlFunctionCall call, Object value) {
    return switch (call.function().name()) {
      case "LOWER" -> value == null ? null : String.valueOf(value).toLowerCase(Locale.ROOT);
      case "UPPER" -> value == null ? null : String.valueOf(value).toUpperCase(Locale.ROOT);
      case "TRIM" -> value == null ? null : trimSpaces(String.valueOf(value));
      case "ABS" -> value == null ? null : toDecimal(value, "ABS").abs();
      case "ROUND" -> round(call, value);
      case "COALESCE" -> coalesce(call, value);
      default ->
          throw new IllegalArgumentException(
              "Unsupported SQL function '" + call.function().name() + "'");
    };
  }

  /** SQL TRIM removes U+0020 spaces only — not tabs/newlines like Java's String.trim(). */
  private static String trimSpaces(String text) {
    int from = 0;
    int to = text.length();
    while (from < to && text.charAt(from) == ' ') {
      from++;
    }
    while (to > from && text.charAt(to - 1) == ' ') {
      to--;
    }
    return text.substring(from, to);
  }

  private static Object round(SqlFunctionCall call, Object value) {
    if (value == null || call.args().isEmpty() || call.args().get(0).isNull()) {
      // SQL ROUND(x, NULL) yields NULL; a null column yields NULL.
      return null;
    }
    int scale = intArg(call.args().get(0), "ROUND");
    if (scale < -MAX_ROUND_SCALE || scale > MAX_ROUND_SCALE) {
      throw new IllegalArgumentException("ROUND scale out of range: " + scale);
    }
    // Negative scales are valid (round to tens/hundreds); BigDecimal.setScale supports them.
    return toDecimal(value, "ROUND").setScale(scale, RoundingMode.HALF_UP);
  }

  private static Object coalesce(SqlFunctionCall call, Object value) {
    if (value != null) {
      return value;
    }
    for (SqlLiteral arg : call.args()) {
      Object literal = arg.value();
      if (literal != null) {
        return literal;
      }
    }
    return null;
  }

  private static int intArg(SqlLiteral literal, String function) {
    BigDecimal decimal = toDecimal(literal.value(), function);
    try {
      return decimal.intValueExact();
    } catch (ArithmeticException e) {
      throw new IllegalArgumentException(
          "SQL function " + function + " requires integer arguments", e);
    }
  }

  private static BigDecimal toDecimal(Object value, String function) {
    if (value instanceof BigDecimal bd) {
      return bd;
    }
    if (value instanceof Number n) {
      return new BigDecimal(n.toString());
    }
    if (value == null) {
      throw new IllegalArgumentException("SQL function " + function + " requires a number");
    }
    try {
      return new BigDecimal(String.valueOf(value).trim());
    } catch (NumberFormatException e) {
      throw new IllegalArgumentException(
          "Value '" + value + "' is not numeric for SQL function " + function, e);
    }
  }
}
