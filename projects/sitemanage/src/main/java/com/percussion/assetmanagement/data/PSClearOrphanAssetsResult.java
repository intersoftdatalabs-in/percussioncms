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
import java.util.ArrayList;
import java.util.List;

/**
 * Structured outcome of {@code POST /asset/clearOrphanAssetsWidgetRelationship} (#9843, parent
 * #8960): per-item results plus cleared/failed counts, so callers receive explicit success or
 * structured failure per item instead of the previous silent exception swallow.
 */
@XmlRootElement(name = "ClearOrphanAssetsResult")
@JsonRootName("ClearOrphanAssetsResult")
public class PSClearOrphanAssetsResult extends PSAbstractDataObject {

  private static final long serialVersionUID = 1L;

  private int clearedCount;
  private int failedCount;
  private ArrayList<PSClearOrphanAssetResult> results = new ArrayList<>();

  public PSClearOrphanAssetsResult() {
    // No-op for serialization
  }

  /** Derives the counts from the item results (counts are always consistent with {@code results}). */
  public PSClearOrphanAssetsResult(List<PSClearOrphanAssetResult> results) {
    setResults(results);
  }

  public int getClearedCount() {
    return clearedCount;
  }

  public void setClearedCount(int clearedCount) {
    this.clearedCount = clearedCount;
  }

  public int getFailedCount() {
    return failedCount;
  }

  public void setFailedCount(int failedCount) {
    this.failedCount = failedCount;
  }

  public List<PSClearOrphanAssetResult> getResults() {
    return results;
  }

  @SuppressWarnings("unchecked")
  public void setResults(List<PSClearOrphanAssetResult> results) {
    if (results == null) {
      this.results = null;
    } else if (results instanceof ArrayList) {
      this.results = (ArrayList<PSClearOrphanAssetResult>) results;
    } else {
      this.results = new ArrayList<>(results);
    }
    // Keep the counts consistent with the item results whenever they are set as a batch.
    int cleared = 0;
    int failed = 0;
    if (this.results != null) {
      for (PSClearOrphanAssetResult result : this.results) {
        if (result != null && result.isSuccess()) {
          cleared++;
        } else {
          failed++;
        }
      }
    }
    this.clearedCount = cleared;
    this.failedCount = failed;
  }
}
