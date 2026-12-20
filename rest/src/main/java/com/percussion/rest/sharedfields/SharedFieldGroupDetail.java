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

package com.percussion.rest.sharedfields;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.percussion.rest.DesignGap;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * Shared field group detail. Used for GET catalog, POST/PUT group write, and nested field
 * create/delete responses.
 *
 * <p>Control properties use GET/PUT {@code .../fields/{fieldName}/controlProperties}. Choice
 * filters / system-def remain later slices ({@code designGaps}).
 */
@XmlRootElement(name = "SharedFieldGroupDetail")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Shared field group detail with field catalog")
public class SharedFieldGroupDetail {

  private String name;
  private String filename;
  private List<SharedFieldSummary> fields = new ArrayList<>();
  private List<DesignGap> designGaps = new ArrayList<>();

  public SharedFieldGroupDetail() {}

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getFilename() {
    return filename;
  }

  public void setFilename(String filename) {
    this.filename = filename;
  }

  public List<SharedFieldSummary> getFields() {
    return fields;
  }

  public void setFields(List<SharedFieldSummary> fields) {
    this.fields = fields != null ? fields : new ArrayList<>();
  }

  public List<DesignGap> getDesignGaps() {
    return designGaps;
  }

  public void setDesignGaps(List<DesignGap> designGaps) {
    this.designGaps = designGaps != null ? designGaps : new ArrayList<>();
  }
}
