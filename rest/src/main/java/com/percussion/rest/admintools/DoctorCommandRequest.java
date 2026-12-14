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

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Request body for {@code POST /services/doctor/commands/{command}} (wire DTO, #8197).
 *
 * <p>A null/omitted {@code dryRun} means dry-run (report only); apply requires explicit {@code
 * "dryRun": false}. {@code olderThan}/{@code keepCurrent} apply to {@code clean-logs} only.
 */
@XmlRootElement(name = "DoctorCommandRequest")
@JsonRootName("DoctorCommandRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Options for one Admin Doctor command run")
public class DoctorCommandRequest {

  private Boolean dryRun;
  private String olderThan;
  private Boolean keepCurrent;

  public DoctorCommandRequest() {}

  @Schema(description = "True/omitted for preview; explicit false applies the command")
  public Boolean getDryRun() {
    return dryRun;
  }

  public void setDryRun(Boolean dryRun) {
    this.dryRun = dryRun;
  }

  @Schema(description = "Age filter for clean-logs only (e.g. 7d, 24h)")
  public String getOlderThan() {
    return olderThan;
  }

  public void setOlderThan(String olderThan) {
    this.olderThan = olderThan;
  }

  @Schema(description = "Keep-current flag for clean-logs; defaults to true when omitted")
  public Boolean getKeepCurrent() {
    return keepCurrent;
  }

  public void setKeepCurrent(Boolean keepCurrent) {
    this.keepCurrent = keepCurrent;
  }
}
