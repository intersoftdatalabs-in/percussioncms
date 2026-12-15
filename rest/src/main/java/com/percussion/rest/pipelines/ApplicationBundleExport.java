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

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * Classic XML Application auxiliary-file bundle export. Carries the {@code PSXApplication} design
 * XML plus every auxiliary file referenced from the application's own root directory, serialized
 * as a zip archive ({@code application.xml} design document plus {@code files/}-prefixed
 * entries). The HTTP resource maps this to {@code application/zip} with a {@code
 * Content-Disposition} attachment named from {@link #getName()}.
 */
@Schema(description = "Pipeline application auxiliary-file bundle zip export")
public class ApplicationBundleExport {

  private String name;
  private byte[] zipBytes;

  /** No-arg constructor for JSON/XML deserialization. */
  public ApplicationBundleExport() {}

  /**
   * Creates a bundle export payload.
   *
   * @param name application name used for the download filename
   * @param zipBytes zip archive bytes ({@code application.xml} plus {@code files/} entries)
   */
  public ApplicationBundleExport(String name, byte[] zipBytes) {
    this.name = name;
    this.zipBytes = zipBytes;
  }

  /**
   * Unique application name used for the download filename.
   *
   * @return application name
   */
  @Schema(description = "Unique application name used for the download filename")
  public String getName() {
    return name;
  }

  /**
   * Sets the application name used for the download filename.
   *
   * @param name application name
   */
  public void setName(String name) {
    this.name = name;
  }

  /**
   * Zip archive bytes for the bundle.
   *
   * @return zip bytes, or {@code null} when no bundle was produced
   */
  @Schema(description = "Zip archive bytes (application.xml plus files/ entries)")
  public byte[] getZipBytes() {
    return zipBytes;
  }

  /**
   * Sets the zip archive bytes for the bundle.
   *
   * @param zipBytes zip bytes
   */
  public void setZipBytes(byte[] zipBytes) {
    this.zipBytes = zipBytes;
  }
}
