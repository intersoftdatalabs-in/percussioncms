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
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * One durable pending-restart record with cluster ownership metadata, returned by {@code GET
 * /configcatalog/pending-restart} (#9704, child of #9029).
 *
 * <p>Metadata only: the catalog key, the {@code nodeId} that made the restart-required edit, the
 * {@code changedBy} actor user name, and the ISO-8601 {@code changedAt} instant. No configuration
 * value (and therefore no secret) is ever carried here — the pending-restart sidecar never stores
 * values.
 */
@XmlRootElement(name = "ConfigurationCatalogPendingRestartEntry")
@JsonRootName("ConfigurationCatalogPendingRestartEntry")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(
    description =
        "One pending-restart catalog record with owning node id, actor, and change timestamp"
            + " (metadata only — never a configuration or secret value)")
public class ConfigurationCatalogPendingRestartEntry {

  private String key;
  private String nodeId;
  private String changedBy;
  private String changedAt;

  public ConfigurationCatalogPendingRestartEntry() {}

  public ConfigurationCatalogPendingRestartEntry(
      String key, String nodeId, String changedBy, String changedAt) {
    this.key = key;
    this.nodeId = nodeId;
    this.changedBy = changedBy;
    this.changedAt = changedAt;
  }

  /** Catalog key whose restart-required edit is pending. */
  @Schema(description = "Catalog configuration key that is pending a restart (e.g. bindPort)")
  public String getKey() {
    return key;
  }

  public void setKey(String key) {
    this.key = key;
  }

  /**
   * Node id (host name) that recorded the restart-required edit; blank when the node identity was
   * unknown at edit time. Used to clear orphaned entries left by a decommissioned cluster node.
   */
  @Schema(
      description =
          "Node id that recorded the pending-restart edit; blank when the node identity was"
              + " unknown")
  public String getNodeId() {
    return nodeId;
  }

  public void setNodeId(String nodeId) {
    this.nodeId = nodeId;
  }

  /** Actor user name that made the restart-required edit; never a configuration value. */
  @Schema(description = "User name that made the restart-required edit")
  public String getChangedBy() {
    return changedBy;
  }

  public void setChangedBy(String changedBy) {
    this.changedBy = changedBy;
  }

  /** ISO-8601 instant the restart-required edit was recorded (UTC). */
  @Schema(description = "ISO-8601 instant the restart-required edit was recorded (UTC)")
  public String getChangedAt() {
    return changedAt;
  }

  public void setChangedAt(String changedAt) {
    this.changedAt = changedAt;
  }
}
