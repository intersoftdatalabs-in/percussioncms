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

/**
 * Result of an OpenAPI snapshot publish ({@code POST
 * /services/pipelines/{idOrName}/openapi/publish}). Publish writes the generated OpenAPI 3
 * document to the file-backed IR store ({@code <storeRoot>/<app>/openapi.yaml|json}) so the
 * snapshot ships with the pipeline design; the live document stays on {@code GET .../openapi}.
 */
@XmlRootElement(name = "PipelineOpenApiPublishResult")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Published OpenAPI 3 snapshot (file-backed IR store artifact)")
public class PipelineOpenApiPublishResult {

  /** Resolved application name the snapshot was published for. */
  private String appName;

  /** Published file name ({@code openapi.yaml} or {@code openapi.json}). */
  private String fileName;

  /** Normalized publish format ({@code yaml} or {@code json}). */
  private String format;

  /** Number of IR resources documented in the snapshot. */
  private int resourceCount;

  /** Snapshot size in bytes as written. */
  private long sizeBytes;

  public String getAppName() {
    return appName;
  }

  public void setAppName(String appName) {
    this.appName = appName;
  }

  public String getFileName() {
    return fileName;
  }

  public void setFileName(String fileName) {
    this.fileName = fileName;
  }

  public String getFormat() {
    return format;
  }

  public void setFormat(String format) {
    this.format = format;
  }

  public int getResourceCount() {
    return resourceCount;
  }

  public void setResourceCount(int resourceCount) {
    this.resourceCount = resourceCount;
  }

  public long getSizeBytes() {
    return sizeBytes;
  }

  public void setSizeBytes(long sizeBytes) {
    this.sizeBytes = sizeBytes;
  }
}
