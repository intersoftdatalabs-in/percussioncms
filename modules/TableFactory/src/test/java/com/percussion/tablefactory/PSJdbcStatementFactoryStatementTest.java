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
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.utils.jdbc.PSJdbcUtils;
import java.sql.Types;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Behavioral unit tests for {@link PSJdbcStatementFactory#getUpdateStatement} and {@link
 * PSJdbcStatementFactory#getInsertStatement} (insert-into-select path).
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
}
