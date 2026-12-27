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

import com.intsof.percussioncms.auditlog.codes.ScimAuditErrorCodes;
import com.percussion.role.data.PSRole;
import com.percussion.rest.scim.IScimProvisioningAdaptor;
import com.percussion.rest.scim.ScimDiscovery;
import com.percussion.rest.scim.ScimEmail;
import com.percussion.rest.scim.ScimEtag;
import com.percussion.rest.scim.ScimException;
import com.percussion.rest.scim.ScimGroup;
import com.percussion.rest.scim.ScimGroupListResponse;
import com.percussion.rest.scim.ScimGroupRef;
import com.percussion.rest.scim.ScimMeta;
import com.percussion.rest.scim.ScimPatchOp;
import com.percussion.rest.scim.ScimPreconditions;
import com.percussion.rest.scim.ScimUser;
import com.percussion.rest.scim.ScimUserListResponse;
import com.percussion.role.service.impl.PSRoleService;
import com.percussion.security.PSThreadRequestUtils;
import com.percussion.server.PSServer;
import com.percussion.services.audit.PSSystemAuditLogger;
import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.PSAuthServiceLocator;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.share.data.PSStringWrapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSUser;
import com.percussion.user.data.PSUserProviderType;
import com.percussion.user.service.IPSUserService;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;

/**
 * SCIM 2.0 provisioning adaptor (#9124, parent #8977), backed by the CMS user/role services. A
 * SCIM user id is the CMS user name; a SCIM group is a CMS role (id/displayName = role name,
 * members = role user names). Authentication is the Admin-issued bearer token (SHA-256 hashed at
 * rest in {@link ScimConfigStore}, constant-time compared); disabled or unconfigured provisioning
 * rejects every request with SCIM 401.
 *
 * <p>Deactivation ({@code active=false} on create/replace/patch) and deletion bump the target
 * user's {@code SESSION_VERSION} via {@link IPSAuthSecurityDao#incrementSessionVersion(String)},
 * which invalidates live CMS sessions on their next request. Because the CMS user has no disabled
 * flag, the SCIM deactivated state is persisted in {@link ScimDeactivationStore} so {@code GET},
 * list, and {@code active eq} filters report {@code active: false} until the IdP reactivates the
 * user ({@code active=true}, which clears the record). DELETE additionally deletes the CMS user.
 * Passwords are write-only: creates without a SCIM password get a generated random CMS password.
 *
 * <p>A failed session-version bump is <em>not</em> swallowed: it is logged at error level and
 * surfaces as a SCIM 500 (#9148), because reporting deprovisioning success while the user's live
 * CMS sessions survive is a security defect, not a best-effort nicety. Retrying is safe: DELETE
 * bumps before it deletes (so the user still exists to retry against), PUT/PATCH re-apply the
 * same desired state on retry, and a failed inactive create is rolled back (the just-created
 * user is deleted) so a POST retry can complete the requested inactive state instead of hitting
 * 409 uniqueness on an {@code active=true} ghost.
 */
@PSSiteManageBean
@Lazy
public class ScimProvisioningAdaptor implements IScimProvisioningAdaptor {

  private static final Logger log = LogManager.getLogger(ScimProvisioningAdaptor.class);

  private static final Pattern BEARER_RE = Pattern.compile("(?i)^Bearer\\s+(\\S+)\\s*$");

  private static final int GENERATED_PASSWORD_BYTES = 24;
  private static final int MAX_PAGE_COUNT = ScimDiscovery.MAX_RESULTS;

  /**
   * Striped monitors that make the If-Match version check and the following mutation atomic per
   * resource (#9194): concurrent SCIM writes to the same user or group serialize on one monitor,
   * so a stale writer re-reads the winner's new state and gets 412 instead of silently
   * overwriting it (lost-update prevention).
   */
  private static final Object[] MUTATION_MONITORS = new Object[64];

  static {
    for (int i = 0; i < MUTATION_MONITORS.length; i++) {
      MUTATION_MONITORS[i] = new Object();
    }
  }

  private final ScimConfigStore store;
  private final ScimDeactivationStore deactivations;
  private final ScimResourceMetadataStore metadata;
  private final Consumer<String> sessionVersionBumper;

  @Autowired private IPSUserService userService;
  @Autowired private PSRoleService roleService;

  public ScimProvisioningAdaptor() {
    this(
        ScimConfigStore.production(),
        ScimDeactivationStore.production(),
        ScimResourceMetadataStore.production(),
        null,
        null,
        null);
  }

  ScimProvisioningAdaptor(
      ScimConfigStore store, IPSUserService userService, PSRoleService roleService,
      Consumer<String> sessionVersionBumper) {
    this(
        store,
        ScimDeactivationStore.production(),
        ScimResourceMetadataStore.production(),
        userService,
        roleService,
        sessionVersionBumper);
  }

  ScimProvisioningAdaptor(
      Supplier<Path> registryFile, IPSUserService userService, PSRoleService roleService,
      Consumer<String> sessionVersionBumper) {
    this(
        new ScimConfigStore(registryFile),
        deactivationStoreFor(registryFile),
        metadataStoreFor(registryFile),
        userService,
        roleService,
        sessionVersionBumper);
  }

  private ScimProvisioningAdaptor(
      ScimConfigStore store, ScimDeactivationStore deactivations,
      ScimResourceMetadataStore metadata, IPSUserService userService, PSRoleService roleService,
      Consumer<String> sessionVersionBumper) {
    this.store = store != null ? store : ScimConfigStore.production();
    this.deactivations =
        deactivations != null ? deactivations : ScimDeactivationStore.production();
    this.metadata = metadata != null ? metadata : ScimResourceMetadataStore.production();
    this.userService = userService;
    this.roleService = roleService;
    this.sessionVersionBumper =
        sessionVersionBumper != null ? sessionVersionBumper : ScimProvisioningAdaptor::bumpSessionVersion;
  }

  /** Derive the deactivation registry beside the SCIM config file (same {@code rxconfig/Scim}). */
  private static ScimDeactivationStore deactivationStoreFor(Supplier<Path> registryFile) {
    return new ScimDeactivationStore(
        () -> {
          Path configFile = registryFile == null ? null : registryFile.get();
          return configFile == null
              ? null
              : configFile.resolveSibling(ScimDeactivationStore.REGISTRY_FILE_NAME);
        });
  }

  /** Derive the externalId/lastModified registry beside the SCIM config file. */
  private static ScimResourceMetadataStore metadataStoreFor(Supplier<Path> registryFile) {
    return new ScimResourceMetadataStore(
        () -> {
          Path configFile = registryFile == null ? null : registryFile.get();
          return configFile == null
              ? null
              : configFile.resolveSibling(ScimResourceMetadataStore.REGISTRY_FILE_NAME);
        });
  }

  // ---------------------------------------------------------------------------------------------
  // Authentication
  // ---------------------------------------------------------------------------------------------

  @Override
  public void authenticate(String authorizationHeader) {
    ScimConfigStore.Config config = store.load();
    if (!config.enabled() || config.tokenHashHex() == null || config.tokenHashHex().isBlank()) {
      throw ScimException.unauthenticated();
    }
    Matcher matcher =
        authorizationHeader == null ? null : BEARER_RE.matcher(authorizationHeader.trim());
    // Time-aware check (#9239): expired primary tokens and out-of-grace previous tokens fail
    // here with the same peer-consistent 401 as any other invalid bearer token. Comparison is
    // constant-time over SHA-256 hashes inside ScimConfigStore; the token is never logged.
    if (matcher == null
        || !matcher.matches()
        || !store.tokenMatches(matcher.group(1), java.time.Instant.now())) {
      throw ScimException.unauthenticated();
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Users
  // ---------------------------------------------------------------------------------------------

  @Override
  public ScimUserListResponse listUsers(String filter, int startIndex, int count) {
    return listUsers(filter, startIndex, count, null, null);
  }

  @Override
  public ScimUserListResponse listUsers(
      String filter, int startIndex, int count, String sortBy, String sortOrder) {
    List<ScimUser> all = new ArrayList<>();
    Set<String> deactivated = deactivations.deactivatedUserNames();
    ScimResourceMetadataStore.Snapshot metadataSnapshot = metadata.snapshot();
    for (String name : userNames()) {
      all.add(toScimUser(loadUser(name), deactivated, metadataSnapshot));
    }
    List<ScimUser> filtered = filterUsers(all, filter);
    List<ScimUser> sorted = sortUsers(filtered, sortBy, sortOrder);
    return page(sorted, startIndex, count, ScimUserListResponse::new, (r, items) -> r.setResources(items));
  }

  @Override
  public ScimUser getUser(String id) {
    return toScimUser(loadUser(id));
  }

  @Override
  public ScimUser createUser(ScimUser body) {
    if (body == null || StringUtils.isBlank(body.getUserName())) {
      throw ScimException.invalidValue("userName is required");
    }
    String userName = body.getUserName().trim();
    if (findCanonicalUserName(userName) != null) {
      throw ScimException.uniqueness("User already exists: " + userName);
    }
    List<String> roles = withDefaultRoleIfEmpty(resolveRoles(groupValues(body.getGroups())));
    PSUser cms = new PSUser();
    cms.setName(userName);
    cms.setPassword(
        StringUtils.isBlank(body.getPassword()) ? generatedPassword() : body.getPassword());
    cms.setEmail(primaryEmail(body));
    cms.setRoles(new ArrayList<>(roles));
    cms.setProviderType(PSUserProviderType.INTERNAL);
    try {
      runPrivileged(() -> userService.create(cms));
    } catch (PSDataServiceException e) {
      throw ScimException.invalidValue("Unable to create user: " + rootMessage(e));
    }
    PSUser created = loadUser(userName);
    if (Boolean.FALSE.equals(body.getActive())) {
      // Order matters (#9148 re-review): the user is already persisted, so record the
      // deactivation BEFORE the session bump and roll the creation back if either step
      // fails. A bare bump failure here would skip markDeactivated, leaving a SCIM-active
      // ghost (GET reports active=true) whose POST retry only returns 409 uniqueness.
      // Rolling back deletes the just-created user, so a POST retry can complete the
      // requested inactive create; if the rollback delete itself fails, the deactivation
      // record written first still leaves the user reporting active=false (see
      // rollbackFailedInactiveCreate).
      try {
        deactivations.markDeactivated(created.getName());
        bumpSessionVersionOrFail(created.getName());
      } catch (RuntimeException ex) {
        rollbackFailedInactiveCreate(created.getName(), ex);
        throw ex;
      }
    } else {
      clearDeactivationQuietly(created.getName());
    }
    recordUserMetadataQuietly(created.getName(), body.getExternalId());
    touchGroupMetadataQuietly(roles);
    auditScim(
        ScimAuditErrorCodes.USER_CREATED,
        created.getName(),
        "active="
            + !Boolean.FALSE.equals(body.getActive())
            + " roles="
            + roles
            + " externalIdPresent="
            + StringUtils.isNotBlank(body.getExternalId()));
    return toScimUser(created);
  }

  @Override
  public ScimUser replaceUser(String id, ScimUser body, String ifMatch) {
    synchronized (mutationMonitor("user", id)) {
      PSUser existing = loadUser(id);
      List<String> previousRoles =
          existing.getRoles() == null ? List.of() : new ArrayList<>(existing.getRoles());
      ScimPreconditions.checkIfMatch(ifMatch, ScimEtag.forUser(toScimUser(existing)));
      if (body != null
          && StringUtils.isNotBlank(body.getUserName())
          && !existing.getName().equalsIgnoreCase(body.getUserName().trim())) {
        throw ScimException.invalidValue("userName in body must match the path id");
      }
      ScimUser safeBody = body == null ? new ScimUser() : body;
      List<String> roles = withDefaultRoleIfEmpty(resolveRoles(groupValues(safeBody.getGroups())));
      PSUser updated = loadUser(existing.getName());
      updated.setEmail(primaryEmail(safeBody));
      updated.setRoles(new ArrayList<>(roles));
      try {
        runPrivileged(() -> userService.update(updated));
      } catch (PSDataServiceException e) {
        throw ScimException.invalidValue("Unable to update user: " + rootMessage(e));
      }
      applyPassword(existing.getName(), safeBody.getPassword());
      if (Boolean.FALSE.equals(safeBody.getActive())) {
        bumpSessionVersionOrFail(existing.getName());
        deactivations.markDeactivated(existing.getName());
      } else {
        deactivations.clearDeactivated(existing.getName());
      }
      recordUserMetadataQuietly(existing.getName(), safeBody.getExternalId());
      touchGroupMetadataQuietly(changedRoleNames(previousRoles, roles));
      auditScim(
          ScimAuditErrorCodes.USER_UPDATED,
          existing.getName(),
          "active="
              + !Boolean.FALSE.equals(safeBody.getActive())
              + " roles="
              + roles
              + " externalIdPresent="
              + StringUtils.isNotBlank(safeBody.getExternalId()));
      return toScimUser(loadUser(existing.getName()));
    }
  }

  @Override
  public ScimUser patchUser(String id, List<ScimPatchOp> ops, String ifMatch) {
    synchronized (mutationMonitor("user", id)) {
      PSUser existing = loadUser(id);
      ScimUser working = toScimUser(existing);
      ScimPreconditions.checkIfMatch(ifMatch, ScimEtag.forUser(working));
      if (ops == null || ops.isEmpty()) {
        throw ScimException.invalidValue("At least one PATCH operation is required");
      }
      String newPassword = null;
      for (ScimPatchOp op : ops) {
        PatchOperation patch = validatedPatchOperation(op);
        switch (patch.path()) {
          case "active" -> working.setActive(activeValue(op));
          case "displayName" -> working.setDisplayName(stringValue(op.getValue()));
          case "externalId" ->
              working.setExternalId(patch.kind().equals("remove") ? null : stringValue(op.getValue()));
          case "emails" ->
              working.setEmails(parseEmails(op.getValue(), patch.kind().equals("remove")));
          case "groups" -> applyUserGroupsPatch(working, patch.kind(), refValues(op.getValue()));
          case "password" -> {
            if (patch.kind().equals("remove")) {
              throw ScimException.invalidValue("password cannot be removed via PATCH");
            }
            newPassword = stringValue(op.getValue());
          }
          default -> throw ScimException.invalidPath("Unsupported user PATCH path: " + patch.path());
        }
      }
      // replaceUser applies the working state (including the active=false session bump);
      // the PATCH password is applied afterwards so it is never echoed back. The If-Match
      // precondition was already enforced against the current state above; the monitor is
      // reentrant so the nested replaceUser call stays inside the same atomic section.
      ScimUser replaced = replaceUser(existing.getName(), working, null);
      if (newPassword != null) {
        applyPassword(existing.getName(), newPassword);
      }
      return replaced;
    }
  }

  @Override
  public void deleteUser(String id, String ifMatch) {
    synchronized (mutationMonitor("user", id)) {
      PSUser existing = loadUser(id);
      List<String> previousRoles =
          existing.getRoles() == null ? List.of() : new ArrayList<>(existing.getRoles());
      ScimPreconditions.checkIfMatch(ifMatch, ScimEtag.forUser(toScimUser(existing)));
      // Bump before deleting: if the bump fails the request surfaces a 500 and the
      // user still exists, so the IdP can retry the DELETE instead of the user
      // being gone while their sessions live on (#9148).
      bumpSessionVersionOrFail(existing.getName());
      try {
        runPrivileged(() -> userService.delete(existing.getName()));
      } catch (PSDataServiceException e) {
        throw new ScimException(500, null, "Unable to delete user: " + rootMessage(e));
      }
      clearDeactivationQuietly(existing.getName());
      removeUserMetadataQuietly(existing.getName());
      touchGroupMetadataQuietly(previousRoles);
      auditScim(
          ScimAuditErrorCodes.USER_DELETED,
          existing.getName(),
          "previousRoles=" + previousRoles);
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Groups
  // ---------------------------------------------------------------------------------------------

  @Override
  public ScimGroupListResponse listGroups(String filter, int startIndex, int count) {
    return listGroups(filter, startIndex, count, null, null);
  }

  @Override
  public ScimGroupListResponse listGroups(
      String filter, int startIndex, int count, String sortBy, String sortOrder) {
    List<ScimGroup> all = new ArrayList<>();
    ScimResourceMetadataStore.Snapshot metadataSnapshot = metadata.snapshot();
    for (String role : roleNames()) {
      all.add(toScimGroup(role, metadataSnapshot));
    }
    List<ScimGroup> filtered = filterGroups(all, filter);
    List<ScimGroup> sorted = sortGroups(filtered, sortBy, sortOrder);
    return page(sorted, startIndex, count, ScimGroupListResponse::new, (r, items) -> r.setResources(items));
  }

  @Override
  public ScimGroup getGroup(String id) {
    return toScimGroup(canonicalRole(id));
  }

  @Override
  public ScimGroup createGroup(ScimGroup body) {
    if (body == null || StringUtils.isBlank(body.getDisplayName())) {
      throw ScimException.invalidValue("displayName is required");
    }
    String name = body.getDisplayName().trim();
    if (findCanonicalRole(name) != null) {
      throw ScimException.uniqueness("Group already exists: " + name);
    }
    requireRoleService();
    PSRole role = new PSRole();
    role.setName(name);
    try {
      runPrivileged(() -> roleService.create(role));
    } catch (PSDataServiceException e) {
      throw ScimException.invalidValue("Unable to create group: " + rootMessage(e));
    }
    List<String> members = memberValues(body.getMembers());
    syncMembers(name, members);
    recordGroupMetadataQuietly(name, body.getExternalId());
    auditScim(
        ScimAuditErrorCodes.GROUP_CREATED, name, "members=" + members.size());
    return toScimGroup(name);
  }

  @Override
  public ScimGroup replaceGroup(String id, ScimGroup body, String ifMatch) {
    synchronized (mutationMonitor("group", id)) {
      String role = canonicalRole(id);
      ScimPreconditions.checkIfMatch(ifMatch, ScimEtag.forGroup(toScimGroup(role)));
      if (body != null
          && StringUtils.isNotBlank(body.getDisplayName())
          && !role.equalsIgnoreCase(body.getDisplayName().trim())) {
        throw ScimException.invalidValue("displayName in body must match the path id (roles cannot be renamed)");
      }
      List<String> members = body == null ? List.of() : memberValues(body.getMembers());
      syncMembers(role, members);
      recordGroupMetadataQuietly(role, body == null ? null : body.getExternalId());
      auditScim(
          ScimAuditErrorCodes.GROUP_UPDATED, role, "members=" + members.size());
      return toScimGroup(role);
    }
  }

  @Override
  public ScimGroup patchGroup(String id, List<ScimPatchOp> ops, String ifMatch) {
    synchronized (mutationMonitor("group", id)) {
      String role = canonicalRole(id);
      ScimGroup current = toScimGroup(role);
      ScimPreconditions.checkIfMatch(ifMatch, ScimEtag.forGroup(current));
      if (ops == null || ops.isEmpty()) {
        throw ScimException.invalidValue("At least one PATCH operation is required");
      }
      Set<String> members = new LinkedHashSet<>(memberValues(current.getMembers()));
      String externalId = current.getExternalId();
      for (ScimPatchOp op : ops) {
        PatchOperation patch = validatedPatchOperation(op);
        switch (patch.path()) {
          case "members" -> {
            List<String> values = refValues(op.getValue());
            if (patch.kind().equals("replace")) {
              members = new LinkedHashSet<>(values);
            } else if (patch.kind().equals("add")) {
              members.addAll(values);
            } else {
              members.removeIf(m -> containsIgnoreCase(values, m));
            }
          }
          case "displayName" -> {
            String value = stringValue(op.getValue());
            if (value != null && !role.equalsIgnoreCase(value.trim())) {
              throw ScimException.invalidValue("displayName cannot be changed (roles cannot be renamed)");
            }
          }
          case "externalId" ->
              externalId = patch.kind().equals("remove") ? null : stringValue(op.getValue());
          default -> throw ScimException.invalidPath("Unsupported group PATCH path: " + patch.path());
        }
      }
      syncMembers(role, new ArrayList<>(members));
      recordGroupMetadataQuietly(role, externalId);
      auditScim(
          ScimAuditErrorCodes.GROUP_UPDATED, role, "members=" + members.size());
      return toScimGroup(role);
    }
  }

  @Override
  public void deleteGroup(String id, String ifMatch) {
    synchronized (mutationMonitor("group", id)) {
      String role = canonicalRole(id);
      ScimGroup current = toScimGroup(role);
      ScimPreconditions.checkIfMatch(ifMatch, ScimEtag.forGroup(current));
      if (PSRoleService.SYSTEM_ROLES.contains(role)) {
        throw ScimException.invalidValue("System groups cannot be deleted: " + role);
      }
      requireRoleService();
      try {
        runPrivileged(() -> roleService.delete(new PSStringWrapper(role)));
      } catch (PSDataServiceException e) {
        throw new ScimException(409, "uniqueness", "Unable to delete group: " + rootMessage(e));
      }
      touchUserMetadataQuietly(memberValues(current.getMembers()));
      removeGroupMetadataQuietly(role);
      auditScim(
          ScimAuditErrorCodes.GROUP_DELETED,
          role,
          "members=" + memberValues(current.getMembers()).size());
    }
  }

  /** Integration actor recorded for bearer-authenticated SCIM provisioning mutations (#9238). */
  private static final String SCIM_ACTOR = "scim";

  /**
   * Emits a structured SCIM provisioning audit event (#9238) attributed to the {@code scim}
   * integration identity; {@code detail} must stay redacted (no tokens/passwords). Failures are
   * swallowed (debug-logged) so audit problems never fail the provisioning mutation.
   */
  private static void auditScim(ScimAuditErrorCodes code, String target, String detail) {
    try {
      PSSystemAuditLogger.scimEvent(code, SCIM_ACTOR, target, detail);
    } catch (RuntimeException e) {
      log.debug("SCIM audit emission skipped for {}: {}", code, e.getMessage());
    }
  }

  // ---------------------------------------------------------------------------------------------
  // PATCH helpers
  // ---------------------------------------------------------------------------------------------

  /** Validated (kind, path) pair for one PATCH operation. */
  private record PatchOperation(String kind, String path) {}

  private static PatchOperation validatedPatchOperation(ScimPatchOp op) {
    String kind =
        op == null || op.getOp() == null ? "" : op.getOp().trim().toLowerCase(Locale.ROOT);
    String path = op == null || op.getPath() == null ? "" : op.getPath().trim();
    if (!kind.equals("add") && !kind.equals("replace") && !kind.equals("remove")) {
      throw ScimException.invalidValue(
          "Unsupported PATCH op: " + (op == null ? null : op.getOp()));
    }
    return new PatchOperation(kind, path);
  }

  private static Boolean activeValue(ScimPatchOp op) {
    if (!(op.getValue() instanceof Boolean active)) {
      throw ScimException.invalidValue("active value must be a boolean");
    }
    return active;
  }

  private static void applyUserGroupsPatch(ScimUser working, String kind, List<String> values) {
    if (kind.equals("remove")) {
      List<ScimGroupRef> kept = new ArrayList<>();
      for (ScimGroupRef ref : working.getGroups()) {
        if (!containsIgnoreCase(values, ref.getValue())) {
          kept.add(ref);
        }
      }
      working.setGroups(kept);
    } else if (kind.equals("add")) {
      // SCIM add merges into the existing memberships (RFC 7644 section 3.5.2);
      // replacing here would silently drop roles the IdP did not mention.
      List<ScimGroupRef> merged = new ArrayList<>(working.getGroups());
      for (String value : values) {
        if (merged.stream().noneMatch(r -> r.getValue().equalsIgnoreCase(value))) {
          merged.add(new ScimGroupRef(value));
        }
      }
      working.setGroups(merged);
    } else {
      working.setGroups(values.stream().map(ScimGroupRef::new).toList());
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Mapping helpers
  // ---------------------------------------------------------------------------------------------

  private ScimUser toScimUser(PSUser user) {
    return toScimUser(user, deactivations.deactivatedUserNames(), metadata.snapshot());
  }

  private ScimUser toScimUser(
      PSUser user,
      Set<String> deactivatedUserNames,
      ScimResourceMetadataStore.Snapshot metadataSnapshot) {
    ScimUser out = new ScimUser();
    out.setId(user.getName());
    out.setUserName(user.getName());
    out.setDisplayName(user.getName());
    out.setActive(
        !deactivatedUserNames.contains(ScimDeactivationStore.normalizeName(user.getName())));
    ScimResourceMetadataStore.Entry entry =
        metadataSnapshot == null ? null : metadataSnapshot.user(user.getName());
    if (entry != null) {
      out.setExternalId(entry.externalId());
      if (entry.lastModified() != null) {
        ScimMeta meta = new ScimMeta("User", null);
        meta.setLastModified(entry.lastModified().toString());
        out.setMeta(meta);
      }
    }
    if (StringUtils.isNotBlank(user.getEmail())) {
      out.setEmails(List.of(new ScimEmail(user.getEmail(), "work", Boolean.TRUE)));
    }
    List<ScimGroupRef> groups = new ArrayList<>();
    if (user.getRoles() != null) {
      for (String role : user.getRoles()) {
        if (groups.stream().noneMatch(g -> g.getValue().equalsIgnoreCase(role))) {
          groups.add(new ScimGroupRef(role));
        }
      }
    }
    out.setGroups(groups);
    return out;
  }

  private ScimGroup toScimGroup(String roleName) {
    return toScimGroup(roleName, metadata.snapshot());
  }

  private ScimGroup toScimGroup(
      String roleName, ScimResourceMetadataStore.Snapshot metadataSnapshot) {
    ScimGroup out = new ScimGroup();
    out.setId(roleName);
    out.setDisplayName(roleName);
    ScimResourceMetadataStore.Entry entry =
        metadataSnapshot == null ? null : metadataSnapshot.group(roleName);
    if (entry != null) {
      out.setExternalId(entry.externalId());
      if (entry.lastModified() != null) {
        ScimMeta meta = new ScimMeta("Group", null);
        meta.setLastModified(entry.lastModified().toString());
        out.setMeta(meta);
      }
    }
    List<ScimGroupRef> members = new ArrayList<>();
    try {
      for (String member : userService.getUsersByRole(roleName).getUsers()) {
        members.add(new ScimGroupRef(member));
      }
    } catch (PSDataServiceException e) {
      log.debug("Unable to list members of SCIM group {}: {}", roleName, e.getMessage());
    }
    out.setMembers(members);
    return out;
  }

  private PSUser loadUser(String id) {
    String canonical = findCanonicalUserName(id);
    if (canonical == null) {
      throw ScimException.notFound("User not found: " + id);
    }
    try {
      return userService.find(canonical);
    } catch (PSDataServiceException e) {
      throw ScimException.notFound("User not found: " + id);
    }
  }

  private String canonicalRole(String id) {
    String canonical = findCanonicalRole(id);
    if (canonical == null) {
      throw ScimException.notFound("Group not found: " + id);
    }
    return canonical;
  }

  private String findCanonicalUserName(String id) {
    if (id == null || id.isBlank()) {
      return null;
    }
    String wanted = id.trim();
    for (String name : userNames()) {
      if (name != null && name.equalsIgnoreCase(wanted)) {
        return name;
      }
    }
    return null;
  }

  private String findCanonicalRole(String id) {
    if (id == null || id.isBlank()) {
      return null;
    }
    String wanted = id.trim();
    for (String role : roleNames()) {
      if (role != null && role.equalsIgnoreCase(wanted)) {
        return role;
      }
    }
    return null;
  }

  private List<String> userNames() {
    try {
      var list = userService.getUsers();
      return list == null || list.getUsers() == null ? List.of() : new ArrayList<>(list.getUsers());
    } catch (PSDataServiceException e) {
      throw new ScimException(500, null, "Unable to list users: " + rootMessage(e));
    }
  }

  private List<String> roleNames() {
    try {
      var list = userService.getRoles();
      return list == null || list.getRoles() == null ? List.of() : new ArrayList<>(list.getRoles());
    } catch (PSDataServiceException e) {
      throw new ScimException(500, null, "Unable to list roles: " + rootMessage(e));
    }
  }

  /**
   * CMS users must belong to at least one role ({@code @NotEmpty} on {@code PSUser.roles}), while
   * SCIM users may legitimately have no groups. Group-less provisioning falls back to the {@code
   * Default} role when the install defines one (fresh installs may not); otherwise the
   * alphabetically first non-Admin, non-system role is used so creation satisfies the invariant
   * without ever granting Admin. IdPs can correct membership immediately via group sync.
   */
  private List<String> withDefaultRoleIfEmpty(List<String> roles) {
    if (!roles.isEmpty()) {
      return roles;
    }
    String defaultRole = findCanonicalRole("Default");
    if (defaultRole != null) {
      return List.of(defaultRole);
    }
    List<String> candidates = new ArrayList<>();
    for (String role : roleNames()) {
      if (role != null && !role.equalsIgnoreCase("Admin") && !PSRoleService.SYSTEM_ROLES.contains(role)) {
        candidates.add(role);
      }
    }
    if (candidates.isEmpty()) {
      throw ScimException.invalidValue("At least one group (CMS role) is required");
    }
    candidates.sort(String.CASE_INSENSITIVE_ORDER);
    return List.of(candidates.get(0));
  }

  private List<String> resolveRoles(List<String> requested) {
    List<String> roles = new ArrayList<>();
    for (String value : requested) {
      String canonical = findCanonicalRole(value);
      if (canonical == null) {
        throw ScimException.invalidValue("Unknown group (CMS role): " + value);
      }
      if (!roles.contains(canonical)) {
        roles.add(canonical);
      }
    }
    return roles;
  }

  private void syncMembers(String role, List<String> desiredUsers) {
    Set<String> desired = new LinkedHashSet<>();
    for (String value : desiredUsers) {
      String canonical = findCanonicalUserName(value);
      if (canonical == null) {
        throw ScimException.invalidValue("Unknown member user: " + value);
      }
      desired.add(canonical);
    }
    Set<String> current = new LinkedHashSet<>();
    try {
      current.addAll(userService.getUsersByRole(role).getUsers());
    } catch (PSDataServiceException e) {
      throw new ScimException(500, null, "Unable to read group members: " + rootMessage(e));
    }
    Set<String> affectedUsers = new LinkedHashSet<>();
    Set<String> affectedGroups = new LinkedHashSet<>();
    for (String userName : desired) {
      if (!containsIgnoreCase(current, userName)) {
        affectedUsers.add(userName);
        affectedGroups.addAll(addRoleToUser(userName, role));
      }
    }
    for (String userName : current) {
      if (!containsIgnoreCase(desired, userName)) {
        affectedUsers.add(userName);
        affectedGroups.addAll(removeRoleFromUser(userName, role));
      }
    }
    touchUserMetadataQuietly(affectedUsers);
    touchGroupMetadataQuietly(affectedGroups);
  }

  private Set<String> addRoleToUser(String userName, String role) {
    PSUser user = loadUser(userName);
    List<String> previous =
        user.getRoles() == null ? List.of() : new ArrayList<>(user.getRoles());
    List<String> roles = new ArrayList<>(previous);
    if (!containsIgnoreCase(roles, role)) {
      roles.add(role);
    }
    user.setRoles(roles);
    updateUser(user);
    return changedRoleNames(previous, roles);
  }

  private Set<String> removeRoleFromUser(String userName, String role) {
    PSUser user = loadUser(userName);
    List<String> previous =
        user.getRoles() == null ? List.of() : new ArrayList<>(user.getRoles());
    List<String> roles = new ArrayList<>(previous);
    roles.removeIf(r -> r != null && r.equalsIgnoreCase(role));
    // @NotEmpty on PSUser.roles: group-sync removal of the last role must fall
    // back to the default role, exactly like createUser/replaceUser.
    List<String> next = new ArrayList<>(withDefaultRoleIfEmpty(roles));
    user.setRoles(next);
    updateUser(user);
    return changedRoleNames(previous, next);
  }

  /** Case-insensitive symmetric difference of two role-name lists (added + removed groups). */
  private static Set<String> changedRoleNames(List<String> previous, List<String> current) {
    List<String> before = previous == null ? List.of() : previous;
    List<String> after = current == null ? List.of() : current;
    Set<String> changed = new LinkedHashSet<>();
    for (String role : before) {
      if (role != null && !containsIgnoreCase(after, role)) {
        changed.add(role);
      }
    }
    for (String role : after) {
      if (role != null && !containsIgnoreCase(before, role)) {
        changed.add(role);
      }
    }
    return changed;
  }

  private void updateUser(PSUser user) {
    try {
      runPrivileged(() -> userService.update(user));
    } catch (PSDataServiceException e) {
      throw new ScimException(500, null, "Unable to update user membership: " + rootMessage(e));
    }
  }

  private void applyPassword(String userName, String password) {
    if (StringUtils.isBlank(password)) {
      return;
    }
    PSUser change = new PSUser();
    change.setName(userName);
    change.setPassword(password);
    try {
      runPrivileged(() -> userService.changePassword(change));
    } catch (PSDataServiceException e) {
      throw ScimException.invalidValue("Unable to set password: " + rootMessage(e));
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Filter / pagination
  // ---------------------------------------------------------------------------------------------

  private List<ScimUser> filterUsers(List<ScimUser> users, String filter) {
    if (StringUtils.isBlank(filter)) {
      return users;
    }
    ScimFilter parsed = ScimFilter.parse(filter, ScimProvisioningAdaptor::userFilterKind);
    List<ScimUser> out = new ArrayList<>();
    for (ScimUser user : users) {
      if (parsed.matches(userFilterValues(user))) {
        out.add(user);
      }
    }
    return out;
  }

  private List<ScimGroup> filterGroups(List<ScimGroup> groups, String filter) {
    if (StringUtils.isBlank(filter)) {
      return groups;
    }
    ScimFilter parsed = ScimFilter.parse(filter, ScimProvisioningAdaptor::groupFilterKind);
    List<ScimGroup> out = new ArrayList<>();
    for (ScimGroup group : groups) {
      if (parsed.matches(groupFilterValues(group))) {
        out.add(group);
      }
    }
    return out;
  }

  private static ScimFilter.Kind userFilterKind(String attribute) {
    return switch (attribute) {
      case "username", "id", "displayname", "externalid", "emails.value" ->
          ScimFilter.Kind.STRING;
      case "active" -> ScimFilter.Kind.BOOLEAN;
      case "meta.lastmodified" -> ScimFilter.Kind.TIMESTAMP;
      default -> null;
    };
  }

  private static ScimFilter.Kind groupFilterKind(String attribute) {
    return switch (attribute) {
      case "id", "displayname", "externalid" -> ScimFilter.Kind.STRING;
      case "meta.lastmodified" -> ScimFilter.Kind.TIMESTAMP;
      default -> null;
    };
  }

  private static Map<String, Object> userFilterValues(ScimUser user) {
    Map<String, Object> values = new HashMap<>();
    values.put("username", user.getUserName());
    values.put("id", user.getId());
    values.put("displayname", user.getDisplayName());
    values.put("externalid", user.getExternalId());
    values.put("emails.value", primaryEmail(user));
    values.put("active", Boolean.valueOf(Boolean.TRUE.equals(user.getActive())));
    values.put(
        "meta.lastmodified", user.getMeta() == null ? null : user.getMeta().getLastModified());
    return values;
  }

  private static Map<String, Object> groupFilterValues(ScimGroup group) {
    Map<String, Object> values = new HashMap<>();
    values.put("id", group.getId());
    values.put("displayname", group.getDisplayName());
    values.put("externalid", group.getExternalId());
    values.put(
        "meta.lastmodified", group.getMeta() == null ? null : group.getMeta().getLastModified());
    return values;
  }

  // ---------------------------------------------------------------------------------------------
  // Sorting (RFC 7644 section 3.4.2, #9242)
  // ---------------------------------------------------------------------------------------------

  private static final List<String> USER_SORT_ATTRIBUTES =
      List.of("userName", "id", "displayName", "externalId", "emails.value", "active", "meta.lastModified");
  private static final List<String> GROUP_SORT_ATTRIBUTES =
      List.of("id", "displayName", "externalId", "meta.lastModified");

  private List<ScimUser> sortUsers(List<ScimUser> users, String sortBy, String sortOrder) {
    String attribute = normalizedSortAttribute(sortBy, USER_SORT_ATTRIBUTES, "User");
    boolean descending = sortDescending(sortOrder);
    if (attribute == null) {
      return new ArrayList<>(users);
    }
    List<ScimUser> sorted = new ArrayList<>(users);
    Comparator<ScimUser> comparator = userSortComparator(attribute);
    sorted.sort(descending ? comparator.reversed() : comparator);
    return sorted;
  }

  private List<ScimGroup> sortGroups(List<ScimGroup> groups, String sortBy, String sortOrder) {
    String attribute = normalizedSortAttribute(sortBy, GROUP_SORT_ATTRIBUTES, "Group");
    boolean descending = sortDescending(sortOrder);
    if (attribute == null) {
      return new ArrayList<>(groups);
    }
    List<ScimGroup> sorted = new ArrayList<>(groups);
    Comparator<ScimGroup> comparator = groupSortComparator(attribute);
    sorted.sort(descending ? comparator.reversed() : comparator);
    return sorted;
  }

  /**
   * Validates {@code sortBy} against the allowlist and returns its normalized (lowercase,
   * schema-prefix-stripped) attribute name, or {@code null} when no sorting was requested.
   * Attribute names compare case-insensitively, matching the filter grammar.
   */
  private static String normalizedSortAttribute(
      String sortBy, List<String> allowedAttributes, String resourceLabel) {
    if (StringUtils.isBlank(sortBy)) {
      return null;
    }
    String normalized = sortBy.trim().toLowerCase(Locale.ROOT);
    int separator = normalized.lastIndexOf(':');
    if (separator >= 0 && separator + 1 < normalized.length()) {
      normalized = normalized.substring(separator + 1);
    }
    for (String allowed : allowedAttributes) {
      if (allowed.toLowerCase(Locale.ROOT).equals(normalized)) {
        return normalized;
      }
    }
    throw ScimException.invalidValue(
        "Unsupported sortBy attribute for "
            + resourceLabel
            + ": "
            + sortBy.trim()
            + " (supported: "
            + String.join(", ", allowedAttributes)
            + ")");
  }

  /** Validates {@code sortOrder}: blank means ascending; anything but ascending/descending fails. */
  private static boolean sortDescending(String sortOrder) {
    if (StringUtils.isBlank(sortOrder)) {
      return false;
    }
    String normalized = sortOrder.trim().toLowerCase(Locale.ROOT);
    if (normalized.equals("ascending")) {
      return false;
    }
    if (normalized.equals("descending")) {
      return true;
    }
    throw ScimException.invalidValue(
        "sortOrder must be ascending or descending: " + sortOrder.trim());
  }

  private static Comparator<ScimUser> userSortComparator(String attribute) {
    Comparator<ScimUser> primary =
        switch (attribute) {
          case "username" -> comparingString(ScimUser::getUserName);
          case "id" -> comparingString(ScimUser::getId);
          case "displayname" -> comparingString(ScimUser::getDisplayName);
          case "externalid" -> comparingString(ScimUser::getExternalId);
          case "emails.value" -> comparingString(user -> primaryEmail(user));
          case "active" ->
              Comparator.comparing(
                  ScimUser::getActive, Comparator.nullsLast(Comparator.naturalOrder()));
          case "meta.lastmodified" ->
              Comparator.comparing(
                  user -> lastModifiedInstant(user.getMeta()),
                  Comparator.nullsLast(Comparator.naturalOrder()));
          default ->
              throw ScimException.invalidValue("Unsupported sortBy attribute: " + attribute);
        };
    // Deterministic tie-breaking: id case-insensitively, then naturally (ascending order;
    // descending reverses the whole comparator including tie-breaks).
    return primary
        .thenComparing(comparingString(ScimUser::getId))
        .thenComparing(
            Comparator.comparing(ScimUser::getId, Comparator.nullsLast(Comparator.naturalOrder())));
  }

  private static Comparator<ScimGroup> groupSortComparator(String attribute) {
    Comparator<ScimGroup> primary =
        switch (attribute) {
          case "id" -> comparingString(ScimGroup::getId);
          case "displayname" -> comparingString(ScimGroup::getDisplayName);
          case "externalid" -> comparingString(ScimGroup::getExternalId);
          case "meta.lastmodified" ->
              Comparator.comparing(
                  group -> lastModifiedInstant(group.getMeta()),
                  Comparator.nullsLast(Comparator.naturalOrder()));
          default ->
              throw ScimException.invalidValue("Unsupported sortBy attribute: " + attribute);
        };
    return primary
        .thenComparing(comparingString(ScimGroup::getId))
        .thenComparing(
            Comparator.comparing(ScimGroup::getId, Comparator.nullsLast(Comparator.naturalOrder())));
  }

  private static <T> Comparator<T> comparingString(Function<T, String> extractor) {
    return Comparator.comparing(extractor, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER));
  }

  private static Instant lastModifiedInstant(ScimMeta meta) {
    if (meta == null || StringUtils.isBlank(meta.getLastModified())) {
      return null;
    }
    try {
      return Instant.parse(meta.getLastModified().trim());
    } catch (RuntimeException e) {
      return null;
    }
  }

  private <T, R extends com.percussion.rest.scim.ScimListResponse<T>> R page(
      List<T> all, int startIndex, int count, Supplier<R> factory,
      java.util.function.BiConsumer<R, List<T>> setter) {
    if (startIndex < 1) {
      throw ScimException.invalidValue("startIndex must be >= 1");
    }
    if (count < 0) {
      throw ScimException.invalidValue("count must be >= 0");
    }
    int effectiveCount = count == 0 ? all.size() : Math.min(count, MAX_PAGE_COUNT);
    int from = Math.min(startIndex - 1, all.size());
    int to = Math.min(from + effectiveCount, all.size());
    R response = factory.get();
    response.setTotalResults(all.size());
    response.setStartIndex(startIndex);
    List<T> items = new ArrayList<>(all.subList(from, to));
    response.setItemsPerPage(items.size());
    setter.accept(response, items);
    return response;
  }

  // ---------------------------------------------------------------------------------------------
  // PATCH value parsing (Jackson decodes values as Maps/Lists/scalars)
  // ---------------------------------------------------------------------------------------------

  private List<ScimEmail> parseEmails(Object value, boolean remove) {
    if (remove || value == null) {
      return List.of();
    }
    List<ScimEmail> out = new ArrayList<>();
    for (Object item : asList(value)) {
      if (item instanceof Map<?, ?> map) {
        Object v = map.get("value");
        if (v != null) {
          out.add(new ScimEmail(String.valueOf(v), stringValue(map.get("type")), Boolean.TRUE.equals(map.get("primary"))));
        }
      } else if (item != null) {
        out.add(new ScimEmail(String.valueOf(item), "work", Boolean.TRUE));
      }
    }
    return out;
  }

  private List<String> refValues(Object value) {
    List<String> out = new ArrayList<>();
    for (Object item : asList(value)) {
      if (item instanceof Map<?, ?> map) {
        Object v = map.get("value");
        if (v != null && StringUtils.isNotBlank(String.valueOf(v))) {
          out.add(String.valueOf(v).trim());
        }
      } else if (item != null && StringUtils.isNotBlank(String.valueOf(item))) {
        out.add(String.valueOf(item).trim());
      }
    }
    return out;
  }

  private static List<Object> asList(Object value) {
    if (value instanceof List<?> list) {
      return new ArrayList<>(list);
    }
    if (value == null) {
      return List.of();
    }
    return List.of(value);
  }

  private static String stringValue(Object value) {
    return value == null ? null : String.valueOf(value);
  }

  private static String primaryEmail(ScimUser user) {
    if (user == null || user.getEmails() == null) {
      return null;
    }
    ScimEmail primary = null;
    for (ScimEmail email : user.getEmails()) {
      if (email == null || StringUtils.isBlank(email.getValue())) {
        continue;
      }
      if (primary == null) {
        primary = email;
      }
      if (Boolean.TRUE.equals(email.getPrimary())) {
        return email.getValue().trim();
      }
    }
    return primary == null ? null : primary.getValue().trim();
  }

  private static List<String> groupValues(List<ScimGroupRef> groups) {
    List<String> out = new ArrayList<>();
    if (groups != null) {
      for (ScimGroupRef ref : groups) {
        if (ref != null && StringUtils.isNotBlank(ref.getValue())) {
          out.add(ref.getValue().trim());
        }
      }
    }
    return out;
  }

  private static List<String> memberValues(List<ScimGroupRef> members) {
    return groupValues(members);
  }

  private static boolean containsIgnoreCase(Iterable<String> values, String wanted) {
    for (String value : values) {
      if (value != null && value.equalsIgnoreCase(wanted)) {
        return true;
      }
    }
    return false;
  }

  private void requireRoleService() {
    if (roleService == null) {
      throw new ScimException(503, null, "Role service not configured");
    }
  }

  private static String generatedPassword() {
    byte[] raw = new byte[GENERATED_PASSWORD_BYTES];
    new SecureRandom().nextBytes(raw);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
  }

  /**
   * Striped monitor for one SCIM resource (#9194). User/group ids compare case-insensitively, so
   * the key is lower-cased; the same logical resource always maps to the same monitor and a
   * nested call (PATCH → replace) re-enters it.
   */
  private static Object mutationMonitor(String kind, String id) {
    String normalized = id == null ? "" : id.trim().toLowerCase(Locale.ROOT);
    int hash = Objects.hash(kind, normalized);
    return MUTATION_MONITORS[Math.floorMod(hash, MUTATION_MONITORS.length)];
  }

  private static String rootMessage(Throwable e) {
    Throwable cause = e;
    while (cause.getCause() != null) {
      cause = cause.getCause();
    }
    return cause.getMessage() != null ? cause.getMessage() : e.getMessage();
  }

  @FunctionalInterface
  private interface PrivilegedTask {
    void run() throws PSDataServiceException;
  }

  /**
   * Run a user/role write on the internal (rxserver) request context, restoring the caller's
   * request info afterwards. Role-configuration writes ACL-check for an authenticated
   * server-config editor ({@code PSBackEndRoleMgr.getRoleConfig ->
   * checkCanEditServerConfig}); SCIM bearer requests carry no CMS subject, so writes must run
   * internally — same pattern as {@code PsSsoRoleDirectory.runPrivileged} /
   * {@code PSAccountSecurityService.runPrivilegedRoleUpdate} (#9124).
   */
  private static void runPrivileged(PrivilegedTask task) throws PSDataServiceException {
    if (!PSServer.isInitialized()) {
      task.run();
      return;
    }
    boolean wasInited = PSRequestInfo.isInited();
    PSThreadRequestUtils.changeToInternalRequest(true);
    try {
      task.run();
    } finally {
      PSThreadRequestUtils.restoreOriginalRequest();
      if (!wasInited) {
        PSRequestInfo.resetRequestInfo();
      }
    }
  }

  /**
   * Best-effort deactivation-record cleanup (create with active=true, or DELETE): a stale entry is
   * harmless because {@code createUser} clears it on re-create, so a read-back-only registry
   * failure must not fail an already-applied user delete.
   */
  private void clearDeactivationQuietly(String userName) {
    try {
      deactivations.clearDeactivated(userName);
    } catch (IllegalStateException e) {
      log.warn("Unable to clear SCIM deactivation state for {}: {}", userName, e.getMessage());
    }
  }

  /**
   * Record a user's {@code externalId} and fresh {@code meta.lastModified} (#9195). Metadata is
   * non-security bookkeeping, so a sidecar failure is logged rather than turning an already-applied
   * SCIM write into a 500 (the resource remains manageable; only externalId/lastModified filters
   * and serialization would be missing the update).
   */
  private void recordUserMetadataQuietly(String userName, String externalId) {
    try {
      metadata.recordUser(userName, externalId, Instant.now());
    } catch (RuntimeException e) {
      log.warn("Unable to record SCIM metadata for user {}: {}", userName, e.getMessage());
    }
  }

  private void recordGroupMetadataQuietly(String roleName, String externalId) {
    try {
      metadata.recordGroup(roleName, externalId, Instant.now());
    } catch (RuntimeException e) {
      log.warn("Unable to record SCIM metadata for group {}: {}", roleName, e.getMessage());
    }
  }

  private void removeUserMetadataQuietly(String userName) {
    try {
      metadata.removeUser(userName);
    } catch (RuntimeException e) {
      log.warn("Unable to remove SCIM metadata for user {}: {}", userName, e.getMessage());
    }
  }

  private void removeGroupMetadataQuietly(String roleName) {
    try {
      metadata.removeGroup(roleName);
    } catch (RuntimeException e) {
      log.warn("Unable to remove SCIM metadata for group {}: {}", roleName, e.getMessage());
    }
  }

  /**
   * Refresh {@code meta.lastModified} on users whose serialized {@code groups} changed because of
   * a group-side membership mutation (#9195 re-review), preserving each user's externalId.
   */
  private void touchUserMetadataQuietly(Iterable<String> userNames) {
    try {
      metadata.touchUsers(userNames, Instant.now());
    } catch (RuntimeException e) {
      log.warn("Unable to refresh SCIM metadata timestamps for users: {}", e.getMessage());
    }
  }

  /**
   * Refresh {@code meta.lastModified} on groups whose serialized {@code members} changed because
   * of a user-side membership mutation (#9195 re-review), preserving each group's externalId.
   */
  private void touchGroupMetadataQuietly(Iterable<String> roleNames) {
    try {
      metadata.touchGroups(roleNames, Instant.now());
    } catch (RuntimeException e) {
      log.warn("Unable to refresh SCIM metadata timestamps for groups: {}", e.getMessage());
    }
  }

  /**
   * Compensating rollback for a failed inactive create (#9148): deletes the just-created user so
   * an IdP POST retry is not stranded by a 409 uniqueness error on a partially-committed user.
   * If the delete itself fails, the user is left in place but the deactivation record (written
   * before the bump, and re-attempted here in case that write was the failure) keeps {@code GET}
   * reporting {@code active=false} instead of an {@code active=true} ghost; both failures are
   * logged at error level and the original failure still propagates to the caller.
   */
  private void rollbackFailedInactiveCreate(String userName, RuntimeException failure) {
    try {
      runPrivileged(() -> userService.delete(userName));
    } catch (PSDataServiceException | RuntimeException rollbackFailure) {
      try {
        deactivations.markDeactivated(userName);
      } catch (RuntimeException markFailure) {
        rollbackFailure.addSuppressed(markFailure);
      }
      log.error(
          "Failed to roll back inactive SCIM create for {}; user left deactivated after: {}",
          userName,
          failure.getMessage(),
          rollbackFailure);
      return;
    }
    clearDeactivationQuietly(userName);
  }

  /**
   * Invalidate the user's live CMS sessions, failing the SCIM request if that cannot be done
   * (#9148). Deprovisioning must never report success while sessions survive: a bumper failure is
   * logged at error level (with the stack trace, for operators) and surfaces as a SCIM 500 (for
   * the IdP, which can then retry — see the class Javadoc). A {@link ScimException} from the
   * bumper is preserved as-is rather than double-wrapped.
   */
  private void bumpSessionVersionOrFail(String userName) {
    try {
      sessionVersionBumper.accept(userName);
    } catch (ScimException ex) {
      log.error("Session version bump failed for SCIM deprovisioning of {}: {}", userName, ex.getMessage(), ex);
      throw ex;
    } catch (RuntimeException ex) {
      log.error("Session version bump failed for SCIM deprovisioning of {}: {}", userName, ex.getMessage(), ex);
      throw new ScimException(
          500, null, "Unable to invalidate sessions for user: " + userName + ": " + rootMessage(ex));
    }
  }

  private static void bumpSessionVersion(String userName) {
    IPSAuthSecurityDao dao = PSAuthServiceLocator.getAuthSecurityDao();
    if (dao == null) {
      throw new IllegalStateException("Auth security DAO not available");
    }
    dao.incrementSessionVersion(userName);
  }
}
