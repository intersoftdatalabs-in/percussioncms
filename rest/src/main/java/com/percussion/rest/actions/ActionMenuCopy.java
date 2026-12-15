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

package com.percussion.rest.actions;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Target name for copying a system or user action menu/entry to a new editable user copy.
 *
 * <p>Jackson root wrap is {@code ActionMenuCopy} ({@code WRAP_ROOT_VALUE} / {@code
 * UNWRAP_ROOT_VALUE}).
 */
@XmlRootElement(name = "ActionMenuCopy")
@JsonRootName("ActionMenuCopy")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Action menu copy payload")
public class ActionMenuCopy {

  @Schema(
      required = true,
      description =
          "Name of the new user action menu copy. Must be unique (case-insensitive), with no"
              + " spaces, wildcards, or path characters.")
  private String name;

  public ActionMenuCopy() {}

  public ActionMenuCopy(String name) {
    this.name = name;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }
}
