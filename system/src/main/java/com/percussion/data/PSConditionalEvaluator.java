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

import com.intsof.percussioncms.auditlog.codes.DataErrorCodes;
import com.percussion.debug.PSDebugLogHandler;
import com.percussion.debug.PSTraceMessageFactory;
import com.percussion.design.objectstore.IPSReplacementValue;
import com.percussion.design.objectstore.PSBackEndColumn;
import com.percussion.design.objectstore.PSConditional;
import com.percussion.design.objectstore.PSDateLiteral;
import com.percussion.design.objectstore.PSExtensionParamDef;
import com.percussion.design.objectstore.PSLiteral;
import com.percussion.design.objectstore.PSLiteralSet;
import com.percussion.design.objectstore.PSNumericLiteral;
import com.percussion.design.objectstore.PSTextLiteral;
import com.percussion.error.PSEvaluationException;
import com.percussion.extension.PSParameterMismatchException;
import com.percussion.util.PSCollection;
import com.percussion.utils.tools.PSPatternMatcher;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Date;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Stack;
import org.apache.commons.lang3.time.FastDateFormat;

/**
 * The PSConditionalEvaluator class is used to evaluate conditions, returning <code>true</code> if
 * the conditions are met or <code>false</code> otherwise.
 *
 * <p>// REFACTORED: CP-JAVA11
 *
 * @author Tas Giakouminakis
 * @version 1.0
 * @since 1.0
 */
public class PSConditionalEvaluator {
  /**
   * Constructs a conditional evaluator, parsing the conditionals and building the appropriate
   * internal representation which is ready for run-time execution.
   *
   * @param conditionals the collection of PSConditional objects
   */
  public PSConditionalEvaluator(PSCollection conditionals) {
    super();
    try {
      tokenize(conditionals);
    } catch (PSEvaluationException e) {
      throw new IllegalArgumentException(e.getLocalizedMessage());
    }
  }

  /**
   * Checks the conditionals against the specified data. Tokens representing variables are
   * substituted with their run-time values before performing the check.
   *
   * <p>This evaluator can use the request context hash tables, the input XML document and the
   * result set(s) for processing.
   *
   * <p>When using multiple conditionals (chaining conditionals) a boolean operator must be
   * specified on all but the last conditional. The boolean operators currently supported are AND
   * and OR. AND is the default boolean operator. AND has a higher precedence than OR. All
   * conditionals joined by AND will be evaluated before the corresponding OR conditionals. For
   * instance, in the following example:
   *
   * <p>
   *
   * <TABLE border="1">
   *     <caption>Conditional Evaluation Example</caption>
   *     <TR>
   *        <TH>Name</TH>
   *        <TH>Operator</TH>
   *        <TH>Value</TH>
   *        <TH>Boolean</TH>
   *     </TR>
   *     <TR>
   *        <TD>products.status</TD>
   *        <TD>=</TD>
   *        <TD>'P'</TD>
   *        <TD>OR</TD>
   *     </TR>
   *     <TR>
   *        <TD>PSXUserContext/Logins/SecurityProvider</TD>
   *        <TD>=</TD>
   *        <TD>LDAP</TD>
   *        <TD>AND</TD>
   *     </TR>
   *     <TR>
   *        <TD>PSXUserContext/Logins/UserAttributes/ou</TD>
   *        <TD>=</TD>
   *        <TD>Engineering</TD>
   *        <TD></TD>
   *     </TR>
   * </table>
   *
   * <p>Any product with a status of 'P' will be returned. In addition, any user who logged in
   * through LDAP and is part of the Engineering organizational unit will get back all rows -- that
   * is, with status set to any value. If the AND conditions were not of higher precedence, the
   * result set would change. It would cause the first check to be if the status is 'P' or the user
   * logged in through LDAP. This filters correctly, but then we apply the rule that they must also
   * be in Engineering. This will cause Engineering to get all records, as expected, but everyone
   * outside of Engineering will now get NO records, rather than records with a status of 'P'.
   *
   * <p>One use of conditionals is in the PSRequestor object to check the input data. If the input
   * data meets the selection criteria, the request is handled. Input data is often provided as an
   * INPUT parameter defined on a HTML FORM.
   *
   * @param data The execution data the evaluator will be applied to. The row data will be obtained
   *     by calling getCurrentResultRowData() on this parameter.
   * @return <code>true</code> if the conditional criteria is met, <code>false</code> otherwise
   */
  public boolean isMatch(PSExecutionData data) throws PSEvaluationException {
    if (m_tokens == null) return true;

    Stack<Object> myStack = new Stack<>();

    // data.setCurrentResultSetMetaData(m_metaData);

    // set up trace
    Object handler = data.getLogHandler();
    PSDebugLogHandler dh = null;
    if (handler instanceof PSDebugLogHandler) dh = (PSDebugLogHandler) handler;
    int traceFlag = PSTraceMessageFactory.CONDITIONAL_EVAL_FLAG;

    for (int i = 0; i < m_tokens.size(); i++) {
      PSConditionalToken token = (PSConditionalToken) m_tokens.get(i);
      if (token.m_op == OPCODE_LOAD) {
        pushLoadedValue(token, data, myStack);
      } else {
        applyOperatorToken(token.m_op, myStack, dh, traceFlag);
      }
    }

    String retBoolean = (String) myStack.pop();
    return Boolean.parseBoolean(retBoolean);
  }

  /** Load a value token's runtime value and push it onto the evaluation stack. */
  private void pushLoadedValue(
      PSConditionalToken token, PSExecutionData data, Stack<Object> stack)
      throws PSEvaluationException {
    final String nullId = "";
    Object pushIn;
    if (data == null) {
      pushIn = nullId;
    } else {
      try {
        pushIn = token.m_rtValue.extract(data);
      } catch (com.percussion.data.PSDataExtractionException e) {
        throw new PSEvaluationException(e.getErrorCode(), e.getErrorArguments());
      }
    }
    if (pushIn == null) stack.push(nullId);
    else stack.push(pushIn);
  }

  /** Apply a non-load operator token to the evaluation stack. */
  private void applyOperatorToken(
      int opCode, Stack<Object> stack, PSDebugLogHandler dh, int traceFlag)
      throws PSEvaluationException {
    if ((opCode == OPCODE_ISNULL) || (opCode == OPCODE_ISNOTNULL)) {
      applyNullOperator(opCode, stack, dh, traceFlag);
    } else if ((opCode != OPCODE_AND) && (opCode != OPCODE_OR)) {
      applyBinaryOperator(opCode, stack, dh, traceFlag);
    } else {
      applyBooleanOperator(opCode, stack, dh, traceFlag);
    }
  }

  /** Evaluate a unary IS NULL / IS NOT NULL operator against the top stack value. */
  private void applyNullOperator(
      int opCode, Stack<Object> stack, PSDebugLogHandler dh, int traceFlag) {
    final String nullId = "";
    Object variable = stack.pop();
    boolean result;

    if (variable instanceof List<?>) {
      List<Object> listVariable = (List<Object>) variable;
      result = (listVariable == null || isListEmpty(listVariable));
    } else if (variable instanceof String) {
      result = (((String) variable).equals(nullId));
    } else {
      try {
        variable = PSDataConverter.convert(variable, PSDataConverter.DATATYPE_NULL, null);
      } catch (IllegalArgumentException illArg) {
        // This is ok
      }
      result = (variable == null);
    }

    // if they want NOT NULL, then invert the result
    if (opCode == OPCODE_ISNOTNULL) {
      result = !result;
    }

    stack.push(String.valueOf(result));

    // trace the result
    if (dh != null && dh.isTraceEnabled(traceFlag)) {
      Object[] args = {variable, getStringOperator(opCode), result};
      dh.printTrace(traceFlag, args);
    }
  }

  /** Evaluate a binary comparison operator against the top two stack values. */
  private void applyBinaryOperator(
      int opCode, Stack<Object> stack, PSDebugLogHandler dh, int traceFlag)
      throws PSEvaluationException {
    Object value = stack.pop();
    Object variable = stack.pop();

    boolean result = makeComparable2(variable, value, opCode);

    stack.push(String.valueOf(result));

    // trace the result
    if (dh != null && dh.isTraceEnabled(traceFlag)) {
      Object[] args = {variable, getStringOperator(opCode), value, result};
      dh.printTrace(traceFlag, args);
    }
  }

  /** Evaluate an AND / OR boolean operator against the top two stack values. */
  private void applyBooleanOperator(
      int opCode, Stack<Object> stack, PSDebugLogHandler dh, int traceFlag) {
    // only two booleans should be in the stack
    String popStringOne = (String) stack.pop();
    String popStringTwo = (String) stack.pop();

    boolean popBoolOne = Boolean.parseBoolean(popStringOne);
    boolean popBoolTwo = Boolean.parseBoolean(popStringTwo);

    boolean result;
    if (opCode == OPCODE_AND) result = (popBoolOne && popBoolTwo);
    else result = (popBoolOne || popBoolTwo);

    stack.push(String.valueOf(result));

    // trace the result
    if (dh != null && dh.isTraceEnabled(traceFlag)) {
      Object[] args = {popStringOne, getStringOperator(opCode), popStringTwo, result};
      dh.printTrace(traceFlag, args);
    }
  }

  /**
   * Utility method to return <code>true</code> if the supplied list is <code>null</code> or list
   * does not contain any elements or all elements of list are <code>null</code> or empty strings,
   * otherwise <code>false</code>.
   *
   * @param ls List object.
   * @return <code>true</code> if the list is <code>null</code> or list does not contain any
   *     elements or all elements of list are <code>null</code> or empty strings, otherwise <code>
   *     false</code>.
   */
  private boolean isListEmpty(List<Object> ls) {
    if (ls == null || ls.isEmpty()) return true;

    Iterator<Object> iter = ls.iterator();
    while (iter.hasNext()) {
      Object obj = iter.next();
      if (obj != null && obj.toString().length() > 0) return false;
    }

    return true;
  }

  /**
   * Process a row of data returned from one or more back-ends. The data can be manipulated, or the
   * entire row can be omitted from the result set.
   *
   * <p>E2 uses the request information to execute queries against the back-end(s). It then merges
   * all results into a unified result set (if more than one query was executed) and allows this
   * evaluator to process the data on a row by row basis. The evaluator can be used to remove the
   * row from the result set, or to modify the data associated with the row.
   *
   * <p>Any changes made to the data will be made available to any other evaluators and for all
   * additional processing done by the application.
   *
   * <p><em>NOTE:</em> Modifying rows in the result set will not effect the back-end data store. The
   * modifications will only be applied to the result set being used to generate the resulting XML
   * document.
   *
   * @param data The execution data, which contains the request. The row, if needed, will be
   *     obtained by calling getCurrentResultRowData() on the execution data object.
   * @return <code>true</code> to keep the row (including any changes which may have been made);
   *     <code>false</code> to remove the row from the result set which will be used to generate the
   *     resulting XML document
   */
  public boolean processRow(PSExecutionData data) throws PSParameterMismatchException {
    return isMatch(data);
  }

  /**
   * Set the result set structure which will be given to this evaluator. The best use of this method
   * is to store the index of columns this evaluator will act upon as member variables. When
   * processRow is called, the column index can be used to quickly access the desired data.
   *
   * @param meta the meta data describing the result set which will be processed.
   */
  public void setResultSetMetaData(ResultSetMetaData meta) throws SQLException {
    // m_metaData assignment removed (field deleted)
  }

  /**
   * Get the parameter definitions for this evaluator.
   *
   * @return an array of PSExtensionParamDef objects describing the required parameters
   */
  public PSExtensionParamDef[] getParamDefs() {
    // Implementation for getParamDefs goes here (if needed)
    return new PSExtensionParamDef[0];
  }

  // ...existing code...

  // ...existing code...
  private void tokenize(PSCollection conds) throws PSEvaluationException {
    if ((conds == null) || (conds.size() == 0)) { // no conditions means always match!
      m_tokens = null;
      return;
    }

    if (m_backEndColNames == null) m_backEndColNames = new ArrayList<>();

    // verify we have the correct collection type
    validateConditionalCollectionType(conds);

    /* tokenize the conditionals for fast execution
     * (create appropriate PSConditionalToken objects)
     */
    m_tokens = new java.util.ArrayList<>();

    PSConditionalToken condTokenAND = new PSConditionalToken(OPCODE_AND);
    PSConditionalToken condTokenOR = new PSConditionalToken(OPCODE_OR);

    String opBool = null;
    int preBoolType = 0;
    int orCount = 0;
    for (int i = 0; i < conds.size(); i++) {
      PSConditional cur = (PSConditional) conds.get(i);
      appendConditionalTokens(cur);

      opBool = cur.getBoolean();
      if (i == 0) {
        preBoolType = intOpBool(opBool);
        continue;
      }

      BooleanJoinState joinState =
          appendBooleanJoin(preBoolType, orCount, opBool, condTokenAND, condTokenOR);
      preBoolType = joinState.preBoolType();
      orCount = joinState.orCount();
    }

    appendTrailingOrTokens(orCount, condTokenOR);
  }

  /** Verify the collection member type is compatible with PSConditional. */
  private static void validateConditionalCollectionType(PSCollection conds) {
    if (!PSConditional.class.isAssignableFrom(conds.getMemberClassType())) {
      throw new IllegalArgumentException(
          "coll bad content type, Conditional Handler: " + conds.getMemberClassName());
    }
  }

  /** Append the variable, optional value, and operator tokens for one conditional. */
  private void appendConditionalTokens(PSConditional cur) throws PSEvaluationException {
    IPSReplacementValue condVar = cur.getVariable();
    PSConditionalToken condToken = new PSConditionalToken(condVar); // var_name attribute
    if (condVar instanceof PSBackEndColumn) {
      m_backEndColNames.add(((PSBackEndColumn) condVar).getColumn());
    }
    m_tokens.add(condToken);

    int intOp = intOpBool(cur.getOperator());
    if (!cur.isUnary()) {
      if (cur.getValue() == null) {
        String arg = "null";
        throw new PSEvaluationException(DataErrorCodes.UNKNOWN_OPCODE_LOAD_TYPE, arg);
      }

      condToken = new PSConditionalToken(cur.getValue()); // value attribute
      m_tokens.add(condToken);
    }

    condToken = new PSConditionalToken(intOp);
    m_tokens.add(condToken);
  }

  /** Append the AND/OR join token(s) implied by the previous conditional's boolean operator. */
  private BooleanJoinState appendBooleanJoin(
      int preBoolType,
      int orCount,
      String opBool,
      PSConditionalToken condTokenAND,
      PSConditionalToken condTokenOR) {
    if (preBoolType == OPCODE_AND) {
      m_tokens.add(condTokenAND);
      return new BooleanJoinState(intOpBool(opBool), orCount);
    }
    if (preBoolType == OPCODE_OR) {
      if (opBool.length() == 0) { // reach the last one
        m_tokens.add(condTokenOR);
        return new BooleanJoinState(preBoolType, orCount);
      }
      // opBool.equals(cur.OPBOOL_OR) || opBool.equals(cur.OPBOOL_AND)
      return new BooleanJoinState(intOpBool(opBool), orCount + 1);
    }
    return new BooleanJoinState(preBoolType, orCount);
  }

  /** Append the deferred OR tokens for chained OR-joined conditionals. */
  private void appendTrailingOrTokens(int orCount, PSConditionalToken condTokenOR) {
    for (int i = 0; i < orCount; i++) {
      m_tokens.add(condTokenOR);
    }
  }

  /** Updated boolean-precedence state after appending a conditional join token. */
  private record BooleanJoinState(int preBoolType, int orCount) {}

  private static final Map<String, Integer> OP_TYPE_CODES = buildOpTypeCodes();

  private static Map<String, Integer> buildOpTypeCodes() {
    return Map.ofEntries(
        Map.entry(PSConditional.OPTYPE_EQUALS, OPCODE_EQUALS),
        Map.entry(PSConditional.OPTYPE_NOTEQUALS, OPCODE_NOTEQUALS),
        Map.entry(PSConditional.OPTYPE_LESSTHAN, OPCODE_LESSTHAN),
        Map.entry(PSConditional.OPTYPE_LESSTHANOREQUALS, OPCODE_LESSTHANOREQUALS),
        Map.entry(PSConditional.OPTYPE_GREATERTHAN, OPCODE_GREATERTHAN),
        Map.entry(PSConditional.OPTYPE_GREATERTHANOREQUALS, OPCODE_GREATERTHANOREQUALS),
        Map.entry(PSConditional.OPTYPE_ISNULL, OPCODE_ISNULL),
        Map.entry(PSConditional.OPTYPE_ISNOTNULL, OPCODE_ISNOTNULL),
        Map.entry(PSConditional.OPTYPE_BETWEEN, OPCODE_BETWEEN),
        Map.entry(PSConditional.OPTYPE_NOTBETWEEN, OPCODE_NOTBETWEEN),
        Map.entry(PSConditional.OPTYPE_IN, OPCODE_IN),
        Map.entry(PSConditional.OPTYPE_NOTIN, OPCODE_NOTIN),
        Map.entry(PSConditional.OPTYPE_LIKE, OPCODE_LIKE),
        Map.entry(PSConditional.OPTYPE_NOTLIKE, OPCODE_NOTLIKE),
        Map.entry(PSConditional.OPBOOL_AND, OPCODE_AND),
        Map.entry(PSConditional.OPBOOL_OR, OPCODE_OR));
  }

  /**
   * Get the integer number corresponding to the operator defined in PSConditional.
   *
   * @param opType an operator
   * @return an integer representing the operator
   */
  private int intOpBool(String opType) {
    for (Map.Entry<String, Integer> entry : OP_TYPE_CODES.entrySet()) {
      if (opType.equalsIgnoreCase(entry.getKey())) return entry.getValue();
    }
    throw new IllegalArgumentException("Illegal op type: " + opType);
  }

  /**
   * Compare two numbers according to the given operator.
   *
   * @param op operator represented by an integer
   * @param left the number in the left-hand side of the operator
   * @param right the number in the right-hand side of the operator
   * @return <code>true</code> if the conditional criteria is met, <code>false</code> otherwise
   */
  private static boolean compareNumber(int op, double left, double right)
      throws PSEvaluationException {
    switch (op) {
      case OPCODE_EQUALS:
        return (left == right);
      case OPCODE_NOTEQUALS:
        return (left != right);
      case OPCODE_LESSTHAN:
        return (left < right);
      case OPCODE_LESSTHANOREQUALS:
        return (left <= right);
      case OPCODE_GREATERTHAN:
        return (left > right);
      case OPCODE_GREATERTHANOREQUALS:
        return (left >= right);
      case OPCODE_IN:
      case OPCODE_LIKE:
        return (left == right);
      case OPCODE_NOTIN:
      case OPCODE_NOTLIKE:
        return (left != right);
      default:
        Object[] args = {String.valueOf(left), getStringOperator(op), String.valueOf(right)};
        throw new PSEvaluationException(DataErrorCodes.WRONG_OPERATOR_USAGE, args);
    }
  }

  private static boolean compare(int op, Comparable<Object> left, Comparable<Object> right)
      throws PSEvaluationException {
    int ret = left.compareTo(right);

    switch (op) {
      case OPCODE_EQUALS:
        return (ret == 0);
      case OPCODE_NOTEQUALS:
        return (ret != 0);
      case OPCODE_LESSTHAN:
        return (ret < 0);
      case OPCODE_LESSTHANOREQUALS:
        return (ret <= 0);
      case OPCODE_GREATERTHAN:
        return (ret > 0);
      case OPCODE_GREATERTHANOREQUALS:
        return (ret >= 0);
      case OPCODE_IN:
      case OPCODE_LIKE:
        return (ret == 0);
      case OPCODE_NOTIN:
      case OPCODE_NOTLIKE:
        return (ret != 0);
      default:
        Object[] args = {String.valueOf(left), getStringOperator(op), String.valueOf(right)};
        throw new PSEvaluationException(DataErrorCodes.WRONG_OPERATOR_USAGE, args);
    }
  }

  /**
   * Compare two null values according to the given operator.
   *
   * @param op operator represented by an integer
   * @return <code>true</code> if the conditional criteria is met, <code>false</code> otherwise
   */
  private static boolean compareNulls(int op) {
    // they must both be null to be here
    switch (op) {
      case OPCODE_EQUALS:
      case OPCODE_LESSTHANOREQUALS:
      case OPCODE_GREATERTHANOREQUALS:
      case OPCODE_LIKE:
      case OPCODE_IN:
      case OPCODE_BETWEEN:
        return true;
    }

    return false;
  }

  /**
   * Compare two strings according to the given operator.
   *
   * @param op operator represented by an integer
   * @param leftString the left string to compare
   * @param rightString the right string to compare
   * @return <code>true</code> if the conditional criteria is met, <code>false</code> otherwise
   */
  private static boolean compareStrings(int op, String leftString, String rightString)
      throws PSEvaluationException {
    // they must both be null to be here
    switch (op) {
      case OPCODE_EQUALS:
        return leftString.equals(rightString);

      case OPCODE_NOTEQUALS:
        return !leftString.equals(rightString);

      case OPCODE_LESSTHAN:
        return (leftString.compareTo(rightString) < 0);

      case OPCODE_LESSTHANOREQUALS:
        return (leftString.compareTo(rightString) <= 0);

      case OPCODE_GREATERTHAN:
        return (leftString.compareTo(rightString) > 0);

      case OPCODE_GREATERTHANOREQUALS:
        return (leftString.compareTo(rightString) >= 0);

      case OPCODE_IN:
      case OPCODE_NOTIN:
      case OPCODE_LIKE:
      case OPCODE_NOTLIKE:
        PSPatternMatcher patt = PSPatternMatcher.SQLPatternMatcher(rightString);
        boolean result = patt.doesMatchPattern(leftString);
        if (op == OPCODE_NOTLIKE) {
          result = !result;
        }
        return result;

      default:
        Object[] args = {leftString, getStringOperator(op), rightString};
        throw new PSEvaluationException(DataErrorCodes.WRONG_OPERATOR_USAGE, args);
    } // end of switch
  }

  /**
   * Find out whether a number is within a certain range. The range can be either lowBound and
   * upBound or upBound and lowBound.
   *
   * <p>Example:
   *
   * <UL>
   *   <LI>It is true that 123 is between 100 and 150
   *   <LI>It is true that 123 is between 150 and 100
   * </UL>
   *
   * @param mid the number whose inclusion in the range is to be tested
   * @param lo the lower bound of the range, inclusive
   * @param hi the upper bound of the range, inclusive
   * @return <code>true</code> if the conditional criteria is met, <code>false</code> otherwise
   */
  private static boolean isBetween(double mid, double lo, double hi) {
    if (hi < lo) {
      double swap = hi;
      hi = lo;
      lo = swap;
    }

    return ((lo <= mid) && (mid <= hi));
  }

  /**
   * Get an operator in String type based on its integer typed counterpart.
   *
   * @param op an operator represented by an integer
   * @return an operator in String type
   */
  private static String getStringOperator(int op) {
    String stringOp = "UNKNOWN OPERATOR";
    switch (op) {
      case OPCODE_EQUALS:
        stringOp = "=";
        break;
      case OPCODE_NOTEQUALS:
        stringOp = "<>";
        break;
      case OPCODE_LESSTHAN:
        stringOp = "<";
        break;
      case OPCODE_LESSTHANOREQUALS:
        stringOp = "<=";
        break;
      case OPCODE_GREATERTHAN:
        stringOp = ">";
        break;
      case OPCODE_GREATERTHANOREQUALS:
        stringOp = ">=";
        break;
      case OPCODE_ISNULL:
        stringOp = "IS NULL";
        break;
      case OPCODE_ISNOTNULL:
        stringOp = "IS NOT NULL";
        break;
      case OPCODE_BETWEEN:
        stringOp = "BETWEEN";
        break;
      case OPCODE_NOTBETWEEN:
        stringOp = "NOT BETWEEN";
        break;
      case OPCODE_IN:
        stringOp = "IN";
        break;
      case OPCODE_NOTIN:
        stringOp = "NOT IN";
        break;
      case OPCODE_LIKE:
        stringOp = "LIKE";
        break;
      case OPCODE_NOTLIKE:
        stringOp = "NOT LIKE";
        break;
      case OPCODE_AND:
        stringOp = "AND";
        break;
      case OPCODE_OR:
        stringOp = "OR";
        break;
    }

    return stringOp;
  }

  class PSConditionalToken {
    /**
     * Construct a token which will load the specified replacement value onto the execution stack.
     * This sets the op code to OPCODE_LOAD.
     */
    PSConditionalToken(IPSReplacementValue value) {
      super();

      if (value != null) {
        m_op = OPCODE_LOAD;
      } else {
        throw new IllegalArgumentException("null replacement value, PSConditionalToken");
      }

      m_rtValue = PSDataExtractorFactory.createReplacementValueExtractor(value);
    }

    /**
     * The op code to run. OPCODE_LOAD should not be used in this constructor! Use
     * validateOperatorCode(int) first.
     */
    PSConditionalToken(int op) {
      super();
      m_op = op;
      m_rtValue = null;
    }

    int m_op;
    IPSDataExtractor m_rtValue;
  } // end class PSConditionalToken

  /**
   * Compares a list of values on the left of the operand with a list of values on the right. To
   * compare single objects uses {@link #makeComparable2Obj(Object, Object, int)} ()}.
   *
   * @param leftList list of objects, expected never <code>null</code>, may be <code>empty</code>.
   * @param rightList list of objects, expected never <code>null</code>, may <code>empty</code>.
   * @param opCode the operator to be used, expected to be valid.
   * @return <code>true</code> if objects are the same, <code>false</code> otherwise.
   * @exception PSEvaluationException if one or both of the data types or the operand or a
   *     combination of all of the above is not acceptable.
   */
  private static boolean makeComparable2Lists(
      List<Object> leftList, List<Object> rightList, int opCode) throws PSEvaluationException {
    switch (opCode) {
      case OPCODE_EQUALS:
        return listsEqual(leftList, rightList);
      case OPCODE_NOTEQUALS:
        return listsNotEqual(leftList, rightList);
      case OPCODE_LESSTHAN:
      case OPCODE_LESSTHANOREQUALS:
      case OPCODE_GREATERTHAN:
      case OPCODE_GREATERTHANOREQUALS:
        return compareOrderedLists(leftList, rightList, opCode);
      case OPCODE_ISNULL:
        return leftList.isEmpty() || leftList.iterator().next() == null;
      case OPCODE_ISNOTNULL:
        return !leftList.isEmpty() && leftList.iterator().next() != null;
      case OPCODE_BETWEEN:
      case OPCODE_NOTBETWEEN:
        return compareBetweenLists(leftList, rightList, opCode);
      case OPCODE_IN:
      case OPCODE_NOTIN:
        return listInList(leftList, rightList, opCode);
      case OPCODE_LIKE:
        return listLikeList(leftList, rightList, opCode);
      case OPCODE_NOTLIKE:
        return listNotLikeList(leftList, rightList, opCode);
      default:
        throw new PSEvaluationException(DataErrorCodes.WRONG_OPERATOR_USAGE);
    }
  }

  /** Build the shared WRONG_DATA_COMPARISON exception for incompatible list operands. */
  private static PSEvaluationException invalidListComparison(
      List<Object> leftList, List<Object> rightList, int opCode) {
    Object[] args = {leftList.getClass().getName(), "" + opCode, rightList.getClass().getName()};
    return new PSEvaluationException(DataErrorCodes.WRONG_DATA_COMPARISON, args);
  }

  /** EQUALS for two lists: empty-empty is true, mismatched sizes are false, else one-to-one. */
  private static boolean listsEqual(List<Object> leftList, List<Object> rightList)
      throws PSEvaluationException {
    if (leftList.isEmpty() && rightList.isEmpty()) return true;

    if (leftList.size() != rightList.size()) return false; // they can't be equal

    Iterator<Object> itLeft = leftList.iterator();
    Iterator<Object> itRight = rightList.iterator();
    while (itLeft.hasNext() && itRight.hasNext()) {
      if (!makeComparable2Obj(itLeft.next(), itRight.next(), OPCODE_EQUALS)) {
        return false; // at least one is not the same
      }
    }

    // none are different - all are the same
    return true;
  }

  /** NOTEQUALS for two lists: empty-empty is false, mismatched sizes are true, else one-to-one. */
  private static boolean listsNotEqual(List<Object> leftList, List<Object> rightList)
      throws PSEvaluationException {
    if (leftList.isEmpty() && rightList.isEmpty()) return false; // empty is equal to empty

    if (leftList.size() != rightList.size()) {
      return true; // one has more items then the other - not equal
    }

    Iterator<Object> itLeft = leftList.iterator();
    Iterator<Object> itRight = rightList.iterator();
    while (itLeft.hasNext() && itRight.hasNext()) {
      if (!makeComparable2Obj(itLeft.next(), itRight.next(), OPCODE_NOTEQUALS)) {
        return true; // at least one is not the same
      }
    }

    // all are the same
    return false;
  }

  /** Ordered comparisons reject empty lists and lists that both have more than one item. */
  private static boolean compareOrderedLists(
      List<Object> leftList, List<Object> rightList, int opCode) throws PSEvaluationException {
    if ((leftList.isEmpty() || rightList.isEmpty())
        || (leftList.size() > 1 && rightList.size() > 1)) {
      // empty collections or both collections with more then one
      // item are considered illegal for any of these operands.
      throw invalidListComparison(leftList, rightList, opCode);
    }

    // compare one by one joining individual results by AND operand
    Iterator<Object> itLeft = leftList.iterator();
    while (itLeft.hasNext()) {
      Object leftObj = itLeft.next();
      Iterator<Object> itRight = rightList.iterator();
      while (itRight.hasNext()) {
        if (!makeComparable2Obj(leftObj, itRight.next(), opCode)) return false;
      }
    }

    return true;
  }

  /** BETWEEN / NOTBETWEEN require exactly one left item and two right items. */
  private static boolean compareBetweenLists(
      List<Object> leftList, List<Object> rightList, int opCode) throws PSEvaluationException {
    if (leftList.size() == 1 && rightList.size() == 2) {
      return makeComparable2Obj(leftList.iterator().next(), rightList, opCode);
    }
    throw invalidListComparison(leftList, rightList, opCode);
  }

  /** IN / NOTIN: every left element is compared against the whole right list. */
  private static boolean listInList(List<Object> leftList, List<Object> rightList, int opCode)
      throws PSEvaluationException {
    if (leftList.isEmpty() && rightList.isEmpty()) {
      return opCode == OPCODE_IN; // empty is IN empty, but empty is not NOT IN empty
    }

    Iterator<Object> itLeft = leftList.iterator();
    while (itLeft.hasNext()) {
      if (!makeComparable2Obj(itLeft.next(), rightList, opCode)) {
        return false;
      }
    }

    return true;
  }

  /** LIKE pair-wise search: true if any left/right pair matches. */
  private static boolean listLikeList(List<Object> leftList, List<Object> rightList, int opCode)
      throws PSEvaluationException {
    if (leftList.isEmpty() && rightList.isEmpty()) {
      return true; // both are empty - they are LIKE
    }

    Iterator<Object> itLeft = leftList.iterator();
    while (itLeft.hasNext()) {
      Object leftObj = itLeft.next();
      Iterator<Object> itRight = rightList.iterator();
      while (itRight.hasNext()) {
        if (makeComparable2Obj(leftObj, itRight.next(), opCode)) {
          return true; // one is LIKE - left is LIKE right
        }
      }
    }

    return false; // none are like
  }

  /** NOTLIKE pair-wise search: false if any left/right pair matches. */
  private static boolean listNotLikeList(List<Object> leftList, List<Object> rightList, int opCode)
      throws PSEvaluationException {
    if (leftList.isEmpty() && rightList.isEmpty()) {
      return false; // both are empty - empty is LIKE empty
    }

    Iterator<Object> itLeft = leftList.iterator();
    while (itLeft.hasNext()) {
      Object leftObj = itLeft.next();
      Iterator<Object> itRight = rightList.iterator();
      while (itRight.hasNext()) {
        if (!makeComparable2Obj(leftObj, itRight.next(), opCode)) {
          return false; // one matches left
        }
      }
    }

    return true; // none are like
  }

  /**
   * Makes two objects comparable and process the comparison. Currently the supported left/right
   * data types are null, PSDateLiteral, Date, PSNumericLiteral, Number, PSTextLiteral, String,
   * PSLiteralSet or a List of one of the above types.
   *
   * <p>If single objects are supplied, converts them to a List with one item and calls {@link
   * #makeComparable2Lists(List, List, int)} method; which depending on the operand either iterates
   * through the lists evaluating objects one by one or converts list to PSLiteralSet, then
   * delegates actual operand evaluation to the legacy logic that is factored into the {@link
   * #makeComparable2Obj(Object, Object, int)} method.
   *
   * <p>note: even though this method can now handle List(s) the name is preserved for backwards
   * compatibility.
   *
   * <p>For OPCODE_BETWEEN || OPCODE_NOTBETWEEN || OPCODE_IN || OPCODE_NOTIN the right object is
   * expected to be of type (List) or (PSLiteralSet) or (PSLiteral or a String object with text
   * delimited by commas). For OPCODE_BETWEEN and OPCODE_NOTBETWEEN there is a restriction that
   * requires exactly 1 item on the left and 2 items on the right.
   *
   * <p>A special case is when one object is Date while the other object is a String or a set of
   * PSTextLiterals, namely, all element of this PSLiteralSet is of type PSTextLiteral. Under this
   * situation, every text literal must be in certain date format pattern in order to let the
   * comparison work. Otherwise, an exception will be thrown. Our default date format pattern is
   * "yyyy.MM.dd".
   *
   * <p>Here are some working examples:
   *
   * <p>(1) "1999.08.12"; (2) "1999.08.12 AD"; (3) "1999.08.12 AD at 14:04:24"; (4) "1999.08.12 at
   * 01:01:01 PDT"
   *
   * @param left the left object, may be <code>null</code>.
   * @param right the right object, may be <code>null</code>.
   * @param opCode the operator to be used.
   * @return <code>true</code> if objects are the same, <code>false</code> otherwise.
   * @exception PSEvaluationException if one or both of the data types or the operand or a
   *     combination of all of the above is not acceptable.
   */
  public static boolean makeComparable2(Object left, Object right, int opCode)
      throws PSEvaluationException {
    boolean isValidOperator = validateOperatorCode(opCode);
    if (isValidOperator == false) {
      throw new PSEvaluationException(DataErrorCodes.WRONG_OPERATOR_USAGE);
    }

    if ((left != null) && (right == null)) {
      Object[] args = {left.getClass().getName(), "NULL"};
      throw new PSEvaluationException(DataErrorCodes.RVALUE_INVALID_TYPE, args);
    }

    if ((left == null) && (right != null)) {
      Object[] args = {"NULL", right.getClass().getName()};
      throw new PSEvaluationException(DataErrorCodes.LVALUE_INVALID_TYPE, args);
    }

    if ((left == null) && (right == null)) return compareNulls(opCode);

    List<Object> leftList = null;
    List<Object> rightList = null;
    if (left instanceof List<?>) {
      leftList = safeCastToObjectList(left);
      if (right instanceof List<?>) {
        rightList = safeCastToObjectList(right);
      } else {
        rightList = new ArrayList<>();
        rightList.add(right);
      }
    } else if (right instanceof List<?>) {
      leftList = new ArrayList<>();
      leftList.add(left);
      rightList = safeCastToObjectList(right);
    } else {
      // must be two singular objects
      return makeComparable2Obj(left, right, opCode);
    }

    return makeComparable2Lists(leftList, rightList, opCode);
  }

  /** Safely cast an object to List<Object>. */
  private static List<Object> safeCastToObjectList(Object obj) {
    if (obj instanceof List<?>) {
      try {
        return (List<Object>) obj;
      } catch (ClassCastException e) {
        List<Object> result = new ArrayList<>();
        for (Object o : (List<?>) obj) {
          result.add(o);
        }
        return result;
      }
    }
    return new ArrayList<>();
  }

  /**
   * Make two objects comparable and process the comparison. Currently the supported left/right data
   * types are null, PSDateLiteral, Date, PSNumericLiteral, Number, PSTextLiteral, String, and
   * PSLiteralSet. For OPCODE_BETWEEN || OPCODE_NOTBETWEEN || OPCODE_IN || OPCODE_NOTIN the right
   * object is expected to be of type List or PSLiteralSet.
   *
   * <p>A special case is when one object is Date while the other object is a String or a set of
   * PSTextLiterals, namely, all element of this PSLiteralSet is of type PSTextLiteral. Under this
   * situation, every text literal must be in certain date format pattern in order to let the
   * comparison work. Otherwise, an exception will be thrown. Our default date format pattern is
   * "yyyy.MM.dd". Here are some working examples:
   *
   * <p>(1) "1999.08.12"; (2) "1999.08.12 AD"; (3) "1999.08.12 AD at 14:04:24"; (4) "1999.08.12 at
   * 01:01:01 PDT"
   *
   * @param left the left object, expected never <code>null</code>.
   * @param right the right object, expected never <code>null</code>.
   * @param opCode the operator to be used, expected to be valid.
   * @return <code>true</code> if objects are the same, <code>false</code> otherwise.
   * @exception PSEvaluationException if data type or operator or a combination of those is
   *     unacceptable.
   */
  private static boolean makeComparable2Obj(Object left, Object right, int opCode)
      throws PSEvaluationException {
    int leftType = PSDataConverter.getDataType(left);
    int rightType = PSDataConverter.getDataType(right);

    /* Bug Id: Rx-99-10-0122 recognize null value on left side,
    return false except in the case where the opcode is
    OPCODE_ISNULL as per SQL92 standard which defines that all
    cases, even = and <> should return false when the left side
    is NULL */
    Boolean nullOperatorResult = evaluateNullOperator(opCode, leftType);
    if (nullOperatorResult != null) return nullOperatorResult;

    /* this method doesn't support comparing sets with sets, must use
       {@link @makeComparable2Lists(List, List, int)} instead.
    */
    if (((leftType & PSDataConverter.DATATYPE_SET_FLAG) != 0)
        && ((rightType & PSDataConverter.DATATYPE_SET_FLAG) != 0)) {
      Object[] args = {left.getClass().getName(), right.getClass().getName()};
      throw new PSEvaluationException(DataErrorCodes.TYPE_COMPARISON_UNSUPPORTED, args);
    }

    /* this method doesn't compare left side of type SET, must use
       {@link @makeComparable2Lists(List, List, int)} instead.
    */
    if ((leftType & PSDataConverter.DATATYPE_SET_FLAG) != 0) {
      Object[] args = {left.getClass().getName()};
      throw new PSEvaluationException(DataErrorCodes.LVALUE_INVALID_TYPE, args);
    }

    /*
       If opCode is of type OPCODE_IN || OPCODE_NOTIN || OPCODE_BETWEEN ||
       OPCODE_NOTBETWEEN and the object is not of type PSLiteralSet then
       make an attempt to convert into PSLiteralSet.
    */
    if (isSetOperator(opCode)) {
      right = convertRightToLiteralSet(right, rightType, opCode);
      rightType = PSDataConverter.getDataType(right);
    }

    /*
     * An empty set (e.g. from an empty List) contains nothing: IN is false and NOTIN is true
     * for any left value. Short-circuit here, before getDateFormat() or the set comparisons
     * inspect element 0 of the empty set.
     */
    if ((opCode == OPCODE_IN || opCode == OPCODE_NOTIN)
        && ((right instanceof PSLiteralSet && ((PSLiteralSet) right).isEmpty())
            || (right instanceof List<?> && ((List<?>) right).isEmpty()))) {
      return opCode == OPCODE_NOTIN;
    }

    /*
     * make sure that on the right of the BETWEEN operand we have a set
     * of exactly two items.
     */
    validateBetweenRightOperand(right, rightType, opCode);

    /*
     * A Java-null operand (e.g. a null element of a List, which reaches this
     * method via makeComparable2Lists and bypasses the scalar null checks in
     * makeComparable2) has no concrete comparison type. Routing it through
     * getBestComparisonType would yield the other operand's type and fail
     * with an unchecked NullPointerException in compareStrings/compare.
     * Preserve SQL-style null handling instead (ISNULL/ISNOTNULL were handled
     * above, and the empty-set/BETWEEN handling above has already run): both
     * operands null compares as nulls, otherwise false.
     */
    if ((leftType == PSDataConverter.DATATYPE_NULL)
        || (rightType == PSDataConverter.DATATYPE_NULL)) {
      if ((leftType == PSDataConverter.DATATYPE_NULL)
          && (rightType == PSDataConverter.DATATYPE_NULL)) {
        return compareNulls(opCode);
      }
      return false;
    }

    /* Get the best type for comparison */
    int bestType = PSDataConverter.getBestComparisonType(leftType, rightType);

    // this is important to handle conversion from string to date
    FastDateFormat dateFormat = resolveDateFormat(left, right);

    /*
     if appropriate attempt to convert left and right to the same data type
    */

    try {
      // PSLiteralSet type will remain the same, no conversion is made
      left = PSDataConverter.convert(left, bestType, dateFormat);
    } catch (Exception e) {
      bestType = leftType;
    }

    try {
      // PSLiteralSet type will remain the same, no conversion is made
      right = PSDataConverter.convert(right, bestType, dateFormat);
    } catch (Exception e) {
      Object[] args = {
        PSDataConverter.getTypeString(rightType), PSDataConverter.getTypeString(bestType), right
      };

      throw new PSEvaluationException(DataErrorCodes.UNSUPPORTED_CONVERSION, args);
    }

    return compareByBestType(bestType, opCode, left, right, dateFormat);
  }

  /**
   * Evaluate an ISNULL/ISNOTNULL comparison against the type of the left operand.
   *
   * @return the comparison result, or {@code null} when the operator is not a null operator and
   *     the caller should continue with the regular comparison
   */
  private static Boolean evaluateNullOperator(int opCode, int leftType) {
    if ((opCode != OPCODE_ISNULL) && (opCode != OPCODE_ISNOTNULL)) return null;

    if ((leftType == PSDataConverter.DATATYPE_NULLTEXT)
        || (leftType == PSDataConverter.DATATYPE_NULL)) {
      // null or empty string on the left - true for ISNULL false otherwise
      return (opCode == OPCODE_ISNULL);
    }

    // not null on the left - reverse of the above case.
    return (opCode != OPCODE_ISNULL);
  }

  /** Whether the operator compares the left operand against a set on the right. */
  private static boolean isSetOperator(int opCode) {
    return (opCode == OPCODE_IN)
        || (opCode == OPCODE_NOTIN)
        || (opCode == OPCODE_BETWEEN)
        || (opCode == OPCODE_NOTBETWEEN);
  }

  /** Convert the right operand to a literal set for a set operator. */
  private static Object convertRightToLiteralSet(Object right, int rightType, int opCode)
      throws PSEvaluationException {
    try {
      // attempt to convert into a PSLiteralSet
      return PSDataConverter.convertToSet(right);
    } catch (Exception e) {
      Object[] args = {PSDataConverter.getTypeString(rightType), getStringOperator(opCode)};
      throw new PSEvaluationException(DataErrorCodes.OPERATOR_INVALID_FOR_TYPE, args);
    }
  }

  /** Ensure the right operand of a BETWEEN/NOTBETWEEN operator holds exactly two items. */
  private static void validateBetweenRightOperand(Object right, int rightType, int opCode)
      throws PSEvaluationException {
    if ((opCode != OPCODE_BETWEEN) && (opCode != OPCODE_NOTBETWEEN)) return;

    if (((rightType & PSDataConverter.DATATYPE_SET_FLAG) == 0) || literalSetSize(right) != 2) {
      Object[] args = {PSDataConverter.getTypeString(rightType), getStringOperator(opCode)};
      throw new PSEvaluationException(DataErrorCodes.OPERATOR_INVALID_FOR_TYPE, args);
    }
  }

  /** Size of a List or PSLiteralSet operand; {@code 0} for any other type. */
  private static int literalSetSize(Object right) {
    if (right instanceof List<?>) {
      return ((List<?>) right).size();
    }
    if (right instanceof PSLiteralSet) {
      return ((PSLiteralSet) right).size();
    }
    return 0;
  }

  /** Date format from a date literal operand or literal set, if any. */
  private static FastDateFormat resolveDateFormat(Object left, Object right) {
    if (left instanceof PSDateLiteral) return ((PSDateLiteral) left).getDateFormat();
    if (right instanceof PSDateLiteral) return ((PSDateLiteral) right).getDateFormat();
    if (right instanceof PSLiteralSet) return getDateFormat((PSLiteralSet) right);
    return null;
  }

  /** Dispatch the comparison on the best comparison type chosen by the caller. */
  private static boolean compareByBestType(
      int bestType, int opCode, Object left, Object right, FastDateFormat dateFormat)
      throws PSEvaluationException {
    switch (bestType) {
      case PSDataConverter.DATATYPE_NUMERIC:
      case PSDataConverter.DATATYPE_DOUBLE:
      case PSDataConverter.DATATYPE_LONG:
      case PSDataConverter.DATATYPE_INT:
        return compareNumericOperand(opCode, left, right, dateFormat);

      case PSDataConverter.DATATYPE_DATE:
        return compareDateOperand(opCode, left, right, dateFormat);

      case PSDataConverter.DATATYPE_TEXT:
        return compareTextOperand(opCode, left, right);

      case PSDataConverter.DATATYPE_NULL:
        return compareNulls(opCode);

      default:
        Object[] args = {left.getClass().getName(), right.getClass().getName()};
        throw new PSEvaluationException(DataErrorCodes.TYPE_COMPARISON_UNSUPPORTED, args);
    }
  }

  /** Compare a numeric operand, delegating literal-set comparisons to the set evaluator. */
  private static boolean compareNumericOperand(
      int opCode, Object left, Object right, FastDateFormat dateFormat)
      throws PSEvaluationException {
    if (right instanceof PSLiteralSet) {
      return compareWithNumericSet(opCode, left, right, dateFormat);
    }

    // based on the type must be one of the Comparable classes
    @SuppressWarnings("unchecked")
    Comparable<Object> leftComp = (Comparable<Object>) left;

    @SuppressWarnings("unchecked")
    Comparable<Object> rightComp = (Comparable<Object>) right;
    return compare(opCode, leftComp, rightComp);
  }

  /** Compare a date operand, delegating literal-set comparisons to the set evaluator. */
  private static boolean compareDateOperand(
      int opCode, Object left, Object right, FastDateFormat dateFormat)
      throws PSEvaluationException {
    if (right instanceof PSLiteralSet) {
      return compareWithNumericSet(opCode, left, right, dateFormat);
    }

    Date leftDate = (Date) left;
    Date rightDate = (Date) right;

    try {
      return compareNumber(opCode, leftDate.getTime(), rightDate.getTime());
    } catch (PSEvaluationException e) {
      // that message is not as clear as this one
      // (shows the numbers rather than times)
      Object[] args = {leftDate.toString(), getStringOperator(opCode), rightDate.toString()};
      throw new PSEvaluationException(DataErrorCodes.WRONG_OPERATOR_USAGE, args);
    }
  }

  /** Compare a text operand, delegating literal-set comparisons to the set evaluator. */
  private static boolean compareTextOperand(int opCode, Object left, Object right)
      throws PSEvaluationException {
    if (right instanceof PSLiteralSet) {
      return compareWithTextSet(opCode, left, right);
    }

    String leftString = (String) left;
    String rightString = (String) right;
    return compareStrings(opCode, leftString, rightString);
  }

  /** Determine whether the operator code is valid or not. */
  private static boolean validateOperatorCode(int opCode) {
    switch (opCode) {
      case OPCODE_EQUALS:
      case OPCODE_NOTEQUALS:
      case OPCODE_LESSTHAN:
      case OPCODE_LESSTHANOREQUALS:
      case OPCODE_GREATERTHAN:
      case OPCODE_GREATERTHANOREQUALS:
      case OPCODE_ISNULL:
      case OPCODE_ISNOTNULL:
      case OPCODE_BETWEEN:
      case OPCODE_NOTBETWEEN:
      case OPCODE_IN:
      case OPCODE_NOTIN:
      case OPCODE_LIKE:
      case OPCODE_NOTLIKE:
      case OPCODE_AND:
      case OPCODE_OR:
        return true;
    }

    return false;
  }

  /** Result of preparing the left operand of a numeric/date set comparison. */
  private record NumericSetPreparation(Object left, boolean convertTextLiteralToDate) {}

  private static boolean compareWithNumericSet(
      int opCode, Object left, Object right, FastDateFormat dateFormat)
      throws PSEvaluationException {
    String leftName = left.getClass().getName();
    String rightName = right.getClass().getName();

    validateNumericSetOperator(opCode, leftName, rightName);

    // set elements could be PSNumericLiteral or PSDateLiteral
    PSLiteralSet numSet = requireNonEmptyLiteralSet(right, leftName, opCode, rightName);
    int setSize = numSet.size();

    NumericSetPreparation preparation = prepareNumericSetLeft(left, right, dateFormat);
    left = preparation.left();
    boolean convertTextLiteralToDate = preparation.convertTextLiteralToDate();

    validateBetweenSetSize(opCode, setSize, leftName, rightName);

    if ((opCode == OPCODE_IN) || (opCode == OPCODE_NOTIN)) {
      return compareNumericSetMembership(
          opCode, left, numSet, convertTextLiteralToDate, dateFormat);
    }

    return compareNumericSetBetween(opCode, left, numSet, convertTextLiteralToDate, dateFormat);
  }

  /** IN / NOTIN over a numeric/date literal set. */
  private static boolean compareNumericSetMembership(
      int opCode,
      Object left,
      PSLiteralSet numSet,
      boolean convertTextLiteralToDate,
      FastDateFormat dateFormat)
      throws PSEvaluationException {
    for (int i = 0; i < numSet.size(); i++) {
      try {
        if (numericSetElementMatches(left, numSet.get(i), convertTextLiteralToDate, dateFormat)) {
          return (opCode == OPCODE_IN);
        }
      } catch (IllegalArgumentException e) {
        throw new PSEvaluationException(0, e.getLocalizedMessage());
      }
    }
    return (opCode == OPCODE_NOTIN);
  }

  /** Whether one numeric/date literal set element matches the left operand. */
  private static boolean numericSetElementMatches(
      Object left, Object element, boolean convertTextLiteralToDate, FastDateFormat dateFormat) {
    PSLiteral lit = (PSLiteral) element;
    // A null/empty element (DB null is "") can never equal a numeric/date
    // left value; skip it before the date-conversion branch (which would
    // otherwise try to parse "" as a date and abort) so membership still
    // evaluates against the remaining elements (e.g. date IN [null, date]).
    if ((lit instanceof PSTextLiteral)
        && ((PSTextLiteral) lit).getText().isEmpty()
        && !(left instanceof String)) {
      return false;
    }
    if (convertTextLiteralToDate) {
      Object obj = parseTextLiteralAsDate(lit, dateFormat);
      return PSDataConverter.compare(left, obj) == 0;
    }
    return PSDataConverter.compare(left, element) == 0;
  }

  /**
   * Parse a text literal element as a date; non-text elements and parse failures fall through
   * unchanged to the data converter.
   */
  private static Object parseTextLiteralAsDate(Object lit, FastDateFormat dateFormat) {
    if (!(lit instanceof PSTextLiteral)) return lit;
    // Heterogeneous sets may hold non-text elements even when conversion to date is
    // requested for text elements; never cast unchecked.
    String str = ((PSTextLiteral) lit).getText();
    try {
      return dateFormat.parse(str);
    } catch (Exception ignore) {
      // If this fails, let it fall through to the data converter
      // to attempt the comparison.
      return lit;
    }
  }

  /** BETWEEN / NOTBETWEEN over a two-item numeric/date literal set. */
  private static boolean compareNumericSetBetween(
      int opCode,
      Object left,
      PSLiteralSet numSet,
      boolean convertTextLiteralToDate,
      FastDateFormat dateFormat)
      throws PSEvaluationException {
    int return1;
    int return2;
    Object obj1 = convertTextBound(numSet.get(0), convertTextLiteralToDate, dateFormat);
    Object obj2 = convertTextBound(numSet.get(1), convertTextLiteralToDate, dateFormat);

    try {
      return1 = PSDataConverter.compare(left, obj1);
      return2 = PSDataConverter.compare(left, obj2);
    } catch (IllegalArgumentException e) {
      throw new PSEvaluationException(0, e.getLocalizedMessage());
    }

    if (isInsideBetweenBounds(return1, return2)) {
      return (opCode == OPCODE_BETWEEN);
    }
    return (opCode == OPCODE_NOTBETWEEN);
  }

  /** Whether comparison results place the left operand inside the two bounds. */
  private static boolean isInsideBetweenBounds(int return1, int return2) {
    return ((return1 < 0) && (return2 > 0))
        || ((return1 > 0) && (return2 < 0))
        || (return1 == 0)
        || (return2 == 0);
  }

  /** Ensure the operator is one that compares against a numeric/date literal set. */
  private static void validateNumericSetOperator(
      int opCode, String leftName, String rightName) throws PSEvaluationException {
    if ((opCode != OPCODE_BETWEEN)
        && (opCode != OPCODE_NOTBETWEEN)
        && (opCode != OPCODE_IN)
        && (opCode != OPCODE_NOTIN)) {
      throwWrongOperatorUsage(leftName, opCode, rightName);
    }
  }

  /**
   * Cast the right operand to a literal set and ensure it is not empty.
   *
   * @return the literal set
   */
  private static PSLiteralSet requireNonEmptyLiteralSet(
      Object right, String leftName, int opCode, String rightName)
      throws PSEvaluationException {
    PSLiteralSet literalSet = (PSLiteralSet) right;

    if (literalSet.size() < 1) {
      throwWrongOperatorUsage(leftName, opCode, rightName);
    }

    return literalSet;
  }

  /** Throw the shared wrong-operator-usage error for a left/operator/right name triple. */
  private static void throwWrongOperatorUsage(String leftName, int opCode, String rightName)
      throws PSEvaluationException {
    Object[] args = {leftName, getStringOperator(opCode), rightName};
    throw new PSEvaluationException(DataErrorCodes.WRONG_OPERATOR_USAGE, args);
  }

  /** Ensure a BETWEEN/NOTBETWEEN comparison is against a set of exactly two items. */
  private static void validateBetweenSetSize(
      int opCode, int setSize, String leftName, String rightName)
      throws PSEvaluationException {
    if (((opCode == OPCODE_BETWEEN) && (setSize != 2))
        || ((opCode == OPCODE_NOTBETWEEN) && (setSize != 2))) {
      throwWrongOperatorUsage(leftName, opCode, rightName);
    }
  }

  /**
   * Prepare the left operand of a numeric/date set comparison: parse a string left operand with
   * the set's date format when the first set element is a date literal, or flag text-literal set
   * elements for conversion to dates when the left operand is a date.
   */
  private static NumericSetPreparation prepareNumericSetLeft(
      Object left, Object right, FastDateFormat dateFormat) {
    if (dateFormat == null) return new NumericSetPreparation(left, false);

    PSLiteral lit = (PSLiteral) ((PSLiteralSet) right).get(0);
    if ((lit instanceof PSDateLiteral) && (left instanceof String)) {
      try {
        return new NumericSetPreparation(dateFormat.parse((String) left), false);
      } catch (Exception ignore) {
        // If this fails, let it fall through to the data converter
        // to attempt the comparison.
        return new NumericSetPreparation(left, false);
      }
    }
    if ((lit instanceof PSTextLiteral)
        && ((left instanceof Date) || (left instanceof PSDateLiteral))) {
      return new NumericSetPreparation(left, true);
    }
    return new NumericSetPreparation(left, false);
  }

  /**
   * Convert a BETWEEN bound from a text literal to a date when requested; on any failure the
   * original bound is kept so it can fall through to the data converter.
   */
  private static Object convertTextBound(
      Object bound, boolean convertTextLiteralToDate, FastDateFormat dateFormat) {
    if (!convertTextLiteralToDate) return bound;

    // Only text bounds convert to dates; heterogeneous non-text bounds fall through to the
    // data converter instead of failing an unchecked cast.
    if (!(bound instanceof PSTextLiteral)) return bound;

    try {
      if (dateFormat != null) {
        return dateFormat.parse(((PSTextLiteral) bound).getText());
      }
    } catch (Exception ignore) {
      // If this fails, let it fall through to the data converter
    }
    return bound;
  }

  // Removed duplicate or misplaced block that caused opCode scoping and return issues.

  private static FastDateFormat getDateFormat(PSLiteralSet literalSet) {
    FastDateFormat dateFormat = null;

    if (literalSet == null || literalSet.isEmpty()) return dateFormat;

    if ((literalSet.get(0)) instanceof PSDateLiteral)
      dateFormat = ((PSDateLiteral) (literalSet.get(0))).getDateFormat();

    return dateFormat;
  }

  /**
   * Determine whether a number or date is in a set of number or date, respectively.
   *
   * @param opCode an integer stands for BETWEEN, NOTBETWEEN, IN, or NOT IN
   * @param left an object of BigDecimal, or Date, or String
   * @param right an object of type PSLiteralSet, with elements being PSNumericLiteral, or
   *     PSDateLiteral, or PSTextLiteral
   * @param dateFormat a given date format to parse a string into a date
   * @exception PSEvaluationException if a wrong operator or data type is used
   */
  /**
   * @param right an object of type PSLiteralSet
   * @exception PSEvaluationException if a wrong operator is used
   */
  private static boolean compareWithTextSet(int opCode, Object left, Object right)
      throws PSEvaluationException {
    String leftName = left.getClass().getName();
    String rightName = right.getClass().getName();

    validateTextSetOperator(opCode, leftName, rightName);

    // elements in the set could be PSNumericLiteral, PSDateLiteral, or PSTextLiteral
    PSLiteralSet numSet = requireNonEmptyLiteralSet(right, leftName, opCode, rightName);

    String leftString = (String) left;

    boolean result = containsLiteralString(leftString, numSet);
    if (opCode == OPCODE_NOTIN) result = !result;

    return result;
  }

  /** Ensure the operator is one that compares against a text literal set. */
  private static void validateTextSetOperator(
      int opCode, String leftName, String rightName) throws PSEvaluationException {
    if ((opCode != OPCODE_IN) && (opCode != OPCODE_NOTIN)) {
      throwWrongOperatorUsage(leftName, opCode, rightName);
    }
  }

  /** Whether any element of the set renders to the same string as the left operand. */
  private static boolean containsLiteralString(String leftString, PSLiteralSet literalSet)
      throws PSEvaluationException {
    int setSize = literalSet.size();
    for (int i = 0; i < setSize; i++) {
      String rightString = literalElementAsString(literalSet.get(i));
      if (leftString.equals(rightString)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Render a literal set element as a string, dispatching per element (not by the first
   * element's type): a heterogeneous set (e.g. a numeric list containing a null DB element,
   * converted to an empty PSTextLiteral) must evaluate each element in its own type instead
   * of ClassCastException.
   */
  private static String literalElementAsString(Object element) throws PSEvaluationException {
    if (element instanceof PSTextLiteral) return ((PSTextLiteral) element).getText();
    if (element instanceof PSNumericLiteral) {
      return (((PSNumericLiteral) element).getNumber()).toString();
    }
    if (element instanceof PSDateLiteral) {
      return (((PSDateLiteral) element).getDate()).toString();
    }
    throw new PSEvaluationException(DataErrorCodes.WRONG_DATA_COMPARISON);
  }

  // this is where we store our PSConditionalToken objects
  private List<PSConditionalToken> m_tokens = null;
  private List<String> m_backEndColNames = null;
  // Removed unused field per Google Java Style
  // private ResultSetMetaData m_metaData = null;

  // load the specified variable and PUSH it on the execution stack
  public static final int OPCODE_EQUALS = 1;
  public static final int OPCODE_NOTEQUALS = 2;
  public static final int OPCODE_LESSTHAN = 3;
  public static final int OPCODE_LESSTHANOREQUALS = 4;
  public static final int OPCODE_GREATERTHAN = 5;
  public static final int OPCODE_GREATERTHANOREQUALS = 6;
  public static final int OPCODE_ISNULL = 7;
  public static final int OPCODE_ISNOTNULL = 8;
  public static final int OPCODE_BETWEEN = 9;
  public static final int OPCODE_NOTBETWEEN = 10;
  public static final int OPCODE_IN = 11;
  public static final int OPCODE_NOTIN = 12;
  public static final int OPCODE_LIKE = 13;
  public static final int OPCODE_NOTLIKE = 14;
  public static final int OPCODE_AND = 15;
  public static final int OPCODE_OR = 16;

  public static final int OPCODE_LOAD = 100;
}
