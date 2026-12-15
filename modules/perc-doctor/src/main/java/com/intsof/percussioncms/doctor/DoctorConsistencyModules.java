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

import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixEngine;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixSummary;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/**
 * Curated CMS-integrity subset of the {@code PSRxFix} repository/DB fix modules backing the
 * unified Consistency experience (#8207).
 *
 * <p>The same list drives the {@code perc-doctor check-consistency} CLI command, the Admin Doctor
 * {@code check-consistency} command, and the legacy {@code POST /tasks/consistency} delegation in
 * {@code PSTaskManagementService}, so CLI, Web, and legacy callers report identical findings from
 * the same shared {@code PSRxFix} engine. Preview ({@code --dry-run} / {@code dryRun=true}) is the
 * diagnostic; explicit apply runs the same modules for real and re-verifies.
 *
 * <p>Fix operation names are matched case-insensitively against the engine listing at runtime, so
 * a renamed module degrades to "not available" instead of failing the whole check.
 */
public final class DoctorConsistencyModules {

  /** CLI + REST command token for CMS-integrity diagnostics over the curated RxFix subset. */
  public static final String COMMAND_NAME = "check-consistency";

  /**
   * Curated integrity fix operation names ({@code IPSFix#getOperation}), in run order: folder
   * structure first, then relationships, then orphaned payload data.
   */
  public static final List<String> CONSISTENCY_FIX_NAMES =
      List.of(
          "Fix orphaned folders",
          "Fix invalid folders",
          "Remove folder relationships where owner is not a folder",
          "Fix broken relationships",
          "Fix dangling associations",
          "Remove orphaned managed links.",
          "Fix orphaned slots",
          "Fix orphaned data");

  private DoctorConsistencyModules() {}

  /**
   * Intersect the curated list with the fix modules the engine actually offers.
   *
   * @param engine repository fix engine; never null
   * @return curated names present in the engine listing, in curated order; never null
   */
  public static List<String> resolveAvailable(DoctorRxFixEngine engine) {
    Objects.requireNonNull(engine, "engine");
    List<DoctorRxFixSummary> available = engine.listFixes();
    if (available == null || available.isEmpty()) {
      return List.of();
    }
    // Normalized lookup, but the returned names are the engine's exact operation
    // strings: downstream selection (`PSRxFix.Entry` matching) is case-sensitive.
    java.util.Map<String, String> offered = new java.util.LinkedHashMap<>();
    for (DoctorRxFixSummary summary : available) {
      if (summary != null && summary.getFixName() != null && !summary.getFixName().isBlank()) {
        offered.putIfAbsent(normalize(summary.getFixName()), summary.getFixName().trim());
      }
    }
    List<String> resolved = new ArrayList<>();
    for (String curated : CONSISTENCY_FIX_NAMES) {
      String exact = offered.get(normalize(curated));
      if (exact != null && !resolved.contains(exact)) {
        resolved.add(exact);
      }
    }
    return Collections.unmodifiableList(resolved);
  }

  /**
   * @param fixName candidate operation name; may be null
   * @return true when the name belongs to the curated consistency subset (case-insensitive)
   */
  public static boolean isConsistencyFix(String fixName) {
    if (fixName == null || fixName.isBlank()) {
      return false;
    }
    String wanted = normalize(fixName);
    for (String curated : CONSISTENCY_FIX_NAMES) {
      if (normalize(curated).equals(wanted)) {
        return true;
      }
    }
    return false;
  }

  private static String normalize(String value) {
    return value.trim().toLowerCase(Locale.ROOT);
  }
}
