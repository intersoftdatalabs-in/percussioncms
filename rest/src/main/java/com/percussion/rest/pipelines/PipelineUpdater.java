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

package com.percussion.rest.pipelines;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Native IR write for the pipeline updater stage (UPD-01 independently enable insert/update/delete,
 * UPD-04 reject disallowed operations at execute time). All three flags {@code false} persists a
 * fully locked resource (execute rejects every mutation with a clear error); it is an explicit
 * locked policy, not a no-op. Omitted flags default to {@code false} on persist.
 */
@XmlRootElement(name = "PipelineUpdater")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Native pipeline updater write policy (insert/update/delete allow flags)")
public class PipelineUpdater {

  /** Inserts permitted (UPD-01). */
  @Schema(description = "Inserts permitted")
  private Boolean allowInsert;

  /** Updates permitted (UPD-01). */
  @Schema(description = "Updates permitted")
  private Boolean allowUpdate;

  /** Deletes permitted (UPD-01). */
  @Schema(description = "Deletes permitted")
  private Boolean allowDelete;

  public Boolean getAllowInsert() {
    return allowInsert;
  }

  public void setAllowInsert(Boolean allowInsert) {
    this.allowInsert = allowInsert;
  }

  public Boolean getAllowUpdate() {
    return allowUpdate;
  }

  public void setAllowUpdate(Boolean allowUpdate) {
    this.allowUpdate = allowUpdate;
  }

  public Boolean getAllowDelete() {
    return allowDelete;
  }

  public void setAllowDelete(Boolean allowDelete) {
    this.allowDelete = allowDelete;
  }

  /**
   * Fail-fast REST-layer shape check before the adaptor path guard. Booleans need no value
   * validation; the null-body rejection lives in the resource so the 400 message names the body.
   * All-false is a valid locked policy (execute then rejects every mutation per UPD-04).
   */
  public void requireWriteFields() {
    // No per-field constraints: omitted flags default to false on persist.
  }
}
