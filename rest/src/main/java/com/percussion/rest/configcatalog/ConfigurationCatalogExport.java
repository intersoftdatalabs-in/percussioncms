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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.rest.configcatalog;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;

/**
 * Redacted snapshot envelope returned by {@code GET /configcatalog/export} (#9068, Slice 3 of
 * #9029). Every entry is built through the same masking path as the list endpoint, so secret
 * values are {@code ********} (or {@code null} when unset) and never raw. {@code exportedAt} is an
 * ISO-8601 instant string supplied by the adaptor clock.
 */
@XmlRootElement(name = "ConfigurationCatalogExport")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Redacted configuration catalog export (secrets always masked)")
public class ConfigurationCatalogExport {

  /** Envelope schema version emitted by this release; bump on breaking shape changes. */
  public static final String SCHEMA_VERSION = "1";

  private String schemaVersion;
  private String exportedAt;
  private List<ConfigurationCatalogEntry> entries;

  public ConfigurationCatalogExport() {}

  public ConfigurationCatalogExport(
      String schemaVersion, String exportedAt, List<ConfigurationCatalogEntry> entries) {
    this.schemaVersion = schemaVersion;
    this.exportedAt = exportedAt;
    this.entries = entries;
  }

  public String getSchemaVersion() {
    return schemaVersion;
  }

  public void setSchemaVersion(String schemaVersion) {
    this.schemaVersion = schemaVersion;
  }

  public String getExportedAt() {
    return exportedAt;
  }

  public void setExportedAt(String exportedAt) {
    this.exportedAt = exportedAt;
  }

  public List<ConfigurationCatalogEntry> getEntries() {
    return entries;
  }

  public void setEntries(List<ConfigurationCatalogEntry> entries) {
    this.entries = entries;
  }
}
