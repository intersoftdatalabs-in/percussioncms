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

import com.intsof.percussioncms.doctor.DoctorCommandCatalog;
import com.intsof.percussioncms.doctor.api.DoctorAdminChecker;
import com.intsof.percussioncms.doctor.api.DoctorApiService;
import com.intsof.percussioncms.doctor.api.DoctorCommandView;
import com.intsof.percussioncms.doctor.api.DoctorInstallRootProvider;
import com.intsof.percussioncms.doctor.api.DoctorRequest;
import com.intsof.percussioncms.doctor.api.DoctorUnknownCommandException;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixEngine;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixReport;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixResult;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixSummary;
import com.percussion.doctor.PSDoctorAdminChecker;
import com.percussion.doctor.PSDoctorInstallRootProvider;
import com.percussion.doctor.PSDoctorRxFixEngine;
import com.percussion.rest.admintools.DoctorCommandEntry;
import com.percussion.rest.admintools.DoctorCommandReport;
import com.percussion.rest.admintools.DoctorCommandRequest;
import com.percussion.rest.admintools.DoctorCommandSummary;
import com.percussion.rest.admintools.DoctorFixReport;
import com.percussion.rest.admintools.DoctorFixResult;
import com.percussion.rest.admintools.DoctorFixSummary;
import com.percussion.rest.admintools.IDoctorAdaptor;
import com.percussion.rest.admintools.UnknownDoctorCommandException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.service.IPSUserService;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;

/**
 * sitemanage apibridge for the unified Admin Doctor REST surface (#8197).
 *
 * <p>AuthZ: Admin role only. Unauthorized callers surface as {@link SecurityException} (mapped to
 * HTTP 403 by {@code DoctorResource}). Diagnostics and cleanups run through perc-doctor's {@link
 * DoctorApiService}; RxFix repository/DB fixes run through {@link DoctorRxFixEngine}.
 */
@PSSiteManageBean
@Lazy
public class DoctorAdaptor implements IDoctorAdaptor {

  static final String ADMIN_REQUIRED = "Admin role required to run Doctor";
  static final String NO_SELECTION = "At least one RxFix must be selected";

  private final DoctorAdminChecker adminChecker;
  private final DoctorApiService apiService;
  private final DoctorRxFixEngine rxFixEngine;

  @Autowired
  public DoctorAdaptor(IPSUserService userService) {
    this(
        new PSDoctorAdminChecker(Objects.requireNonNull(userService, "userService")),
        new PSDoctorInstallRootProvider(),
        null,
        null);
  }

  /** Package-visible constructor for isolated unit tests. */
  DoctorAdaptor(
      DoctorAdminChecker adminChecker,
      DoctorInstallRootProvider installRootProvider,
      DoctorApiService apiService,
      DoctorRxFixEngine rxFixEngine) {
    this.adminChecker = Objects.requireNonNull(adminChecker, "adminChecker");
    Objects.requireNonNull(installRootProvider, "installRootProvider");
    this.rxFixEngine = rxFixEngine != null ? rxFixEngine : new PSDoctorRxFixEngine();
    this.apiService =
        apiService != null ? apiService : new DoctorApiService(installRootProvider, this.rxFixEngine);
  }

  @Override
  public List<DoctorCommandSummary> listCommands() {
    requireAdmin();
    List<DoctorCommandSummary> out = new ArrayList<>();
    for (DoctorCommandCatalog.Command command : apiService.listCommands()) {
      out.add(
          new DoctorCommandSummary(
              command.name(), command.description(), command.mutating()));
    }
    return out;
  }

  @Override
  public DoctorCommandReport runCommand(String command, DoctorCommandRequest request) {
    requireAdmin();
    DoctorRequest doctorRequest = new DoctorRequest();
    if (request != null) {
      doctorRequest.setDryRun(request.getDryRun());
      doctorRequest.setInstallRoot(request.getInstallRoot());
      doctorRequest.setOlderThan(request.getOlderThan());
      doctorRequest.setKeepCurrent(request.getKeepCurrent());
    }
    try {
      DoctorCommandView view = apiService.executeAny(command, doctorRequest);
      return toRest(view);
    } catch (DoctorUnknownCommandException e) {
      throw new UnknownDoctorCommandException(command == null ? "" : command.trim());
    } catch (IOException e) {
      throw new IllegalStateException("Doctor command failed", e);
    }
  }

  @Override
  public List<DoctorFixSummary> listFixes() {
    requireAdmin();
    List<DoctorFixSummary> out = new ArrayList<>();
    List<DoctorRxFixSummary> found = rxFixEngine.listFixes();
    if (found != null) {
      for (DoctorRxFixSummary summary : found) {
        if (summary != null && summary.getFixName() != null) {
          out.add(new DoctorFixSummary(summary.getFixName()));
        }
      }
    }
    return out;
  }

  @Override
  public List<DoctorFixReport> previewFixes(List<String> fixes) {
    return runFixes(fixes, true);
  }

  @Override
  public List<DoctorFixReport> executeFixes(List<String> fixes) {
    return runFixes(fixes, false);
  }

  private List<DoctorFixReport> runFixes(List<String> fixes, boolean preview) {
    requireAdmin();
    if (fixes == null || fixes.stream().allMatch(f -> f == null || f.isBlank())) {
      throw new IllegalArgumentException(NO_SELECTION);
    }
    List<DoctorRxFixReport> reports = rxFixEngine.run(fixes, preview);
    List<DoctorFixReport> out = new ArrayList<>();
    if (reports == null) {
      return out;
    }
    for (DoctorRxFixReport report : reports) {
      if (report == null) {
        continue;
      }
      out.add(new DoctorFixReport(report.getFixName(), toRestResults(report.getResults())));
    }
    return out;
  }

  private void requireAdmin() {
    boolean admin;
    try {
      admin = adminChecker.isCurrentUserAdmin();
    } catch (RuntimeException e) {
      admin = false;
    }
    if (!admin) {
      throw new SecurityException(ADMIN_REQUIRED);
    }
  }

  private static List<DoctorFixResult> toRestResults(List<DoctorRxFixResult> results) {
    List<DoctorFixResult> out = new ArrayList<>();
    if (results == null) {
      return out;
    }
    for (DoctorRxFixResult result : results) {
      if (result == null) {
        continue;
      }
      out.add(
          new DoctorFixResult(
              result.getStatus(), result.getItemId(), result.getMessage()));
    }
    return out;
  }

  private static DoctorCommandReport toRest(DoctorCommandView view) {
    DoctorCommandReport report = new DoctorCommandReport();
    report.setCommand(view.getCommand());
    report.setInstallRoot(view.getInstallRoot());
    report.setDryRun(view.isDryRun());
    report.setHealthy(view.getHealthy());
    report.setPhase(view.getPhase());
    report.setCheckCount(view.getCheckCount());
    report.setPassCount(view.getPassCount());
    report.setWarnCount(view.getWarnCount());
    report.setFailCount(view.getFailCount());
    report.setSkipCount(view.getSkipCount());
    report.setInfoCount(view.getInfoCount());
    report.setCandidateCount(view.getCandidateCount());
    report.setChangedCount(view.getChangedCount());
    report.setWouldChangeCount(view.getWouldChangeCount());
    report.setFailedCount(view.getFailedCount());
    report.setTotalBytes(view.getTotalBytes());
    List<DoctorCommandEntry> entries = new ArrayList<>();
    for (DoctorCommandView.Entry entry : view.getEntries()) {
      if (entry == null) {
        continue;
      }
      entries.add(
          new DoctorCommandEntry(
              entry.getStatus(),
              entry.getId(),
              entry.getMessage(),
              entry.getPath(),
              entry.getDetail(),
              entry.getSizeBytes()));
    }
    report.setEntries(entries);
    return report;
  }
}
