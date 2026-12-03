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
import com.percussion.packages.pagexml.PSPageXmlCompileResult;
import com.percussion.packages.pagexml.PSPageXmlCompiler;
import com.percussion.packages.shim.PSLegacyDefinitionXmlMigrationDryRun.Entry;
import com.percussion.packages.shim.PSLegacyDefinitionXmlMigrationDryRun.Report;
import com.percussion.packages.shim.PSLegacyDefinitionXmlMigrationDryRun.Status;
import com.percussion.packages.widgetxml.PSWidgetXmlCompileResult;
import com.percussion.packages.widgetxml.PSWidgetXmlCompiler;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/**
 * Shim-4 opt-in apply migration for legacy definition XML (issue #7609 / parent #2626): executes
 * the plan the dry-run only reports ({@link PSLegacyDefinitionXmlMigrationDryRun} — shim-2 /
 * slice #7558).
 *
 * <p>The migration is <strong>opt-in and backup-gated</strong>: {@link #apply(Path, Path, Path,
 * boolean)} refuses (fails closed, writes nothing) unless the operator passes the explicit
 * opt-in flag <strong>and</strong> a backup directory. The pre-migration snapshot copies every
 * scanned definition XML file (migrated, needs-decision, and skipped alike) under the backup
 * directory preserving the layout relative to the install root, so any file the migration read
 * can be restored byte-for-byte.
 *
 * <p>Per-object migration reuses exactly the shim-2 converters: Widget XML through {@link
 * PSWidgetXmlCompiler}, Page XML through {@link PSPageXmlCompiler}, Gadget registry XML through
 * {@link PSGadgetRegistryCompiler}. The result report <strong>is</strong> the dry-run {@link
 * Report} type (same rows, same Markdown / text rendering), so the apply report and a fresh
 * dry-run over the same inputs render identically. The scanned install tree itself is never
 * modified — modern packages land under the operator-chosen output root, and the legacy XML
 * stays in place until the operator verifies and removes it per the runbook.
 *
 * <p>Two further fail-closed guards protect the backup and output invariants: the backup and
 * output directories must sit <strong>outside</strong> the scanned install root (a snapshot
 * inside the scanned tree is not an independent rollback copy), and a preflight pass refuses
 * when distinct legacy inputs would land at the same output directory (same file stem in
 * install and staging layouts, or two gadget registries sharing one catalog directory) —
 * silently replacing the first conversion is never an option.
 *
 * <p>Filesystem APIs use {@link Path} / {@link Files} (portable Windows / Linux / macOS).
 *
 * @see PSLegacyDefinitionXmlDetector
 * @see PSLegacyDefinitionXmlMigrationDryRun
 */
public final class PSLegacyDefinitionXmlApplyMigration {

  /** CLI / API opt-in token: without it the migration refuses and writes nothing. */
  public static final String OPT_IN_FLAG = "--apply";

  /** File name used by {@link ApplyResult#writeReport(Path)} for the rollback note. */
  public static final String ROLLBACK_FILE_NAME = "legacy-definition-xml-apply-rollback.txt";

  /** File name of the backup inventory written under the backup directory. */
  public static final String BACKUP_MANIFEST_FILE_NAME = "backup-manifest.txt";

  /** Output layout directory for converted widget packages under the output root. */
  public static final String WIDGETS_DIR_NAME = "widgets";

  /** Output layout directory for converted page packages under the output root. */
  public static final String PAGES_DIR_NAME = "pages";

  /** Output layout directory for converted gadget catalog/packages under the output root. */
  public static final String GADGETS_DIR_NAME = "gadgets";

  /**
   * Apply result: the dry-run-format verdict report plus the backup and output locations.
   *
   * @param report per-file verdicts in dry-run format (never null; Markdown / text rendering
   *     identical to {@link PSLegacyDefinitionXmlMigrationDryRun#dryRun(Path)} over the same
   *     inputs)
   * @param backupDir snapshot directory holding pre-migration copies (never null)
   * @param writtenOutputs modern-package output roots written by this apply (never null;
   *     only entries with {@link Status#MIGRATED} produce output)
   * @param backupFiles snapshot copies written under {@code backupDir} (never null)
   */
  public record ApplyResult(
      Report report,
      Path backupDir,
      List<Path> writtenOutputs,
      List<Path> backupFiles) {

    /** Compact constructor: defensive copies so callers cannot mutate the result. */
    public ApplyResult {
      Objects.requireNonNull(report, "report");
      Objects.requireNonNull(backupDir, "backupDir");
      Objects.requireNonNull(writtenOutputs, "writtenOutputs");
      Objects.requireNonNull(backupFiles, "backupFiles");
      writtenOutputs = Collections.unmodifiableList(new ArrayList<>(writtenOutputs));
      backupFiles = Collections.unmodifiableList(new ArrayList<>(backupFiles));
    }

    /**
     * Operator rollback note: where the pre-migration snapshot lives, how to restore it,
     * and what to delete to undo the written outputs. The scanned install tree is never
     * modified by apply, so rollback is restore-copies plus remove-outputs.
     *
     * @return multi-line rollback note (never null)
     */
    public String rollbackNote() {
      StringBuilder sb = new StringBuilder(512);
      sb.append("Legacy definition-XML apply migration: rollback note").append(lineSeparator());
      sb.append("  Migrated: ")
          .append(report.getMigratedCount())
          .append("  Needs-operator-decision: ")
          .append(report.getNeedsDecisionCount())
          .append("  Skipped: ")
          .append(report.getSkippedCount())
          .append("  Total: ")
          .append(report.getTotalCount())
          .append(lineSeparator());
      sb.append("  Backup: ")
          .append(backupDir)
          .append(" (")
          .append(backupFiles.size())
          .append(" pre-migration copies, layout relative to the scanned root; see ")
          .append(BACKUP_MANIFEST_FILE_NAME)
          .append(")")
          .append(lineSeparator());
      sb.append("  To roll back the inputs: copy the backup tree back over the scanned root,")
          .append(lineSeparator());
      sb.append("  preserving relative paths. To undo the outputs: delete")
          .append(lineSeparator());
      if (writtenOutputs.isEmpty()) {
        sb.append("  (no modern packages were written by this run)")
            .append(lineSeparator());
      } else {
        for (Path out : writtenOutputs) {
          sb.append("  - ").append(out).append(lineSeparator());
        }
      }
      sb.append("  The scanned install tree itself was not modified by this run; remove")
          .append(lineSeparator());
      sb.append("  legacy XML only after smoke/parity per the upgrade-path runbook.")
          .append(lineSeparator());
      return sb.toString();
    }

    /**
     * Persist this result for upgrade-run archival: the dry-run-format Markdown + text pair
     * ({@link Report#writeTo(Path)}) plus the {@link #rollbackNote()} as {@link
     * #ROLLBACK_FILE_NAME}, all under {@code reportDir} (created with parents when missing).
     *
     * @param reportDir non-null directory receiving the report triple
     * @return the three written files, Markdown first, then text, then rollback note
     * @throws IOException on directory-creation or write failure
     */
    public List<Path> writeReport(Path reportDir) throws IOException {
      Objects.requireNonNull(reportDir, "reportDir");
      List<Path> written = new ArrayList<>(report.writeTo(reportDir));
      Path rollback = reportDir.resolve(ROLLBACK_FILE_NAME);
      Files.writeString(rollback, rollbackNote(), StandardCharsets.UTF_8);
      written.add(rollback);
      return Collections.unmodifiableList(written);
    }

    private static String lineSeparator() {
      return System.lineSeparator();
    }
  }

  private PSLegacyDefinitionXmlApplyMigration() {
    // utility
  }

  /**
   * Apply the dry-run migration plan with default (null) gadget catalog version.
   *
   * @param installRoot install root or package source directory (existing directory)
   * @param outputDir modern-package output root (created with parents when missing)
   * @param backupDir pre-migration snapshot directory (required; created when missing)
   * @param optIn explicit operator opt-in; false refuses and writes nothing
   * @return apply result with the dry-run-format report, backup, and outputs
   * @throws IOException on scan / backup / compile-write failure
   * @throws IllegalStateException when the opt-in flag or the backup directory is missing
   * @throws IllegalArgumentException when a root argument is unusable
   */
  public static ApplyResult apply(Path installRoot, Path outputDir, Path backupDir, boolean optIn)
      throws IOException {
    return apply(installRoot, outputDir, backupDir, optIn, null);
  }

  /**
   * Apply the dry-run migration plan: snapshot every scanned definition XML file, then convert
   * each {@link Status#MIGRATED} entry with its shim-2 converter into {@code outputDir}.
   *
   * <p>Fail-closed ordering: the opt-in and backup gates are checked before any scan, and the
   * snapshot completes before any modern package is written, so a refusal or a backup failure
   * leaves both the install tree and the output root untouched.
   *
   * @param installRoot install root or package source directory (existing directory)
   * @param outputDir modern-package output root (created with parents when missing)
   * @param backupDir pre-migration snapshot directory (required; created when missing)
   * @param optIn explicit operator opt-in; false refuses and writes nothing
   * @param version optional gadget catalog / package version (may be null → compiler default)
   * @return apply result with the dry-run-format report, backup, and outputs
   * @throws IOException on scan / backup / compile-write failure
   * @throws IllegalStateException when the opt-in flag or the backup directory is missing
   * @throws IllegalArgumentException when a root argument is unusable
   */
  public static ApplyResult apply(
      Path installRoot, Path outputDir, Path backupDir, boolean optIn, String version)
      throws IOException {
    if (!optIn) {
      throw new IllegalStateException(
          "Refusing legacy definition-XML apply migration: explicit operator opt-in is required"
              + " (pass "
              + OPT_IN_FLAG
              + " / optIn=true). Nothing was scanned, backed up, or written. This flag"
              + " defaults to off; see the legacy definition-XML upgrade-path runbook.");
    }
    if (backupDir == null) {
      throw new IllegalStateException(
          "Refusing legacy definition-XML apply migration: a backup directory is required"
              + " alongside opt-in. Nothing was scanned, backed up, or written.");
    }
    Objects.requireNonNull(installRoot, "installRoot");
    Objects.requireNonNull(outputDir, "outputDir");
    Path root = installRoot.toAbsolutePath().normalize();
    if (!Files.isDirectory(root)) {
      throw new IllegalArgumentException("Install root is not a directory: " + installRoot);
    }
    Path outRoot = outputDir.toAbsolutePath().normalize();
    Path backupRoot = backupDir.toAbsolutePath().normalize();
    Path realRoot = realExistentPrefix(root);
    Path realBackup = realExistentPrefix(backupRoot);
    Path realOut = realExistentPrefix(outRoot);
    if (realBackup.equals(realRoot)
        || realBackup.startsWith(realRoot)
        || realRoot.startsWith(realBackup)) {
      throw new IllegalStateException(
          "Refusing legacy definition-XML apply migration: the backup directory must be"
              + " outside the scanned install root (got "
              + backupDir
              + "); a snapshot inside the scanned tree is not an independent rollback copy,"
              + " a backup root containing the install tree would write the snapshot into"
              + " the scanned tree, and either case would pollute the install tree. Nothing"
              + " was scanned, backed up, or written.");
    }
    if (realOut.equals(realRoot) || realOut.startsWith(realRoot) || realRoot.startsWith(realOut)) {
      throw new IllegalStateException(
          "Refusing legacy definition-XML apply migration: the output directory must be"
              + " outside the scanned install root (got "
              + outputDir
              + "); converted packages are staged outside the install tree until the"
              + " operator deploys them per the runbook, and an output root containing the"
              + " install tree would write generated packages into it. Nothing was scanned,"
              + " backed up, or written.");
    }
    if (Files.exists(
        backupRoot.resolve(BACKUP_MANIFEST_FILE_NAME), LinkOption.NOFOLLOW_LINKS)) {
      throw new IllegalStateException(
          "Refusing legacy definition-XML apply migration: the backup directory already"
              + " holds a snapshot from a previous run ("
              + BACKUP_MANIFEST_FILE_NAME
              + " present). Reusing it would silently replace the original rollback point"
              + " when inputs changed — use a fresh backup directory. Nothing was scanned,"
              + " backed up, or written.");
    }

    Report planned = PSLegacyDefinitionXmlMigrationDryRun.dryRun(root);

    Files.createDirectories(backupRoot);
    List<Path> backupFiles = snapshotAll(root, planned, backupRoot, realBackup);

    List<PendingWrite> pending = new ArrayList<>();
    for (Entry entry : planned.getEntries()) {
      if (entry.getStatus() != Status.MIGRATED) {
        continue;
      }
      Path source = root.resolve(entry.getPath());
      pending.add(compileOne(source, entry, outRoot, version));
    }
    preflightNoCollisions(pending, realOut);
    List<Path> writtenOutputs = new ArrayList<>();
    for (PendingWrite write : pending) {
      write.op().run();
      writtenOutputs.add(write.out());
    }
    return new ApplyResult(planned, backupRoot, writtenOutputs, backupFiles);
  }

  /**
   * Snapshot every scanned definition XML file behind the report entries (migrated,
   * needs-decision, and skipped alike — every file the migration read) under {@code
   * backupRoot}, preserving the layout relative to the scanned root, plus a {@link
   * #BACKUP_MANIFEST_FILE_NAME} inventory. Each destination is validated to resolve
   * beneath the backup root (symlink escapes are refused, never followed).
   */
  private static List<Path> snapshotAll(
      Path root, Report planned, Path backupRoot, Path realBackupRoot) throws IOException {
    List<Path> backupFiles = new ArrayList<>();
    List<String> manifestLines = new ArrayList<>();
    for (Entry entry : planned.getEntries()) {
      Path source = root.resolve(entry.getPath()).toAbsolutePath().normalize();
      if (!Files.isRegularFile(source)) {
        continue;
      }
      Path relative = relativize(root, source);
      Path dest = backupRoot;
      for (Path segment : relative) {
        dest = dest.resolve(segment.toString());
      }
      requireUnderRoot(realBackupRoot, dest, "backup");
      Path parent = dest.getParent();
      if (parent != null) {
        Files.createDirectories(parent);
      }
      Files.copy(source, dest, StandardCopyOption.REPLACE_EXISTING);
      backupFiles.add(dest);
      manifestLines.add(relative + " <- " + source);
    }
    Path manifest = backupRoot.resolve(BACKUP_MANIFEST_FILE_NAME);
    requireUnderRoot(realBackupRoot, manifest, "backup");
    Files.writeString(
        manifest,
        String.join(System.lineSeparator(), manifestLines)
            + (manifestLines.isEmpty() ? "" : System.lineSeparator()),
        StandardCharsets.UTF_8);
    return backupFiles;
  }

  private static Path relativize(Path root, Path source) {
    if (source.startsWith(root)) {
      return root.relativize(source);
    }
    Path fileName = source.getFileName();
    return fileName != null ? fileName : source;
  }

  /**
   * Convert one {@link Status#MIGRATED} entry with its shim-2 converter, returning the
   * deferred output write. Uses the same compile calls (and null contexts) the dry-run
   * verdict was computed with, so an entry the dry-run reports MIGRATED compiles here too
   * barring concurrent input changes. Nothing is written yet — the caller runs {@link
   * #preflightNoCollisions(List)} over all pending writes first, then executes them.
   */
  private static PendingWrite compileOne(Path source, Entry entry, Path outRoot, String version)
      throws IOException {
    try {
      return switch (entry.getKind()) {
        case WIDGET -> {
          PSWidgetXmlCompileResult result = PSWidgetXmlCompiler.compile(source, null);
          String stem = stemOrId(result.getSource().widgetStem(), result.getManifest().getId());
          Path out = outRoot.resolve(WIDGETS_DIR_NAME).resolve(stem);
          yield new PendingWrite(displayOf(entry), out, () ->
              PSWidgetXmlCompiler.writeArtifacts(result, out));
        }
        case PAGE -> {
          PSPageXmlCompileResult result = PSPageXmlCompiler.compile(source, null);
          String stem = stemOrId(result.getSource().pageStem(), result.getManifest().getId());
          Path out = outRoot.resolve(PAGES_DIR_NAME).resolve(stem);
          yield new PendingWrite(displayOf(entry), out, () ->
              PSPageXmlCompiler.writeArtifacts(result, out));
        }
        case GADGET -> {
          PSGadgetRegistryCompileResult result = PSGadgetRegistryCompiler.compile(source, version);
          Path out = outRoot.resolve(GADGETS_DIR_NAME);
          yield new PendingWrite(displayOf(entry), out, () ->
              PSGadgetRegistryCompiler.writeArtifacts(result, out));
        }
        case UNKNOWN ->
            throw new IOException("Cannot migrate entry with unknown definition kind: " + source);
      };
    } catch (Exception e) {
      throw new IOException("Apply migration failed for " + source + ": " + messageOf(e), e);
    }
  }

  /**
   * Fail-closed preflight: every converted package must land at a distinct, unoccupied
   * output directory. Install and staging layouts may carry the same file stem (reported as
   * separate dry-run entries), and two gadget registries share one catalog directory —
   * writing both would silently replace the first. Likewise an output directory that
   * already holds files from an earlier run or operator customization is never overwritten
   * in place (those prior files are not part of this run's snapshot). Refuses with the
   * conflicting entries named before any modern package is written (the pre-migration
   * snapshot is already complete and is left in place as the safety artifact).
   */
  private static void preflightNoCollisions(List<PendingWrite> pending, Path realOutRoot)
      throws IOException {
    Map<String, List<String>> byDestination = new LinkedHashMap<>();
    Map<String, Path> shownPath = new LinkedHashMap<>();
    for (PendingWrite write : pending) {
      String key = collisionKey(write.out());
      byDestination.computeIfAbsent(key, k -> new ArrayList<>()).add(write.display());
      shownPath.putIfAbsent(key, write.out());
    }
    List<String> conflicts = new ArrayList<>();
    for (Map.Entry<String, List<String>> e : byDestination.entrySet()) {
      if (e.getValue().size() > 1) {
        conflicts.add(shownPath.get(e.getKey()) + " <- " + String.join(", ", e.getValue()));
      }
    }
    for (PendingWrite write : pending) {
      requireUnderRoot(realOutRoot, write.out(), "output");
      if (isOccupied(write.out())) {
        conflicts.add(write.out() + " already exists <- " + write.display());
      }
    }
    if (!conflicts.isEmpty()) {
      throw new IOException(
          "Apply migration refused: "
              + conflicts.size()
              + " output conflict(s) — distinct legacy inputs would overwrite each other or"
              + " an existing package. Convert one input at a time with a per-input output"
              + " root, remove the duplicate legacy file first, or clear the occupied"
              + " output directory:"
              + " "
              + String.join("; ", conflicts));
    }
  }

  /**
   * Filesystem-equivalent destination key: the symlink-resolved output path, case-folded.
   * Lexical comparison alone misses symlinked aliases of the same directory, and case-only
   * stem differences collide on case-insensitive volumes — converted packages must coexist
   * on all three supported OSes, so the preflight treats both as one destination.
   */
  private static String collisionKey(Path out) throws IOException {
    return realExistentPrefix(out).toString().toLowerCase(Locale.ROOT);
  }

  /** True when an output path already exists as a file or a non-empty directory. */
  private static boolean isOccupied(Path out) throws IOException {
    if (!Files.exists(out)) {
      return false;
    }
    if (!Files.isDirectory(out)) {
      return true;
    }
    try (var listed = Files.list(out)) {
      return listed.findAny().isPresent();
    }
  }

  /**
   * Resolve the nearest existing ancestor of {@code path} to its real (symlink-free) path
   * and re-append the non-existent remainder, so directory-separation checks cannot be
   * bypassed through a symlinked alias of the install root.
   */
  private static Path realExistentPrefix(Path path) throws IOException {
    Path absolute = path.toAbsolutePath().normalize();
    Path existing = absolute;
    List<String> rest = new ArrayList<>();
    while (existing != null && !Files.exists(existing)) {
      Path fileName = existing.getFileName();
      if (fileName != null) {
        rest.add(0, fileName.toString());
      }
      existing = existing.getParent();
    }
    Path real = existing == null ? absolute.getRoot() : existing.toRealPath();
    for (String segment : rest) {
      real = real.resolve(segment);
    }
    return real.normalize();
  }

  /**
   * Refuse a destination that escapes its root tree through a symlink or alias beneath the
   * root (for example {@code backup/rxconfig} linked at the install tree, or an output
   * package directory linked inside the scanned installation). The nearest existing
   * ancestor is resolved to its real path, so escapes are detected before any copy or
   * write follows them. A pre-existing symlink exactly at the destination is refused
   * outright — even a dangling one, which existence checks that follow links cannot see —
   * so no write ever follows an operator-planted link.
   */
  private static void requireUnderRoot(Path realRoot, Path dest, String role)
      throws IOException {
    if (Files.isSymbolicLink(dest)) {
      throw new IOException(
          "Apply migration refused: "
              + role
              + " destination is a symlink (remove it and re-run): "
              + dest);
    }
    Path realDest = realExistentPrefix(dest);
    if (!realDest.startsWith(realRoot)) {
      throw new IOException(
          "Apply migration refused: "
              + role
              + " destination escapes its root through a symlink or alias: "
              + dest
              + " (resolves to "
              + realDest
              + ", expected under "
              + realRoot
              + "). Remove the link and re-run.");
    }
  }

  /** Deferred output write: compiled in memory, executed only after the preflight passes. */
  private record PendingWrite(String display, Path out, WriteOp op) {}

  /** Single deferred artifact write. */
  private interface WriteOp {
    void run() throws IOException;
  }

  private static String displayOf(Entry entry) {
    return entry.getKind().label() + " " + entry.getPath();
  }

  private static String stemOrId(String stem, String id) {
    if (stem != null && !stem.isBlank()) {
      return stem;
    }
    if (id != null && !id.isBlank()) {
      return id;
    }
    throw new IllegalStateException("Compiled package has no stem and no manifest id");
  }

  private static String messageOf(Exception e) {
    String message = e.getMessage();
    return message != null && !message.isBlank() ? message.trim() : e.getClass().getSimpleName();
  }

  /**
   * CLI entry for operator / staging use. Fail-closed: without the leading {@link #OPT_IN_FLAG}
   * the command prints the refusal and exits non-zero without scanning, backing up, or
   * writing.
   *
   * <p>Usage: {@code PSLegacyDefinitionXmlApplyMigration --apply <installRoot> <outputDir>
   * <backupDir> [version] [reportDir]}
   *
   * @param args first arg must be {@code --apply}; then install root, modern-package output
   *     root, and backup directory; optional gadget catalog version; optional report directory
   *     receiving the Markdown + text + rollback-note triple
   * @throws IOException on scan / backup / compile-write / report failure
   */
  public static void main(String[] args) throws IOException {
    if (args == null || args.length < 4 || !OPT_IN_FLAG.equals(args[0])) {
      System.err.println(
          "Refusing legacy definition-XML apply migration: explicit opt-in is required.");
      System.err.println(
          "Usage: PSLegacyDefinitionXmlApplyMigration --apply <installRoot> <outputDir>"
              + " <backupDir> [version] [reportDir]");
      System.err.println(
          "  Without "
              + OPT_IN_FLAG
              + " nothing is scanned, backed up, or written (default off).");
      System.exit(2);
      return;
    }
    Path root = Path.of(args[1]).toAbsolutePath().normalize();
    Path outputDir = Path.of(args[2]).toAbsolutePath().normalize();
    Path backupDir = Path.of(args[3]).toAbsolutePath().normalize();
    String version = args.length >= 5 && !args[4].isBlank() ? args[4] : null;
    ApplyResult result = apply(root, outputDir, backupDir, true, version);
    System.out.println(result.report().toText());
    System.out.println("Backup: " + result.backupDir() + " (" + result.backupFiles().size()
        + " file(s))");
    System.out.println("Outputs written:");
    if (result.writtenOutputs().isEmpty()) {
      System.out.println("  (none — no MIGRATED entries)");
    }
    for (Path out : result.writtenOutputs()) {
      System.out.println("  " + out);
    }
    System.out.print(result.rollbackNote());
    if (args.length >= 6 && !args[5].isBlank()) {
      Path reportDir = Path.of(args[5]).toAbsolutePath().normalize();
      for (Path written : result.writeReport(reportDir)) {
        System.out.println("Report archived: " + written);
      }
    }
  }
}
