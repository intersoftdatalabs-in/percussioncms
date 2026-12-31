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
 * Request body for {@code POST /configcatalog/pending-restart/clear} (#9704, child of #9029).
 * Clears pending-restart records either by explicit catalog key list or by owning {@code nodeId}
 * (for example to drop orphaned entries left behind by a decommissioned cluster node). Exactly one
 * of {@code keys} or {@code nodeId} must be supplied; supplying both or neither is HTTP 400.
 */
@XmlRootElement(name = "ConfigurationCatalogPendingRestartClearRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(
    description =
        "Pending-restart clear request: explicit catalog keys or an owning nodeId (exactly one)")
public class ConfigurationCatalogPendingRestartClearRequest {

  private List<String> keys;
  private String nodeId;

  public ConfigurationCatalogPendingRestartClearRequest() {}

  public ConfigurationCatalogPendingRestartClearRequest(List<String> keys, String nodeId) {
    this.keys = keys;
    this.nodeId = nodeId;
  }

  /** Explicit catalog keys whose pending-restart records should be cleared. */
  @Schema(description = "Explicit catalog keys to clear from pending-restart state")
  public List<String> getKeys() {
    return keys;
  }

  public void setKeys(List<String> keys) {
    this.keys = keys;
  }

  /**
   * Owning node id: clears every pending-restart record recorded by that node. Mutually exclusive
   * with {@link #getKeys()}.
   */
  @Schema(description = "Owning node id whose pending-restart records should be cleared")
  public String getNodeId() {
    return nodeId;
  }

  public void setNodeId(String nodeId) {
    this.nodeId = nodeId;
  }
}
