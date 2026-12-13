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

/**
 * Raw bytes for the File Explorer download endpoint. Not a wire DTO — the
 * resource streams {@link #getBytes()} as {@code application/octet-stream}
 * with a {@code Content-Disposition} attachment filename.
 */
public class FileExplorerDownload {

  private final String fileName;
  private final String contentType;
  private final byte[] bytes;

  public FileExplorerDownload(String fileName, String contentType, byte[] bytes) {
    this.fileName = fileName;
    this.contentType = contentType;
    this.bytes = bytes;
  }

  /** Attachment filename (single segment, never a path). */
  public String getFileName() {
    return fileName;
  }

  /** MIME type probed on the server; never client-supplied. */
  public String getContentType() {
    return contentType;
  }

  public byte[] getBytes() {
    return bytes;
  }
}
