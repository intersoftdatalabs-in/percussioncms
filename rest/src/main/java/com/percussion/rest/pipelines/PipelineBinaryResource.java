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

package com.percussion.rest.pipelines;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Native IR write for Slice D: persist a binary resource (content type + portable-safe local
 * fixture path). No live internet fetch.
 */
@XmlRootElement(name = "PipelineBinaryResource")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Native pipeline binary resource (local fixture path only)")
public class PipelineBinaryResource {

  static final int MAX_PATH_CHARS = 255;

  static final int MAX_CONTENT_TYPE_CHARS = 128;

  /** Portable-safe relative path or bundled fixture token. */
  @Schema(
      description = "Bundled fixture token or portable-safe relative path (no URLs)",
      maxLength = MAX_PATH_CHARS,
      requiredMode = Schema.RequiredMode.REQUIRED)
  private String path;

  /** Content-Type returned on retrieve. */
  @Schema(description = "MIME type returned on retrieve", maxLength = MAX_CONTENT_TYPE_CHARS)
  private String contentType;

  /** Optional SQL BLOB binding table (BIN-02); all four sql* fields must be set together. */
  @Schema(description = "SQL table carrying the BLOB column (BIN-02)", maxLength = 128)
  private String sqlTable;

  /** Optional SQL BLOB column streamed on retrieve (BIN-02). */
  @Schema(description = "BLOB column streamed on retrieve (BIN-02)", maxLength = 128)
  private String sqlBlobColumn;

  /** Optional SQL key column matched against the request parameter (BIN-02). */
  @Schema(description = "Key column matched against the request parameter (BIN-02)", maxLength = 128)
  private String sqlKeyColumn;

  /** Optional execute-request parameter name carrying the SQL key value (BIN-02). */
  @Schema(description = "Request parameter carrying the SQL key value (BIN-02)", maxLength = 128)
  private String sqlKeyParam;

  /** Optional Content-Disposition type on retrieve (BIN-03): attachment or inline. */
  @Schema(description = "Content-Disposition type: attachment or inline (BIN-03)", maxLength = 32)
  private String contentDisposition;

  /** Optional download filename on retrieve (BIN-03); defaults to the fixture basename. */
  @Schema(description = "Download filename (BIN-03)", maxLength = 255)
  private String filename;

  public String getPath() {
    return path;
  }

  public void setPath(String path) {
    this.path = path;
  }

  public String getContentType() {
    return contentType;
  }

  public void setContentType(String contentType) {
    this.contentType = contentType;
  }

  public String getSqlTable() {
    return sqlTable;
  }

  public void setSqlTable(String sqlTable) {
    this.sqlTable = sqlTable;
  }

  public String getSqlBlobColumn() {
    return sqlBlobColumn;
  }

  public void setSqlBlobColumn(String sqlBlobColumn) {
    this.sqlBlobColumn = sqlBlobColumn;
  }

  public String getSqlKeyColumn() {
    return sqlKeyColumn;
  }

  public void setSqlKeyColumn(String sqlKeyColumn) {
    this.sqlKeyColumn = sqlKeyColumn;
  }

  public String getSqlKeyParam() {
    return sqlKeyParam;
  }

  public void setSqlKeyParam(String sqlKeyParam) {
    this.sqlKeyParam = sqlKeyParam;
  }

  public String getContentDisposition() {
    return contentDisposition;
  }

  public void setContentDisposition(String contentDisposition) {
    this.contentDisposition = contentDisposition;
  }

  public String getFilename() {
    return filename;
  }

  public void setFilename(String filename) {
    this.filename = filename;
  }

  /** True when the complete SQL BLOB binding (BIN-02) is present. */
  public boolean hasSqlBinding() {
    return isNotBlank(sqlTable)
        && isNotBlank(sqlBlobColumn)
        && isNotBlank(sqlKeyColumn)
        && isNotBlank(sqlKeyParam);
  }

  private static boolean isNotBlank(String value) {
    return value != null && !value.isBlank();
  }

  /**
   * Fail-fast REST-layer checks before the adaptor path guard. Does not replace
   * scheme/traversal validation.
   */
  public void requireWriteFields() {
    boolean anySql = isNotBlank(sqlTable) || isNotBlank(sqlBlobColumn)
        || isNotBlank(sqlKeyColumn) || isNotBlank(sqlKeyParam);
    if (anySql && !hasSqlBinding()) {
      throw new IllegalArgumentException(
          "Binary SQL binding requires table, blob column, key column, and key param");
    }
    if ((path == null || path.isBlank()) && !hasSqlBinding()) {
      throw new IllegalArgumentException("Binary resource path is required");
    }
    if (path != null && path.length() > MAX_PATH_CHARS) {
      throw new IllegalArgumentException("Binary resource path exceeds length limit");
    }
    if (contentType != null && contentType.length() > MAX_CONTENT_TYPE_CHARS) {
      throw new IllegalArgumentException("Binary resource content type exceeds length limit");
    }
    if (contentDisposition != null && contentDisposition.length() > 32) {
      throw new IllegalArgumentException("Binary content disposition exceeds length limit");
    }
    if (filename != null && filename.length() > 255) {
      throw new IllegalArgumentException("Binary filename exceeds length limit");
    }
  }
}
