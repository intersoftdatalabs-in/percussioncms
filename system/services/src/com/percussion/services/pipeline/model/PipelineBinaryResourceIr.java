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

import java.util.Objects;
import org.apache.commons.lang3.StringUtils;

/**
 * Native IR binary resource (Slice D, parent #1690 BIN-02/BIN-03): portable-safe local fixture
 * path + content type, with optional SQL BLOB column binding and Content-Disposition control. No
 * live internet fetch.
 */
public class PipelineBinaryResourceIr {

  public static final String DEFAULT_CONTENT_TYPE = "application/octet-stream";

  public static final String DISPOSITION_ATTACHMENT = "attachment";

  public static final String DISPOSITION_INLINE = "inline";

  private String path;
  private String contentType;
  /** Optional SQL BLOB binding (BIN-02): table carrying the blob column. */
  private String sqlTable;

  /** Optional SQL BLOB binding (BIN-02): BLOB/binary column to stream. */
  private String sqlBlobColumn;

  /** Optional SQL BLOB binding (BIN-02): key column matched against the request parameter. */
  private String sqlKeyColumn;

  /** Optional SQL BLOB binding (BIN-02): execute-request param name carrying the key value. */
  private String sqlKeyParam;

  /** Optional Content-Disposition type (BIN-03): {@code attachment} or {@code inline}. */
  private String contentDisposition;

  /** Optional download filename (BIN-03); defaults to the fixture path basename. */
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

  /** True when a complete SQL BLOB binding (BIN-02) is configured. */
  public boolean hasSqlBinding() {
    return StringUtils.isNotBlank(sqlTable)
        && StringUtils.isNotBlank(sqlBlobColumn)
        && StringUtils.isNotBlank(sqlKeyColumn)
        && StringUtils.isNotBlank(sqlKeyParam);
  }

  /** True when any byte source (fixture path or SQL BLOB binding) is configured. */
  public boolean isPresent() {
    return StringUtils.isNotBlank(path) || hasSqlBinding();
  }

  /** Normalized Content-Disposition type, or {@code null} when unconfigured (no header). */
  public String resolvedContentDisposition() {
    if (StringUtils.isBlank(contentDisposition)) {
      return null;
    }
    return contentDisposition.trim().toLowerCase(java.util.Locale.ROOT);
  }

  /**
   * Download filename (BIN-03): explicit {@code filename} wins, then the fixture path basename
   * (portable {@code /} segments only), else {@code null}.
   */
  public String resolvedFilename() {
    if (StringUtils.isNotBlank(filename)) {
      return filename.trim();
    }
    if (StringUtils.isNotBlank(path)) {
      String trimmed = path.trim();
      int slash = trimmed.lastIndexOf('/');
      String base = slash >= 0 ? trimmed.substring(slash + 1) : trimmed;
      return base.isBlank() ? null : base;
    }
    return null;
  }

  /** Content type for retrieve; default {@link #DEFAULT_CONTENT_TYPE}. */
  public String resolvedContentType() {
    if (StringUtils.isBlank(contentType)) {
      return DEFAULT_CONTENT_TYPE;
    }
    return contentType.trim();
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof PipelineBinaryResourceIr that)) {
      return false;
    }
    return Objects.equals(path, that.path)
        && Objects.equals(contentType, that.contentType)
        && Objects.equals(sqlTable, that.sqlTable)
        && Objects.equals(sqlBlobColumn, that.sqlBlobColumn)
        && Objects.equals(sqlKeyColumn, that.sqlKeyColumn)
        && Objects.equals(sqlKeyParam, that.sqlKeyParam)
        && Objects.equals(contentDisposition, that.contentDisposition)
        && Objects.equals(filename, that.filename);
  }

  @Override
  public int hashCode() {
    return Objects.hash(
        path,
        contentType,
        sqlTable,
        sqlBlobColumn,
        sqlKeyColumn,
        sqlKeyParam,
        contentDisposition,
        filename);
  }
}
