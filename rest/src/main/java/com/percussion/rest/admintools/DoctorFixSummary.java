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

/** One selectable RxFix repository/DB fix module on the Admin Doctor surface (#8197). */
@XmlRootElement(name = "DoctorFixSummary")
@JsonRootName("DoctorFixSummary")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "A selectable RxFix repository/DB fix module")
public class DoctorFixSummary {

  private String fixName;

  public DoctorFixSummary() {}

  public DoctorFixSummary(String fixName) {
    this.fixName = fixName;
  }

  @Schema(description = "Fix module operation name")
  public String getFixName() {
    return fixName;
  }

  public void setFixName(String fixName) {
    this.fixName = fixName;
  }
}
