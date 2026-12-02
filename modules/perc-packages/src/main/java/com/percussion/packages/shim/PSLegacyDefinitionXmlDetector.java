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

package com.percussion.packages.shim;

import java.io.IOException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

/**
 * Report-only, fail-open detector for customer legacy Widget / Page / Gadget definition XML
 * (parent #2626, slice #7557).
 *
 * <p>The runtime selection shim ({@link PSLegacyDefinitionXmlShim}) is modern-only and fails
 * closed per id. This detector is the complementary <strong>operator guidance</strong> path: it
 * names the legacy files still on disk and links the upgrade procedure instead of leaving the
 * operator with only a per-id retired-legacy error. It performs <strong>no data migration</strong>
 * and never changes startup outcome — callers keep starting (fail-open) and log the report.
 *
 * <p>Scanned locations under a single install / package root (both install and package-staging
 * layouts, portable {@link Path} segments only):
 *
 * <ul>
 *   <li>{@code rxconfig/Widgets}, {@code rxconfig/Pages}, {@code rxconfig/Gadgets}
 *   <li>{@code sys__UserDependency--rxconfig/Widgets|Pages|Gadgets}
 * </ul>
 *
 * <p>Classification is by <strong>document root element</strong> (not by directory or file
 * name), so a misplaced legacy file is still reported: {@code <Widget>} &rarr; widget, {@code
 * <assembly-template>} &rarr; page, {@code <gadgets>} (any case) &rarr; gadget. Files that do
 * not parse are recorded as malformed findings — never thrown. Non-legacy {@code .xml} files
 * are counted and ignored.
 *
 * <p>Filesystem APIs use {@link Path} / {@link Files} (portable Windows / Linux / macOS).
 * XML parsing uses the same hardened factory settings as the definition parsers (no external
 * DTDs / schemas / XInclude).
 *
 * @see PSLegacyDefinitionXmlShim
 */
public final class PSLegacyDefinitionXmlDetector {

  /** Definition-XML kind recognized by document root element. */
  public enum Kind {
    WIDGET("Widget"),
    PAGE("Page"),
    GADGET("Gadget"),
    UNKNOWN("Unknown");

    private final String label;

    Kind(String label) {
      this.label = label;
    }

    /** @return human label used in operator guidance ({@code Widget} / {@code Page} / ...). */
    public String label() {
      return label;
    }
  }

  /**
   * One legacy definition XML file (or one malformed {@code .xml} file in a legacy location).
   *
   * @param kind definition kind by root element ({@link Kind#UNKNOWN} when the file is malformed)
   * @param xmlPath absolute normalized path to the {@code .xml} file
   * @param malformed true when the file could not be parsed (still fail-open: recorded, not thrown)
   */
  public record Finding(Kind kind, Path xmlPath, boolean malformed) {}

  /**
   * Scan result for one install / package root.
   *
   * @param legacy well-formed legacy definition XML findings (sorted by path)
   * @param malformed unparseable {@code .xml} findings in legacy locations (sorted by path)
   * @param otherXmlCount well-formed {@code .xml} files that are not legacy definition XML
   */
  public record Report(List<Finding> legacy, List<Finding> malformed, int otherXmlCount) {

    /** @return true when no legacy and no malformed definition XML was found. */
    public boolean isClean() {
      return legacy.isEmpty() && malformed.isEmpty();
    }

    /** @return number of legacy definition XML files found. */
    public int legacyFileCount() {
      return legacy.size();
    }

    /**
     * Operator-facing guidance naming the files found and linking the upgrade procedure.
     * Report-only: states explicitly that nothing was migrated and startup continues.
     *
     * @return multi-line guidance text (never null)
     */
    public String formatGuidance() {
      if (isClean()) {
        return "Legacy definition-XML detector: clean — no legacy Widget / Page / Gadget"
            + " definition XML under the scanned root (" + otherXmlCount + " unrelated .xml"
            + " ignored). No operator action needed.";
      }
      StringBuilder sb = new StringBuilder(512);
      sb.append("Legacy definition-XML detector: ")
          .append(legacy.size())
          .append(" legacy file(s), ")
          .append(malformed.size())
          .append(" malformed file(s) still on disk. The CMS loads modern component"
                 + " packages only; these ids fail with a retired-legacy error until converted."
                 + " No files were changed by this check and startup continues (fail-open).");
      long widgets = legacy.stream().filter(f -> f.kind() == Kind.WIDGET).count();
      long pages = legacy.stream().filter(f -> f.kind() == Kind.PAGE).count();
      long gadgets = legacy.stream().filter(f -> f.kind() == Kind.GADGET).count();
      sb.append(" By kind: Widget=").append(widgets)
          .append(" Page=").append(pages)
          .append(" Gadget=").append(gadgets)
          .append('.');
      List<Finding> all = new ArrayList<>(legacy);
      all.addAll(malformed);
      all.sort(
          Comparator.comparing(
              (Finding f) -> f.xmlPath().toString().toLowerCase(Locale.ROOT)));
      int listed = Math.min(all.size(), MAX_LISTED_FILES);
      for (int i = 0; i < listed; i++) {
        Finding f = all.get(i);
        sb.append(System.lineSeparator())
            .append("  - [")
            .append(f.malformed() ? "malformed" : f.kind().label())
            .append("] ")
            .append(f.xmlPath());
      }
      if (all.size() > listed) {
        sb.append(System.lineSeparator())
            .append("  ... and ")
            .append(all.size() - listed)
            .append(" more (see full report).");
      }
      if (!malformed.isEmpty()) {
        sb.append(System.lineSeparator())
            .append("  Malformed files cannot be converted until they parse as XML;"
                + " fix the markup first, then convert.");
      }
      sb.append(System.lineSeparator())
          .append("  Upgrade procedure: product-docs \"Convert definition XML (dual-run)\""
             + " (id:")
          .append(UPGRADE_DOC_ID)
          .append("). Convert with the perc-packages compilers"
             + " (Widget: ")
          .append(WIDGET_COMPILER_SIMPLE)
          .append(", Page: ")
          .append(PAGE_COMPILER_SIMPLE)
          .append(" materialize-modern), deploy the modern package, smoke, then remove"
             + " only the converted XML.");
      return sb.toString();
    }
  }

  /**
   * Full finding list without the {@link #MAX_LISTED_FILES} cap in {@link Report#formatGuidance}.
   * Intended for the {@link #main(String[])} operator CLI (which must name every file) rather
   * than the bounded startup log.
   *
   * @param report scan result (non-null)
   * @return one line per legacy / malformed finding, or {@code (none)} when clean
   */
  public static String formatFullListing(Report report) {
    Objects.requireNonNull(report, "report");
    List<Finding> all = new ArrayList<>(report.legacy());
    all.addAll(report.malformed());
    if (all.isEmpty()) {
      return "(none)";
    }
    all.sort(
        Comparator.comparing(
            (Finding f) -> f.xmlPath().toString().toLowerCase(Locale.ROOT)));
    StringBuilder sb = new StringBuilder(256);
    for (Finding f : all) {
      sb.append("  - [")
          .append(f.malformed() ? "malformed" : f.kind().label())
          .append("] ")
          .append(f.xmlPath())
          .append(System.lineSeparator());
    }
    return sb.toString();
  }

  /** Product-docs page id carrying the operator convert procedure. */
  public static final String UPGRADE_DOC_ID = "admin-definition-xml-dual-run";

  /** Simple name of the Widget legacy-XML-to-modern compiler entry point. */
  public static final String WIDGET_COMPILER_SIMPLE = "PSWidgetXmlDualShip";

  /** Simple name of the Page legacy-XML-to-modern compiler entry point. */
  public static final String PAGE_COMPILER_SIMPLE = "PSPageXmlDualShip";

  /** Max files named inline in {@link Report#formatGuidance()}; the rest are counted. */
  public static final int MAX_LISTED_FILES = 10;

  private static final String RXCONFIG = "rxconfig";
  private static final String STAGING_PREFIX = "sys__UserDependency--rxconfig";
  private static final String WIDGETS_DIR = "Widgets";
  private static final String PAGES_DIR = "Pages";
  private static final String GADGETS_DIR = "Gadgets";

  private PSLegacyDefinitionXmlDetector() {
    // utility
  }

  /**
   * Scan one install / package root for legacy definition XML.
   *
   * <p>Report-only: legacy presence and malformed files are recorded in the report, never
   * thrown. Missing legacy directories simply yield no findings (absent case).
   *
   * @param installRoot install root or package source directory (must be an existing directory)
   * @return report of findings; never null
   * @throws IOException if a legacy directory cannot be listed
   * @throws IllegalArgumentException if installRoot is null or not a directory
   */
  public static Report scan(Path installRoot) throws IOException {
    if (installRoot == null || !Files.isDirectory(installRoot)) {
      throw new IllegalArgumentException(
          "Install root is not a directory: " + installRoot);
    }
    Path root = installRoot.toAbsolutePath().normalize();

    List<Finding> legacy = new ArrayList<>();
    List<Finding> malformed = new ArrayList<>();
    int[] otherXml = {0};

    for (List<String> segments :
        List.of(
            List.of(RXCONFIG, WIDGETS_DIR),
            List.of(RXCONFIG, PAGES_DIR),
            List.of(RXCONFIG, GADGETS_DIR),
            List.of(STAGING_PREFIX, WIDGETS_DIR),
            List.of(STAGING_PREFIX, PAGES_DIR),
            List.of(STAGING_PREFIX, GADGETS_DIR))) {
      Path dir = root;
      for (String segment : segments) {
        dir = dir.resolve(segment);
      }
      if (!Files.isDirectory(dir)) {
        continue;
      }
      try (DirectoryStream<Path> xmls = Files.newDirectoryStream(dir, "*.xml")) {
        for (Path xml : xmls) {
          if (!Files.isRegularFile(xml)) {
            continue;
          }
          Path absXml = dir.resolve(xml.getFileName()).toAbsolutePath().normalize();
          classify(absXml, legacy, malformed, otherXml);
        }
      }
    }

    Comparator<Finding> byPath =
        Comparator.comparing(f -> f.xmlPath().toString().toLowerCase(Locale.ROOT));
    legacy.sort(byPath);
    malformed.sort(byPath);
    return new Report(
        Collections.unmodifiableList(legacy),
        Collections.unmodifiableList(malformed),
        otherXml[0]);
  }

  private static void classify(
      Path xml, List<Finding> legacy, List<Finding> malformed, int[] otherXml) {
    String rootName;
    try {
      rootName = readRootElementName(xml);
    } catch (Exception e) {
      // Fail-open: malformed XML is a finding, never an exception.
      malformed.add(new Finding(Kind.UNKNOWN, xml, true));
      return;
    }
    if (rootName == null) {
      malformed.add(new Finding(Kind.UNKNOWN, xml, true));
      return;
    }
    Kind kind = kindForRootElement(rootName);
    if (kind == null) {
      otherXml[0]++;
      return;
    }
    legacy.add(new Finding(kind, xml, false));
  }

  private static Kind kindForRootElement(String rootName) {
    if ("Widget".equals(rootName)) {
      return Kind.WIDGET;
    }
    if ("assembly-template".equals(rootName)) {
      return Kind.PAGE;
    }
    if ("gadgets".equalsIgnoreCase(rootName)) {
      return Kind.GADGET;
    }
    return null;
  }

  private static String readRootElementName(Path xml) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setNamespaceAware(false);
    factory.setExpandEntityReferences(false);
    factory.setXIncludeAware(false);
    // Same hardening as the definition parsers: no external DTDs / schemas.
    factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    Document doc = factory.newDocumentBuilder().parse(xml.toFile());
    Element root = doc.getDocumentElement();
    return root == null ? null : root.getTagName();
  }

  /**
   * CLI entry for operator / staging use (report-only: exit 0 on a successful scan even when
   * legacy files are found; non-zero only when the root is unusable).
   *
   * <p>Usage: {@code PSLegacyDefinitionXmlDetector <installRoot>}
   *
   * @param args first arg = install root or package source directory
   * @throws IOException on I/O failure while listing legacy directories
   */
  public static void main(String[] args) throws IOException {
    if (args == null || args.length < 1 || args[0] == null || args[0].isBlank()) {
      System.err.println("Usage: PSLegacyDefinitionXmlDetector <installRoot>");
      System.err.println(
          "  installRoot e.g. the CMS install root (containing rxconfig/Widgets) or a"
              + " package source directory");
      System.exit(2);
      return;
    }
    Path root = Path.of(args[0]).toAbsolutePath().normalize();
    Report report;
    try {
      report = scan(root);
    } catch (IllegalArgumentException e) {
      System.err.println("Legacy definition-XML detector: unusable root: " + e.getMessage());
      System.exit(2);
      return;
    }
    System.out.println(
        "Legacy definition-XML scan of "
            + root
            + ": legacy="
            + report.legacy().size()
            + " malformed="
            + report.malformed().size()
            + " otherXml="
            + report.otherXmlCount());
    System.out.println(report.formatGuidance());
    if (!report.isClean()) {
      System.out.println("Full finding list:");
      System.out.print(formatFullListing(report));
    }
  }
}
