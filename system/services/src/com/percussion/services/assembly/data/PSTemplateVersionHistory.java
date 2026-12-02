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
package com.percussion.services.assembly.data;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

/**
 * In-memory ordered version history for one assembly template (#7546).
 *
 * <p>Holds the {@link PSTemplateVersion} snapshots recorded for a single template id in ascending
 * revision order and backs the "view version history", "compare against a previous template
 * version", and "audit trail (who did what)" views. Recording rejects snapshots for a different
 * template and non-monotonic revisions so a corrupted sequence fails fast instead of presenting a
 * misleading history.
 *
 * <p>This container is intentionally persistence-free: the durable version store plus restore and
 * compare endpoints are follow-on slices on #7546. The per-save audit rows emitted alongside (see
 * {@code PSTemplateVersionRecorder}, DESN-2901/2902) already let operators reconstruct who saved
 * which version via the existing audit-log REST query.
 */
public final class PSTemplateVersionHistory {

  private final long templateId;
  private final List<PSTemplateVersion> versions = new ArrayList<>();

  /**
   * Start a history for one template.
   *
   * @param templateId template row id ({@code TEMPLATE_ID})
   */
  public PSTemplateVersionHistory(long templateId) {
    this.templateId = templateId;
  }

  /**
   * Append a snapshot. The snapshot must belong to this history's template and its revision must
   * be greater than every revision recorded so far.
   *
   * @param snapshot snapshot to append, never {@code null}
   * @throws IllegalArgumentException when the snapshot is for another template or its revision is
   *     not newer than the latest recorded revision
   */
  public void record(PSTemplateVersion snapshot) {
    Objects.requireNonNull(snapshot, "snapshot");
    if (snapshot.getTemplateId() != templateId) {
      throw new IllegalArgumentException(
          "snapshot templateId " + snapshot.getTemplateId() + " does not match history " + templateId);
    }
    var latest = latest().orElse(null);
    if (latest != null && snapshot.getVersionNumber() <= latest.getVersionNumber()) {
      throw new IllegalArgumentException(
          "snapshot version "
              + snapshot.getVersionNumber()
              + " is not newer than latest recorded version "
              + latest.getVersionNumber());
    }
    versions.add(snapshot);
  }

  /**
   * Newest recorded snapshot.
   *
   * @return newest snapshot, or empty when nothing recorded yet
   */
  public Optional<PSTemplateVersion> latest() {
    if (versions.isEmpty()) {
      return Optional.empty();
    }
    return Optional.of(versions.get(versions.size() - 1));
  }

  /**
   * Find a recorded revision.
   *
   * @param versionNumber 1-based revision
   * @return matching snapshot, or empty when not recorded
   */
  public Optional<PSTemplateVersion> findByVersion(int versionNumber) {
    return versions.stream().filter(v -> v.getVersionNumber() == versionNumber).findFirst();
  }

  /**
   * All recorded snapshots in ascending revision order.
   *
   * @return unmodifiable view, never {@code null}
   */
  public List<PSTemplateVersion> versions() {
    return Collections.unmodifiableList(versions);
  }

  /**
   * Number of recorded revisions.
   *
   * @return revision count
   */
  public int size() {
    return versions.size();
  }

  /**
   * Field-level change notes between two recorded revisions.
   *
   * @param fromVersion older revision, must be recorded
   * @param toVersion newer revision, must be recorded
   * @return change notes from the older to the newer snapshot, never {@code null}
   * @throws IllegalArgumentException when either revision is not recorded
   */
  public List<String> compare(int fromVersion, int toVersion) {
    var from =
        findByVersion(fromVersion)
            .orElseThrow(
                () -> new IllegalArgumentException("version " + fromVersion + " is not recorded"));
    var to =
        findByVersion(toVersion)
            .orElseThrow(
                () -> new IllegalArgumentException("version " + toVersion + " is not recorded"));
    return to.summarizeChangesSince(from);
  }

  /**
   * One audit-trail line per recorded revision ("who did what to each template version").
   *
   * @return lines newest last, never {@code null}
   */
  public List<String> auditTrailLines() {
    var lines = new ArrayList<String>();
    PSTemplateVersion previous = null;
    for (var current : versions) {
      var changes = current.summarizeChangesSince(previous);
      var summary = changes.isEmpty() ? "no observable changes" : String.join("; ", changes);
      lines.add(
          "v"
              + current.getVersionNumber()
              + " by "
              + current.getActor()
              + " at "
              + current.getCapturedAt()
              + ": "
              + summary);
      previous = current;
    }
    return lines;
  }
}
