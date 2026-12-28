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

package com.percussion.tablefactory;

import com.percussion.security.error.PSExceptionUtils;
import com.percussion.util.PSCollection;
import com.percussion.util.PSSqlHelper;
import com.percussion.utils.jdbc.PSJdbcUtils;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.security.SecureRandom;
import java.sql.Types;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * This class is used to generate sql statements from PSJdbcTableComponent objects. It contains only
 * static methods, and may not be instantiated.
 */
public class PSJdbcStatementFactory {

  private static final Logger log = LogManager.getLogger(PSJdbcStatementFactory.class);

  /** Private ctor to disallow instantiation. */
  private PSJdbcStatementFactory() {}

  /**
   * Returns an execution step that will create the specified table.
   *
   * @param dbmsDef Provides the database/schema information for the table. May not be <code>null
   *     </code>.
   * @param tableSchema The table to create. May not be <code>null</code>.
   * @return The statement, never <code>null</code>.
   * @throws IllegalArgumentException if any param is <code>null</code>.
   */
  public static PSJdbcExecutionStep getCreateTableStatement(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (tableSchema == null) throw new IllegalArgumentException("tableSchema may not be null");

    StringBuilder buf = new StringBuilder();

    String fullName =
        PSSqlHelper.qualifyTableName(
            tableSchema.getName(), dbmsDef.getDataBase(), dbmsDef.getSchema(), dbmsDef.getDriver());

    buf.append("CREATE TABLE ");
    buf.append(fullName);
    buf.append(" (");

    Iterator<PSJdbcColumnDef> columns = tableSchema.getColumns();
    boolean isFirst = true;
    while (columns.hasNext()) {
      PSJdbcColumnDef col = columns.next();
      if (!isFirst) buf.append(", ");
      else isFirst = false;

      buf.append(col.getSqlDef(dbmsDef));
    }

    String pKeyDef = getPrimaryKeyConstraint(dbmsDef, tableSchema);
    if (pKeyDef != null) {
      buf.append(", ");
      buf.append(pKeyDef);
    }

    String fKeyDef = getForeignKeyConstraint(dbmsDef, tableSchema);
    if (fKeyDef != null) {
      buf.append(", ");
      buf.append(fKeyDef);
    }

    String indexdefs = getUniqueConstraints(dbmsDef, tableSchema);
    if (indexdefs != null) {
      buf.append(", ");
      buf.append(indexdefs);
    }

    buf.append(")");
    return new PSJdbcSqlStatement(buf.toString());
  }

  /**
   * Returns an execution step that will drop FK constraint.
   *
   * @param dbmsDef Provides the database/schema information for the table. May not be <code>null
   *     </code>.
   * @param tableSchema Provides the table components that require changes, but may contain columns
   *     with action set to {@link PSJdbcTableComponent#ACTION_NONE}, which are used in primary or
   *     foreign keys. May not be <code>null</code>.
   * @return complete ALTER table SQL statement, returns <code>null</code> if there is no FK in this
   *     table.
   * @param fk the foreign key whose supporting index should be dropped. May not be <code>null
   *     </code>.
   */
  public static String getDropFKIndex(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema, PSJdbcForeignKey fk) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (tableSchema == null) throw new IllegalArgumentException("tableSchema may not be null");

    String ixName;

    if (StringUtils.isEmpty(fk.getName()) || fk.getName().length() < 3) {
      Iterator<?> itcol = fk.getColumns();
      String[] fkcolnames = (String[]) itcol.next();
      String fkcolname = fkcolnames[0];
      ixName = PSJdbcTableSchema.INDEX_PREFIX + fkcolname;
    } else {
      ixName = PSJdbcTableSchema.INDEX_PREFIX + fk.getName().substring(3);
    }

    return PSSqlHelper.getDropIndexStatement(
        dbmsDef.getDriver(),
        tableSchema.getName(),
        dbmsDef.getDataBase(),
        dbmsDef.getSchema(),
        ixName);
  }

  /**
   * Returns an execution step that will drop FK constraint.
   *
   * @param dbmsDef Provides the database/schema information for the table. May not be <code>null
   *     </code>.
   * @param tableSchema Provides the table components that require changes, but may contain columns
   *     with action set to {@link PSJdbcTableComponent#ACTION_NONE}, which are used in primary or
   *     foreign keys. May not be <code>null</code>.
   * @return complete ALTER table SQL statement, returns <code>null</code> if there is no FK in this
   *     table.
   * @param fk the foreign key constraint to drop. May not be <code>null</code>.
   */
  public static String getDropFKContraint(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema, PSJdbcForeignKey fk) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (tableSchema == null) throw new IllegalArgumentException("tableSchema may not be null");

    String fullName =
        PSSqlHelper.qualifyTableName(
            tableSchema.getName(), dbmsDef.getDataBase(), dbmsDef.getSchema(), dbmsDef.getDriver());

    String buffer = "ALTER TABLE " + fullName + " DROP CONSTRAINT " + fk.getName();

    if (PSSqlHelper.isMysql(dbmsDef.getDriver())) {
      buffer = "ALTER TABLE " + fullName + " DROP FOREIGN KEY " + fk.getName();
    }

    return buffer;
  }

  /**
   * Returns an execution step that will drop Primary Key constraint.
   *
   * @param dbmsDef Provides the database/schema information for the table. May not be <code>null
   *     </code>.
   * @param tableSchema Provides the table components that require changes, but may contain columns
   *     with action set to {@link PSJdbcTableComponent#ACTION_NONE}, which are used in primary or
   *     foreign keys. May not be <code>null</code>.
   * @return complete ALTER table SQL statement, returns <code>null</code> if there is no FK in this
   *     table.
   * @param pk the primary key constraint to drop. May not be <code>null</code>.
   */
  public static String getDropPrimaryContraint(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema, PSJdbcPrimaryKey pk) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (tableSchema == null) throw new IllegalArgumentException("tableSchema may not be null");

    String fullName =
        PSSqlHelper.qualifyTableName(
            tableSchema.getName(), dbmsDef.getDataBase(), dbmsDef.getSchema(), dbmsDef.getDriver());

    String buffer = "ALTER TABLE " + fullName + " DROP CONSTRAINT " + pk.getName();

    if (PSSqlHelper.isMysql(dbmsDef.getDriver())) {
      buffer = "ALTER TABLE " + fullName + " DROP PRIMARY KEY " + pk.getName();
    }

    return buffer;
  }

  /**
   * Returns an execution step that will alter the specified table. Can only process components that
   * are being added.
   *
   * @param dbmsDef Provides the database/schema information for the table. May not be <code>null
   *     </code>.
   * @param tableSchema Provides the table components that require changes, but may contain columns
   *     with action set to {@link PSJdbcTableComponent#ACTION_NONE}, which are used in primary or
   *     foreign keys. May not be <code>null</code>.
   * @return The statement, never <code>null</code>. Is actually a block of alter table statements.
   * @throws IllegalArgumentException if tableSchema contains any components with an action set to
   *     {@link PSJdbcTableComponent#ACTION_DELETE} or {@link PSJdbcTableComponent#ACTION_REPLACE}
   *     or any param is <code>null</code>.
   */
  public static PSJdbcExecutionStep getAlterTableStatement(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (tableSchema == null) throw new IllegalArgumentException("tableSchema may not be null");

    String fullTableName =
        PSSqlHelper.qualifyTableName(
            tableSchema.getName(), dbmsDef.getDataBase(), dbmsDef.getSchema(), dbmsDef.getDriver());

    PSJdbcExecutionBlock block = new PSJdbcExecutionBlock();

    // The unique-index iterator is intentionally shared between the delete pass below and
    // the create pass at the end of this method (existing behavior, preserved by the #9310
    // complexity refactor): the delete pass consumes it, so the create pass sees any
    // indexes it did not consume.
    Iterator<PSJdbcIndex> indexes = tableSchema.getIndexes(PSJdbcIndex.TYPE_UNIQUE);

    // delete indexes as unique constraints
    appendDeletedUniqueIndexSteps(block, dbmsDef, tableSchema, indexes);

    // add each column create
    appendColumnAlterSteps(block, dbmsDef, fullTableName, tableSchema);

    // add pk create
    appendPrimaryKeyAlterStep(block, dbmsDef, fullTableName, tableSchema);

    // add each fk create
    appendForeignKeyAlterSteps(block, dbmsDef, fullTableName, tableSchema);

    appendCreatedUniqueIndexSteps(block, dbmsDef, fullTableName, tableSchema, indexes);

    return block;
  }

  /** Appends drop steps for each unique index marked {@code ACTION_DELETE}. */
  private static void appendDeletedUniqueIndexSteps(
      PSJdbcExecutionBlock block,
      PSJdbcDbmsDef dbmsDef,
      PSJdbcTableSchema tableSchema,
      Iterator<PSJdbcIndex> indexes) {
    while (indexes.hasNext()) {
      PSJdbcIndex index = indexes.next();
      if (index.getAction() == PSJdbcTableComponent.ACTION_DELETE) {
        block.addStep(new PSJdbcSqlStatement(getDropUniqueContraint(dbmsDef, tableSchema, index)));
      }
    }
  }

  /** Appends the add, drop, or recreate/alter step for each alterable column in the schema. */
  private static void appendColumnAlterSteps(
      PSJdbcExecutionBlock block,
      PSJdbcDbmsDef dbmsDef,
      String fullTableName,
      PSJdbcTableSchema tableSchema) {
    Iterator<PSJdbcColumnDef> columns = tableSchema.getColumns();
    while (columns.hasNext()) {
      PSJdbcColumnDef column = columns.next();
      if (!column.canAlter())
        throw new IllegalArgumentException("invalid alter action on column " + column.getName());
      if (column.getAction() == PSJdbcTableComponent.ACTION_CREATE) {
        block.addStep(getAddComponentStatement(fullTableName, column.getSqlDef(dbmsDef)));
      } else if (column.getAction() == PSJdbcTableComponent.ACTION_DELETE) {
        block.addStep(getDropComponentStatement(fullTableName, column.getName()));
      } else if (column.getAction() == PSJdbcTableComponent.ACTION_REPLACE) {
        appendReplaceColumnSteps(block, dbmsDef, fullTableName, column);
      }
    }
  }

  /**
   * Appends the steps for a replaced column: the recreate sequence on Derby/H2, otherwise a
   * single alter-column statement.
   */
  private static void appendReplaceColumnSteps(
      PSJdbcExecutionBlock block,
      PSJdbcDbmsDef dbmsDef,
      String fullTableName,
      PSJdbcColumnDef column) {
    if (PSSqlHelper.isDerby(dbmsDef.getDriver()) || PSSqlHelper.isH2(dbmsDef.getDriver())) {
      // Derby and H2 (#548) need recreate-style alter for some type changes
      List<PSJdbcSqlStatement> steps =
          getAlterColumnRecreateStatements(dbmsDef, fullTableName, column);
      for (PSJdbcExecutionStep step : steps) {
        block.addStep(step);
      }
    } else {
      block.addStep(getAlterColumnStatement(dbmsDef, fullTableName, column));
    }
  }

  /** Appends the primary-key add or drop step, if the schema primary key has such an action. */
  private static void appendPrimaryKeyAlterStep(
      PSJdbcExecutionBlock block,
      PSJdbcDbmsDef dbmsDef,
      String fullTableName,
      PSJdbcTableSchema tableSchema) {
    PSJdbcPrimaryKey pKey = tableSchema.getPrimaryKey();
    if (pKey == null) {
      return;
    }
    if (pKey.getAction() == PSJdbcTableComponent.ACTION_CREATE) {
      block.addStep(
          getAddComponentStatement(fullTableName, getPrimaryKeyConstraint(dbmsDef, tableSchema)));
    } else if (pKey.getAction() == PSJdbcTableComponent.ACTION_DELETE) {
      block.addStep(new PSJdbcSqlStatement(getDropPrimaryContraint(dbmsDef, tableSchema, pKey)));
    }
  }

  /** Appends a step for each foreign key in the schema, numbering created constraints from 1. */
  private static void appendForeignKeyAlterSteps(
      PSJdbcExecutionBlock block,
      PSJdbcDbmsDef dbmsDef,
      String fullTableName,
      PSJdbcTableSchema tableSchema) {
    int fkIndex = 1;
    for (PSJdbcForeignKey fKey : tableSchema.getForeignKeys()) {
      if (fKey == null) {
        continue;
      }
      fkIndex =
          appendForeignKeyAlterStepsForKey(
              block, dbmsDef, tableSchema, fullTableName, fKey, fkIndex);
    }
  }

  /**
   * Appends a separate alter statement for each external table of one foreign key and returns
   * the next unused constraint-number suffix.
   */
  private static int appendForeignKeyAlterStepsForKey(
      PSJdbcExecutionBlock block,
      PSJdbcDbmsDef dbmsDef,
      PSJdbcTableSchema tableSchema,
      String fullTableName,
      PSJdbcForeignKey fKey,
      int fkIndex) {
    String fkName = getQualifiedFkName(tableSchema.getName(), fKey.getName());

    Iterator<String> tables = fKey.getTables();
    while (tables.hasNext()) {
      String tableName = tables.next();
      Iterator<String[]> cols = fKey.getColumns(tableName);
      if (fKey.getAction() == PSJdbcTableComponent.ACTION_CREATE) {
        block.addStep(
            getAddComponentStatement(
                fullTableName, getForeignKeyConstraintInt(dbmsDef, fkName + "_" + fkIndex++, cols)));
      } else if (fKey.getAction() == PSJdbcTableComponent.ACTION_DELETE) {
        block.addStep(new PSJdbcSqlStatement(getDropFKContraint(dbmsDef, tableSchema, fKey)));
      }
    }
    return fkIndex;
  }

  /** Appends add steps for each remaining unique index marked {@code ACTION_CREATE}. */
  private static void appendCreatedUniqueIndexSteps(
      PSJdbcExecutionBlock block,
      PSJdbcDbmsDef dbmsDef,
      String fullTableName,
      PSJdbcTableSchema tableSchema,
      Iterator<PSJdbcIndex> indexes) {
    while (indexes.hasNext()) {
      PSJdbcIndex index = indexes.next();
      if (index.getAction() == PSJdbcTableComponent.ACTION_CREATE)
        block.addStep(
            getAddComponentStatement(
                fullTableName, getUniqueConstraint(dbmsDef, tableSchema, index)));
    }
  }

  /**
   * Create statement to drop an individual unique constraint;
   *
   * @param dbmsDef
   * @param tableSchema
   * @param index
   */
  private static String getDropUniqueContraint(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema, PSJdbcIndex index) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (tableSchema == null) throw new IllegalArgumentException("tableSchema may not be null");

    String dropSql = "";

    if (index.getAction() == PSJdbcTableComponent.ACTION_DELETE) {
      String indexName = index.getName();
      if (indexName == null || indexName.trim().length() == 0)
        throw new IllegalArgumentException(
            "Index must have a valid " + "name for creating DROP INDEX statement");

      dropSql =
          PSSqlHelper.getDropIndexStatement(
              dbmsDef.getDriver(),
              tableSchema.getName(),
              dbmsDef.getDataBase(),
              dbmsDef.getSchema(),
              indexName);
    }
    return dropSql;
  }

  /**
   * Returns an execution step that will drop the specified table.
   *
   * @param dbmsDef Provides the database/schema information for the table. May not be <code>null
   *     </code>.
   * @param tableName The table to drop. May not be <code>null
   * </code> or empty.
   * @return The statement, never <code>null</code>.
   * @throws IllegalArgumentException if any param is invalid.
   */
  public static PSJdbcExecutionStep getDropTableStatement(PSJdbcDbmsDef dbmsDef, String tableName) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (tableName == null || tableName.trim().length() == 0)
      throw new IllegalArgumentException("tableName may not be null or empty");

    String qualifiedName =
        PSSqlHelper.qualifyTableName(
            tableName, dbmsDef.getDataBase(), dbmsDef.getSchema(), dbmsDef.getDriver());

    return new PSJdbcSqlStatement("DROP TABLE " + qualifiedName);
  }

  /**
   * Copies data from the source table to the target table, excluding source columns that do not
   * exist in the target. If target columns are missing from the source, then a default value must
   * be provided in the column if it does not allow nulls.
   *
   * @param dbmsDef Provides the database/schema information for the tables. May not be <code>null
   *     </code>.
   * @param sourceTableSchema The source table. May not be <code>null</code>.
   * @param targetTableSchema The target table. May not be <code>null</code>.
   * @return the execution step that copies the data, never <code>null</code>.
   * @throws IllegalArgumentException if any param is invalid.
   */
  public static PSJdbcExecutionStep getCopyTableDataStatement(
      PSJdbcDbmsDef dbmsDef,
      PSJdbcTableSchema sourceTableSchema,
      PSJdbcTableSchema targetTableSchema) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (sourceTableSchema == null)
      throw new IllegalArgumentException("sourceTableSchema may not be null");

    if (targetTableSchema == null)
      throw new IllegalArgumentException("targetTableSchema may not be null");

    String strFullSource =
        PSSqlHelper.qualifyTableName(
            sourceTableSchema.getName(), dbmsDef.getDataBase(),
            dbmsDef.getSchema(), dbmsDef.getDriver());

    String strFullTarget =
        PSSqlHelper.qualifyTableName(
            targetTableSchema.getName(), dbmsDef.getDataBase(),
            dbmsDef.getSchema(), dbmsDef.getDriver());

    StringBuilder buf = new StringBuilder();
    buf.append("INSERT INTO ");
    buf.append(strFullTarget);
    buf.append(" (");

    // add columns from target, saving values for binding as we go
    StringBuilder valueBuf = new StringBuilder();
    boolean firstTime = true;
    PSCollection<PSJdbcStatementColumn> values =
        new PSCollection<>(PSJdbcStatementColumn.class);
    Iterator<PSJdbcColumnDef> targetColumns = targetTableSchema.getColumns();
    while (targetColumns.hasNext()) {
      // first check to see if it's in the source
      PSJdbcColumnDef tCol = targetColumns.next();
      PSJdbcColumnDef sCol = sourceTableSchema.getColumn(tCol.getName());
      boolean inSrc = sCol != null;

      // if not in source, only include it if we have a default value
      boolean includeColumn = true;
      String defaultValue = tCol.getDefaultValue();
      if (!inSrc && defaultValue == null) includeColumn = false;

      if (includeColumn) {
        // add the column to the statement
        if (firstTime) firstTime = false;
        else {
          buf.append(", ");
          valueBuf.append(", ");
        }
        buf.append(tCol.getName());

        // see if we need a parameter for the default value
        if (!inSrc) {
          // can't get column from source, add parameter for default value
          valueBuf.append(
              PSSqlHelper.getParameterMarker(
                  dbmsDef.getDriver(), tCol.getNativeType(), tCol.getSize()));
          values.add(new PSJdbcStatementColumn(defaultValue, tCol.getType()));
        } else {
          // just add the column name
          valueBuf.append(sCol.getName());
        }
      }
    }

    buf.append(") ");
    buf.append("SELECT ");
    buf.append(valueBuf);

    buf.append(" FROM ");
    buf.append(strFullSource);

    PSJdbcSqlStatement stmt;
    if (values.isEmpty()) stmt = new PSJdbcSqlStatement(buf.toString());
    else stmt = new PSJdbcPreparedSqlStatement(buf.toString(), values);

    return stmt;
  }

  /**
   * Returns a step which queries the table specified by <code>tableSchema</code> in its <code>
   * execute</code> method. Then the result set can be iterated by using the <code>next()</code>
   * method of <code>PSJdbcResultSetIteratorStep</code>.
   *
   * @param dbmsDef Provides the database/schema information for the tables, may not be <code>null
   *     </code>.
   * @param tableSchema The table to query, may not be <code>null</code>.
   * @param columns an array of column names, may be <code>null</code> or empty array in which case
   *     all the columns are used in the select query. The columns specified must belong to the
   *     table specified by the <code>tableSchema</code> parameter.
   * @param filter encapsulates the where clause of the select query, may be <code>null</code> in
   *     which case the select query does not have a where clause.
   * @param rowAction the action to be set for the rows cataloged, should be one of the following
   *     values: <code>PSJdbcRowData.ACTION_INSERT</code> or <code>PSJdbcRowData.ACTION_UPDATE
   *     </code> or <code>PSJdbcRowData.ACTION_REPLACE</code> or <code>PSJdbcRowData.ACTION_DELETE
   *     </code> or <code>PSJdbcRowData.ACTION_INSERT_IF_NOT_EXIST</code>
   * @return the step which queries the table specified by <code>tableSchema</code> in its <code>
   *     execute</code> method, never <code>null</code>
   * @throws IllegalArgumentException if <code>dbmsDef</code> or <code>tableSchema</code> is <code>
   *     null</code>
   */
  public static PSJdbcResultSetIteratorStep getResultSetIteratorStatement(
      PSJdbcDbmsDef dbmsDef,
      PSJdbcTableSchema tableSchema,
      String[] columns,
      PSJdbcSelectFilter filter,
      int rowAction) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (tableSchema == null) throw new IllegalArgumentException("tableSchema may not be null");

    // build sql statement
    StringBuilder buf = new StringBuilder();
    String fullName =
        PSSqlHelper.qualifyTableName(
            tableSchema.getName(), dbmsDef.getDataBase(), dbmsDef.getSchema(), dbmsDef.getDriver());

    buf.append("SELECT ");

    // add columns
    List<String> colList = new ArrayList<>();
    if (columns == null || columns.length == 0) {
      // if no columns specified, fetch all the columns
      Iterator<PSJdbcColumnDef> colSchemas = tableSchema.getColumns();
      while (colSchemas.hasNext()) {
        PSJdbcColumnDef colDef = colSchemas.next();
        colList.add(colDef.getName());
      }
    } else {
      // fetch only the specified columns
      int colSize = columns.length;
      colList.addAll(Arrays.asList(columns).subList(0, colSize));
    }

    Iterator<String> colIt = colList.iterator();
    boolean isFirst = true;
    while (colIt.hasNext()) {
      String colName = colIt.next();
      if (isFirst) isFirst = false;
      else buf.append(", ");
      buf.append(colName);
    }

    buf.append(" FROM ");
    buf.append(fullName);

    if (filter != null) {
      // add the WHERE clause
      String strFilter = filter.toString();
      if (!(strFilter == null || strFilter.trim().length() == 0)) {
        buf.append(PSJdbcSelectFilter.WHERE);
        buf.append(strFilter);
      }
    }
    return new PSJdbcResultSetIteratorStep(buf.toString(), dbmsDef, tableSchema, rowAction);
  }

  /**
   * Returns an execution step that will delete all rows from the table.
   *
   * @param dbmsDef Provides the database/schema information for the table. May not be <code>null
   *     </code>.
   * @param tableSchema The table to clear. May not be <code>null</code>.
   * @return The statement, never <code>null</code>.
   * @throws IllegalArgumentException if dbmsDef or tableSchema is <code>null
   * </code>.
   */
  public static PSJdbcExecutionStep getClearTableStatement(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (tableSchema == null) throw new IllegalArgumentException("tableSchema may not be null");

    String fullName =
        PSSqlHelper.qualifyTableName(
            tableSchema.getName(), dbmsDef.getDataBase(), dbmsDef.getSchema(), dbmsDef.getDriver());

    return new PSJdbcSqlStatement("DELETE FROM " + fullName);
  }

  /**
   * Returns the string to be used in INSERT INTO...SELECT... statement for child tables whose
   * foreign key references the parent tables identity/sequence column.
   *
   * @param dbmsDef Provides the database/schema information for the table, assumed not <code>null
   *     </code>.
   * @param tableSchema The table to insert into. Assumed not <code>null</code>
   * @param row The row to insert. Assumed not <code>null</code>.
   * @param valueBuf the string containing the value of columns of the child table, assumed not
   *     <code>null</code>
   * @return the string to be used in INSERT INTO...SELECT... statement for child tables whose
   *     foreign key references the parent tables identity/sequence column, never <code>null</code>
   *     or empty.
   */
  private static String getInsertSelectString(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema, PSJdbcRowData row, String valueBuf) {
    PSJdbcRowData parentRowData = row.getParentRowData();
    String parentTableName =
        PSSqlHelper.qualifyTableName(
            parentRowData.getTableName(),
            dbmsDef.getDataBase(),
            dbmsDef.getSchema(),
            dbmsDef.getDriver());

    StringBuilder colNames = new StringBuilder();
    StringBuilder colValues = new StringBuilder();
    if (!collectInsertSelectRefColumns(
        tableSchema, parentRowData, parentTableName, colNames, colValues)) {
      return "";
    }

    PSJdbcTableSchema parentTableSchema =
        PSJdbcTableFactory.getTableSchemaCollection().getTableSchema(parentTableName);
    String whereClause = buildParentWhereClause(parentTableSchema, parentRowData, parentTableName);

    return colNames
        + " ) SELECT "
        + valueBuf
        + ", "
        + colValues
        + " FROM "
        + parentTableName
        + " WHERE "
        + whereClause;
  }

  private static boolean collectInsertSelectRefColumns(
      PSJdbcTableSchema tableSchema,
      PSJdbcRowData parentRowData,
      String parentTableName,
      StringBuilder colNames,
      StringBuilder colValues) {
    boolean hasRefCols = false;
    for (PSJdbcForeignKey fkey : tableSchema.getForeignKeys()) {
      Iterator<String[]> cols = fkey.getColumns(parentRowData.getTableName());
      while (cols.hasNext()) {
        String[] col = cols.next();
        String childTableColName = col[0];
        String parentTableColName = col[2];

        PSJdbcColumnData parentColData = parentRowData.getColumn(parentTableColName, true);
        if (parentColData != null && parentColData.getValue() != null) {
          continue;
        }

        colNames.append(",").append(childTableColName);
        colValues.append(",").append(parentTableName).append(".").append(parentTableColName);
        hasRefCols = true;
      }
    }
    return hasRefCols;
  }

  private static String buildParentWhereClause(
      PSJdbcTableSchema parentTableSchema, PSJdbcRowData parentRowData, String parentTableName) {
    String pkClause =
        buildPrimaryKeyWhereClause(parentTableSchema.getPrimaryKey(), parentRowData, parentTableName);
    if (pkClause != null) {
      return pkClause;
    }
    return buildUpdateKeyWhereClause(
        parentTableSchema.getUpdateKey(), parentRowData, parentTableName);
  }

  private static String buildPrimaryKeyWhereClause(
      PSJdbcPrimaryKey pkey, PSJdbcRowData parentRowData, String parentTableName) {
    if (pkey == null) {
      return "";
    }
    StringBuilder str = new StringBuilder();
    Iterator<String> it = pkey.getColumnNames();
    while (it.hasNext()) {
      String pkColName = it.next();
      PSJdbcColumnData pkColData = parentRowData.getColumn(pkColName, true);
      if (pkColData == null) {
        return null;
      }
      if (str.length() > 0) {
        str.append(" AND ");
      }
      str.append(parentTableName).append(".").append(pkColName).append(" = ");
      str.append(pkColData.getValue());
    }
    return str.toString();
  }

  private static String buildUpdateKeyWhereClause(
      PSJdbcUpdateKey ukey, PSJdbcRowData parentRowData, String parentTableName) {
    if (ukey == null) {
      return "";
    }
    StringBuilder str = new StringBuilder();
    Iterator<String> it = ukey.getColumnNames();
    while (it.hasNext()) {
      String upColName = it.next();
      if (str.length() > 0) {
        str.append(" AND ");
      }
      str.append(parentTableName).append(".").append(upColName).append(" = ");
      PSJdbcColumnData upColData = parentRowData.getColumn(upColName, true);
      if (upColData != null && upColData.getValue() != null) {
        str.append(upColData.getValue());
      }
    }
    return str.toString();
  }

  /**
   * Returns an execution step that will insert the specified row in the table.
   *
   * @param dbmsDef Provides the database/schema information for the table. May not be <code>null
   *     </code>.
   * @param tableSchema The table to insert into. May not be <code>null
   * </code>.
   * @param row The row to insert. May not be <code>null</code>.
   * @return The statement, never <code>null</code>.
   * @throws IllegalArgumentException if dbmsDef, tableSchema, or row is <code>null</code>.
   */
  public static PSJdbcPreparedSqlStatement getInsertStatement(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema, PSJdbcRowData row) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (tableSchema == null) throw new IllegalArgumentException("tableSchema may not be null");

    if (row == null) throw new IllegalArgumentException("row may not be null");

    String fullName =
        PSSqlHelper.qualifyTableName(
            tableSchema.getName(), dbmsDef.getDataBase(), dbmsDef.getSchema(), dbmsDef.getDriver());

    boolean isDBOracle = isDBOracle(dbmsDef);

    StringBuilder selLobString = new StringBuilder("SELECT ");
    List<Integer> lobTypes = new ArrayList<>();
    List<String> lobValues = new ArrayList<>();
    List<Integer> lobValuesEncoding = new ArrayList<>();

    StringBuilder buf = new StringBuilder();
    StringBuilder valueBuf = new StringBuilder();
    PSCollection<PSJdbcStatementColumn> values =
        new PSCollection<>(PSJdbcStatementColumn.class);

    buf.append("INSERT INTO ");
    buf.append(fullName);
    buf.append(" (");

    boolean firstTime = true;
    Iterator<PSJdbcColumnData> columns = row.getColumns();
    while (columns.hasNext()) {
      PSJdbcColumnData dataCol = columns.next();
      PSJdbcColumnDef schemaCol = tableSchema.getColumn(dataCol.getName());

      if (schemaCol == null) {
        throw new RuntimeException(
            "Undefined Table.Column: " + tableSchema.getName() + "." + dataCol.getName());
      }
      // For non-Oracle databases ignore sequence columns on insert
      if (schemaCol.isSequence() && !isDBOracle) continue;

      if (firstTime) firstTime = false;
      else {
        buf.append(", ");
        valueBuf.append(", ");
      }
      // add the column to the statement, building values clause as we go
      buf.append(dataCol.getName());

      appendInsertColumnValue(
          dbmsDef,
          fullName,
          isDBOracle,
          schemaCol,
          dataCol,
          valueBuf,
          values,
          selLobString,
          lobTypes,
          lobValues,
          lobValuesEncoding);
    }

    boolean bUseInsertIntoSelectStmt = row.getUseInsertIntoSelectStmt();
    if (bUseInsertIntoSelectStmt) {
      buf.append(getInsertSelectString(dbmsDef, tableSchema, row, valueBuf.toString()));
    } else {
      buf.append(") values (");
      buf.append(valueBuf);
      buf.append(")");
    }

    if (isDBOracle && lobValues.size() > 0) {
      selLobString.setCharAt(selLobString.length() - 1, ' ');
      selLobString.append(" FROM ");
      selLobString.append(fullName);
      selLobString.append(" WHERE ROWID = ? FOR UPDATE");

      return new PSJdbcOracleSqlStatement(
          PSJdbcOracleSqlStatement.ORACLE_INSERT,
          buf.toString(),
          values,
          selLobString.toString(),
          null,
          lobTypes,
          lobValues,
          lobValuesEncoding);
    }
    return new PSJdbcPreparedSqlStatement(buf.toString(), values);
  }

  /**
   * Appends the values-clause fragment for one inserted column: an Oracle sequence {@code
   * NEXTVAL}, an Oracle LOB placeholder (recording the LOB data for the follow-up select), or a
   * {@code ?} parameter marker with the value bound in {@code values}.
   */
  private static void appendInsertColumnValue(
      PSJdbcDbmsDef dbmsDef,
      String fullName,
      boolean isDBOracle,
      PSJdbcColumnDef schemaCol,
      PSJdbcColumnData dataCol,
      StringBuilder valueBuf,
      PSCollection<PSJdbcStatementColumn> values,
      StringBuilder selLobString,
      List<Integer> lobTypes,
      List<String> lobValues,
      List<Integer> lobValuesEncoding) {
    int colType = schemaCol.getType();
    if (schemaCol.isSequence()) {
      appendInsertSequenceValue(valueBuf, schemaCol, fullName);
    } else if ((colType == Types.CLOB || colType == Types.BLOB) && isDBOracle) {
      appendInsertOracleLobValue(
          valueBuf, selLobString, lobTypes, lobValues, lobValuesEncoding, dataCol, colType);
    } else {
      appendInsertParameterValue(dbmsDef, fullName, schemaCol, dataCol, valueBuf, values);
    }
  }

  /**
   * Appends {@code SequenceName.NEXTVAL} for an Oracle sequence column, rejecting a column
   * whose sequence name is missing or blank.
   */
  private static void appendInsertSequenceValue(
      StringBuilder valueBuf, PSJdbcColumnDef schemaCol, String fullName) {
    // sequence columns handled differently in oracle
    // insert statements should have "SequenceName.NextVal" for the
    // value of the column
    String seq = schemaCol.getSequence();
    if (seq == null || seq.trim().length() == 0)
      throw new RuntimeException("Sequence name is invalid for table " + fullName);

    valueBuf.append(seq);
    valueBuf.append(".NEXTVAL");
  }

  /**
   * Records one Oracle LOB column for the follow-up {@code SELECT ... FOR UPDATE} and appends
   * its {@code EMPTY_CLOB()} / {@code EMPTY_BLOB()} placeholder to the values clause.
   */
  private static void appendInsertOracleLobValue(
      StringBuilder valueBuf,
      StringBuilder selLobString,
      List<Integer> lobTypes,
      List<String> lobValues,
      List<Integer> lobValuesEncoding,
      PSJdbcColumnData dataCol,
      int colType) {
    selLobString.append(dataCol.getName());
    selLobString.append(",");
    lobTypes.add(colType);
    lobValues.add(dataCol.getValue());
    lobValuesEncoding.add(dataCol.getEncoding());

    if (colType == Types.CLOB) {
      // for oracle clob data should be inserted using
      // EMPTY_CLOB function
      valueBuf.append("EMPTY_CLOB()");
    } else {
      // for oracle blob data should be inserted using
      // EMPTY_BLOB function
      valueBuf.append("EMPTY_BLOB()");
    }
  }

  /** Appends a {@code ?} marker and binds the column value (or its binary file content). */
  private static void appendInsertParameterValue(
      PSJdbcDbmsDef dbmsDef,
      String fullName,
      PSJdbcColumnDef schemaCol,
      PSJdbcColumnData dataCol,
      StringBuilder valueBuf,
      PSCollection<PSJdbcStatementColumn> values) {
    valueBuf.append("?");
    String value = dataCol.getValue();
    PSJdbcBinaryColumnValue binaryValue =
        resolveInsertBinaryValue(dbmsDef, fullName, schemaCol, value);

    if (binaryValue != null) {
      values.add(
          new PSJdbcStatementColumn(binaryValue, schemaCol.getType(), dataCol.getEncoding()));
    } else {
      values.add(new PSJdbcStatementColumn(value, schemaCol.getType(), dataCol.getEncoding()));
    }
  }

  /**
   * Returns the binary column value for an import-option BLOB hash, or {@code null} when the
   * value is not a BLOB hash or cannot be loaded (the failure is logged, as before).
   */
  private static PSJdbcBinaryColumnValue resolveInsertBinaryValue(
      PSJdbcDbmsDef dbmsDef, String fullName, PSJdbcColumnDef schemaCol, String value) {
    // if it is import option process the value
    if (StringUtils.isNotBlank(value)
        && dbmsDef.getBinaryStorageLocation() != null
        && schemaCol.getType() == Types.BLOB) {
      try {
        return getBinaryValue(dbmsDef, value);
      } catch (Exception e) {

        log.error(PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        System.out.println(
            "Failed to get the binary value for hash " + value + " for table " + fullName);
      }
    }
    return null;
  }

  /**
   * Gets the binary value by loading the file using the hash.
   *
   * @param dbmsDef assumed not <code>null</code>
   * @param hash assumed not <code>null</code>
   * @return String binary data.
   * @throws IOException
   */
  private static PSJdbcBinaryColumnValue getBinaryValue(PSJdbcDbmsDef dbmsDef, String hash)
      throws IOException {

    int count = 1;
    File bucket =
        new File(
            dbmsDef.getBinaryStorageLocation(),
            PSJdbcImportExportHelper.BINARY_DATA_INITIAL_BUCKET);
    do {
      File binaryFile = new File(bucket, hash);
      if (binaryFile.exists()) {
        // Do not wrap this in a try with resources statement
        // the JDBC driver needs the stream open in order to process blob insert/update
        FileInputStream is = new FileInputStream(binaryFile);
        return new PSJdbcBinaryColumnValue(is, binaryFile.length());
      }

      bucket =
          new File(
              dbmsDef.getBinaryStorageLocation(),
              PSJdbcImportExportHelper.BINARY_DATA_BUCKET + "_" + count++);
    } while (bucket.exists());

    System.out.println(
        "Could not locate binary file for "
            + hash
            + " , is the binary data in the "
            + dbmsDef.getBinaryStorageLocation()
            + " folder?");
    return null;
  }

  /**
   * Returns an execution step that will update the specified row in the table. If the table being
   * updated has update keys defined, they will be used, otherwise the primary key will be used (one
   * or the other must have been provided).
   *
   * @param dbmsDef Provides the database/schema information for the table. May not be <code>null
   *     </code>.
   * @param tableSchema The table to insert into. May not be <code>null
   * </code>.
   * @param row The row to insert. May not be <code>null</code>.
   * @return The statement, never <code>null</code>.
   * @throws IllegalArgumentException if dbmsDef or tableSchema is <code>null
   * </code>, or if no keys have been provided.
   */
  public static PSJdbcExecutionStep getUpdateStatement(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema, PSJdbcRowData row) {
    validateStatementArgs(dbmsDef, tableSchema, row);

    List<String> keyCols = tableSchema.getKeyColumns();
    if (keyCols.isEmpty()) {
      throw new IllegalArgumentException(
          "primary or update keys must be defined for update statements");
    }

    String fullName =
        PSSqlHelper.qualifyTableName(
            tableSchema.getName(), dbmsDef.getDataBase(), dbmsDef.getSchema(), dbmsDef.getDriver());

    boolean isDBOracle = isDBOracle(dbmsDef);
    StringBuilder selLobString = new StringBuilder("SELECT ");
    List<Integer> lobTypes = new ArrayList<>();
    List<String> lobValues = new ArrayList<>();
    List<Integer> lobValuesEncoding = new ArrayList<>();
    boolean isDummyUpdate = true;

    StringBuilder buf = new StringBuilder("UPDATE ").append(fullName).append(" SET ");
    PSCollection<PSJdbcStatementColumn> values =
        new PSCollection<>(PSJdbcStatementColumn.class);
    StringBuilder keyBuf = new StringBuilder();
    StringBuilder keyColBuf = new StringBuilder();
    PSCollection<PSJdbcStatementColumn> keyValues =
        new PSCollection<>(PSJdbcStatementColumn.class);

    Iterator<PSJdbcColumnData> columns = row.getColumns();
    while (columns.hasNext()) {
      PSJdbcColumnData dataCol = columns.next();
      String colName = dataCol.getName();
      PSJdbcColumnDef schemaCol = tableSchema.getColumn(colName);
      if (schemaCol == null) {
        throw new RuntimeException(
            "Undefined Table.Column: " + tableSchema.getName() + "." + colName);
      }
      // sequence columns may not have any data
      if (schemaCol.isSequence() && dataCol.getValue() == null) {
        continue;
      }

      boolean isKey = keyCols.stream().anyMatch(colName::equalsIgnoreCase);
      if (isKey) {
        appendUpdateKeyColumn(colName, dataCol, schemaCol, keyBuf, keyColBuf, keyValues);
      } else if (appendUpdateNonKeyColumn(
          colName,
          dataCol,
          schemaCol,
          isDBOracle,
          buf,
          values,
          selLobString,
          lobTypes,
          lobValues,
          lobValuesEncoding)) {
        isDummyUpdate = false;
      }
    }

    return finalizeUpdateStatement(
        fullName,
        isDBOracle,
        isDummyUpdate,
        buf,
        values,
        keyBuf,
        keyColBuf,
        keyValues,
        selLobString,
        lobTypes,
        lobValues,
        lobValuesEncoding);
  }

  private static void validateStatementArgs(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema, PSJdbcRowData row) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");
    if (tableSchema == null) throw new IllegalArgumentException("tableSchema may not be null");
    if (row == null) throw new IllegalArgumentException("row may not be null");
  }

  private static void appendUpdateKeyColumn(
      String colName,
      PSJdbcColumnData dataCol,
      PSJdbcColumnDef schemaCol,
      StringBuilder keyBuf,
      StringBuilder keyColBuf,
      PSCollection<PSJdbcStatementColumn> keyValues) {
    if (keyBuf.length() > 0) {
      keyBuf.append(" AND ");
      keyColBuf.append(",");
    }
    keyColBuf.append(colName).append("=?");
    keyBuf.append(colName).append("=?");
    keyValues.add(new PSJdbcStatementColumn(dataCol.getValue(), schemaCol.getType()));
  }

  private static boolean appendUpdateNonKeyColumn(
      String colName,
      PSJdbcColumnData dataCol,
      PSJdbcColumnDef schemaCol,
      boolean isDBOracle,
      StringBuilder buf,
      PSCollection<PSJdbcStatementColumn> values,
      StringBuilder selLobString,
      List<Integer> lobTypes,
      List<String> lobValues,
      List<Integer> lobValuesEncoding) {
    int colType = schemaCol.getType();
    if (isDBOracle && (colType == Types.CLOB || colType == Types.BLOB)) {
      selLobString.append(colName).append(",");
      lobTypes.add(colType);
      lobValues.add(dataCol.getValue());
      lobValuesEncoding.add(dataCol.getEncoding());
      return false;
    }

    if (!values.isEmpty()) {
      buf.append(", ");
    }
    buf.append(colName).append("=?");
    values.add(
        new PSJdbcStatementColumn(
            dataCol.getValue(), schemaCol.getType(), dataCol.getEncoding()));
    return true;
  }

  private static PSJdbcExecutionStep finalizeUpdateStatement(
      String fullName,
      boolean isDBOracle,
      boolean isDummyUpdate,
      StringBuilder buf,
      PSCollection<PSJdbcStatementColumn> values,
      StringBuilder keyBuf,
      StringBuilder keyColBuf,
      PSCollection<PSJdbcStatementColumn> keyValues,
      StringBuilder selLobString,
      List<Integer> lobTypes,
      List<String> lobValues,
      List<Integer> lobValuesEncoding) {
    if (isDummyUpdate) {
      // this line fails if key contains more than 1 column
      // UPDATE animesh.CCML_VCON SET VCON=? AND DOC_ID=? WHERE VCON=? AND DOC_ID=?
      buf.append(keyColBuf);
      buf.append(" WHERE ");
      buf.append(keyBuf);
      values.addAll(keyValues);
      values.addAll(keyValues);
    } else {
      buf.append(" WHERE ");
      buf.append(keyBuf);
      values.addAll(keyValues);
    }

    if (isDBOracle && !lobValues.isEmpty()) {
      selLobString.setCharAt(selLobString.length() - 1, ' ');
      selLobString.append(" FROM ");
      selLobString.append(fullName);
      selLobString.append(" WHERE ");
      selLobString.append(keyBuf);
      selLobString.append(" FOR UPDATE");

      int stmtType =
          isDummyUpdate
              ? PSJdbcOracleSqlStatement.ORACLE_DUMMY_UPDATE
              : PSJdbcOracleSqlStatement.ORACLE_UPDATE;
      return new PSJdbcOracleSqlStatement(
          stmtType,
          buf.toString(),
          values,
          selLobString.toString(),
          keyValues,
          lobTypes,
          lobValues,
          lobValuesEncoding);
    }
    return new PSJdbcPreparedSqlStatement(buf.toString(), values);
  }

  /**
   * Helper method for figuring if the db is oracle. This code segment is used in multiple locations
   *
   * @param dbmsDef Provides the database/schema information for the table. May not be <code>null
   *     </code>.
   * @return <code>true</code> if the driver is an oracle driver
   */
  private static boolean isDBOracle(PSJdbcDbmsDef dbmsDef) {
    String driver = dbmsDef.getDriver();
    return driver != null && driver.startsWith(PSJdbcUtils.ORACLE_PRIMARY);
  }

  /**
   * Returns an execution step that will delete the specified row from the table. If the table being
   * updated has update keys defined, they will be used, otherwise the primary key will be used (one
   * of the two must be provided).
   *
   * @param dbmsDef Provides the database/schema information for the table. May not be <code>null
   *     </code>.
   * @param tableSchema The table to delete from. May not be <code>null
   * </code>.
   * @param row The row to delete. May not be <code>null</code>.
   * @return The statement, never <code>null</code>.
   * @throws IllegalArgumentException if dbmsDef, tableSchema or row is <code>null</code>, or if no
   *     keys have been provided..
   */
  public static PSJdbcExecutionStep getDeleteStatement(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema, PSJdbcRowData row) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (tableSchema == null) throw new IllegalArgumentException("tableSchema may not be null");

    if (row == null) throw new IllegalArgumentException("row may not be null");

    String fullName =
        PSSqlHelper.qualifyTableName(
            tableSchema.getName(), dbmsDef.getDataBase(), dbmsDef.getSchema(), dbmsDef.getDriver());

    StringBuilder keyBuf = new StringBuilder();
    PSCollection<PSJdbcStatementColumn> keyValues =
        new PSCollection<>(PSJdbcStatementColumn.class);

    keyBuf.append("DELETE FROM ");
    keyBuf.append(fullName);
    keyBuf.append(" WHERE ");

    boolean firstKey = true;
    List<String> keyCols = tableSchema.getKeyColumns();
    if (keyCols.isEmpty())
      throw new IllegalArgumentException(
          "primary or update keys must be defined for delete statements");

    Iterator<PSJdbcColumnData> columns = row.getColumns();
    while (columns.hasNext()) {
      PSJdbcColumnData dataCol = columns.next();
      PSJdbcColumnDef schemaCol = tableSchema.getColumn(dataCol.getName());
      boolean isKey = keyCols.stream().anyMatch(dataCol.getName()::equalsIgnoreCase);

      // skip if not a key value
      if (!isKey) continue;

      // add the column to the statement, building where clause as we go
      if (!firstKey) keyBuf.append(" AND ");
      else firstKey = false;
      keyBuf.append(dataCol.getName());
      keyBuf.append("=?");
      keyValues.add(new PSJdbcStatementColumn(dataCol.getValue(), schemaCol.getType()));
    }

    return new PSJdbcPreparedSqlStatement(keyBuf.toString(), keyValues);
  }

  /**
   * Returns a step which executes the specified query.
   *
   * @param dbmsDef Provides the database/schema information, may not be <code>null</code>.
   * @param sqlQuery The sql query encapsulated by the returned step, this query will be executed
   *     when the returned step is executed, may not be <code>null</code> or empty
   * @return the step which executes the specified query, never <code>null</code>
   * @throws IllegalArgumentException if <code>dbmsDef</code> or <code>sqlQuery</code> is invalid.
   */
  public static PSJdbcResultSetIteratorStep getQueryStatement(
      PSJdbcDbmsDef dbmsDef, String sqlQuery) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (sqlQuery == null || sqlQuery.trim().length() < 0)
      throw new IllegalArgumentException("sqlQuery may not be null or empty");

    return new PSJdbcResultSetIteratorStep(sqlQuery, dbmsDef);
  }

  /**
   * Creates SQL definition for primary key constraint. The constraint will be named using the
   * primary key name (if assigned) or "pk_"+table name, if the name does not exceed the maximum
   * length for a constraint identifier. If the constraint name is too long, the database will
   * assign a unique identifier.
   *
   * @param dbmsDef Used to qualify the primary key name, may not be <code>null</code>.
   * @param tableSchema The table possibly containing the primary key. May not be <code>null</code>.
   * @return The primary key constraint definition, or <code>null</code> if the tableSchema does not
   *     contain one.
   * @throws IllegalArgumentException if dbmsDef, tableSchema is <code>null
   * </code>.
   */
  private static String getPrimaryKeyConstraint(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema) {
    StringBuilder buf = null;

    PSJdbcPrimaryKey pKey = tableSchema.getPrimaryKey();

    if (pKey != null) {
      buf = new StringBuilder();
      String pkName = getQualifiedPkName(tableSchema.getName(), pKey.getName(), dbmsDef);

      // omit constraint name if too long for backend
      if (pkName.length() <= PSSqlHelper.getMaxConstraintNameLength(dbmsDef.getDriver())) {
        buf.append("CONSTRAINT ");
        buf.append(pkName).append(" ");
      }
      buf.append("PRIMARY KEY (");

      Iterator<String> pCols = pKey.getColumnNames();

      boolean isFirst = true;
      while (pCols.hasNext()) {
        if (!isFirst) buf.append(", ");
        else isFirst = false;

        buf.append(pCols.next());
      }
      buf.append(")");
    }
    return buf == null ? null : buf.toString();
  }

  /**
   * Creates sql definition for the foreign key constraints of a table.
   *
   * @param dbmsDef The database server info for the tables. Assumed not <code>null</code>.
   * @param schema The table possibly containing the foreign key. Assumed not <code>null</code>.
   * @return The foreign key definition, or <code>null</code> if the tableSchema does not contain
   *     any.
   */
  public static String getForeignKeyConstraint(PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema schema) {
    return getForeignKeyConstraint(dbmsDef, schema, null);
  }

  /**
   * Creates sql definition for all external tables in a foreign key definition.
   *
   * @param dbmsDef The database server info for the tables. Assumed not <code>null</code>.
   * @param schema The table possibly containing the foreign key. Assumed not <code>null</code>.
   * @param newSchema The new table schema used to qualify renamed foreign key tables, may be <code>
   *     null</code> to use the current table names.
   * @return The foreign key definition, or <code>null</code> if the tableSchema does not contain
   *     any.
   */
  public static String getForeignKeyConstraint(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema schema, PSJdbcTableSchema newSchema) {
    StringBuilder buf = null;

    List<PSJdbcForeignKey> fKeys = schema.getForeignKeys();
    String newTable = newSchema == null ? null : newSchema.getName();
    for (PSJdbcForeignKey fKey : fKeys) {
      if (fKey != null) {
        buf = new StringBuilder();
        appendForeignKeyConstraints(buf, dbmsDef, schema.getName(), newTable, newSchema, fKey);
      }
    }
    return buf == null || buf.length() == 0 ? null : buf.toString();
  }

  /**
   * Appends the foreign key constraint sql definitions for one foreign key object, optionally
   * limited to the table named by the new schema. See {@link #getForeignKeyConstraint(PSJdbcDbmsDef,
   * PSJdbcTableSchema, PSJdbcTableSchema)}.
   */
  private static void appendForeignKeyConstraints(
      StringBuilder buf,
      PSJdbcDbmsDef dbmsDef,
      String schemaName,
      String newTable,
      PSJdbcTableSchema newSchema,
      PSJdbcForeignKey fKey) {
    Iterator<String> tables = fKey.getTables();
    int i = 1;
    while (tables.hasNext()) {
      String tableName = tables.next();
      if (newTable != null && !tableName.equals(newTable)) {
        continue;
      }
      // Default name must qualify with the OWNING table, not only the
      // referenced one: two child tables referencing the same parent
      // otherwise generate the identical constraint name
      // (fk_<parent>_1), which collides schema-wide (e.g. Derby
      // X0Y32) when the second child is processed. Mirrors the
      // owning-table qualification used by the create-table path
      // (getQualifiedFkName).
      String fkName = resolveForeignKeyName(fKey, schemaName, tableName, i);
      if (!matchesNewSchemaPrimaryKey(fKey, tableName, newTable, newSchema)) {
        // removing invalid fk no longer matches table,  must be reset in
        // dependent table definition update
        break;
      }
      if (i++ > 1) {
        buf.append(", ");
      }
      appendForeignKeyConstraintSql(buf, dbmsDef, fkName, fKey.getColumns(tableName));
    }
  }

  /**
   * Returns the foreign key constraint name: the explicit name when set, otherwise a default name
   * qualified with both the owning and referenced table names.
   */
  private static String resolveForeignKeyName(
      PSJdbcForeignKey fKey, String schemaName, String tableName, int tableIndex) {
    if (StringUtils.isBlank(fKey.getName())) {
      return "fk_" + schemaName + "_" + tableName + "_" + tableIndex;
    }
    return fKey.getName();
  }

  /**
   * Returns {@code true} unless a new schema table name is supplied and the foreign key columns no
   * longer match the new schema's primary key columns.
   */
  private static boolean matchesNewSchemaPrimaryKey(
      PSJdbcForeignKey fKey, String tableName, String newTable, PSJdbcTableSchema newSchema) {
    if (newTable == null) {
      return true;
    }
    HashSet<String> fkCols = collectForeignKeyColumns(fKey.getColumns(tableName));
    HashSet<String> pkCols = collectPrimaryKeyColumns(newSchema.getPrimaryKey());
    return pkCols.equals(fkCols);
  }

  private static HashSet<String> collectForeignKeyColumns(Iterator<String[]> cols) {
    HashSet<String> fkCols = new HashSet<>();
    while (cols.hasNext()) {
      fkCols.add(cols.next()[2]);
    }
    return fkCols;
  }

  private static HashSet<String> collectPrimaryKeyColumns(PSJdbcPrimaryKey pk) {
    HashSet<String> pkCols = new HashSet<>();
    Iterator<String> pkIt = pk.getColumnNames();
    while (pkIt.hasNext()) {
      pkCols.add(pkIt.next());
    }
    return pkCols;
  }

  private static void appendForeignKeyConstraintSql(
      StringBuilder buf, PSJdbcDbmsDef dbmsDef, String fkName, Iterator<String[]> cols) {
    while (cols.hasNext()) {
      buf.append(getForeignKeyConstraintInt(dbmsDef, fkName, cols));
    }
  }

  /**
   * Creates foreign key constraint sql definition for a single external table.
   *
   * @param dbmsDef The database server info for the tables. Assumed not <code>null</code>.
   * @param fkName The qualified foreign key constraint name, assumed not <code>null</code>.
   * @param cols Iterator over a list of foreign key columns for a single external table. See {@link
   *     PSJdbcForeignKey#getColumns(String)} for more info.
   * @return The foreign key constraint, never <code>null</code>.
   */
  private static String getForeignKeyConstraintInt(
      PSJdbcDbmsDef dbmsDef, String fkName, Iterator<String[]> cols) {
    // first build list of internal and external columns
    StringBuilder intBuf = new StringBuilder();
    StringBuilder extBuf = new StringBuilder();
    String tableName = null;

    boolean firstTime = true;
    while (cols.hasNext()) {
      String[] fkeyInfo = cols.next();
      if (firstTime) {
        tableName = fkeyInfo[1];
        firstTime = false;
      } else {
        intBuf.append(", ");
        extBuf.append(", ");
      }

      intBuf.append(fkeyInfo[0]);
      extBuf.append(fkeyInfo[2]);
    }

    String driver = dbmsDef.getDriver();
    StringBuilder buf = new StringBuilder();
    // omit constraint name if too long for backend
    if (fkName.length() <= PSSqlHelper.getMaxConstraintNameLength(driver)) {
      buf.append("CONSTRAINT ");
      buf.append(fkName).append(" ");
    }
    buf.append("FOREIGN KEY (");
    buf.append(intBuf);
    buf.append(") REFERENCES ");

    String qualifiedName =
        PSSqlHelper.qualifyTableName(tableName, dbmsDef.getDataBase(), dbmsDef.getSchema(), driver);

    buf.append(qualifiedName);
    buf.append(" (");
    buf.append(extBuf);
    buf.append(")");

    return buf.toString();
  }

  /**
   * Creates unique constraint sql definitions for all unique indexes defined in a table
   *
   * @param dbmsDef The database server info for the tables. Assumed not <code>null</code>.
   * @param tableSchema The table possibly containing the index definitions. Assumed not <code>null
   *     </code>.
   * @return The index definitions, or <code>null</code> if the tableSchema does not contain any.
   */
  private static String getUniqueConstraints(PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema) {

    Iterator<PSJdbcIndex> indexes = tableSchema.getIndexes(PSJdbcIndex.TYPE_UNIQUE);
    StringBuilder buf = null;
    while (indexes.hasNext()) {
      PSJdbcIndex index = indexes.next();
      if (buf == null) buf = new StringBuilder();
      else buf.append(", ");

      buf.append(getUniqueConstraint(dbmsDef, tableSchema, index));
    }

    return buf == null ? null : buf.toString();
  }

  /**
   * Creates unique constraint sql definition for a set of columns.
   *
   * @param dbmsDef The database server info for the tables. Assumed not <code>null</code>.
   * @param tableSchema The table containing the index definition. Assumed not <code>null</code>.
   * @param index The index to create the constraint from, assumed not <code>null</code>.
   * @return The unique constaint definition, never <code>null</code>.
   */
  private static String getUniqueConstraint(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema, PSJdbcIndex index) {
    StringBuilder buf = new StringBuilder();
    String constraintName = getQualifiedIndexName(tableSchema.getName(), index.getName(), dbmsDef);

    buf.append("CONSTRAINT ");
    buf.append(constraintName).append(" ");

    buf.append("UNIQUE (");

    boolean isFirst = true;
    Iterator<String> cols = index.getColumnNames();
    while (cols.hasNext()) {
      if (!isFirst) buf.append(", ");
      else isFirst = false;

      buf.append(cols.next());
    }
    buf.append(")");

    return buf.toString();
  }

  /**
   * Returns a constraint name for this primary key.
   *
   * @param tableName The name of the table, assumed not <code>null</code> or empty.
   * @param pkName The name of the primary key, may be <code>null</code> or empty, in which case a
   *     name is created by prepending "pk_" to the tableName.
   * @param dbmsDef Used to qualify the name, assumed not <code>null</code>.
   * @return The name, never <code>null</code> or empty.
   */
  private static String getQualifiedPkName(String tableName, String pkName, PSJdbcDbmsDef dbmsDef) {
    if (pkName == null || pkName.trim().length() == 0) pkName = "pk_" + tableName;

    return PSSqlHelper.qualifyPrimaryKeyName(
        pkName, dbmsDef.getDataBase(), dbmsDef.getSchema(), dbmsDef.getDriver());
  }

  /**
   * Returns a constraint name for this foreign key.
   *
   * @param tableName The name of the table, assumed not <code>null</code> or empty.
   * @param fkName The name of the foreign key, may be <code>null</code> or empty, in which case a
   *     name is created by prepending "fk_" to the tableName.
   * @return The name, never <code>null</code> or empty.
   */
  private static String getQualifiedFkName(String tableName, String fkName) {
    if (fkName == null || fkName.trim().length() == 0) fkName = "fk_" + tableName;

    return fkName;
  }

  /**
   * Returns a name for the index. The maximum length of returned index name is 17 since DB2 only
   * allows index name upto 18 characters.
   *
   * <p>If <code>indexName</code> is not <code>null</code> and non-empty, then it is returned else
   * an index name is generated by concatenating : "IX_" + tableName[0, 4] + "_" + 2 digit random
   * number + "_" + 2 digit random number + "_" + 2 digit random number
   *
   * @param tableName the name of the table, assumed not <code>null</code> or empty.
   * @param indexName The name of the index, may be <code>null</code> or empty
   * @param dbmsDef Provides the database/schema information for the table. May not be <code>null
   *     </code>.
   * @return the index name , never <code>null</code> or empty.
   */
  private static String getQualifiedIndexName(
      String tableName, String indexName, PSJdbcDbmsDef dbmsDef) {
    StringBuilder buf = new StringBuilder();
    //      if ( isDBOracle(dbmsDef) )
    //      {
    //         buf.append(dbmsDef.getSchema());
    //         buf.append(".");
    //      }

    if (indexName == null
        || indexName.trim().length() == 0
        || indexName.trim().length()
            > PSSqlHelper.getMaxConstraintNameLength(dbmsDef.getDriver())) {
      SecureRandom rand = new SecureRandom();
      buf.append("IX_");
      int len = tableName.trim().length();
      int endIndex = len > 5 ? 4 : len;
      buf.append(tableName.substring(0, endIndex).toUpperCase());
      buf.append("_");
      buf.append(rand.nextInt(99));
      buf.append("_");
      buf.append(rand.nextInt(99));
      buf.append("_");
      buf.append(rand.nextInt(99));
    } else {
      buf.append(indexName);
    }
    return buf.toString();
  }

  /**
   * Generates an alter table statement to add the specified component.
   *
   * @param tableName The fully qualified table name. Assumed not <code>null
   * </code>.
   * @param componentDef The SQL string defining the component. Assumed not <code>null </code>.
   * @return The add column statement, never <code>null</code>.
   */
  private static PSJdbcSqlStatement getAddComponentStatement(
      String tableName, String componentDef) {
    StringBuilder buf = new StringBuilder();

    buf.append("ALTER TABLE ");
    buf.append(tableName);

    buf.append(" ADD ");
    buf.append(componentDef);

    return new PSJdbcSqlStatement(buf.toString());
  }

  private static List<PSJdbcSqlStatement> getAlterColumnRecreateStatements(
      PSJdbcDbmsDef dbmsDef, String tableName, PSJdbcColumnDef column) {

    List<PSJdbcSqlStatement> steps = new ArrayList<>();

    // ALTER TABLE MY_TABLE ADD COLUMN NEW_COLUMN BLOB(2147483647);
    // UPDATE MY_TABLE SET NEW_COLUMN=MY_COLUMN;
    // ALTER TABLE MY_TABLE DROP COLUMN MY_COLUMN;
    // RENAME COLUMN MY_TABLE.NEW_COLUMN TO MY_COLUMN;
    StringBuilder buf = new StringBuilder();
    buf.append("ALTER TABLE ");
    buf.append(tableName);
    buf.append(" ADD COLUMN ");
    buf.append(column.getName() + "_NEW");
    buf.append(" ");
    String coldef = column.getSqlDef(dbmsDef);
    coldef = coldef.replace(column.getName(), "");
    coldef = coldef.replace(" NOT NULL", "");
    buf.append(coldef);
    steps.add(new PSJdbcSqlStatement(buf.toString()));

    StringBuilder buf2 = new StringBuilder();
    buf2.append("UPDATE ");
    buf2.append(tableName);
    buf2.append(" SET ");
    buf2.append(column.getName() + "_NEW=" + column.getName());
    steps.add(new PSJdbcSqlStatement(buf2.toString()));

    StringBuilder buf3 = new StringBuilder();
    buf3.append("ALTER TABLE ");
    buf3.append(tableName);
    buf3.append(" DROP COLUMN ");
    buf3.append(column.getName());
    steps.add(new PSJdbcSqlStatement(buf3.toString()));

    String fromCol = column.getName() + "_NEW";
    String toCol = column.getName();
    steps.add(
        new PSJdbcSqlStatement(
            buildColumnRenameStatement(dbmsDef.getDriver(), tableName, fromCol, toCol)));
    return steps;
  }

  /**
   * Build a driver-correct column rename statement for the recreate-alter path.
   *
   * <p>Derby uses {@code RENAME COLUMN table.old TO new}. H2 requires {@code ALTER TABLE t ALTER
   * COLUMN old RENAME TO new} (#548 / Kilo on PR #1494).
   *
   * @param driver JDBC driver name (e.g. {@code derby}, {@code h2})
   * @param tableName fully qualified table name
   * @param fromColumn current column name
   * @param toColumn new column name
   * @return SQL string, never null
   */
  static String buildColumnRenameStatement(
      String driver, String tableName, String fromColumn, String toColumn) {
    if (PSSqlHelper.isH2(driver)) {
      return "ALTER TABLE " + tableName + " ALTER COLUMN " + fromColumn + " RENAME TO " + toColumn;
    }
    // Derby (and historical recreate path)
    return "RENAME COLUMN " + tableName + "." + fromColumn + " TO " + toColumn;
  }

  /**
   * Generates an alter column statement to alter column defination as defined.
   *
   * @param dbmsDef Table Defination
   * @param tableName The fully qualified table name. Assumed not <code>null
   * </code>.
   * @param column Column that needs to be modified
   * @return The add column statement, never <code>null</code>.
   */
  private static PSJdbcSqlStatement getAlterColumnStatement(
      PSJdbcDbmsDef dbmsDef, String tableName, PSJdbcColumnDef column) {
    return new PSJdbcSqlStatement(buildAlterColumnSql(dbmsDef, tableName, column));
  }

  static String buildAlterColumnSql(
      PSJdbcDbmsDef dbmsDef, String tableName, PSJdbcColumnDef column) {

    StringBuilder buf = new StringBuilder();

    if (PSSqlHelper.isMsSql(dbmsDef.getDriver())) {
      // ALTER TABLE [TABLE_NAME] ALTER COLUMN [COLUMNNAME] nvarchar(500);
      buf.append("ALTER TABLE ");
      buf.append(tableName);
      buf.append(" ALTER COLUMN ");
      buf.append(column.getSqlDef(dbmsDef));
    } else if (PSSqlHelper.isOracle(dbmsDef.getDriver())
        || PSSqlHelper.isMysql(dbmsDef.getDriver())) {
      // ALTER TABLE [TABLE_NAME] MODIFY [COLUMNNAME] VARCHAR2(300);
      buf.append("ALTER TABLE ");
      buf.append(tableName);
      buf.append(" MODIFY ");
      buf.append(column.getSqlDef(dbmsDef));
    } else if (PSSqlHelper.isDerby(dbmsDef.getDriver())
        || PSSqlHelper.isDB2(dbmsDef.getDriver())
        || PSSqlHelper.isH2(dbmsDef.getDriver())) {
      // ALTER TABLE [table] ALTER COLUMN [column] SET DATA TYPE [type];
      // H2 (#548) accepts SET DATA TYPE similarly to Derby
      buf.append("ALTER TABLE ");
      buf.append(tableName);
      buf.append(" ALTER COLUMN ");
      buf.append(column.getName());
      buf.append(" SET DATA TYPE ");
      String coldef = column.getSqlDef(dbmsDef);
      coldef = coldef.replace(column.getName(), "");
      buf.append(coldef);
    } else if (PSSqlHelper.isPostgres(dbmsDef.getDriver())) {
      return buildPostgresAlterColumnSql(dbmsDef, tableName, column);
    }
    return buf.toString();
  }

  private static String buildPostgresAlterColumnSql(
      PSJdbcDbmsDef dbmsDef, String tableName, PSJdbcColumnDef column) {
    // ALTER TABLE [table] ALTER COLUMN [column] TYPE [type] (without NULL/NOT NULL)
    String coldef = column.getSqlDef(dbmsDef);
    String prefix = column.getName();
    if (coldef.regionMatches(true, 0, prefix, 0, prefix.length())) {
      coldef = coldef.substring(prefix.length()).trim();
    }
    String upper = coldef.toUpperCase(java.util.Locale.ROOT);
    if (upper.endsWith(" NOT NULL")) {
      coldef = coldef.substring(0, coldef.length() - " NOT NULL".length()).trim();
    } else if (upper.endsWith(" NULL")) {
      coldef = coldef.substring(0, coldef.length() - " NULL".length()).trim();
    }
    return "ALTER TABLE " + tableName + " ALTER COLUMN " + column.getName() + " TYPE " + coldef;
  }

  /**
   * Generates an alter table statement to drop the specified component.
   *
   * @param tableName The fully qualified table name. Assumed not <code>null
   * </code>.
   * @param columnName The column to drop. Assumed not <code>null </code>.
   * @return The add column statement, never <code>null</code>.
   */
  private static PSJdbcSqlStatement getDropComponentStatement(String tableName, String columnName) {
    StringBuilder buf = new StringBuilder();

    buf.append("ALTER TABLE ");
    buf.append(tableName);

    buf.append(" DROP COLUMN ");
    buf.append(columnName);

    return new PSJdbcSqlStatement(buf.toString());
  }

  /**
   * Returns an execution block that contains one or more steps for dropping non-unique indexes for
   * the specified table. This block contains one step for each non-unique index to be deleted. If
   * no index is to be deleted, then the execution block does not contain any step.
   *
   * @param dbmsDef provides the database/schema information for the table, may not be <code>null
   *     </code>.
   * @param tableSchema schema of the table for which non-unique indexes are to be deleted, may not
   *     be <code>null</code>.
   * @return the execution block containing a step for each non-unique index to be deleted, never
   *     <code>null</code>.
   * @throws IllegalArgumentException if <code>dbmsDef</code> or <code>tableSchema</code> is <code>
   *     null</code> or if any index which is to be deleted does not have a non-<code>null</code>
   *     and non-empty name
   */
  public static PSJdbcExecutionStep getDropIndexStatements(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (tableSchema == null) throw new IllegalArgumentException("tableSchema may not be null");

    PSJdbcExecutionBlock block = new PSJdbcExecutionBlock();
    Iterator<PSJdbcIndex> it =
        tableSchema.getIndexes(PSJdbcIndex.TYPE_UNIQUE | PSJdbcIndex.TYPE_NON_UNIQUE);
    while (it.hasNext()) {
      PSJdbcIndex index = it.next();
      if (index.getAction() == PSJdbcTableComponent.ACTION_DELETE) {
        String indexName = index.getName();
        if (indexName == null || indexName.trim().length() == 0)
          throw new IllegalArgumentException(
              "Index must have a valid " + "name for creating DROP INDEX statement");

        String dropSql =
            PSSqlHelper.getDropIndexStatement(
                dbmsDef.getDriver(),
                tableSchema.getName(),
                dbmsDef.getDataBase(),
                dbmsDef.getSchema(),
                indexName);

        block.addStep(new PSJdbcSqlStatement(dropSql));
      }
    }
    return block;
  }

  /**
   * Returns an execution block that contains one or more steps for creating non-unique indexes for
   * the specified table. This block contains one step for each non-unique index to be created. If
   * no index is to be created, then the execution block does not contain any step.
   *
   * @param dbmsDef provides the database/schema information for the table, may not be <code>null
   *     </code>.
   * @param tableSchema schema of the table for which non-unique indexes are to be created, may not
   *     be <code>null</code>.
   * @return the execution block containing a step for each non-unique index to be created, never
   *     <code>null</code>.
   * @throws IllegalArgumentException if <code>dbmsDef</code> or <code>tableSchema</code> is <code>
   *     null</code>
   */
  public static PSJdbcExecutionStep getCreateIndexStatements(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (tableSchema == null) throw new IllegalArgumentException("tableSchema may not be null");

    PSJdbcExecutionBlock block = new PSJdbcExecutionBlock();
    Iterator<PSJdbcIndex> it = tableSchema.getIndexes(PSJdbcIndex.TYPE_NON_UNIQUE);
    while (it.hasNext()) {
      PSJdbcIndex index = it.next();
      if (index.getAction() == PSJdbcTableComponent.ACTION_CREATE) {
        PSJdbcExecutionStep step = getCreateIndexStatement(dbmsDef, tableSchema, index);
        step.setStopOnError(false);
        block.addStep(step);
      }
    }
    return block;
  }

  /**
   * Returns an execution step for creating a non-unique index for the specified table.
   *
   * @param dbmsDef provides the database/schema information for the table, may not be <code>null
   *     </code>.
   * @param tableSchema schema of the table for which non-unique indexes are to be created, may not
   *     be <code>null</code>.
   * @param index the non-unique index to be created, may not be <code>null</code>, should be of
   *     type <code>PSJdbcIndex.TYPE_NON_UNIQUE</code> and its action should be <code>
   *     PSJdbcTableComponent.ACTION_CREATE</code>
   * @return the execution step for creating the specified non-unique index, never <code>null</code>
   *     .
   * @throws IllegalArgumentException if <code>dbmsDef</code> or <code>tableSchema</code> or <code>
   *     index</code> is <code>null</code> or <code>index</code> is not of type <code>
   *     PSJdbcIndex.TYPE_NON_UNIQUE)</code> or its action is not equal <code>
   *     PSJdbcTableComponent.ACTION_CREATE</code>
   */
  public static PSJdbcExecutionStep getCreateIndexStatement(
      PSJdbcDbmsDef dbmsDef, PSJdbcTableSchema tableSchema, PSJdbcIndex index) {
    if (dbmsDef == null) throw new IllegalArgumentException("dbmsDef may not be null");

    if (tableSchema == null) throw new IllegalArgumentException("tableSchema may not be null");

    if (index == null) throw new IllegalArgumentException("index may not be null");

    if (!index.isOfType(PSJdbcIndex.TYPE_NON_UNIQUE))
      throw new IllegalArgumentException("Invalid index type: " + index.getType());

    if (index.getAction() != PSJdbcTableComponent.ACTION_CREATE)
      throw new IllegalArgumentException("Invalid index action: " + index.getAction());

    String fullTableName =
        PSSqlHelper.qualifyTableName(
            tableSchema.getName(), dbmsDef.getDataBase(), dbmsDef.getSchema(), dbmsDef.getDriver());

    String constraintName = getQualifiedIndexName(tableSchema.getName(), index.getName(), dbmsDef);

    StringBuilder buf = new StringBuilder();
    buf.append("CREATE INDEX ");
    buf.append(constraintName);
    buf.append(" ON ");
    buf.append(fullTableName);
    buf.append(" (");

    boolean isFirst = true;
    Iterator<String> cols = index.getColumnNames();
    while (cols.hasNext()) {
      if (!isFirst) buf.append(", ");
      else isFirst = false;

      buf.append(cols.next());
    }
    buf.append(")");
    return new PSJdbcSqlStatement(buf.toString());
  }
}
