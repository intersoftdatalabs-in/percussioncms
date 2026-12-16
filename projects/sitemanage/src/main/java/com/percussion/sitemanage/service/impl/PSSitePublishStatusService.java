/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
package com.percussion.sitemanage.service.impl;

import static org.apache.commons.lang3.StringUtils.isNotBlank;

import com.percussion.rx.publisher.IPSPublisherJobStatus;
import com.percussion.rx.publisher.IPSPublisherJobStatus.State;
import com.percussion.rx.publisher.data.PSPublisherJobStatus;
import com.percussion.rx.publisher.IPSRxPublisherServiceInternal;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.publisher.IPSEdition;
import com.percussion.services.publisher.IPSPubItemStatus;
import com.percussion.services.publisher.IPSPubStatus;
import com.percussion.services.publisher.IPSPubStatus.EndingState;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.publisher.IPSSiteItem;
import com.percussion.services.publisher.IPSSiteItem.Operation;
import com.percussion.services.pubserver.IPSPubServer;
import com.percussion.services.pubserver.IPSPubServerDao;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.sitemanage.data.PSSitePublishItem;
import com.percussion.sitemanage.data.PSSitePublishItemList;
import com.percussion.sitemanage.data.PSSitePublishJob;
import com.percussion.sitemanage.data.PSSitePublishJobDetailFields;
import com.percussion.sitemanage.data.PSSitePublishJobList;
import com.percussion.sitemanage.data.PSSitePublishLogDetailsRequest;
import com.percussion.sitemanage.data.PSSitePublishLogRequest;
import com.percussion.sitemanage.data.PSSitePublishPurgeRequest;
import com.percussion.sitemanage.service.IPSSitePublishStatusService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.string.PSStringUtils;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Date;
import java.util.GregorianCalendar;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.apache.commons.lang3.time.FastDateFormat;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * @author DavidBenua
 * @author adamgent
 */
@Path("/pubstatus")
@Component("sitePublishStatusService")
@Lazy
public class PSSitePublishStatusService implements IPSSitePublishStatusService {

  private static final Logger log = LogManager.getLogger(PSSitePublishStatusService.class);

  private IPSRxPublisherServiceInternal rxPubSvc;

  private IPSPublisherService pubSvc;

  private IPSSiteManager siteMgr;

  private IPSGuidManager guidMgr;

  private IPSPubServerDao pubServerDao;

  private String dateFormat = "MM/dd/yyyy";

  private String timeFormat = "hh:mm:ss a";

  private boolean dummyData = false;

  @Autowired
  public PSSitePublishStatusService(
      IPSRxPublisherServiceInternal rxPubSvc,
      IPSPublisherService pubSvc,
      IPSSiteManager siteMgr,
      IPSGuidManager guidMgr,
      IPSPubServerDao pubServerDao) {
    this.rxPubSvc = rxPubSvc;
    this.pubSvc = pubSvc;
    this.siteMgr = siteMgr;
    this.guidMgr = guidMgr;
    this.pubServerDao = pubServerDao;
  }

  /**
   * Gets the current jobs.
   *
   * @see com.percussion.sitemanage.service.IPSSitePublishStatusService#getCurrentJobs()
   */
  @Override
  @GET
  @Path("/current")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSSitePublishJob> getCurrentJobs() throws PSDataServiceException {
    try {
      log.debug("getting the current jobs");
      var jobs = new ArrayList<PSSitePublishJob>();

      if (dummyData) {
        final var format = FastDateFormat.getInstance(dateFormat);
        final var tformat = FastDateFormat.getInstance(timeFormat);
        final var today = new GregorianCalendar();
        var job1 =
            new PSSitePublishJob() {
              {
                setSiteId("1");
                setSiteName("Site1");
                setStartDate(format.format(today.getTime()));
                setStartTime(tformat.format(today.getTime()));
                setJobId(1L);
                setElapsedTime(483L);
                setStatus(IPSPublisherJobStatus.State.WORKING.getDisplayName());
                setCompletedItems(43L);
                setTotalItems(107L);
              }
            };
        jobs.add(job1);
        today.add(GregorianCalendar.HOUR, 1);
        var job2 =
            new PSSitePublishJob() {
              {
                setSiteId("2");
                setSiteName("Site2");
                setStartDate(format.format(today.getTime()));
                setStartTime(tformat.format(today.getTime()));
                setJobId(2L);
                setElapsedTime(512L);
                setStatus(IPSPublisherJobStatus.State.COMMITTING.getDisplayName());
                setCompletedItems(17L);
                setTotalItems(245L);
              }
            };
        jobs.add(job2);
        today.add(GregorianCalendar.HOUR, 3);
        var job3 =
            new PSSitePublishJob() {
              {
                setSiteId("3");
                setSiteName("Site3");
                setStartDate(format.format(today.getTime()));
                setStartTime(tformat.format(today.getTime()));
                setJobId(3L);
                setElapsedTime(687L);
                setStatus(IPSPublisherJobStatus.State.QUEUEING.getDisplayName());
                setCompletedItems(53L);
                setTotalItems(784L);
              }
            };
        jobs.add(job3);
      } else {
        jobs = new ArrayList<>(buildCurrentJobs(null));
      }

      log.debug("Returning {} jobs", jobs.size());
      return new PSSitePublishJobList(jobs);
    } catch (PSNotFoundException e) {
      throw new WebApplicationException(e);
    }
  }

  /**
   * Gets the current jobs by site.
   *
   * @param siteId the site id.
   * @see com.percussion.sitemanage.service.IPSSitePublishStatusService#getCurrentJobs()
   */
  @Override
  @GET
  @Path("/current/{siteId}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSSitePublishJob> getCurrentJobsBySite(@PathParam("siteId") String siteId)
      throws PSDataServiceException {
    try {
      log.debug("getting the current jobs");
      var jobs = new ArrayList<PSSitePublishJob>();

      if (dummyData) {
        final var format = FastDateFormat.getInstance(dateFormat);
        final var tformat = FastDateFormat.getInstance(timeFormat);
        final var today = new GregorianCalendar();
        var job1 =
            new PSSitePublishJob() {
              {
                setSiteId("1");
                setSiteName("Site1");
                setStartDate(format.format(today.getTime()));
                setStartTime(tformat.format(today.getTime()));
                setJobId(1L);
                setElapsedTime(483L);
                setStatus(IPSPublisherJobStatus.State.WORKING.getDisplayName());
                setCompletedItems(43L);
                setTotalItems(107L);
              }
            };
        jobs.add(job1);
        today.add(GregorianCalendar.HOUR, 1);
        var job2 =
            new PSSitePublishJob() {
              {
                setSiteId("2");
                setSiteName("Site2");
                setStartDate(format.format(today.getTime()));
                setStartTime(tformat.format(today.getTime()));
                setJobId(2L);
                setElapsedTime(512L);
                setStatus(IPSPublisherJobStatus.State.COMMITTING.getDisplayName());
                setCompletedItems(17L);
                setTotalItems(245L);
              }
            };
        jobs.add(job2);
        today.add(GregorianCalendar.HOUR, 3);
        var job3 =
            new PSSitePublishJob() {
              {
                setSiteId("3");
                setSiteName("Site3");
                setStartDate(format.format(today.getTime()));
                setStartTime(tformat.format(today.getTime()));
                setJobId(3L);
                setElapsedTime(687L);
                setStatus(IPSPublisherJobStatus.State.QUEUEING.getDisplayName());
                setCompletedItems(53L);
                setTotalItems(784L);
              }
            };
        jobs.add(job3);
      } else {
        jobs = new ArrayList<>(buildCurrentJobs(siteId));
      }

      log.debug("Returning {} jobs", jobs.size());
      return new PSSitePublishJobList(jobs);
    } catch (PSNotFoundException e) {
      throw new WebApplicationException(e);
    }
  }

  @Override
  @POST
  @Path("/logs")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSSitePublishJob> getLogs(PSSitePublishLogRequest request)
      throws PSDataServiceException {
    try {
      log.debug(
          "getting logs. Site={} Days={} maxcount={}",
          request.getSiteId(),
          request.getDays(),
          request.getMaxcount());

      var jobs = new ArrayList<PSSitePublishJob>();
      if (dummyData) {
        final var format = FastDateFormat.getInstance(dateFormat);
        final var tformat = FastDateFormat.getInstance(timeFormat);
        final var today = new GregorianCalendar();
        for (int i = 0; i < request.getMaxcount(); i++) {
          var job1 =
              new PSSitePublishJob() {
                {
                  setStartDate(format.format(today.getTime()));
                  setStartTime(tformat.format(today.getTime()));
                  setElapsedTime(483L);
                  setStatus(IPSPublisherJobStatus.State.WORKING.getDisplayName());
                  setCompletedItems(43L);
                  setTotalItems(107L);
                  setFailedItems(1L);
                }
              };
          job1.setSiteId(String.valueOf(i));
          job1.setSiteName("Site" + i);
          job1.setJobId(301L + i);
          jobs.add(job1);
          today.add(GregorianCalendar.HOUR, 1);
        }
      } else {
        jobs =
            new ArrayList<>(
                buildLogs(
                    request.getSiteId(),
                    request.getPubServerId(),
                    request.getDays(),
                    request.getMaxcount(),
                    request.getSkipCount(),
                    !request.isShowOnlyFailures()));
      }

      log.debug("Returning {} jobs", jobs.size());
      return new PSSitePublishJobList(jobs);
    } catch (PSNotFoundException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e);
    }
  }

  @Override
  @POST
  @Path("/purge")
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public void purgeLog(PSSitePublishPurgeRequest purgeReq) throws PSDataServiceException {
    try {
      for (var jobid : purgeReq.getJobids().orElse(Collections.emptyList())) {
        log.debug("purging log for job {}", jobid);
        doPurge(jobid);
      }
    } catch (Exception ex) {
      var emsg = "Error during purge " + ex;
      log.error(emsg, ex);
      throw new RuntimeException(emsg, ex);
    }
  }

  @Override
  @POST
  @Path("/details")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSSitePublishItem> getJobDetails(PSSitePublishLogDetailsRequest request)
      throws PSDataServiceException {
    var jobid = request.getJobid();

    log.debug("getting job details for job {}", jobid);
    var details = new ArrayList<PSSitePublishItem>();

    if (dummyData) {
      var item =
          new PSSitePublishItem() {
            {
              setContentid(1234L);
              setElapsedTime(1723L);
              setFileName("index.html");
              // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8329,
              // same as #6145/#6642/#5898/#5910/#5927) — dummy publish-detail
              // response value is a site-relative published URL location displayed
              // by the UI (LogDetailsPanel), not an OS path; Path.resolve would
              // corrupt it with a Windows separator.
              setFileLocation("/home/section/index.html");
            }
          };
      details.add(item);
    } else {
      details = new ArrayList<>(buildItemDetails(jobid));
    }
    return new PSSitePublishItemList(details);
  }

  /**
   * How far back persisted publish status is scanned for failures that have already left the
   * in-memory active id set (those ids are reaped about an hour after the job ends).
   */
  static final int FAILED_JOB_LOOKBACK_DAYS = 1;

  /**
   * No SQL row cap on that one-day scan. Failures are filtered in memory; clean completed rows are
   * dropped.
   */
  static final int FAILED_JOB_SCAN_MAX = -1;

  protected List<PSSitePublishJob> buildCurrentJobs(String siteId) throws PSNotFoundException {
    Map<Long, PSSitePublishJob> jobs = new LinkedHashMap<>();
    Collection<Long> activeJobs;
    List<IPSPubStatus> persisted;
    if (isNotBlank(siteId)) {
      IPSGuid siteGUID = guidMgr.makeGuid(siteId, PSTypeEnum.SITE);
      activeJobs = rxPubSvc.getActiveJobIds(siteGUID);
      persisted =
          pubSvc.findPubStatusBySiteWithFilters(
              siteGUID, FAILED_JOB_LOOKBACK_DAYS, FAILED_JOB_SCAN_MAX);
    } else {
      activeJobs = rxPubSvc.getActiveJobIds();
      persisted = pubSvc.findAllPubStatusWithFilters(FAILED_JOB_LOOKBACK_DAYS, FAILED_JOB_SCAN_MAX);
    }
    if (activeJobs == null) {
      activeJobs = List.of();
    }
    for (long id : activeJobs) {
      IPSPublisherJobStatus status = rxPubSvc.getPublishingJobStatus(id);
      if (isJobActive(status) || isFailedJobStillListed(status)) {
        jobs.put(id, buildJob(id, status));
      }
    }
    if (persisted != null) {
      for (IPSPubStatus status : persisted) {
        if (status == null || jobs.containsKey(status.getStatusId())) {
          continue;
        }
        if (!isFailedEndingStateStillListed(status.getEndingState())) {
          continue;
        }
        jobs.put(status.getStatusId(), buildJob(status));
      }
    }

    return new ArrayList<>(jobs.values());
  }

  protected List<PSSitePublishJob> buildLogs(
      String siteId, String pubServerId, int days, int maxCount) throws PSNotFoundException {
    return buildLogs(siteId, pubServerId, days, maxCount, 0, true);
  }

  protected List<PSSitePublishJob> buildLogs(
      String siteId, String pubServerId, int days, int maxCount, int skipCount, boolean showAll)
      throws PSNotFoundException {
    List<PSSitePublishJob> jobs = new ArrayList<>();
    int skip = Math.max(skipCount, 0);
    boolean failuresOnly = !showAll;

    List<IPSPubStatus> pubStatus;
    if (isNotBlank(siteId)) {
      IPSGuid siteGUID = guidMgr.makeGuid(siteId, PSTypeEnum.SITE);

      if (isNotBlank(pubServerId)) {
        IPSGuid pubServerGUID = guidMgr.makeGuid(pubServerId, PSTypeEnum.PUBLISHING_SERVER);
        pubStatus =
            pubSvc.findPubStatusBySiteAndServerWithFilters(
                siteGUID, pubServerGUID, days, maxCount, skip, failuresOnly);
      } else {
        pubStatus =
            pubSvc.findPubStatusBySiteWithFilters(siteGUID, days, maxCount, skip, failuresOnly);
      }
    } else {
      pubStatus = pubSvc.findAllPubStatusWithFilters(days, maxCount, skip, failuresOnly);
    }
    for (IPSPubStatus status : pubStatus) {
      jobs.add(buildJob(status));
    }
    return jobs;
  }

  protected boolean isFailure(EndingState estate) {
    if (estate == EndingState.ABORTED
        || estate == EndingState.CANCELED_BY_USER
        || estate == EndingState.COMPLETED_W_FAILURE
        || estate == EndingState.RESTARTNEEDED) return true;
    return false;
  }

  protected List<PSSitePublishItem> buildItemDetails(long jobid) {
    return buildItemDetails(jobid, 0, false);
  }

  protected List<PSSitePublishItem> buildItemDetails(
      long jobid, int skipCount, boolean showFailures) {
    List<PSSitePublishItem> details = new ArrayList<>();
    int counter = Math.max(skipCount, 0);
    for (IPSPubItemStatus status : pubSvc.findPubItemStatusForJob(jobid)) {
      if (counter > 0) {
        if ((!showFailures) || isDetailFailure(status.getStatus())) {
          counter--;
          continue;
        }
      }

      if ((!showFailures) || isDetailFailure(status.getStatus())) {
        details.add(buildItem(status));
      }
    }
    return details;
  }

  protected boolean isDetailFailure(IPSSiteItem.Status status) {
    if (status == IPSSiteItem.Status.FAILURE || status == IPSSiteItem.Status.CANCELLED) {
      return true;
    }
    return false;
  }

  /**
   * Persisted ending states that stay on Status after the job leaves {@code getActiveJobIds}.
   * Clean completed jobs stay off the current list (they remain in Logs). Unfinished STARTED rows
   * whose job thread is gone are shown as interrupted failures so a stuck/aborted publish never
   * leaves a blank Status list (#8310). User-cancelled rows stay in Logs with their reason.
   */
  protected boolean isFailedEndingStateStillListed(EndingState estate) {
    return estate == EndingState.STARTED
        || estate == EndingState.ABORTED
        || estate == EndingState.COMPLETED_W_FAILURE
        || estate == EndingState.RESTARTNEEDED;
  }

  /**
   * Failed jobs that the publisher still returns an id for stay on Status so the detail panel can
   * show the publisher message. Completed-clean and cancelled jobs stay off the current list.
   * Jobs already reaped from the active id set are added from persisted status instead.
   */
  protected boolean isFailedJobStillListed(IPSPublisherJobStatus pubJobStatus) {
    if (pubJobStatus == null) {
      return false;
    }
    State state = pubJobStatus.getState();
    return state == State.ABORTED
        || state == State.COMPLETED_W_FAILURE
        || state == State.PUBSERVERNEWDBCONFIG;
  }

  protected boolean isJobActive(IPSPublisherJobStatus pubJobStatus) {
    if (pubJobStatus == null || pubJobStatus.getState() == null) {
      return false;
    }
    IPSPublisherJobStatus.State state = pubJobStatus.getState();
    if (state == IPSPublisherJobStatus.State.INACTIVE) return false;
    if (state == IPSPublisherJobStatus.State.COMPLETED) return false;
    if (state == IPSPublisherJobStatus.State.COMPLETED_W_FAILURE) return false;
    if (state == IPSPublisherJobStatus.State.ABORTED) return false;
    if (state == IPSPublisherJobStatus.State.PUBSERVERNEWDBCONFIG) return false;
    if (state == IPSPublisherJobStatus.State.CANCELLED) return false;
    if (log.isTraceEnabled()) log.trace("job is active");
    return true;
  }

  protected static final String STATE_PENDING = "Pending";

  protected static final String STATE_RUNNING = "Running";

  protected static final String STATE_FAILED = "Failed";

  protected static final String STATE_COMPLETE = "Completed";

  protected static final String STATE_COMPLETE_W_FAILURES = "Completed with failures";

  protected static final String STATE_CANCELLED = "Cancelled";

  protected static final String STATE_PUBLISHED = "Published";

  protected static final String STATE_REMOVED = "Removed";

  protected String getStateDescription(IPSPublisherJobStatus.State state) {
    if (state == State.INITIAL || state == State.QUEUEING) return STATE_PENDING;
    if (state == State.CANCELLED) return STATE_CANCELLED;
    if (state == State.PRETASKS
        || state == State.POSTTASKS
        || state == State.WORKING
        || state == State.COMMITTING) return STATE_RUNNING;
    if (state == State.COMPLETED || state == State.INACTIVE) return STATE_COMPLETE;
    if (state == State.COMPLETED_W_FAILURE) return STATE_COMPLETE_W_FAILURES;
    if (state == State.ABORTED || state == State.PUBSERVERNEWDBCONFIG) return STATE_FAILED;

    return "";
  }

  protected String getStateDescription(IPSPubStatus.EndingState state) {
    if (state == EndingState.ABORTED || state == EndingState.RESTARTNEEDED) return STATE_FAILED;
    if (state == EndingState.CANCELED_BY_USER) return STATE_CANCELLED;
    if (state == EndingState.COMPLETED) return STATE_COMPLETE;
    if (state == EndingState.COMPLETED_W_FAILURE) return STATE_COMPLETE_W_FAILURES;
    if (state == EndingState.STARTED) return STATE_RUNNING;
    return STATE_FAILED;
  }

  protected String getStateDescription(IPSSiteItem.Status state) {
    if (state == IPSSiteItem.Status.FAILURE) return STATE_FAILED;
    if (state == IPSSiteItem.Status.SUCCESS) return STATE_COMPLETE;
    if (state == IPSSiteItem.Status.CANCELLED) return STATE_CANCELLED;
    return "";
  }

  protected String getSiteName(long editionId) throws PSNotFoundException {
    IPSGuid editionGUID = guidMgr.makeGuid(editionId, PSTypeEnum.EDITION);
    return getSiteName(editionGUID);
  }

  protected String getSiteName(IPSGuid editionId) throws PSNotFoundException {
    IPSEdition edition = pubSvc.loadEdition(editionId);
    return getSiteName(edition);
  }

  protected IPSGuid getPubServerId(IPSGuid editionId) throws PSNotFoundException {
    IPSEdition edition = pubSvc.loadEdition(editionId);
    return edition.getPubServerId();
  }

  protected String getSiteName(IPSEdition edition) throws PSNotFoundException {
    IPSSite site = siteMgr.loadSite(edition.getSiteId());
    return site.getName();
  }

  protected String getServerName(long serverId) throws PSNotFoundException {
    IPSGuid serverGUID = guidMgr.makeGuid(serverId, PSTypeEnum.PUBLISHING_SERVER);
    return getPubServerName(serverGUID);
  }

  private String getPubServerName(IPSGuid serverGUID) throws PSNotFoundException {
    IPSPubServer server = pubServerDao.loadPubServer(serverGUID);
    return server.getName();
  }

  protected PSSitePublishJob buildJob(long jobId, IPSPublisherJobStatus status)
      throws PSNotFoundException {
    FastDateFormat dformat = FastDateFormat.getInstance(dateFormat);
    FastDateFormat tformat = FastDateFormat.getInstance(timeFormat);
    PSSitePublishJob job = new PSSitePublishJob();
    job.setJobId(jobId);
    job.setCompletedItems(status.countItemsDelivered());
    job.setTotalItems(status.countTotalItems());
    job.setElapsedTime(status.getElapsed());
    job.setFailedItems(status.countFailedItems());
    job.setRemovedItems(0); // can't do this for an active item.
    job.setStartDate(dformat.format(status.getStartTime()));
    job.setStartTime(tformat.format(status.getStartTime()));
    job.setSiteName(safeSiteName(status.getEditionId()));
    job.setStatus(getStateDescription(status.getState()));
    job.setIsStopping(
        job.getStatus()
            .orElse("")
            .equalsIgnoreCase(IPSPublisherJobStatus.State.CANCELLED.toString()));
    long serverId = safePubServerId(status.getEditionId());
    job.setPubServerId(serverId);
    job.setPubServerName(safeServerName(serverId));
    applyOptionalJobDetail(job, status.getEditionId(), status, null, false);
    return job;
  }

  protected PSSitePublishJob buildJob(IPSPubStatus status) throws PSNotFoundException {
    FastDateFormat dformat = FastDateFormat.getInstance(dateFormat);
    FastDateFormat tformat = FastDateFormat.getInstance(timeFormat);
    PSSitePublishJob job = new PSSitePublishJob();
    job.setJobId(status.getStatusId());
    job.setCompletedItems(status.getDeliveredCount());
    job.setTotalItems(
        status.getDeliveredCount() + status.getRemovedCount() + status.getFailedCount());
    job.setRemovedItems(status.getRemovedCount());
    job.setFailedItems(status.getFailedCount());
    // NP below AG
    Date startDate = status.getStartDate();
    Date endDate = status.getEndDate();
    if (startDate != null) {
      job.setStartDate(dformat.format(startDate));
      job.setStartTime(tformat.format(startDate));
    }
    if (startDate != null && endDate != null) {
      job.setElapsedTime(endDate.getTime() - startDate.getTime());
    }

    EndingState ending = status.getEndingState();
    boolean active = ending == EndingState.STARTED && isPersistedJobActive(status.getStatusId());
    boolean interrupted = ending == EndingState.STARTED && !active && endDate == null;
    IPSGuid editionId = guidMgr.makeGuid(status.getEditionId(), PSTypeEnum.EDITION);
    job.setSiteName(safeSiteName(editionId));
    if (ending == EndingState.STARTED) {
      job.setStatus(active ? STATE_RUNNING : STATE_FAILED);
    } else {
      job.setStatus(getStateDescription(ending));
    }
    long serverId = resolvePersistedPubServerId(status, editionId);
    job.setPubServerId(serverId);
    job.setPubServerName(resolvePersistedServerName(status, serverId));

    String recordedMessage = null;
    if (interrupted
        || PSSitePublishJobDetailFields.isFailedJobStatus(job.getStatus().orElse(""))) {
      try {
        recordedMessage = pubSvc.findPublishingFailureMessage(status.getStatusId());
      } catch (RuntimeException ex) {
        log.debug("Job failure message unavailable for {}", status.getStatusId());
      }
    }
    applyOptionalJobDetail(
        job,
        editionId,
        null,
        recordedMessage,
        interrupted);
    return job;
  }

  private boolean isPersistedJobActive(long jobId) {
    if (rxPubSvc == null) {
      return false;
    }
    try {
      Collection<Long> active = rxPubSvc.getActiveJobIds();
      if (active == null || !active.contains(jobId)) {
        return false;
      }
      // getActiveJobIds() retains terminal jobs for REAP_TIME; only a
      // non-terminal live job makes a persisted STARTED row actually run.
      return isJobActive(rxPubSvc.getPublishingJobStatus(jobId));
    } catch (RuntimeException ex) {
      log.debug(
          "Unable to determine active publish job {}: {}",
          jobId,
          PSExceptionUtils.getMessageForLog(ex));
      return false;
    }
  }

  private String safeSiteName(IPSGuid editionId) {
    try {
      return getSiteName(editionId);
    } catch (Exception ex) {
      log.debug("Site name unavailable for edition {}", editionId);
      return "";
    }
  }

  private long safePubServerId(IPSGuid editionId) {
    try {
      IPSGuid pubServerId = getPubServerId(editionId);
      return pubServerId != null ? pubServerId.longValue() : 0L;
    } catch (Exception ex) {
      log.debug("Publishing server id unavailable for edition {}", editionId);
      return 0L;
    }
  }

  private String safeServerName(long serverId) {
    if (serverId == 0L) {
      return "";
    }
    try {
      return getServerName(serverId);
    } catch (Exception ex) {
      log.debug("Publishing server name unavailable for server {}", serverId);
      return "";
    }
  }

  private long resolvePersistedPubServerId(IPSPubStatus status, IPSGuid editionId) {
    Long pubServerId = status.getPubServerId();
    if (pubServerId == null) {
      try {
        IPSEdition edition = pubSvc.loadEdition(editionId);
        if (edition != null && edition.getPubServerId() != null) {
          pubServerId = edition.getPubServerId().longValue();
        }
      } catch (Exception ex) {
        log.debug("Edition unavailable while resolving server for job {}", status.getStatusId());
      }
    }
    return pubServerId != null ? pubServerId : 0L;
  }

  private String resolvePersistedServerName(IPSPubStatus status, long serverId) {
    String name = safeServerName(serverId);
    if (name.isBlank() && status.getServer() != null) {
      name = status.getServer().trim();
    }
    return name;
  }

  /**
   * Copies edition name and, for a failed/cancelled job, its reason. Live jobs use the publisher
   * status message; persisted rows use the recorded job failure message. Lookup failures leave
   * optional fields unset.
   */
  private void applyOptionalJobDetail(
      PSSitePublishJob job,
      IPSGuid editionId,
      IPSPublisherJobStatus liveStatus,
      String persistedMessage,
      boolean interrupted) {
    if (editionId != null) {
      try {
        IPSEdition edition = pubSvc.loadEdition(editionId);
        if (edition != null) {
          job.setEditionName(PSSitePublishJobDetailFields.editionNameOrNull(edition.getName()));
          job.setPublishKind(PSSitePublishJobDetailFields.publishKindOrNull(edition.getName()));
        }
      } catch (RuntimeException ex) {
        log.debug("Edition name unavailable for {}", editionId);
      }
    }
    String message = persistedMessage;
    if (liveStatus instanceof PSPublisherJobStatus concrete) {
      message = concrete.getMessage();
    }
    job.setErrorMessage(
        PSSitePublishJobDetailFields.failureReasonForJob(
            job.getStatus().orElse(""), message, interrupted));
  }

  protected PSSitePublishItem buildItem(IPSPubItemStatus status) {
    PSSitePublishItem item = new PSSitePublishItem();
    item.setRevisionid(status.getRevisionId());
    item.setAssemblyUrl(status.getAssemblyUrl());
    item.setFolderid(PSStringUtils.NullToZero(status.getFolderId()));
    item.setTemplateid(PSStringUtils.NullToZero(status.getTemplateId()));
    item.setDeliveryType(status.getDeliveryType());
    item.setItemStatusId(status.getStatusId());
    item.setContentid(status.getContentId());
    Integer elapsed = status.getElapsed();
    item.setElapsedTime((elapsed != null) ? elapsed : 0);
    item.setFileLocation(status.getLocation());
    item.setFileName(status.getLocation());
    Operation pubOp = status.getOperation();
    item.setOperation(pubOp.toString());
    String pubStatus = getStateDescription(status.getStatus());
    if (pubStatus.equals(STATE_COMPLETE)) {
      // set the status according to the operation
      pubStatus = (pubOp == Operation.PUBLISH) ? STATE_PUBLISHED : STATE_REMOVED;
    } else if (pubStatus.equals(STATE_FAILED)) {
      // set the error message
      item.setErrorMessage(status.getMessage());
    }
    item.setStatus(pubStatus);
    return item;
  }

  protected void doPurge(long jobid) {
    pubSvc.purgeJobLog(jobid);
  }

  /**
   * @return the dateFormat
   */
  public String getDateFormat() {
    return dateFormat;
  }

  /**
   * @param dateFormat the dateFormat to set
   */
  public void setDateFormat(String dateFormat) {
    this.dateFormat = dateFormat;
  }

  /**
   * @return the dummyData
   */
  public boolean isDummyData() {
    return dummyData;
  }

  /**
   * @param dummyData the dummyData to set
   */
  public void setDummyData(boolean dummyData) {
    this.dummyData = dummyData;
  }

  @Override
  public boolean isSitePublished(IPSGuid siteGuid) throws PSDataServiceException {
    if (siteGuid == null) {
      throw new IllegalArgumentException("siteGuid must not be null");
    }
    return pubSvc.isSitePublished(siteGuid);
  }
}
