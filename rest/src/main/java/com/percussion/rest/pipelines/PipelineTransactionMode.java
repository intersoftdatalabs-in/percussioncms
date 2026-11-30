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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.rest.pipelines;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;
import java.util.Locale;

/**
 * Native IR write for the pipeline transaction scope (TXN-01 per-row vs all-rows-together
 * atomicity, TXN-02 multi-table writes in one transaction when configured). The mode vocabulary
 * is closed: {@code none} (each plan auto-commits), {@code row} (each plan commits in its own
 * explicit transaction), {@code all} (all plans share one connection/transaction; any failure
 * rolls back all). Persist is update-kind resources only; unknown modes fail closed with 400
 * (never a silent degrade), and classic XML Applications are not rewritten.
 */
@XmlRootElement(name = "PipelineTransactionMode")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Native pipeline transaction scope (none, row, or all) for update-kind resources")
public class PipelineTransactionMode {

  /** Each mutation plan auto-commits independently (default when unset). */
  public static final String MODE_NONE = "none";

  /** Each mutation plan runs in its own explicit transaction (commit per plan). */
  public static final String MODE_ROW = "row";

  /** All mutation plans share one connection/transaction; any failure rolls back all. */
  public static final String MODE_ALL = "all";

  /** Closed mode vocabulary, in display order. */
  public static final List<String> MODES = List.of(MODE_NONE, MODE_ROW, MODE_ALL);

  /**
   * Transaction scope mode (TXN-01/TXN-02). Case and surrounding whitespace are normalized on
   * persist; blank or unknown values fail closed with 400.
   */
  @Schema(description = "Transaction scope: none, row, or all", allowableValues = {"none", "row", "all"})
  private String mode;

  public String getMode() {
    return mode;
  }

  public void setMode(String mode) {
    this.mode = mode;
  }

  /**
   * Normalize a raw mode token for comparison or persist: trimmed and lower-cased. A {@code
   * null} input stays {@code null} so required-field validation can name it.
   *
   * @param raw raw mode token, may be {@code null}
   * @return normalized token, or {@code null} when the input is {@code null}
   */
  public static String normalizeMode(String raw) {
    if (raw == null) {
      return null;
    }
    return raw.trim().toLowerCase(Locale.ROOT);
  }

  /**
   * True when the raw token is a member of the closed vocabulary after normalization.
   *
   * @param raw raw mode token, may be {@code null}
   * @return {@code true} for {@code none}, {@code row}, or {@code all} (any case/whitespace)
   */
  public static boolean isKnownMode(String raw) {
    return MODES.contains(normalizeMode(raw));
  }

  /**
   * Fail-fast REST-layer shape check before the adaptor path guard. Blank modes fail closed
   * (missing scope is never persisted as a silent default); unknown modes fail closed naming the
   * allowed vocabulary. The null-body rejection lives in the resource so the 400 message names
   * the body.
   */
  public void requireWriteFields() {
    String normalized = normalizeMode(mode);
    if (normalized == null || normalized.isEmpty()) {
      throw new IllegalArgumentException("Transaction mode is required (none, row, or all)");
    }
    if (!MODES.contains(normalized)) {
      throw new IllegalArgumentException(
          "Unknown transaction mode: " + mode.trim() + " (allowed: none, row, all)");
    }
  }
}
