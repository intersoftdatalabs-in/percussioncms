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

import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
/**
 * Runs {@code PSRxFix} repository fix-up modules from {@code perc-doctor}
 * ({@code fix-repository}).
 *
 * <p>Selection uses the user-visible operation names from {@link RepositoryFixCatalog} (the same
 * names the Admin Doctor UI and REST surface speak). With {@code --dry-run} (or when {@code
 * preview} is true) the command validates the selection and reports what would run without
 * touching the database; otherwise it delegates to the configured {@link RepositoryFixRunner}
 * (production: the CMS {@code PSRxFixCmd} runner in a child JVM on the CMS host).
 */
public final class FixRepositoryCommand {

  /** CLI command token. */
  public static final String COMMAND_NAME = "fix-repository";

  /** Error text when no fix is selected. */
  static final String NO_SELECTION = "At least one repository fix must be selected (--fix or --all)";

  private FixRepositoryCommand() {}

  /**
   * Run with the production runner.
   *
   * @param installRoot CMS install root (must exist and be a directory)
   * @param dryRun true for preview only; false to apply
   * @param fixes selected operation names (ignored when {@code runAll} is true)
   * @param runAll true to run every catalog fix
   * @return one report per fix
   * @throws IllegalArgumentException when the selection is empty or unknown, or the install
   *     layout / repository config is unusable
   * @throws IOException on runner I/O failures
   */
  public static List<RepositoryFixReport> execute(
      Path installRoot, boolean dryRun, List<String> fixes, boolean runAll) throws IOException {
    return execute(
        installRoot,
        dryRun,
        fixes,
        runAll,
        new RepositoryFixRunner.ProcessRepositoryFixRunner());
  }

  /**
   * Run with an injected runner (unit tests).
   *
   * @param installRoot CMS install root (must exist and be a directory)
   * @param dryRun true for preview only; false to apply
   * @param fixes selected operation names (ignored when {@code runAll} is true)
   * @param runAll true to run every catalog fix
   * @param runner fix runner; never null
   * @return one report per fix
   * @throws IllegalArgumentException when the selection is empty or unknown, or the install
   *     layout / repository config is unusable
   * @throws IOException on runner I/O failures
   */
  public static List<RepositoryFixReport> execute(
      Path installRoot,
      boolean dryRun,
      List<String> fixes,
      boolean runAll,
      RepositoryFixRunner runner)
      throws IOException {
    Path root = InstallRootGuard.requireInstallRoot(installRoot);
    Objects.requireNonNull(runner, "runner");
    List<RepositoryFixCatalog.FixEntry> selected = resolveSelection(fixes, runAll);
    // The runner owns preview semantics: preview validates + reports what would run
    // without database I/O; apply delegates to the CMS runner.
    return runner.run(root, selected, dryRun);
  }

  private static List<RepositoryFixCatalog.FixEntry> resolveSelection(
      List<String> fixes, boolean runAll) {
    if (runAll) {
      return new ArrayList<>(RepositoryFixCatalog.entries());
    }
    return RepositoryFixCatalog.entriesFor(fixes);
  }
}
