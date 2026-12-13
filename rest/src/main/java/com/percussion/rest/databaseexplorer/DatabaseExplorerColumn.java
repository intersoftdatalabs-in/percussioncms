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

package com.percussion.rest.databaseexplorer;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Column of a table or view in an allow-listed Database Explorer datasource, from JDBC
 * {@code DatabaseMetaData#getColumns} plus {@code getPrimaryKeys}. Names are path-safe
 * catalog identifiers — never SQL fragments.
 */
@XmlRootElement(name = "DatabaseExplorerColumn")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Database Explorer table column (name, SQL type, size, nullable, PK flag)")
public class DatabaseExplorerColumn {

  private String name;
  private String typeName;
  private Integer columnSize;
  private Boolean nullable;
  private Boolean primaryKey;

  public DatabaseExplorerColumn() {}

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  /** Database-native type name from {@code TYPE_NAME} (e.g. {@code VARCHAR}). */
  public String getTypeName() {
    return typeName;
  }

  public void setTypeName(String typeName) {
    this.typeName = typeName;
  }

  /** Column size from {@code COLUMN_SIZE}; omitted when the driver reports none. */
  public Integer getColumnSize() {
    return columnSize;
  }

  public void setColumnSize(Integer columnSize) {
    this.columnSize = columnSize;
  }

  /** Whether the column accepts {@code NULL}. */
  public Boolean getNullable() {
    return nullable;
  }

  public void setNullable(Boolean nullable) {
    this.nullable = nullable;
  }

  /** Whether the column is part of the primary key. */
  public Boolean getPrimaryKey() {
    return primaryKey;
  }

  public void setPrimaryKey(Boolean primaryKey) {
    this.primaryKey = primaryKey;
  }
}
