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

import com.percussion.rest.templateversions.ITemplateVersionAdaptor;
import com.percussion.rest.templateversions.TemplateVersionComparison;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSTemplateSlot;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.assembly.data.PSTemplateBinding;
import com.percussion.services.assembly.data.PSTemplateSlot;
import com.percussion.services.assembly.data.PSTemplateVersion;
import com.percussion.services.assembly.impl.PSTemplateVersionStore;
import com.percussion.services.audit.PSSystemAuditLogPermission;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.catalog.data.PSObjectSummary;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.locking.data.PSObjectLockSummary;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.system.IPSSystemDesignWs;
import com.percussion.webservices.system.PSSystemWsLocator;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Objects;
import java.util.function.BooleanSupplier;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Lazy;

/**
 * sitemanage apibridge for the durable template version history / compare / restore API (#7546,
 * #7569).
 *
 * <p>AuthZ matches the audit-log surface: reads require the Admin role or role property {@code
 * sys_securityAuditLogViewer} (via {@link PSSystemAuditLogPermission}); restore requires the
 * Admin role (same gate as the template design surface) <em>and</em> the template design-session
 * lock held by the current user (same protection as {@code PUT /templates}, 409 otherwise). Reads are backed by {@link
 * PSTemplateVersionStore} ({@code PSX_TEMPLATE_VERSIONS}); restore rebuilds the stored design XML
 * via {@code PSAssemblyTemplate.fromXML} and writes it as a new head revision through {@link
 * IPSAssemblyService#saveTemplate} so the save hook records the new snapshot and the audit trail
 * stays append-only.
 */
@PSSiteManageBean
@Lazy
public class TemplateVersionAdaptor implements ITemplateVersionAdaptor {

  private static final Logger log = LogManager.getLogger(TemplateVersionAdaptor.class);

  private final PSTemplateVersionStore store;
  private final IPSAssemblyService assemblyService;
  private final Supplier<List<String>> userRolesSupplier;
  private final Function<String, Boolean> roleHasViewerProperty;
  private final BooleanSupplier adminChecker;
  private final IPSSystemDesignWs systemDesign;

  private static final Pattern SLOT_ID_PATTERN =
      Pattern.compile("<template-slot-id>(\\d+)</template-slot-id>");
  private static final Pattern SLOT_IDS_PATTERN =
      Pattern.compile("(?s)<template-slot-ids>.*?</template-slot-ids>");

  @Autowired
  public TemplateVersionAdaptor(
      PSTemplateVersionStore store,
      @Qualifier("sys_assemblyService") IPSAssemblyService assemblyService) {
    this(
        store,
        assemblyService,
        () -> getUserRoles(),
        AuditLogAdaptor::roleHasViewerPropertyFromRoleMgr,
        TemplateVersionAdaptor::isCurrentUserAdmin,
        trySystemDesignService());
  }

  /**
   * Best-effort design-service handle for the restore lock check: {@code null} when the design
   * webservice is unavailable, in which case restore refuses with a 500 instead of bypassing the
   * lock.
   */
  private static IPSSystemDesignWs trySystemDesignService() {
    try {
      return PSSystemWsLocator.getSystemDesignWebservice();
    } catch (RuntimeException e) {
      LogManager.getLogger(TemplateVersionAdaptor.class)
          .debug("System design webservice unavailable for template version restore lock check", e);
      return null;
    }
  }

  /** Package-visible test constructor. */
  TemplateVersionAdaptor(
      PSTemplateVersionStore store,
      IPSAssemblyService assemblyService,
      Supplier<List<String>> userRolesSupplier,
      Function<String, Boolean> roleHasViewerProperty,
      BooleanSupplier adminChecker,
      IPSSystemDesignWs systemDesign) {
    this.store = Objects.requireNonNull(store, "store");
    this.assemblyService = Objects.requireNonNull(assemblyService, "assemblyService");
    this.userRolesSupplier = Objects.requireNonNull(userRolesSupplier, "userRolesSupplier");
    this.roleHasViewerProperty =
        Objects.requireNonNull(roleHasViewerProperty, "roleHasViewerProperty");
    this.adminChecker = Objects.requireNonNull(adminChecker, "adminChecker");
    this.systemDesign = systemDesign;
  }

  @Override
  public List<PSTemplateVersion> listVersions(long templateId) {
    requireViewer();
    requireTemplateId(templateId);
    return store.listVersions(templateId);
  }

  @Override
  public PSTemplateVersion getVersion(long templateId, int revision) {
    requireViewer();
    requireTemplateId(templateId);
    requireRevision(revision);
    return store.findVersion(templateId, revision).orElse(null);
  }

  @Override
  public TemplateVersionComparison compareVersions(
      long templateId, int fromRevision, int toRevision) {
    requireViewer();
    requireTemplateId(templateId);
    requireRevision(fromRevision);
    requireRevision(toRevision);
    PSTemplateVersion from =
        store
            .findVersion(templateId, fromRevision)
            .orElseThrow(
                () ->
                    new NoSuchElementException(
                        "Template version not recorded: templateId="
                            + templateId
                            + ", revision="
                            + fromRevision));
    PSTemplateVersion to =
        store
            .findVersion(templateId, toRevision)
            .orElseThrow(
                () ->
                    new NoSuchElementException(
                        "Template version not recorded: templateId="
                            + templateId
                            + ", revision="
                            + toRevision));
    return new TemplateVersionComparison(
        templateId, fromRevision, toRevision, to.summarizeChangesSince(from));
  }

  @Override
  public PSTemplateVersion restoreVersion(long templateId, int revision) {
    requireAdmin();
    requireSessionUserForDesignWrite();
    requireTemplateId(templateId);
    requireRevision(revision);
    PSTemplateVersion snapshot =
        store
            .findVersion(templateId, revision)
            .orElseThrow(
                () ->
                    new NoSuchElementException(
                        "Template version not recorded: templateId="
                            + templateId
                            + ", revision="
                            + revision));
    PSAssemblyTemplate rebuilt = rebuildFromSnapshot(templateId, snapshot);
    // Track the pre-save head: the save hook records the new revision best-effort, so only a
    // head newer than this proves the restore was recorded.
    int headBefore =
        store.latestVersion(templateId).map(PSTemplateVersion::getVersionNumber).orElse(0);
    try {
      assemblyService.saveTemplate(rebuilt);
    } catch (PSAssemblyException e) {
      log.error(
          "Template version restore save failed: templateId={}, revision={}",
          templateId,
          revision,
          e);
      throw new WebApplicationException(
          "Failed to save restored template", e, 500);
    }
    PSTemplateVersion latest =
        store
            .latestVersion(templateId)
            .orElseThrow(
                () ->
                    new IllegalStateException(
                        "Restored template has no recorded versions: templateId=" + templateId));
    // If recording failed (or another save won the race), the head is not newer than before the
    // save — report failure instead of a stale, unrelated head revision.
    if (latest.getVersionNumber() <= headBefore) {
      throw new IllegalStateException(
          "Restore saved but no new revision was recorded: templateId=" + templateId);
    }
    return findRestoredRevision(templateId, headBefore, snapshot);
  }

  private void requireHeldLock(IPSGuid templateGuid, String prefix) {
    if (systemDesign == null) {
      throw new IllegalStateException(prefix + "; design service unavailable");
    }
    List<PSObjectSummary> locked;
    try {
      locked = systemDesign.isLocked(Collections.singletonList(templateGuid), currentUser());
    } catch (PSErrorResultsException e) {
      throw new WebApplicationException(prefix + "; design lock required", 409);
    }
    PSObjectSummary summary = locked == null || locked.isEmpty() ? null : locked.get(0);
    if (summary == null || !summary.isLocked()) {
      throw new WebApplicationException(prefix + "; design lock required", 409);
    }
    String user = currentUser();
    if (!summary.isLockedBy(user)) {
      PSObjectLockSummary info = summary.getLocked();
      String locker = info != null ? info.getLocker() : null;
      throw new WebApplicationException(
          locker != null ? prefix + "; locked by " + locker : prefix + "; design lock required",
          409);
    }
  }

  private static void requireSessionUserForDesignWrite() {
    if (StringUtils.isBlank(currentSession()) || StringUtils.isBlank(currentUser())) {
      throw new WebApplicationException(
          "Request session/user required for template design write", Response.Status.FORBIDDEN);
    }
  }

  private static String currentSession() {
    return (String) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_JSESSIONID);
  }

  private static String currentUser() {
    return (String) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_USER);
  }

  /**
   * Rebuild a saveable template from a stored snapshot: parse the stored design XML, then restore
   * the live template's identity (row id via GUID) and optimistic-lock version so {@code
   * saveTemplate} merges into the existing row instead of inserting.
   */
  private PSAssemblyTemplate rebuildFromSnapshot(long templateId, PSTemplateVersion snapshot) {
    IPSGuid guid = new PSGuid(PSTypeEnum.TEMPLATE, templateId);
    PSAssemblyTemplate live;
    try {
      live = assemblyService.loadTemplate(guid, true);
    } catch (PSAssemblyException e) {
      throw new NoSuchElementException("Template not found: templateId=" + templateId);
    }
    // Same protection as PUT /templates: an Admin restore must not clobber another editor's
    // design session.
    requireHeldLock(live.getGUID(), "Could not restore template");
    PSAssemblyTemplate rebuilt = new PSAssemblyTemplate();
    try {
      rebuilt.fromXML(snapshot.getDesignXml());
    } catch (Exception e) {
      throw new IllegalArgumentException(
          "Stored revision design XML cannot be parsed: templateId="
              + templateId
              + ", revision="
              + snapshot.getVersionNumber(),
          e);
    }
    rebuilt.setGUID(live.getGUID());
    if (live.getVersion() != null) {
      rebuilt.setVersion(live.getVersion());
    }
    validateSlotsResolve(rebuilt, templateId);
    reconcileChildVersions(live, rebuilt);
    return rebuilt;
  }

  /**
   * Reject restores that reference slots deleted since the snapshot was captured.
   *
   * <p>Slot membership restores from scalar ids: when a referenced slot no longer exists the
   * loader attaches a GUID-only placeholder, and the cascading merge would persist it as a hollow
   * shared slot row instead of restoring valid membership (Codex P2 on the pre-PR review of
   * #7569). Fail fast with a 400 instead.
   */
  private void validateSlotsResolve(PSAssemblyTemplate rebuilt, long templateId) {
    for (IPSTemplateSlot slot : rebuilt.getSlots()) {
      IPSGuid guid = slot == null ? null : slot.getGUID();
      if (guid == null) {
        continue;
      }
      try {
        assemblyService.loadSlot(guid);
      } catch (PSAssemblyException e) {
        throw new IllegalArgumentException(
            "Stored revision references a slot that no longer exists: slotId="
                + guid.longValue()
                + " (templateId="
                + templateId
                + ")",
            e);
      }
    }
  }

  /**
   * The revision written by this restore: the post-save row newer than the pre-save head whose
   * definition is the restored one. Content matching (not just "newer than head") keeps a
   * concurrent save's snapshot from being reported as this restore's result; recording failure
   * surfaces as {@link IllegalStateException} instead of a stale head. Slot-id order is ignored:
   * slot renames can reorder the serialized id set without changing membership.
   */
  private PSTemplateVersion findRestoredRevision(
      long templateId, int headBefore, PSTemplateVersion snapshot) {
    for (PSTemplateVersion candidate : store.listVersions(templateId)) {
      if (candidate.getVersionNumber() > headBefore
          && sameDefinition(candidate.getDesignXml(), snapshot.getDesignXml())) {
        return candidate;
      }
    }
    throw new IllegalStateException(
        "Restore saved but its revision was not recorded: templateId=" + templateId);
  }

  /**
   * Order-insensitive design-XML equality for restore matching. Slot membership serializes from
   * an unordered set, so a slot rename since the snapshot can reorder identical memberships;
   * compare the id multiset plus the remaining document separately. Package-private for unit
   * tests.
   */
  static boolean sameDefinition(String first, String second) {
    if (Objects.equals(first, second)) {
      return true;
    }
    if (first == null || second == null) {
      return false;
    }
    return slotIds(first).equals(slotIds(second))
        && stripSlotIds(first).equals(stripSlotIds(second));
  }

  private static List<Long> slotIds(String designXml) {
    List<Long> ids = new ArrayList<>();
    Matcher matcher = SLOT_ID_PATTERN.matcher(designXml);
    while (matcher.find()) {
      try {
        ids.add(Long.valueOf(matcher.group(1)));
      } catch (NumberFormatException e) {
        log.debug("Ignoring unparseable slot id in design XML comparison");
      }
    }
    Collections.sort(ids);
    return ids;
  }

  private static String stripSlotIds(String designXml) {
    return SLOT_IDS_PATTERN.matcher(designXml).replaceAll("<template-slot-ids/>");
  }

  /**
   * Copy live optimistic-lock versions onto restored bindings/slots that still exist.
   *
   * <p>Hibernate merge treats a child row with a {@code null} {@code @Version} as an insert:
   * the stored design XML carries child ids but no versions, so without reconciliation a restore
   * over still-present bindings/slots attempts duplicate primary-key inserts and fails (Codex P1
   * on the pre-PR review of #7569). Children absent from the live template keep the stored state
   * and follow the association cascade (bindings: orphan-removal delete; slots: merge by id).
   * Package-private for unit tests.
   */
  static void reconcileChildVersions(PSAssemblyTemplate live, PSAssemblyTemplate rebuilt) {
    reconcileBindings(live, rebuilt);
    reconcileSlots(live, rebuilt);
  }

  private static void reconcileBindings(PSAssemblyTemplate live, PSAssemblyTemplate rebuilt) {
    Map<Long, Integer> liveBindingVersions = new HashMap<>();
    for (PSTemplateBinding binding : live.getBindings()) {
      if (binding != null && binding.getVersion() != null) {
        liveBindingVersions.put(binding.getBindingId(), binding.getVersion());
      }
    }
    for (PSTemplateBinding binding : rebuilt.getBindings()) {
      if (binding != null) {
        Integer version = liveBindingVersions.get(binding.getBindingId());
        if (version != null) {
          binding.setVersion(version);
        }
      }
    }
  }

  private static void reconcileSlots(PSAssemblyTemplate live, PSAssemblyTemplate rebuilt) {
    Map<Long, Integer> liveSlotVersions = new HashMap<>();
    for (IPSTemplateSlot slot : live.getSlots()) {
      if (slot instanceof PSTemplateSlot concrete
          && concrete.getVersion() != null
          && concrete.getGUID() != null) {
        liveSlotVersions.put(concrete.getGUID().longValue(), concrete.getVersion());
      }
    }
    for (IPSTemplateSlot slot : rebuilt.getSlots()) {
      // Slot membership restored from XML ids may already carry the live version (the loader
      // attaches the live row when the service is available) — versions initialize once, so
      // only fill in placeholders that have none yet.
      if (slot instanceof PSTemplateSlot concrete
          && concrete.getGUID() != null
          && concrete.getVersion() == null) {
        Integer version = liveSlotVersions.get(concrete.getGUID().longValue());
        if (version != null) {
          concrete.setVersion(version);
        }
      }
    }
  }

  private void requireViewer() {
    List<String> roles;
    try {
      roles = userRolesSupplier.get();
    } catch (Exception e) {
      log.debug("Could not resolve user roles for template version access", e);
      throw new SecurityException("Unable to resolve user roles for template version access");
    }
    boolean allowed =
        PSSystemAuditLogPermission.allows(
            roles, role -> Boolean.TRUE.equals(roleHasViewerProperty.apply(role)));
    if (!allowed) {
      throw new SecurityException(
          "Not authorized to view template versions (Admin role or "
              + PSSystemAuditLogPermission.ROLE_PROPERTY
              + " required)");
    }
  }

  private void requireAdmin() {
    boolean allowed;
    try {
      allowed = adminChecker.getAsBoolean();
    } catch (RuntimeException e) {
      log.debug("Admin check failed for template version restore", e);
      throw new SecurityException("Unable to verify Admin role for template version restore");
    }
    if (!allowed) {
      throw new SecurityException(
          "Not authorized to restore template versions (Admin role required)");
    }
  }

  static boolean isCurrentUserAdmin() {
    try {
      List<String> roles = getUserRoles();
      return roles != null && roles.contains(PSSystemAuditLogPermission.ADMIN_ROLE);
    } catch (Exception e) {
      LogManager.getLogger(TemplateVersionAdaptor.class)
          .debug("Could not resolve user roles for Admin check", e);
      return false;
    }
  }

  private static long requireTemplateId(long templateId) {
    if (templateId <= 0) {
      throw new IllegalArgumentException("templateId must be a positive template row id");
    }
    return templateId;
  }

  private static int requireRevision(int revision) {
    if (revision < 1) {
      throw new IllegalArgumentException("revision must be >= 1");
    }
    return revision;
  }
}
