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

package com.percussion.assetmanagement.data;

import com.fasterxml.jackson.annotation.JsonRootName;
import com.percussion.share.data.PSAbstractDataObject;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Per-item outcome of clearing one orphan asset-widget relationship (#9843, parent #8960).
 *
 * <p>Replaces the previous silent-swallow behavior of {@code
 * POST /asset/clearOrphanAssetsWidgetRelationship}, where failures were only logged and callers
 * received no success/error feedback. {@code error} is {@code null} on success and carries the
 * failure message otherwise; {@code assetId}/{@code ownerId}/{@code widgetId}/
 * {@code relationshipId} echo the submitted relationship so callers can match results back to
 * the items they sent.</p>
 */
@XmlRootElement(name = "ClearOrphanAssetResult")
@JsonRootName("ClearOrphanAssetResult")
public class PSClearOrphanAssetResult extends PSAbstractDataObject {

  private static final long serialVersionUID = 1L;

  private String assetId;
  private String ownerId;
  private long widgetId;
  private int relationshipId;
  private boolean success;
  private String error;

  public PSClearOrphanAssetResult() {
    // No-op for serialization
  }

  public PSClearOrphanAssetResult(PSAssetWidgetRelationship relationship, boolean success, String error) {
    if (relationship != null) {
      this.assetId = relationship.getAssetId();
      this.ownerId = relationship.getOwnerId();
      this.widgetId = relationship.getWidgetId();
      this.relationshipId = relationship.getRelationshipId();
    }
    this.success = success;
    this.error = success ? null : error;
  }

  public String getAssetId() {
    return assetId;
  }

  public void setAssetId(String assetId) {
    this.assetId = assetId;
  }

  public String getOwnerId() {
    return ownerId;
  }

  public void setOwnerId(String ownerId) {
    this.ownerId = ownerId;
  }

  public long getWidgetId() {
    return widgetId;
  }

  public void setWidgetId(long widgetId) {
    this.widgetId = widgetId;
  }

  public int getRelationshipId() {
    return relationshipId;
  }

  public void setRelationshipId(int relationshipId) {
    this.relationshipId = relationshipId;
  }

  public boolean isSuccess() {
    return success;
  }

  public void setSuccess(boolean success) {
    this.success = success;
    if (success) {
      this.error = null;
    }
  }

  public String getError() {
    return error;
  }

  public void setError(String error) {
    this.error = success ? null : error;
  }
}
