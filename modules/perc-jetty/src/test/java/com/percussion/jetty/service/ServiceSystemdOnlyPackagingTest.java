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

package com.percussion.jetty.service;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.zip.ZipFile;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * GH-1978 / GH-962 slice 3, GH-1976 slice 4: packaging proof for CMS Jetty Linux service assets.
 *
 * <p>Asserts that the systemd-only surface (native systemd unit template + installer + ops
 * README) remains present under {@code src/main/jetty/service/}, is staged into the assembly
 * distribution tree, and is present in the packaged zip/tar when those artifacts exist. Does not
 * perform a live {@code systemctl} soak.
 *
 * <p><b>GH-1976 policy:</b> init.d is REPLACED by systemd (written ops decision on #1976; soak
 * signed off on #1989). The {@code --initd} SysV registration path is removed; a legacy
 * init.d-only install migrates on install.
 */
class ServiceSystemdOnlyPackagingTest {

  private static final Path SERVICE_SRC = Path.of("src", "main", "jetty", "service");

  /** Required systemd-only files under service/ (Linux path + docs). */
  private static final String[] REQUIRED_LINUX_SERVICE_FILES = {
    "install-jetty-service.sh", "percussion-cms.service.in", "README-systemd.md",
  };

  /** Windows Procrun installer is out of scope for dual-ship but must keep shipping. */
  private static final String INSTALL_BAT = "install-jetty-service.bat";

  private static Path serviceDir;

  @BeforeAll
  static void resolveServiceDir() {
    serviceDir = SERVICE_SRC;
    if (!Files.isDirectory(serviceDir)) {
      // Reactor CWD may be repo root
      Path alt = Path.of("modules", "perc-jetty").resolve(SERVICE_SRC);
      if (Files.isDirectory(alt)) {
        serviceDir = alt;
      }
    }
    assertTrue(
        Files.isDirectory(serviceDir),
        () -> "missing jetty service dir at " + SERVICE_SRC.toAbsolutePath());
  }

  @Test
  void sourceTree_shipsSystemdOnlyLinuxServiceAssets() {
    for (String name : REQUIRED_LINUX_SERVICE_FILES) {
      Path f = serviceDir.resolve(name);
      assertTrue(
          Files.isRegularFile(f), () -> "missing systemd-only source " + f.toAbsolutePath());
    }
    assertTrue(
        Files.isRegularFile(serviceDir.resolve(INSTALL_BAT)),
        "Windows service installer must still ship alongside Linux systemd-only");
  }

  @Test
  void installScript_isSystemdOnlyWithLegacyMigration_gh1976Policy() throws IOException {
    Path script = serviceDir.resolve("install-jetty-service.sh");
    String text = Files.readString(script, StandardCharsets.UTF_8);
    assertTrue(text.contains("--initd is removed"), "--initd removal message (GH-1976)");
    assertTrue(text.contains("validateLegacyInitdInstall"), "legacy migration validation present");
    assertTrue(text.contains("teardownLegacyInitdInstall"), "legacy migration teardown present");
    assertTrue(text.contains("is_systemd_available"), "systemd path present");
    assertTrue(text.contains("installSystemdUnit"), "native unit install present");
    assertTrue(text.contains("/etc/init.d/"), "ExecStart helper path present");
    // GH-1976: SysV registration path and deferred dual-ship claim are gone.
    assertFalse(text.contains("function enableSysV"), "SysV registration path removed");
    assertFalse(
        text.contains("DEFERRED. Dual-ship is the permanent"),
        "must not claim deferred dual-ship after GH-1976 decision");
  }

  @Test
  void readme_documentsSystemdOnlyAndMigration() throws IOException {
    Path readme = serviceDir.resolve("README-systemd.md");
    String text = Files.readString(readme, StandardCharsets.UTF_8);
    assertTrue(
        text.contains("init.d") || text.contains("SysV"),
        "README must document init.d helper / SysV sync contract");
    assertTrue(text.contains("--initd"), "README must document --initd removal");
    assertTrue(
        text.toLowerCase().contains("systemd-only")
            && text.toLowerCase().contains("migrat"),
        "README must state systemd-only policy and legacy migration");
    assertFalse(
        text.contains("permanent policy"), "README must not claim dual-ship permanent");
  }

  @Test
  void assemblyStaging_includesServiceDirectoryWhenBuilt() throws IOException {
    Path staged = resolveAssemblyServiceDir();
    assumeTrue(
        staged != null && Files.isDirectory(staged),
        "assembly not staged yet (process-resources); source dual-ship assertions still apply");

    for (String name : REQUIRED_LINUX_SERVICE_FILES) {
      Path f = staged.resolve(name);
      assertTrue(
          Files.isRegularFile(f),
          () ->
              "staged assembly missing "
                  + f
                  + " — antrun must copy src/main/jetty (including service/) into"
                  + " target/distribution");
    }
  }

  @Test
  void packagedZip_containsServiceSystemdOnlyAssetsWhenPresent() throws IOException {
    List<Path> archives = findPackagedArchives();
    assumeTrue(
        !archives.isEmpty(),
        "no perc-jetty zip/tar yet (package phase); source dual-ship assertions still apply");

    for (Path archive : archives) {
      if (!archive.getFileName().toString().endsWith(".zip")) {
        // tar.gz: open as zip may fail; only assert zip here (same fileSet content)
        continue;
      }
      Set<String> names = new HashSet<>();
      try (ZipFile zip = new ZipFile(archive.toFile())) {
        zip.stream().map(e -> e.getName().replace('\\', '/')).forEach(names::add);
      } catch (IOException io) {
        fail("Could not read " + archive + ": " + io.getMessage());
      }
      for (String required : REQUIRED_LINUX_SERVICE_FILES) {
        String needle = "service/" + required;
        assertTrue(
            names.stream().anyMatch(n -> n.equals(needle) || n.endsWith("/" + needle)),
            () -> archive + " must contain " + needle + " (GH-1976 systemd-only packaging)");
      }
    }
  }

  private static Path resolveAssemblyServiceDir() {
    Path moduleDist = Path.of("target", "distribution", "service");
    if (Files.isDirectory(moduleDist)) {
      return moduleDist;
    }
    Path reactorDist = Path.of("modules", "perc-jetty", "target", "distribution", "service");
    if (Files.isDirectory(reactorDist)) {
      return reactorDist;
    }
    return null;
  }

  private static List<Path> findPackagedArchives() throws IOException {
    List<Path> found = new ArrayList<>();
    for (Path target : List.of(Path.of("target"), Path.of("modules", "perc-jetty", "target"))) {
      if (!Files.isDirectory(target)) {
        continue;
      }
      try (DirectoryStream<Path> stream = Files.newDirectoryStream(target, "perc-jetty-*")) {
        for (Path p : stream) {
          String n = p.getFileName().toString();
          if (n.endsWith(".zip") || n.endsWith(".tar.gz")) {
            found.add(p);
          }
        }
      }
    }
    return found;
  }
}
