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
import java.util.ArrayList;
import java.util.List;

/** Request body selecting doctor repository fix modules to preview or execute (#8197). */
@XmlRootElement(name = "DoctorFixRequest")
@JsonRootName("DoctorFixRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Fix names to preview or execute")
public class DoctorFixRequest {

  private List<String> fixes = new ArrayList<>();

  public DoctorFixRequest() {}

  public DoctorFixRequest(List<String> fixes) {
    this.fixes = fixes == null ? new ArrayList<>() : new ArrayList<>(fixes);
  }

  @Schema(description = "Selected fix names (required, at least one)")
  public List<String> getFixes() {
    return fixes;
  }

  public void setFixes(List<String> fixes) {
    this.fixes = fixes == null ? new ArrayList<>() : new ArrayList<>(fixes);
  }
}
