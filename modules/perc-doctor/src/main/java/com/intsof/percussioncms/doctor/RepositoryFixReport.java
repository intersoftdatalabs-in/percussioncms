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
package com.intsof.percussioncms.doctor;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * Outcome of one repository fix module under {@code fix-repository} (preview or apply).
 */
public final class RepositoryFixReport {

  /** Outcome of a single fix. */
  public enum FixStatus {
    /** Preview only: the fix would run, nothing touched the database. */
    WOULD_RUN,
    /** Apply ran and the runner reported success. */
    OK,
    /** Apply ran and the runner reported failure. */
    FAILED
  }

  private final String fixName;
  private final boolean preview;
  private final FixStatus status;
  private final List<String> detail;

  /**
   * Constructs a new instance.
   *
   * @param fixName user-visible operation name; never blank
   * @param preview true when this report came from a {@code --dry-run} preview
   * @param status outcome; never null
   * @param detail human-readable detail lines (runner output excerpt); may be empty
   */
  public RepositoryFixReport(
      String fixName, boolean preview, FixStatus status, List<String> detail) {
    if (fixName == null || fixName.isBlank()) {
      throw new IllegalArgumentException("fixName is required");
    }
    this.fixName = fixName.trim();
    this.preview = preview;
    this.status = Objects.requireNonNull(status, "status");
    this.detail = detail == null ? List.of() : List.copyOf(detail);
  }

  /**
   * Returns the value.
   *
   * @return user-visible operation name
   */
  public String getFixName() {
    return fixName;
  }

  /**
   * Returns the value.
   *
   * @return true for a {@code --dry-run} preview report
   */
  public boolean isPreview() {
    return preview;
  }

  /**
   * Returns the value.
   *
   * @return outcome
   */
  public FixStatus getStatus() {
    return status;
  }

  /**
   * Returns the value.
   *
   * @return detail lines, never null
   */
  public List<String> getDetail() {
    return detail;
  }

  /**
   * Convenience for building single-line detail reports.
   *
   * @param fixName user-visible operation name
   * @param preview preview flag
   * @param status outcome
   * @param line single detail line
   * @return report
   */
  public static RepositoryFixReport of(
      String fixName, boolean preview, FixStatus status, String line) {
    List<String> detail = new ArrayList<>();
    if (line != null && !line.isBlank()) {
      detail.add(line);
    }
    return new RepositoryFixReport(fixName, preview, status, detail);
  }
}
