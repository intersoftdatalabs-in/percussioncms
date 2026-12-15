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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.schedule.web.service.impl;

import com.intsof.percussioncms.doctor.CheckConsistencyReport;
import com.intsof.percussioncms.doctor.DoctorConsistencyModules;
import com.intsof.percussioncms.doctor.api.DoctorAdminChecker;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixEngine;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixReport;
import com.percussion.doctor.PSDoctorAdminChecker;
import com.percussion.doctor.PSDoctorRxFixEngine;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.schedule.IPSSchedulingService;
import com.percussion.services.schedule.data.PSNotificationTemplate;
import com.percussion.services.schedule.data.PSScheduledTask;
import com.percussion.services.schedule.data.PSScheduledTaskLog;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.guid.IPSGuid;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

@Path("/tasks")
@Component("taskManagementService")
@Lazy
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class PSTaskManagementService {

  private final IPSSchedulingService schedulingService;
  private final IPSGuidManager guidManager;
  private final DoctorAdminChecker consistencyAdminChecker;
  private final DoctorRxFixEngine consistencyEngine;

  /** Unit-test seam: consistency backend absent, consistency endpoints report unavailable. */
  public PSTaskManagementService(
      IPSSchedulingService schedulingService, IPSGuidManager guidManager) {
    this(schedulingService, guidManager, null, null);
  }

  /**
   * Production wiring: the consistency endpoints delegate to the shared PSRxFix-backed doctor
   * engine with Admin-only authorization.
   */
  @Autowired
  public PSTaskManagementService(
      IPSSchedulingService schedulingService,
      IPSGuidManager guidManager,
      IPSUserService userService) {
    this(
        schedulingService,
        guidManager,
        userService == null ? null : new PSDoctorAdminChecker(userService),
        new PSDoctorRxFixEngine());
  }

  /** Package-visible seam for consistency tests with fake admin gate and engine. */
  PSTaskManagementService(
      IPSSchedulingService schedulingService,
      IPSGuidManager guidManager,
      DoctorAdminChecker consistencyAdminChecker,
      DoctorRxFixEngine consistencyEngine) {
    this.schedulingService = schedulingService;
    this.guidManager = guidManager;
    this.consistencyAdminChecker = consistencyAdminChecker;
    this.consistencyEngine = consistencyEngine;
  }

  @GET
  @Path("/")
  public List<Map<String, Object>> getTasks() {
    try {
      return schedulingService.findAllSchedules().stream()
          .map(this::serializeTask)
          .collect(Collectors.toList());
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @GET
  @Path("/{taskId}")
  public Map<String, Object> getTask(@PathParam("taskId") String taskId) {
    try {
      IPSGuid guid = guidManager.makeGuid(taskId, PSTypeEnum.SCHEDULED_TASK);
      PSScheduledTask task =
          schedulingService
              .findScheduledTaskById(guid)
              .orElseThrow(() -> new WebApplicationException(Response.Status.NOT_FOUND));
      return serializeTask(task);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @POST
  @Path("/")
  public Map<String, Object> createTask(Map<String, Object> payload) {
    try {
      PSScheduledTask task = schedulingService.createSchedule();
      updateTaskFromPayload(task, payload);
      schedulingService.saveSchedule(task);
      return serializeTask(task);
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @PUT
  @Path("/{taskId}")
  public Map<String, Object> updateTask(
      @PathParam("taskId") String taskId, Map<String, Object> payload) {
    try {
      IPSGuid guid = guidManager.makeGuid(taskId, PSTypeEnum.SCHEDULED_TASK);
      PSScheduledTask task =
          schedulingService
              .findScheduledTaskById(guid)
              .orElseThrow(() -> new WebApplicationException(Response.Status.NOT_FOUND));
      updateTaskFromPayload(task, payload);
      schedulingService.saveSchedule(task);
      return serializeTask(task);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @DELETE
  @Path("/{taskId}")
  public Response deleteTask(@PathParam("taskId") String taskId) {
    try {
      IPSGuid guid = guidManager.makeGuid(taskId, PSTypeEnum.SCHEDULED_TASK);
      schedulingService.deleteSchedule(guid);
      return Response.noContent().build();
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @POST
  @Path("/{taskId}/run")
  public Response runTask(@PathParam("taskId") String taskId) {
    try {
      IPSGuid guid = guidManager.makeGuid(taskId, PSTypeEnum.SCHEDULED_TASK);
      PSScheduledTask task =
          schedulingService
              .findScheduledTaskById(guid)
              .orElseThrow(() -> new WebApplicationException(Response.Status.NOT_FOUND));
      schedulingService.runNow(task);
      return Response.ok().build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @GET
  @Path("/logs")
  public List<Map<String, Object>> getTaskLogs() {
    try {
      // #6160: single task-name lookup so per-log serialization does not fan out
      // into one schedule query per log row; a stale/deleted task simply yields
      // a null taskName and never fails the listing.
      Map<String, String> taskNames = loadTaskNames();
      return schedulingService.findAllTaskLogs(100).stream()
          .map(log -> serializeLog(log, taskNames))
          .collect(Collectors.toList());
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @DELETE
  @Path("/logs")
  public Response purgeLogs() {
    try {
      schedulingService.deleteAllTaskLogs();
      return Response.noContent().build();
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @GET
  @Path("/templates")
  public List<Map<String, Object>> getTemplates() {
    try {
      return schedulingService.findAllNotificationTemplates().stream()
          .map(this::serializeTemplate)
          .collect(Collectors.toList());
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @PUT
  @Path("/templates/{templateId}")
  public Map<String, Object> updateTemplate(
      @PathParam("templateId") String templateId, Map<String, Object> payload) {
    try {
      IPSGuid guid = guidManager.makeGuid(templateId, PSTypeEnum.SCHEDULE_NOTIFICATION_TEMPLATE);
      PSNotificationTemplate template =
          schedulingService
              .findNotificationTemplateById(guid)
              .orElseThrow(() -> new WebApplicationException(Response.Status.NOT_FOUND));
      if (payload.containsKey("subject")) {
        template.setSubject((String) payload.get("subject"));
      }
      if (payload.containsKey("body")) {
        template.setTemplate((String) payload.get("body"));
      }
      schedulingService.saveNotificationTemplate(template);
      return serializeTemplate(template);
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  private Map<String, Object> serializeTask(PSScheduledTask task) {
    Map<String, Object> map = new HashMap<>();
    map.put("id", task.getId().toString());
    map.put("name", task.getName());
    map.put("cronSpecification", task.getCronSpecification());
    map.put("extensionName", task.getExtensionName());
    map.put("emailAddresses", task.getEmailAddresses());
    map.put("notify", task.getNotify());
    map.put("notifyWhen", task.getNotifyWhen().toString());
    map.put("server", task.getServer());
    map.put("parameters", task.getParameters());
    if (task.getNotificationTemplateId() != null) {
      map.put("notificationTemplateId", task.getNotificationTemplateId().toString());
    }
    return map;
  }

  private Map<String, Object> serializeLog(PSScheduledTaskLog log) {
    return serializeLog(log, loadTaskNames());
  }

  /**
   * Best-effort task-id to task-name map for log serialization (#6160). Never
   * throws: a schedule-store failure degrades to an empty map (null taskName)
   * rather than failing the log listing.
   */
  private Map<String, String> loadTaskNames() {
    try {
      return schedulingService.findAllSchedules().stream()
          .filter(task -> task.getId() != null)
          .collect(
              Collectors.toMap(
                  task -> task.getId().toString(), PSScheduledTask::getName, (a, b) -> a));
    } catch (Exception e) {
      return Collections.emptyMap();
    }
  }

  private Map<String, Object> serializeLog(
      PSScheduledTaskLog log, Map<String, String> taskNames) {
    Map<String, Object> map = new HashMap<>();
    map.put("id", log.getId().toString());
    map.put("taskId", log.getTaskId().toString());
    // #6160: per-log detail affordance needs the task name; null when the
    // owning schedule was deleted after the log row was written.
    map.put("taskName", taskNames.get(log.getTaskId().toString()));
    map.put("startTime", log.getStartTime() != null ? log.getStartTime().getTime() : null);
    map.put("endTime", log.getEndTime() != null ? log.getEndTime().getTime() : null);
    map.put("success", log.isSuccess());
    map.put("problemDescription", log.getProblemDesc());
    map.put("serverName", log.getServer());
    return map;
  }

  private Map<String, Object> serializeTemplate(PSNotificationTemplate template) {
    Map<String, Object> map = new HashMap<>();
    map.put("id", template.getId().toString());
    map.put("name", template.getName());
    map.put("subject", template.getSubject());
    map.put("body", template.getTemplate());
    return map;
  }

  private void updateTaskFromPayload(PSScheduledTask task, Map<String, Object> payload) {
    if (payload.containsKey("name")) {
      task.setName((String) payload.get("name"));
    }
    if (payload.containsKey("cronSpecification")) {
      task.setCronSpecification((String) payload.get("cronSpecification"));
    }
    if (payload.containsKey("extensionName")) {
      task.setExtensionName((String) payload.get("extensionName"));
    }
    if (payload.containsKey("emailAddresses")) {
      task.setEmailAddresses((String) payload.get("emailAddresses"));
    }
    if (payload.containsKey("notify")) {
      applyNotify(task, payload.get("notify"));
    }
    if (payload.containsKey("notifyWhen")) {
      applyNotifyWhen(task, (String) payload.get("notifyWhen"));
    }
    if (payload.containsKey("server")) {
      task.setServer((String) payload.get("server"));
    }
    if (payload.containsKey("parameters")) {
      applyParameters(task, payload.get("parameters"));
    }
    if (payload.containsKey("notificationTemplateId")) {
      applyNotificationTemplate(task, (String) payload.get("notificationTemplateId"));
    }
  }

  private void applyNotify(PSScheduledTask task, Object notifyVal) {
    task.setNotify(notifyVal != null ? String.valueOf(notifyVal) : null);
  }

  private void applyNotifyWhen(PSScheduledTask task, String val) {
    try {
      task.setNotifyWhen(com.percussion.services.schedule.data.PSNotifyWhen.valueOf(val));
    } catch (Exception e) {
      throw new WebApplicationException(
          Response.status(Response.Status.BAD_REQUEST)
              .entity("Invalid notifyWhen value: " + val)
              .build());
    }
  }

  private void applyParameters(PSScheduledTask task, Object paramsObj) {
    if (task.getParameters() == null) {
      return;
    }
    task.getParameters().clear();
    if (paramsObj instanceof Map) {
      Map<?, ?> rawMap = (Map<?, ?>) paramsObj;
      for (Map.Entry<?, ?> entry : rawMap.entrySet()) {
        String key = String.valueOf(entry.getKey());
        String value = entry.getValue() != null ? String.valueOf(entry.getValue()) : null;
        task.getParameters().put(key, value);
      }
    }
  }

  private void applyNotificationTemplate(PSScheduledTask task, String templateIdStr) {
    if (StringUtils.isNotBlank(templateIdStr)) {
      task.setNotificationTemplateId(
          guidManager.makeGuid(templateIdStr, PSTypeEnum.SCHEDULE_NOTIFICATION_TEMPLATE));
    } else {
      task.setNotificationTemplateId(null);
    }
  }

  // -----------------------------------------------------------------------
  // Consistency Checker Endpoints (#8207)
  //
  // Real CMS-integrity diagnostics backed by the shared perc-doctor engine: the curated
  // {@code PSRxFix} integrity subset runs in preview mode (dry-run diagnostic) and single-module
  // repairs run for real with a fresh preview to re-verify. Admin role only (403 otherwise).
  // Response shapes ({@code jobId}/{@code status}/{@code issues[]}) keep the legacy contract;
  // issue rows additionally carry the owning {@code fixName} for repair routing.
  // -----------------------------------------------------------------------

  private static final int MAX_CONSISTENCY_JOBS = 50;
  private static final Map<String, Map<String, Object>> consistencyJobs = new ConcurrentHashMap<>();

  @POST
  @Path("/consistency")
  @Produces(MediaType.APPLICATION_JSON)
  public Response startConsistencyCheck() {
    requireConsistencyAdmin();
    DoctorRxFixEngine engine = requireConsistencyEngine();
    List<String> selection = DoctorConsistencyModules.resolveAvailable(engine);
    if (selection.isEmpty()) {
      throw new WebApplicationException(
          "No consistency fix modules are available on this host",
          Response.Status.SERVICE_UNAVAILABLE);
    }
    List<DoctorRxFixReport> reports = runConsistencyPreview(engine, selection);

    if (consistencyJobs.size() >= MAX_CONSISTENCY_JOBS) {
      Optional<String> oldestKey = consistencyJobs.keySet().stream().findFirst();
      oldestKey.ifPresent(consistencyJobs::remove);
    }

    String jobId =
        "check-" + System.currentTimeMillis() + "-" + UUID.randomUUID().toString().substring(0, 8);
    CheckConsistencyReport report =
        CheckConsistencyReport.fromReports(
            DoctorConsistencyModules.COMMAND_NAME, null, true, selection, reports);
    Map<String, Object> job = newConsistencyJob(jobId, report);
    consistencyJobs.put(jobId, job);

    Map<String, Object> response = new HashMap<>();
    response.put("jobId", jobId);
    response.put("status", "COMPLETE");
    response.put("issues", job.get("issues"));
    response.put("checkedFixes", new ArrayList<>(selection));
    response.put("issueCount", report.getIssueCount());
    return Response.status(Response.Status.ACCEPTED).entity(response).build();
  }

  @GET
  @Path("/consistency/{jobId}")
  @Produces(MediaType.APPLICATION_JSON)
  public Response getConsistencyCheckStatus(@PathParam("jobId") String jobId) {
    requireConsistencyAdmin();
    Map<String, Object> job = consistencyJobs.get(jobId);
    if (job == null) {
      throw new WebApplicationException(
          "Unknown consistency job: " + jobId, Response.Status.NOT_FOUND);
    }
    return Response.ok(snapshotJob(job)).build();
  }

  @POST
  @Path("/consistency/{jobId}/fix/{issueId}")
  @Produces(MediaType.APPLICATION_JSON)
  public Response fixConsistencyIssue(
      @PathParam("jobId") String jobId, @PathParam("issueId") String issueId) {
    requireConsistencyAdmin();
    DoctorRxFixEngine engine = requireConsistencyEngine();
    Map<String, Object> job = consistencyJobs.get(jobId);
    if (job == null) {
      throw new WebApplicationException(
          "Unknown consistency job: " + jobId, Response.Status.NOT_FOUND);
    }
    synchronized (job) {
      Map<String, Object> issue = findConsistencyIssue(job, issueId);
      if (issue == null) {
        throw new WebApplicationException(
            "Unknown consistency issue: " + issueId, Response.Status.NOT_FOUND);
      }
      Object fixable = issue.get("fixable");
      Object fixName = issue.get("fixName");
      if (!Boolean.TRUE.equals(fixable) || !(fixName instanceof String name) || name.isBlank()) {
        throw new WebApplicationException(
            Response.status(Response.Status.BAD_REQUEST)
                .entity(failureBody("Issue " + issueId + " has no bounded repair; it is report-only."))
                .build());
      }
      if (!DoctorConsistencyModules.isConsistencyFix(name)) {
        throw new WebApplicationException(
            "Unknown consistency fix: " + name, Response.Status.NOT_FOUND);
      }
      List<String> single = List.of(name);
      List<DoctorRxFixReport> applied;
      try {
        applied = engine.run(single, false);
      } catch (IllegalStateException | IllegalArgumentException e) {
        throw new WebApplicationException(
            Response.status(Response.Status.INTERNAL_SERVER_ERROR)
                .entity(failureBody("Repair failed for " + name + ": " + e.getMessage()))
                .build());
      }
      boolean failed = appliedFailed(applied);
      // Re-verify with a fresh preview over the curated subset, merging apply-phase
      // FAILURE rows the preview cannot reproduce (parity with DoctorCli/DoctorApiService:
      // without the merge a failed repair would report healthy).
      List<String> selection = DoctorConsistencyModules.resolveAvailable(engine);
      List<DoctorRxFixReport> merged =
          CheckConsistencyReport.mergeApplyFailures(
              runConsistencyPreview(engine, selection), applied);
      CheckConsistencyReport reverified =
          CheckConsistencyReport.fromReports(
              DoctorConsistencyModules.COMMAND_NAME, null, true, selection, merged);
      job.put("issues", toIssueRows(reverified));
      job.put("checkedFixes", new ArrayList<>(selection));
      job.put("issueCount", reverified.getIssueCount());

      Map<String, Object> response = new HashMap<>();
      response.put("success", !failed);
      response.put("appliedFix", name);
      response.put("remainingIssues", reverified.getIssueCount());
      response.put("issues", job.get("issues"));
      if (failed) {
        response.put("error", "Repair reported failures; see re-verified issues.");
      }
      return Response.ok(response).build();
    }
  }

  private void requireConsistencyAdmin() {
    boolean admin = false;
    try {
      admin = consistencyAdminChecker != null && consistencyAdminChecker.isCurrentUserAdmin();
    } catch (RuntimeException e) {
      admin = false;
    }
    if (!admin) {
      throw new WebApplicationException(
          "Only Admin users may run consistency checks.", Response.Status.FORBIDDEN);
    }
  }

  private DoctorRxFixEngine requireConsistencyEngine() {
    if (consistencyEngine == null) {
      throw new WebApplicationException(
          "Consistency engine is not available on this host",
          Response.Status.SERVICE_UNAVAILABLE);
    }
    return consistencyEngine;
  }

  private static List<DoctorRxFixReport> runConsistencyPreview(
      DoctorRxFixEngine engine, List<String> selection) {
    try {
      List<DoctorRxFixReport> reports = engine.run(selection, true);
      return reports == null ? List.of() : reports;
    } catch (IllegalStateException | IllegalArgumentException e) {
      throw new WebApplicationException(
          Response.status(Response.Status.INTERNAL_SERVER_ERROR)
              .entity(failureBody("Consistency preview failed: " + e.getMessage()))
              .build());
    }
  }

  private static boolean appliedFailed(List<DoctorRxFixReport> applied) {
    if (applied == null) {
      return true;
    }
    for (DoctorRxFixReport report : applied) {
      if (report == null || report.getResults() == null) {
        continue;
      }
      for (var result : report.getResults()) {
        if (result != null && "FAILURE".equalsIgnoreCase(String.valueOf(result.getStatus()))) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Deep-ish copy of a job for GET responses: the live map keeps mutating under
   * {@code synchronized (job)} during fix/re-verify, so readers snapshot under the same lock
   * instead of serializing the live map.
   */
  @SuppressWarnings("unchecked")
  private static Map<String, Object> snapshotJob(Map<String, Object> job) {
    synchronized (job) {
      Map<String, Object> copy = new HashMap<>(job);
      Object issuesObj = copy.get("issues");
      if (issuesObj instanceof List<?> issues) {
        List<Map<String, Object>> rows = new ArrayList<>();
        synchronized (issues) {
          for (Object entry : issues) {
            if (entry instanceof Map<?, ?> row) {
              rows.add(new HashMap<>((Map<String, Object>) row));
            }
          }
        }
        copy.put("issues", rows);
      }
      Object fixesObj = copy.get("checkedFixes");
      if (fixesObj instanceof List<?> fixes) {
        copy.put("checkedFixes", new ArrayList<>(fixes));
      }
      return copy;
    }
  }

  private static Map<String, Object> newConsistencyJob(
      String jobId, CheckConsistencyReport report) {
    Map<String, Object> job = new HashMap<>();
    job.put("jobId", jobId);
    job.put("status", "COMPLETE");
    job.put("issues", toIssueRows(report));
    job.put("checkedFixes", new ArrayList<>(report.getCheckedFixes()));
    job.put("issueCount", report.getIssueCount());
    return job;
  }

  private static List<Map<String, Object>> toIssueRows(CheckConsistencyReport report) {
    List<Map<String, Object>> rows =
        Collections.synchronizedList(new ArrayList<>());
    for (CheckConsistencyReport.Issue issue : report.getIssues()) {
      Map<String, Object> row = new HashMap<>();
      row.put("issueId", issue.getIssueId());
      row.put("type", issue.getFixName());
      row.put("description", issue.getMessage());
      row.put("fixable", issue.isFixable());
      row.put("fixName", issue.getFixName());
      rows.add(row);
    }
    return rows;
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> findConsistencyIssue(
      Map<String, Object> job, String issueId) {
    Object issuesObj = job.get("issues");
    if (issuesObj instanceof List<?> issues) {
      synchronized (issues) {
        for (Object entry : issues) {
          if (entry instanceof Map<?, ?> row
              && issueId.equals(String.valueOf(((Map<String, Object>) row).get("issueId")))) {
            return (Map<String, Object>) row;
          }
        }
      }
    }
    return null;
  }

  private static Map<String, Object> failureBody(String error) {
    Map<String, Object> body = new HashMap<>();
    body.put("success", false);
    body.put("error", error);
    return body;
  }
}
