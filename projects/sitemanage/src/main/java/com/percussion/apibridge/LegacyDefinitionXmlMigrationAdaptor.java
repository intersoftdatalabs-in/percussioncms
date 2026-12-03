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
package com.percussion.apibridge;

import static com.percussion.webservices.PSWebserviceUtils.getUserRoles;

import com.percussion.packages.shim.PSLegacyDefinitionXmlDetector;
import com.percussion.pagemanagement.dao.impl.PSWidgetDao;
import com.percussion.rest.migration.ILegacyDefinitionXmlMigrationAdaptor;
import com.percussion.rest.migration.LegacyDefinitionXmlFinding;
import com.percussion.rest.migration.LegacyDefinitionXmlStatus;
import com.percussion.system.utils.PSSiteManageBean;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.function.Supplier;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;

/**
 * sitemanage apibridge adaptor for the operator legacy definition-XML migration status (parent
 * #2626).
 *
 * <p>Read-only glue over the report-only {@link PSLegacyDefinitionXmlDetector} state held by
 * {@link PSWidgetDao}: the last poll-time detection is reused unless the caller forces a fresh
 * on-demand scan (which itself is fail-open in the DAO). Nothing here migrates, converts, or
 * deletes; the shim stays untouched (removal is M2-gated via #5808).
 *
 * <p>AuthZ: requires the {@code Admin} role on every method. Unauthorized callers receive {@link
 * SecurityException} (mapped to HTTP 403 by {@code LegacyDefinitionXmlMigrationResource}).
 */
@PSSiteManageBean
@Lazy
public class LegacyDefinitionXmlMigrationAdaptor implements ILegacyDefinitionXmlMigrationAdaptor {

  private static final Logger log = LogManager.getLogger(LegacyDefinitionXmlMigrationAdaptor.class);

  /** Max findings named inline in the status; the rest are counted ({@code findingsTruncated}). */
  public static final int MAX_LISTED_FINDINGS = 25;

  private final PSWidgetDao widgetDao;
  private final Supplier<List<String>> userRolesSupplier;

  @Autowired
  public LegacyDefinitionXmlMigrationAdaptor(PSWidgetDao widgetDao) {
    this(widgetDao, () -> getUserRoles());
  }

  /** Package-visible constructor for isolated unit tests. */
  LegacyDefinitionXmlMigrationAdaptor(
      PSWidgetDao widgetDao, Supplier<List<String>> userRolesSupplier) {
    this.widgetDao = Objects.requireNonNull(widgetDao, "widgetDao");
    this.userRolesSupplier = Objects.requireNonNull(userRolesSupplier, "userRolesSupplier");
  }

  @Override
  public LegacyDefinitionXmlStatus getStatus(boolean rescan) {
    requireAdmin();
    PSLegacyDefinitionXmlDetector.Report report;
    String source;
    boolean stale = false;
    if (rescan) {
      PSWidgetDao.RescanOutcome outcome = widgetDao.tryRescanLegacyDefinitionXml();
      report = outcome.report();
      source = "ON_DEMAND";
      stale = report != null && !outcome.fresh();
    } else {
      report = widgetDao.getLastLegacyDetection();
      source = "LAST_POLL";
      if (report == null) {
        // One fail-open scan so a fresh operator read still answers instead of
        // detectionRan=false on first touch after a clean startup.
        PSWidgetDao.RescanOutcome outcome = widgetDao.tryRescanLegacyDefinitionXml();
        report = outcome.report();
        source = "ON_DEMAND";
        stale = report != null && !outcome.fresh();
      }
    }
    return toStatus(report, source, stale);
  }

  private LegacyDefinitionXmlStatus toStatus(
      PSLegacyDefinitionXmlDetector.Report report, String source, boolean stale) {
    LegacyDefinitionXmlStatus status = new LegacyDefinitionXmlStatus();
    status.setGeneratedAt(Instant.now());
    if (report == null) {
      status.setDetectionRan(false);
      status.setDetectionSource("UNAVAILABLE");
      status.setClean(true);
      status.setGuidanceDocIds(List.of(PSLegacyDefinitionXmlDetector.UPGRADE_DOC_ID));
      status.setSummary(
          "No legacy definition-XML detection has run and no scan was possible"
              + " (no install root configured). Retry with rescan=true once deployed.");
      status.setFindings(List.of());
      status.setFindingsTruncated(false);
      log.debug("Legacy definition-XML status: no detection available (source={})", source);
      return status;
    }
    status.setDetectionRan(true);
    status.setDetectionSource(source);
    status.setStale(stale);
    status.setClean(report.isClean());
    status.setLegacyFileCount(report.legacyFileCount());
    status.setMalformedFileCount(report.malformed().size());
    status.setWidgetCount(
        (int) report.legacy().stream()
            .filter(f -> f.kind() == PSLegacyDefinitionXmlDetector.Kind.WIDGET).count());
    status.setPageCount(
        (int) report.legacy().stream()
            .filter(f -> f.kind() == PSLegacyDefinitionXmlDetector.Kind.PAGE).count());
    status.setGadgetCount(
        (int) report.legacy().stream()
            .filter(f -> f.kind() == PSLegacyDefinitionXmlDetector.Kind.GADGET).count());
    status.setOtherXmlCount(report.otherXmlCount());
    status.setGuidanceDocIds(List.of(PSLegacyDefinitionXmlDetector.UPGRADE_DOC_ID));
    String summary = formatSummary(report);
    if (stale) {
      summary +=
          " On-demand scan failed; showing last-known detection — retry with rescan=true.";
    }
    status.setSummary(summary);
    List<LegacyDefinitionXmlFinding> all = new ArrayList<>(report.legacy().size()
        + report.malformed().size());
    for (PSLegacyDefinitionXmlDetector.Finding finding : report.legacy()) {
      all.add(new LegacyDefinitionXmlFinding(
          finding.kind().name(), finding.xmlPath().toString(), false));
    }
    for (PSLegacyDefinitionXmlDetector.Finding finding : report.malformed()) {
      all.add(new LegacyDefinitionXmlFinding(
          finding.kind().name(), finding.xmlPath().toString(), true));
    }
    if (all.size() > MAX_LISTED_FINDINGS) {
      status.setFindings(List.copyOf(all.subList(0, MAX_LISTED_FINDINGS)));
      status.setFindingsTruncated(true);
    } else {
      status.setFindings(List.copyOf(all));
      status.setFindingsTruncated(false);
    }
    return status;
  }

  private static String formatSummary(PSLegacyDefinitionXmlDetector.Report report) {
    if (report.isClean()) {
      return "Clean: no legacy Widget / Page / Gadget definition XML under the scanned root"
          + " (" + report.otherXmlCount() + " unrelated .xml ignored). No operator action needed.";
    }
    long widgets = report.legacy().stream()
        .filter(f -> f.kind() == PSLegacyDefinitionXmlDetector.Kind.WIDGET).count();
    long pages = report.legacy().stream()
        .filter(f -> f.kind() == PSLegacyDefinitionXmlDetector.Kind.PAGE).count();
    long gadgets = report.legacy().stream()
        .filter(f -> f.kind() == PSLegacyDefinitionXmlDetector.Kind.GADGET).count();
    return "Legacy definition XML still on disk: " + report.legacyFileCount()
        + " legacy file(s) (Widget=" + widgets + " Page=" + pages + " Gadget=" + gadgets + "), "
        + report.malformed().size() + " malformed file(s). Convert with the perc-packages"
        + " compilers, then remove only the converted XML. No files were changed by this check.";
  }

  private void requireAdmin() {
    List<String> roles = userRolesSupplier.get();
    if (roles == null || !roles.contains("Admin")) {
      throw new SecurityException("Admin role required to access migration status tools");
    }
  }
}
