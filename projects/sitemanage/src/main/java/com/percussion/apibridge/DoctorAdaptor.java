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
package com.percussion.apibridge;

import static com.percussion.webservices.PSWebserviceUtils.getUserRoles;

import com.intsof.percussioncms.doctor.api.DoctorApiService;
import com.intsof.percussioncms.doctor.api.DoctorInstallRootProvider;
import com.intsof.percussioncms.doctor.api.DoctorReportView;
import com.intsof.percussioncms.doctor.api.DoctorRequest;
import com.intsof.percussioncms.doctor.api.DoctorUnknownCommandException;
import com.percussion.rest.admintools.DoctorCommandReport;
import com.percussion.rest.admintools.DoctorCommandRequest;
import com.percussion.rest.admintools.DoctorCommandSummary;
import com.percussion.rest.admintools.IDoctorAdaptor;
import com.percussion.rest.admintools.IRxFixAdaptor;
import com.percussion.rest.admintools.RxFixReport;
import com.percussion.rest.admintools.RxFixSummary;
import com.percussion.rest.admintools.UnknownDoctorCommandException;
import com.percussion.system.utils.PSSiteManageBean;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;

/**
 * sitemanage apibridge for the unified Admin Doctor tool (#8197).
 *
 * <p>AuthZ: Admin role only. Repository fixes delegate to the injected {@link IRxFixAdaptor}
 * (the same {@code PSRxFix} engine the deprecated {@code /services/rxfix} surface uses);
 * diagnostics and cleanups run through the {@code perc-doctor} {@link DoctorApiService} against
 * the server install root.
 */
@PSSiteManageBean
@Lazy
public class DoctorAdaptor implements IDoctorAdaptor {

  static final String ADMIN_REQUIRED = "Admin role required to run Doctor";

  static final String NO_SELECTION = "At least one repository fix must be selected";

  /** Catalog entries served through {@code POST /services/doctor/commands/{command}}. */
  private static final Set<String> RUNNABLE_COMMANDS =
      Set.of(
          "diagnose",
          "health",
          "check-config",
          "check-logs",
          "check-startup-logs",
          "check-repository",
          "fix-permissions",
          "clean-heap-dumps",
          "clean-install-backups",
          "clean-logs",
          "clean-temp");

  private final IRxFixAdaptor rxFixAdaptor;
  private final DoctorApiService apiService;
  private final Supplier<List<String>> userRolesSupplier;

  @Autowired
  public DoctorAdaptor(
      IRxFixAdaptor rxFixAdaptor, DoctorInstallRootProvider installRootProvider) {
    this(
        rxFixAdaptor,
        new DoctorApiService(
            Objects.requireNonNull(installRootProvider, "installRootProvider")),
        DoctorAdaptor::defaultUserRoles);
  }

  /** Package-visible constructor for isolated unit tests. */
  DoctorAdaptor(
      IRxFixAdaptor rxFixAdaptor,
      DoctorApiService apiService,
      Supplier<List<String>> userRolesSupplier) {
    this.rxFixAdaptor = Objects.requireNonNull(rxFixAdaptor, "rxFixAdaptor");
    this.apiService = Objects.requireNonNull(apiService, "apiService");
    this.userRolesSupplier = Objects.requireNonNull(userRolesSupplier, "userRolesSupplier");
  }

  @Override
  public List<DoctorCommandSummary> listCommands() {
    requireAdmin();
    List<DoctorCommandSummary> commands = new ArrayList<>();
    commands.add(
        new DoctorCommandSummary(
            "diagnose",
            "Read-only install checklist (layout, disk, config, Java, log dirs)",
            false,
            false,
            "commands"));
    commands.add(
        new DoctorCommandSummary(
            "health", "Alias for diagnose", false, false, "commands"));
    commands.add(
        new DoctorCommandSummary(
            "check-config",
            "Read-only value/misconfig checks (server + repository properties)",
            false,
            false,
            "commands"));
    commands.add(
        new DoctorCommandSummary(
            "check-logs",
            "Read-only ERROR/FATAL scan of CMS install/startup logs",
            false,
            false,
            "commands"));
    commands.add(
        new DoctorCommandSummary(
            "check-repository",
            "Read-only repository health checks (datasource config + fix catalog)",
            false,
            false,
            "commands"));
    commands.add(
        new DoctorCommandSummary(
            "fix-permissions",
            "Report/fix allowlisted launcher + log-dir modes (POSIX)",
            true,
            true,
            "commands"));
    commands.add(
        new DoctorCommandSummary(
            "clean-heap-dumps",
            "Remove recursive *.hprof under install root",
            true,
            true,
            "commands"));
    commands.add(
        new DoctorCommandSummary(
            "clean-install-backups",
            "Remove allowlisted installer/upgrade backups",
            true,
            true,
            "commands"));
    commands.add(
        new DoctorCommandSummary(
            "clean-logs",
            "Remove aged logs under known Jetty/CMS/DTS log dirs",
            true,
            true,
            "commands"));
    commands.add(
        new DoctorCommandSummary(
            "clean-temp",
            "Remove files under known install temp/work dirs",
            true,
            true,
            "commands"));
    commands.add(
        new DoctorCommandSummary(
            "fix-repository",
            "Preview and run PSRxFix database fix-up modules (via fixes endpoints)",
            true,
            true,
            "repository-fixes"));
    return commands;
  }

  @Override
  public List<RxFixSummary> listFixes() {
    requireAdmin();
    return rxFixAdaptor.listFixes();
  }

  @Override
  public List<RxFixReport> preview(List<String> fixes) {
    requireAdmin();
    requireSelection(fixes);
    return rxFixAdaptor.preview(fixes);
  }

  @Override
  public List<RxFixReport> execute(List<String> fixes) {
    requireAdmin();
    requireSelection(fixes);
    return rxFixAdaptor.execute(fixes);
  }

  @Override
  public DoctorCommandReport runCommand(String command, DoctorCommandRequest request) {
    requireAdmin();
    String normalized =
        command == null ? "" : command.trim().toLowerCase(Locale.ROOT);
    if (!RUNNABLE_COMMANDS.contains(normalized)) {
      throw new UnknownDoctorCommandException(command);
    }
    DoctorRequest body = new DoctorRequest();
    if (request != null) {
      body.setDryRun(request.getDryRun());
      body.setOlderThan(request.getOlderThan());
      body.setKeepCurrent(request.getKeepCurrent());
    }
    try {
      return toReport(apiService.execute(normalized, body));
    } catch (DoctorUnknownCommandException e) {
      throw new UnknownDoctorCommandException(command);
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (RuntimeException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalStateException("Doctor command failed: " + normalized, e);
    }
  }

  private static DoctorCommandReport toReport(DoctorReportView view) {
    DoctorCommandReport report = new DoctorCommandReport();
    report.setCommand(view.getCommand());
    report.setDryRun(view.isDryRun());
    report.setCandidateCount(view.getCandidateCount());
    report.setDeletedCount(view.getDeletedCount());
    report.setFailedCount(view.getFailedCount());
    List<DoctorCommandReport.DoctorCommandEntry> entries = new ArrayList<>();
    for (DoctorReportView.EntryView e : view.getEntries()) {
      entries.add(
          new DoctorCommandReport.DoctorCommandEntry(
              e.getPath() == null ? "" : e.getPath(),
              e.getSizeBytes(),
              e.getStatus(),
              e.getDetail()));
    }
    report.setEntries(entries);
    return report;
  }

  private void requireAdmin() {
    List<String> roles = userRolesSupplier.get();
    if (roles == null || !roles.contains("Admin")) {
      throw new SecurityException(ADMIN_REQUIRED);
    }
  }

  private static void requireSelection(List<String> fixes) {
    if (fixes == null || fixes.stream().allMatch(StringUtils::isBlank)) {
      throw new IllegalArgumentException(NO_SELECTION);
    }
  }

  private static List<String> defaultUserRoles() {
    try {
      List<String> roles = getUserRoles();
      if (roles == null) {
        return List.of();
      }
      // Defensive copy: callers may hand back fixed-size or unmodifiable lists.
      return List.copyOf(roles.stream().filter(StringUtils::isNotBlank).toList());
    } catch (RuntimeException e) {
      return List.of();
    }
  }
}
