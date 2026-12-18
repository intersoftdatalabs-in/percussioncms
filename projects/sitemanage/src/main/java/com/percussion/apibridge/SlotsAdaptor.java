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

package com.percussion.apibridge;

import com.percussion.rest.DesignGap;
import com.percussion.rest.ObjectLockSummary;
import com.percussion.rest.slots.ISlotsAdaptor;
import com.percussion.rest.slots.SlotAssociationSummary;
import com.percussion.rest.slots.SlotDetail;
import com.percussion.rest.slots.SlotSummary;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSSlotContentFinder;
import com.percussion.services.assembly.IPSTemplateSlot;
import com.percussion.services.assembly.IPSTemplateSlot.SlotType;
import com.percussion.services.assembly.PSAssemblyServiceLocator;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.catalog.data.PSObjectSummary;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.locking.data.PSObjectLock;
import com.percussion.services.locking.data.PSObjectLockSummary;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.utils.types.PSPair;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.PSErrorsException;
import com.percussion.webservices.assembly.IPSAssemblyDesignWs;
import com.percussion.webservices.assembly.PSAssemblyWsLocator;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.content.PSContentWsLocator;
import com.percussion.webservices.system.IPSSystemDesignWs;
import com.percussion.webservices.system.PSSystemWsLocator;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.net.URI;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Assembly slots catalog for Developer REST.
 *
 * <p>Workbench parity: routes through {@link IPSAssemblyDesignWs} (same design web service assembly
 * SOAP design uses) for find / load / save / create / delete — not a parallel path via raw {@code
 * IPSAssemblyService} alone.
 */
@PSSiteManageBean
public class SlotsAdaptor implements ISlotsAdaptor {

  private static final Logger log = LogManager.getLogger(SlotsAdaptor.class);

  static final String ADMIN_REQUIRED =
      "Admin role required to create, delete, lock, or write slot finder/relationship or"
          + " associations";

  /** Typical design-session lock duration in minutes ({@link PSObjectLock#LOCK_INTERVAL}). */
  static final long DESIGN_LOCK_MINUTES = PSObjectLock.LOCK_INTERVAL / 60_000L;

  /** Empty after SLOT_ASSOC_GUIDS_ONLY shipped (#4462). */
  public static final List<DesignGap> SLOT_DESIGN_GAPS = List.of();

  private final IPSAssemblyDesignWs designWs;
  private final IPSAssemblyService assemblyService;
  private final IPSSystemDesignWs systemDesign;
  private final IPSContentDesignWs contentDesign;
  private final BooleanSupplier adminChecker;

  /** Injected by Spring in production; unused when {@link #adminChecker} is overridden in tests. */
  @Autowired(required = false)
  private IPSUserService userService;

  public SlotsAdaptor() {
    this(
        PSAssemblyWsLocator.getAssemblyDesignWebservice(),
        null,
        PSAssemblyServiceLocator.getAssemblyService(),
        PSSystemWsLocator.getSystemDesignWebservice(),
        PSContentWsLocator.getContentDesignWebservice());
  }

  /** Package-visible for unit tests. Admin is allowed so existing PUT tests stay focused. */
  SlotsAdaptor(IPSAssemblyDesignWs designWs) {
    this(designWs, () -> true, null, null);
  }

  /** Package-visible for unit tests that inject a fake Admin gate. */
  SlotsAdaptor(IPSAssemblyDesignWs designWs, BooleanSupplier adminChecker) {
    this(designWs, adminChecker, null, null);
  }

  /**
   * Package-visible for unit tests that exercise finder/relationship write and design-session
   * lock.
   */
  SlotsAdaptor(
      IPSAssemblyDesignWs designWs,
      BooleanSupplier adminChecker,
      IPSAssemblyService assemblyService,
      IPSSystemDesignWs systemDesign) {
    this(designWs, adminChecker, assemblyService, systemDesign, null);
  }

  /**
   * Package-visible for unit tests that resolve association names via {@link
   * IPSContentDesignWs} and {@link IPSAssemblyDesignWs#findAssemblyTemplates}.
   */
  SlotsAdaptor(
      IPSAssemblyDesignWs designWs,
      BooleanSupplier adminChecker,
      IPSAssemblyService assemblyService,
      IPSSystemDesignWs systemDesign,
      IPSContentDesignWs contentDesign) {
    this.designWs = designWs;
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
    this.assemblyService = assemblyService;
    this.systemDesign = systemDesign;
    this.contentDesign = contentDesign;
  }

  @Override
  public List<SlotSummary> listSlots(URI baseUri) {
    try {
      List<IPSCatalogSummary> summaries = designWs.findSlots(null, null);
      if (summaries == null || summaries.isEmpty()) {
        return List.of();
      }
      List<IPSGuid> guids = new ArrayList<>();
      for (IPSCatalogSummary sum : summaries) {
        if (sum != null && sum.getGUID() != null) {
          guids.add(sum.getGUID());
        }
      }
      if (guids.isEmpty()) {
        return List.of();
      }
      List<IPSTemplateSlot> slots =
          designWs.loadSlots(guids, false, false, currentSession(), currentUser());
      List<SlotSummary> out = new ArrayList<>();
      if (slots != null) {
        for (IPSTemplateSlot slot : slots) {
          if (slot == null) continue;
          out.add(toSummary(slot));
        }
      }
      out.sort(
          Comparator.comparing(
              SlotSummary::getLabel, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)));
      return out;
    } catch (PSErrorResultsException e) {
      log.error("Failed to list slots via assembly design WS", e);
      throw new IllegalStateException("Failed to list slots", e);
    }
  }

  @Override
  public SlotDetail getSlot(URI baseUri, String idOrName) {
    if (StringUtils.isBlank(idOrName)) {
      return null;
    }
    try {
      IPSTemplateSlot slot = resolveSlot(idOrName.trim(), false);
      return slot == null ? null : toDetail(slot);
    } catch (PSErrorResultsException e) {
      log.debug("Slot not found {}: {}", idOrName, e.getMessage());
      return null;
    } catch (Exception e) {
      log.error("Failed to load slot {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to load slot", e);
    }
  }

  @Override
  public SlotDetail updateSlot(URI baseUri, String idOrName, SlotDetail body) {
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    boolean finderWrite = wantsFinderWrite(body);
    boolean assocWrite = body.getAssociations() != null;
    boolean slotTypeWrite = wantsSlotTypeWrite(body);
    boolean designWrite = finderWrite || assocWrite || slotTypeWrite;
    String lockPrefix = designLockPrefix(finderWrite, assocWrite, slotTypeWrite);
    requireWriteAccess(designWrite);
    String session = currentSession();
    String user = currentUser();
    String trimmed = idOrName.trim();
    try {
      if (!prepareDesignWrite(trimmed, body, finderWrite, designWrite, lockPrefix)) {
        return null;
      }
      IPSTemplateSlot slot = requireSlotForUpdate(trimmed, designWrite, lockPrefix);
      if (slot == null) {
        return null;
      }
      String previousName = StringUtils.defaultString(slot.getName());
      applySlotRename(slot, body);
      applyMutableSlotUpdates(slot, body);
      // Design writes keep the held lock (clients unlock via POST .../unlock). Label-only
      // updates continue to acquire+release in one request. Rename is a properties write.
      designWs.saveSlots(Collections.singletonList(slot), !designWrite, session, user);
      String reloadKey = reloadKeyAfterSave(trimmed, slot.getName(), previousName);
      IPSTemplateSlot reloaded = resolveSlot(reloadKey, false);
      return reloaded != null ? toDetail(reloaded) : toDetail(slot);
    } catch (IllegalArgumentException | IllegalStateException | WebApplicationException e) {
      throw e;
    } catch (PSErrorResultsException e) {
      throw mapUpdateLoadFailure(e, designWrite, lockPrefix, idOrName);
    } catch (PSErrorsException e) {
      throw mapUpdateSaveFailure(e, designWrite, lockPrefix, idOrName);
    } catch (Exception e) {
      log.error("Failed to update slot {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to update slot", e);
    }
  }

  /** Design writes require Admin + session user; label-only writes require session user. */
  void requireWriteAccess(boolean designWrite) {
    if (designWrite) {
      requireAdmin();
      requireSessionUserForDesignWrite();
    } else {
      requireSessionUserForWrite();
    }
  }

  /**
   * Design-write precheck: the slot must exist and its lock be held by this user before finder /
   * relationship validation runs. Returns {@code false} when the slot is missing (caller returns
   * {@code null}); a no-op returning {@code true} for non-design writes.
   */
  boolean prepareDesignWrite(
      String trimmed, SlotDetail body, boolean finderWrite, boolean designWrite, String lockPrefix)
      throws PSErrorResultsException {
    if (!designWrite) {
      return true;
    }
    IPSTemplateSlot current = resolveSlot(trimmed, false);
    if (current == null || current.getGUID() == null) {
      return false;
    }
    requireHeldLock(current.getGUID(), lockPrefix);
    if (finderWrite) {
      applyFinderRelationshipUpdates(body);
    }
    return true;
  }

  /** EDIT-mode resolution for update; a missing slot is 409 for design writes, null otherwise. */
  IPSTemplateSlot requireSlotForUpdate(String trimmed, boolean designWrite, String lockPrefix)
      throws PSErrorResultsException {
    IPSTemplateSlot slot = resolveSlot(trimmed, true);
    if (slot == null && designWrite) {
      throw new WebApplicationException(
          lockPrefix + "; design lock required or held by another user", 409);
    }
    return slot;
  }

  /** Reload key after save: the new name when a rename happened, otherwise the original key. */
  static String reloadKeyAfterSave(String trimmed, String savedName, String previousName) {
    String renamed = StringUtils.defaultString(savedName);
    if (StringUtils.isNotBlank(renamed) && !renamed.equalsIgnoreCase(previousName)) {
      return renamed;
    }
    return trimmed;
  }

  static RuntimeException mapUpdateLoadFailure(
      PSErrorResultsException e, boolean designWrite, String lockPrefix, String idOrName) {
    if (designWrite) {
      return new WebApplicationException(
          lockPrefix + "; design lock required or held by another user", 409);
    }
    log.error("Failed to load slot for update {}: {}", idOrName, e.getMessage(), e);
    return new IllegalStateException("Failed to update slot", e);
  }

  static RuntimeException mapUpdateSaveFailure(
      PSErrorsException e, boolean designWrite, String lockPrefix, String idOrName) {
    if (designWrite && isLockFailure(e)) {
      return new WebApplicationException(
          lockPrefix + "; design lock required or held by another user", 409);
    }
    log.error("Failed to save slot {}: {}", idOrName, e.getMessage(), e);
    return new IllegalStateException("Failed to save slot", e);
  }

  @Override
  public ObjectLockSummary lockSlot(URI baseUri, String idOrName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    requireSessionUserForDesignWrite();
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    try {
      IPSTemplateSlot current = resolveSlot(trimmed, false);
      if (current == null || current.getGUID() == null) {
        return null;
      }
      IPSTemplateSlot locked = resolveSlot(trimmed, true);
      if (locked == null || locked.getGUID() == null) {
        throw new WebApplicationException(
            "Could not acquire design lock for slot; locked by another user", 409);
      }
      return toLockSummary(currentSession(), currentUser(), remainingLockMinutes(locked.getGUID()));
    } catch (IllegalArgumentException | IllegalStateException | WebApplicationException e) {
      throw e;
    } catch (PSErrorResultsException e) {
      throw new WebApplicationException(
          "Could not acquire design lock for slot; locked by another user", 409);
    } catch (Exception e) {
      log.error("Failed to lock slot {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to lock slot", e);
    }
  }

  @Override
  public Boolean unlockSlot(URI baseUri, String idOrName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    requireSessionUserForDesignWrite();
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    if (systemDesign == null) {
      throw new IllegalStateException(
          "Could not release slot design session; design service unavailable");
    }
    try {
      IPSTemplateSlot current = resolveSlot(trimmed, false);
      if (current == null || current.getGUID() == null) {
        return null;
      }
      requireNotLockedByOther(current.getGUID(), "Could not release design lock for slot");
      systemDesign.releaseLocks(
          Collections.singletonList(current.getGUID()), currentSession(), currentUser());
      return Boolean.TRUE;
    } catch (IllegalArgumentException | IllegalStateException | WebApplicationException e) {
      throw e;
    } catch (PSErrorResultsException e) {
      log.debug("Slot not found for unlock {}: {}", idOrName, e.getMessage());
      return null;
    } catch (Exception e) {
      log.error("Failed to unlock slot {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to unlock slot", e);
    }
  }

  @Override
  public SlotDetail createSlot(URI baseUri, SlotDetail body) {
    requireAdmin();
    String name = validatedCreateName(body);
    SlotType slotType = parseSlotType(body.getSlotType());
    requireSessionUserForDesignWrite();
    String session = currentSession();
    String user = currentUser();
    assertNameUnique(name);
    try {
      IPSTemplateSlot slot =
          requireCreatedSlot(designWs.createSlots(List.of(name), session, user));
      applyCreateSlotFields(slot, body, name, slotType);
      designWs.saveSlots(Collections.singletonList(slot), true, session, user);
      IPSTemplateSlot reloaded = resolveSlot(name, false);
      return reloaded != null ? toDetail(reloaded) : toDetail(slot);
    } catch (WebApplicationException | IllegalStateException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw mapCreateNameCollision(name, e);
    } catch (PSErrorsException e) {
      throw mapCreatePersistFailure(name, e, "Failed to save new slot");
    } catch (Exception e) {
      throw mapCreateGenericFailure(name, e);
    }
  }

  /** Create-name validation: required, no whitespace, no wildcards. Returns the trimmed name. */
  static String validatedCreateName(SlotDetail body) {
    if (body == null || StringUtils.isBlank(body.getName())) {
      throw new IllegalArgumentException("name is required");
    }
    String name = body.getName().trim();
    if (containsWhitespace(name)) {
      throw new IllegalArgumentException("name cannot contain whitespace");
    }
    if (name.contains("*")) {
      throw new IllegalArgumentException("name must not contain wildcards");
    }
    return name;
  }

  /** First slot returned by {@code createSlots}; an empty result is a design-WS failure. */
  static IPSTemplateSlot requireCreatedSlot(List<IPSTemplateSlot> created) {
    if (created == null || created.isEmpty() || created.get(0) == null) {
      throw new IllegalStateException("Design WS createSlots returned empty");
    }
    return created.get(0);
  }

  /** Label (falling back to name), description, and slot type for a freshly created slot. */
  static void applyCreateSlotFields(
      IPSTemplateSlot slot, SlotDetail body, String name, SlotType slotType) {
    String label = StringUtils.isNotBlank(body.getLabel()) ? body.getLabel().trim() : name;
    slot.setLabel(label);
    if (body.getDescription() != null) {
      slot.setDescription(body.getDescription());
    }
    if (slotType != null) {
      slot.setSlottype(slotType);
    }
  }

  static RuntimeException mapCreateGenericFailure(String name, Exception e) {
    if (isAlreadyExistsFailure(e)) {
      return new WebApplicationException("Slot already exists: " + name, 409);
    }
    log.error("Failed to create slot {}: {}", name, e.getMessage(), e);
    return new IllegalStateException("Failed to create slot", e);
  }

  @Override
  public SlotDetail copySlot(URI baseUri, String idOrName, String newName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    if (idOrName.trim().contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    String name = requireValidNewSlotName(newName);
    requireSessionUserForDesignWrite();
    String session = currentSession();
    String user = currentUser();
    // Resolve the source first: a missing source is 404 even when the target name
    // is taken (matches ItemFilterAdaptor.copyItemFilter ordering, #8402 review).
    IPSTemplateSlot source;
    try {
      source = resolveSlot(idOrName.trim(), false);
    } catch (PSErrorResultsException e) {
      log.debug("Slot not found for copy {}: {}", idOrName, e.getMessage());
      return null;
    }
    if (source == null) {
      return null;
    }
    assertNameUnique(name);
    try {
      List<IPSTemplateSlot> created = designWs.createSlots(List.of(name), session, user);
      if (created == null || created.isEmpty() || created.get(0) == null) {
        throw new IllegalStateException("Design WS createSlots returned empty");
      }
      IPSTemplateSlot copy = created.get(0);
      copySlotFields(source, copy, name);
      designWs.saveSlots(Collections.singletonList(copy), true, session, user);
      // The copy is already persisted here; a reload failure must not turn the
      // outcome into a 404. Fall back to the in-hand copy detail.
      try {
        IPSTemplateSlot reloaded = resolveSlot(name, false);
        return reloaded != null ? toDetail(reloaded) : toDetail(copy);
      } catch (Exception reloadFailure) {
        log.warn(
            "Copied slot {} but reload failed; returning in-hand detail: {}",
            name,
            reloadFailure.getMessage());
        return toDetail(copy);
      }
    } catch (WebApplicationException | IllegalStateException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw mapCreateNameCollision(name, e);
    } catch (PSErrorsException e) {
      throw mapCreatePersistFailure(name, e, "Failed to copy slot");
    } catch (Exception e) {
      if (isAlreadyExistsFailure(e)) {
        throw new WebApplicationException("Slot already exists: " + name, 409);
      }
      log.error("Failed to copy slot {} to {}: {}", idOrName, name, e.getMessage(), e);
      throw new IllegalStateException("Failed to copy slot", e);
    }
  }

  /** Validate a copy/rename target slot name; same rules as rename (no whitespace/wildcards). */
  private static String requireValidNewSlotName(String raw) {
    if (StringUtils.isBlank(raw)) {
      throw new IllegalArgumentException("name is required");
    }
    String name = raw.trim();
    if (containsWhitespace(name)) {
      throw new IllegalArgumentException("name cannot contain whitespace");
    }
    if (name.contains("*") || name.contains("%")) {
      throw new IllegalArgumentException("name must not contain wildcards");
    }
    return name;
  }

  /** Copy every writable design/properties field from the source slot onto the new slot. */
  private static void copySlotFields(IPSTemplateSlot source, IPSTemplateSlot copy, String newName) {
    String sourceLabel = StringUtils.defaultString(source.getLabel());
    String sourceName = StringUtils.defaultString(source.getName());
    if (StringUtils.isBlank(sourceLabel) || sourceLabel.equalsIgnoreCase(sourceName)) {
      copy.setLabel(newName);
    } else {
      copy.setLabel(sourceLabel);
    }
    copy.setDescription(source.getDescription());
    if (source.getSlottypeEnum() != null) {
      copy.setSlottype(source.getSlottypeEnum());
    }
    if (source.getFinderName() != null) {
      copy.setFinderName(source.getFinderName());
    }
    if (source.getRelationshipName() != null) {
      copy.setRelationshipName(source.getRelationshipName());
    }
    Map<String, String> args = source.getFinderArguments();
    copy.setFinderArguments(args == null || args.isEmpty() ? null : new HashMap<>(args));
    if (source.getSlotLayout() != null && !source.getSlotLayout().isEmpty()) {
      copy.setSlotLayout(new HashMap<>(source.getSlotLayout()));
    }
    if (source.getSlotStyles() != null && !source.getSlotStyles().isEmpty()) {
      copy.setSlotStyles(new HashMap<>(source.getSlotStyles()));
    }
    if (source.getSlotAssociations() != null && !source.getSlotAssociations().isEmpty()) {
      copy.setSlotAssociations(new ArrayList<>(source.getSlotAssociations()));
    }
    copy.setSystemSlot(false);
  }

  @Override
  public boolean deleteSlot(URI baseUri, String idOrName) {
    requireAdmin();
    if (StringUtils.isBlank(idOrName)) {
      throw new IllegalArgumentException("idOrName is required");
    }
    requireSessionUserForDesignWrite();
    String trimmed = idOrName.trim();
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("idOrName must not contain wildcards");
    }
    String session = currentSession();
    String user = currentUser();
    try {
      IPSTemplateSlot current = resolveSlot(trimmed, false);
      if (current == null) {
        return false;
      }
      if (current.isSystemSlot()) {
        throw new WebApplicationException(
            "System slots cannot be deleted: " + StringUtils.defaultString(current.getName()),
            409);
      }
      if (current.getGUID() == null) {
        throw new IllegalStateException(
            "Slot '" + trimmed + "' has no GUID (corrupt identifier); cannot delete");
      }
      IPSTemplateSlot locked;
      try {
        locked = resolveSlot(trimmed, true);
      } catch (PSErrorResultsException e) {
        throw new WebApplicationException(
            "Could not delete slot; design lock required or held by another user", 409);
      }
      if (locked == null || locked.getGUID() == null) {
        throw new WebApplicationException(
            "Could not delete slot; design lock required or held by another user", 409);
      }
      try {
        designWs.deleteSlots(Collections.singletonList(locked.getGUID()), false, session, user);
      } catch (PSErrorsException e) {
        if (isLockFailure(e)) {
          throw new WebApplicationException(
              "Could not delete slot; design lock required or held by another user", 409);
        }
        String details = formatDeleteErrors(e);
        throw new IllegalArgumentException("Could not delete slot: " + details, e);
      }
      return true;
    } catch (IllegalArgumentException | IllegalStateException | WebApplicationException e) {
      throw e;
    } catch (PSErrorResultsException e) {
      log.debug("Slot not found for delete {}: {}", idOrName, e.getMessage());
      return false;
    } catch (Exception e) {
      log.error("Failed to delete slot {}: {}", idOrName, e.getMessage(), e);
      throw new IllegalStateException("Failed to delete slot", e);
    }
  }

  private List<PSPair<IPSGuid, IPSGuid>> toAssociationPairs(
      List<SlotAssociationSummary> associations) {
    List<PSPair<IPSGuid, IPSGuid>> pairs = new ArrayList<>();
    if (associations == null) {
      return pairs;
    }
    Map<Integer, IPSCatalogSummary> contentTypes = contentTypeSummariesByUuid();
    Map<Integer, IPSCatalogSummary> templates = templateSummariesByUuid();
    int i = 0;
    for (SlotAssociationSummary a : associations) {
      i++;
      if (a == null) {
        throw new IllegalArgumentException("association[" + (i - 1) + "] is null");
      }
      int idx = i - 1;
      IPSGuid ct =
          resolveAssocGuid(
              a.getContentTypeGuid(),
              a.getContentTypeName(),
              contentTypes,
              "contentType",
              idx);
      IPSGuid tpl =
          resolveAssocGuid(a.getTemplateGuid(), a.getTemplateName(), templates, "template", idx);
      pairs.add(new PSPair<>(ct, tpl));
    }
    return pairs;
  }

  /**
   * Resolve a content-type or template from guid (preferred) or name. Unknown pairs are 400.
   * Guid-only writes still succeed when the catalog is unavailable (unit tests).
   */
  private IPSGuid resolveAssocGuid(
      com.percussion.rest.Guid g,
      String name,
      Map<Integer, IPSCatalogSummary> byUuid,
      String role,
      int index) {
    String field = "association[" + index + "]." + role;
    boolean cataloged = byUuid != null && !byUuid.isEmpty();
    if (hasGuidValue(g)) {
      IPSGuid parsed = toIpsGuid(g, role + "Guid", index);
      if (cataloged) {
        IPSCatalogSummary sum = byUuid.get(parsed.getUUID());
        if (sum == null || sum.getGUID() == null) {
          throw new IllegalArgumentException(field + " not found: " + parsed.getUUID());
        }
        return sum.getGUID();
      }
      return parsed;
    }
    if (StringUtils.isNotBlank(name)) {
      String want = name.trim();
      if (want.contains("*")) {
        throw new IllegalArgumentException(field + " must not contain wildcards");
      }
      IPSCatalogSummary sum = findSummaryByName(byUuid, want);
      if (sum == null || sum.getGUID() == null) {
        throw new IllegalArgumentException(field + " not found: " + want);
      }
      return sum.getGUID();
    }
    throw new IllegalArgumentException(field + " requires name or guid");
  }

  private static IPSCatalogSummary findSummaryByName(
      Map<Integer, IPSCatalogSummary> byUuid, String want) {
    if (byUuid == null || byUuid.isEmpty()) {
      return null;
    }
    for (IPSCatalogSummary sum : byUuid.values()) {
      if (sum == null) {
        continue;
      }
      String wire = catalogWireName(sum.getName());
      if (want.equalsIgnoreCase(StringUtils.defaultString(wire))
          || want.equalsIgnoreCase(StringUtils.defaultString(sum.getName()))
          || want.equalsIgnoreCase(StringUtils.defaultString(sum.getLabel()))) {
        return sum;
      }
    }
    return null;
  }

  private static boolean hasGuidValue(com.percussion.rest.Guid g) {
    if (g == null) {
      return false;
    }
    return StringUtils.isNotBlank(g.getStringValue()) || g.getUuid() > 0 || g.getLongValue() != 0;
  }

  private IPSGuid toIpsGuid(com.percussion.rest.Guid g, String field, int index) {
    if (g == null) {
      throw new IllegalArgumentException("association[" + index + "]." + field + " is required");
    }
    String sv = g.getStringValue();
    if (StringUtils.isNotBlank(sv)) {
      try {
        PSGuid parsed = new PSGuid(sv);
        if (parsed.getType() == 0 && g.getType() > 0) {
          parsed = new PSGuid(PSTypeEnum.valueOf(g.getType()), parsed.getUUID());
        }
        return parsed;
      } catch (RuntimeException e) {
        throw new IllegalArgumentException(
            "association[" + index + "]." + field + " is not a valid GUID: " + sv, e);
      }
    }
    if (g.getUuid() > 0 && g.getType() > 0) {
      return new PSGuid(PSTypeEnum.valueOf(g.getType()), g.getUuid());
    }
    if (g.getLongValue() != 0) {
      return new PSGuid(g.getLongValue());
    }
    throw new IllegalArgumentException(
        "association[" + index + "]." + field + " requires stringValue");
  }

  /**
   * @param forEdit when true, load with design lock
   */
  private IPSTemplateSlot resolveSlot(String idOrName, boolean forEdit)
      throws PSErrorResultsException {
    String session = currentSession();
    String user = currentUser();
    if (isGuidLikeSlotId(idOrName)) {
      IPSGuid g = parseSlotGuid(idOrName);
      if (g != null) {
        return loadFirstSlot(g, forEdit, session, user);
      }
    }
    // Name lookup via findSlots then load
    List<IPSCatalogSummary> found = designWs.findSlots(idOrName, null);
    if (found == null || found.isEmpty()) {
      return null;
    }
    return resolveSlotByName(found, idOrName, forEdit, session, user);
  }

  /** GUID-shaped slot ids (numeric or {@code type-uuid[-sub]}) take the load-by-GUID path. */
  static boolean isGuidLikeSlotId(String idOrName) {
    return StringUtils.isNumeric(idOrName) || idOrName.matches("\\d+-\\d+(-\\d+)?");
  }

  /** First slot loaded for a GUID, or {@code null} when the load returns nothing. */
  IPSTemplateSlot loadFirstSlot(IPSGuid guid, boolean forEdit, String session, String user)
      throws PSErrorResultsException {
    List<IPSTemplateSlot> loaded =
        designWs.loadSlots(Collections.singletonList(guid), forEdit, false, session, user);
    return loaded != null && !loaded.isEmpty() ? loaded.get(0) : null;
  }

  /**
   * Name lookup: first summary whose name or label matches (case-insensitive) wins; a matching
   * summary whose load comes back empty does not stop the scan. Falls back to the single-result
   * load when no summary matched.
   */
  IPSTemplateSlot resolveSlotByName(
      List<IPSCatalogSummary> found, String idOrName, boolean forEdit, String session, String user)
      throws PSErrorResultsException {
    for (IPSCatalogSummary sum : found) {
      if (sum == null || sum.getGUID() == null) {
        continue;
      }
      if (idOrName.equalsIgnoreCase(sum.getName()) || idOrName.equalsIgnoreCase(sum.getLabel())) {
        IPSTemplateSlot loaded = loadFirstSlot(sum.getGUID(), forEdit, session, user);
        if (loaded != null) {
          return loaded;
        }
      }
    }
    return loadSingleFallbackSlot(found, forEdit, session, user);
  }

  /** Fallback: load the sole {@code findSlots} result when it has a GUID, else {@code null}. */
  IPSTemplateSlot loadSingleFallbackSlot(
      List<IPSCatalogSummary> found, boolean forEdit, String session, String user)
      throws PSErrorResultsException {
    if (found.size() == 1 && found.get(0) != null && found.get(0).getGUID() != null) {
      return loadFirstSlot(found.get(0).getGUID(), forEdit, session, user);
    }
    return null;
  }

  private static IPSGuid parseSlotGuid(String idOrName) {
    try {
      if (StringUtils.isNumeric(idOrName)) {
        return new PSGuid(PSTypeEnum.SLOT, Long.parseLong(idOrName));
      }
      if (idOrName.matches("\\d+-\\d+(-\\d+)?")) {
        PSGuid g = new PSGuid(idOrName);
        if (g.getType() == 0) {
          g = new PSGuid(PSTypeEnum.SLOT, g.getUUID());
        }
        return g;
      }
    } catch (Exception e) {
      log.debug("Not a slot GUID: {}", idOrName);
    }
    return null;
  }

  private SlotSummary toSummary(IPSTemplateSlot slot) {
    SlotSummary s = new SlotSummary();
    try {
      if (slot.getGUID() != null) {
        s.setGuid(ApiUtils.convertGuid(slot.getGUID()));
      }
    } catch (Exception e) {
      log.debug("Could not convert GUID for slot {}: {}", slot.getName(), e.getMessage());
    }
    s.setName(slot.getName());
    s.setLabel(labelOrName(slot));
    s.setDescription(slot.getDescription());
    return s;
  }

  private SlotDetail toDetail(IPSTemplateSlot slot) {
    SlotDetail d = new SlotDetail();
    applySlotGuid(d, slot);
    d.setName(slot.getName());
    d.setLabel(labelOrName(slot));
    d.setDescription(slot.getDescription());
    if (slot.getSlottypeEnum() != null) {
      d.setSlotType(slot.getSlottypeEnum().name());
    }
    d.setSystemSlot(slot.isSystemSlot());
    d.setFinderName(slot.getFinderName());
    d.setRelationshipName(slot.getRelationshipName());
    applyFinderArgumentsAndDefinitionMaps(d, slot);
    List<SlotAssociationSummary> associations = toAssociationSummaries(slot);
    d.setAssociations(associations.isEmpty() ? null : associations);
    d.setDesignGaps(SLOT_DESIGN_GAPS.isEmpty() ? null : new ArrayList<>(SLOT_DESIGN_GAPS));
    return d;
  }

  /** GUID conversion is best-effort: a failure logs a warning and leaves the GUID unset. */
  static void applySlotGuid(SlotDetail d, IPSTemplateSlot slot) {
    try {
      if (slot.getGUID() != null) {
        d.setGuid(ApiUtils.convertGuid(slot.getGUID()));
      }
    } catch (Exception e) {
      log.warn("Could not convert slot GUID for {}: {}", slot.getName(), e.getMessage(), e);
    }
  }

  /** Finder arguments (null when absent/empty) plus definition layout/styles copies. */
  static void applyFinderArgumentsAndDefinitionMaps(SlotDetail d, IPSTemplateSlot slot) {
    Map<String, String> args = slot.getFinderArguments();
    if (args != null && !args.isEmpty()) {
      d.setFinderArguments(new HashMap<>(args));
    } else {
      d.setFinderArguments(null);
    }

    // ADR-003 / #2691: expose definition slot_layout / slot_styles on REST wire DTO.
    Map<String, Object> layout = slot.getSlotLayout();
    if (layout != null && !layout.isEmpty()) {
      d.setSlotLayout(new HashMap<>(layout));
    }
    Map<String, Object> styles = slot.getSlotStyles();
    if (styles != null && !styles.isEmpty()) {
      d.setSlotStyles(new HashMap<>(styles));
    }
  }

  /**
   * Association summaries for a slot. Catalogs are only consulted when {@code
   * getSlotAssociations()} is non-null (an empty collection still consults them, as before); null
   * pairs are skipped.
   */
  List<SlotAssociationSummary> toAssociationSummaries(IPSTemplateSlot slot) {
    List<SlotAssociationSummary> associations = new ArrayList<>();
    Collection<PSPair<IPSGuid, IPSGuid>> pairs = slot.getSlotAssociations();
    if (pairs == null) {
      return associations;
    }
    Map<Integer, IPSCatalogSummary> contentTypes = contentTypeSummariesByUuid();
    Map<Integer, IPSCatalogSummary> templates = templateSummariesByUuid();
    for (PSPair<IPSGuid, IPSGuid> pair : pairs) {
      if (pair == null) continue;
      associations.add(toAssociationSummary(slot, pair, contentTypes, templates));
    }
    return associations;
  }

  /** One association pair to its summary; GUID conversion failures leave fields unset. */
  static SlotAssociationSummary toAssociationSummary(
      IPSTemplateSlot slot,
      PSPair<IPSGuid, IPSGuid> pair,
      Map<Integer, IPSCatalogSummary> contentTypes,
      Map<Integer, IPSCatalogSummary> templates) {
    SlotAssociationSummary a = new SlotAssociationSummary();
    try {
      if (pair.getFirst() != null) {
        a.setContentTypeGuid(ApiUtils.convertGuid(pair.getFirst()));
        applyCatalogNames(a, pair.getFirst(), contentTypes, true);
      }
      if (pair.getSecond() != null) {
        a.setTemplateGuid(ApiUtils.convertGuid(pair.getSecond()));
        applyCatalogNames(a, pair.getSecond(), templates, false);
      }
    } catch (Exception e) {
      log.warn(
          "Could not convert association GUID for slot {}: {}",
          slot.getName(),
          e.getMessage(),
          e);
    }
    return a;
  }

  private static void applyCatalogNames(
      SlotAssociationSummary a,
      IPSGuid guid,
      Map<Integer, IPSCatalogSummary> byUuid,
      boolean contentType) {
    if (guid == null || byUuid == null) {
      return;
    }
    IPSCatalogSummary sum = byUuid.get(guid.getUUID());
    if (sum == null) {
      return;
    }
    String name = catalogWireName(sum.getName());
    String label =
        StringUtils.isNotBlank(sum.getLabel()) ? sum.getLabel() : StringUtils.defaultString(name);
    if (contentType) {
      a.setContentTypeName(name);
      a.setContentTypeLabel(label);
    } else {
      a.setTemplateName(name);
      a.setTemplateLabel(label);
    }
  }

  private Map<Integer, IPSCatalogSummary> contentTypeSummariesByUuid() {
    Map<Integer, IPSCatalogSummary> out = new LinkedHashMap<>();
    if (contentDesign == null) {
      return out;
    }
    try {
      List<IPSCatalogSummary> found = contentDesign.findContentTypes(null);
      putSummaries(out, found);
    } catch (RuntimeException e) {
      log.debug("Could not list content types for slot associations: {}", e.getMessage());
    }
    return out;
  }

  private Map<Integer, IPSCatalogSummary> templateSummariesByUuid() {
    Map<Integer, IPSCatalogSummary> out = new LinkedHashMap<>();
    if (designWs == null) {
      return out;
    }
    try {
      List<IPSCatalogSummary> found =
          designWs.findAssemblyTemplates(null, null, null, null, null, null, null);
      putSummaries(out, found);
    } catch (RuntimeException e) {
      log.debug("Could not list templates for slot associations: {}", e.getMessage());
    }
    return out;
  }

  private static void putSummaries(
      Map<Integer, IPSCatalogSummary> out, List<IPSCatalogSummary> found) {
    if (found == null) {
      return;
    }
    for (IPSCatalogSummary sum : found) {
      if (sum != null && sum.getGUID() != null) {
        out.put(sum.getGUID().getUUID(), sum);
      }
    }
  }

  static String catalogWireName(String name) {
    if (name != null && name.startsWith("rx:")) {
      return name.substring(3);
    }
    return name;
  }

  static String designLockPrefix(boolean finderWrite, boolean assocWrite) {
    return designLockPrefix(finderWrite, assocWrite, false);
  }

  static String designLockPrefix(
      boolean finderWrite, boolean assocWrite, boolean slotTypeWrite) {
    if (finderWrite && assocWrite) {
      return "Could not save slot finder/relationship or associations";
    }
    if (finderWrite) {
      return slotTypeWrite
          ? "Could not save slot finder/relationship or slot type"
          : "Could not save slot finder/relationship";
    }
    if (assocWrite) {
      return slotTypeWrite
          ? "Could not save slot associations or slot type"
          : "Could not save slot associations";
    }
    if (slotTypeWrite) {
      return "Could not save slot type";
    }
    return "Could not save slot finder/relationship";
  }

  /** Non-blank {@code slotType} on PUT is an editable design write (#8402). */
  static boolean wantsSlotTypeWrite(SlotDetail body) {
    return body != null && StringUtils.isNotBlank(body.getSlotType());
  }

  static boolean wantsFinderWrite(SlotDetail body) {
    return body != null
        && (body.getFinderName() != null
            || body.getRelationshipName() != null
            || body.getFinderArguments() != null);
  }

  /**
   * Persists a user-slot name change. Unchanged names are a no-op. System slots, blank names,
   * whitespace, wildcards, and collisions fail before {@code saveSlots}.
   */
  private void applySlotRename(IPSTemplateSlot slot, SlotDetail body) {
    if (body.getName() == null) {
      return;
    }
    String next = body.getName().trim();
    String current = StringUtils.defaultString(slot.getName());
    if (next.equals(current)) {
      return;
    }
    requireAdmin();
    if (StringUtils.isBlank(next)) {
      throw new IllegalArgumentException("name is required");
    }
    if (containsWhitespace(body.getName())) {
      throw new IllegalArgumentException("name cannot contain whitespace");
    }
    if (next.contains("*") || next.contains("%")) {
      throw new IllegalArgumentException("name must not contain wildcards");
    }
    if (slot.isSystemSlot()) {
      throw new WebApplicationException("System slots cannot be renamed: " + current, 409);
    }
    if (!next.equalsIgnoreCase(current)) {
      assertNameUnique(next);
    }
    slot.setName(next);
  }

  private void applyMutableSlotUpdates(IPSTemplateSlot slot, SlotDetail body) {
    if (body.getLabel() != null) {
      slot.setLabel(body.getLabel());
    }
    if (body.getDescription() != null) {
      slot.setDescription(body.getDescription());
    }
    if (wantsSlotTypeWrite(body)) {
      slot.setSlottype(parseSlotType(body.getSlotType()));
    }
    // Non-null layout/styles replace definition maps (empty/schema-only clears to defaults).
    if (body.getSlotLayout() != null) {
      slot.setSlotLayout(body.getSlotLayout());
    }
    if (body.getSlotStyles() != null) {
      slot.setSlotStyles(body.getSlotStyles());
    }
    if (body.getAssociations() != null) {
      slot.setSlotAssociations(toAssociationPairs(body.getAssociations()));
    }
    if (body.getFinderName() != null) {
      slot.setFinderName(body.getFinderName().trim());
    }
    if (body.getRelationshipName() != null) {
      slot.setRelationshipName(body.getRelationshipName().trim());
    }
    if (body.getFinderArguments() != null) {
      slot.setFinderArguments(
          body.getFinderArguments().isEmpty() ? null : new HashMap<>(body.getFinderArguments()));
    }
  }

  private void applyFinderRelationshipUpdates(SlotDetail body) {
    if (wantsSlotTypeWrite(body)) {
      // Validates REGULAR/INLINE (400) before any save.
      parseSlotType(body.getSlotType());
    }
    if (body.getFinderName() != null) {
      requireValidFinder(body.getFinderName());
    }
    if (body.getRelationshipName() != null) {
      requireValidRelationship(body.getRelationshipName());
    }
  }

  private void requireValidFinder(String finderName) {
    if (StringUtils.isBlank(finderName)) {
      throw new IllegalArgumentException("finderName is required");
    }
    if (assemblyService == null) {
      throw new IllegalStateException("Assembly service unavailable to validate finder");
    }
    String trimmed = finderName.trim();
    try {
      IPSSlotContentFinder finder = assemblyService.loadFinder(trimmed);
      if (finder == null) {
        throw new IllegalArgumentException("Invalid finder extension: " + trimmed);
      }
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalArgumentException("Invalid finder extension: " + trimmed, e);
    }
  }

  private void requireValidRelationship(String relationshipName) {
    if (StringUtils.isBlank(relationshipName)) {
      return;
    }
    if (systemDesign == null) {
      throw new IllegalStateException(
          "Design service unavailable to validate relationship type");
    }
    String trimmed = relationshipName.trim();
    try {
      List<IPSCatalogSummary> found = systemDesign.findRelationshipTypes(trimmed, null);
      if (found == null || found.isEmpty()) {
        throw new IllegalArgumentException("Unknown relationship type: " + trimmed);
      }
      for (IPSCatalogSummary summary : found) {
        if (summary != null && trimmed.equalsIgnoreCase(StringUtils.defaultString(summary.getName()))) {
          return;
        }
      }
      if (found.size() == 1 && found.get(0) != null) {
        return;
      }
      throw new IllegalArgumentException("Unknown relationship type: " + trimmed);
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalArgumentException("Unknown relationship type: " + trimmed, e);
    }
  }

  private void requireHeldLock(IPSGuid slotGuid, String prefix) {
    if (systemDesign == null) {
      throw new IllegalStateException(prefix + "; design service unavailable");
    }
    List<PSObjectSummary> locked;
    try {
      locked = systemDesign.isLocked(Collections.singletonList(slotGuid), currentUser());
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

  private void requireNotLockedByOther(IPSGuid slotGuid, String prefix) {
    List<PSObjectSummary> locked;
    try {
      locked = systemDesign.isLocked(Collections.singletonList(slotGuid), currentUser());
    } catch (PSErrorResultsException e) {
      throw new WebApplicationException(prefix, 409);
    }
    PSObjectSummary summary = locked == null || locked.isEmpty() ? null : locked.get(0);
    if (summary != null && summary.isLocked() && !summary.isLockedBy(currentUser())) {
      PSObjectLockSummary info = summary.getLocked();
      String locker = info != null ? info.getLocker() : null;
      throw new WebApplicationException(
          locker != null ? prefix + "; locked by " + locker : prefix, 409);
    }
  }

  private long remainingLockMinutes(IPSGuid slotGuid) {
    if (systemDesign == null || slotGuid == null) {
      return DESIGN_LOCK_MINUTES;
    }
    try {
      List<PSObjectSummary> locked =
          systemDesign.isLocked(Collections.singletonList(slotGuid), currentUser());
      if (locked != null && !locked.isEmpty() && locked.get(0) != null) {
        PSObjectLockSummary info = locked.get(0).getLocked();
        if (info != null && info.getRemainingTime() > 0) {
          return info.getRemainingTime();
        }
      }
    } catch (Exception e) {
      log.debug("Could not read remaining lock time: {}", e.getMessage());
    }
    return DESIGN_LOCK_MINUTES;
  }

  static ObjectLockSummary toLockSummary(String session, String user, long remainingMinutes) {
    ObjectLockSummary summary = new ObjectLockSummary();
    summary.setSession(session);
    summary.setLocker(user);
    summary.setRemainingTime(remainingMinutes);
    summary.setLockAcquiredTime(java.time.Instant.now().toString());
    return summary;
  }

  static String labelOrName(IPSTemplateSlot slot) {
    String label = slot.getLabel();
    if (StringUtils.isNotBlank(label)) {
      return label;
    }
    return StringUtils.defaultString(slot.getName());
  }

  private static String currentSession() {
    return (String) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_JSESSIONID);
  }

  private static String currentUser() {
    return (String) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_USER);
  }

  private static void requireSessionUserForWrite() {
    if (StringUtils.isBlank(currentSession()) || StringUtils.isBlank(currentUser())) {
      throw new IllegalStateException(
          "session and user are required for slot design update (IPSAssemblyDesignWs)");
    }
  }

  private static void requireSessionUserForDesignWrite() {
    if (StringUtils.isBlank(currentSession()) || StringUtils.isBlank(currentUser())) {
      throw new WebApplicationException(
          "Request session/user required for slot design session", Response.Status.FORBIDDEN);
    }
  }

  private void requireAdmin() {
    boolean allowed;
    try {
      allowed = adminChecker.getAsBoolean();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.debug("Admin check failed: {}", e.getMessage());
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    }
    if (!allowed) {
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    }
  }

  boolean isCurrentUserAdmin() {
    if (userService == null) {
      return false;
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      if (current == null || StringUtils.isBlank(current.getName())) {
        return false;
      }
      return userService.isAdminUser(current.getName());
    } catch (PSDataServiceException e) {
      log.debug("Unable to resolve current user for Admin check: {}", e.getMessage());
      return false;
    }
  }

  private void assertNameUnique(String name) {
    List<IPSCatalogSummary> existing = designWs.findSlots(name, null);
    if (existing == null) {
      return;
    }
    for (IPSCatalogSummary summary : existing) {
      if (summary != null && name.equalsIgnoreCase(StringUtils.defaultString(summary.getName()))) {
        throw new WebApplicationException("Slot already exists: " + name, 409);
      }
    }
  }

  private static SlotType parseSlotType(String slotType) {
    if (StringUtils.isBlank(slotType)) {
      return null;
    }
    String trimmed = slotType.trim();
    if ("REGULAR".equalsIgnoreCase(trimmed)) {
      return SlotType.REGULAR;
    }
    if ("INLINE".equalsIgnoreCase(trimmed)) {
      return SlotType.INLINE;
    }
    throw new IllegalArgumentException("slotType must be REGULAR or INLINE");
  }

  private static RuntimeException mapCreateNameCollision(String name, IllegalArgumentException e) {
    if (isAlreadyExistsFailure(e)) {
      return new WebApplicationException("Slot already exists: " + name, 409);
    }
    return e;
  }

  private RuntimeException mapCreatePersistFailure(String name, Exception e, String fallback) {
    if (isAlreadyExistsFailure(e)) {
      return new WebApplicationException("Slot already exists: " + name, 409);
    }
    log.error("{} {}: {}", fallback, name, e.getMessage(), e);
    return new IllegalStateException(fallback, e);
  }

  static boolean isAlreadyExistsFailure(Throwable t) {
    for (Throwable cur = t; cur != null && cur != cur.getCause(); cur = cur.getCause()) {
      String msg = cur.getMessage();
      if (cur instanceof PSErrorException pe && StringUtils.isNotBlank(pe.getErrorMessage())) {
        msg = pe.getErrorMessage();
      }
      if (msg != null && msg.toLowerCase().contains("already exists")) {
        return true;
      }
    }
    return false;
  }

  private static boolean isLockFailure(PSErrorsException e) {
    if (e == null || e.getErrors() == null) {
      return false;
    }
    for (Object err : e.getErrors().values()) {
      if (err == null) {
        continue;
      }
      String msg = err.toString();
      if (err instanceof PSErrorException pe && StringUtils.isNotBlank(pe.getErrorMessage())) {
        msg = pe.getErrorMessage();
      }
      if (msg != null) {
        String lower = msg.toLowerCase();
        if (lower.contains("lock") || lower.contains("locked")) {
          return true;
        }
      }
    }
    return false;
  }

  private static String formatDeleteErrors(PSErrorsException e) {
    if (e == null || e.getErrors() == null || e.getErrors().isEmpty()) {
      return e != null && e.getMessage() != null ? e.getMessage() : "unknown error";
    }
    StringBuilder sb = new StringBuilder();
    for (Object err : e.getErrors().values()) {
      if (sb.length() > 0) {
        sb.append("; ");
      }
      if (err instanceof PSErrorException pe && StringUtils.isNotBlank(pe.getErrorMessage())) {
        sb.append(pe.getErrorMessage());
      } else if (err != null) {
        sb.append(err);
      }
    }
    return sb.length() > 0 ? sb.toString() : "unknown error";
  }

  private static boolean containsWhitespace(String name) {
    for (int i = 0; i < name.length(); i++) {
      if (Character.isWhitespace(name.charAt(i))) {
        return true;
      }
    }
    return false;
  }
}
