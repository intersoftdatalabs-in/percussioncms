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

package com.percussion.rest.configcatalog;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;

/**
 * Backup-versus-backup comparison (#9796): every catalog key in the requested key's source file
 * whose raw value differs between two managed backup snapshots ({@code fromBackupId} versus
 * {@code toBackupId}).
 *
 * <p>Unlike the rollback preview, which diffs a snapshot against the <em>live</em> file, this
 * envelope diffs two historical snapshots against each other — neither value is the live value.
 * {@code changedCount} mirrors {@code rows.size()}; rows are in catalog-definition order and
 * secret values are always masked. Comparing a snapshot against itself yields zero rows.
 * Computing the comparison never modifies a backing file.
 */
@XmlRootElement(name = "ConfigurationCatalogBackupCompare")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Backup snapshot comparison (secrets masked)")
public class ConfigurationCatalogBackupCompare {

  private String key;
  private String sourceFile;
  private String fromBackupId;
  private String toBackupId;
  private String fromTimestamp;
  private String toTimestamp;
  private Integer changedCount;
  private List<ConfigurationCatalogBackupCompareRow> rows;

  public ConfigurationCatalogBackupCompare() {}

  public ConfigurationCatalogBackupCompare(
      String key,
      String sourceFile,
      String fromBackupId,
      String toBackupId,
      String fromTimestamp,
      String toTimestamp,
      List<ConfigurationCatalogBackupCompareRow> rows) {
    this.key = key;
    this.sourceFile = sourceFile;
    this.fromBackupId = fromBackupId;
    this.toBackupId = toBackupId;
    this.fromTimestamp = fromTimestamp;
    this.toTimestamp = toTimestamp;
    this.rows = rows;
    this.changedCount = rows == null ? 0 : rows.size();
  }

  @Schema(description = "Requested catalog key whose source file the snapshots belong to")
  public String getKey() {
    return key;
  }

  public void setKey(String key) {
    this.key = key;
  }

  public String getSourceFile() {
    return sourceFile;
  }

  public void setSourceFile(String sourceFile) {
    this.sourceFile = sourceFile;
  }

  @Schema(description = "Managed backup file name of the 'from' snapshot")
  public String getFromBackupId() {
    return fromBackupId;
  }

  public void setFromBackupId(String fromBackupId) {
    this.fromBackupId = fromBackupId;
  }

  @Schema(description = "Managed backup file name of the 'to' snapshot")
  public String getToBackupId() {
    return toBackupId;
  }

  public void setToBackupId(String toBackupId) {
    this.toBackupId = toBackupId;
  }

  @Schema(description = "ISO-8601 instant the 'from' snapshot was taken")
  public String getFromTimestamp() {
    return fromTimestamp;
  }

  public void setFromTimestamp(String fromTimestamp) {
    this.fromTimestamp = fromTimestamp;
  }

  @Schema(description = "ISO-8601 instant the 'to' snapshot was taken")
  public String getToTimestamp() {
    return toTimestamp;
  }

  public void setToTimestamp(String toTimestamp) {
    this.toTimestamp = toTimestamp;
  }

  @Schema(description = "Number of catalog keys in the file whose value differs between the snapshots")
  public Integer getChangedCount() {
    return changedCount;
  }

  public void setChangedCount(Integer changedCount) {
    this.changedCount = changedCount;
  }

  public List<ConfigurationCatalogBackupCompareRow> getRows() {
    return rows;
  }

  public void setRows(List<ConfigurationCatalogBackupCompareRow> rows) {
    this.rows = rows;
  }
}
