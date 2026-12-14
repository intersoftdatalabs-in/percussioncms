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

/** One doctor command exposed by the unified Admin Doctor REST surface (#8197). */
@XmlRootElement(name = "DoctorCommandSummary")
@JsonRootName("DoctorCommandSummary")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "A doctor diagnostic or cleanup command")
public class DoctorCommandSummary {

  private String name;
  private String description;
  private boolean mutating;

  public DoctorCommandSummary() {}

  public DoctorCommandSummary(String name, String description, boolean mutating) {
    this.name = name;
    this.description = description;
    this.mutating = mutating;
  }

  @Schema(description = "Command token accepted by the doctor command endpoint")
  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  @Schema(description = "Human-readable description of the command")
  public String getDescription() {
    return description;
  }

  public void setDescription(String description) {
    this.description = description;
  }

  @Schema(description = "True when apply mode modifies install-tree state")
  public boolean isMutating() {
    return mutating;
  }

  public void setMutating(boolean mutating) {
    this.mutating = mutating;
  }
}
