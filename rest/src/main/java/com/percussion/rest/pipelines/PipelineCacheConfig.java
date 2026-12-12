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

package com.percussion.rest.pipelines;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/** Resource cache configuration DTO for query resources (CCH-01/CCH-02). */
@XmlRootElement(name = "PipelineCacheConfig")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Query resource cache configuration (CCH-01/CCH-02)")
public class PipelineCacheConfig {

  private boolean present;
  private boolean enabled;
  private List<String> additionalKeys = new ArrayList<>();
  private List<String> dependencies = new ArrayList<>();

  public boolean isPresent() {
    return present;
  }

  public void setPresent(boolean present) {
    this.present = present;
  }

  public boolean isEnabled() {
    return enabled;
  }

  public void setEnabled(boolean enabled) {
    this.enabled = enabled;
  }

  public List<String> getAdditionalKeys() {
    return additionalKeys;
  }

  public void setAdditionalKeys(List<String> additionalKeys) {
    this.additionalKeys = additionalKeys != null ? additionalKeys : new ArrayList<>();
  }

  public List<String> getDependencies() {
    return dependencies;
  }

  public void setDependencies(List<String> dependencies) {
    this.dependencies = dependencies != null ? dependencies : new ArrayList<>();
  }
}
