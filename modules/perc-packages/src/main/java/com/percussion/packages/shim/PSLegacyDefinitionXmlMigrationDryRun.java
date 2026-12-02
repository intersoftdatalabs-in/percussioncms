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

import com.percussion.packages.gadgetxml.PSGadgetRegistryCompileResult;
import com.percussion.packages.gadgetxml.PSGadgetRegistryCompiler;
import com.percussion.packages.manifest.PSComponentPackageManifest;
import com.percussion.packages.pagexml.PSPageXmlException;
import com.percussion.packages.pagexml.PSPageXmlMigrationDryRun;
import com.percussion.packages.pagexml.PSPageXmlPackageCompiler;
import com.percussion.packages.pagexml.PSPageXmlParser;
import com.percussion.packages.shim.PSLegacyDefinitionXmlDetector.Finding;
import com.percussion.packages.shim.PSLegacyDefinitionXmlDetector.Kind;
import com.percussion.packages.widgetxml.PSWidgetXmlCompileResult;
import com.percussion.packages.widgetxml.PSWidgetXmlCompiler;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.stream.Collectors;
import org.xml.sax.SAXParseException;

/**
 * Shim-2 unified dry-run migration report for legacy definition XML (issue #7558 / parent
 * #2626): maps legacy Widget / Page / Gadget definition XML to native TemplateDefs and
 * reports what would change, <strong>without writing anything</strong>.
 *
 * <p>Coverage is the union of the report-only detector ({@link PSLegacyDefinitionXmlDetector},
 * shim-1 / slice #7557 — which files exist and their kind) and the per-kind upgrade compilers
 * (what each file would become): Widget files compile through {@link PSWidgetXmlCompiler},
 * Page files reuse {@link PSPageXmlMigrationDryRun#dryRunOne(Path)} (parse &rarr; compile
 * &rarr; manifest readback &rarr; install-XML parity), and Gadget registry files compile
 * through {@link PSGadgetRegistryCompiler}. Compile {@code writeArtifacts} entry points are
 * never called here; every compile result lives only in memory.
 *
 * <p>Per-file verdicts follow the issue acceptance criteria:
 *
 * <ul>
 *   <li>{@link Status#MIGRATED} — parses, compiles, and validates; the entry names the
 *       would-be manifest / template shape.
 *   <li>{@link Status#NEEDS_OPERATOR_DECISION} — well-formed legacy XML the compilers
 *       reject (parse / compile / validation / parity failure); the entry carries the
 *       reason so the operator knows what to fix first.
 *   <li>{@link Status#SKIPPED} — not attempted, with a reason (malformed XML the detector
 *       could not classify, unreadable input).
 * </ul>
 *
 * <p>Filesystem APIs use {@link Path} / {@link Files} (portable Windows / Linux / macOS).
 *
 * @see PSLegacyDefinitionXmlDetector
 * @see PSPageXmlMigrationDryRun
 */
public final class PSLegacyDefinitionXmlMigrationDryRun {

  /** Per-file dry-run verdict. */
  public enum Status {
    /** Legacy XML parses, compiles, and validates; the entry describes what would change. */
    MIGRATED,
    /** Well-formed legacy XML the compilers reject; see {@link Entry#getReason()}. */
    NEEDS_OPERATOR_DECISION,
    /** Not attempted (malformed / unreadable input); see {@link Entry#getReason()}. */
    SKIPPED
  }

  /** Dry-run verdict for one legacy definition XML file. */
  public static final class Entry {
    private final String fileName;
    private final String path;
    private final Kind kind;
    private final Status status;
    private final String reason;
    private final String manifestId;
    private final String detail;

    private Entry(
        String fileName,
        String path,
        Kind kind,
        Status status,
        String reason,
        String manifestId,
        String detail) {
      this.fileName = fileName;
      this.path = path;
      this.kind = kind;
      this.status = status;
      this.reason = reason;
      this.manifestId = manifestId;
      this.detail = detail;
    }

    /** Legacy file name (never null). */
    public String getFileName() {
      return fileName;
    }

    /**
     * Display path identifying the scanned input (never null): the path relative to the
     * scanned root when the file sits under it, otherwise the absolute path. Basenames
     * alone are not unique — install and staging directories may carry the same file
     * name — so reports render this path, not just {@link #getFileName()}.
     */
    public String getPath() {
      return path;
    }

    /** Definition kind by document root element (never null). */
    public Kind getKind() {
      return kind;
    }

    /** Migration verdict (never null). */
    public Status getStatus() {
      return status;
    }

    /** Why migration needs a decision or was skipped; null when {@link #getStatus()} is
     * {@link Status#MIGRATED}. */
    public String getReason() {
      return reason;
    }

    /** Would-be manifest id (widget / page stem); null for aggregate gadget registries and
     * for non-migrated entries. */
    public String getManifestId() {
      return manifestId;
    }

    /** Would-be shape summary (template / assembler / counts, or gadget package list);
     * null for non-migrated entries. */
    public String getDetail() {
      return detail;
    }

    /** True when this file would migrate cleanly. */
    public boolean isMigrated() {
      return status == Status.MIGRATED;
    }
  }

  /** Per-file dry-run report for one install / package root. */
  public static final class Report {
    /** File name used by {@link #writeTo(Path)} for the Markdown panel. */
    public static final String MARKDOWN_FILE_NAME = "legacy-definition-xml-dry-run.md";

    /** File name used by {@link #writeTo(Path)} for the plain-text panel. */
    public static final String TEXT_FILE_NAME = "legacy-definition-xml-dry-run.txt";

    private final List<Entry> entries;

    private Report(List<Entry> entries) {
      this.entries = Collections.unmodifiableList(new ArrayList<>(entries));
    }

    /** Per-file entries in file-name order (never null). */
    public List<Entry> getEntries() {
      return entries;
    }

    /** Number of {@link Status#MIGRATED} entries. */
    public long getMigratedCount() {
      return entries.stream().filter(Entry::isMigrated).count();
    }

    /** Number of {@link Status#NEEDS_OPERATOR_DECISION} entries. */
    public long getNeedsDecisionCount() {
      return entries.stream().filter(e -> e.getStatus() == Status.NEEDS_OPERATOR_DECISION).count();
    }

    /** Number of {@link Status#SKIPPED} entries. */
    public long getSkippedCount() {
      return entries.stream().filter(e -> e.getStatus() == Status.SKIPPED).count();
    }

    /** Total number of scanned legacy / malformed files. */
    public int getTotalCount() {
      return entries.size();
    }

    /** True when every scanned file would migrate (vacuously true when nothing was found). */
    public boolean isClean() {
      return getNeedsDecisionCount() == 0 && getSkippedCount() == 0;
    }

    /**
     * Render the status panel as Markdown (one row per file).
     *
     * @return Markdown report text with {@code \n} line separators (never null)
     */
    public String toMarkdown() {
      StringBuilder sb = new StringBuilder();
      sb.append("# Legacy definition-XML migration dry-run\n\n");
      sb.append("Migrated: ")
          .append(getMigratedCount())
          .append("  Needs-operator-decision: ")
          .append(getNeedsDecisionCount())
          .append("  Skipped: ")
          .append(getSkippedCount())
          .append("  Total: ")
          .append(getTotalCount())
          .append("\n\n");
      sb.append("| File | Kind | Status | Would-be manifest | Detail | Reason |\n");
      sb.append("|---|---|---|---|---|---|\n");
      for (Entry e : entries) {
        sb.append("| ")
            .append(escapeCell(e.getPath()))
            .append(" | ")
            .append(e.getKind().label())
            .append(" | ")
            .append(e.getStatus())
            .append(" | ")
            .append(escapeCell(e.getManifestId() != null ? e.getManifestId() : "—"))
            .append(" | ")
            .append(escapeCell(e.getDetail() != null ? e.getDetail() : "—"))
            .append(" | ")
            .append(escapeCell(e.getReason() != null ? e.getReason() : "—"))
            .append(" |\n");
      }
      return sb.toString();
    }

    /**
     * Render the status panel as plain text (one line per file) for CLI use.
     *
     * @return plain-text report with {@code \n} line separators (never null)
     */
    public String toText() {
      StringBuilder sb = new StringBuilder();
      sb.append("Legacy definition-XML migration dry-run: migrated=")
          .append(getMigratedCount())
          .append(" needs-decision=")
          .append(getNeedsDecisionCount())
          .append(" skipped=")
          .append(getSkippedCount())
          .append(" total=")
          .append(getTotalCount())
          .append("\n");
      for (Entry e : entries) {
        sb.append(e.getStatus()).append(" [").append(e.getKind().label()).append("] ")
            .append(e.getPath());
        if (e.getManifestId() != null) {
          sb.append(" -> ").append(e.getManifestId());
        }
        if (e.getDetail() != null) {
          sb.append(" [").append(singleLine(e.getDetail())).append("]");
        }
        if (e.getReason() != null) {
          sb.append(" : ").append(singleLine(e.getReason()));
        }
        sb.append("\n");
      }
      return sb.toString();
    }

    private static String escapeCell(String value) {
      return value.replace("|", "\\|").replace("\r", " ").replace("\n", " ");
    }

    private static String singleLine(String value) {
      return value.replace("\r", " ").replace("\n", " ").trim();
    }

    /**
     * Persist this report for upgrade-run archival: writes {@link #toMarkdown()} and {@link
     * #toText()} as {@link #MARKDOWN_FILE_NAME} / {@link #TEXT_FILE_NAME} under {@code
     * outputDir} (created with parents when missing), then returns both files in write order.
     * Re-running overwrites the previous pair; the scanned legacy inputs are never touched.
     *
     * @param outputDir non-null directory that receives the report pair
     * @return the two written files, Markdown first (never null)
     * @throws IOException on directory-creation or write failure
     */
    public List<Path> writeTo(Path outputDir) throws IOException {
      Objects.requireNonNull(outputDir, "outputDir");
      Files.createDirectories(outputDir);
      Path markdown = outputDir.resolve(MARKDOWN_FILE_NAME);
      Path text = outputDir.resolve(TEXT_FILE_NAME);
      writePanel(markdown, toMarkdown());
      writePanel(text, toText());
      return List.of(markdown, text);
    }

    private static void writePanel(Path file, String panel) throws IOException {
      Path parent = file.toAbsolutePath().getParent();
      if (parent != null) {
        Files.createDirectories(parent);
      }
      Files.writeString(file, panel, StandardCharsets.UTF_8);
    }
  }

  private PSLegacyDefinitionXmlMigrationDryRun() {
    // utility
  }

  /**
   * Dry-run every legacy definition XML file under one install / package root, in path
   * order. Detection reuses {@link PSLegacyDefinitionXmlDetector#scan(Path)} ({@code
   * *.xml} under the {@code rxconfig} / staging layouts) <strong>plus</strong> root-level
   * {@code *.templateDef} page sources (the {@code materialize-modern} bootstrap layout
   * consumed by {@code PSPageXmlDualShip} via {@link PSPageXmlPackageCompiler} — the
   * detector glob alone would miss them). Each finding is then compiled in memory with
   * its per-kind compiler. Writes nothing — neither the scanned tree nor any manifest is
   * created or modified.
   *
   * @param installRoot install root or package source directory (must be an existing directory)
   * @return per-file report (never null; empty when no legacy or malformed XML was found)
   * @throws IOException if a legacy directory cannot be listed
   * @throws IllegalArgumentException if installRoot is null or not a directory
   */
  public static Report dryRun(Path installRoot) throws IOException {
    Objects.requireNonNull(installRoot, "installRoot");
    Path root = installRoot.toAbsolutePath().normalize();
    PSLegacyDefinitionXmlDetector.Report detected = PSLegacyDefinitionXmlDetector.scan(root);
    List<Finding> findings = new ArrayList<>();
    findings.addAll(detected.legacy());
    findings.addAll(detected.malformed());
    for (Path templateDef : PSPageXmlPackageCompiler.listTemplateDefs(root)) {
      Path absolute = templateDef.toAbsolutePath().normalize();
      findings.add(new Finding(Kind.PAGE, absolute, !isWellFormedPageXml(absolute)));
    }
    findings.sort(
        Comparator.comparing(
            (Finding f) -> f.xmlPath().toString().toLowerCase(Locale.ROOT)));
    List<Entry> entries = new ArrayList<>();
    for (Finding finding : findings) {
      entries.add(dryRunOne(root, finding));
    }
    return new Report(entries);
  }

  /**
   * Dry-run a single detector finding: malformed findings become {@link Status#SKIPPED};
   * well-formed findings compile in memory with the per-kind compiler (never written) and
   * become {@link Status#MIGRATED} or {@link Status#NEEDS_OPERATOR_DECISION}. The entry
   * path is shown relative to {@code installRoot} when the file sits under it so same
   * basenames in install and staging directories stay distinguishable.
   *
   * @param installRoot non-null scanned root used for display-path relativization
   * @param finding non-null detector finding
   * @return verdict entry (never null; failures surface as a verdict, never thrown)
   */
  public static Entry dryRunOne(Path installRoot, Finding finding) {
    Objects.requireNonNull(installRoot, "installRoot");
    Objects.requireNonNull(finding, "finding");
    Path file = finding.xmlPath();
    Path fileName = file.getFileName();
    String name = fileName != null ? fileName.toString() : file.toString();
    return dryRunOneWithDisplay(name, displayPath(installRoot, file), finding);
  }

  /**
   * Dry-run a single detector finding without a scanned-root context: the entry path is
   * the absolute file path.
   *
   * @param finding non-null detector finding
   * @return verdict entry (never null; failures surface as a verdict, never thrown)
   */
  public static Entry dryRunOne(Finding finding) {
    Objects.requireNonNull(finding, "finding");
    Path file = finding.xmlPath();
    Path fileName = file.getFileName();
    String name = fileName != null ? fileName.toString() : file.toString();
    return dryRunOneWithDisplay(
        name, file.toAbsolutePath().normalize().toString(), finding);
  }

  private static Entry dryRunOneWithDisplay(String name, String display, Finding finding) {
    if (finding.malformed() || finding.kind() == Kind.UNKNOWN) {
      return new Entry(
          name,
          display,
          finding.kind(),
          Status.SKIPPED,
          "file is not parseable XML; fix the markup first, then re-run the dry-run",
          null,
          null);
    }
    try {
      return switch (finding.kind()) {
        case WIDGET -> dryRunWidget(finding.xmlPath(), name, display);
        case PAGE -> dryRunPage(finding.xmlPath(), name, display);
        case GADGET -> dryRunGadget(finding.xmlPath(), name, display);
        case UNKNOWN -> new Entry(
            name, display, finding.kind(), Status.SKIPPED, "unknown definition kind", null, null);
      };
    } catch (RuntimeException e) {
      // Best-effort reporting: unexpected runtime failures are a verdict, never an aborted scan.
      return needsDecision(name, display, finding.kind(), reasonOf(e));
    }
  }

  private static String displayPath(Path installRoot, Path file) {
    Path absoluteRoot = installRoot.toAbsolutePath().normalize();
    Path absoluteFile = file.toAbsolutePath().normalize();
    if (absoluteFile.startsWith(absoluteRoot)) {
      return absoluteRoot.relativize(absoluteFile).toString();
    }
    return absoluteFile.toString();
  }

  /**
   * Pre-classify a root-level {@code *.templateDef} input the way {@link
   * PSLegacyDefinitionXmlDetector} pre-classifies {@code *.xml} inputs: malformed XML (or an
   * unreadable file) is not well-formed, so the finding is recorded malformed and the
   * dry-run reports {@link Status#SKIPPED} instead of a compiler decision. Well-formed
   * inputs — including model-invalid ones the compiler will reject — count as well-formed
   * here so they flow to {@link Status#NEEDS_OPERATOR_DECISION} with the compiler reason.
   *
   * @param file non-null absolute templateDef path
   * @return true when the file parses as XML (model validity is the compiler's verdict)
   */
  private static boolean isWellFormedPageXml(Path file) {
    try {
      // Empty (or whitespace-only) input never reaches the SAX parser —
      // PSPageXmlParser rejects it up front — so check blankness explicitly to match the
      // detector, which records empty .xml files as malformed.
      String xml = Files.readString(file, StandardCharsets.UTF_8);
      if (xml.isBlank()) {
        return false;
      }
      PSPageXmlParser.parse(xml);
      return true;
    } catch (PSPageXmlException e) {
      return !hasWellFormednessCause(e);
    } catch (IOException | RuntimeException e) {
      return false;
    }
  }

  /** True when the failure chain contains an XML well-formedness ({@link SAXParseException}). */
  private static boolean hasWellFormednessCause(Throwable failure) {
    Throwable current = failure;
    while (current != null) {
      if (current instanceof SAXParseException) {
        return true;
      }
      current = current.getCause();
    }
    return false;
  }

  private static Entry dryRunWidget(Path file, String name, String display) {
    try {
      PSWidgetXmlCompileResult result = PSWidgetXmlCompiler.compile(file, null);
      PSComponentPackageManifest manifest = result.getManifest();
      List<PSComponentPackageManifest.TemplateRef> templates = manifest.getTemplates();
      PSComponentPackageManifest.TemplateRef template =
          templates != null && !templates.isEmpty() ? templates.get(0) : null;
      int bindings =
          template != null && template.getBindings() != null ? template.getBindings().size() : 0;
      String detail =
          "template "
              + (template != null ? template.getName() : "?")
              + " ("
              + (template != null ? template.getType() : "?")
              + ", "
              + (template != null ? template.getAssembler() : "?")
              + "), bindings="
              + bindings;
      return new Entry(name, display, Kind.WIDGET, Status.MIGRATED, null, manifest.getId(), detail);
    } catch (Exception e) {
      return needsDecision(name, display, Kind.WIDGET, reasonOf(e));
    }
  }

  private static Entry dryRunPage(Path file, String name, String display) {
    try {
      PSPageXmlMigrationDryRun.Entry page = PSPageXmlMigrationDryRun.dryRunOne(file);
      if (page.getStatus() == PSPageXmlMigrationDryRun.Status.READY) {
        String detail =
            "template type="
                + page.getTemplateType()
                + " ("
                + page.getAssembler()
                + "), slots="
                + page.getSlotCount()
                + ", bindings="
                + page.getBindingCount()
                + ", regions="
                + page.getRegionCount();
        return new Entry(
            name, display, Kind.PAGE, Status.MIGRATED, null, page.getManifestId(), detail);
      }
      return needsDecision(name, display, Kind.PAGE, page.getBlockReason());
    } catch (RuntimeException e) {
      return needsDecision(name, display, Kind.PAGE, reasonOf(e));
    }
  }

  private static Entry dryRunGadget(Path file, String name, String display) {
    try {
      PSGadgetRegistryCompileResult result = PSGadgetRegistryCompiler.compile(file, null);
      List<String> ids =
          result.getCatalog() != null && result.getCatalog().getGadgets() != null
              ? result.getCatalog().getGadgets().stream()
                  .map(g -> g.getId() != null ? g.getId() : "?")
                  .sorted()
                  .collect(Collectors.toList())
              : List.of();
      String detail =
          ids.size() + " gadget package(s): " + String.join(", ", ids);
      return new Entry(name, display, Kind.GADGET, Status.MIGRATED, null, null, detail);
    } catch (Exception e) {
      return needsDecision(name, display, Kind.GADGET, reasonOf(e));
    }
  }

  private static Entry needsDecision(String fileName, String display, Kind kind, String reason) {
    String safe = reason != null && !reason.isBlank() ? reason.trim() : "compiler rejected input";
    return new Entry(fileName, display, kind, Status.NEEDS_OPERATOR_DECISION, safe, null, null);
  }

  private static String reasonOf(Exception e) {
    String message = e.getMessage();
    return message != null && !message.isBlank() ? message.trim() : e.getClass().getSimpleName();
  }

  /**
   * CLI entry for operator / staging use (report-only: exit 0 on a successful scan even when
   * files need decisions or are skipped; non-zero only when the root is unusable or the
   * output directory cannot be written).
   *
   * <p>Usage: {@code PSLegacyDefinitionXmlMigrationDryRun <installRoot> [outputDir]}
   *
   * @param args first arg = install root or package source directory; optional second arg =
   *     directory receiving the Markdown + text report pair
   * @throws IOException on I/O failure while listing legacy directories or writing the report
   */
  public static void main(String[] args) throws IOException {
    if (args == null || args.length < 1 || args[0] == null || args[0].isBlank()) {
      System.err.println("Usage: PSLegacyDefinitionXmlMigrationDryRun <installRoot> [outputDir]");
      System.err.println(
          "  installRoot e.g. the CMS install root (containing rxconfig/Widgets) or a"
              + " package source directory; outputDir optionally archives the report pair");
      System.exit(2);
      return;
    }
    Path root = Path.of(args[0]).toAbsolutePath().normalize();
    Report report;
    try {
      report = dryRun(root);
    } catch (IllegalArgumentException e) {
      System.err.println("Legacy definition-XML dry-run: unusable root: " + e.getMessage());
      System.exit(2);
      return;
    }
    System.out.println(report.toText());
    if (args.length >= 2 && args[1] != null && !args[1].isBlank()) {
      Path outputDir = Path.of(args[1]).toAbsolutePath().normalize();
      List<Path> written = report.writeTo(outputDir);
      System.out.println("Report archived:");
      for (Path p : written) {
        System.out.println("  " + p);
      }
    }
  }
}
