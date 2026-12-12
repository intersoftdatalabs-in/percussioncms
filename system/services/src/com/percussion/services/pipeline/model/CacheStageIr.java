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

package com.percussion.services.pipeline.model;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/** Query resource cache configuration stage (classic {@code PSResourceCacheSettings}, CCH-01/02). */
public class CacheStageIr {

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

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof CacheStageIr that)) {
      return false;
    }
    return present == that.present
        && enabled == that.enabled
        && Objects.equals(additionalKeys, that.additionalKeys)
        && Objects.equals(dependencies, that.dependencies);
  }

  @Override
  public int hashCode() {
    return Objects.hash(present, enabled, additionalKeys, dependencies);
  }
}
