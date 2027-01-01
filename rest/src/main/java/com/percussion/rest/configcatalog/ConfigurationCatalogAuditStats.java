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
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Retention health snapshot for the durable configuration change audit history (#9839), returned
 * by {@code GET /configcatalog/audit/stats}: how many records are retained, the effective
 * retention limits ({@code maxEntries}, {@code maxAgeDays}, {@code rotatedMaxEntries}), the
 * oldest/newest retained timestamps, how many pruned records sit in the bounded rotated archive,
 * and the lifetime pruned count. Counts and timestamps only — no audit record values, so nothing
 * secret-bearing can leak through this view. Admin only, like the audit history itself.
 *
 * <p>Wire root {@code ConfigurationCatalogAuditStats} matches the CXF/Jackson {@code
 * WRAP_ROOT_VALUE} provider; clients unwrap before reading the fields.
 */
@XmlRootElement(name = "ConfigurationCatalogAuditStats")
@JsonRootName("ConfigurationCatalogAuditStats")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Configuration change audit retention health snapshot (#9839)")
public class ConfigurationCatalogAuditStats {

  private long retainedCount;
  private int maxEntries;
  private int maxAgeDays;
  private int rotatedMaxEntries;
  private long rotatedCount;
  private long prunedCount;
  private boolean pruningOccurred;
  private String oldestTimestamp;
  private String newestTimestamp;

  public ConfigurationCatalogAuditStats() {}

  public ConfigurationCatalogAuditStats(
      long retainedCount,
      int maxEntries,
      int maxAgeDays,
      int rotatedMaxEntries,
      long rotatedCount,
      long prunedCount,
      boolean pruningOccurred,
      String oldestTimestamp,
      String newestTimestamp) {
    this.retainedCount = retainedCount;
    this.maxEntries = maxEntries;
    this.maxAgeDays = maxAgeDays;
    this.rotatedMaxEntries = rotatedMaxEntries;
    this.rotatedCount = rotatedCount;
    this.prunedCount = prunedCount;
    this.pruningOccurred = pruningOccurred;
    this.oldestTimestamp = oldestTimestamp;
    this.newestTimestamp = newestTimestamp;
  }

  @Schema(description = "Audit records currently retained in the main audit file")
  public long getRetainedCount() {
    return retainedCount;
  }

  public void setRetainedCount(long retainedCount) {
    this.retainedCount = retainedCount;
  }

  @Schema(description = "Effective newest-records retention bound (configCatalog.audit.maxEntries)")
  public int getMaxEntries() {
    return maxEntries;
  }

  public void setMaxEntries(int maxEntries) {
    this.maxEntries = maxEntries;
  }

  @Schema(description = "Effective age retention bound in days (0 = disabled)")
  public int getMaxAgeDays() {
    return maxAgeDays;
  }

  public void setMaxAgeDays(int maxAgeDays) {
    this.maxAgeDays = maxAgeDays;
  }

  @Schema(description = "Bound for the rotated archive of pruned records (0 = rotation disabled)")
  public int getRotatedMaxEntries() {
    return rotatedMaxEntries;
  }

  public void setRotatedMaxEntries(int rotatedMaxEntries) {
    this.rotatedMaxEntries = rotatedMaxEntries;
  }

  @Schema(description = "Pruned records currently kept in the bounded rotated archive")
  public long getRotatedCount() {
    return rotatedCount;
  }

  public void setRotatedCount(long rotatedCount) {
    this.rotatedCount = rotatedCount;
  }

  @Schema(description = "Lifetime count of records pruned from the main audit file by retention")
  public long getPrunedCount() {
    return prunedCount;
  }

  public void setPrunedCount(long prunedCount) {
    this.prunedCount = prunedCount;
  }

  @Schema(description = "True when retention pruning has occurred (prunedCount > 0)")
  public boolean isPruningOccurred() {
    return pruningOccurred;
  }

  public void setPruningOccurred(boolean pruningOccurred) {
    this.pruningOccurred = pruningOccurred;
  }

  @Schema(description = "Timestamp of the oldest retained record, or null when empty")
  public String getOldestTimestamp() {
    return oldestTimestamp;
  }

  public void setOldestTimestamp(String oldestTimestamp) {
    this.oldestTimestamp = oldestTimestamp;
  }

  @Schema(description = "Timestamp of the newest retained record, or null when empty")
  public String getNewestTimestamp() {
    return newestTimestamp;
  }

  public void setNewestTimestamp(String newestTimestamp) {
    this.newestTimestamp = newestTimestamp;
  }
}
