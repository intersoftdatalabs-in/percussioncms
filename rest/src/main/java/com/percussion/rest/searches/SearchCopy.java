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

package com.percussion.rest.searches;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Copy body for one CX search (#8548, parent #1690).
 *
 * <p>{@code name} is the new search name. Type, label, description, display format, custom URL,
 * FTS/folder-scope options, and field criteria are cloned from the source; the source is not
 * locked or modified. Packaged/system searches (for example {@code Default_Search}) can be
 * cloned into editable user copies. Jackson root wrap is {@code SearchCopy}.
 */
@XmlRootElement(name = "SearchCopy")
@JsonRootName("SearchCopy")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Search copy body (new search name only)")
public class SearchCopy {

  @Schema(
      required = true,
      description =
          "New search name (unique case-insensitive; no whitespace, wildcards, or path"
              + " characters; max 128 characters)")
  private String name;

  public SearchCopy() {}

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }
}
