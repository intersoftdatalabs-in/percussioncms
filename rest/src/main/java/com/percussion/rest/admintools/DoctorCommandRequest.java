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
package com.percussion.rest.admintools;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Request body for the unified Admin Doctor command endpoint (#8197). Dry-run is the default when
 * {@code dryRun} is omitted or null; apply requires explicit {@code "dryRun": false}.
 */
@XmlRootElement(name = "DoctorCommandRequest")
@JsonRootName("DoctorCommandRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Options for a doctor diagnostic or cleanup command")
public class DoctorCommandRequest {

  private Boolean dryRun;
  private String installRoot;
  private String olderThan;
  private Boolean keepCurrent;

  public DoctorCommandRequest() {}

  @Schema(description = "True/omitted runs preview only; false applies changes")
  public Boolean getDryRun() {
    return dryRun;
  }

  public void setDryRun(Boolean dryRun) {
    this.dryRun = dryRun;
  }

  @Schema(description = "Optional install root; must match the server install root when supplied")
  public String getInstallRoot() {
    return installRoot;
  }

  public void setInstallRoot(String installRoot) {
    this.installRoot = installRoot;
  }

  @Schema(description = "clean-logs only: age duration token such as 7d or 24h")
  public String getOlderThan() {
    return olderThan;
  }

  public void setOlderThan(String olderThan) {
    this.olderThan = olderThan;
  }

  @Schema(description = "clean-logs only: keep active current logs (default true)")
  public Boolean getKeepCurrent() {
    return keepCurrent;
  }

  public void setKeepCurrent(Boolean keepCurrent) {
    this.keepCurrent = keepCurrent;
  }

  /** Effective dry-run: true when omitted/null. */
  @JsonIgnore
  public boolean isEffectiveDryRun() {
    return dryRun == null || Boolean.TRUE.equals(dryRun);
  }

  /** Effective keep-current: true when omitted/null. */
  @JsonIgnore
  public boolean isEffectiveKeepCurrent() {
    return keepCurrent == null || Boolean.TRUE.equals(keepCurrent);
  }
}
