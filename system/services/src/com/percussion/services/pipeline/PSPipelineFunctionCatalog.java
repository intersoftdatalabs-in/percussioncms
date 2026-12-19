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
import java.time.LocalDate;
import java.time.LocalDateTime;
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
 *   SUBSTRING(code, 1, 3)
 * </pre>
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

    /** Canonical SQL rendering; quoted strings double any embedded single quote. */
    public String sql() {
      if (isNull()) {
        return "NULL";
      }
      if (quoted) {
        return "'" + text.replace("'", "''") + "'";
      }
      return text;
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
    add(map, new SqlFunction("LENGTH", 0, 0, "String", "Character length of the column value", false));
    add(
        map,
        new SqlFunction(
            "CONCAT", 1, 8, "String", "Concatenate the column value with literal arguments", false));
    add(
        map,
        new SqlFunction(
            "SUBSTRING",
            1,
            2,
            "String",
            "1-based substring: SUBSTRING(column, start [, length])",
            true));
    add(map, new SqlFunction("ABS", 0, 0, "Numeric", "Absolute numeric value", false));
    add(map, new SqlFunction("CEIL", 0, 0, "Numeric", "Round up to the next whole number", false));
    add(map, new SqlFunction("FLOOR", 0, 0, "Numeric", "Round down to the previous whole number", false));
    add(
        map,
        new SqlFunction(
            "ROUND", 0, 1, "Numeric", "Round to zero or the given number of decimals", true));
    add(
        map,
        new SqlFunction(
            "COALESCE",
            1,
            8,
            "Null handling",
            "First non-null value: the column, then the literal arguments",
            false));
    add(map, new SqlFunction("YEAR", 0, 0, "Date", "Calendar year of a date/timestamp value", false));
    add(map, new SqlFunction("MONTH", 0, 0, "Date", "Calendar month (1-12) of a date value", false));
    add(map, new SqlFunction("DAY", 0, 0, "Date", "Day of month of a date value", false));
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
    if (inner.indexOf('(') >= 0 || inner.indexOf(')') >= 0) {
      throw new IllegalArgumentException(
          "Nested SQL function expressions are not supported: " + text);
    }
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
    return new SqlFunctionCall(function, column, args);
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
    List<String> out = new ArrayList<>();
    StringBuilder current = new StringBuilder();
    boolean inString = false;
    for (int i = 0; i < inner.length(); i++) {
      char c = inner.charAt(i);
      if (c == '\'') {
        current.append(c);
        if (inString && i + 1 < inner.length() && inner.charAt(i + 1) == '\'') {
          // Escaped quote inside a quoted literal: consume both, stay inside the string.
          current.append('\'');
          i++;
        } else {
          inString = !inString;
        }
      } else if (c == ',' && !inString) {
        out.add(current.toString());
        current.setLength(0);
      } else {
        current.append(c);
      }
    }
    if (inString) {
      throw new IllegalArgumentException("Unterminated string literal in: " + expression);
    }
    // A trailing comma (empty last token) is malformed; an all-blank body has no column.
    out.add(current.toString());
    if (!out.isEmpty() && out.get(out.size() - 1).trim().isEmpty()) {
      throw new IllegalArgumentException("Missing argument after comma in: " + expression);
    }
    return out;
  }

  private static SqlLiteral parseLiteral(SqlFunction function, String token, String expression) {
    if (token.isEmpty()) {
      throw new IllegalArgumentException("Empty SQL function argument in: " + expression);
    }
    if (token.startsWith("'")) {
      if (token.length() < 2 || !token.endsWith("'")) {
        throw new IllegalArgumentException("Unterminated string literal in: " + expression);
      }
      String body = token.substring(1, token.length() - 1);
      StringBuilder unescaped = new StringBuilder();
      for (int i = 0; i < body.length(); i++) {
        char c = body.charAt(i);
        if (c == '\'') {
          if (i + 1 < body.length() && body.charAt(i + 1) == '\'') {
            unescaped.append('\'');
            i++;
          } else {
            throw new IllegalArgumentException(
                "Unescaped single quote in SQL function argument: " + token);
          }
        } else {
          unescaped.append(c);
        }
      }
      if (function.numericArgs()) {
        throw new IllegalArgumentException(
            "SQL function '" + function.name() + "' requires numeric arguments");
      }
      return new SqlLiteral(true, unescaped.toString());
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

  /**
   * Render a parsed call to SQL. The column SQL fragment must already be a validated/quoted
   * identifier produced by the caller (for example the planner's {@code backendColumnSql}), and
   * literal arguments are rendered canonically by {@link SqlLiteral#sql()}.
   */
  public static String toSql(SqlFunctionCall call, String columnSql) {
    StringBuilder out = new StringBuilder();
    out.append(call.function().name()).append('(').append(columnSql);
    for (SqlLiteral arg : call.args()) {
      out.append(", ").append(arg.sql());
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
      case "TRIM" -> value == null ? null : String.valueOf(value).trim();
      case "LENGTH" -> value == null ? null : String.valueOf(value).length();
      case "CONCAT" -> concat(call, value);
      case "SUBSTRING" -> substring(call, value);
      case "ABS" -> value == null ? null : toDecimal(value, "ABS").abs();
      case "CEIL" -> value == null ? null : toDecimal(value, "CEIL").setScale(0, RoundingMode.CEILING);
      case "FLOOR" -> value == null ? null : toDecimal(value, "FLOOR").setScale(0, RoundingMode.FLOOR);
      case "ROUND" -> round(call, value);
      case "COALESCE" -> coalesce(call, value);
      case "YEAR" -> datePart(value, "YEAR");
      case "MONTH" -> datePart(value, "MONTH");
      case "DAY" -> datePart(value, "DAY");
      default ->
          throw new IllegalArgumentException(
              "Unsupported SQL function '" + call.function().name() + "'");
    };
  }

  private static String concat(SqlFunctionCall call, Object value) {
    StringBuilder out = new StringBuilder();
    if (value != null) {
      out.append(value);
    }
    for (SqlLiteral arg : call.args()) {
      if (!arg.isNull() && arg.text() != null) {
        out.append(arg.text());
      }
    }
    return out.toString();
  }

  private static Object substring(SqlFunctionCall call, Object value) {
    if (value == null) {
      return null;
    }
    String text = String.valueOf(value);
    int start = intArg(call.args().get(0), "SUBSTRING");
    Integer length = call.args().size() > 1 ? intArg(call.args().get(1), "SUBSTRING") : null;
    int from = Math.max(0, Math.min(text.length(), start - 1));
    if (length == null) {
      return text.substring(from);
    }
    if (length < 0) {
      throw new IllegalArgumentException("SUBSTRING length must not be negative");
    }
    int to = Math.min(text.length(), from + length);
    return text.substring(from, Math.max(from, to));
  }

  private static Object round(SqlFunctionCall call, Object value) {
    if (value == null) {
      return null;
    }
    int scale = call.args().isEmpty() ? 0 : intArg(call.args().get(0), "ROUND");
    if (scale < 0) {
      throw new IllegalArgumentException("ROUND scale must not be negative");
    }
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

  private static Object datePart(Object value, String part) {
    if (value == null) {
      return null;
    }
    LocalDate date = toLocalDate(value, part);
    return switch (part) {
      case "YEAR" -> date.getYear();
      case "MONTH" -> date.getMonthValue();
      case "DAY" -> date.getDayOfMonth();
      default -> throw new IllegalArgumentException("Unsupported date part " + part);
    };
  }

  private static LocalDate toLocalDate(Object value, String function) {
    if (value instanceof java.sql.Timestamp ts) {
      return ts.toLocalDateTime().toLocalDate();
    }
    if (value instanceof java.sql.Date sqlDate) {
      return sqlDate.toLocalDate();
    }
    if (value instanceof LocalDate ld) {
      return ld;
    }
    if (value instanceof LocalDateTime ldt) {
      return ldt.toLocalDate();
    }
    if (value instanceof java.util.Date d) {
      return new java.sql.Timestamp(d.getTime()).toLocalDateTime().toLocalDate();
    }
    String text = String.valueOf(value).trim();
    try {
      return LocalDateTime.parse(text).toLocalDate();
    } catch (RuntimeException ignored) {
      // fall through to ISO local date
    }
    try {
      return LocalDate.parse(text);
    } catch (RuntimeException e) {
      throw new IllegalArgumentException(
          "Value '" + value + "' is not a date for SQL function " + function, e);
    }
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
