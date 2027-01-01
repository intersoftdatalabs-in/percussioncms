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
 * One typed entry in the centralized configuration catalog (#9029 Slice 1, Server/JVM domain:
 * {@code server.properties} + {@code config.xml} only).
 *
 * <p>Secret entries never carry a raw value: {@code currentValue} and {@code defaultValue} are
 * the literal mask {@code ********} when a value is present, and {@code secretConfigured} tells
 * the UI whether a secret is set without revealing it.
 */
@XmlRootElement(name = "ConfigurationCatalogEntry")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Typed configuration catalog entry (Server/JVM domain, secrets masked)")
public class ConfigurationCatalogEntry {

  /** Mask emitted instead of any secret value. Mirrors the sitemanage adaptor mask. */
  public static final String MASKED_VALUE = "********";

  private String key;
  private String displayName;
  private String description;
  private String category;
  private String sourceFile;
  private String dataType;
  private List<String> allowedValues;
  private Boolean allowEmpty;
  private Long minValue;
  private Long maxValue;
  private String defaultValue;
  private String currentValue;
  private Boolean secret;
  private Boolean secretConfigured;
  private Boolean restartRequired;
  private String visibility;
  private Boolean modifiedFromDefault;
  private Boolean pendingRestart;
  private String changedBy;
  private String changedAt;
  private String lastModifiedAt;
  private String lastModifiedBy;
  private String restartRequiredSince;
  private Boolean readOnly;
  private String concurrencyToken;
  private Boolean inMemoryDrift;
  private String onDiskValue;

  public ConfigurationCatalogEntry() {}

  public String getKey() {
    return key;
  }

  public void setKey(String key) {
    this.key = key;
  }

  public String getDisplayName() {
    return displayName;
  }

  public void setDisplayName(String displayName) {
    this.displayName = displayName;
  }

  public String getDescription() {
    return description;
  }

  public void setDescription(String description) {
    this.description = description;
  }

  public String getCategory() {
    return category;
  }

  public void setCategory(String category) {
    this.category = category;
  }

  public String getSourceFile() {
    return sourceFile;
  }

  public void setSourceFile(String sourceFile) {
    this.sourceFile = sourceFile;
  }

  public String getDataType() {
    return dataType;
  }

  public void setDataType(String dataType) {
    this.dataType = dataType;
  }

  /**
   * Accepted values when the key is constrained to a closed vocabulary (#9397): enum keys and
   * vocabulary-restricted booleans ({@code yes}/{@code no}, {@code true}/{@code false}, {@code
   * y}/{@code n}). {@code null} for free-form keys, unbounded numerics, and generic booleans.
   */
  @Schema(
      description =
          "Accepted values for enum and vocabulary-restricted boolean keys; absent for"
              + " free-form values")
  public List<String> getAllowedValues() {
    return allowedValues;
  }

  public void setAllowedValues(List<String> allowedValues) {
    this.allowedValues = allowedValues;
  }

  /**
   * True when the server validation rules accept an empty (unset) value for this key (#9397);
   * false when empty is rejected. Mirrors the authoritative validation rules — never a
   * client-only guess.
   */
  @Schema(
      description =
          "True when server validation accepts an empty (unset) value for this key; false when"
              + " empty is rejected")
  public Boolean getAllowEmpty() {
    return allowEmpty;
  }

  public void setAllowEmpty(Boolean allowEmpty) {
    this.allowEmpty = allowEmpty;
  }

  /**
   * Inclusive lower bound for bounded numeric keys ({@code integer}/{@code long}, #9397);
   * {@code null} when the key is not a bounded numeric key.
   */
  @Schema(
      description =
          "Inclusive lower bound for bounded integer/long keys; absent when unbounded or"
              + " non-numeric")
  public Long getMinValue() {
    return minValue;
  }

  public void setMinValue(Long minValue) {
    this.minValue = minValue;
  }

  /**
   * Inclusive upper bound for bounded numeric keys ({@code integer}/{@code long}, #9397);
   * {@code null} when the key has no upper bound or is not numeric.
   */
  @Schema(
      description =
          "Inclusive upper bound for bounded integer/long keys; absent when unbounded or"
              + " non-numeric")
  public Long getMaxValue() {
    return maxValue;
  }

  public void setMaxValue(Long maxValue) {
    this.maxValue = maxValue;
  }

  @Schema(description = "Catalog default; masked (********) for secret entries with a default")
  public String getDefaultValue() {
    return defaultValue;
  }

  public void setDefaultValue(String defaultValue) {
    this.defaultValue = defaultValue;
  }

  @Schema(
      description =
          "Live configured value; secret entries always return ******** (never the raw value)")
  public String getCurrentValue() {
    return currentValue;
  }

  public void setCurrentValue(String currentValue) {
    this.currentValue = currentValue;
  }

  public Boolean getSecret() {
    return secret;
  }

  public void setSecret(Boolean secret) {
    this.secret = secret;
  }

  public Boolean getSecretConfigured() {
    return secretConfigured;
  }

  public void setSecretConfigured(Boolean secretConfigured) {
    this.secretConfigured = secretConfigured;
  }

  public Boolean getRestartRequired() {
    return restartRequired;
  }

  public void setRestartRequired(Boolean restartRequired) {
    this.restartRequired = restartRequired;
  }

  /** Primary audience for the key ({@code ADMIN} or {@code DEVELOPER}); read is Admin-or-Designer. */
  public String getVisibility() {
    return visibility;
  }

  public void setVisibility(String visibility) {
    this.visibility = visibility;
  }

  public Boolean getModifiedFromDefault() {
    return modifiedFromDefault;
  }

  public void setModifiedFromDefault(Boolean modifiedFromDefault) {
    this.modifiedFromDefault = modifiedFromDefault;
  }

  /**
   * True when this key was edited in the current server run and its definition requires a restart
   * before the new value fully takes effect (#9062). Always {@code false} for live-reload keys.
   */
  public Boolean getPendingRestart() {
    return pendingRestart;
  }

  public void setPendingRestart(Boolean pendingRestart) {
    this.pendingRestart = pendingRestart;
  }

  /**
   * Actor who made the restart-required edit that left this key pending restart (#9189), or
   * {@code null} when {@code pendingRestart} is not true. This is a user name only — never a
   * configuration value, and never a secret.
   */
  @Schema(
      description =
          "User who edited this restart-required key and left it pending restart; null unless"
              + " pendingRestart is true. Never carries a configuration or secret value")
  public String getChangedBy() {
    return changedBy;
  }

  public void setChangedBy(String changedBy) {
    this.changedBy = changedBy;
  }

  /**
   * ISO-8601 instant of the restart-required edit that left this key pending restart (#9189),
   * or {@code null} when {@code pendingRestart} is not true.
   */
  @Schema(
      description =
          "ISO-8601 instant when this key was edited and became pending restart; null unless"
              + " pendingRestart is true")
  public String getChangedAt() {
    return changedAt;
  }

  public void setChangedAt(String changedAt) {
    this.changedAt = changedAt;
  }

  /**
   * ISO-8601 instant of the most recent recorded change to this key (#9797), from the durable
   * audit history — populated whether or not a restart is pending (unlike {@link #getChangedAt()},
   * which is set only while {@code pendingRestart} is true). For secret entries this is the
   * last-rotation instant. {@code null} when no audit record exists for the key (never edited
   * through the catalog, or the record rotated out of retention). A user name / instant only —
   * never a configuration value, and never a secret.
   */
  @Schema(
      description =
          "ISO-8601 instant of the most recent catalog change to this key from durable audit"
              + " history (#9797); set even when pendingRestart is false (for secrets, the last"
              + " rotation). Null when no audit record exists. Never carries a value or secret")
  public String getLastModifiedAt() {
    return lastModifiedAt;
  }

  public void setLastModifiedAt(String lastModifiedAt) {
    this.lastModifiedAt = lastModifiedAt;
  }

  /**
   * Actor who made the most recent recorded change to this key (#9797), from the durable audit
   * history — populated whether or not a restart is pending. {@code null} when no audit record
   * exists for the key. A user name only — never a configuration value, and never a secret.
   */
  @Schema(
      description =
          "User who made the most recent catalog change to this key (#9797); set even when"
              + " pendingRestart is false. Null when no audit record exists. Never carries a"
              + " value or secret")
  public String getLastModifiedBy() {
    return lastModifiedBy;
  }

  public void setLastModifiedBy(String lastModifiedBy) {
    this.lastModifiedBy = lastModifiedBy;
  }

  /**
   * ISO-8601 instant since which a restart has been required for this key (#9189). Mirrors
   * {@link #getChangedAt()} for the single durable pending-restart record per key; {@code null}
   * when {@code pendingRestart} is not true.
   */
  @Schema(
      description =
          "ISO-8601 instant since which a restart is required for this key (same instant as"
              + " changedAt); null unless pendingRestart is true")
  public String getRestartRequiredSince() {
    return restartRequiredSince;
  }

  public void setRestartRequiredSince(String restartRequiredSince) {
    this.restartRequiredSince = restartRequiredSince;
  }

  /**
   * True for discovered read-only domain entries (#9122: {@code log4j2.xml} logger/appender
   * entries and {@code perc-datasources} definitions). Read-only entries are inspectable and
   * exportable, but typed writes, rollbacks, and import changes are rejected (405 on
   * PUT/rollback) and never touch the backing file. Absent/{@code false} for the writable
   * Server/JVM domain (#9029 Slices 1–3).
   */
  @Schema(
      description =
          "True when the entry is discovered from a read-only domain (log4j2.xml /"
              + " perc-datasources) and cannot be edited, rolled back, or imported")
  public Boolean getReadOnly() {
    return readOnly;
  }

  public void setReadOnly(Boolean readOnly) {
    this.readOnly = readOnly;
  }

  /**
   * Opaque optimistic-concurrency token for the live value (#9794). Send it back verbatim as
   * {@code expectedCurrentValue} on a single-key PUT to receive HTTP 409 (and no write) when
   * another administrator changed the value since this entry was read. The token is keyed
   * server-side, so for secret entries it never exposes — and cannot be used to brute-force —
   * the stored secret; it changes whenever the live value changes. Tokens do not survive a
   * server restart or node change: a stale/foreign token is simply a 409, recoverable by
   * reloading the entry. Absent/{@code null} on legacy payloads means "send no expectation"
   * (backwards-compatible unconditional update).
   */
  @Schema(
      description =
          "Opaque optimistic-concurrency token (#9794): echo as expectedCurrentValue on PUT;"
              + " a stale token is HTTP 409 with nothing written. Never a raw secret value")
  public String getConcurrencyToken() {
    return concurrencyToken;
  }

  public void setConcurrencyToken(String concurrencyToken) {
    this.concurrencyToken = concurrencyToken;
  }

  /**
   * True when this {@code server.properties} entry's live in-memory value (the value the running
   * server is using) differs from the value currently written in {@code server.properties} on
   * disk (#9838) — a hand-edit of the file or a write by another cluster node that has not been
   * loaded into this JVM yet. Absent/{@code null} for surfaces where drift detection does not
   * apply ({@code config.xml} and discovered read-only domains) and when the file cannot be read
   * (no false positives). The comparison never leaves the server: only this boolean and the
   * masked {@link #getOnDiskValue() on-disk value} are exposed.
   */
  @Schema(
      description =
          "True when the live in-memory server.properties value differs from the value on disk"
              + " (#9838); absent for non-server.properties surfaces or when the file is"
              + " unreadable")
  public Boolean getInMemoryDrift() {
    return inMemoryDrift;
  }

  public void setInMemoryDrift(Boolean inMemoryDrift) {
    this.inMemoryDrift = inMemoryDrift;
  }

  /**
   * The value currently stored in {@code server.properties} on disk (#9838), masked exactly like
   * {@link #getCurrentValue()} — secret entries always carry {@code ********} (never the raw
   * secret), and {@code null} when the key is absent from the file or the file is unreadable.
   * Present only for {@code server.properties} entries; use it with {@link #getCurrentValue()} to
   * show the live-versus-disk comparison.
   */
  @Schema(
      description =
          "Current on-disk server.properties value (#9838), masked (********) for secrets; null"
              + " when absent from disk or unreadable. Absent for non-server.properties surfaces")
  public String getOnDiskValue() {
    return onDiskValue;
  }

  public void setOnDiskValue(String onDiskValue) {
    this.onDiskValue = onDiskValue;
  }
}
