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

package com.percussion.rest.fileexplorer;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Read-only preview of a file under an allow-listed File Explorer root.
 *
 * <p>{@code relativePath} is {@code /}-separated under the root id — never an
 * absolute, drive, or UNC filesystem path. {@code content} is UTF-8 text capped
 * at the adaptor preview limit; {@code truncated} marks a capped read and
 * {@code binary} marks a non-text file (no {@code content}; use the download
 * endpoint for raw bytes).
 */
@XmlRootElement(name = "FileExplorerContent")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Read-only File Explorer file preview (size-capped, binary-guarded)")
public class FileExplorerContent {

  private String name;
  private String relativePath;
  private Boolean directory;
  private Long size;
  private Boolean truncated;
  private Boolean binary;
  private String contentType;
  private String content;

  public FileExplorerContent() {}

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getRelativePath() {
    return relativePath;
  }

  public void setRelativePath(String relativePath) {
    this.relativePath = relativePath;
  }

  public Boolean getDirectory() {
    return directory;
  }

  public void setDirectory(Boolean directory) {
    this.directory = directory;
  }

  /** Total byte size of the file on the server. */
  public Long getSize() {
    return size;
  }

  public void setSize(Long size) {
    this.size = size;
  }

  /** True when {@code content} holds only the leading preview cap of a larger file. */
  public Boolean getTruncated() {
    return truncated;
  }

  public void setTruncated(Boolean truncated) {
    this.truncated = truncated;
  }

  /** True for non-text files; {@code content} is omitted and download applies. */
  public Boolean getBinary() {
    return binary;
  }

  public void setBinary(Boolean binary) {
    this.binary = binary;
  }

  /** Probed MIME type when known (never echoed from client input). */
  public String getContentType() {
    return contentType;
  }

  public void setContentType(String contentType) {
    this.contentType = contentType;
  }

  /** UTF-8 preview text; {@code null} for binary files. */
  public String getContent() {
    return content;
  }

  public void setContent(String content) {
    this.content = content;
  }
}
