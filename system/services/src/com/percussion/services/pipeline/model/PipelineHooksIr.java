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

/**
 * Ordered pre/post lifecycle hook lists for one pipeline resource (parent #1690, HOK-01/HOK-02).
 *
 * <p>Separate from {@link PipelineWebhookHooksIr} (HTTP webhook URLs): this model holds Java exit /
 * extension calls with named parameters, conditions, and error policies.
 */
public class PipelineHooksIr {

  private List<PipelineHookIr> pre = new ArrayList<>();
  private List<PipelineHookIr> post = new ArrayList<>();

  public List<PipelineHookIr> getPre() {
    return pre;
  }

  public void setPre(List<PipelineHookIr> pre) {
    this.pre = pre != null ? pre : new ArrayList<>();
  }

  public List<PipelineHookIr> getPost() {
    return post;
  }

  public void setPost(List<PipelineHookIr> post) {
    this.post = post != null ? post : new ArrayList<>();
  }

  /** True when at least one pre or post hook is configured. */
  public boolean isPresent() {
    return (pre != null && !pre.isEmpty()) || (post != null && !post.isEmpty());
  }

  /** Total configured hooks (pre + post). */
  public int size() {
    return (pre != null ? pre.size() : 0) + (post != null ? post.size() : 0);
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof PipelineHooksIr that)) {
      return false;
    }
    return Objects.equals(pre, that.pre) && Objects.equals(post, that.post);
  }

  @Override
  public int hashCode() {
    return Objects.hash(pre, post);
  }
}
