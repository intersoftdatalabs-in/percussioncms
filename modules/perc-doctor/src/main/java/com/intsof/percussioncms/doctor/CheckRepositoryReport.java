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

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * Read-only repository health checklist report for {@code check-repository}. Never implies
 * filesystem mutations or database writes.
 */
public final class CheckRepositoryReport {

  /** Outcome severity for a single repository check. */
  public enum CheckStatus {
    /** Expected condition met. */
    PASS,
    /** Non-fatal concern (weak defaults, production hygiene). */
    WARN,
    /** Critical misconfig or unreadable required config. */
    FAIL,
    /** Pure information (documented default, not necessarily wrong). */
    INFO
  }

  /** One checklist row. */
  public static final class Check {
    private final String id;
    private final CheckStatus status;
    private final String message;
    private final Path path;

    /**
     * Constructs a new instance.
     *
     * @param id stable machine-oriented check id (e.g. {@code repository.propertiesPresent})
     * @param status outcome severity
     * @param message human-readable detail
     * @param path optional related path under install root (may be null)
     */
    public Check(String id, CheckStatus status, String message, Path path) {
      this.id = Objects.requireNonNull(id, "id");
      this.status = Objects.requireNonNull(status, "status");
      this.message = Objects.requireNonNull(message, "message");
      this.path = path;
    }

    /**
     * Returns the value.
     *
     * @return stable check id
     */
    public String getId() {
      return id;
    }

    /**
     * Returns the value.
     *
     * @return outcome severity
     */
    public CheckStatus getStatus() {
      return status;
    }

    /**
     * Returns the value.
     *
     * @return human-readable detail
     */
    public String getMessage() {
      return message;
    }

    /**
     * Returns the value.
     *
     * @return related path, or null
     */
    public Path getPath() {
      return path;
    }
  }

  private final String command;
  private final Path installRoot;
  private final boolean dryRun;
  private final List<Check> checks = new ArrayList<>();

  /**
   * Constructs a new instance.
   *
   * @param command command token ({@code check-repository})
   * @param installRoot resolved install root
   * @param dryRun echoed global flag (check-repository never mutates regardless)
   */
  public CheckRepositoryReport(String command, Path installRoot, boolean dryRun) {
    this.command = Objects.requireNonNull(command, "command");
    this.installRoot = Objects.requireNonNull(installRoot, "installRoot");
    this.dryRun = dryRun;
  }

  /**
   * Append a checklist entry.
   *
   * @param check the value
   */
  public void add(Check check) {
    checks.add(Objects.requireNonNull(check, "check"));
  }

  /**
   * Returns the value.
   *
   * @return command token
   */
  public String getCommand() {
    return command;
  }

  /**
   * Returns the value.
   *
   * @return install root used for this run
   */
  public Path getInstallRoot() {
    return installRoot;
  }

  /**
   * Returns the value.
   *
   * @return echoed dry-run flag
   */
  public boolean isDryRun() {
    return dryRun;
  }

  /**
   * Returns the value.
   *
   * @return checklist rows
   */
  public List<Check> getChecks() {
    return List.copyOf(checks);
  }

  /**
   * Returns the value.
   *
   * @return number of checklist rows
   */
  public int getCheckCount() {
    return checks.size();
  }

  /**
   * Returns the value.
   *
   * @return number of PASS rows
   */
  public int getPassCount() {
    return (int) checks.stream().filter(c -> c.getStatus() == CheckStatus.PASS).count();
  }

  /**
   * Returns the value.
   *
   * @return number of WARN rows
   */
  public int getWarnCount() {
    return (int) checks.stream().filter(c -> c.getStatus() == CheckStatus.WARN).count();
  }

  /**
   * Returns the value.
   *
   * @return number of FAIL rows
   */
  public int getFailCount() {
    return (int) checks.stream().filter(c -> c.getStatus() == CheckStatus.FAIL).count();
  }

  /**
   * Returns the value.
   *
   * @return number of INFO rows
   */
  public int getInfoCount() {
    return (int) checks.stream().filter(c -> c.getStatus() == CheckStatus.INFO).count();
  }

  /**
   * A repository is healthy when no check failed.
   *
   * @return true when {@link #getFailCount()} is zero
   */
  public boolean isHealthy() {
    return getFailCount() == 0;
  }
}
