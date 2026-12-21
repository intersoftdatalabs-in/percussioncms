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

import com.percussion.design.objectstore.IPSReplacementValue;
import com.percussion.design.objectstore.PSCloneOverrideField;
import com.percussion.design.objectstore.PSCloneOverrideFieldList;
import com.percussion.design.objectstore.PSConditional;
import com.percussion.design.objectstore.PSConditionalEffect;
import com.percussion.design.objectstore.PSEntry;
import com.percussion.design.objectstore.PSExtensionCall;
import com.percussion.design.objectstore.PSExtensionParamValue;
import com.percussion.design.objectstore.PSProperty;
import com.percussion.design.objectstore.PSPropertySet;
import com.percussion.design.objectstore.PSRelationshipConfig;
import com.percussion.design.objectstore.PSRule;
import com.percussion.design.objectstore.PSTextLiteral;
import com.percussion.util.PSCollection;
import com.percussion.extension.PSExtensionRef;
import com.percussion.rest.DesignGap;
import com.percussion.rest.Guid;
import com.percussion.rest.relationshiptypes.IRelationshipTypeAdaptor;
import com.percussion.rest.relationshiptypes.RelationshipType;
import com.percussion.rest.relationshiptypes.RelationshipTypeCloneOverride;
import com.percussion.rest.relationshiptypes.RelationshipTypeEffect;
import com.percussion.rest.relationshiptypes.RelationshipTypeEffectCondition;
import com.percussion.rest.relationshiptypes.RelationshipTypeProperty;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.PSErrorsException;
import com.percussion.webservices.PSLockErrorException;
import com.percussion.webservices.system.IPSSystemDesignWs;
import com.percussion.webservices.system.PSSystemWsLocator;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.BooleanSupplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;

/**
 * Design catalog adaptor for relationship types and Admin user-type write (SY-03) over {@link
 * IPSSystemDesignWs}. System relationship types are never mutated.
 */
@PSSiteManageBean
@Lazy
public class RelationshipTypeAdaptor implements IRelationshipTypeAdaptor {

  private static final Logger log = LogManager.getLogger(RelationshipTypeAdaptor.class);

  static final String ADMIN_REQUIRED =
      "Admin role required to create, update, or delete user relationship types";

  static final String IMMUTABLE_TYPE = "System relationship types cannot be updated or deleted";

  /**
   * Catalog-level capability notes. Attached on detail only (REST-GAPS-02 list dedup). Empty after
   * effect condition / execution-context write shipped.
   */
  static final List<DesignGap> DESIGN_GAPS = List.of();

  private final IPSSystemDesignWs designWs;
  private final BooleanSupplier adminChecker;

  /** Injected by Spring in production; unused when {@link #adminChecker} is overridden in tests. */
  @Autowired(required = false)
  private IPSUserService userService;

  public RelationshipTypeAdaptor() {
    this(PSSystemWsLocator.getSystemDesignWebservice(), null);
  }

  /** Package-visible for unit tests. */
  RelationshipTypeAdaptor(IPSSystemDesignWs designWs) {
    this(designWs, null);
  }

  /** Package-visible for unit tests. */
  RelationshipTypeAdaptor(IPSSystemDesignWs designWs, BooleanSupplier adminChecker) {
    this.designWs = designWs;
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
  }

  @Override
  public List<RelationshipType> listRelationshipTypes() {
    try {
      List<IPSCatalogSummary> summaries = designWs.findRelationshipTypes(null, null);
      if (summaries == null || summaries.isEmpty()) {
        return List.of();
      }
      List<IPSGuid> guids = new ArrayList<>();
      for (IPSCatalogSummary s : summaries) {
        if (s != null && s.getGUID() != null) {
          guids.add(s.getGUID());
        }
      }
      if (guids.isEmpty()) {
        return List.of();
      }
      String user = currentUser();
      String session = currentSession();
      List<PSRelationshipConfig> configs =
          designWs.loadRelationshipTypes(guids, false, false, session, user);
      List<RelationshipType> out = new ArrayList<>();
      if (configs != null) {
        for (PSRelationshipConfig cfg : configs) {
          if (cfg != null) {
            // REST-GAPS-02: list rows omit identical designGaps; detail re-attaches them.
            out.add(copyConfig(cfg, false));
          }
        }
      }
      return out;
    } catch (PSErrorException | PSErrorResultsException e) {
      throw new RuntimeException("Failed to list relationship types", e);
    }
  }

  @Override
  public RelationshipType findRelationshipType(String idOrName) {
    if (!isSafeRelationshipTypeKey(idOrName)) {
      return null;
    }
    PSRelationshipConfig cfg = resolveConfig(idOrName.trim(), false);
    return cfg != null ? withDesignGaps(copyConfig(cfg, false)) : null;
  }

  @Override
  public RelationshipType createRelationshipType(RelationshipType body) {
    requireAdmin();
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    String name = requireValidName(body.getName());
    requireSessionUserForDesignWrite();
    String session = currentSession();
    String user = currentUser();
    assertNameUnique(name);

    String copyFrom = StringUtils.trimToNull(body.getCopyFrom());
    PSRelationshipConfig source = null;
    String category;
    if (copyFrom != null) {
      if (!isSafeRelationshipTypeKey(copyFrom)) {
        throw new IllegalArgumentException("copyFrom is invalid");
      }
      source = resolveConfig(copyFrom, false);
      if (source == null) {
        throw new IllegalArgumentException("copyFrom relationship type not found: " + copyFrom);
      }
      category = source.getCategory();
    } else {
      category = resolveCategoryCode(body.getCategory());
      if (category == null) {
        throw new IllegalArgumentException(
            "category is required when copyFrom is not set (code or label, e.g."
                + " rs_activeassembly or Active Assembly)");
      }
    }

    try {
      List<PSRelationshipConfig> created =
          designWs.createRelationshipTypes(
              Collections.singletonList(name),
              Collections.singletonList(category),
              session,
              user);
      if (created == null || created.isEmpty() || created.get(0) == null) {
        throw new IllegalStateException("Design WS createRelationshipTypes returned empty");
      }
      PSRelationshipConfig config = created.get(0);
      if (source != null) {
        copyMutableFromSource(config, source);
      }
      applyCreateOverrides(config, body, name);
      designWs.saveRelationshipTypes(Collections.singletonList(config), true, session, user);
      PSRelationshipConfig reloaded = resolveConfig(name, false);
      return reloaded != null
          ? withDesignGaps(copyConfig(reloaded, false))
          : withDesignGaps(copyConfig(config, false));
    } catch (WebApplicationException | IllegalStateException | IllegalArgumentException e) {
      throw e;
    } catch (PSLockErrorException e) {
      throw new WebApplicationException(
          "Could not create relationship type; design lock required or held by another user",
          409);
    } catch (PSErrorsException e) {
      throw mapPersistFailure(name, e, "Failed to save new relationship type");
    } catch (PSErrorException e) {
      if (isAlreadyExistsFailure(e)) {
        throw new WebApplicationException("Relationship type already exists: " + name, 409);
      }
      throw mapPersistFailure(name, e, "Failed to create relationship type");
    } catch (Exception e) {
      if (isAlreadyExistsFailure(e)) {
        throw new WebApplicationException("Relationship type already exists: " + name, 409);
      }
      log.error("Failed to create relationship type {}: {}", name, e.getMessage(), e);
      throw new IllegalStateException("Failed to create relationship type", e);
    }
  }

  @Override
  public RelationshipType updateRelationshipType(String idOrName, RelationshipType body) {
    requireAdmin();
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    if (!isSafeRelationshipTypeKey(idOrName)) {
      return null;
    }
    requireSessionUserForDesignWrite();
    String session = currentSession();
    String user = currentUser();
    String key = idOrName.trim();
    try {
      PSRelationshipConfig unlocked = resolveConfig(key, false);
      if (unlocked == null) {
        return null;
      }
      rejectImmutableMutation(unlocked);
      PSRelationshipConfig locked;
      try {
        locked = resolveConfig(key, true);
      } catch (RuntimeException e) {
        if (e.getCause() instanceof PSErrorResultsException
            || e instanceof WebApplicationException) {
          throw lockConflict("Could not update relationship type");
        }
        throw e;
      }
      if (locked == null) {
        throw lockConflict("Could not update relationship type");
      }
      rejectImmutableMutation(locked);
      applyUpdateFields(locked, body);
      designWs.saveRelationshipTypes(Collections.singletonList(locked), true, session, user);
      PSRelationshipConfig reloaded = resolveConfig(locked.getName(), false);
      return reloaded != null
          ? withDesignGaps(copyConfig(reloaded, false))
          : withDesignGaps(copyConfig(locked, false));
    } catch (WebApplicationException | IllegalArgumentException | IllegalStateException e) {
      throw e;
    } catch (PSErrorsException e) {
      if (isLockFailure(e)) {
        throw lockConflict("Could not update relationship type");
      }
      throw mapPersistFailure(key, e, "Failed to update relationship type");
    } catch (PSErrorException e) {
      throw mapPersistFailure(key, e, "Failed to update relationship type");
    } catch (Exception e) {
      log.error("Failed to update relationship type {}: {}", key, e.getMessage(), e);
      throw new IllegalStateException("Failed to update relationship type", e);
    }
  }

  @Override
  public boolean deleteRelationshipType(String idOrName) {
    requireAdmin();
    if (!isSafeRelationshipTypeKey(idOrName)) {
      return false;
    }
    requireSessionUserForDesignWrite();
    String session = currentSession();
    String user = currentUser();
    String key = idOrName.trim();
    try {
      PSRelationshipConfig current = resolveConfig(key, false);
      if (current == null) {
        return false;
      }
      rejectImmutableMutation(current);
      if (current.getGUID() == null) {
        throw new IllegalStateException(
            "Relationship type '" + key + "' has no GUID; cannot delete");
      }
      PSRelationshipConfig locked;
      try {
        locked = resolveConfig(key, true);
      } catch (RuntimeException e) {
        throw lockConflict("Could not delete relationship type");
      }
      if (locked == null || locked.getGUID() == null) {
        throw lockConflict("Could not delete relationship type");
      }
      rejectImmutableMutation(locked);
      try {
        designWs.deleteRelationshipTypes(
            Collections.singletonList(locked.getGUID()), false, session, user);
      } catch (PSErrorsException e) {
        if (isLockFailure(e)) {
          throw lockConflict("Could not delete relationship type");
        }
        String details = formatErrors(e);
        throw new IllegalArgumentException("Could not delete relationship type: " + details, e);
      }
      return true;
    } catch (IllegalArgumentException | IllegalStateException | WebApplicationException e) {
      throw e;
    } catch (PSErrorException e) {
      throw mapPersistFailure(key, e, "Failed to delete relationship type");
    } catch (Exception e) {
      log.error("Failed to delete relationship type {}: {}", key, e.getMessage(), e);
      throw new IllegalStateException("Failed to delete relationship type", e);
    }
  }

  private PSRelationshipConfig resolveConfig(String idOrName, boolean lock) {
    if (!isSafeRelationshipTypeKey(idOrName)) {
      return null;
    }
    String key = idOrName.trim();
    try {
      // Prefer exact name lookup via find summaries.
      List<IPSCatalogSummary> byName = designWs.findRelationshipTypes(key, null);
      IPSGuid guid = null;
      if (byName != null) {
        for (IPSCatalogSummary s : byName) {
          if (s != null && key.equalsIgnoreCase(StringUtils.defaultString(s.getName()))) {
            guid = s.getGUID();
            break;
          }
        }
      }
      if (guid == null) {
        // GUID string path
        try {
          var parsed = new com.percussion.services.guidmgr.data.PSGuid(key);
          List<IPSCatalogSummary> all = designWs.findRelationshipTypes(null, null);
          if (all != null) {
            int uuid = parsed.getUUID();
            short type = parsed.getType();
            for (IPSCatalogSummary s : all) {
              if (s != null
                  && s.getGUID() != null
                  && s.getGUID().getUUID() == uuid
                  && s.getGUID().getType() == type) {
                guid = s.getGUID();
                break;
              }
            }
          }
        } catch (IllegalArgumentException e) {
          log.debug("Invalid relationship type GUID syntax: {}", e.getMessage());
        }
      }
      if (guid == null) {
        return null;
      }
      String session = currentSession();
      String user = currentUser();
      List<PSRelationshipConfig> loaded =
          designWs.loadRelationshipTypes(
              Collections.singletonList(guid), lock, false, session, user);
      if (loaded == null || loaded.isEmpty()) {
        return null;
      }
      return loaded.get(0);
    } catch (PSErrorResultsException e) {
      if (lock) {
        throw new WebApplicationException(
            "Could not lock relationship type; design lock required or held by another user",
            409);
      }
      throw new RuntimeException("Failed to load relationship type: " + key, e);
    } catch (PSErrorException e) {
      throw new RuntimeException("Failed to resolve relationship type: " + key, e);
    }
  }

  private void applyCreateOverrides(PSRelationshipConfig config, RelationshipType body, String name) {
    if (StringUtils.isNotBlank(body.getLabel())) {
      config.setLabel(body.getLabel().trim());
    } else if (StringUtils.isBlank(config.getLabel())) {
      // Keep copyFrom source label when present; otherwise default to name.
      config.setLabel(name);
    }
    if (body.getDescription() != null) {
      config.setDescription(body.getDescription());
    }
    if (body.getUserProperties() != null && !body.getUserProperties().isEmpty()) {
      applyUserProperties(config, body.getUserProperties());
    }
    if (shouldClearCloneOverrides(body)) {
      applyCloneOverrides(config, List.of());
    } else if (body.getCloneOverrides() != null) {
      applyCloneOverrides(config, body.getCloneOverrides());
    }
    if (body.getEffects() != null) {
      applyEffectEdits(config, body.getEffects());
    }
  }

  private void applyUpdateFields(PSRelationshipConfig config, RelationshipType body) {
    if (StringUtils.isNotBlank(body.getLabel())) {
      config.setLabel(body.getLabel().trim());
    }
    if (body.getDescription() != null) {
      config.setDescription(body.getDescription());
    }
    if (StringUtils.isNotBlank(body.getCategory())) {
      String category = resolveCategoryCode(body.getCategory());
      if (category == null) {
        throw new IllegalArgumentException("invalid category: " + body.getCategory());
      }
      config.setCategory(category);
    }
    // Wire booleans are primitives — clients should round-trip GET then PUT.
    setBooleanSysProp(config, PSRelationshipConfig.RS_ALLOWCLONING, body.isAllowCloning());
    setBooleanSysProp(config, PSRelationshipConfig.RS_USEOWNERREVISION, body.isUseOwnerRevision());
    setBooleanSysProp(
        config, PSRelationshipConfig.RS_USEDEPENDENTREVISION, body.isUseDependentRevision());
    if (body.getUserProperties() != null) {
      applyUserProperties(config, body.getUserProperties());
    }
    if (shouldClearCloneOverrides(body)) {
      applyCloneOverrides(config, List.of());
    } else if (body.getCloneOverrides() != null) {
      applyCloneOverrides(config, body.getCloneOverrides());
    }
    if (body.getEffects() != null) {
      applyEffectEdits(config, body.getEffects());
    }
  }

  /** Empty list or {@code clearCloneOverrides: true} — Jackson may drop {@code []}. */
  private static boolean shouldClearCloneOverrides(RelationshipType body) {
    if (body == null) {
      return false;
    }
    if (Boolean.TRUE.equals(body.getClearCloneOverrides())) {
      return true;
    }
    return body.getCloneOverrides() != null && body.getCloneOverrides().isEmpty();
  }

  private static void copyMutableFromSource(
      PSRelationshipConfig dest, PSRelationshipConfig source) {
    if (StringUtils.isNotBlank(source.getLabel())) {
      dest.setLabel(source.getLabel());
    }
    dest.setDescription(source.getDescription());
    // Copy system property values (cloning / revision flags, etc.)
    for (Object nameObj : PSRelationshipConfig.RS_PROPERTY_NAME_ENUM) {
      if (!(nameObj instanceof String pname)) {
        continue;
      }
      PSProperty srcProp = source.getSysProperty(pname);
      PSProperty destProp = dest.getSysProperty(pname);
      if (srcProp != null && destProp != null && !destProp.isLocked()) {
        destProp.setValue(srcProp.getValue());
      }
    }
    // Copy user-defined properties
    PSPropertySet userProps = new PSPropertySet();
    Iterator<?> userIt = source.getUserDefProperties();
    while (userIt.hasNext()) {
      Object o = userIt.next();
      if (o instanceof PSProperty p) {
        userProps.add((PSProperty) p.clone());
      }
    }
    dest.setUserDefProperties(userProps.iterator());
    // Copy effects (cloned)
    List<PSConditionalEffect> effects = new ArrayList<>();
    Iterator<?> effectIt = source.getEffects();
    while (effectIt.hasNext()) {
      Object o = effectIt.next();
      if (o instanceof PSConditionalEffect ce) {
        effects.add((PSConditionalEffect) ce.clone());
      }
    }
    dest.setEffects(effects.iterator());
    PSCloneOverrideFieldList srcOverrides = source.getCloneOverrideFieldList();
    PSCloneOverrideFieldList destOverrides = new PSCloneOverrideFieldList();
    if (srcOverrides != null) {
      for (Object o : srcOverrides) {
        if (o instanceof PSCloneOverrideField field) {
          destOverrides.add((PSCloneOverrideField) field.clone());
        }
      }
    }
    dest.setCloneOverrideFieldList(destOverrides);
  }

  private static void applyUserProperties(
      PSRelationshipConfig config, List<RelationshipTypeProperty> props) {
    PSPropertySet set = new PSPropertySet();
    if (props != null) {
      for (RelationshipTypeProperty p : props) {
        if (p == null || StringUtils.isBlank(p.getName())) {
          continue;
        }
        PSProperty prop = new PSProperty(p.getName().trim());
        prop.setValue(p.getValue());
        set.add(prop);
      }
    }
    config.setUserDefProperties(set.iterator());
  }

  /**
   * Replace cloning field overrides. Empty list clears. Invalid field name or extension ref is
   * {@link IllegalArgumentException} (HTTP 400). Override {@code conditions} replaces the rule
   * list when present (empty list or {@code clearConditions:true} clears); omitted leaves rules
   * unchanged — so a legacy row without conditions round-trips its stored rules untouched.
   */
  static void applyCloneOverrides(
      PSRelationshipConfig config, List<RelationshipTypeCloneOverride> overrides) {
    // Old rules by field name so a row without conditions carries its stored rules
    // across a list replace (omitted leaves rules unchanged; explicit [] clears).
    Map<String, PSCloneOverrideField> oldByName = indexOverridesByName(config);
    PSCloneOverrideFieldList list = new PSCloneOverrideFieldList();
    Set<String> seen = new HashSet<>();
    if (overrides != null) {
      for (RelationshipTypeCloneOverride row : overrides) {
        if (row == null) {
          throw new IllegalArgumentException("cloneOverrides entry is required");
        }
        PSCloneOverrideField field = toCloneOverrideField(row);
        String key = field.getName().toLowerCase(Locale.ROOT);
        if (!seen.add(key)) {
          throw new IllegalArgumentException(
              "duplicate clone override fieldName: " + field.getName());
        }
        applyOverrideConditions(field, row, oldByName.get(key));
        list.add(field);
      }
    }
    config.setCloneOverrideFieldList(list);
  }

  /**
   * Apply the override rule list: explicit conditions replace, empty list (or {@code
   * clearConditions}) clears, omitted rows carry the stored rules across the list replace.
   */
  private static void applyOverrideConditions(
      PSCloneOverrideField field, RelationshipTypeCloneOverride row, PSCloneOverrideField existing) {
    if (shouldClearOverrideConditions(row)) {
      field.setRules(new PSCollection<>(PSRule.class));
    } else if (row.getConditions() != null) {
      field.setRules(replacementRules(row, existing));
    } else if (existing != null) {
      field.setRules(carriedRules(existing));
    }
  }

  /**
   * Rule list for an explicit conditions replace. A text-identical save retains the stored rules
   * verbatim (dynamic operand types survive an unrelated save); genuinely edited rows rebuild as
   * literals, matching what the chrome can express.
   */
  private static PSCollection<PSRule> replacementRules(
      RelationshipTypeCloneOverride row, PSCloneOverrideField existing) {
    if (existing != null && overrideConditionsMatch(existing, row.getConditions())) {
      return carriedRules(existing);
    }
    PSCollection<PSRule> rules = new PSCollection<>(PSRule.class);
    rules.addAll(toConditionRules(row.getConditions()));
    return rules;
  }

  /**
   * True when the submitted literal conditions reproduce the stored rule list (variable, operator,
   * value, and normalized boolean connector). Null connectors normalize to AND, matching {@link
   * PSConditional#setBoolean}.
   */
  static boolean overrideConditionsMatch(
      PSCloneOverrideField existing, List<RelationshipTypeEffectCondition> submitted) {
    List<RelationshipTypeEffectCondition> stored =
        copyRuleConditions(existing.getRules() != null ? existing.getRules().iterator() : null);
    if (stored.size() != submitted.size()) {
      return false;
    }
    for (int i = 0; i < stored.size(); i++) {
      RelationshipTypeEffectCondition want = stored.get(i);
      RelationshipTypeEffectCondition next = submitted.get(i);
      if (next == null
          || !StringUtils.equals(
              StringUtils.trimToNull(want.getVariable()),
              StringUtils.trimToNull(next.getVariable()))
          || !StringUtils.equals(
              StringUtils.trimToNull(want.getOperator()),
              StringUtils.trimToNull(next.getOperator()))
          || !StringUtils.equals(
              StringUtils.trimToNull(want.getValue()), StringUtils.trimToNull(next.getValue()))
          || !StringUtils.equals(
              normalizeBool(want.getBooleanOperator()),
              normalizeBool(next.getBooleanOperator()))) {
        return false;
      }
    }
    return true;
  }

  private static String normalizeBool(String bool) {
    String trimmed = StringUtils.trimToNull(bool);
    return trimmed != null ? trimmed.toUpperCase(Locale.ROOT) : PSConditional.OPBOOL_AND;
  }

  /** Stored fields keyed by lower-case name for the list-replace carry-over. */
  private static Map<String, PSCloneOverrideField> indexOverridesByName(
      PSRelationshipConfig config) {
    Map<String, PSCloneOverrideField> oldByName = new HashMap<>();
    PSCloneOverrideFieldList oldList = config.getCloneOverrideFieldList();
    if (oldList == null) {
      return oldByName;
    }
    for (Object o : oldList) {
      if (o instanceof PSCloneOverrideField field && field.getName() != null) {
        oldByName.putIfAbsent(field.getName().toLowerCase(Locale.ROOT), field);
      }
    }
    return oldByName;
  }

  /** Copy of the stored rule list, skipping non-rule entries. */
  private static PSCollection<PSRule> carriedRules(PSCloneOverrideField existing) {
    PSCollection<PSRule> carried = new PSCollection<>(PSRule.class);
    if (existing.getRules() == null) {
      return carried;
    }
    for (Object r : existing.getRules()) {
      if (r instanceof PSRule rule) {
        carried.add(rule);
      }
    }
    return carried;
  }

  private static boolean shouldClearOverrideConditions(RelationshipTypeCloneOverride row) {
    if (Boolean.TRUE.equals(row.getClearConditions())) {
      return true;
    }
    return row.getConditions() != null && row.getConditions().isEmpty();
  }

  /**
   * Update conditions, execution contexts, activation end point, and function parameters on
   * existing effects matched by extensionRef or name; create entries flagged {@code addEffect} and
   * delete entries flagged {@code removeEffect}. Unknown match without {@code addEffect} is {@link
   * IllegalArgumentException} (HTTP 400).
   */
  static void applyEffectEdits(PSRelationshipConfig config, List<RelationshipTypeEffect> edits) {
    if (config == null || edits == null) {
      return;
    }
    List<PSConditionalEffect> current = new ArrayList<>();
    Iterator<?> it = config.getEffects();
    while (it.hasNext()) {
      Object o = it.next();
      if (o instanceof PSConditionalEffect ce) {
        current.add(ce);
      }
    }
    Set<String> addedRefs = new HashSet<>();
    for (RelationshipTypeEffect dto : edits) {
      if (dto == null) {
        throw new IllegalArgumentException("effects entry is required");
      }
      if (Boolean.TRUE.equals(dto.getRemoveEffect())) {
        removeMatchedEffect(current, dto);
        continue;
      }
      PSConditionalEffect match = findEffect(current, dto);
      if (match == null) {
        addConditionalEffect(current, dto, addedRefs);
        continue;
      }
      applyMatchedEffectEdit(match, dto);
    }
    config.setEffects(current.iterator());
  }

  /** Delete the effect matched by extensionRef or name. Unknown match is 400. */
  private static void removeMatchedEffect(
      List<PSConditionalEffect> current, RelationshipTypeEffect dto) {
    PSConditionalEffect match = findEffect(current, dto);
    if (match == null) {
      throw new IllegalArgumentException(
          "effects match not found (extensionRef or name required): "
              + StringUtils.defaultString(dto.getExtensionRef(), dto.getName()));
    }
    current.remove(match);
  }

  /**
   * Create a new conditional effect from an {@code addEffect} entry. Entries without the flag
   * keep match-only semantics (unknown match is 400).
   */
  private static void addConditionalEffect(
      List<PSConditionalEffect> current, RelationshipTypeEffect dto, Set<String> addedRefs) {
    if (!Boolean.TRUE.equals(dto.getAddEffect())) {
      throw new IllegalArgumentException(
          "effects match not found (extensionRef or name required): "
              + StringUtils.defaultString(dto.getExtensionRef(), dto.getName()));
    }
    String createdRef = StringUtils.trimToNull(dto.getExtensionRef());
    if (createdRef == null) {
      throw new IllegalArgumentException("effects.addEffect requires extensionRef");
    }
    if (!addedRefs.add(createdRef.toLowerCase(Locale.ROOT))) {
      throw new IllegalArgumentException(
          "duplicate effects.addEffect extensionRef: " + dto.getExtensionRef());
    }
    current.add(toConditionalEffect(dto));
  }

  /**
   * Apply a matched edit: conditions / execution contexts / activation end point / function
   * parameters. An {@code addEffect} entry that hits an existing effect is a duplicate (400).
   */
  private static void applyMatchedEffectEdit(
      PSConditionalEffect match, RelationshipTypeEffect dto) {
    if (Boolean.TRUE.equals(dto.getAddEffect())) {
      throw new IllegalArgumentException(
          "duplicate effects.addEffect (already exists): "
              + StringUtils.defaultString(dto.getExtensionRef(), dto.getName()));
    }
    if (shouldClearEffectConditions(dto)) {
      match.setConditions(Collections.emptyIterator());
    } else if (dto.getConditions() != null) {
      match.setConditions(toConditionRules(dto.getConditions()).iterator());
    }
    if (shouldClearExecutionContexts(dto)) {
      match.setExecutionContexts(List.of());
    } else if (dto.getExecutionContexts() != null) {
      match.setExecutionContexts(toExecutionContextIds(dto.getExecutionContexts()));
    }
    if (StringUtils.isNotBlank(dto.getActivationEndPoint())) {
      match.setActivationEndPoint(dto.getActivationEndPoint().trim());
    }
    if (dto.getFunctionParams() != null
        && !paramTextsEqual(match.getEffect().getParamValues(), dto.getFunctionParams())) {
      match.getEffect().setParamValues(toExtensionParamValues(dto.getFunctionParams()));
    }
  }

  /**
   * True when the stored parameter values already carry the submitted literal texts. A
   * text-identical save retains the stored {@link IPSReplacementValue} types (field lookups,
   * single HTML parameters, ...) instead of rewriting every parameter as a text literal.
   */
  static boolean paramTextsEqual(
      PSExtensionParamValue[] stored, List<String> submitted) {
    List<String> storedTexts = copyParamTexts(stored);
    if (storedTexts.size() != submitted.size()) {
      return false;
    }
    for (int i = 0; i < storedTexts.size(); i++) {
      String next = submitted.get(i);
      if (!StringUtils.equals(storedTexts.get(i), next != null ? next : "")) {
        return false;
      }
    }
    return true;
  }

  /**
   * Build a new conditional effect from an {@code addEffect} entry. Extension ref is required and
   * must parse as a {@link PSExtensionRef}; invalid values are {@link IllegalArgumentException}
   * (HTTP 400).
   */
  static PSConditionalEffect toConditionalEffect(RelationshipTypeEffect dto) {
    String ref = StringUtils.trimToNull(dto.getExtensionRef());
    if (ref == null) {
      throw new IllegalArgumentException("effects.addEffect requires extensionRef");
    }
    PSExtensionRef extRef;
    try {
      extRef = new PSExtensionRef(ref);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("effects.extensionRef is invalid: " + ref, e);
    }
    PSExtensionCall call =
        new PSExtensionCall(extRef, toExtensionParamValues(dto.getFunctionParams()));
    PSConditionalEffect created = new PSConditionalEffect(call);
    if (StringUtils.isNotBlank(dto.getActivationEndPoint())) {
      created.setActivationEndPoint(dto.getActivationEndPoint().trim());
    }
    if (dto.getConditions() != null) {
      created.setConditions(toConditionRules(dto.getConditions()).iterator());
    }
    if (dto.getExecutionContexts() != null) {
      created.setExecutionContexts(toExecutionContextIds(dto.getExecutionContexts()));
    }
    return created;
  }

  /** Literal function/UDF parameter texts to extension param values (blank-safe). */
  static PSExtensionParamValue[] toExtensionParamValues(List<String> params) {
    if (params == null || params.isEmpty()) {
      return new PSExtensionParamValue[0];
    }
    PSExtensionParamValue[] values = new PSExtensionParamValue[params.size()];
    for (int i = 0; i < params.size(); i++) {
      String p = params.get(i) != null ? params.get(i) : "";
      values[i] = new PSExtensionParamValue(new PSTextLiteral(p));
    }
    return values;
  }

  private static boolean shouldClearEffectConditions(RelationshipTypeEffect dto) {
    if (Boolean.TRUE.equals(dto.getClearConditions())) {
      return true;
    }
    return dto.getConditions() != null && dto.getConditions().isEmpty();
  }

  private static boolean shouldClearExecutionContexts(RelationshipTypeEffect dto) {
    if (Boolean.TRUE.equals(dto.getClearExecutionContexts())) {
      return true;
    }
    return dto.getExecutionContexts() != null && dto.getExecutionContexts().isEmpty();
  }

  private static PSConditionalEffect findEffect(
      List<PSConditionalEffect> current, RelationshipTypeEffect dto) {
    String ref = StringUtils.trimToNull(dto.getExtensionRef());
    String name = StringUtils.trimToNull(dto.getName());
    if (ref != null) {
      for (PSConditionalEffect ce : current) {
        PSExtensionCall call = ce.getEffect();
        if (call != null
            && call.getExtensionRef() != null
            && ref.equalsIgnoreCase(call.getExtensionRef().toString())) {
          return ce;
        }
      }
    }
    if (name != null) {
      for (PSConditionalEffect ce : current) {
        PSExtensionCall call = ce.getEffect();
        if (call != null && name.equalsIgnoreCase(call.getName())) {
          return ce;
        }
      }
    }
    return null;
  }

  static List<PSRule> toConditionRules(List<RelationshipTypeEffectCondition> conditions) {
    if (conditions == null || conditions.isEmpty()) {
      return List.of();
    }
    PSCollection<PSConditional> conds = new PSCollection<>(PSConditional.class);
    int i = 0;
    for (RelationshipTypeEffectCondition row : conditions) {
      if (row == null) {
        throw new IllegalArgumentException("effects.conditions[" + i + "] is required");
      }
      conds.add(toPsConditional(row, "effects.conditions[" + i + "]"));
      i++;
    }
    return List.of(new PSRule(conds));
  }

  static PSConditional toPsConditional(RelationshipTypeEffectCondition item, String field) {
    if (StringUtils.isBlank(item.getVariable())) {
      throw new IllegalArgumentException(field + ".variable is required");
    }
    if (StringUtils.isBlank(item.getOperator())) {
      throw new IllegalArgumentException(field + ".operator is required");
    }
    String op = item.getOperator().trim();
    if ("!=".equals(op)) {
      op = PSConditional.OPTYPE_NOTEQUALS;
    } else if ("==".equals(op)) {
      op = PSConditional.OPTYPE_EQUALS;
    }
    boolean nullOp =
        PSConditional.OPTYPE_ISNULL.equalsIgnoreCase(op)
            || PSConditional.OPTYPE_ISNOTNULL.equalsIgnoreCase(op);
    IPSReplacementValue value =
        item.getValue() != null
            ? new PSTextLiteral(item.getValue())
            : (nullOp ? null : new PSTextLiteral(""));
    try {
      return new PSConditional(
          new PSTextLiteral(item.getVariable().trim()),
          op,
          value,
          StringUtils.trimToNull(item.getBooleanOperator()));
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException(field + " invalid conditional: " + e.getMessage(), e);
    }
  }

  static List<Integer> toExecutionContextIds(List<String> names) {
    List<Integer> ids = new ArrayList<>();
    if (names == null) {
      return ids;
    }
    Set<Integer> seen = new HashSet<>();
    int i = 0;
    for (String raw : names) {
      String name = StringUtils.trimToNull(raw);
      if (name == null) {
        throw new IllegalArgumentException("effects.executionContexts[" + i + "] is required");
      }
      Integer id = PSConditionalEffect.getExecutionContextValueForName(name);
      if (id == null) {
        throw new IllegalArgumentException(
            "effects.executionContexts[" + i + "] is invalid: " + name);
      }
      if (seen.add(id)) {
        ids.add(id);
      }
      i++;
    }
    return ids;
  }

  static List<RelationshipTypeEffectCondition> copyConditions(PSConditionalEffect ce) {
    if (ce == null) {
      return new ArrayList<>();
    }
    return copyRuleConditions(ce.getConditions());
  }

  /**
   * Flatten a {@code PSRule} collection to condition DTOs, skipping extension-set rules (same rule
   * as effect conditions). Shared by effect and clone-override readback.
   */
  static List<RelationshipTypeEffectCondition> copyRuleConditions(Iterator<?> rules) {
    List<RelationshipTypeEffectCondition> out = new ArrayList<>();
    if (rules == null) {
      return out;
    }
    while (rules.hasNext()) {
      Object o = rules.next();
      if (!(o instanceof PSRule rule) || rule.isExtensionSetRule()) {
        continue;
      }
      for (Iterator<?> condIt = rule.getConditionalRules(); condIt.hasNext(); ) {
        Object c = condIt.next();
        if (c instanceof PSConditional conditional) {
          RelationshipTypeEffectCondition dto = new RelationshipTypeEffectCondition();
          dto.setVariable(replacementText(conditional.getVariable()));
          dto.setOperator(conditional.getOperator());
          dto.setValue(replacementText(conditional.getValue()));
          dto.setBooleanOperator(conditional.getBoolean());
          out.add(dto);
        }
      }
    }
    return out;
  }

  static List<String> copyExecutionContexts(PSConditionalEffect ce) {
    List<String> out = new ArrayList<>();
    if (ce == null || ce.getExecutionContexts() == null) {
      return out;
    }
    for (Integer id : ce.getExecutionContexts()) {
      String name = PSConditionalEffect.getExecutionContextNameForValue(id, false);
      if (StringUtils.isNotBlank(name)) {
        out.add(name);
      }
    }
    return out;
  }

  private static String replacementText(IPSReplacementValue value) {
    if (value == null) {
      return null;
    }
    String text = value.getValueText();
    if (StringUtils.isNotBlank(text)) {
      return text;
    }
    String display = value.getValueDisplayText();
    return StringUtils.isNotBlank(display) ? display : null;
  }

  static PSCloneOverrideField toCloneOverrideField(RelationshipTypeCloneOverride row) {
    String fieldName = StringUtils.trimToNull(row.getFieldName());
    if (fieldName == null) {
      throw new IllegalArgumentException("cloneOverrides.fieldName is required");
    }
    if (fieldName.contains("..")
        || fieldName.indexOf('/') >= 0
        || fieldName.indexOf('\\') >= 0
        || fieldName.indexOf('\0') >= 0) {
      throw new IllegalArgumentException("cloneOverrides.fieldName is invalid");
    }
    String extRef = StringUtils.trimToNull(row.getExtensionRef());
    if (extRef == null) {
      throw new IllegalArgumentException("cloneOverrides.extensionRef is required");
    }
    PSExtensionRef ref;
    try {
      ref = new PSExtensionRef(extRef);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("cloneOverrides.extensionRef is invalid: " + extRef, e);
    }
    List<String> params =
        row.getExtensionParams() != null ? row.getExtensionParams() : List.of();
    return new PSCloneOverrideField(
        fieldName, new PSExtensionCall(ref, toExtensionParamValues(params)));
  }

  static List<RelationshipTypeCloneOverride> copyCloneOverrides(PSRelationshipConfig cfg) {
    List<RelationshipTypeCloneOverride> out = new ArrayList<>();
    if (cfg == null) {
      return out;
    }
    PSCloneOverrideFieldList list = cfg.getCloneOverrideFieldList();
    if (list == null) {
      return out;
    }
    for (Object o : list) {
      if (o instanceof PSCloneOverrideField field) {
        RelationshipTypeCloneOverride dto = copyCloneOverride(field);
        if (StringUtils.isNotBlank(dto.getFieldName())
            || StringUtils.isNotBlank(dto.getExtensionRef())) {
          out.add(dto);
        }
      }
    }
    return out;
  }

  static RelationshipTypeCloneOverride copyCloneOverride(PSCloneOverrideField field) {
    RelationshipTypeCloneOverride dto = new RelationshipTypeCloneOverride();
    dto.setFieldName(field.getName());
    if (field.getReplacementValue() instanceof PSExtensionCall call) {
      if (call.getExtensionRef() != null) {
        dto.setExtensionRef(call.getExtensionRef().toString());
      }
      dto.setExtensionParams(copyParamTexts(call.getParamValues()));
    }
    dto.setConditions(copyRuleConditions(field.getRules() != null ? field.getRules().iterator() : null));
    return dto;
  }

  /** Literal texts of extension param values (blank-safe), shared by UDF and effect params. */
  static List<String> copyParamTexts(PSExtensionParamValue[] values) {
    List<String> out = new ArrayList<>();
    if (values != null) {
      for (PSExtensionParamValue value : values) {
        if (value == null || value.getValue() == null) {
          out.add("");
        } else {
          out.add(StringUtils.defaultString(value.getValue().getValueText()));
        }
      }
    }
    return out;
  }

  private static void setBooleanSysProp(
      PSRelationshipConfig config, String propName, boolean value) {
    PSProperty prop = config.getSysProperty(propName);
    if (prop == null) {
      return;
    }
    if (prop.isLocked()) {
      return;
    }
    prop.setValue(Boolean.valueOf(value));
    // Keep the string map used by isCloningAllowed / getSystemProperty in sync.
    String str = value ? PSProperty.XML_BOOL_YES : PSProperty.XML_BOOL_NO;
    config.getSystemProperties().put(propName, str);
  }

  private void assertNameUnique(String name) {
    try {
      List<IPSCatalogSummary> existing = designWs.findRelationshipTypes(name, null);
      if (existing == null) {
        return;
      }
      for (IPSCatalogSummary summary : existing) {
        if (summary != null
            && name.equalsIgnoreCase(StringUtils.defaultString(summary.getName()))) {
          throw new WebApplicationException("Relationship type already exists: " + name, 409);
        }
      }
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSErrorException e) {
      throw new IllegalStateException("Failed to check relationship type existence", e);
    }
  }

  private static void rejectImmutableMutation(PSRelationshipConfig config) {
    if (config != null && config.isSystem()) {
      throw new WebApplicationException(IMMUTABLE_TYPE, 409);
    }
  }

  static String resolveCategoryCode(String categoryOrLabel) {
    if (StringUtils.isBlank(categoryOrLabel)) {
      return null;
    }
    String key = categoryOrLabel.trim();
    for (PSEntry entry : PSRelationshipConfig.CATEGORY_ENUM) {
      if (entry == null) {
        continue;
      }
      if (key.equalsIgnoreCase(entry.getValue())) {
        return entry.getValue();
      }
      if (entry.getLabel() != null
          && entry.getLabel().getText() != null
          && key.equalsIgnoreCase(entry.getLabel().getText())) {
        return entry.getValue();
      }
    }
    return null;
  }

  static String requireValidName(String name) {
    if (StringUtils.isBlank(name)) {
      throw new IllegalArgumentException("name is required");
    }
    String trimmed = name.trim();
    for (int i = 0; i < trimmed.length(); i++) {
      if (Character.isWhitespace(trimmed.charAt(i))) {
        throw new IllegalArgumentException("name cannot contain whitespace");
      }
    }
    if (trimmed.contains("*")) {
      throw new IllegalArgumentException("name must not contain wildcards");
    }
    if (!isSafeRelationshipTypeKey(trimmed)) {
      throw new IllegalArgumentException("name is invalid");
    }
    return trimmed;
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

  private static void requireSessionUserForDesignWrite() {
    if (StringUtils.isBlank(currentSession()) || StringUtils.isBlank(currentUser())) {
      throw new WebApplicationException(
          "Request session/user required for relationship type design session",
          Response.Status.FORBIDDEN);
    }
  }

  private static String currentSession() {
    Object session = PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_JSESSIONID);
    return session != null ? session.toString() : null;
  }

  private static String currentUser() {
    Object user = PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_USER);
    return user != null ? user.toString() : null;
  }

  private static WebApplicationException lockConflict(String prefix) {
    return new WebApplicationException(
        prefix + "; design lock required or held by another user", 409);
  }

  private static RuntimeException mapPersistFailure(String name, Exception e, String prefix) {
    log.error("{} {}: {}", prefix, name, e.getMessage(), e);
    if (e instanceof PSErrorsException pe && isLockFailure(pe)) {
      return lockConflict(prefix);
    }
    return new IllegalStateException(prefix + ": " + e.getMessage(), e);
  }

  private static boolean isLockFailure(PSErrorsException e) {
    if (e == null || e.getErrors() == null) {
      return false;
    }
    for (Object err : e.getErrors().values()) {
      if (err == null) {
        continue;
      }
      String msg = err.toString().toLowerCase(Locale.ROOT);
      if (msg.contains("lock") || err instanceof PSLockErrorException) {
        return true;
      }
    }
    return false;
  }

  private static boolean isAlreadyExistsFailure(Throwable e) {
    Throwable cur = e;
    while (cur != null) {
      String msg = StringUtils.defaultString(cur.getMessage()).toLowerCase(Locale.ROOT);
      if (msg.contains("must be unique") || msg.contains("already exists")) {
        return true;
      }
      cur = cur.getCause();
    }
    return false;
  }

  private static String formatErrors(PSErrorsException e) {
    if (e == null || e.getErrors() == null || e.getErrors().isEmpty()) {
      return e != null ? StringUtils.defaultString(e.getMessage()) : "";
    }
    StringBuilder sb = new StringBuilder();
    for (Object err : e.getErrors().values()) {
      if (err == null) {
        continue;
      }
      if (sb.length() > 0) {
        sb.append("; ");
      }
      sb.append(err);
    }
    return sb.toString();
  }

  private RelationshipType copyConfig(PSRelationshipConfig cfg, boolean includeDesignGaps) {
    RelationshipType ret = new RelationshipType();
    ret.setName(cfg.getName());
    ret.setLabel(cfg.getLabel());
    ret.setDescription(cfg.getDescription());
    ret.setType(cfg.getType());
    ret.setCategory(cfg.getCategory());
    ret.setCategoryLabel(categoryLabel(cfg.getCategory()));
    ret.setSystemType(cfg.isSystem());
    ret.setUserType(cfg.isUser());
    ret.setAllowCloning(cfg.isCloningAllowed());
    ret.setUseOwnerRevision(cfg.useOwnerRevision());
    ret.setUseDependentRevision(cfg.useDependentRevision());
    if (cfg.isAssinedId()) {
      ret.setGuid(copyGuid(cfg.getGUID()));
    }

    List<RelationshipTypeEffect> effects = new ArrayList<>();
    Iterator<?> effectIt = cfg.getEffects();
    while (effectIt.hasNext()) {
      Object o = effectIt.next();
      if (o instanceof PSConditionalEffect ce) {
        effects.add(copyEffect(ce));
      }
    }
    ret.setEffects(effects);

    ret.setSystemProperties(mapToProps(cfg.getSystemProperties()));
    ret.setUserProperties(mapToProps(cfg.getUserProperties()));
    ret.setCloneOverrides(copyCloneOverrides(cfg));
    ret.setDesignGaps(includeDesignGaps ? new ArrayList<>(DESIGN_GAPS) : null);
    return ret;
  }

  /** Attach catalog designGaps to a list projection for the detail response. */
  static RelationshipType withDesignGaps(RelationshipType listRow) {
    if (listRow == null) {
      return null;
    }
    listRow.setDesignGaps(new ArrayList<>(DESIGN_GAPS));
    return listRow;
  }

  private RelationshipTypeEffect copyEffect(PSConditionalEffect ce) {
    RelationshipTypeEffect e = new RelationshipTypeEffect();
    e.setActivationEndPoint(ce.getActivationEndPoint());
    PSExtensionCall call = ce.getEffect();
    if (call != null) {
      e.setName(call.getName());
      if (call.getExtensionRef() != null) {
        e.setExtensionRef(call.getExtensionRef().toString());
      }
      e.setFunctionParams(copyParamTexts(call.getParamValues()));
    }
    e.setConditions(copyConditions(ce));
    e.setExecutionContexts(copyExecutionContexts(ce));
    return e;
  }

  private static List<RelationshipTypeProperty> mapToProps(Map<String, String> map) {
    List<RelationshipTypeProperty> out = new ArrayList<>();
    if (map == null) {
      return out;
    }
    for (Map.Entry<String, String> entry : map.entrySet()) {
      out.add(new RelationshipTypeProperty(entry.getKey(), entry.getValue()));
    }
    return out;
  }

  private static String categoryLabel(String category) {
    if (category == null || category.isBlank()) {
      return null;
    }
    for (PSEntry entry : PSRelationshipConfig.CATEGORY_ENUM) {
      if (entry != null && category.equals(entry.getValue())) {
        if (entry.getLabel() != null && entry.getLabel().getText() != null) {
          return entry.getLabel().getText();
        }
      }
    }
    return category;
  }

  private Guid copyGuid(IPSGuid guid) {
    Guid g = new Guid();
    g.setHostId(guid.getHostId());
    g.setLongValue(guid.longValue());
    g.setStringValue(guid.toString());
    g.setType(guid.getType());
    g.setUuid(guid.getUUID());
    g.setUntypedString(guid.toStringUntyped());
    return g;
  }

  /**
   * Single path component / guid token only — reject traversal and separators ({@code
   * java/path-injection}).
   */
  static boolean isSafeRelationshipTypeKey(String key) {
    if (key == null || key.isBlank()) {
      return false;
    }
    return !key.contains("..")
        && key.indexOf('/') < 0
        && key.indexOf('\\') < 0
        && key.indexOf('\0') < 0;
  }
}
