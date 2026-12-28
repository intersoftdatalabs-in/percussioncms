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
package com.percussion.tablefactory;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.utils.jdbc.PSJdbcUtils;
import java.lang.reflect.Field;
import java.sql.Types;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Behavioral unit tests for {@link PSJdbcStatementFactory#getUpdateStatement}, {@link
 * PSJdbcStatementFactory#getInsertStatement} (plain, Oracle sequence/LOB, and insert-into-select
 * paths), and {@link PSJdbcStatementFactory#getAlterTableStatement}.
 *
 * <p>The insert and alter tests pin the exact SQL produced before the #9310 complexity refactor
 * extracted helpers from {@code getInsertStatement} and {@code getAlterTableStatement}; they must
 * pass unchanged after the extraction.
 */
@Tag("UnitTest")
public class PSJdbcStatementFactoryStatementTest {

  private final List<PSJdbcTableSchema> registeredTables = new ArrayList<>();

  @AfterEach
  void cleanupSchemaCollection() {
    PSJdbcTableSchemaCollection coll = PSJdbcTableFactory.getTableSchemaCollection();
    for (PSJdbcTableSchema schema : registeredTables) {
      if (schema != null) {
        coll.remove(schema);
      }
    }
    registeredTables.clear();
  }

  private static PSJdbcDbmsDef createDbmsDef(String driver, String backend) throws Exception {
    Properties props = new Properties();
    props.setProperty(PSJdbcDbmsDef.DB_DRIVER_NAME_PROPERTY, driver);
    props.setProperty(PSJdbcDbmsDef.DB_DRIVER_CLASS_NAME_PROPERTY, "org.h2.Driver");
    props.setProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY, "localhost");
    props.setProperty(PSJdbcDbmsDef.DB_BACKEND_PROPERTY, backend);
    return new PSJdbcDbmsDef(props);
  }

  private static PSJdbcTableSchema createTableSchema(
      String tableName, List<PSJdbcColumnDef> cols, List<String> pkCols, List<String> ukCols)
      throws Exception {
    PSJdbcTableSchema schema = new PSJdbcTableSchema(tableName, cols.iterator());
    if (pkCols != null && !pkCols.isEmpty()) {
      schema.setPrimaryKey(
          new PSJdbcPrimaryKey(pkCols.iterator(), PSJdbcTableComponent.ACTION_CREATE));
    }
    if (ukCols != null && !ukCols.isEmpty()) {
      schema.setUpdateKey(new PSJdbcUpdateKey(ukCols.iterator()));
    }
    return schema;
  }

  private static PSJdbcColumnDef colDef(
      PSJdbcDataTypeMap map, String name, int jdbcType, String size, boolean isSequence)
      throws Exception {
    PSJdbcColumnDef col =
        new PSJdbcColumnDef(
            map, name, PSJdbcTableComponent.ACTION_CREATE, jdbcType, size, false, null);
    if (isSequence) {
      org.w3c.dom.Document doc = com.percussion.xml.PSXmlDocumentBuilder.createXmlDocument();
      org.w3c.dom.Element el = col.toXml(doc);
      com.percussion.xml.PSXmlDocumentBuilder.addElement(doc, el, "sequence", "SEQ_" + name);
      return new PSJdbcColumnDef(map, el);
    }
    return col;
  }

  /** Column def with an explicit action and {@code allowsNull=true} (hence a {@code NULL} suffix). */
  private static PSJdbcColumnDef alterColDef(
      PSJdbcDataTypeMap map, String name, int action, int jdbcType, String size) throws Exception {
    return new PSJdbcColumnDef(map, name, action, jdbcType, size, true, null);
  }

  /** SQL text of each step in an execution block, in execution order. */
  private static List<String> stepSqls(PSJdbcExecutionStep step) throws Exception {
    Field stepsField = PSJdbcExecutionBlock.class.getDeclaredField("m_steps");
    stepsField.setAccessible(true);
    List<String> sqls = new ArrayList<>();
    for (Object stepObj : (List<?>) stepsField.get(step)) {
      sqls.add(((PSJdbcSqlStatement) stepObj).m_statement);
    }
    return sqls;
  }

  /** Reads a (possibly superclass) field by name, for assertions on private statement state. */
  private static Object fieldValue(Object target, String fieldName) throws Exception {
    Class<?> type = target.getClass();
    while (type != null) {
      try {
        Field field = type.getDeclaredField(fieldName);
        field.setAccessible(true);
        return field.get(target);
      } catch (NoSuchFieldException e) {
        type = type.getSuperclass();
      }
    }
    throw new NoSuchFieldException(fieldName);
  }

  @Test
  void getUpdateStatementRejectsNullAndMissingKeysAndUndefinedColumns() throws Exception {
    PSJdbcDbmsDef dbmsDef = createDbmsDef(PSJdbcUtils.H2_DRIVER, PSJdbcUtils.H2);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap(PSJdbcUtils.H2, PSJdbcUtils.H2_DRIVER, null);
    PSJdbcTableSchema noKeySchema =
        createTableSchema(
            "NO_KEY_TBL",
            List.of(colDef(map, "ID", Types.INTEGER, null, false)),
            null,
            null);
    PSJdbcRowData row =
        new PSJdbcRowData(
            List.of(new PSJdbcColumnData("ID", "1")).iterator(), PSJdbcRowData.ACTION_UPDATE);

    assertThrows(
        IllegalArgumentException.class,
        () -> PSJdbcStatementFactory.getUpdateStatement(null, noKeySchema, row));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSJdbcStatementFactory.getUpdateStatement(dbmsDef, null, row));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSJdbcStatementFactory.getUpdateStatement(dbmsDef, noKeySchema, null));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSJdbcStatementFactory.getUpdateStatement(dbmsDef, noKeySchema, row));

    PSJdbcTableSchema keyedSchema =
        createTableSchema(
            "KEYED_TBL",
            List.of(colDef(map, "ID", Types.INTEGER, null, false)),
            List.of("ID"),
            null);
    PSJdbcRowData badColRow =
        new PSJdbcRowData(
            List.of(new PSJdbcColumnData("MISSING_COL", "1")).iterator(),
            PSJdbcRowData.ACTION_UPDATE);
    assertThrows(
        RuntimeException.class,
        () -> PSJdbcStatementFactory.getUpdateStatement(dbmsDef, keyedSchema, badColRow));
  }

  @Test
  void getUpdateStatementBuildsStandardMultiColumnAndCompositeKeySql() throws Exception {
    PSJdbcDbmsDef dbmsDef = createDbmsDef(PSJdbcUtils.H2_DRIVER, PSJdbcUtils.H2);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap(PSJdbcUtils.H2, PSJdbcUtils.H2_DRIVER, null);
    PSJdbcTableSchema schema =
        createTableSchema(
            "WIDGETS",
            List.of(
                colDef(map, "PK1", Types.INTEGER, null, false),
                colDef(map, "PK2", Types.INTEGER, null, false),
                colDef(map, "NAME", Types.VARCHAR, "50", false),
                colDef(map, "QTY", Types.INTEGER, null, false),
                colDef(map, "SEQ_NO", Types.INTEGER, null, true)),
            List.of("PK1", "PK2"),
            null);

    PSJdbcRowData row =
        new PSJdbcRowData(
            List.of(
                    new PSJdbcColumnData("PK1", "10"),
                    new PSJdbcColumnData("NAME", "Gear"),
                    new PSJdbcColumnData("SEQ_NO", null),
                    new PSJdbcColumnData("QTY", "5"),
                    new PSJdbcColumnData("PK2", "20"))
                .iterator(),
            PSJdbcRowData.ACTION_UPDATE);

    PSJdbcExecutionStep step = PSJdbcStatementFactory.getUpdateStatement(dbmsDef, schema, row);
    PSJdbcPreparedSqlStatement stmt = assertInstanceOf(PSJdbcPreparedSqlStatement.class, step);

    assertEquals(
        "UPDATE WIDGETS SET NAME=?, QTY=? WHERE PK1=? AND PK2=?", stmt.m_statement);
    assertEquals(4, stmt.m_values.size());
    assertEquals("Gear", stmt.m_values.get(0).getValue());
    assertEquals("5", stmt.m_values.get(1).getValue());
    assertEquals("10", stmt.m_values.get(2).getValue());
    assertEquals("20", stmt.m_values.get(3).getValue());
  }

  @Test
  void getUpdateStatementBuildsDummyUpdateWhenOnlyKeyColumnsPresent() throws Exception {
    PSJdbcDbmsDef dbmsDef = createDbmsDef(PSJdbcUtils.H2_DRIVER, PSJdbcUtils.H2);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap(PSJdbcUtils.H2, PSJdbcUtils.H2_DRIVER, null);
    PSJdbcTableSchema schema =
        createTableSchema(
            "LINK_TBL",
            List.of(
                colDef(map, "K1", Types.INTEGER, null, false),
                colDef(map, "K2", Types.INTEGER, null, false)),
            List.of("K1", "K2"),
            null);

    PSJdbcRowData row =
        new PSJdbcRowData(
            List.of(new PSJdbcColumnData("K1", "1"), new PSJdbcColumnData("K2", "2")).iterator(),
            PSJdbcRowData.ACTION_UPDATE);

    PSJdbcExecutionStep step = PSJdbcStatementFactory.getUpdateStatement(dbmsDef, schema, row);
    PSJdbcPreparedSqlStatement stmt = assertInstanceOf(PSJdbcPreparedSqlStatement.class, step);

    assertEquals("UPDATE LINK_TBL SET K1=?,K2=? WHERE K1=? AND K2=?", stmt.m_statement);
    assertEquals(4, stmt.m_values.size());
    assertEquals("1", stmt.m_values.get(0).getValue());
    assertEquals("2", stmt.m_values.get(1).getValue());
    assertEquals("1", stmt.m_values.get(2).getValue());
    assertEquals("2", stmt.m_values.get(3).getValue());
  }

  @Test
  void getUpdateStatementBuildsOracleLobStatement() throws Exception {
    PSJdbcDbmsDef dbmsDef =
        createDbmsDef(PSJdbcUtils.ORACLE_DRIVER, PSJdbcUtils.ORACLE);
    PSJdbcDataTypeMap map =
        new PSJdbcDataTypeMap("ORACLE", "oracle:thin", null);
    PSJdbcTableSchema schema =
        createTableSchema(
            "DOC_TBL",
            List.of(
                colDef(map, "ID", Types.INTEGER, null, false),
                colDef(map, "BODY", Types.CLOB, null, false),
                colDef(map, "TITLE", Types.VARCHAR, "100", false)),
            List.of("ID"),
            null);

    PSJdbcRowData row =
        new PSJdbcRowData(
            List.of(
                    new PSJdbcColumnData("ID", "42"),
                    new PSJdbcColumnData("TITLE", "Hello"),
                    new PSJdbcColumnData("BODY", "LongText"))
                .iterator(),
            PSJdbcRowData.ACTION_UPDATE);

    PSJdbcExecutionStep step = PSJdbcStatementFactory.getUpdateStatement(dbmsDef, schema, row);
    PSJdbcOracleSqlStatement stmt = assertInstanceOf(PSJdbcOracleSqlStatement.class, step);

    assertEquals("UPDATE DOC_TBL SET TITLE=? WHERE ID=?", stmt.m_statement);
    assertEquals(2, stmt.m_values.size());
    assertEquals("Hello", stmt.m_values.get(0).getValue());
    assertEquals("42", stmt.m_values.get(1).getValue());
  }

  @Test
  void getInsertStatementWithInsertSelectUsesPrimaryKeyThenFallsBackToUpdateKey()
      throws Exception {
    PSJdbcDbmsDef dbmsDef = createDbmsDef(PSJdbcUtils.H2_DRIVER, PSJdbcUtils.H2);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap(PSJdbcUtils.H2, PSJdbcUtils.H2_DRIVER, null);

    PSJdbcTableSchema parentSchema =
        createTableSchema(
            "PARENT_TBL",
            List.of(
                colDef(map, "PARENT_ID", Types.INTEGER, null, true),
                colDef(map, "CODE", Types.VARCHAR, "20", false)),
            List.of("PARENT_ID"),
            List.of("CODE"));
    PSJdbcTableFactory.getTableSchemaCollection().add(parentSchema);
    registeredTables.add(parentSchema);

    PSJdbcTableSchema childSchema =
        createTableSchema(
            "CHILD_TBL",
            List.of(
                colDef(map, "CHILD_ID", Types.INTEGER, null, false),
                colDef(map, "PARENT_REF", Types.INTEGER, null, false)),
            List.of("CHILD_ID"),
            null);
    List<PSJdbcForeignKey> fkeys = new ArrayList<>();
    fkeys.add(
        new PSJdbcForeignKey(
            "PARENT_REF", "PARENT_TBL", "PARENT_ID", PSJdbcTableComponent.ACTION_CREATE));
    childSchema.setForeignKeys(fkeys, false);

    // Case 1: Parent PK column missing from parentRowData -> falls back to updateKey
    PSJdbcRowData parentMissingPk =
        new PSJdbcRowData(
            List.of(new PSJdbcColumnData("CODE", "'ABC'")).iterator(),
            PSJdbcRowData.ACTION_INSERT);
    parentMissingPk.setTableName("PARENT_TBL");

    PSJdbcRowData childRow = new PSJdbcRowData("CHILD_TBL", parentMissingPk);
    childRow.addColumn(new PSJdbcColumnData("CHILD_ID", "1"));
    childRow.setUseInsertIntoSelectStmt(true);

    PSJdbcPreparedSqlStatement ukStmt =
        PSJdbcStatementFactory.getInsertStatement(dbmsDef, childSchema, childRow);
    assertEquals(
        "INSERT INTO CHILD_TBL (CHILD_ID,PARENT_REF ) SELECT ?, ,PARENT_TBL.PARENT_ID FROM PARENT_TBL WHERE PARENT_TBL.CODE = 'ABC'",
        ukStmt.m_statement);

    // Case 2: Parent PK column has null value (present in row, so PK branch succeeds)
    PSJdbcRowData parentNullPk =
        new PSJdbcRowData(
            List.of(new PSJdbcColumnData("PARENT_ID", null)).iterator(),
            PSJdbcRowData.ACTION_INSERT);
    parentNullPk.setTableName("PARENT_TBL");
    PSJdbcRowData childRowPk = new PSJdbcRowData("CHILD_TBL", parentNullPk);
    childRowPk.addColumn(new PSJdbcColumnData("CHILD_ID", "1"));
    childRowPk.setUseInsertIntoSelectStmt(true);

    PSJdbcPreparedSqlStatement pkStmt =
        PSJdbcStatementFactory.getInsertStatement(dbmsDef, childSchema, childRowPk);
    assertEquals(
        "INSERT INTO CHILD_TBL (CHILD_ID,PARENT_REF ) SELECT ?, ,PARENT_TBL.PARENT_ID FROM PARENT_TBL WHERE PARENT_TBL.PARENT_ID = null",
        pkStmt.m_statement);

    // Case 3: Parent column already has non-null value -> no ref cols, returns empty suffix
    PSJdbcRowData parentWithPk =
        new PSJdbcRowData(
            List.of(
                    new PSJdbcColumnData("PARENT_ID", "99"),
                    new PSJdbcColumnData("CODE", "'ABC'"))
                .iterator(),
            PSJdbcRowData.ACTION_INSERT);
    parentWithPk.setTableName("PARENT_TBL");
    PSJdbcRowData childRowNoRef = new PSJdbcRowData("CHILD_TBL", parentWithPk);
    childRowNoRef.addColumn(new PSJdbcColumnData("CHILD_ID", "1"));
    childRowNoRef.setUseInsertIntoSelectStmt(true);
    PSJdbcPreparedSqlStatement noRefStmt =
        PSJdbcStatementFactory.getInsertStatement(dbmsDef, childSchema, childRowNoRef);
    assertTrue(noRefStmt.m_statement.endsWith("(CHILD_ID"));
  }

  @Test
  void getForeignKeyConstraintReturnsNullWithoutNonNullForeignKeys() throws Exception {
    PSJdbcDbmsDef dbmsDef = createDbmsDef(PSJdbcUtils.H2_DRIVER, PSJdbcUtils.H2);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap(PSJdbcUtils.H2, PSJdbcUtils.H2_DRIVER, null);
    PSJdbcTableSchema schema =
        createTableSchema(
            "CHILD_TBL",
            List.of(colDef(map, "CHILD_ID", Types.INTEGER, null, false)),
            null,
            null);

    assertNull(PSJdbcStatementFactory.getForeignKeyConstraint(dbmsDef, schema));

    schema.getForeignKeys().add(null);
    assertNull(PSJdbcStatementFactory.getForeignKeyConstraint(dbmsDef, schema));
  }

  @Test
  void getForeignKeyConstraintBuildsNamedDefaultAndCompositeConstraintSql() throws Exception {
    PSJdbcDbmsDef dbmsDef = createDbmsDef(PSJdbcUtils.H2_DRIVER, PSJdbcUtils.H2);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap(PSJdbcUtils.H2, PSJdbcUtils.H2_DRIVER, null);

    PSJdbcTableSchema unnamedSchema =
        createTableSchema(
            "ITEM",
            List.of(
                colDef(map, "SKU", Types.VARCHAR, "20", false),
                colDef(map, "PARENT_ID", Types.INTEGER, null, false)),
            null,
            null);
    unnamedSchema.setForeignKeys(
        List.of(
            new PSJdbcForeignKey(
                "SKU", "PARENT", "PARENT_ID", PSJdbcTableComponent.ACTION_CREATE)),
        false);

    // Default name fk_ITEM_PARENT_1 fits H2's 18-char constraint name limit.
    assertEquals(
        "CONSTRAINT fk_ITEM_PARENT_1 FOREIGN KEY (SKU) REFERENCES PARENT (PARENT_ID)",
        PSJdbcStatementFactory.getForeignKeyConstraint(dbmsDef, unnamedSchema));

    PSJdbcTableSchema namedSchema =
        createTableSchema(
            "ITEM",
            List.of(colDef(map, "SKU", Types.VARCHAR, "20", false)),
            null,
            null);
    List<String[]> namedCols = new ArrayList<>();
    namedCols.add(new String[] {"SKU", "PARENT", "PARENT_ID"});
    namedSchema.setForeignKeys(
        List.of(
            new PSJdbcForeignKey(
                "FK_ITEM_PARENT", namedCols.iterator(), PSJdbcTableComponent.ACTION_CREATE)),
        false);

    assertEquals(
        "CONSTRAINT FK_ITEM_PARENT FOREIGN KEY (SKU) REFERENCES PARENT (PARENT_ID)",
        PSJdbcStatementFactory.getForeignKeyConstraint(dbmsDef, namedSchema));

    PSJdbcTableSchema compositeSchema =
        createTableSchema(
            "ITEM",
            List.of(
                colDef(map, "SKU_A", Types.VARCHAR, "20", false),
                colDef(map, "SKU_B", Types.VARCHAR, "20", false)),
            null,
            null);
    List<String[]> compositeCols = new ArrayList<>();
    compositeCols.add(new String[] {"SKU_A", "PARENT", "PARENT_A"});
    compositeCols.add(new String[] {"SKU_B", "PARENT", "PARENT_B"});
    compositeSchema.setForeignKeys(
        List.of(
            new PSJdbcForeignKey(
                "FK_ITEM_COMPOSITE",
                compositeCols.iterator(),
                PSJdbcTableComponent.ACTION_CREATE)),
        false);

    assertEquals(
        "CONSTRAINT FK_ITEM_COMPOSITE FOREIGN KEY (SKU_A, SKU_B) REFERENCES PARENT (PARENT_A, PARENT_B)",
        PSJdbcStatementFactory.getForeignKeyConstraint(dbmsDef, compositeSchema));
  }

  @Test
  void getForeignKeyConstraintSeparatesMultipleReferencedTablesWithComma() throws Exception {
    PSJdbcDbmsDef dbmsDef = createDbmsDef(PSJdbcUtils.H2_DRIVER, PSJdbcUtils.H2);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap(PSJdbcUtils.H2, PSJdbcUtils.H2_DRIVER, null);
    PSJdbcTableSchema schema =
        createTableSchema(
            "ITEM",
            List.of(
                colDef(map, "REF_A", Types.INTEGER, null, false),
                colDef(map, "REF_B", Types.INTEGER, null, false)),
            null,
            null);
    List<String[]> fkCols = new ArrayList<>();
    fkCols.add(new String[] {"REF_A", "PARENT_A", "ID_A"});
    fkCols.add(new String[] {"REF_B", "PARENT_B", "ID_B"});
    schema.setForeignKeys(
        List.of(
            new PSJdbcForeignKey(
                "FK_MULTI", fkCols.iterator(), PSJdbcTableComponent.ACTION_CREATE)),
        false);

    String sql = PSJdbcStatementFactory.getForeignKeyConstraint(dbmsDef, schema);
    String defA = "CONSTRAINT FK_MULTI FOREIGN KEY (REF_A) REFERENCES PARENT_A (ID_A)";
    String defB = "CONSTRAINT FK_MULTI FOREIGN KEY (REF_B) REFERENCES PARENT_B (ID_B)";
    assertTrue(
        sql.equals(defA + ", " + defB) || sql.equals(defB + ", " + defA),
        "unexpected foreign key sql: " + sql);
  }

  @Test
  void getForeignKeyConstraintOmitsConstraintNameLongerThanBackendLimit() throws Exception {
    PSJdbcDbmsDef dbmsDef = createDbmsDef(PSJdbcUtils.H2_DRIVER, PSJdbcUtils.H2);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap(PSJdbcUtils.H2, PSJdbcUtils.H2_DRIVER, null);
    PSJdbcTableSchema schema =
        createTableSchema(
            "CHILD_TABLE",
            List.of(colDef(map, "PARENT_REF", Types.INTEGER, null, false)),
            null,
            null);
    schema.setForeignKeys(
        List.of(
            new PSJdbcForeignKey(
                "PARENT_REF", "PARENT_TABLE", "PARENT_ID", PSJdbcTableComponent.ACTION_CREATE)),
        false);

    // Default name fk_CHILD_TABLE_PARENT_TABLE_1 exceeds H2's 18-char limit.
    assertEquals(
        "FOREIGN KEY (PARENT_REF) REFERENCES PARENT_TABLE (PARENT_ID)",
        PSJdbcStatementFactory.getForeignKeyConstraint(dbmsDef, schema));
  }

  @Test
  void getForeignKeyConstraintFiltersByNewSchemaTableAndPrimaryKey() throws Exception {
    PSJdbcDbmsDef dbmsDef = createDbmsDef(PSJdbcUtils.DERBY_DRIVER, PSJdbcUtils.DERBY);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap(PSJdbcUtils.H2, PSJdbcUtils.H2_DRIVER, null);
    PSJdbcTableSchema oldSchema =
        createTableSchema(
            "CHILD_TBL",
            List.of(
                colDef(map, "CHILD_ID", Types.INTEGER, null, false),
                colDef(map, "PARENT_REF", Types.INTEGER, null, false)),
            null,
            null);
    oldSchema.setForeignKeys(
        List.of(
            new PSJdbcForeignKey(
                "PARENT_REF", "PARENT_TBL", "PARENT_ID", PSJdbcTableComponent.ACTION_CREATE)),
        false);

    PSJdbcTableSchema matchingNewSchema =
        createTableSchema(
            "PARENT_TBL",
            List.of(colDef(map, "PARENT_ID", Types.INTEGER, null, false)),
            List.of("PARENT_ID"),
            null);
    assertEquals(
        "CONSTRAINT fk_CHILD_TBL_PARENT_TBL_1 FOREIGN KEY (PARENT_REF) REFERENCES PARENT_TBL (PARENT_ID)",
        PSJdbcStatementFactory.getForeignKeyConstraint(dbmsDef, oldSchema, matchingNewSchema));

    PSJdbcTableSchema renamedNewSchema =
        createTableSchema(
            "OTHER_TBL",
            List.of(colDef(map, "PARENT_ID", Types.INTEGER, null, false)),
            List.of("PARENT_ID"),
            null);
    assertNull(
        PSJdbcStatementFactory.getForeignKeyConstraint(dbmsDef, oldSchema, renamedNewSchema));

    PSJdbcTableSchema mismatchedKeyNewSchema =
        createTableSchema(
            "PARENT_TBL",
            List.of(colDef(map, "OTHER_ID", Types.INTEGER, null, false)),
            List.of("OTHER_ID"),
            null);
    assertNull(
        PSJdbcStatementFactory.getForeignKeyConstraint(
            dbmsDef, oldSchema, mismatchedKeyNewSchema));
  }

  @Test
  void getInsertStatementSkipsSequenceColumnsOnNonOracle() throws Exception {
    PSJdbcDbmsDef dbmsDef = createDbmsDef(PSJdbcUtils.H2_DRIVER, PSJdbcUtils.H2);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap(PSJdbcUtils.H2, PSJdbcUtils.H2_DRIVER, null);
    PSJdbcTableSchema schema =
        createTableSchema(
            "SEQ_TBL",
            List.of(
                colDef(map, "SEQ_NO", Types.INTEGER, null, true),
                colDef(map, "NAME", Types.VARCHAR, "50", false),
                colDef(map, "QTY", Types.INTEGER, null, false)),
            null,
            null);
    PSJdbcRowData row =
        new PSJdbcRowData(
            List.of(
                    new PSJdbcColumnData("SEQ_NO", "9"),
                    new PSJdbcColumnData("NAME", "Gear"),
                    new PSJdbcColumnData("QTY", "5"))
                .iterator(),
            PSJdbcRowData.ACTION_INSERT);

    PSJdbcPreparedSqlStatement stmt = PSJdbcStatementFactory.getInsertStatement(dbmsDef, schema, row);

    assertEquals(PSJdbcPreparedSqlStatement.class, stmt.getClass());
    assertEquals("INSERT INTO SEQ_TBL (NAME, QTY) values (?, ?)", stmt.m_statement);
    assertEquals(2, stmt.m_values.size());
    assertEquals("Gear", stmt.m_values.get(0).getValue());
    assertEquals("5", stmt.m_values.get(1).getValue());
  }

  @Test
  void getInsertStatementRejectsNullArgsUndefinedColumnAndBlankSequenceName() throws Exception {
    PSJdbcDbmsDef dbmsDef = createDbmsDef(PSJdbcUtils.H2_DRIVER, PSJdbcUtils.H2);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap(PSJdbcUtils.H2, PSJdbcUtils.H2_DRIVER, null);
    PSJdbcTableSchema schema =
        createTableSchema(
            "SEQ_TBL",
            List.of(colDef(map, "NAME", Types.VARCHAR, "50", false)),
            null,
            null);
    PSJdbcRowData row =
        new PSJdbcRowData(
            List.of(new PSJdbcColumnData("NAME", "Gear")).iterator(),
            PSJdbcRowData.ACTION_INSERT);

    assertThrows(
        IllegalArgumentException.class,
        () -> PSJdbcStatementFactory.getInsertStatement(null, schema, row));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSJdbcStatementFactory.getInsertStatement(dbmsDef, null, row));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSJdbcStatementFactory.getInsertStatement(dbmsDef, schema, null));

    PSJdbcRowData badColRow =
        new PSJdbcRowData(
            List.of(new PSJdbcColumnData("MISSING_COL", "1")).iterator(),
            PSJdbcRowData.ACTION_INSERT);
    assertThrows(
        RuntimeException.class,
        () -> PSJdbcStatementFactory.getInsertStatement(dbmsDef, schema, badColRow));

    // Oracle sequence column whose sequence name is blank must be rejected.
    PSJdbcDbmsDef oracleDef = createDbmsDef(PSJdbcUtils.ORACLE_DRIVER, PSJdbcUtils.ORACLE);
    PSJdbcDataTypeMap oracleMap = new PSJdbcDataTypeMap("ORACLE", "oracle:thin", null);
    PSJdbcColumnDef blankSeqCol =
        new PSJdbcColumnDef(
            oracleMap, "BADSEQ", PSJdbcTableComponent.ACTION_CREATE, Types.INTEGER, null, true, null);
    var doc = com.percussion.xml.PSXmlDocumentBuilder.createXmlDocument();
    var el = blankSeqCol.toXml(doc);
    com.percussion.xml.PSXmlDocumentBuilder.addElement(doc, el, "sequence", "  ");
    blankSeqCol = new PSJdbcColumnDef(oracleMap, el);
    assertTrue(blankSeqCol.isSequence());
    PSJdbcTableSchema oracleSchema =
        new PSJdbcTableSchema("DOC_TBL", List.of(blankSeqCol).iterator());
    PSJdbcRowData seqRow =
        new PSJdbcRowData(
            List.of(new PSJdbcColumnData("BADSEQ", "1")).iterator(),
            PSJdbcRowData.ACTION_INSERT);
    RuntimeException ex =
        assertThrows(
            RuntimeException.class,
            () -> PSJdbcStatementFactory.getInsertStatement(oracleDef, oracleSchema, seqRow));
    assertTrue(ex.getMessage().contains("Sequence name is invalid for table DOC_TBL"), ex.getMessage());
  }

  @Test
  void getInsertStatementBuildsOracleSequenceAndLobStatement() throws Exception {
    PSJdbcDbmsDef dbmsDef = createDbmsDef(PSJdbcUtils.ORACLE_DRIVER, PSJdbcUtils.ORACLE);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap("ORACLE", "oracle:thin", null);
    PSJdbcTableSchema schema =
        createTableSchema(
            "DOC_TBL",
            List.of(
                colDef(map, "SEQ_NO", Types.INTEGER, null, true),
                colDef(map, "BODY", Types.CLOB, null, false),
                colDef(map, "PHOTO", Types.BLOB, null, false),
                colDef(map, "TITLE", Types.VARCHAR, "100", false)),
            null,
            null);
    PSJdbcRowData row =
        new PSJdbcRowData(
            List.of(
                    new PSJdbcColumnData("SEQ_NO", "1"),
                    new PSJdbcColumnData("BODY", "LongText"),
                    new PSJdbcColumnData("PHOTO", "blobbytes"),
                    new PSJdbcColumnData("TITLE", "Hello"))
                .iterator(),
            PSJdbcRowData.ACTION_INSERT);

    PSJdbcPreparedSqlStatement stmt = PSJdbcStatementFactory.getInsertStatement(dbmsDef, schema, row);

    PSJdbcOracleSqlStatement oracleStmt = assertInstanceOf(PSJdbcOracleSqlStatement.class, stmt);
    assertEquals(
        "INSERT INTO DOC_TBL (SEQ_NO, BODY, PHOTO, TITLE) values (SEQ_SEQ_NO.NEXTVAL, EMPTY_CLOB(), EMPTY_BLOB(), ?)",
        oracleStmt.m_statement);
    assertEquals(1, oracleStmt.m_values.size());
    assertEquals("Hello", oracleStmt.m_values.get(0).getValue());
    assertEquals(List.of(Types.CLOB, Types.BLOB), fieldValue(oracleStmt, "m_lobTypes"));
    assertEquals(List.of("LongText", "blobbytes"), fieldValue(oracleStmt, "m_lobValues"));
    assertEquals(
        "SELECT BODY,PHOTO  FROM DOC_TBL WHERE ROWID = ? FOR UPDATE",
        fieldValue(oracleStmt, "m_selLobString"));
  }

  @Test
  void getAlterTableStatementRejectsNullArgsAndInvalidColumnAction() throws Exception {
    PSJdbcDbmsDef dbmsDef = createDbmsDef(PSJdbcUtils.H2_DRIVER, PSJdbcUtils.H2);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap(PSJdbcUtils.H2, PSJdbcUtils.H2_DRIVER, null);
    PSJdbcTableSchema schema =
        new PSJdbcTableSchema(
            "ITEM_TBL",
            List.of(
                    alterColDef(
                        map, "ID", PSJdbcTableComponent.ACTION_NONE, Types.INTEGER, null))
                .iterator());

    assertThrows(
        IllegalArgumentException.class,
        () -> PSJdbcStatementFactory.getAlterTableStatement(null, schema));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSJdbcStatementFactory.getAlterTableStatement(dbmsDef, null));

    // A CREATE column with a default value cannot be altered in place.
    PSJdbcTableSchema badSchema =
        new PSJdbcTableSchema(
            "ITEM_TBL",
            List.of(
                    new PSJdbcColumnDef(
                        map,
                        "BAD_COL",
                        PSJdbcTableComponent.ACTION_CREATE,
                        Types.VARCHAR,
                        "10",
                        false,
                        "D"))
                .iterator());
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> PSJdbcStatementFactory.getAlterTableStatement(dbmsDef, badSchema));
    assertTrue(ex.getMessage().contains("invalid alter action on column BAD_COL"), ex.getMessage());
  }

  @Test
  void getAlterTableStatementBuildsStepsInOrderOnH2() throws Exception {
    PSJdbcDbmsDef dbmsDef = createDbmsDef(PSJdbcUtils.H2_DRIVER, PSJdbcUtils.H2);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap(PSJdbcUtils.H2, PSJdbcUtils.H2_DRIVER, null);
    PSJdbcTableSchema schema =
        new PSJdbcTableSchema(
            "ITEM_TBL",
            List.of(
                    alterColDef(
                        map, "ID", PSJdbcTableComponent.ACTION_NONE, Types.INTEGER, null),
                    alterColDef(
                        map, "NEW_COL", PSJdbcTableComponent.ACTION_CREATE, Types.VARCHAR, "20"),
                    alterColDef(
                        map, "OLD_COL", PSJdbcTableComponent.ACTION_DELETE, Types.VARCHAR, "20"),
                    alterColDef(
                        map, "REPL_COL", PSJdbcTableComponent.ACTION_REPLACE, Types.VARCHAR, "30"),
                    alterColDef(
                        map, "PARENT_REF", PSJdbcTableComponent.ACTION_NONE, Types.INTEGER, null))
                .iterator());
    schema.setPrimaryKey(
        new PSJdbcPrimaryKey(List.of("ID").iterator(), PSJdbcTableComponent.ACTION_CREATE));
    List<String[]> fkCols = new ArrayList<>();
    fkCols.add(new String[] {"PARENT_REF", "PARENT_TBL", "PARENT_ID"});
    schema.setForeignKeys(
        List.of(
            new PSJdbcForeignKey(
                "FK_ITEM_PARENT", fkCols.iterator(), PSJdbcTableComponent.ACTION_CREATE)),
        false);
    schema.setIndex(
        new PSJdbcIndex(
            "UQ_OLD", List.of("OLD_COL").iterator(), PSJdbcTableComponent.ACTION_DELETE));
    schema.setIndex(
        new PSJdbcIndex(
            "UQ_NEW", List.of("NEW_COL").iterator(), PSJdbcTableComponent.ACTION_CREATE));

    List<String> sqls =
        stepSqls(PSJdbcStatementFactory.getAlterTableStatement(dbmsDef, schema));

    // Order pinned: drop unique -> column add/drop/recreate -> PK add -> FK add.
    // Note: no "UQ_NEW" create step appears. The drop pass exhausts the shared unique-index
    // iterator, so the later create pass (same iterator) sees nothing; the #9310 refactor
    // preserves this existing behavior exactly rather than re-reading the indexes.
    assertEquals(
        List.of(
            "DROP INDEX UQ_OLD",
            "ALTER TABLE ITEM_TBL ADD NEW_COL VARCHAR(20) NULL",
            "ALTER TABLE ITEM_TBL DROP COLUMN OLD_COL",
            "ALTER TABLE ITEM_TBL ADD COLUMN REPL_COL_NEW  VARCHAR(30) NULL",
            "UPDATE ITEM_TBL SET REPL_COL_NEW=REPL_COL",
            "ALTER TABLE ITEM_TBL DROP COLUMN REPL_COL",
            "ALTER TABLE ITEM_TBL ALTER COLUMN REPL_COL_NEW RENAME TO REPL_COL",
            "ALTER TABLE ITEM_TBL ADD CONSTRAINT pk_ITEM_TBL PRIMARY KEY (ID)",
            "ALTER TABLE ITEM_TBL ADD CONSTRAINT FK_ITEM_PARENT_1 FOREIGN KEY (PARENT_REF) REFERENCES PARENT_TBL (PARENT_ID)"),
        sqls);
  }

  @Test
  void getAlterTableStatementDropsPrimaryKeyAndForeignKeyConstraints() throws Exception {
    PSJdbcDbmsDef dbmsDef = createDbmsDef(PSJdbcUtils.H2_DRIVER, PSJdbcUtils.H2);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap(PSJdbcUtils.H2, PSJdbcUtils.H2_DRIVER, null);
    PSJdbcTableSchema schema =
        new PSJdbcTableSchema(
            "ITEM_TBL",
            List.of(
                    alterColDef(
                        map, "ID", PSJdbcTableComponent.ACTION_NONE, Types.INTEGER, null),
                    alterColDef(
                        map, "PARENT_REF", PSJdbcTableComponent.ACTION_NONE, Types.INTEGER, null))
                .iterator());
    schema.setPrimaryKey(
        new PSJdbcPrimaryKey(List.of("ID").iterator(), PSJdbcTableComponent.ACTION_DELETE));
    List<String[]> fkCols = new ArrayList<>();
    fkCols.add(new String[] {"PARENT_REF", "PARENT_TBL", "PARENT_ID"});
    schema.setForeignKeys(
        List.of(
            new PSJdbcForeignKey(
                "FK_DROP_ME", fkCols.iterator(), PSJdbcTableComponent.ACTION_DELETE)),
        false);

    // The unnamed primary key contributes an empty constraint name (trailing space pinned).
    assertEquals(
        List.of(
            "ALTER TABLE ITEM_TBL DROP CONSTRAINT ",
            "ALTER TABLE ITEM_TBL DROP CONSTRAINT FK_DROP_ME"),
        stepSqls(PSJdbcStatementFactory.getAlterTableStatement(dbmsDef, schema)));
  }

  @Test
  void getAlterTableStatementUsesSingleStepAlterForPostgresReplaceColumn() throws Exception {
    Properties props = new Properties();
    props.setProperty(PSJdbcDbmsDef.PWD_ENCRYPTED_PROPERTY, "N");
    props.setProperty(PSJdbcDbmsDef.DB_DRIVER_NAME_PROPERTY, "postgresql");
    props.setProperty(PSJdbcDbmsDef.DB_DRIVER_CLASS_NAME_PROPERTY, "org.postgresql.Driver");
    props.setProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY, "//localhost:5432/percdb");
    props.setProperty(PSJdbcDbmsDef.DB_NAME_PROPERTY, "percdb");
    props.setProperty(PSJdbcDbmsDef.UID_PROPERTY, "percuser");
    props.setProperty(PSJdbcDbmsDef.PWD_PROPERTY, "test");
    props.setProperty(PSJdbcDbmsDef.DB_BACKEND_PROPERTY, "POSTGRES");
    PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
    PSJdbcDataTypeMap map = new PSJdbcDataTypeMap("MYSQL", "mysql", null);
    PSJdbcTableSchema schema =
        new PSJdbcTableSchema(
            "CT_MY_TYPE",
            List.of(
                    new PSJdbcColumnDef(
                        map,
                        "BODY_TEXT",
                        PSJdbcTableComponent.ACTION_REPLACE,
                        Types.VARCHAR,
                        "255",
                        false,
                        null))
                .iterator());

    List<String> sqls =
        stepSqls(PSJdbcStatementFactory.getAlterTableStatement(dbmsDef, schema));

    // Non-Derby/H2 replace goes through the single alter-column statement, not the
    // four-step recreate sequence used on H2 above.
    assertEquals(1, sqls.size());
    assertTrue(
        sqls.get(0).startsWith("ALTER TABLE CT_MY_TYPE ALTER COLUMN BODY_TEXT TYPE "), sqls.get(0));
    assertFalse(sqls.get(0).toUpperCase().contains("NOT NULL"), sqls.get(0));
  }
}
