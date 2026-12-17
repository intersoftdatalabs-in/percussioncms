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
package com.percussion.rx.services.deployer;

import com.percussion.deployer.client.IPSDeployConstants;
import com.percussion.deployer.objectstore.PSArchive;
import com.percussion.deployer.objectstore.PSArchiveDetail;
import com.percussion.deployer.objectstore.PSArchiveInfo;
import com.percussion.deployer.objectstore.PSDescriptor;
import com.percussion.deployer.objectstore.PSExportDescriptor;
import com.percussion.deployer.server.PSDeploymentHandler;
import com.percussion.deployer.server.PSExportJob;
import com.percussion.rx.config.IPSConfigService;
import com.percussion.server.PSRequest;
import com.percussion.server.PSServer;
import com.percussion.server.job.PSJobRunner;
import com.percussion.services.pkginfo.IPSPkgInfoService;
import com.percussion.services.pkginfo.PSPkgInfoServiceLocator;
import com.percussion.services.pkginfo.data.PSPkgInfo;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.File;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.w3c.dom.Document;

/**
 * Exports an installed package as a {@code .ppkg} archive through {@link PSExportJob} (#8398).
 *
 * <p>The descriptor is loaded from the export descriptor directory (source packages) or from the
 * installed package archive detail (binary packages). Configuration files required by {@link
 * PSExportJob} are staged into the deployment temp-config directory from the installed archive
 * when missing. Collaborators and directories are injectable for unit tests.
 */
public class PSPackageExport {

  private static final Logger log = LogManager.getLogger(PSPackageExport.class);

  private static final Pattern UNSAFE_FILENAME_CHARS =
      Pattern.compile("[\\x00-\\x1F\\x7F\"\\\\/:*?<>|]");

  /** Runs the export job and returns the generated archive file. */
  @FunctionalInterface
  public interface ExportJobRunner {
    /**
     * Exports the supplied descriptor.
     *
     * @param descriptor the package export descriptor, never {@code null}.
     * @return the generated archive file, never {@code null}.
     * @throws Exception if the export job fails.
     */
    File run(PSExportDescriptor descriptor) throws Exception;
  }

  /** Signals that an export was requested for an unknown package. */
  public static final class PSPackageNotFoundException extends Exception {
    private static final long serialVersionUID = 1L;

    /**
     * Creates the not-found error.
     *
     * @param message the detail message.
     */
    public PSPackageNotFoundException(String message) {
      super(message);
    }
  }

  /** Signals that the export could not be prepared or completed. */
  public static final class PSPackageExportException extends Exception {
    private static final long serialVersionUID = 1L;

    /**
     * Creates the export error.
     *
     * @param message the detail message.
     * @param cause the underlying cause, may be {@code null}.
     */
    public PSPackageExportException(String message, Throwable cause) {
      super(message, cause);
    }

    /**
     * Creates the export error.
     *
     * @param message the detail message.
     */
    public PSPackageExportException(String message) {
      super(message);
    }
  }

  /** Result of a completed package export. */
  public static final class ExportResult {
    private final String filename;
    private final File archiveFile;

    /**
     * Creates the result.
     *
     * @param filename the download filename, never {@code null}.
     * @param archiveFile the generated archive file, never {@code null}.
     */
    public ExportResult(String filename, File archiveFile) {
      this.filename = filename;
      this.archiveFile = archiveFile;
    }

    /**
     * Returns the safe download filename.
     *
     * @return the filename ending with {@code .ppkg}.
     */
    public String getFilename() {
      return filename;
    }

    /**
     * Returns the generated archive file.
     *
     * @return the archive file.
     */
    public File getArchiveFile() {
      return archiveFile;
    }
  }

  private final IPSPkgInfoService pkgInfoService;
  private final List<Path> descriptorDirs;
  private final List<Path> packageSearchDirs;
  private final Path configTempDir;
  private final ExportJobRunner exportJobRunner;

  /** Production constructor using server locators and directories. */
  public PSPackageExport() {
    this(
        PSPkgInfoServiceLocator.getPkgInfoService(),
        List.of(
            PSDeploymentHandler.EXPORT_DESC_DIR.toPath(),
            Path.of(PSDeploymentHandler.IMPORT_ARCHIVE_DIR)),
        defaultPackageSearchDirs(),
        Path.of(PSDeploymentHandler.TEMP_CONFIG_DIR),
        PSPackageExport::runExportJob);
  }

  /**
   * Creates an exporter with explicit collaborators (package-private for tests).
   *
   * @param pkgInfoService package info lookup.
   * @param exportDescDir directory containing source export descriptors.
   * @param packageSearchDirs directories searched for installed {@code .ppkg} archives.
   * @param configTempDir temp-config directory used by {@link PSExportJob}.
   * @param exportJobRunner export job invocation.
   */
  PSPackageExport(
      IPSPkgInfoService pkgInfoService,
      Path exportDescDir,
      List<Path> packageSearchDirs,
      Path configTempDir,
      ExportJobRunner exportJobRunner) {
    this(
        pkgInfoService,
        exportDescDir == null ? List.of() : List.of(exportDescDir),
        packageSearchDirs,
        configTempDir,
        exportJobRunner);
  }

  /**
   * Creates an exporter with explicit descriptor search directories (package-private for tests).
   *
   * @param pkgInfoService package info lookup.
   * @param descriptorDirs directories searched for export descriptor XML files.
   * @param packageSearchDirs directories searched for installed {@code .ppkg} archives.
   * @param configTempDir temp-config directory used by {@link PSExportJob}.
   * @param exportJobRunner export job invocation.
   */
  PSPackageExport(
      IPSPkgInfoService pkgInfoService,
      List<Path> descriptorDirs,
      List<Path> packageSearchDirs,
      Path configTempDir,
      ExportJobRunner exportJobRunner) {
    this.pkgInfoService = pkgInfoService;
    this.descriptorDirs = descriptorDirs == null ? List.of() : List.copyOf(descriptorDirs);
    this.packageSearchDirs = packageSearchDirs == null ? List.of() : List.copyOf(packageSearchDirs);
    this.configTempDir = configTempDir;
    this.exportJobRunner = exportJobRunner;
  }

  /**
   * Exports the named installed package as a {@code .ppkg} archive.
   *
   * @param packageName the package descriptor name, may not be blank.
   * @return the export result, never {@code null}.
   * @throws PSPackageNotFoundException if no installed package matches {@code packageName}.
   * @throws PSPackageExportException if the descriptor/config or export job fails.
   */
  public ExportResult export(String packageName)
      throws PSPackageNotFoundException, PSPackageExportException {
    if (StringUtils.isBlank(packageName)) {
      throw new IllegalArgumentException("packageName may not be blank");
    }
    String name = packageName.trim();
    if (!isSafeNameSegment(name)) {
      throw new IllegalArgumentException("Invalid package name: " + packageName);
    }
    PSPkgInfo info = pkgInfoService.findPkgInfo(name);
    if (info == null || info.getLastAction() == PSPkgInfo.PackageAction.UNINSTALL) {
      throw new PSPackageNotFoundException("Package not found: " + name);
    }

    Path installedArchive = findInstalledArchive(name);
    PSExportDescriptor descriptor = resolveDescriptor(name, installedArchive);
    ensureConfigFiles(descriptor, installedArchive);
    try {
      File archive = exportJobRunner.run(descriptor);
      if (archive == null || !archive.isFile() || archive.length() == 0) {
        throw new PSPackageExportException("Package export produced no archive for " + name);
      }
      return new ExportResult(exportFilename(name), archive);
    } catch (PSPackageExportException e) {
      throw e;
    } catch (Exception e) {
      throw new PSPackageExportException(
          "Failed to export package " + name + ": " + StringUtils.defaultString(e.getMessage()), e);
    }
  }

  /**
   * Returns a safe {@code .ppkg} download filename for a package name.
   *
   * @param packageName the package name, may be {@code null}.
   * @return a basename ending with {@code .ppkg}, never {@code null}.
   */
  public static String exportFilename(String packageName) {
    String raw = StringUtils.defaultString(packageName).trim();
    String sanitized = UNSAFE_FILENAME_CHARS.matcher(raw).replaceAll("_").trim();
    if (sanitized.isEmpty() || ".".equals(sanitized) || "..".equals(sanitized)) {
      sanitized = "package";
    }
    if (!sanitized.toLowerCase(Locale.ROOT).endsWith(IPSDeployConstants.ARCHIVE_EXTENSION)) {
      sanitized = sanitized + IPSDeployConstants.ARCHIVE_EXTENSION;
    }
    return sanitized;
  }

  private PSExportDescriptor resolveDescriptor(String packageName, Path installedArchive)
      throws PSPackageExportException, PSPackageNotFoundException {
    for (Path descriptorDir : descriptorDirs) {
      if (descriptorDir == null) {
        continue;
      }
      Path descFile = resolveWithin(descriptorDir, packageName + ".xml");
      if (Files.isRegularFile(descFile)) {
        return loadDescriptorFile(descFile);
      }
    }
    if (installedArchive != null) {
      PSExportDescriptor fromArchive = loadDescriptorFromArchive(installedArchive);
      if (fromArchive != null) {
        return fromArchive;
      }
    }
    throw new PSPackageNotFoundException(
        "Cannot find package file or export descriptor for package: " + packageName);
  }

  private PSExportDescriptor loadDescriptorFile(Path descFile) throws PSPackageExportException {
    try {
      Document doc = PSDeploymentHandler.getDocumentFromFile(descFile.toFile(), "export descriptor");
      return new PSExportDescriptor(doc.getDocumentElement());
    } catch (Exception e) {
      throw new PSPackageExportException(
          "Cannot read export descriptor " + descFile.getFileName() + ": " + e.getMessage(), e);
    }
  }

  private PSExportDescriptor loadDescriptorFromArchive(Path archivePath)
      throws PSPackageExportException {
    PSArchive archive = null;
    try {
      archive = new PSArchive(archivePath.toFile());
      PSArchiveInfo info = archive.getArchiveInfo(true);
      PSArchiveDetail detail = info == null ? null : info.getArchiveDetail();
      return detail == null ? null : detail.getExportDescriptor();
    } catch (Exception e) {
      throw new PSPackageExportException(
          "Cannot read export descriptor from package archive "
              + archivePath.getFileName()
              + ": "
              + e.getMessage(),
          e);
    } finally {
      if (archive != null) {
        archive.close();
      }
    }
  }

  private Path findInstalledArchive(String packageName) {
    if (packageSearchDirs == null) {
      return null;
    }
    for (Path dir : packageSearchDirs) {
      if (dir == null) {
        continue;
      }
      Path candidate = resolveWithin(dir, packageName + IPSDeployConstants.ARCHIVE_EXTENSION);
      if (Files.isRegularFile(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  private static boolean isSafeNameSegment(String value) {
    return StringUtils.isNotBlank(value)
        && value.indexOf('/') < 0
        && value.indexOf('\\') < 0
        && value.indexOf(':') < 0
        && value.indexOf('\0') < 0
        && !value.contains("..")
        && !".".equals(value.trim());
  }

  private static Path resolveWithin(Path baseDir, String fileName) {
    if (!isSafeNameSegment(fileName)) {
      throw new IllegalArgumentException("Unsafe package path segment: " + fileName);
    }
    Path base = baseDir.toAbsolutePath().normalize();
    Path resolved = base.resolve(fileName).normalize();
    if (!resolved.startsWith(base)) {
      throw new IllegalArgumentException(
          "Resolved package path escapes base directory: " + fileName);
    }
    return resolved;
  }

  private void ensureConfigFiles(PSExportDescriptor descriptor, Path installedArchive)
      throws PSPackageExportException {
    if (descriptor == null || configTempDir == null) {
      return;
    }
    String name = descriptor.getName();
    if (!isSafeNameSegment(name)) {
      throw new PSPackageExportException(
          "Package descriptor name is invalid for export: " + name);
    }
    if (StringUtils.isNotBlank(descriptor.getConfigDefFile())) {
      Path target = resolveWithin(configTempDir, name + "_configDef.xml");
      if (!Files.isRegularFile(target)) {
        ensureConfigEntry(installedArchive, IPSConfigService.ConfigTypes.CONFIG_DEF, target, name);
      }
    }
    if (StringUtils.isNotBlank(descriptor.getLocalConfigFile())) {
      Path target = resolveWithin(configTempDir, name + "_localConfig.xml");
      if (!Files.isRegularFile(target)) {
        ensureConfigEntry(installedArchive, IPSConfigService.ConfigTypes.LOCAL_CONFIG, target, name);
      }
    }
  }

  private void ensureConfigEntry(
      Path installedArchive, IPSConfigService.ConfigTypes configType, Path target, String packageName)
      throws PSPackageExportException {
    if (installedArchive == null) {
      throw new PSPackageExportException(
          "Configuration file required to export package " + packageName + " is missing.");
    }
    String entry = PSDescriptor.getConfigArchiveEntryPath(configType);
    PSArchive archive = null;
    try {
      Files.createDirectories(target.getParent());
      archive = new PSArchive(installedArchive.toFile());
      try (InputStream in = archive.getFile(entry)) {
        if (in == null) {
          throw new PSPackageExportException(
              "Package archive for " + packageName + " does not contain " + entry + ".");
        }
        Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
      }
    } catch (PSPackageExportException e) {
      throw e;
    } catch (Exception e) {
      throw new PSPackageExportException(
          "Configuration file " + entry + " for package " + packageName + " is missing or unreadable.",
          e);
    } finally {
      if (archive != null) {
        archive.close();
      }
    }
  }

  private static List<Path> defaultPackageSearchDirs() {
    Path rxDir = PSServer.getRxDir().toPath();
    return List.of(
        rxDir.resolve("Packages").resolve("Percussion"),
        rxDir.resolve("Packages"),
        rxDir.resolve("rx_resources").resolve("widgets_generated"));
  }

  /**
   * Runs {@link PSExportJob} synchronously for the supplied descriptor.
   *
   * @param descriptor the export descriptor.
   * @return the generated archive file.
   * @throws Exception if the request, job initialization, or export fails.
   */
  private static synchronized File runExportJob(PSExportDescriptor descriptor) throws Exception {
    PSRequest request = (PSRequest) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_PSREQUEST);
    if (request == null) {
      throw new IllegalStateException("No active request is available to run the export job.");
    }
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    doc.appendChild(descriptor.toXml(doc));
    PSExportJob job = new PSExportJob();
    job.init(1, doc, request, new Properties());
    job.run();
    if (job.getStatus() == PSJobRunner.ABORT_STATUS) {
      throw new IllegalStateException(
          "Package export failed: " + StringUtils.defaultString(job.getStatusMessage()));
    }
    File archive =
        new File(
            PSDeploymentHandler.EXPORT_ARCHIVE_DIR,
            descriptor.getName() + IPSDeployConstants.ARCHIVE_EXTENSION);
    if (!archive.isFile() || archive.length() == 0) {
      log.error("Export job did not produce archive {}", archive.getAbsolutePath());
      throw new IllegalStateException(
          "Package export produced no archive for " + descriptor.getName());
    }
    Path unique =
        Files.createTempFile(archive.getParentFile().toPath(), "ppkg-export-", ".ppkg");
    Files.move(archive.toPath(), unique, StandardCopyOption.REPLACE_EXISTING);
    return unique.toFile();
  }
}
