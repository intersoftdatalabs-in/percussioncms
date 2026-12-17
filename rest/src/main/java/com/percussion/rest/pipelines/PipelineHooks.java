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

/**
 * Ordered pre/post lifecycle hooks for one native pipeline resource (parent #1690, HOK-01/HOK-02).
 *
 * <p>Read/write body for {@code GET/PUT /services/pipelines/{app}/resources/{resource}/hooks}.
 * Separate from {@link PipelineWebhookHooks} (HTTP webhook URLs).
 */
@XmlRootElement(name = "PipelineHooks")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Ordered pre/post lifecycle hooks for a native pipeline resource")
public class PipelineHooks {

  private List<PipelineHook> pre = new ArrayList<>();
  private List<PipelineHook> post = new ArrayList<>();

  public List<PipelineHook> getPre() {
    return pre;
  }

  public void setPre(List<PipelineHook> pre) {
    this.pre = pre != null ? pre : new ArrayList<>();
  }

  public List<PipelineHook> getPost() {
    return post;
  }

  public void setPost(List<PipelineHook> post) {
    this.post = post != null ? post : new ArrayList<>();
  }
}
