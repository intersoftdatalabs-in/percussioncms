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

package com.percussion.services.pipeline.model;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * One selector WHERE predicate in pipeline IR (classic {@code PSWhereClause} / {@code
 * PSConditional}).
 *
 * <p>Executable planner path supports column or allow-listed SQL function left-hand sides
 * ({@link #KIND_FUNCTION}, SEL-07/FN-01) with relational operators and
 * PARAM/LITERAL/COLUMN/USER_CONTEXT/HEADER/COOKIE/CMS_ITEM_STATUS/COLLECTION right-hand sides
 * (#8351, VAL-01..VAL-08). Request-context kinds resolve from the server-trusted context maps on
 * {@code PipelineExecuteRequest} (never from client-supplied body fields); {@code COLLECTION}
 * pairs with {@code IN}/{@code NOT IN} and expands to one JDBC bind per element. Typed literals
 * coerce via {@link #valueType} ({@code STRING}/{@code NUMBER}/{@code BOOLEAN}/{@code DATE}).
 * Unsupported right kinds or operators are stored for inventory but rejected when planning SQL
 * unless the native-statement escape hatch is used.
 */
public class WhereClauseIr {

  /** Left/right operand is a backend column ({@code alias.col} or {@code col}). */
  public static final String KIND_COLUMN = "COLUMN";

  /**
   * Left operand is an allow-listed SQL function expression over a backend column (SEL-07,
   * FN-01), e.g. {@code LOWER(name)} or {@code COALESCE(nickname, 'unknown')}. Parsed and
   * validated by {@code PSPipelineFunctionCatalog}; only available on {@link #leftKind}.
   */
  public static final String KIND_FUNCTION = "FUNCTION";

  /** Right (or left) operand is a request/HTML parameter name. */
  public static final String KIND_PARAM = "PARAM";

  /** Literal text/number bound as a JDBC parameter (never concatenated). */
  public static final String KIND_LITERAL = "LITERAL";

  /** Unmapped classic replacement type retained for inventory only. */
  public static final String KIND_OTHER = "OTHER";

  /**
   * Right operand is a server-trusted user-context key (VAL-04), e.g. {@code name}, {@code email},
   * {@code roles}. Resolved from {@code PipelineExecuteRequest.userContext}.
   */
  public static final String KIND_USER_CONTEXT = "USER_CONTEXT";

  /**
   * Right operand is an HTTP request header name (VAL-03). Resolved from {@code
   * PipelineExecuteRequest.headers} (case-insensitive).
   */
  public static final String KIND_HEADER = "HEADER";

  /**
   * Right operand is a request cookie name (VAL-03). Resolved from {@code
   * PipelineExecuteRequest.cookies}.
   */
  public static final String KIND_COOKIE = "COOKIE";

  /**
   * Right operand is a CMS item status reference {@code TABLE.COLUMN} (VAL-05) over {@code
   * CONTENTSTATUS}, {@code WORKFLOWAPPS}, or {@code STATES}. Resolved from {@code
   * PipelineExecuteRequest.cmsItemStatus}.
   */
  public static final String KIND_CMS_ITEM_STATUS = "CMS_ITEM_STATUS";

  /**
   * Right operand is a multi-value collection (VAL-08) used with {@code IN}/{@code NOT IN}. Values
   * come from {@link #rightValues}, or — when empty — from the multi-valued source named by {@link
   * #right} (a request param holding a collection/array/comma-separated string).
   */
  public static final String KIND_COLLECTION = "COLLECTION";

  /** Collection membership operator (VAL-08). */
  public static final String OP_IN = "IN";

  /** Negated collection membership operator (VAL-08). */
  public static final String OP_NOT_IN = "NOT IN";

  /** Typed-literal coercion types (VAL-02). */
  public static final String TYPE_STRING = "STRING";

  public static final String TYPE_NUMBER = "NUMBER";
  public static final String TYPE_BOOLEAN = "BOOLEAN";
  public static final String TYPE_DATE = "DATE";

  public static final String BOOL_AND = "AND";
  public static final String BOOL_OR = "OR";

  private String leftKind = KIND_OTHER;
  private String left;
  private String operator;
  private String rightKind = KIND_OTHER;
  private String right;
  private String booleanOp = BOOL_AND;
  private boolean omitWhenNull;
  /** Collection elements for {@link #KIND_COLLECTION} with {@code IN}/{@code NOT IN} (VAL-08). */
  private List<String> rightValues = new ArrayList<>();

  /**
   * Typed-literal coercion type ({@link #TYPE_STRING} default behavior when null). Applies to
   * LITERAL binds and to each COLLECTION element (VAL-02).
   */
  private String valueType;

  public String getLeftKind() {
    return leftKind;
  }

  public void setLeftKind(String leftKind) {
    this.leftKind = leftKind != null ? leftKind : KIND_OTHER;
  }

  public String getLeft() {
    return left;
  }

  public void setLeft(String left) {
    this.left = left;
  }

  public String getOperator() {
    return operator;
  }

  public void setOperator(String operator) {
    this.operator = operator;
  }

  public String getRightKind() {
    return rightKind;
  }

  public void setRightKind(String rightKind) {
    this.rightKind = rightKind != null ? rightKind : KIND_OTHER;
  }

  public String getRight() {
    return right;
  }

  public void setRight(String right) {
    this.right = right;
  }

  public String getBooleanOp() {
    return booleanOp;
  }

  public void setBooleanOp(String booleanOp) {
    this.booleanOp = booleanOp;
  }

  public boolean isOmitWhenNull() {
    return omitWhenNull;
  }

  public void setOmitWhenNull(boolean omitWhenNull) {
    this.omitWhenNull = omitWhenNull;
  }

  public List<String> getRightValues() {
    return rightValues;
  }

  public void setRightValues(List<String> rightValues) {
    this.rightValues =
        rightValues != null ? new ArrayList<>(rightValues) : new ArrayList<>();
  }

  public String getValueType() {
    return valueType;
  }

  public void setValueType(String valueType) {
    this.valueType = valueType;
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof WhereClauseIr that)) {
      return false;
    }
    return omitWhenNull == that.omitWhenNull
        && Objects.equals(leftKind, that.leftKind)
        && Objects.equals(left, that.left)
        && Objects.equals(operator, that.operator)
        && Objects.equals(rightKind, that.rightKind)
        && Objects.equals(right, that.right)
        && Objects.equals(booleanOp, that.booleanOp)
        && Objects.equals(rightValues, that.rightValues)
        && Objects.equals(valueType, that.valueType);
  }

  @Override
  public int hashCode() {
    return Objects.hash(
        leftKind, left, operator, rightKind, right, booleanOp, omitWhenNull, rightValues,
        valueType);
  }
}
