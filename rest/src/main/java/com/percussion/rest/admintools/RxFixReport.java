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

/** Per-fix result grouping emitted by RxFix preview/execute (#8176). */
@XmlRootElement(name = "RxFixReport")
@JsonRootName("RxFixReport")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Result rows for one RxFix module run")
public class RxFixReport {

  private String fixName;
  private List<RxFixResult> results = new ArrayList<>();

  public RxFixReport() {}

  public RxFixReport(String fixName, List<RxFixResult> results) {
    this.fixName = fixName;
    setResults(results);
  }

  @Schema(description = "Fix name this report belongs to")
  public String getFixName() {
    return fixName;
  }

  public void setFixName(String fixName) {
    this.fixName = fixName;
  }

  @Schema(description = "Result rows for the fix; may be empty")
  public List<RxFixResult> getResults() {
    return results;
  }

  public void setResults(List<RxFixResult> results) {
    this.results = results == null ? new ArrayList<>() : new ArrayList<>(results);
  }
}
