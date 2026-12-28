/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
package com.percussion.data;

import com.percussion.design.objectstore.PSDateLiteral;
import com.percussion.design.objectstore.PSLiteral;
import com.percussion.design.objectstore.PSLiteralSet;
import com.percussion.design.objectstore.PSNumericLiteral;
import com.percussion.design.objectstore.PSTextLiteral;
import com.percussion.server.PSConsole;
import com.percussion.util.PSDataTypeConverter;
import java.io.File;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.text.DecimalFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import org.apache.commons.lang3.time.FastDateFormat;

/**
 * The PSDataConverter class is used to convert potential comparable data from one certain type to
 * another. When using this class, two kinds of data with different type will be able to be compared
 * with each other.
 *
 * <p>For example, suppose we have the following data: {@code java.math.BigDecimal num = 10;} {@code
 * String oneNumberInString = "20";} If we were asked to determine mathematically whether a number
 * 10 is less than the other number 20, then what we can do here is to convert oneNumberInString
 * from type String to type java.math.BigDecimal. Once this is done, since both num and
 * oneNumberInString are of the same type, mathematical operation can be applied.
 *
 * <p>Currently, the convertible data types are BigDecimal, PSNumericLiteral, Date, PSDateLiteral,
 * String, PSTextLiteral, and File.
 *
 * @author Tas Giakouminakis
 * @version 1.0
 * @since 1.0
 */
public final class PSDataConverter {
  /**
   * Convert an object to one specified data type, if possible. However, this method will not
   * convert type PSLiteralSet so that it won't be changed. To handle type PSLiteralSet which is
   * quite complicated, in class com.percussion.data.PSConditionalEvaluator, method makeComparable2,
   * the data in the set is type determined and comparing operation performed.
   *
   * <p>If dateFormat is null, then our default formats will be activated one by one. This only
   * happens when trying to convert a type of String or PSTextLiteral to a type of Date. A typical
   * case is when data object is a String/PSTextLiteral, srcType is DATATYPE_TEXT, and dstType is
   * DATATYPE_DATE. If data is not in a supported date format pattern, then a
   * IllegalArgumentException is thrown.
   *
   * <p>With default format being activated, here are some working cases:
   *
   * <ol>
   *   <li>"1999-08-12 00:00:00.123"
   *   <li>"1999.08.12"
   *   <li>"1999.08.12 AD"
   *   <li>"1999.08.12 AD at 14:04:24"
   *   <li>"1999.08.12 at 01:01:01 PDT"
   * </ol>
   *
   * @param data the object to convert, may be {@code null}
   * @param dstType the data type to convert to
   * @param dateFormat the dateFormat of a string representing a date, may be {@code null}
   * @return the converted object, may be {@code null}
   * @throws IllegalArgumentException if conversion is not possible
   */
  public static Object convert(Object data, int dstType, FastDateFormat dateFormat) {
    if (data == null) {
      return null;
    }

    // unwrap literal wrappers so comparisons operate on plain JDK types
    if (data instanceof PSNumericLiteral) {
      data = ((PSNumericLiteral) data).getNumber();
    } else if (data instanceof PSDateLiteral) {
      data = ((PSDateLiteral) data).getDate();
    } else if (data instanceof PSTextLiteral) {
      data = data.toString();
    }

    var srcType = getDataType(data);

    switch (srcType) {
      case DATATYPE_NUMERIC:
        return convertFromNumeric(data, dstType);
      case DATATYPE_DOUBLE:
        return convertFromDouble(data, dstType);
      case DATATYPE_LONG:
        return convertFromLong(data, dstType);
      case DATATYPE_INT:
        return convertFromInteger(data, dstType);
      case DATATYPE_DATE:
        return convertFromDate(data, dstType);
      case DATATYPE_NULLTEXT:
      case DATATYPE_TEXT:
        return convertFromText(data, dstType, dateFormat);
      case DATATYPE_FILE:
        return convertFromFile(data, dstType);
      default:
        return data;
    }
  }

  /** Convenience overload that uses default date format resolution. */
  public static Object convert(Object data, int dstType) {
    return convert(data, dstType, null);
  }

  /**
   * Convert a text object delimited by commas or a List of objects to PSLiteralSet of either
   * PSTextLiteral or PSNumericLiteral or PSDateLiteral.
   *
   * @param data the object to convert, must not be {@code null}
   * @return the converted object, never {@code null}
   * @throws IllegalArgumentException if data is {@code null}
   */
  public static Object convertToSet(Object data) {
    Objects.requireNonNull(data, "data to convert cannot be null");

    if (data instanceof PSLiteralSet) {
      return data; // already a literal set
    }

    if (data instanceof List<?>) {
      PSLiteralSet literalSet = new PSLiteralSet(PSLiteral.class);
      for (Object obj : (List<?>) data) {
        if (obj instanceof PSLiteral) {
          literalSet.add((PSLiteral) obj);
          continue;
        }
        int type = getDataType(obj);
        PSLiteral literal;
        switch (type) {
          case DATATYPE_NUMERIC:
            // Float/BigInteger and other Number wrappers classified NUMERIC must use the
            // canonical BigDecimal form (see toBigDecimal): PSNumericLiteral(Number) would
            // build the exact-binary BigDecimal(double) expansion for a raw Float.
            literal = new PSNumericLiteral(toBigDecimal((Number) obj), new DecimalFormat());
            break;
          case DATATYPE_LONG:
          case DATATYPE_INT:
            literal = new PSNumericLiteral((Number) obj, new DecimalFormat());
            break;
          case DATATYPE_DOUBLE:
            // Use the canonical decimal form (BigDecimal.valueOf, as the scalar conversion in
            // convertFromDouble does) instead of the exact-binary BigDecimal(double) that
            // PSNumericLiteral(Number) would build for a raw Double — otherwise 0.1 IN [0.1]
            // compares 0.1 against 0.1000000000000000055... and wrongly evaluates false.
            literal =
                new PSNumericLiteral(
                    BigDecimal.valueOf(((Double) obj).doubleValue()), new DecimalFormat());
            break;
          case DATATYPE_DATE:
            literal = new PSDateLiteral((Date) obj, FastDateFormat.getInstance());
            break;
          // Empty strings (DATATYPE_NULLTEXT) and null elements (DATATYPE_NULL, the DB-null
          // representation is "") are text literals; falling through to the default would
          // return the raw List and break membership evaluation downstream.
          case DATATYPE_NULLTEXT:
          case DATATYPE_NULL:
          case DATATYPE_TEXT:
            literal = new PSTextLiteral(obj == null ? "" : obj.toString());
            break;
          default:
            return data;
        }
        literalSet.add(literal);
      }
      return literalSet;
    }

    if (getDataType(data) != DATATYPE_TEXT) {
      return data; // can't convert non-text to set
    }

    var valueSet = parseCommaSeparatedValues(data.toString());

    if (valueSet.isEmpty()) {
      valueSet.add(data.toString()); // a set can have only one item
    }

    // Try to convert to date literals first
    return tryConvertToDateLiterals(valueSet)
        .orElseGet(
            () ->
                tryConvertToNumericLiterals(valueSet)
                    .orElseGet(() -> convertToTextLiterals(valueSet)));
  }

  /**
   * Get the data type of the specified object.
   *
   * @param data the object to get the type for, may be {@code null}
   * @return the data type constant
   */
  public static int getDataType(Object data) {
    if (data == null) {
      return DATATYPE_NULL;
    }

    if (data instanceof BigDecimal || data instanceof PSNumericLiteral) {
      return DATATYPE_NUMERIC;
    }
    if (data instanceof Double) {
      return DATATYPE_DOUBLE;
    }
    if (data instanceof Long) {
      return DATATYPE_LONG;
    }
    if (data instanceof Integer) {
      return DATATYPE_INT;
    }
    // Any other Number wrapper (Float, Short, Byte, BigInteger, ...) is numeric too.
    // Classifying these as DATATYPE_UNKNOWN made mixed-numeric comparisons
    // (Float vs Double, Short vs Integer, Byte vs Long, Float vs BigDecimal)
    // fall through to the strict text-only fallback in compare() and throw,
    // where the pre-table-driven code compared them via the string fallback.
    // The common numeric path is DATATYPE_NUMERIC (BigDecimal conversion in
    // convertFromNumeric), which the best-comparison table already resolves
    // numeric-vs-numeric pairs to.
    if (data instanceof Number) {
      return DATATYPE_NUMERIC;
    }
    if (data instanceof Date || data instanceof PSDateLiteral) {
      return DATATYPE_DATE;
    }
    if (data instanceof String || data instanceof PSTextLiteral) {
      var text = data.toString();
      return text.isEmpty() ? DATATYPE_NULLTEXT : DATATYPE_TEXT;
    }
    if (data instanceof PSLiteralSet) {
      PSLiteralSet set = (PSLiteralSet) data;
      if (set.isEmpty()) return DATATYPE_NULL;
      return getSetDataType(set.get(0));
    }
    if (data instanceof List<?>) {
      List<?> list = (List<?>) data;
      if (list.isEmpty()) return DATATYPE_NULL;
      return getSetDataType(list.get(0));
    }
    if (data instanceof File) {
      return DATATYPE_FILE;
    }

    return DATATYPE_UNKNOWN;
  }

  /**
   * Get the set data type for a collection whose first element is {@code firstElement}. A leading
   * empty-string element ({@code DATATYPE_NULLTEXT}) normalizes to a text set: an empty string is
   * a text value, and typing the set as NULLTEXT|SET_FLAG would make membership comparison
   * against non-empty text unsupported.
   */
  private static int getSetDataType(Object firstElement) {
    int elementType = getDataType(firstElement);
    if (elementType == DATATYPE_NULLTEXT) {
      elementType = DATATYPE_TEXT;
    }
    return elementType | DATATYPE_SET_FLAG;
  }

  /**
   * Determine the best data type to use when comparing the specified types.
   *
   * @param leftType the left data type
   * @param rightType the right data type
   * @return the PSDataConverter.DATATYPE_xxx type flag
   */
  public static int getBestComparisonType(int leftType, int rightType) {
    /* Special case the case where the DB contains null ("" here) to use string comparison, so an
    error will not occur when saying, for instance 1=NULL */
    if ((leftType == DATATYPE_NULLTEXT) || (rightType == DATATYPE_NULLTEXT)) {
      if ((leftType == DATATYPE_FILE) || (rightType == DATATYPE_FILE)) {
        return DATATYPE_NULLTEXT;
      }
      return DATATYPE_TEXT;
    }

    if (leftType == DATATYPE_NULL) {
      // A Java-null left operand has no concrete type to compare as: routing
      // it to the right operand's type leaves a null value for the typed
      // comparison (e.g. TEXT compareStrings(null, ...)). Compare as null,
      // matching the pre-table-driven behaviour (best type was the left type).
      return DATATYPE_NULL;
    }

    if (leftType == DATATYPE_FILE) {
      if ((rightType == DATATYPE_NULL) || (rightType == DATATYPE_NULLTEXT)) return rightType;
      return DATATYPE_UNKNOWN;
    }

    Map<Integer, Integer> rightMap = BEST_COMPARISON_TYPES.get(leftType);
    if (rightMap == null) return DATATYPE_UNKNOWN;
    return rightMap.getOrDefault(rightType, DATATYPE_UNKNOWN);
  }

  /**
   * Registers a mapping of right-hand comparison types to the best common comparison type for the
   * supplied left-hand types.
   */
  private static void registerComparison(int result, int[] leftTypes, int[] rightTypes) {
    for (int left : leftTypes) {
      Map<Integer, Integer> rightMap =
          BEST_COMPARISON_TYPES.computeIfAbsent(left, key -> new HashMap<>());
      for (int right : rightTypes) {
        rightMap.put(right, result);
      }
    }
  }

  // Private helper methods for conversion

  /**
   * Compare two potentially dissimilar objects by converting them to a common type when possible.
   *
   * @param a the first object to compare
   * @param b the second object to compare
   * @return negative if {@code a < b}, 0 if equal, positive if {@code a > b}
   * @throws IllegalArgumentException if comparison is not possible
   */
  public static int compare(Object a, Object b) {
    if (a == null) return (b == null) ? 0 : -1;
    if (b == null) return 1;
    if (a.equals(b)) return 0;

    int leftType = getDataType(a);
    int rightType = getDataType(b);

    // If same or compatible class and Comparable, use Comparable
    if (a.getClass().isInstance(b) && a instanceof Comparable) {

      Comparable<Object> ca = (Comparable<Object>) a;
      return ca.compareTo(b);
    }
    if (b.getClass().isInstance(a) && b instanceof Comparable) {

      Comparable<Object> cb = (Comparable<Object>) b;
      return -cb.compareTo(a);
    }

    // Try numeric comparison
    try {
      Object an = convert(a, DATATYPE_NUMERIC, null);
      Object bn = convert(b, DATATYPE_NUMERIC, null);
      if (an instanceof BigDecimal && bn instanceof BigDecimal) {
        return ((BigDecimal) an).compareTo((BigDecimal) bn);
      }
    } catch (IllegalArgumentException ignored) {
      // not numeric
    }

    // Try date comparison
    try {
      Object ad = convert(a, DATATYPE_DATE, null);
      Object bd = convert(b, DATATYPE_DATE, null);
      if (ad instanceof Date && bd instanceof Date) {
        return ((Date) ad).compareTo((Date) bd);
      }
    } catch (IllegalArgumentException ignored) {
      // not date
    }

    // Fallback to string comparison only when both operands are textual; mixed
    // numeric/date vs non-convertible text is an invalid comparison.
    if (isTextLike(leftType) && isTextLike(rightType)) {
      String sa = a.toString();
      String sb = b.toString();
      return sa.compareTo(sb);
    }

    throw new IllegalArgumentException(
        "unsupported comparison: "
            + getTypeString(leftType)
            + " "
            + getTypeString(rightType)
            + " "
            + a);
  }

  private static boolean isTextLike(int type) {
    return type == DATATYPE_TEXT || type == DATATYPE_NULLTEXT;
  }

  // Private helper methods for conversion

  /**
   * Converts any {@link Number} to the canonical {@link BigDecimal} form used for numeric
   * comparisons. Integral wrappers use their exact {@code longValue}; {@link BigInteger} is
   * preserved exactly; {@link Double} uses {@link BigDecimal#valueOf(double)} (the canonical
   * decimal form, not the exact-binary expansion); {@link Float} uses its canonical string form
   * for the same reason — widening a float to double first would keep the widened binary
   * expansion (0.1f → 0.10000000149011612) and break equality with Double/BigDecimal 0.1.
   */
  private static BigDecimal toBigDecimal(Number number) {
    if (number == null) {
      return null;
    }
    if (number instanceof BigDecimal) {
      return (BigDecimal) number;
    }
    if (number instanceof BigInteger) {
      return new BigDecimal((BigInteger) number);
    }
    if (number instanceof Float) {
      return new BigDecimal(number.toString());
    }
    if (number instanceof Double) {
      return BigDecimal.valueOf(number.doubleValue());
    }
    return BigDecimal.valueOf(number.longValue());
  }

  private static Object convertFromNumeric(Object data, int dstType) {
    var number =
        (data instanceof PSNumericLiteral) ? ((PSNumericLiteral) data).getNumber() : (Number) data;

    switch (dstType) {
      case DATATYPE_DATE:
        return number != null ? new Date(number.longValue()) : null;
      case DATATYPE_TEXT:
        return number != null ? number.toString() : null;
      case DATATYPE_INT:
      case DATATYPE_LONG:
      case DATATYPE_DOUBLE:
        // BigDecimal-backed values keep the historical strict refusal. Other Number
        // wrappers (Float, Short, Byte, BigInteger, ...) reach this method only via the
        // DATATYPE_NUMERIC classification; returning the canonical boxed type keeps both
        // operands the same class when a caller compares at this best type (returning the
        // raw wrapper would fail the second operand's compareTo with a class cast).
        if (number instanceof BigDecimal) {
          throw new IllegalArgumentException(
              "Invalid conversion from "
                  + getTypeString(DATATYPE_NUMERIC)
                  + " to "
                  + getTypeString(dstType));
        }
        if (number == null) {
          return null;
        }
        if (dstType == DATATYPE_INT) {
          return Integer.valueOf(number.intValue());
        }
        if (dstType == DATATYPE_LONG) {
          return Long.valueOf(number.longValue());
        }
        return Double.valueOf(number.doubleValue());
      case DATATYPE_NUMERIC:
        return toBigDecimal(number);
      default:
        return number;
    }
  }

  private static Object convertFromDouble(Object data, int dstType) {
    var number = (Number) data;

    switch (dstType) {
      case DATATYPE_NUMERIC:
        return BigDecimal.valueOf(number.doubleValue());
      case DATATYPE_DATE:
        return new Date(number.longValue());
      case DATATYPE_TEXT:
        return number.toString();
      case DATATYPE_INT:
      case DATATYPE_LONG:
        throw new IllegalArgumentException(
            "Invalid conversion from "
                + getTypeString(DATATYPE_DOUBLE)
                + " to "
                + getTypeString(dstType));
      default:
        return data;
    }
  }

  private static Object convertFromLong(Object data, int dstType) {
    var number = (Number) data;

    switch (dstType) {
      case DATATYPE_NUMERIC:
        return BigDecimal.valueOf(number.longValue());
      case DATATYPE_DATE:
        return new Date(number.longValue());
      case DATATYPE_TEXT:
        return number.toString();
      case DATATYPE_INT:
      case DATATYPE_DOUBLE:
        throw new IllegalArgumentException(
            "Invalid conversion from "
                + getTypeString(DATATYPE_LONG)
                + " to "
                + getTypeString(dstType));
      default:
        return data;
    }
  }

  private static Object convertFromInteger(Object data, int dstType) {
    var number = (Number) data;

    switch (dstType) {
      case DATATYPE_NUMERIC:
        return BigDecimal.valueOf(number.longValue());
      case DATATYPE_DATE:
        return new Date(number.longValue());
      case DATATYPE_TEXT:
        return number.toString();
      case DATATYPE_LONG:
        return number.longValue();
      case DATATYPE_DOUBLE:
        return number.doubleValue();
      default:
        return data;
    }
  }

  private static Object convertFromDate(Object data, int dstType) {
    var date = (data instanceof PSDateLiteral) ? ((PSDateLiteral) data).getDate() : (Date) data;

    switch (dstType) {
      case DATATYPE_NUMERIC:
        return BigDecimal.valueOf(date.getTime());
      case DATATYPE_LONG:
        return date.getTime();
      case DATATYPE_DATE:
        return date;
      case DATATYPE_TEXT:
        return date.toString();
      case DATATYPE_DOUBLE:
      case DATATYPE_INT:
        throw new IllegalArgumentException(
            "Invalid conversion from "
                + getTypeString(DATATYPE_DATE)
                + " to "
                + getTypeString(dstType));
      default:
        return data;
    }
  }

  private static Object convertFromText(Object data, int dstType, FastDateFormat dateFormat) {
    var text = data.toString();

    switch (dstType) {
      case DATATYPE_NUMERIC:
        try {
          return new BigDecimal(text);
        } catch (NumberFormatException e) {
          throw new IllegalArgumentException("Cannot convert text to numeric: " + e.getMessage());
        }
      case DATATYPE_LONG:
        try {
          return Long.valueOf(text);
        } catch (NumberFormatException e) {
          throw new IllegalArgumentException("Cannot convert text to long: " + e.getMessage());
        }
      case DATATYPE_INT:
        try {
          return Integer.valueOf(text);
        } catch (NumberFormatException e) {
          throw new IllegalArgumentException("Cannot convert text to integer: " + e.getMessage());
        }
      case DATATYPE_DOUBLE:
        try {
          return Double.valueOf(text);
        } catch (NumberFormatException e) {
          throw new IllegalArgumentException("Cannot convert text to double: " + e.getMessage());
        }
      case DATATYPE_DATE:
        return convertTextToDate(text, dateFormat);
      case DATATYPE_TEXT:
        return data;
      default:
        return data;
    }
  }

  private static Object convertFromFile(Object data, int dstType) {
    var file = (File) data;

    switch (dstType) {
      case DATATYPE_NULL:
      case DATATYPE_NULLTEXT:
        // Return either null (file is empty) or data (file is not empty)
        return file.length() > 1 ? data : null;
      default:
        throw new IllegalArgumentException("Cannot convert file to " + getTypeString(dstType));
    }
  }

  private static Date convertTextToDate(String text, FastDateFormat dateFormat) {
    if (dateFormat != null) {
      try {
        return dateFormat.parse(text);
      } catch (Exception e) {
        PSConsole.printMsg(
            "DataConverter", "Not in specified format, trying to check all valid formats");
      }
    }

    try {
      return parseStringToDate(text);
    } catch (Exception e) {
      PSConsole.printMsg(
          "DataConverter",
          "One recommended text pattern is yyyy-MM-dd, such as 2000-03-30 19:04:45");
      throw new IllegalArgumentException("Cannot parse date from text: " + text);
    }
  }

  private static List<String> parseCommaSeparatedValues(String text) {
    return Arrays.asList(text.split(","));
  }

  private static Optional<PSLiteralSet> tryConvertToDateLiterals(List<String> valueSet) {
    var literalSet = new PSLiteralSet(PSLiteral.class);

    for (var value : valueSet) {
      try {
        var formatBuf = new StringBuilder();
        var date = PSDataTypeConverter.parseStringToDate(value, formatBuf);

        if (date != null) {
          var dateLiteral =
              new PSDateLiteral(date, FastDateFormat.getInstance(formatBuf.toString()));
          literalSet.add(dateLiteral);
        } else {
          return Optional.empty();
        }
      } catch (IllegalArgumentException e) {
        return Optional.empty();
      }
    }

    return Optional.of(literalSet);
  }

  private static Optional<PSLiteralSet> tryConvertToNumericLiterals(List<String> valueSet) {
    var literalSet = new PSLiteralSet(PSLiteral.class);

    for (var value : valueSet) {
      try {
        var numVal = Integer.parseInt(value);
        literalSet.add(new PSNumericLiteral(numVal, new DecimalFormat()));
      } catch (NumberFormatException e) {
        return Optional.empty();
      }
    }

    return Optional.of(literalSet);
  }

  private static PSLiteralSet convertToTextLiterals(List<String> valueSet) {
    var literalSet = new PSLiteralSet(PSLiteral.class);

    valueSet.stream().map(PSTextLiteral::new).forEach(literalSet::add);

    return literalSet;
  }

  public static String getTypeString(int type) {
    switch (type) {
      case DATATYPE_NUMERIC:
        return "NUMERIC";
      case DATATYPE_DOUBLE:
        return "DOUBLE";
      case DATATYPE_LONG:
        return "LONG";
      case DATATYPE_INT:
        return "INT";
      case DATATYPE_DATE:
        return "DATE";
      case DATATYPE_TEXT:
        return "TEXT";
      case DATATYPE_NULLTEXT:
        return "NULLTEXT";
      case DATATYPE_FILE:
        return "FILE";
      case DATATYPE_NULL:
        return "NULL";
      case DATATYPE_NUMERICSET:
        return "NUMERICSET";
      case DATATYPE_DATESET:
        return "DATESET";
      case DATATYPE_TEXTSET:
        return "TEXTSET";
      default:
        return "UNKNOWN";
    }
  }

  private static Date parseStringToDate(String text) {
    return PSDataTypeConverter.parseStringToDate(text, new StringBuilder());
  }

  // Data type constants
  public static final int DATATYPE_UNKNOWN = 0;
  public static final int DATATYPE_NUMERIC = 1;
  public static final int DATATYPE_DOUBLE = 2;
  public static final int DATATYPE_LONG = 3;
  public static final int DATATYPE_INT = 4;
  public static final int DATATYPE_DATE = 5;
  public static final int DATATYPE_TEXT = 6;
  public static final int DATATYPE_NULLTEXT = 7;
  public static final int DATATYPE_FILE = 8;
  public static final int DATATYPE_NULL = 9;
  public static final int DATATYPE_SET_FLAG = 0x8000;
  public static final int DATATYPE_NUMERICSET = DATATYPE_NUMERIC | DATATYPE_SET_FLAG;
  public static final int DATATYPE_DATESET = DATATYPE_DATE | DATATYPE_SET_FLAG;
  public static final int DATATYPE_TEXTSET = DATATYPE_TEXT | DATATYPE_SET_FLAG;

  /** Lookup table of best common comparison types keyed by left type then right type. */
  private static final Map<Integer, Map<Integer, Integer>> BEST_COMPARISON_TYPES = new HashMap<>();

  static {
    registerComparison(
        DATATYPE_NUMERIC,
        new int[] {DATATYPE_NUMERIC, DATATYPE_NUMERICSET},
        new int[] {
          DATATYPE_NUMERIC,
          DATATYPE_NUMERICSET,
          DATATYPE_DATE,
          DATATYPE_DATESET,
          DATATYPE_TEXT,
          DATATYPE_TEXTSET,
          DATATYPE_DOUBLE,
          DATATYPE_LONG,
          DATATYPE_INT
        });
    registerComparison(
        DATATYPE_NUMERIC,
        new int[] {DATATYPE_LONG},
        new int[] {DATATYPE_NUMERIC, DATATYPE_DOUBLE, DATATYPE_NUMERICSET, DATATYPE_DATE, DATATYPE_DATESET});
    registerComparison(
        DATATYPE_LONG,
        new int[] {DATATYPE_LONG},
        new int[] {DATATYPE_INT, DATATYPE_LONG, DATATYPE_TEXT, DATATYPE_TEXTSET});
    registerComparison(
        DATATYPE_NUMERIC,
        new int[] {DATATYPE_INT},
        new int[] {DATATYPE_NUMERIC, DATATYPE_NUMERICSET, DATATYPE_DATE, DATATYPE_DATESET});
    registerComparison(DATATYPE_INT, new int[] {DATATYPE_INT}, new int[] {DATATYPE_INT});
    registerComparison(
        DATATYPE_DOUBLE,
        new int[] {DATATYPE_INT},
        new int[] {DATATYPE_TEXT, DATATYPE_TEXTSET, DATATYPE_DOUBLE});
    registerComparison(DATATYPE_LONG, new int[] {DATATYPE_INT}, new int[] {DATATYPE_LONG});
    registerComparison(
        DATATYPE_NUMERIC,
        new int[] {DATATYPE_DOUBLE},
        new int[] {DATATYPE_LONG, DATATYPE_NUMERIC, DATATYPE_NUMERICSET, DATATYPE_DATE, DATATYPE_DATESET});
    registerComparison(
        DATATYPE_DOUBLE,
        new int[] {DATATYPE_DOUBLE},
        new int[] {DATATYPE_INT, DATATYPE_TEXT, DATATYPE_TEXTSET, DATATYPE_DOUBLE});
    registerComparison(
        DATATYPE_NUMERIC,
        new int[] {DATATYPE_DATESET, DATATYPE_DATE},
        new int[] {
          DATATYPE_INT,
          DATATYPE_LONG,
          DATATYPE_DOUBLE,
          DATATYPE_NUMERIC,
          DATATYPE_NUMERICSET,
          DATATYPE_DATE,
          DATATYPE_DATESET
        });
    registerComparison(
        DATATYPE_DATE,
        new int[] {DATATYPE_DATESET, DATATYPE_DATE},
        new int[] {DATATYPE_TEXT, DATATYPE_TEXTSET});
    registerComparison(
        DATATYPE_NUMERIC,
        new int[] {DATATYPE_TEXTSET, DATATYPE_TEXT},
        new int[] {DATATYPE_NUMERIC, DATATYPE_NUMERICSET});
    registerComparison(DATATYPE_LONG, new int[] {DATATYPE_TEXTSET, DATATYPE_TEXT}, new int[] {DATATYPE_LONG});
    registerComparison(
        DATATYPE_DOUBLE,
        new int[] {DATATYPE_TEXTSET, DATATYPE_TEXT},
        new int[] {DATATYPE_INT, DATATYPE_DOUBLE});
    registerComparison(
        DATATYPE_DATE,
        new int[] {DATATYPE_TEXTSET, DATATYPE_TEXT},
        new int[] {DATATYPE_DATE, DATATYPE_DATESET});
    registerComparison(
        DATATYPE_TEXT,
        new int[] {DATATYPE_TEXTSET, DATATYPE_TEXT},
        new int[] {DATATYPE_TEXT, DATATYPE_TEXTSET});
    registerComparison(
        DATATYPE_TEXT,
        new int[] {DATATYPE_UNKNOWN},
        new int[] {DATATYPE_TEXT, DATATYPE_TEXTSET});
  }

  // Private constructor to prevent instantiation
  private PSDataConverter() {
    // Utility class
  }
}
