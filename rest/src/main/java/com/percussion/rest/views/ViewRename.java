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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.rest.views;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Rename body for one CX view (issue #8125, parent #1690).
 *
 * <p>{@code name} is the new view name. Label, description, type, display format, url, and
 * field criteria are not fields on this body and stay as they were. Jackson root wrap is
 * {@code ViewRename}. The PUT surface still requires its body name to match the path and never
 * renames. Inbox-family and packaged {@code sys_cxViews} views cannot be renamed.
 */
@XmlRootElement(name = "ViewRename")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "View rename body (new name only)")
public class ViewRename {

  @Schema(
      required = true,
      description =
          "New view name (unique case-insensitive; no whitespace or wildcards; max 128"
              + " characters)")
  private String name;

  public ViewRename() {}

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }
}
