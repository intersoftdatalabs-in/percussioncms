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
 * Redacted export of one managed backup snapshot (#9796): every writable catalog key in the
 * requested key's source file, valued as stored in that snapshot, secret-masked exactly like the
 * live catalog export ({@code GET /configcatalog/export}).
 *
 * <p>The envelope reuses the {@link ConfigurationCatalogExport} schema version and entry shape so
 * existing export consumers (including the {@code .properties} formatter) can render it unchanged,
 * and adds the snapshot identity ({@code backupId} / {@code timestamp}) the redacted body alone
 * cannot carry. {@code entry.currentValue} is the snapshot value — {@code ********} (or null when
 * unset) for secrets, never raw — and {@code secretConfigured} / {@code modifiedFromDefault} are
 * evaluated against the snapshot, not the live file. Exporting a snapshot writes nothing.
 */
@XmlRootElement(name = "ConfigurationCatalogBackupExport")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Redacted backup snapshot export (secrets always masked)")
public class ConfigurationCatalogBackupExport {

  private String schemaVersion;
  private String exportedAt;
  private String key;
  private String sourceFile;
  private String backupId;
  private String timestamp;
  private List<ConfigurationCatalogEntry> entries;

  public ConfigurationCatalogBackupExport() {}

  public ConfigurationCatalogBackupExport(
      String schemaVersion,
      String exportedAt,
      String key,
      String sourceFile,
      String backupId,
      String timestamp,
      List<ConfigurationCatalogEntry> entries) {
    this.schemaVersion = schemaVersion;
    this.exportedAt = exportedAt;
    this.key = key;
    this.sourceFile = sourceFile;
    this.backupId = backupId;
    this.timestamp = timestamp;
    this.entries = entries;
  }

  public String getSchemaVersion() {
    return schemaVersion;
  }

  public void setSchemaVersion(String schemaVersion) {
    this.schemaVersion = schemaVersion;
  }

  @Schema(description = "ISO-8601 instant this redacted snapshot export was produced")
  public String getExportedAt() {
    return exportedAt;
  }

  public void setExportedAt(String exportedAt) {
    this.exportedAt = exportedAt;
  }

  @Schema(description = "Requested catalog key whose source file the snapshot belongs to")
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

  @Schema(description = "Managed backup file name of the exported snapshot")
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

  public List<ConfigurationCatalogEntry> getEntries() {
    return entries;
  }

  public void setEntries(List<ConfigurationCatalogEntry> entries) {
    this.entries = entries;
  }
}
