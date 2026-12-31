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
 * File-wide rollback preview (#9702): every catalog key in the requested key's source file that
 * would change if that file were restored from the selected backup snapshot.
 *
 * <p>Rollback restores the entire source file, so sibling keys changed since the snapshot revert
 * too. This envelope lets operators preview those affected keys (secret-masked) and confirm
 * before any write happens. {@code backupId} is the resolved managed backup file name (the latest
 * backup when {@code null}/blank was requested); {@code changedCount} mirrors {@code rows.size()}
 * and {@code siblingChangedCount} counts the rows other than the requested key. Rows are in
 * catalog-definition order. Computing the diff never modifies a backing file.
 */
@XmlRootElement(name = "ConfigurationCatalogRollbackDiff")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "File-wide configuration rollback diff preview (secrets masked)")
public class ConfigurationCatalogRollbackDiff {

  private String key;
  private String sourceFile;
  private String backupId;
  private String timestamp;
  private Integer changedCount;
  private Integer siblingChangedCount;
  private List<ConfigurationCatalogRollbackDiffRow> rows;

  public ConfigurationCatalogRollbackDiff() {}

  public ConfigurationCatalogRollbackDiff(
      String key,
      String sourceFile,
      String backupId,
      String timestamp,
      List<ConfigurationCatalogRollbackDiffRow> rows) {
    this.key = key;
    this.sourceFile = sourceFile;
    this.backupId = backupId;
    this.timestamp = timestamp;
    this.rows = rows;
    int changed = rows == null ? 0 : rows.size();
    this.changedCount = changed;
    this.siblingChangedCount =
        rows == null
            ? 0
            : (int) rows.stream().filter(r -> r == null || !keyEquals(key, r.getKey())).count();
  }

  private static boolean keyEquals(String a, String b) {
    return a == null ? b == null : a.equals(b);
  }

  @Schema(description = "Requested catalog key whose source file the snapshot would restore")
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

  @Schema(
      description =
          "Resolved managed backup file name (e.g. server.properties.bak.20260101000000000); pass"
              + " as the backupId rollback parameter to restore this snapshot")
  public String getBackupId() {
    return backupId;
  }

  public void setBackupId(String backupId) {
    this.backupId = backupId;
  }

  @Schema(description = "ISO-8601 instant the backup snapshot was taken")
  public String getTimestamp() {
    return timestamp;
  }

  public void setTimestamp(String timestamp) {
    this.timestamp = timestamp;
  }

  @Schema(description = "Number of catalog keys in the file whose value would change")
  public Integer getChangedCount() {
    return changedCount;
  }

  public void setChangedCount(Integer changedCount) {
    this.changedCount = changedCount;
  }

  @Schema(description = "Changed keys other than the requested key (siblings that would also revert)")
  public Integer getSiblingChangedCount() {
    return siblingChangedCount;
  }

  public void setSiblingChangedCount(Integer siblingChangedCount) {
    this.siblingChangedCount = siblingChangedCount;
  }

  public List<ConfigurationCatalogRollbackDiffRow> getRows() {
    return rows;
  }

  public void setRows(List<ConfigurationCatalogRollbackDiffRow> rows) {
    this.rows = rows;
  }
}
