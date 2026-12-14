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
 * One entry of the unified Admin Doctor command catalog (wire DTO, #8197).
 *
 * <p>Commands with {@code via = "commands"} run through {@code POST
 * /services/doctor/commands/{command}}. Repository fixes ({@code via = "repository-fixes"}) run
 * through {@code GET /services/doctor/fixes} + {@code POST /services/doctor/preview|execute}.
 */
@XmlRootElement(name = "DoctorCommandSummary")
@JsonRootName("DoctorCommandSummary")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "A selectable Admin Doctor command")
public class DoctorCommandSummary {

  private String name;
  private String description;
  private boolean mutating;
  private boolean dryRunSupported;
  private String via;

  public DoctorCommandSummary() {}

  public DoctorCommandSummary(
      String name, String description, boolean mutating, boolean dryRunSupported, String via) {
    this.name = name;
    this.description = description;
    this.mutating = mutating;
    this.dryRunSupported = dryRunSupported;
    this.via = via;
  }

  @Schema(description = "Command token (e.g. diagnose, clean-logs, fix-repository)")
  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  @Schema(description = "One-line operator description")
  public String getDescription() {
    return description;
  }

  public void setDescription(String description) {
    this.description = description;
  }

  @Schema(description = "True when an apply run can change the install tree or database")
  public boolean isMutating() {
    return mutating;
  }

  public void setMutating(boolean mutating) {
    this.mutating = mutating;
  }

  @Schema(description = "True when the command honors dry-run preview semantics")
  public boolean isDryRunSupported() {
    return dryRunSupported;
  }

  public void setDryRunSupported(boolean dryRunSupported) {
    this.dryRunSupported = dryRunSupported;
  }

  @Schema(description = "How to run it: \"commands\" or \"repository-fixes\"")
  public String getVia() {
    return via;
  }

  public void setVia(String via) {
    this.via = via;
  }
}
