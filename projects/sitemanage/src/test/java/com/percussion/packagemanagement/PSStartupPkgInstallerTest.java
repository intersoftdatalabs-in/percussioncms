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
package com.percussion.packagemanagement;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import com.percussion.deployer.server.IPSPackageInstaller;
import com.percussion.maintenance.service.IPSMaintenanceManager;
import com.percussion.packagemanagement.PSPackageFileEntry.PackageFileStatus;
import com.percussion.rx.services.deployer.IPSPackageUninstaller;
import com.percussion.services.notification.IPSNotificationListener;
import com.percussion.services.notification.IPSNotificationService;
import com.percussion.services.notification.PSNotificationEvent;
import com.percussion.services.notification.PSNotificationEvent.EventType;
import com.percussion.utils.io.PathUtils;
import com.percussion.utils.jdbc.PSConnectionHelper;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.MockedStatic;

/**
 * Adjudication (#9281): restored hermetic coverage for {@link PSStartupPkgInstaller} (previously a
 * disabled placeholder). Runs the real uninstall/install package-list workflows against a
 * thread-scoped temporary rx dir, with mocked installer/uninstaller/maintenance collaborators and a
 * stubbed JDBC diagnostic connection so no database is required.
 */
class PSStartupPkgInstallerTest {

  private static final String LIST_RELATIVE_PATH =
      Path.of("rxconfig", "Installer", "InstallPackages.xml").toString();
  private static final String LOG_RELATIVE_PATH =
      Path.of("rxconfig", "Installer", "InstallPackages.log").toString();

  @TempDir Path tempDir;

  private PSStartupPkgInstaller installer;
  private IPSPackageInstaller packageInstaller;
  private IPSPackageUninstaller packageUninstaller;
  private IPSMaintenanceManager maintenanceManager;
  private Path packageListFile;
  private Path packagesDir;

  @BeforeEach
  void setUp() throws IOException {
    PathUtils.setThreadOnlyRxDir(tempDir.toFile());
    packageListFile = tempDir.resolve("rxconfig").resolve("Installer").resolve("InstallPackages.xml");
    Files.createDirectories(packageListFile.getParent());
    packagesDir = tempDir.resolve("packages");
    Files.createDirectories(packagesDir);

    installer = new PSStartupPkgInstaller();
    packageInstaller = mock(IPSPackageInstaller.class);
    packageUninstaller = mock(IPSPackageUninstaller.class);
    maintenanceManager = mock(IPSMaintenanceManager.class);
    installer.setPackageFileListPath(LIST_RELATIVE_PATH);
    installer.setLogFilePath(LOG_RELATIVE_PATH);
    installer.setPackageDir(packagesDir.toFile());
    installer.setPackageInstaller(packageInstaller);
    installer.setPackageUninstaller(packageUninstaller);
    installer.setMaintenanceManager(maintenanceManager);
  }

  @AfterEach
  void tearDown() {
    PathUtils.unsetThreadOnlyRxDir(tempDir.toFile());
  }

  private static PSPackageFileEntry entry(String name, PackageFileStatus status) {
    var entry = new PSPackageFileEntry();
    entry.setPackageName(name);
    entry.setStatus(status);
    return entry;
  }

  private void writePackageList(PSPackageFileEntry... entries) throws IOException {
    var list = new PSPackageFileList();
    list.setEntries(List.of(entries));
    Files.writeString(packageListFile, list.toXml());
  }

  private PSPackageFileList readPackageList() {
    try {
      return PSPackageFileList.fromXml(Files.readString(packageListFile));
    } catch (IOException e) {
      throw new AssertionError("Unable to read package list", e);
    }
  }

  private Optional<PackageFileStatus> statusOf(String packageName) {
    return readPackageList().getEntries().stream()
        .filter(entry -> packageName.equals(entry.getPackageName()))
        .map(PSPackageFileEntry::getStatus)
        .findFirst();
  }

  private String logContent() {
    Path logFile = tempDir.resolve(LOG_RELATIVE_PATH);
    try {
      return Files.exists(logFile) ? Files.readString(logFile) : "";
    } catch (IOException e) {
      throw new AssertionError("Unable to read installer log", e);
    }
  }

  private MockedStatic<PSConnectionHelper> mockNoDatabase() {
    MockedStatic<PSConnectionHelper> connectionHelper = mockStatic(PSConnectionHelper.class);
    connectionHelper
        .when(PSConnectionHelper::getDbConnection)
        .thenThrow(new SQLException("no database in unit test"));
    return connectionHelper;
  }

  @Test
  void getProcessId_returnsClassName() {
    assertEquals(PSStartupPkgInstaller.class.getName(), installer.getProcessId());
  }

  @Test
  void setPackageUninstaller_isReturnedByGetter() {
    assertSame(packageUninstaller, installer.getPackageUninstaller());
  }

  @Test
  void setNotificationService_registersCorePostInitListener() {
    IPSNotificationService notificationService = mock(IPSNotificationService.class);

    installer.setNotificationService(notificationService);

    verify(notificationService)
        .addListener(eq(EventType.CORE_SERVER_POST_INIT), any(IPSNotificationListener.class));
  }

  @Test
  void notifyEvent_ignoresUnrelatedEvents() {
    assertDoesNotThrow(
        () -> installer.notifyEvent(PSNotificationEvent.create(EventType.CONTENT_CHANGED, "x")));
    verifyNoInteractions(maintenanceManager, packageInstaller, packageUninstaller);
  }

  @Test
  void uninstallPackages_uninstallsAndRewritesStatuses() throws Exception {
    writePackageList(
        entry("pkgA", PackageFileStatus.UNINSTALL),
        entry("pkgB", PackageFileStatus.REVERT),
        entry("pkgC", PackageFileStatus.INSTALLED));

    installer.uninstallPackages();

    verify(packageUninstaller).uninstallPackages("pkgA", false);
    verify(packageUninstaller).uninstallPackages("pkgB", true);
    verify(maintenanceManager).startingWork(installer);
    verify(maintenanceManager).workCompleted(installer);
    verify(maintenanceManager, never()).workFailed(installer);
    assertEquals(Optional.empty(), statusOf("pkgA"));
    assertEquals(Optional.of(PackageFileStatus.PENDING), statusOf("pkgB"));
    assertEquals(Optional.of(PackageFileStatus.INSTALLED), statusOf("pkgC"));
    String log = logContent();
    assertTrue(log.contains("Uninstalling packages based on package file list"));
    assertTrue(log.contains("Packages successfully uninstalled"));
  }

  @Test
  void uninstallPackages_noEntriesToUninstall_logsAndLeavesFileUnchanged() throws Exception {
    writePackageList(entry("pkgC", PackageFileStatus.INSTALLED));
    String original = Files.readString(packageListFile);

    installer.uninstallPackages();

    verifyNoInteractions(packageUninstaller, packageInstaller);
    verify(maintenanceManager).workCompleted(installer);
    assertEquals(original, Files.readString(packageListFile));
    assertTrue(logContent().contains("No packages to uninstall"));
  }

  @Test
  void uninstallPackages_missingListFile_reportsMaintenanceFailure() {
    installer.uninstallPackages();

    verify(maintenanceManager).workFailed(installer);
    verifyNoInteractions(packageUninstaller, packageInstaller);
    assertTrue(logContent().contains("Uninstalling packages based on package file list"));
  }

  @Test
  void installPackages_installsPendingAndRevertEntriesAndRewritesStatuses() throws Exception {
    writePackageList(
        entry("pkgNew", PackageFileStatus.PENDING),
        entry("pkgRev", PackageFileStatus.REVERT),
        entry("pkgDone", PackageFileStatus.INSTALLED),
        entry("pkgUn", PackageFileStatus.UNINSTALL));
    Path newPackage = packagesDir.resolve("pkgNew.ppkg");
    Path revPackage = packagesDir.resolve("pkgRev.ppkg");
    Files.writeString(newPackage, "package");
    Files.writeString(revPackage, "package");

    try (MockedStatic<PSConnectionHelper> ignored = mockNoDatabase()) {
      installer.installPackages();
    }

    verify(packageInstaller).installPackage(newPackage.toFile(), true);
    verify(packageInstaller).installPackage(revPackage.toFile(), false);
    verify(maintenanceManager).startingWork(installer);
    verify(maintenanceManager).workCompleted(installer);
    verify(maintenanceManager, never()).workFailed(installer);
    assertEquals(Optional.of(PackageFileStatus.INSTALLED), statusOf("pkgNew"));
    assertEquals(Optional.of(PackageFileStatus.INSTALLED), statusOf("pkgRev"));
    assertEquals(Optional.of(PackageFileStatus.INSTALLED), statusOf("pkgDone"));
    assertEquals(Optional.of(PackageFileStatus.UNINSTALL), statusOf("pkgUn"));
    String log = logContent();
    assertTrue(log.contains("Package install JDBC diagnostics unavailable"));
    assertTrue(log.contains("Package installation completed"));
  }

  @Test
  void installPackages_missingPackageFile_marksFailedAndFailsMaintenance() throws Exception {
    writePackageList(entry("pkgMissing", PackageFileStatus.PENDING));

    try (MockedStatic<PSConnectionHelper> ignored = mockNoDatabase()) {
      installer.installPackages();
    }

    verifyNoInteractions(packageInstaller);
    verify(maintenanceManager).workFailed(installer);
    verify(maintenanceManager, never()).workCompleted(installer);
    assertEquals(Optional.of(PackageFileStatus.FAILED), statusOf("pkgMissing"));
    String log = logContent();
    assertTrue(log.contains("failed to install"));
    assertTrue(log.contains("Package installation aborted due to errors"));
  }

  @Test
  void installPackages_noEntriesToInstall_logsUpToDateAndLeavesFileUnchanged() throws Exception {
    writePackageList(entry("pkgDone", PackageFileStatus.INSTALLED));
    String original = Files.readString(packageListFile);

    try (MockedStatic<PSConnectionHelper> ignored = mockNoDatabase()) {
      installer.installPackages();
    }

    verifyNoInteractions(packageInstaller);
    verify(maintenanceManager).workCompleted(installer);
    assertEquals(original, Files.readString(packageListFile));
    assertNotNull(logContent());
    assertTrue(logContent().contains("All packages are up to date."));
  }
}
