// REFACTORED: CP-JAVA11
/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
package com.percussion.pagemanagement.dao.impl;

import static org.apache.commons.lang3.Validate.notEmpty;
import static org.apache.commons.lang3.Validate.notNull;

import com.percussion.packages.shim.PSDefinitionSourceKind;
import com.percussion.packages.shim.PSDefinitionSourceNotFoundException;
import com.percussion.packages.shim.PSDefinitionSourceSelection;
import com.percussion.packages.shim.PSLegacyDefinitionXmlShim;
import com.percussion.packages.shim.PSLegacyDefinitionXmlDetector;
import com.percussion.packages.shim.PSModernPackageRootDefaults;
import com.percussion.pagemanagement.dao.IPSWidgetDao;
import com.percussion.pagemanagement.data.PSWidgetDefinition;
import com.percussion.server.PSServer;
import com.percussion.share.dao.PSFileDataRepository;
import com.percussion.share.dao.PSXmlFileDataRepository;
import com.percussion.share.service.exception.PSDataServiceException;
import java.io.File;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * Loads widget definitions from install {@code rxconfig/Widgets} (install Widget definition XML
 * wire format, materialised from modern packages by package-build emitters).
 *
 * <p><strong>Modern-only selection (ADR-004 / #2852 / parent #2632; Widget legacy path removed
 * #6440):</strong> each loaded definition id is classified via {@link
 * PSLegacyDefinitionXmlShim#selectDefinition} against modern package roots, and the shim is now
 * modern-only — {@link PSDefinitionSourceKind#MODERN_COMPONENT_PACKAGE} when a Component Package
 * Manifest is present for that id, otherwise a clear {@link PSDefinitionSourceNotFoundException}
 * (retired legacy is never selected). Selection kind is test-visible and logged. Install Widget
 * XML on disk is content only — it is never probed as a selection source.
 *
 * <p><strong>Default modern roots (#3130):</strong> when Spring property {@code
 * widgetDao.modernPackageRoots} is blank, roots are resolved from {@link
 * PSModernPackageRootDefaults#RELATIVE_MODERN_ROOTS_DIR} under {@code ${rxdeploydir}}, materializing
 * from the product classpath when that install tree is empty. Explicit path-separator lists still
 * override. Operators need not hand-edit Spring for H2 {@code qa-up} / product sample installs.
 *
 * <p>Content continues to load from the Widgets XML repository (install wire format materialised
 * from modern packages by package-build emitters). Selection records the modern-only source for
 * each id; ids without a modern manifest are logged clearly and left unclassified (no legacy
 * fallback).
 *
 * <p><strong>Metrics (#3131 / #3583 / #3738 / QA #5808; Widget legacy counters removed
 * #6440):</strong> cumulative modern selections ({@link #getModernSelectionCount()}), per-poll
 * kinds, and {@link #formatSelectionMetricsSummary()} keep their keys and log format minus the
 * retired {@code legacyWidgetXml} field. Reset with {@link #resetSelectionMetrics()} in tests /
 * probes only. Product/H2 zero-legacy-selection: {@code
 * PSProductPackageRootSelectionEvidence} plus {@code PSWidgetDaoProductH2ZeroLegacySelectionTest}
 * assert {@code MODERN_COMPONENT_PACKAGE} for product widgets.
 *
 * <p>Paths use portable {@link Path} / {@link File#pathSeparator} for multi-root lists.
 */
@Component("widgetDao")
@Lazy
public class PSWidgetDao
    extends PSXmlFileDataRepository<PSWidgetDao.PSWidgetDefinitionData, PSWidgetDefinition>
    implements IPSWidgetDao {

  public static class PSWidgetDefinitionData {
    protected Map<String, PSWidgetDefinition> widgetDefinitionsMap = new LinkedHashMap<>();

    protected void add(PSWidgetDefinition def) {
      notNull(def);
      notEmpty(def.getId());
      widgetDefinitionsMap.put(def.getId(), def);
    }
  }

  /** Last modern-only selection kind recorded by {@link #selectDefinitionSource(String)} or poll. */
  private final AtomicReference<PSDefinitionSourceKind> lastSelectionKind =
      new AtomicReference<>();

  /** Per-definition selection kinds from the most recent repository poll / update. */
  private final AtomicReference<Map<String, PSDefinitionSourceKind>> selectionKindsById =
      new AtomicReference<>(Map.of());

  /**
   * Last report-only legacy definition-XML detection under {@code ${rxdeploydir}} (slice #7557,
   * parent #2626). Set only when a poll leaves ids unclassified; null when no detection has run.
   * Test-visible like {@link #getSelectionKindsById()}.
   */
  private final AtomicReference<PSLegacyDefinitionXmlDetector.Report> lastLegacyDetection =
      new AtomicReference<>();

  /**
   * Cumulative modern-first selections (process lifetime of this bean). Incremented by successful
   * {@link #selectDefinitionSource(String)} and by each id classified during repository poll.
   */
  private final AtomicLong modernSelectionCount = new AtomicLong();

  /** Modern package roots consulted for modern-only selection (empty = ids fail clearly until roots are configured). */
  private volatile List<Path> modernPackageRoots = List.of();

  /**
   * When true, {@link #setModernPackageRoots(List)} was used (tests / programmatic); skip re-apply
   * from Spring property defaults.
   */
  private volatile boolean modernRootsProgrammatic;

  /** Raw Spring property for modern roots (blank ⇒ product defaults). */
  private volatile String modernPackageRootsProperty = "";

  /** Install root from {@code ${rxdeploydir}} for default modern-root discovery. */
  private volatile Path rxDeployDir;

  public PSWidgetDao() {
    super(PSWidgetDefinition.class);
  }

  @Override
  protected synchronized PSWidgetDefinitionData update(Set<PSFileDataRepository.PSFileEntry> files)
      throws IOException {
    notNull(files, "files");
    var data = new PSWidgetDefinitionData();
    for (var fe : files) {
      try {
        var wd = fileToObject(fe);
        wd.setId(fe.getId());
        data.add(wd);
      } catch (Exception e) {
        log.error("Failed to parse widget definition: {}", fe.getFileName(), e);
      }
    }
    recordSelectionKinds(data);
    return data;
  }

  /**
   * Classify every loaded widget id with modern-only selection and publish metrics.
   *
   * @param data loaded widget definitions (non-null)
   */
  private void recordSelectionKinds(PSWidgetDefinitionData data) {
    List<Path> modernRoots = modernPackageRoots;
    Map<String, PSDefinitionSourceKind> kinds = new LinkedHashMap<>();
    PSDefinitionSourceKind last = null;
    int modernCount = 0;
    for (String id : data.widgetDefinitionsMap.keySet()) {
      try {
        PSDefinitionSourceSelection selection =
            PSLegacyDefinitionXmlShim.selectDefinition(id, modernRoots);
        kinds.put(id, selection.getKind());
        last = selection.getKind();
        modernCount++;
        if (log.isDebugEnabled()) {
          log.debug(
              "Widget definition single-source id={} kind={} path={}",
              id,
              selection.getKind(),
              selection.getPrimaryPath().map(Path::toString).orElse(""));
        }
      } catch (PSDefinitionSourceNotFoundException e) {
        // Modern-only selection (#2852; Widget legacy path removed #6440): the id has no
        // modern manifest, so it stays unclassified. The failure is logged clearly
        // (retired legacy is never selected).
        log.warn(
            "Widget definition has no modern component package for loaded id '{}': {}",
            id,
            e.getMessage());
      }
    }
    selectionKindsById.set(Collections.unmodifiableMap(kinds));
    if (last != null) {
      lastSelectionKind.set(last);
    }
    if (modernCount > 0) {
      modernSelectionCount.addAndGet(modernCount);
    }
    if (!kinds.isEmpty()) {
      log.info(
          "Widget definition single-source selection: modern={}, total={}, cumulativeModern={}",
          modernCount,
          kinds.size(),
          modernSelectionCount.get());
    }
    detectLegacyDefinitionXml(data, kinds);
  }

  /**
   * Report-only, fail-open legacy definition-XML detection at startup / repository poll (slice
   * #7557, parent #2626).
   *
   * <p>Runs only when the poll just left loaded ids unclassified (no modern package) and an
   * install root is known. Names the legacy files still on disk and links the upgrade procedure
   * via {@link PSLegacyDefinitionXmlDetector.Report#formatGuidance()}. Never changes poll
   * outcome: detector I/O trouble degrades to a debug log and startup continues.
   *
   * @param data loaded widget definitions (non-null)
   * @param kinds ids classified modern by this poll (non-null)
   */
  private void detectLegacyDefinitionXml(
      PSWidgetDefinitionData data, Map<String, PSDefinitionSourceKind> kinds) {
    List<String> unclassified = new ArrayList<>();
    for (String id : data.widgetDefinitionsMap.keySet()) {
      if (!kinds.containsKey(id)) {
        unclassified.add(id);
      }
    }
    if (unclassified.isEmpty() || rxDeployDir == null) {
      return;
    }
    try {
      PSLegacyDefinitionXmlDetector.Report report =
          PSLegacyDefinitionXmlDetector.scan(rxDeployDir);
      lastLegacyDetection.set(report);
      if (!report.isClean()) {
        log.warn(
            "Widget definitions without a modern component package ({} id(s), e.g. '{}'). {}",
            unclassified.size(),
            unclassified.get(0),
            report.formatGuidance());
      }
    } catch (Exception e) {
      // Fail-open: detection must never break startup or the repository poll.
      log.debug("Legacy definition-XML detection skipped (fail-open): {}", e.toString());
    }
  }

  /**
   * Outcome of an on-demand re-scan: the report to serve plus whether it came from a fresh scan.
   *
   * <p>{@code fresh=false} means the scan was not possible (no install root) or failed and the
   * report is the last-known cached one (possibly null) — the fail-open fallback. Callers that
   * surface the report to operators should mark the fallback (e.g. a {@code stale} flag) instead
   * of presenting it as a fresh result.
   *
   * @param report the fresh report, or the last-known cached report / null when no scan ran
   * @param fresh true when {@code report} was produced by the scan just attempted
   */
  public record RescanOutcome(PSLegacyDefinitionXmlDetector.Report report, boolean fresh) {}

  /**
   * On-demand, report-only re-scan of legacy definition XML under {@code ${rxdeploydir}} (parent
   * #2626, operator status REST slice), reporting whether the scan itself succeeded.
   *
   * <p>Refreshes {@link #getLastLegacyDetection()} on success and returns the fresh report with
   * {@code fresh=true}. Fail-open like the poll-time detection: when no install root is
   * configured, or detector I/O fails, the last known report (possibly null) is returned with
   * {@code fresh=false} and nothing is thrown.
   *
   * @return outcome (never null; {@code report} may be null when no scan was possible)
   */
  public RescanOutcome tryRescanLegacyDefinitionXml() {
    Path root = rxDeployDir;
    if (root == null) {
      log.debug("Legacy definition-XML re-scan skipped (fail-open): no install root configured");
      return new RescanOutcome(lastLegacyDetection.get(), false);
    }
    try {
      PSLegacyDefinitionXmlDetector.Report report =
          PSLegacyDefinitionXmlDetector.scan(root);
      lastLegacyDetection.set(report);
      return new RescanOutcome(report, true);
    } catch (Exception e) {
      // Fail-open: an operator status read must never fail because a scan failed.
      log.debug("Legacy definition-XML re-scan skipped (fail-open): {}", e.toString());
      return new RescanOutcome(lastLegacyDetection.get(), false);
    }
  }

  /**
   * On-demand, report-only re-scan of legacy definition XML under {@code ${rxdeploydir}} (parent
   * #2626, operator status REST slice).
   *
   * <p>Refreshes {@link #getLastLegacyDetection()} and returns the fresh report. Fail-open like
   * the poll-time detection: when no install root is configured, or detector I/O fails, the last
   * known report (possibly null) is returned and nothing is thrown. Callers that need to tell a
   * fresh result from a fail-open fallback apart should prefer {@link
   * #tryRescanLegacyDefinitionXml()}.
   *
   * @return fresh report, or the last known report / null when no scan was possible
   */
  public PSLegacyDefinitionXmlDetector.Report rescanLegacyDefinitionXml() {
    return tryRescanLegacyDefinitionXml().report();
  }

  /**
   * Modern-only selection for a single definition id (#2852; Widget legacy path removed #6440).
   * Updates {@link #getLastSelectionKind()}. Fails clearly when no modern package is present
   * (retired legacy XML is never loaded; nothing is invented).
   *
   * @param definitionId non-blank widget definition id
   * @return selection result (never null; always modern)
   * @throws PSDefinitionSourceNotFoundException when no modern package exists for the id
   * @throws IllegalArgumentException when {@code definitionId} is blank
   */
  public PSDefinitionSourceSelection selectDefinitionSource(String definitionId)
      throws PSDefinitionSourceNotFoundException {
    PSDefinitionSourceSelection selection =
        PSLegacyDefinitionXmlShim.selectDefinition(
            definitionId, modernPackageRoots);
    lastSelectionKind.set(selection.getKind());
    modernSelectionCount.incrementAndGet();
    log.debug(
        "Widget selectDefinitionSource id={} kind={}", definitionId, selection.getKind());
    return selection;
  }

  /**
   * Source kind chosen by the most recent {@link #selectDefinitionSource(String)} or repository
   * poll that classified at least one definition.
   *
   * @return last kind, or {@code null} if nothing has been selected yet
   */
  public PSDefinitionSourceKind getLastSelectionKind() {
    return lastSelectionKind.get();
  }

  /**
   * Per-id selection kinds from the most recent repository {@code update} / poll.
   *
   * @return unmodifiable map (never null; may be empty)
   */
  public Map<String, PSDefinitionSourceKind> getSelectionKindsById() {
    return selectionKindsById.get();
  }

  /**
   * Cumulative count of modern component-package selections since construction or last {@link
   * #resetSelectionMetrics()}.
   *
   * @return non-negative count
   */
  public long getModernSelectionCount() {
    return modernSelectionCount.get();
  }

  /**
   * Total modern-only selections counted ({@link #getModernSelectionCount()}).
   *
   * @return non-negative count
   */
  public long getTotalSelectionCount() {
    return modernSelectionCount.get();
  }

  /**
   * Snapshot of cumulative modern-only selection counters for CI assertions and support probes.
   *
   * <p>Keys: {@code modern}, {@code total}. Never null. The retired {@code legacyWidgetXml}
   * key was removed with the Widget legacy path (#6440).
   *
   * @return unmodifiable map of counter name → value
   */
  public Map<String, Long> getSelectionMetricsSnapshot() {
    long modern = modernSelectionCount.get();
    Map<String, Long> snap = new LinkedHashMap<>(4);
    snap.put("modern", modern);
    snap.put("total", modern);
    return Collections.unmodifiableMap(snap);
  }

  /**
   * Single-line ops / log summary of modern-only selection metrics (parity with INFO poll line and
   * WebUI {@code GadgetRegistry} single-load summary).
   *
   * @return never blank
   */
  public String formatSelectionMetricsSummary() {
    Map<String, Long> snap = getSelectionMetricsSnapshot();
    PSDefinitionSourceKind last = lastSelectionKind.get();
    return String.format(
        "Widget definition single-source selection metrics: modern=%d, total=%d, lastKind=%s, lastPollIds=%d",
        snap.get("modern"),
        snap.get("total"),
        last != null ? last.name() : "none",
        selectionKindsById.get().size());
  }

  /**
   * Resets cumulative selection counters and last-kind / last-poll maps. Intended for unit tests and
   * support probes — not a normal runtime control plane.
   */
  public void resetSelectionMetrics() {
    modernSelectionCount.set(0L);
    lastSelectionKind.set(null);
    selectionKindsById.set(Map.of());
    lastLegacyDetection.set(null);
  }

  /**
   * Last report-only legacy definition-XML detection under {@code ${rxdeploydir}} (slice #7557).
   * Set when a poll left loaded ids unclassified; null when no detection has run (all ids
   * modern, or no install root configured).
   *
   * @return last detection report, or null if none ran yet
   */
  public PSLegacyDefinitionXmlDetector.Report getLastLegacyDetection() {
    return lastLegacyDetection.get();
  }

  /**
   * Modern package roots used for modern-only selection (directories that may contain {@code
   * component-package.json} or nested {@code widgets/&lt;id&gt;/component-package.json}).
   *
   * @return unmodifiable list (never null)
   */
  public List<Path> getModernPackageRoots() {
    return modernPackageRoots;
  }

  /**
   * Sets modern package roots for modern-only selection (programmatic / tests). Disables product
   * default re-apply until a new Spring property is injected.
   *
   * @param roots package root directories; {@code null} or empty means modern-only selection
   *     cannot resolve (ids fail clearly until modern roots are configured)
   */
  public void setModernPackageRoots(List<Path> roots) {
    modernRootsProgrammatic = true;
    if (roots == null || roots.isEmpty()) {
      this.modernPackageRoots = List.of();
      return;
    }
    List<Path> normalized = new ArrayList<>(roots.size());
    for (Path p : roots) {
      if (p != null) {
        normalized.add(p.toAbsolutePath().normalize());
      }
    }
    this.modernPackageRoots = List.copyOf(normalized);
  }

  /**
   * Spring property: modern package roots as a {@link File#pathSeparator}-separated list of paths
   * (portable on Windows/Unix). Blank default uses product install discovery under {@link
   * PSModernPackageRootDefaults#RELATIVE_MODERN_ROOTS_DIR} (with classpath materialize when empty)
   * so H2 qa-up / product installs are modern-first without manual surgery (#3130).
   *
   * @param rootsProperty path list or blank
   */
  @Value("${widgetDao.modernPackageRoots:}")
  public void setModernPackageRootsProperty(String rootsProperty) {
    modernRootsProgrammatic = false;
    this.modernPackageRootsProperty = rootsProperty != null ? rootsProperty : "";
    applyModernPackageRoots();
  }

  /**
   * Install root used for default modern package root discovery when the Spring property is blank.
   *
   * @param rxDeployDirPath {@code ${rxdeploydir}} value
   */
  @Value("${rxdeploydir}")
  public void setRxDeployDir(String rxDeployDirPath) {
    if (rxDeployDirPath == null || rxDeployDirPath.isBlank()) {
      this.rxDeployDir = null;
    } else {
      this.rxDeployDir = Path.of(rxDeployDirPath).toAbsolutePath().normalize();
    }
    applyModernPackageRoots();
  }

  /**
   * Re-resolves {@link #modernPackageRoots} from the Spring property and/or product defaults unless
   * roots were set programmatically via {@link #setModernPackageRoots(List)}.
   */
  private void applyModernPackageRoots() {
    if (modernRootsProgrammatic) {
      return;
    }
    try {
      ClassLoader cl = Thread.currentThread().getContextClassLoader();
      if (cl == null) {
        cl = PSWidgetDao.class.getClassLoader();
      }
      this.modernPackageRoots =
          PSModernPackageRootDefaults.resolve(modernPackageRootsProperty, rxDeployDir, cl);
      if (log.isInfoEnabled() && !modernPackageRoots.isEmpty()) {
        Path defaultDir =
            rxDeployDir != null
                ? rxDeployDir
                    .resolve(PSModernPackageRootDefaults.RELATIVE_MODERN_ROOTS_DIR)
                    .toAbsolutePath()
                    .normalize()
                : null;
        log.info(
            "Widget modern-only package roots ({}): defaultDir={}, resolvedRoots={}, count={}",
            modernPackageRootsProperty == null || modernPackageRootsProperty.isBlank()
                ? "product-default"
                : "explicit",
            defaultDir != null
                ? defaultDir
                : PSModernPackageRootDefaults.RELATIVE_MODERN_ROOTS_DIR,
            modernPackageRoots,
            modernPackageRoots.size());
      }
    } catch (IOException e) {
      log.warn(
          "Failed to resolve widgetDao.modernPackageRoots defaults; modern-only selection cannot resolve until roots are configured",
          e);
      this.modernPackageRoots = List.of();
    }
  }

  @Override
  public PSWidgetDefinition find(String id) throws PSDataServiceException {
    return getData().widgetDefinitionsMap.get(id);
  }

  @Override
  public List<PSWidgetDefinition> findAll() throws PSDataServiceException {
    return new ArrayList<>(getData().widgetDefinitionsMap.values());
  }

  @Override
  public PSWidgetDefinition save(PSWidgetDefinition object)
      throws com.percussion.share.dao.IPSGenericDao.SaveException {
    throw new UnsupportedOperationException("save is not yet supported");
  }

  public void delete(String id) throws com.percussion.share.dao.IPSGenericDao.DeleteException {
    throw new UnsupportedOperationException("delete is not yet supported");
  }

  @Override
  public void remove(PSWidgetDefinition object) throws PSDataServiceException {
    if (object != null) remove(object.getId());
  }

  @Override
  public void remove(String id) throws PSDataServiceException {
    delete(id);
  }

  @Override
  public String getBaseConfigDir() {
    var fullPath = getRepositoryDirectory().replace('\\', '/');
    var rxDir = PSServer.getRxDir().getPath().replace('\\', '/');
    var path = StringUtils.removeStart(fullPath, rxDir);
    path = StringUtils.removeStart(path, "/");
    return path;
  }

  @Override
  @Value("${rxdeploydir}/rxconfig/Widgets")
  public void setRepositoryDirectory(String widgetsRepositoryDirectory) {
    super.setRepositoryDirectory(widgetsRepositoryDirectory);
  }
}
