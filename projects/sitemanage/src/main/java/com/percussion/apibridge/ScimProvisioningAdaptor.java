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
import com.percussion.rest.scim.ScimAttributeProjection;
import com.percussion.rest.scim.ScimDiscovery;
import com.percussion.rest.scim.ScimEmail;
import com.percussion.rest.scim.ScimEnterpriseManager;
import com.percussion.rest.scim.ScimEnterpriseUser;
import com.percussion.rest.scim.ScimEtag;
import com.percussion.rest.scim.ScimException;
import com.percussion.rest.scim.ScimGroup;
import com.percussion.rest.scim.ScimGroupListResponse;
import com.percussion.rest.scim.ScimGroupRef;
import com.percussion.rest.scim.ScimMeta;
import com.percussion.rest.scim.ScimPatchOp;
import com.percussion.rest.scim.ScimPreconditions;
import com.percussion.rest.scim.ScimSearchRequest;
import com.percussion.rest.scim.ScimTokenPrincipal;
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
 * rejects every request with SCIM 401. A request loads the token registry once
 * ({@link ScimConfigStore#authenticateForRequest(String, Instant)}) and {@link
 * ScimRequestRateLimiter} enforces the per-IP failed-auth and per-token request budgets
 * ({@code server.properties} {@code auth.scim.rateLimit.*}), answering HTTP 429 with a {@code
 * Retry-After} header when a budget is exhausted (#9708).
 *
 * <p>Deactivation ({@code active=false} on create/replace/patch) and deletion bump the target
 * user's {@code SESSION_VERSION} via {@link IPSAuthSecurityDao#incrementSessionVersion(String)},
 * which invalidates live CMS sessions on their next request. Because the CMS user has no disabled
 * flag, the SCIM deactivated state is persisted in {@link ScimDeactivationStore} so {@code GET},
 * list, and {@code active eq} filters report {@code active: false} until the IdP reactivates the
 * user ({@code active=true}, which clears the record). DELETE additionally deletes the CMS user.
 * Passwords are write-only: creates without a SCIM password get a generated random CMS password.
 *
 * <p>The optional Enterprise User extension (#9365, RFC 7643 section 4.2) has no CMS home either,
 * so its attributes round-trip through the same {@link ScimResourceMetadataStore} sidecar record as
 * {@code externalId}; {@code POST /.search} (#9365, RFC 7644 section 3.4.3) reuses the list
 * filter/sort/pagination pipeline.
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
  private final Supplier<Instant> clock;
  private ScimRequestRateLimiter requestRateLimiter;

  @Autowired private IPSUserService userService;
  @Autowired private PSRoleService roleService;

  public ScimProvisioningAdaptor() {
    this(
        ScimConfigStore.production(),
        ScimDeactivationStore.production(),
        ScimResourceMetadataStore.production(),
        null,
        null,
        null,
        null,
        ScimRequestRateLimiter.production());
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
        sessionVersionBumper,
        null,
        ScimRequestRateLimiter.inMemory());
  }

  ScimProvisioningAdaptor(
      Supplier<Path> registryFile, IPSUserService userService, PSRoleService roleService,
      Consumer<String> sessionVersionBumper) {
    this(registryFile, userService, roleService, sessionVersionBumper, null);
  }

  ScimProvisioningAdaptor(
      Supplier<Path> registryFile,
      IPSUserService userService,
      PSRoleService roleService,
      Consumer<String> sessionVersionBumper,
      Supplier<Instant> clock) {
    this(
        new ScimConfigStore(registryFile),
        deactivationStoreFor(registryFile),
        metadataStoreFor(registryFile),
        userService,
        roleService,
        sessionVersionBumper,
        clock,
        ScimRequestRateLimiter.inMemory());
  }

  ScimProvisioningAdaptor(
      ScimConfigStore store, ScimDeactivationStore deactivations,
      ScimResourceMetadataStore metadata, IPSUserService userService, PSRoleService roleService,
      Consumer<String> sessionVersionBumper, Supplier<Instant> clock,
      ScimRequestRateLimiter requestRateLimiter) {
    this.store = store != null ? store : ScimConfigStore.production();
    this.deactivations =
        deactivations != null ? deactivations : ScimDeactivationStore.production();
    this.metadata = metadata != null ? metadata : ScimResourceMetadataStore.production();
    this.userService = userService;
    this.roleService = roleService;
    this.sessionVersionBumper =
        sessionVersionBumper != null ? sessionVersionBumper : ScimProvisioningAdaptor::bumpSessionVersion;
    this.clock = clock != null ? clock : Instant::now;
    this.requestRateLimiter =
        requestRateLimiter != null ? requestRateLimiter : ScimRequestRateLimiter.inMemory();
  }

  /** Replace the SCIM request rate limiter (unit-test seam; production uses the shared bean). */
  void setRequestRateLimiter(ScimRequestRateLimiter requestRateLimiter) {
    this.requestRateLimiter =
        requestRateLimiter != null ? requestRateLimiter : ScimRequestRateLimiter.inMemory();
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
  public ScimTokenPrincipal authenticate(String authorizationHeader) {
    Matcher matcher =
        authorizationHeader == null ? null : BEARER_RE.matcher(authorizationHeader.trim());
    if (matcher == null || !matcher.matches()) {
      requestRateLimiter.recordFailedAuth();
      throw ScimException.unauthenticated();
    }
    Instant now = clock.get();
    // Named-token lookup (#9366) and last-used bookkeeping share one registry snapshot (#9708):
    // expired/revoked/unknown tokens and disabled provisioning fail here with the same
    // peer-consistent 401. Comparison is constant-time over the stored SHA-256 hashes inside
    // ScimConfigStore; the token is never logged.
    ScimConfigStore.Token token = store.authenticateForRequest(matcher.group(1), now);
    if (token == null) {
      requestRateLimiter.recordFailedAuth();
      throw ScimException.unauthenticated();
    }
    requestRateLimiter.checkTokenRequest(token.id());
    return new ScimTokenPrincipal(token.id(), token.name(), token.scopes());
  }

  @Override
  public void requireScope(ScimTokenPrincipal principal, String requiredScope) {
    if (principal == null) {
      throw ScimException.unauthenticated();
    }
    if (principal.hasScope(requiredScope)) {
      return;
    }
    auditScim(
        ScimAuditErrorCodes.SCOPE_DENIED,
        "scim/token/" + principal.getTokenId(),
        "tokenId="
            + principal.getTokenId()
            + " name="
            + principal.getTokenName()
            + " requiredScope="
            + requiredScope);
    throw ScimException.forbiddenScope(requiredScope);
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
    return listUsers(filter, startIndex, count, sortBy, sortOrder, null, null);
  }

  @Override
  public ScimUserListResponse listUsers(
      String filter,
      int startIndex,
      int count,
      String sortBy,
      String sortOrder,
      String attributes,
      String excludedAttributes) {
    // Validate the projection before any store work so a malformed request fails fast (#9275).
    ScimAttributeProjection projection =
        ScimAttributeProjection.parse(attributes, excludedAttributes, ScimUser.SCHEMA);
    List<ScimUser> all = new ArrayList<>();
    Set<String> deactivated = deactivations.deactivatedUserNames();
    ScimResourceMetadataStore.Snapshot metadataSnapshot = metadata.snapshot();
    for (String name : userNames()) {
      all.add(toScimUser(loadUser(name), deactivated, metadataSnapshot));
    }
    List<ScimUser> filtered = filterUsers(all, filter);
    List<ScimUser> sorted = sortUsers(filtered, sortBy, sortOrder);
    ScimUserListResponse result =
        page(sorted, startIndex, count, ScimUserListResponse::new, (r, items) -> r.setResources(items));
    if (result.getResources() != null) {
      for (ScimUser user : result.getResources()) {
        projection.applyToUser(user);
      }
    }
    return result;
  }

  @Override
  public ScimUserListResponse searchUsers(ScimSearchRequest request) {
    ScimSearchRequest valid = ScimSearchRequest.requireValid(request);
    // Unprojected page (five-argument overload): the HTTP resource annotates ETag/meta first and
    // then applies the section 3.9 projection, keeping meta.version projection-invariant (#9275).
    return listUsers(
        valid.getFilter(),
        valid.effectiveStartIndex(),
        valid.effectiveCount(),
        valid.getSortBy(),
        valid.getSortOrder());
  }

  @Override
  public ScimUser getUser(String id) {
    return getUser(id, null, null);
  }

  @Override
  public ScimUser getUser(String id, String attributes, String excludedAttributes) {
    ScimAttributeProjection projection =
        ScimAttributeProjection.parse(attributes, excludedAttributes, ScimUser.SCHEMA);
    return projection.applyToUser(toScimUser(loadUser(id)));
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
    recordUserMetadataQuietly(created.getName(), body.getExternalId(), body.getEnterpriseUser());
    touchGroupMetadataQuietly(roles);
    auditScim(
        ScimAuditErrorCodes.USER_CREATED,
        created.getName(),
        "active="
            + !Boolean.FALSE.equals(body.getActive())
            + " roles="
            + roles
            + " externalIdPresent="
            + StringUtils.isNotBlank(body.getExternalId())
            + " enterprisePresent="
            + enterprisePresent(body.getEnterpriseUser()));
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
      recordUserMetadataQuietly(
          existing.getName(), safeBody.getExternalId(), safeBody.getEnterpriseUser());
      touchGroupMetadataQuietly(changedRoleNames(previousRoles, roles));
      auditScim(
          ScimAuditErrorCodes.USER_UPDATED,
          existing.getName(),
          "active="
              + !Boolean.FALSE.equals(safeBody.getActive())
              + " roles="
              + roles
              + " externalIdPresent="
              + StringUtils.isNotBlank(safeBody.getExternalId())
              + " enterprisePresent="
              + enterprisePresent(safeBody.getEnterpriseUser()));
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
        PatchOutcome outcome = applyUserPatchOp(existing, working, op, patch);
        if (outcome.passwordTouched()) {
          newPassword = outcome.newPassword();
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

  /**
   * Password side effect of one PATCH operation (#9167): {@code passwordTouched} distinguishes
   * "leave the accumulated password unchanged" (pathless ops returning no password, and every
   * non-password op) from the {@code password} op, which assigns its validated value.
   */
  private record PatchOutcome(String newPassword, boolean passwordTouched) {
    static PatchOutcome none() {
      return new PatchOutcome(null, false);
    }

    static PatchOutcome password(String newPassword) {
      return new PatchOutcome(newPassword, true);
    }
  }

  /**
   * Apply one validated user PATCH operation to the working copy (#9167; formerly the inline
   * dispatch in {@link #patchUser}, cognitive 29). Pathless ops and the whole-enterprise URN op
   * are handled before the target switch; every guard, message, and mutation is unchanged.
   */
  private PatchOutcome applyUserPatchOp(
      PSUser existing, ScimUser working, ScimPatchOp op, PatchOperation patch) {
    if (patch.path().isEmpty()) {
      // Pathless add/replace (RFC 7644 section 3.5.2, #9315): Entra/Okta send these for
      // deprovisioning (`{"op":"replace","value":{"active":false}}`) and membership adds.
      String pathlessPassword =
          applyPathlessUserPatch(working, patch.kind(), op, existing.getName());
      return pathlessPassword != null ? PatchOutcome.password(pathlessPassword) : PatchOutcome.none();
    }
    if (patch.path().equalsIgnoreCase(ScimEnterpriseUser.SCHEMA)) {
      // Whole-extension PATCH addressed by the enterprise URN itself (#9365).
      applyWholeEnterprisePatch(working, patch.kind(), op.getValue(), false);
      return PatchOutcome.none();
    }
    PatchTarget target = parsePatchTarget(patch.path());
    switch (target.base()) {
      case "active" -> {
        requirePlainTarget(target);
        if (patch.kind().equals("remove")) {
          throw ScimException.invalidValue("active cannot be removed via PATCH");
        }
        working.setActive(activePatchValue(op.getValue()));
      }
      case "displayname" -> {
        requirePlainTarget(target);
        working.setDisplayName(displayNamePatchValue(patch.kind(), op.getValue()));
      }
      case "name" -> {
        // `name.formatted` is the dotted spelling Entra/Okta use for the display name.
        if (target.hasFilter() || !"formatted".equals(target.subAttribute())) {
          throw ScimException.invalidPath("Unsupported user PATCH path: " + patch.path());
        }
        working.setDisplayName(displayNamePatchValue(patch.kind(), op.getValue()));
      }
      case "externalid" -> {
        requirePlainTarget(target);
        working.setExternalId(
            patch.kind().equals("remove") ? null : requireScalarString(op.getValue(), "externalId"));
      }
      case "username" -> {
        requirePlainTarget(target);
        if (patch.kind().equals("remove")) {
          throw ScimException.invalidValue("userName cannot be removed via PATCH");
        }
        String value = requireScalarString(op.getValue(), "userName");
        if (value != null && !existing.getName().equalsIgnoreCase(value.trim())) {
          throw ScimException.invalidValue("userName in body must match the path id");
        }
      }
      case "employeenumber", "costcenter", "organization", "division", "department" ->
          applyEnterpriseScalarPatch(working, target.base(), patch.kind(), target, op.getValue());
      case "manager" -> applyManagerPatch(working, patch.kind(), target, op.getValue());
      case "emails" -> applyEmailsPatch(working, patch.kind(), target, op.getValue());
      case "groups" -> applyUserGroupsPatch(working, patch.kind(), target, op.getValue());
      case "password" -> {
        requirePlainTarget(target);
        if (patch.kind().equals("remove")) {
          throw ScimException.invalidValue("password cannot be removed via PATCH");
        }
        return PatchOutcome.password(requirePasswordValue(op.getValue()));
      }
      default -> throw ScimException.invalidPath("Unsupported user PATCH path: " + patch.path());
    }
    return PatchOutcome.none();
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
    return listGroups(filter, startIndex, count, sortBy, sortOrder, null, null);
  }

  @Override
  public ScimGroupListResponse listGroups(
      String filter,
      int startIndex,
      int count,
      String sortBy,
      String sortOrder,
      String attributes,
      String excludedAttributes) {
    ScimAttributeProjection projection =
        ScimAttributeProjection.parse(attributes, excludedAttributes, ScimGroup.SCHEMA);
    List<ScimGroup> all = new ArrayList<>();
    ScimResourceMetadataStore.Snapshot metadataSnapshot = metadata.snapshot();
    for (String role : roleNames()) {
      all.add(toScimGroup(role, metadataSnapshot));
    }
    List<ScimGroup> filtered = filterGroups(all, filter);
    List<ScimGroup> sorted = sortGroups(filtered, sortBy, sortOrder);
    ScimGroupListResponse result =
        page(sorted, startIndex, count, ScimGroupListResponse::new, (r, items) -> r.setResources(items));
    if (result.getResources() != null) {
      for (ScimGroup group : result.getResources()) {
        projection.applyToGroup(group);
      }
    }
    return result;
  }

  @Override
  public ScimGroupListResponse searchGroups(ScimSearchRequest request) {
    ScimSearchRequest valid = ScimSearchRequest.requireValid(request);
    return listGroups(
        valid.getFilter(),
        valid.effectiveStartIndex(),
        valid.effectiveCount(),
        valid.getSortBy(),
        valid.getSortOrder());
  }

  @Override
  public ScimGroup getGroup(String id) {
    return getGroup(id, null, null);
  }

  @Override
  public ScimGroup getGroup(String id, String attributes, String excludedAttributes) {
    ScimAttributeProjection projection =
        ScimAttributeProjection.parse(attributes, excludedAttributes, ScimGroup.SCHEMA);
    return projection.applyToGroup(toScimGroup(canonicalRole(id)));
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
      GroupPatchState state =
          new GroupPatchState(
              new LinkedHashSet<>(memberValues(current.getMembers())), current.getExternalId());
      for (ScimPatchOp op : ops) {
        PatchOperation patch = validatedPatchOperation(op);
        if (patch.path().isEmpty()) {
          applyPathlessGroupPatch(state, patch.kind(), op, role);
          continue;
        }
        PatchTarget target = parsePatchTarget(patch.path());
        switch (target.base()) {
          case "members" ->
              state.members =
                  applyGroupMembersPatch(state.members, patch.kind(), target, op.getValue());
          case "displayname" -> {
            requirePlainTarget(target);
            if (patch.kind().equals("remove")) {
              throw ScimException.invalidValue("displayName cannot be removed via PATCH");
            }
            String value = requireScalarString(op.getValue(), "displayName");
            if (value != null && !role.equalsIgnoreCase(value.trim())) {
              throw ScimException.invalidValue("displayName cannot be changed (roles cannot be renamed)");
            }
          }
          case "externalid" -> {
            requirePlainTarget(target);
            state.externalId =
                patch.kind().equals("remove") ? null : requireScalarString(op.getValue(), "externalId");
          }
          default -> throw ScimException.invalidPath("Unsupported group PATCH path: " + patch.path());
        }
      }
      Set<String> members = state.members;
      syncMembers(role, new ArrayList<>(members));
      recordGroupMetadataQuietly(role, state.externalId);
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

  /**
   * Parsed PATCH target path (#9315): a base attribute plus an optional value filter ({@code
   * members[value eq "alice"]}) and/or a dotted sub-attribute ({@code emails[type eq
   * "work"].value}, {@code name.formatted}). Attribute names are lower-cased; the raw path is
   * kept for error messages.
   */
  private record PatchTarget(
      String base, String subAttribute, ScimFilter valueFilter, String valueFilterText, String raw) {
    boolean hasFilter() {
      return valueFilter != null;
    }
  }

  /** Mutable group PATCH state folded across operations (and pathless attribute maps). */
  private static final class GroupPatchState {
    private Set<String> members;
    private String externalId;

    private GroupPatchState(Set<String> members, String externalId) {
      this.members = members;
      this.externalId = externalId;
    }
  }

  private static final int MAX_PATCH_PATH_LENGTH = 512;
  private static final Pattern SIMPLE_ATTRIBUTE = Pattern.compile("[A-Za-z][A-Za-z0-9_-]*");
  private static final Pattern PATCH_TYPE_EQ =
      Pattern.compile("(?i)\\btype\\s+eq\\s*\"((?:\\\\.|[^\"\\\\])*)\"");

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

  /**
   * Parse a PATCH {@code path} into base/sub-attribute plus optional value filter. Schema-URN
   * prefixes ({@code urn:ietf:params:scim:schemas:core:2.0:User:active}) are stripped. Malformed
   * paths and malformed value filters fail with {@code 400 invalidPath} (RFC 7644 section
   * 3.5.2), never silently.
   */
  private static PatchTarget parsePatchTarget(String rawPath) {
    String path = rawPath == null ? "" : rawPath.trim();
    if (path.isEmpty() || path.length() > MAX_PATCH_PATH_LENGTH) {
      throw ScimException.invalidPath("Invalid PATCH path: " + rawPath);
    }
    int bracket = path.indexOf('[');
    String head = bracket < 0 ? path : path.substring(0, bracket);
    int colon = head.lastIndexOf(':');
    String attributePart = colon >= 0 ? head.substring(colon + 1) : head;
    if (bracket < 0) {
      return dottedPatchTarget(attributePart, path);
    }
    String base = attributePart.trim();
    if (!SIMPLE_ATTRIBUTE.matcher(base).matches()) {
      throw ScimException.invalidPath("Invalid PATCH path: " + rawPath);
    }
    int close = findClosingBracket(path, bracket);
    if (close < 0) {
      throw ScimException.invalidPath("Unterminated value filter in PATCH path: " + rawPath);
    }
    String filterText = path.substring(bracket + 1, close).trim();
    if (filterText.isEmpty()) {
      throw ScimException.invalidPath("Empty value filter in PATCH path: " + rawPath);
    }
    String normalizedBase = base.toLowerCase(Locale.ROOT);
    ScimFilter filter;
    try {
      filter = ScimFilter.parse(filterText, attr -> patchFilterKind(normalizedBase, attr));
    } catch (ScimException e) {
      throw ScimException.invalidPath(
          "Invalid value filter in PATCH path '" + rawPath + "': " + e.getMessage());
    }
    String sub = filteredSubAttribute(path.substring(close + 1).trim(), rawPath);
    return new PatchTarget(normalizedBase, sub, filter, filterText, path);
  }

  /** Parse an unfiltered target ({@code active}, {@code name.formatted}) from its head part. */
  private static PatchTarget dottedPatchTarget(String attributePart, String path) {
    int dot = attributePart.indexOf('.');
    String base = dot < 0 ? attributePart : attributePart.substring(0, dot);
    String sub = dot < 0 ? null : attributePart.substring(dot + 1);
    if (!SIMPLE_ATTRIBUTE.matcher(base).matches()
        || (sub != null
            && !SIMPLE_ATTRIBUTE.matcher(sub).matches()
            && !"$ref".equalsIgnoreCase(sub))) {
      throw ScimException.invalidPath("Invalid PATCH path: " + path);
    }
    return new PatchTarget(
        base.toLowerCase(Locale.ROOT),
        sub == null ? null : sub.toLowerCase(Locale.ROOT),
        null,
        null,
        path);
  }

  /** Sub-attribute after a value filter ({@code .value}), or {@code null} when absent. */
  private static String filteredSubAttribute(String tail, String rawPath) {
    if (tail.isEmpty()) {
      return null;
    }
    if (!tail.startsWith(".") || !SIMPLE_ATTRIBUTE.matcher(tail.substring(1)).matches()) {
      throw ScimException.invalidPath("Invalid PATCH path: " + rawPath);
    }
    return tail.substring(1).toLowerCase(Locale.ROOT);
  }

  /** Kind of a value-filter sub-attribute for one PATCH base attribute, or {@code null}. */
  private static ScimFilter.Kind patchFilterKind(String base, String attribute) {
    return switch (base) {
      case "emails" ->
          switch (attribute) {
            case "type", "value" -> ScimFilter.Kind.STRING;
            case "primary" -> ScimFilter.Kind.BOOLEAN;
            default -> null;
          };
      case "groups", "members" ->
          switch (attribute) {
            case "value", "display" -> ScimFilter.Kind.STRING;
            default -> null;
          };
      default -> null;
    };
  }

  /** Index of the {@code ]} closing a value filter, respecting quoted strings and escapes. */
  private static int findClosingBracket(String path, int open) {
    boolean inQuote = false;
    boolean escaped = false;
    for (int i = open + 1; i < path.length(); i++) {
      char c = path.charAt(i);
      if (inQuote && escaped) {
        escaped = false;
        continue;
      }
      if (inQuote && c == '\\') {
        escaped = true;
        continue;
      }
      if (c == '"') {
        inQuote = !inQuote;
        continue;
      }
      if (!inQuote && c == ']') {
        return i;
      }
    }
    return -1;
  }

  private static void requirePlainTarget(PatchTarget target) {
    if (target.hasFilter() || target.subAttribute() != null) {
      throw ScimException.invalidPath("Unsupported PATCH path: " + target.raw());
    }
  }

  private static PatchTarget plainTarget(String base) {
    return new PatchTarget(base, null, null, null, base);
  }

  /** Attribute name from a pathless PATCH value map: schema prefix stripped, lower-cased. */
  private static String normalizedPatchAttribute(String rawAttribute) {
    String attribute = rawAttribute == null ? "" : rawAttribute.trim();
    int colon = attribute.lastIndexOf(':');
    if (colon >= 0) {
      attribute = attribute.substring(colon + 1);
    }
    return attribute.toLowerCase(Locale.ROOT);
  }

  private static Boolean activePatchValue(Object value) {
    if (value instanceof Boolean active) {
      return active;
    }
    if (value instanceof String text && text.trim().equalsIgnoreCase("true")) {
      return Boolean.TRUE;
    }
    if (value instanceof String text && text.trim().equalsIgnoreCase("false")) {
      return Boolean.FALSE;
    }
    throw ScimException.invalidValue("active value must be a boolean");
  }

  private static String displayNamePatchValue(String kind, Object value) {
    if (kind.equals("remove")) {
      throw ScimException.invalidValue("displayName cannot be removed via PATCH");
    }
    return requireScalarString(value, "displayName");
  }

  private static String requirePasswordValue(Object value) {
    String password = requireScalarString(value, "password");
    if (StringUtils.isBlank(password)) {
      throw ScimException.invalidValue("password value is required");
    }
    return password;
  }

  /**
   * Require a scalar (non-object, non-array) string value for a single-valued attribute.
   * Pathless and direct PATCH values arrive as Jackson-decoded scalars; a map/list here is an
   * IdP shape error, not a value to {@code toString()}.
   */
  private static String requireScalarString(Object value, String attribute) {
    if (value == null) {
      return null;
    }
    if (value instanceof Map<?, ?> || value instanceof java.util.Collection<?>) {
      throw ScimException.invalidValue(attribute + " value must be a string");
    }
    return String.valueOf(value);
  }

  private static Object mapValueIgnoreCase(Map<?, ?> map, String key) {
    for (Map.Entry<?, ?> entry : map.entrySet()) {
      if (key.equalsIgnoreCase(String.valueOf(entry.getKey()))) {
        return entry.getValue();
      }
    }
    return null;
  }

  /**
   * Apply a pathless user PATCH operation: the op value is an attribute map ({@code
   * {"active":false}}, {@code {"members":[...]}} on groups). Returns the password to apply after
   * the replace fold, or {@code null}. {@code remove} without a path is {@code invalidPath} per
   * RFC 7644 section 3.5.2.3 (remove requires a target path).
   */
  private String applyPathlessUserPatch(
      ScimUser working, String kind, ScimPatchOp op, String existingUserName) {
    if (kind.equals("remove")) {
      throw ScimException.invalidPath("PATCH remove requires a path");
    }
    if (!(op.getValue() instanceof Map<?, ?> attributes)) {
      throw ScimException.invalidValue(
          "Pathless PATCH value must be an object of attributes");
    }
    String newPassword = null;
    for (Map.Entry<?, ?> entry : attributes.entrySet()) {
      String rawAttribute = String.valueOf(entry.getKey());
      Object value = entry.getValue();
      if (ScimEnterpriseUser.SCHEMA.equalsIgnoreCase(rawAttribute.trim())) {
        // Enterprise member of a pathless body (#9365): {"urn:...enterprise...:User": {...}}.
        // Unlike a URN-addressed replace, a pathless replace applies the supplied attributes
        // onto the existing extension (like every other pathless form), so unmentioned
        // enterprise fields survive instead of being wiped.
        applyWholeEnterprisePatch(working, kind, value, true);
        continue;
      }
      String attribute = normalizedPatchAttribute(rawAttribute);
      switch (attribute) {
        case "active" -> working.setActive(activePatchValue(value));
        case "displayname" -> working.setDisplayName(requireScalarString(value, "displayName"));
        case "name" -> {
          if (!(value instanceof Map<?, ?> nameMap)) {
            throw ScimException.invalidValue("name value must be an object with a formatted attribute");
          }
          working.setDisplayName(
              requireScalarString(mapValueIgnoreCase(nameMap, "formatted"), "name.formatted"));
        }
        case "externalid" -> working.setExternalId(requireScalarString(value, "externalId"));
        case "username" -> {
          String userName = requireScalarString(value, "userName");
          if (userName != null && !existingUserName.equalsIgnoreCase(userName.trim())) {
            throw ScimException.invalidValue("userName in body must match the path id");
          }
        }
        case "id", "schemas" -> {
          // Resource metadata echoed by IdPs in pathless bodies; the path id is authoritative.
        }
        case "employeenumber", "costcenter", "organization", "division", "department" ->
            applyEnterpriseScalarPatch(
                working, attribute, kind, plainTarget(attribute), value);
        case "manager" -> applyManagerPatch(working, kind, plainTarget("manager"), value);
        case "emails" -> applyEmailsPatch(working, kind, plainTarget("emails"), value);
        case "groups" -> applyUserGroupsPatch(working, kind, plainTarget("groups"), value);
        case "password" -> newPassword = requirePasswordValue(value);
        default ->
            throw ScimException.invalidPath("Unsupported user PATCH attribute: " + rawAttribute);
      }
    }
    return newPassword;
  }

  // ---------------------------------------------------------------------------------------------
  // Enterprise User extension PATCH (#9365, RFC 7643 section 4.2)
  // ---------------------------------------------------------------------------------------------

  private static boolean enterprisePresent(ScimEnterpriseUser enterprise) {
    return enterprise != null && !enterprise.isEmpty();
  }

  private static ScimEnterpriseUser ensureEnterpriseUser(ScimUser working) {
    ScimEnterpriseUser enterprise = working.getEnterpriseUser();
    if (enterprise == null) {
      enterprise = new ScimEnterpriseUser();
      working.setEnterpriseUser(enterprise);
    }
    return enterprise;
  }

  /**
   * Apply one scalar enterprise attribute PATCH ({@code department}, or the schema-qualified {@code
   * urn:...enterprise...:User:department} whose prefix {@link #parsePatchTarget} already stripped).
   * {@code remove} clears the attribute; {@code add}/{@code replace} set the scalar value.
   */
  private static void applyEnterpriseScalarPatch(
      ScimUser working, String field, String kind, PatchTarget target, Object value) {
    requirePlainTarget(target);
    if (kind.equals("remove")) {
      if (working.getEnterpriseUser() != null) {
        setEnterpriseField(working.getEnterpriseUser(), field, null);
      }
      return;
    }
    String displayName =
        switch (field) {
          case "employeenumber" -> "employeeNumber";
          case "costcenter" -> "costCenter";
          case "organization" -> "organization";
          case "division" -> "division";
          case "department" -> "department";
          default -> field;
        };
    setEnterpriseField(
        ensureEnterpriseUser(working),
        field,
        requireScalarString(value, displayName));
  }

  private static void setEnterpriseField(ScimEnterpriseUser enterprise, String field, String value) {
    switch (field) {
      case "employeenumber" -> enterprise.setEmployeeNumber(value);
      case "costcenter" -> enterprise.setCostCenter(value);
      case "organization" -> enterprise.setOrganization(value);
      case "division" -> enterprise.setDivision(value);
      case "department" -> enterprise.setDepartment(value);
      default -> throw ScimException.invalidPath("Unsupported enterprise PATCH attribute: " + field);
    }
  }

  /**
   * Apply a {@code manager} PATCH: the whole manager (object or bare string), or one sub-attribute
   * ({@code manager.value} / {@code manager.displayName} / {@code manager.$ref}). Whole-value
   * {@code add} merges into the existing manager (RFC 7644 complex-attribute add preserves
   * unspecified sub-attributes); {@code replace} swaps the whole value; {@code remove} clears the
   * addressed (sub-)attribute.
   */
  private static void applyManagerPatch(
      ScimUser working, String kind, PatchTarget target, Object value) {
    if (target.hasFilter()) {
      throw ScimException.invalidPath("Unsupported user PATCH path: " + target.raw());
    }
    if (target.subAttribute() == null) {
      if (kind.equals("remove")) {
        if (working.getEnterpriseUser() != null) {
          working.getEnterpriseUser().setManager(null);
        }
        return;
      }
      ScimEnterpriseUser enterprise = ensureEnterpriseUser(working);
      ScimEnterpriseManager base = kind.equals("add") ? enterprise.getManager() : null;
      enterprise.setManager(parseManagerPatchValue(value, base));
      return;
    }
    String sub = target.subAttribute();
    if (!sub.equals("value") && !sub.equals("displayname") && !sub.equals("$ref")) {
      throw ScimException.invalidPath("Unsupported user PATCH path: " + target.raw());
    }
    ScimEnterpriseUser enterprise = ensureEnterpriseUser(working);
    ScimEnterpriseManager manager = enterprise.getManager();
    if (manager == null) {
      manager = new ScimEnterpriseManager();
      enterprise.setManager(manager);
    }
    String scalar =
        kind.equals("remove") ? null : requireScalarString(value, "manager." + sub);
    switch (sub) {
      case "value" -> manager.setValue(scalar);
      case "displayname" -> manager.setDisplayName(scalar);
      case "$ref" -> manager.setRef(scalar);
      default -> throw ScimException.invalidPath("Unsupported user PATCH path: " + target.raw());
    }
  }

  /**
   * Parse a whole {@code manager} PATCH value (object or bare string). When {@code base} is
   * non-null its sub-attributes seed the result (whole-extension {@code add} merge); otherwise the
   * value replaces wholesale. A {@code null} value clears the manager ({@code null}, matching how
   * {@link #requireScalarString} clears scalars), so {@code replace manager} with a null value —
   * directly or inside a whole-extension body — removes the optional manager instead of failing.
   */
  private static ScimEnterpriseManager parseManagerPatchValue(Object value, ScimEnterpriseManager base) {
    if (value == null) {
      return null;
    }
    if (value instanceof String text) {
      String trimmed = ScimResourceMetadataStore.normalizeText(text);
      if (trimmed == null) {
        throw ScimException.invalidValue("manager value is required");
      }
      ScimEnterpriseManager manager = new ScimEnterpriseManager(trimmed);
      if (base != null) {
        manager.setRef(base.getRef());
        manager.setDisplayName(base.getDisplayName());
      }
      return manager;
    }
    if (!(value instanceof Map<?, ?> map)) {
      throw ScimException.invalidValue("manager value must be an object or a string");
    }
    ScimEnterpriseManager manager = new ScimEnterpriseManager();
    if (base != null) {
      manager.setValue(base.getValue());
      manager.setRef(base.getRef());
      manager.setDisplayName(base.getDisplayName());
    }
    for (Map.Entry<?, ?> entry : map.entrySet()) {
      String sub = String.valueOf(entry.getKey()).trim().toLowerCase(Locale.ROOT);
      Object subValue = entry.getValue();
      switch (sub) {
        case "value" -> manager.setValue(requireScalarString(subValue, "manager.value"));
        case "$ref" -> manager.setRef(requireScalarString(subValue, "manager.$ref"));
        case "displayname", "display" ->
            manager.setDisplayName(requireScalarString(subValue, "manager.displayName"));
        default ->
            throw ScimException.invalidPath(
                "Unsupported manager PATCH attribute: " + entry.getKey());
      }
    }
    return manager;
  }

  /**
   * Apply a whole Enterprise User extension PATCH (path or pathless key is the extension URN
   * itself). {@code add} merges the mentioned attributes into the existing extension; {@code
   * remove} clears the extension. A URN-addressed {@code replace} swaps the whole extension
   * (unmentioned attributes are cleared, RFC 7644 single-valued replace semantics), while a
   * pathless {@code replace} ({@code preserveUnmentioned}) applies the supplied attributes onto
   * the existing extension — exactly like every other pathless form (top-level members, bare
   * enterprise scalars, {@code manager}) — so unmentioned enterprise fields survive. In both
   * replace forms a supplied {@code manager} still swaps wholesale; {@code add} merges it.
   */
  private static void applyWholeEnterprisePatch(
      ScimUser working, String kind, Object value, boolean preserveUnmentioned) {
    if (kind.equals("remove")) {
      working.setEnterpriseUser(null);
      return;
    }
    if (!(value instanceof Map<?, ?> attributes)) {
      throw ScimException.invalidValue(
          "Enterprise extension value must be an object of attributes");
    }
    boolean merge = kind.equals("add");
    ScimEnterpriseUser enterprise;
    if (merge || preserveUnmentioned) {
      enterprise = ensureEnterpriseUser(working);
    } else {
      enterprise = new ScimEnterpriseUser();
      working.setEnterpriseUser(enterprise);
    }
    for (Map.Entry<?, ?> entry : attributes.entrySet()) {
      String rawAttribute = String.valueOf(entry.getKey());
      String attribute = normalizedPatchAttribute(rawAttribute);
      Object entryValue = entry.getValue();
      switch (attribute) {
        case "employeenumber", "costcenter", "organization", "division", "department" ->
            setEnterpriseField(
                enterprise,
                attribute,
                requireScalarString(
                    entryValue, enterpriseFieldDisplayName(attribute)));
        case "manager" ->
            enterprise.setManager(
                parseManagerPatchValue(
                    entryValue, merge ? enterprise.getManager() : null));
        default ->
            throw ScimException.invalidPath(
                "Unsupported enterprise PATCH attribute: " + rawAttribute);
      }
    }
  }

  private static String enterpriseFieldDisplayName(String field) {
    return switch (field) {
      case "employeenumber" -> "employeeNumber";
      case "costcenter" -> "costCenter";
      default -> field;
    };
  }

  /** Group counterpart of {@link #applyPathlessUserPatch}. */
  private void applyPathlessGroupPatch(
      GroupPatchState state, String kind, ScimPatchOp op, String role) {
    if (kind.equals("remove")) {
      throw ScimException.invalidPath("PATCH remove requires a path");
    }
    if (!(op.getValue() instanceof Map<?, ?> attributes)) {
      throw ScimException.invalidValue(
          "Pathless PATCH value must be an object of attributes");
    }
    for (Map.Entry<?, ?> entry : attributes.entrySet()) {
      String rawAttribute = String.valueOf(entry.getKey());
      String attribute = normalizedPatchAttribute(rawAttribute);
      Object value = entry.getValue();
      switch (attribute) {
        case "members" ->
            state.members =
                applyGroupMembersPatch(state.members, kind, plainTarget("members"), value);
        case "displayname" -> {
          String displayName = requireScalarString(value, "displayName");
          if (displayName != null && !role.equalsIgnoreCase(displayName.trim())) {
            throw ScimException.invalidValue(
                "displayName cannot be changed (roles cannot be renamed)");
          }
        }
        case "externalid" -> state.externalId = requireScalarString(value, "externalId");
        case "id", "schemas" -> {
          // Resource metadata echoed by IdPs in pathless bodies; the path id is authoritative.
        }
        default ->
            throw ScimException.invalidPath("Unsupported group PATCH attribute: " + rawAttribute);
      }
    }
  }

  private static Map<String, Object> emailEntryMap(ScimEmail email) {
    Map<String, Object> entry = new HashMap<>();
    entry.put("type", email.getType());
    entry.put("value", email.getValue());
    entry.put("primary", email.getPrimary());
    return entry;
  }

  private static Map<String, Object> refEntryMap(ScimGroupRef ref) {
    Map<String, Object> entry = new HashMap<>();
    entry.put("value", ref.getValue());
    entry.put("display", ref.getDisplay() != null ? ref.getDisplay() : ref.getValue());
    return entry;
  }

  /**
   * Apply an {@code emails} PATCH to the working user (#9315). Unfiltered {@code add} merges by
   * address (RFC 7644 section 3.5.2.1) instead of overwriting; unfiltered {@code remove} with
   * values removes only those addresses and without a value clears all emails. Filtered paths
   * ({@code emails[type eq "work"]}, {@code emails[type eq "work"].value}) target matching
   * entries deterministically: {@code replace}/{@code add} update the first match (collapsing
   * later matches) or append a new entry when nothing matches, {@code remove} deletes matches.
   * The CMS stores a single primary address, so the fold still resolves through {@code
   * primaryEmail} on replace.
   */
  private void applyEmailsPatch(ScimUser working, String kind, PatchTarget target, Object value) {
    if (!target.hasFilter()) {
      applyUnfilteredEmailsPatch(working, kind, target, value);
      return;
    }
    applyFilteredEmailsPatch(working, kind, target, value);
  }

  private void applyUnfilteredEmailsPatch(
      ScimUser working, String kind, PatchTarget target, Object value) {
    List<ScimEmail> current = working.getEmails() == null ? List.of() : working.getEmails();
    if (target.subAttribute() == null) {
      switch (kind) {
        case "replace" -> working.setEmails(parseEmails(value, false));
        case "add" -> working.setEmails(mergeEmails(current, parseEmails(value, false)));
        case "remove" -> applyUnfilteredEmailRemove(working, current, value);
        default -> throw ScimException.invalidValue("Unsupported PATCH op: " + kind);
      }
      return;
    }
    if (!"value".equals(target.subAttribute())) {
      throw ScimException.invalidPath("Unsupported user PATCH path: " + target.raw());
    }
    // Dotted `emails.value`: update the primary (or first) address.
    if (kind.equals("remove")) {
      working.setEmails(List.of());
      return;
    }
    String newValue = requireEmailsValue(value);
    List<ScimEmail> updated = new ArrayList<>(current);
    int index = primaryEmailIndex(updated);
    if (index < 0) {
      updated.add(new ScimEmail(newValue, "work", Boolean.TRUE));
    } else {
      updated.get(index).setValue(newValue);
    }
    working.setEmails(updated);
  }

  private void applyUnfilteredEmailRemove(ScimUser working, List<ScimEmail> current, Object value) {
    if (value == null) {
      working.setEmails(List.of());
      return;
    }
    List<ScimEmail> removed = parseEmails(value, false);
    working.setEmails(current.stream().filter(e -> !emailMatchesAny(e, removed)).toList());
  }

  private void applyFilteredEmailsPatch(
      ScimUser working, String kind, PatchTarget target, Object value) {
    List<ScimEmail> current = working.getEmails() == null ? List.of() : working.getEmails();
    if (target.subAttribute() != null && !"value".equals(target.subAttribute())) {
      throw ScimException.invalidPath("Unsupported user PATCH path: " + target.raw());
    }
    if (kind.equals("remove")) {
      working.setEmails(filterOutMatchingEmails(current, target));
      return;
    }
    if (target.subAttribute() != null) {
      // Scalar `.value` target: update the first match (or append), preserving its type/flags.
      String newValue = requireEmailsValue(value);
      working.setEmails(replaceMatchingEmails(current, target, true, newValue, null));
      return;
    }
    // Whole-entry target: preserve the complete payload collection (codex round 3) instead of
    // silently truncating to its first entry. `replace` swaps matching entries for the payload;
    // `add` merges the payload into the current entries.
    List<ScimEmail> parsed = requireParsedEmails(value);
    if (kind.equals("add")) {
      working.setEmails(mergeEmails(current, parsed));
    } else {
      working.setEmails(replaceMatchingEmails(current, target, parsed));
    }
  }

  private static List<ScimEmail> replaceMatchingEmails(
      List<ScimEmail> current, PatchTarget target, List<ScimEmail> replacements) {
    List<ScimEmail> updated = new ArrayList<>();
    for (ScimEmail email : current) {
      if (!target.valueFilter().matches(emailEntryMap(email))) {
        updated.add(email);
      }
      // Matching entries are replaced wholesale by the payload below (deterministic).
    }
    updated.addAll(replacements);
    ScimEmail lastPrimary = lastPrimaryOf(replacements);
    if (lastPrimary != null) {
      demoteOtherPrimaries(updated, lastPrimary);
    }
    return updated;
  }

  private static ScimEmail lastPrimaryOf(List<ScimEmail> emails) {
    ScimEmail last = null;
    for (ScimEmail email : emails) {
      if (Boolean.TRUE.equals(email.getPrimary())) {
        last = email;
      }
    }
    return last;
  }

  private static List<ScimEmail> filterOutMatchingEmails(
      List<ScimEmail> current, PatchTarget target) {
    return current.stream()
        .filter(e -> !target.valueFilter().matches(emailEntryMap(e)))
        .toList();
  }

  private static String requireEmailsValue(Object value) {
    String newValue = requireScalarString(value, "emails.value");
    if (StringUtils.isBlank(newValue)) {
      throw ScimException.invalidValue("emails.value value is required");
    }
    return newValue;
  }

  private List<ScimEmail> requireParsedEmails(Object value) {
    List<ScimEmail> parsed = parseEmails(value, false);
    if (parsed.isEmpty()) {
      throw ScimException.invalidValue("emails value is required for filtered PATCH path");
    }
    return parsed;
  }

  private static List<ScimEmail> replaceMatchingEmails(
      List<ScimEmail> current,
      PatchTarget target,
      boolean valueTarget,
      String newValue,
      ScimEmail newEmail) {
    List<ScimEmail> updated = new ArrayList<>();
    ScimEmail introduced = null;
    for (ScimEmail email : current) {
      if (!target.valueFilter().matches(emailEntryMap(email))) {
        updated.add(email);
      } else if (introduced == null) {
        introduced = emailReplacement(email, valueTarget, newValue, newEmail);
        updated.add(introduced);
      }
      // Later matches collapse into the first updated entry (deterministic).
    }
    if (introduced == null) {
      introduced =
          valueTarget
              ? new ScimEmail(newValue, derivedEmailType(target.valueFilterText()), Boolean.FALSE)
              : newEmail;
      updated.add(introduced);
    }
    // A filtered replacement/append carrying primary:true must demote the previous primary,
    // or primaryEmail() keeps selecting the old address and the promotion is lost (codex #2).
    if (Boolean.TRUE.equals(introduced.getPrimary())) {
      demoteOtherPrimaries(updated, introduced);
    }
    return updated;
  }

  private static ScimEmail emailReplacement(
      ScimEmail email, boolean valueTarget, String newValue, ScimEmail newEmail) {
    if (valueTarget) {
      return new ScimEmail(newValue, email.getType(), email.getPrimary());
    }
    return new ScimEmail(
        newEmail.getValue(),
        StringUtils.isNotBlank(newEmail.getType()) ? newEmail.getType() : email.getType(),
        newEmail.getPrimary() != null ? newEmail.getPrimary() : email.getPrimary());
  }

  private static int primaryEmailIndex(List<ScimEmail> emails) {
    int first = -1;
    for (int i = 0; i < emails.size(); i++) {
      ScimEmail email = emails.get(i);
      if (email == null || StringUtils.isBlank(email.getValue())) {
        continue;
      }
      if (first < 0) {
        first = i;
      }
      if (Boolean.TRUE.equals(email.getPrimary())) {
        return i;
      }
    }
    return first;
  }

  /**
   * Merge incoming emails into existing ones by address, per RFC 7644 add semantics (#9167;
   * formerly cognitive 22). Existing entries are seeded first (null/blank addresses dropped);
   * each candidate then either merges into the first case-insensitive address match or is
   * appended, with {@code primary: true} demoting any other primary in both paths.
   */
  private static List<ScimEmail> mergeEmails(List<ScimEmail> existing, List<ScimEmail> incoming) {
    List<ScimEmail> merged = seedKeptEmails(existing);
    for (ScimEmail candidate : incoming) {
      addOrMergeEmailCandidate(merged, candidate);
    }
    return merged;
  }

  /** Seed the merge result with the existing emails that carry a non-blank address. */
  private static List<ScimEmail> seedKeptEmails(List<ScimEmail> existing) {
    List<ScimEmail> merged = new ArrayList<>();
    for (ScimEmail email : existing) {
      if (email != null && StringUtils.isNotBlank(email.getValue())) {
        merged.add(email);
      }
    }
    return merged;
  }

  /** First kept email whose address equals {@code value} ignoring case, or {@code null}. */
  private static ScimEmail findKeptEmailByValue(List<ScimEmail> merged, String value) {
    for (ScimEmail kept : merged) {
      if (kept.getValue().equalsIgnoreCase(value)) {
        return kept;
      }
    }
    return null;
  }

  /**
   * Add one incoming candidate: merge type/primary into the address match when present, else
   * append it (demoting other primaries first when the candidate is primary).
   */
  private static void addOrMergeEmailCandidate(List<ScimEmail> merged, ScimEmail candidate) {
    ScimEmail match = findKeptEmailByValue(merged, candidate.getValue());
    if (match == null) {
      if (Boolean.TRUE.equals(candidate.getPrimary())) {
        demoteOtherPrimaries(merged, null);
      }
      merged.add(candidate);
      return;
    }
    if (StringUtils.isNotBlank(candidate.getType())) {
      match.setType(candidate.getType());
    }
    if (Boolean.TRUE.equals(candidate.getPrimary())) {
      demoteOtherPrimaries(merged, match);
      match.setPrimary(Boolean.TRUE);
    }
  }

  /**
   * Clear the primary flag on every kept email except {@code keep}: the CMS persists the first
   * primary address, so an incoming {@code primary: true} add must demote the previous primary
   * or the requested address would be silently discarded on replace.
   */
  private static void demoteOtherPrimaries(List<ScimEmail> emails, ScimEmail keep) {
    for (ScimEmail email : emails) {
      if (email != keep && Boolean.TRUE.equals(email.getPrimary())) {
        email.setPrimary(Boolean.FALSE);
      }
    }
  }

  private static boolean emailMatchesAny(ScimEmail email, List<ScimEmail> candidates) {
    for (ScimEmail candidate : candidates) {
      if (candidate.getValue() != null
          && email.getValue() != null
          && email.getValue().equalsIgnoreCase(candidate.getValue())
          && (StringUtils.isBlank(candidate.getType())
              || (email.getType() != null
                  && email.getType().equalsIgnoreCase(candidate.getType())))) {
        return true;
      }
    }
    return false;
  }

  /** Type literal from an {@code emails[type eq "..."]} filter, for entries created by PATCH. */
  private static String derivedEmailType(String filterText) {
    if (filterText != null) {
      Matcher matcher = PATCH_TYPE_EQ.matcher(filterText);
      if (matcher.find()) {
        return unescapeQuoted(matcher.group(1));
      }
    }
    return "work";
  }

  /** String literal from an {@code attr eq "..."} clause of a PATCH value filter, or null. */
  private static String extractedEqValue(String filterText, String attribute) {
    if (filterText == null) {
      return null;
    }
    Pattern pattern =
        Pattern.compile(
            "(?i)\\b" + Pattern.quote(attribute) + "\\s+eq\\s*\"((?:\\\\.|[^\"\\\\])*)\"");
    Matcher matcher = pattern.matcher(filterText);
    return matcher.find() ? unescapeQuoted(matcher.group(1)) : null;
  }

  private static String unescapeQuoted(String literal) {
    StringBuilder out = new StringBuilder();
    for (int i = 0; i < literal.length(); i++) {
      char c = literal.charAt(i);
      if (c == '\\' && i + 1 < literal.length()) {
        out.append(literal.charAt(++i));
      } else {
        out.append(c);
      }
    }
    return out.toString();
  }

  /** Single reference value from a PATCH op value (scalar, {@code {value}} map, or list head). */
  private static String refSingleValue(Object value) {
    if (value == null) {
      return null;
    }
    if (value instanceof Map<?, ?> map) {
      Object ref = mapValueIgnoreCase(map, "value");
      return ref == null || StringUtils.isBlank(String.valueOf(ref))
          ? null
          : String.valueOf(ref).trim();
    }
    if (value instanceof java.util.Collection<?>) {
      List<String> values = refValues(value);
      return values.isEmpty() ? null : values.get(0);
    }
    String scalar = String.valueOf(value).trim();
    return scalar.isEmpty() ? null : scalar;
  }

  /**
   * Apply a {@code groups} PATCH on a user (#9315). Unfiltered {@code add} merges; unfiltered
   * {@code remove} without a value clears all groups (RFC 7644 section 3.5.2.3) instead of the
   * previous silent no-op. Filtered paths ({@code groups[value eq "Editors"]},
   * {@code groups[value eq "Editors"].value}) target matching refs deterministically.
   */
  private static void applyUserGroupsPatch(
      ScimUser working, String kind, PatchTarget target, Object value) {
    List<ScimGroupRef> current = working.getGroups() == null ? List.of() : working.getGroups();
    if (!target.hasFilter()) {
      applyUnfilteredUserGroupsPatch(working, current, kind, target, value);
      return;
    }
    applyFilteredUserGroupsPatch(working, current, kind, target, value);
  }

  private static void applyUnfilteredUserGroupsPatch(
      ScimUser working, List<ScimGroupRef> current, String kind, PatchTarget target, Object value) {
    if (target.subAttribute() != null) {
      throw ScimException.invalidPath("Unsupported user PATCH path: " + target.raw());
    }
    List<String> values = refValues(value);
    switch (kind) {
      case "replace" -> working.setGroups(values.stream().map(ScimGroupRef::new).toList());
      case "add" -> working.setGroups(mergeGroupRefs(current, values));
      case "remove" -> working.setGroups(removeGroupRefs(current, values, value));
      default -> throw ScimException.invalidValue("Unsupported PATCH op: " + kind);
    }
  }

  /** SCIM add merges into existing memberships; replacing would drop unmentioned roles. */
  private static List<ScimGroupRef> mergeGroupRefs(List<ScimGroupRef> current, List<String> values) {
    List<ScimGroupRef> merged = new ArrayList<>(current);
    for (String groupValue : values) {
      if (merged.stream().noneMatch(r -> r.getValue().equalsIgnoreCase(groupValue))) {
        merged.add(new ScimGroupRef(groupValue));
      }
    }
    return merged;
  }

  private static List<ScimGroupRef> removeGroupRefs(
      List<ScimGroupRef> current, List<String> values, Object rawValue) {
    if (rawValue == null) {
      return List.of();
    }
    List<ScimGroupRef> kept = new ArrayList<>();
    for (ScimGroupRef ref : current) {
      if (!containsIgnoreCase(values, ref.getValue())) {
        kept.add(ref);
      }
    }
    return kept;
  }

  private static void applyFilteredUserGroupsPatch(
      ScimUser working, List<ScimGroupRef> current, String kind, PatchTarget target, Object value) {
    requireFilteredValueTarget(target, "user");
    if (kind.equals("remove")) {
      working.setGroups(
          current.stream().filter(r -> !target.valueFilter().matches(refEntryMap(r))).toList());
      return;
    }
    if (target.subAttribute() != null) {
      String newValue = filteredRefValue(kind, target, value, "groups");
      working.setGroups(replaceMatchingGroupRefs(current, target, newValue));
      return;
    }
    // Whole-entry target: preserve the complete payload collection (codex round 3).
    List<String> replacements = filteredRefValues(kind, target, value, "groups");
    working.setGroups(applyWholeEntryGroupRefs(current, target, kind, replacements));
  }

  private static List<ScimGroupRef> applyWholeEntryGroupRefs(
      List<ScimGroupRef> current, PatchTarget target, String kind, List<String> replacements) {
    List<ScimGroupRef> updated = new ArrayList<>();
    for (ScimGroupRef ref : current) {
      boolean matches = target.valueFilter().matches(refEntryMap(ref));
      if (!matches || kind.equals("add")) {
        updated.add(ref);
      }
      // `replace` drops matching entries wholesale; the payload below re-adds the desired set.
    }
    for (String replacement : replacements) {
      if (updated.stream().noneMatch(r -> r.getValue().equalsIgnoreCase(replacement))) {
        updated.add(new ScimGroupRef(replacement));
      }
    }
    return updated;
  }

  private static List<ScimGroupRef> replaceMatchingGroupRefs(
      List<ScimGroupRef> current, PatchTarget target, String newValue) {
    List<ScimGroupRef> updated = new ArrayList<>();
    boolean applied = false;
    for (ScimGroupRef ref : current) {
      if (!target.valueFilter().matches(refEntryMap(ref))) {
        updated.add(ref);
      } else if (!applied) {
        applied = true;
        updated.add(new ScimGroupRef(newValue));
      }
      // Later matches collapse into the first updated entry (deterministic).
    }
    if (!applied) {
      updated.add(new ScimGroupRef(newValue));
    }
    return updated;
  }

  /**
   * Apply a {@code members} PATCH on a group (#9315), returning the new member set. Unfiltered
   * {@code remove} without a value clears all members (RFC 7644 section 3.5.2.3) instead of the
   * previous silent no-op; filtered paths ({@code members[value eq "alice"]},
   * {@code members[value eq "alice"].value}) target matching members deterministically.
   */
  private static Set<String> applyGroupMembersPatch(
      Set<String> current, String kind, PatchTarget target, Object value) {
    if (!target.hasFilter()) {
      return applyUnfilteredGroupMembersPatch(current, kind, target, value);
    }
    return applyFilteredGroupMembersPatch(current, kind, target, value);
  }

  private static Set<String> applyUnfilteredGroupMembersPatch(
      Set<String> current, String kind, PatchTarget target, Object value) {
    if (target.subAttribute() != null) {
      throw ScimException.invalidPath("Unsupported group PATCH path: " + target.raw());
    }
    List<String> values = refValues(value);
    return switch (kind) {
      case "replace" -> new LinkedHashSet<>(values);
      case "add" -> {
        Set<String> merged = new LinkedHashSet<>(current);
        merged.addAll(values);
        yield merged;
      }
      case "remove" -> removeMembersByValue(current, values, value);
      default -> throw ScimException.invalidValue("Unsupported PATCH op: " + kind);
    };
  }

  private static Set<String> removeMembersByValue(
      Set<String> current, List<String> values, Object rawValue) {
    if (rawValue == null) {
      return new LinkedHashSet<>();
    }
    Set<String> kept = new LinkedHashSet<>();
    for (String member : current) {
      if (!containsIgnoreCase(values, member)) {
        kept.add(member);
      }
    }
    return kept;
  }

  private static Set<String> applyFilteredGroupMembersPatch(
      Set<String> current, String kind, PatchTarget target, Object value) {
    requireFilteredValueTarget(target, "group");
    if (kind.equals("remove")) {
      return filterOutMatchingMembers(current, target);
    }
    if (target.subAttribute() != null) {
      String newValue = filteredRefValue(kind, target, value, "members");
      return replaceMatchingMembers(current, target, newValue);
    }
    // Whole-entry target: preserve the complete payload collection (codex round 3).
    List<String> replacements = filteredRefValues(kind, target, value, "members");
    return applyWholeEntryMembers(current, target, kind, replacements);
  }

  private static Set<String> applyWholeEntryMembers(
      Set<String> current, PatchTarget target, String kind, List<String> replacements) {
    Set<String> updated = new LinkedHashSet<>();
    for (String member : current) {
      boolean matches = target.valueFilter().matches(memberEntryMap(member));
      if (!matches || kind.equals("add")) {
        updated.add(member);
      }
      // `replace` drops matching entries wholesale; the payload below re-adds the desired set.
    }
    updated.addAll(replacements);
    return updated;
  }

  private static void requireFilteredValueTarget(PatchTarget target, String resourceLabel) {
    if (target.subAttribute() != null && !"value".equals(target.subAttribute())) {
      throw ScimException.invalidPath(
          "Unsupported " + resourceLabel + " PATCH path: " + target.raw());
    }
  }

  /**
   * Scalar replacement for a filtered {@code .value} ref path. A multi-reference payload for a
   * scalar target is rejected instead of silently truncated to its first entry (codex round 3).
   */
  private static String filteredRefValue(
      String kind, PatchTarget target, Object value, String attribute) {
    List<String> values = refValues(value);
    if (values.size() > 1) {
      throw ScimException.invalidValue(
          attribute + " value must be a single value for a .value PATCH path");
    }
    String newValue = values.isEmpty() ? null : values.get(0);
    if (newValue == null && kind.equals("add")) {
      newValue = extractedEqValue(target.valueFilterText(), "value");
    }
    if (newValue == null) {
      throw ScimException.invalidValue(attribute + " value is required for filtered PATCH path");
    }
    return newValue;
  }

  /** Whole-entry replacements for a filtered ref path: the complete payload collection. */
  private static List<String> filteredRefValues(
      String kind, PatchTarget target, Object value, String attribute) {
    List<String> values = refValues(value);
    if (values.isEmpty() && kind.equals("add")) {
      String extracted = extractedEqValue(target.valueFilterText(), "value");
      if (extracted != null) {
        values = List.of(extracted);
      }
    }
    if (values.isEmpty()) {
      throw ScimException.invalidValue(attribute + " value is required for filtered PATCH path");
    }
    return values;
  }

  private static Map<String, Object> memberEntryMap(String member) {
    Map<String, Object> entry = new HashMap<>();
    entry.put("value", member);
    entry.put("display", member);
    return entry;
  }

  private static Set<String> filterOutMatchingMembers(Set<String> current, PatchTarget target) {
    Set<String> kept = new LinkedHashSet<>();
    for (String member : current) {
      if (!target.valueFilter().matches(memberEntryMap(member))) {
        kept.add(member);
      }
    }
    return kept;
  }

  private static Set<String> replaceMatchingMembers(
      Set<String> current, PatchTarget target, String newValue) {
    Set<String> updated = new LinkedHashSet<>();
    boolean applied = false;
    for (String member : current) {
      if (!target.valueFilter().matches(memberEntryMap(member))) {
        updated.add(member);
      } else if (!applied) {
        applied = true;
        updated.add(newValue);
      }
      // Later matches collapse into the first updated entry (deterministic).
    }
    if (!applied) {
      updated.add(newValue);
    }
    return updated;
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
      ScimEnterpriseUser enterprise = toEnterpriseUser(entry.enterprise());
      if (enterprise != null) {
        out.setEnterpriseUser(enterprise);
        List<String> schemas = new ArrayList<>(out.getSchemas());
        schemas.add(ScimEnterpriseUser.SCHEMA);
        out.setSchemas(schemas);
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

  /** Map sidecar enterprise values to the wire DTO; {@code null} when the extension is empty. */
  private static ScimEnterpriseUser toEnterpriseUser(ScimResourceMetadataStore.Enterprise data) {
    if (data == null || data.isEmpty()) {
      return null;
    }
    ScimEnterpriseUser enterprise = new ScimEnterpriseUser();
    enterprise.setEmployeeNumber(data.employeeNumber());
    enterprise.setCostCenter(data.costCenter());
    enterprise.setOrganization(data.organization());
    enterprise.setDivision(data.division());
    enterprise.setDepartment(data.department());
    if (data.managerValue() != null
        || data.managerRef() != null
        || data.managerDisplayName() != null) {
      ScimEnterpriseManager manager = new ScimEnterpriseManager(data.managerValue());
      manager.setRef(data.managerRef());
      manager.setDisplayName(data.managerDisplayName());
      enterprise.setManager(manager);
    }
    return enterprise.isEmpty() ? null : enterprise;
  }

  /** Map the wire DTO extension to sidecar values; {@code null} when absent/empty. */
  private static ScimResourceMetadataStore.Enterprise enterpriseData(ScimEnterpriseUser enterprise) {
    if (!enterprisePresent(enterprise)) {
      return null;
    }
    ScimEnterpriseManager manager = enterprise.getManager();
    return new ScimResourceMetadataStore.Enterprise(
        enterprise.getEmployeeNumber(),
        enterprise.getCostCenter(),
        enterprise.getOrganization(),
        enterprise.getDivision(),
        enterprise.getDepartment(),
        manager == null ? null : manager.getValue(),
        manager == null ? null : manager.getRef(),
        manager == null ? null : manager.getDisplayName());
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
      // `emails.type`/`groups.value` are the qualified sub-attributes value-path filters resolve
      // (for example the `type` inside `emails[type eq "work"].value`); the multi-valued bases
      // themselves are MULTI so only value-path/pr forms parse against them (#9315).
      case "username", "id", "displayname", "externalid", "emails.value", "emails.type",
          "groups.value", "groups.display", "employeenumber", "costcenter", "organization",
          "division", "department", "manager.value", "manager.displayname" ->
          ScimFilter.Kind.STRING;
      case "emails.primary" -> ScimFilter.Kind.BOOLEAN;
      case "emails", "groups", "manager" -> ScimFilter.Kind.MULTI;
      case "active" -> ScimFilter.Kind.BOOLEAN;
      case "meta.lastmodified" -> ScimFilter.Kind.TIMESTAMP;
      default -> null;
    };
  }

  private static ScimFilter.Kind groupFilterKind(String attribute) {
    return switch (attribute) {
      case "id", "displayname", "externalid", "members.value", "members.display" ->
          ScimFilter.Kind.STRING;
      case "members" -> ScimFilter.Kind.MULTI;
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
    values.put("emails", emailEntries(user.getEmails()));
    // Literal dotted sub-attributes for plain filters (`groups.value eq ...`, `emails.type eq
    // ...`): every entry's sub-value, evaluated any-match by the filter (#9315 codex round 1).
    values.put("emails.type", emailSubValues(user.getEmails(), "type"));
    values.put("emails.primary", emailSubValues(user.getEmails(), "primary"));
    values.put("groups", refEntries(user.getGroups()));
    values.put("groups.value", refSubValues(user.getGroups(), "value"));
    values.put("groups.display", refSubValues(user.getGroups(), "display"));
    values.put("active", Boolean.valueOf(Boolean.TRUE.equals(user.getActive())));
    values.put(
        "meta.lastmodified", user.getMeta() == null ? null : user.getMeta().getLastModified());
    ScimEnterpriseUser enterprise = user.getEnterpriseUser();
    values.put("employeenumber", enterprise == null ? null : enterprise.getEmployeeNumber());
    values.put("costcenter", enterprise == null ? null : enterprise.getCostCenter());
    values.put("organization", enterprise == null ? null : enterprise.getOrganization());
    values.put("division", enterprise == null ? null : enterprise.getDivision());
    values.put("department", enterprise == null ? null : enterprise.getDepartment());
    ScimEnterpriseManager manager = enterprise == null ? null : enterprise.getManager();
    values.put("manager", managerEntryMap(manager));
    values.put("manager.value", manager == null ? null : manager.getValue());
    values.put("manager.displayname", manager == null ? null : manager.getDisplayName());
    return values;
  }

  /** Value-path entry map for the single-valued enterprise manager (keys: value/$ref/displayName). */
  private static Map<String, Object> managerEntryMap(ScimEnterpriseManager manager) {
    if (manager == null) {
      return Map.of();
    }
    Map<String, Object> entry = new HashMap<>();
    if (manager.getValue() != null) {
      entry.put("value", manager.getValue());
    }
    if (manager.getRef() != null) {
      entry.put("$ref", manager.getRef());
    }
    if (manager.getDisplayName() != null) {
      entry.put("displayname", manager.getDisplayName());
    }
    return entry;
  }

  private static Map<String, Object> groupFilterValues(ScimGroup group) {
    Map<String, Object> values = new HashMap<>();
    values.put("id", group.getId());
    values.put("displayname", group.getDisplayName());
    values.put("externalid", group.getExternalId());
    values.put("members", refEntries(group.getMembers()));
    values.put("members.value", refSubValues(group.getMembers(), "value"));
    values.put("members.display", refSubValues(group.getMembers(), "display"));
    values.put(
        "meta.lastmodified", group.getMeta() == null ? null : group.getMeta().getLastModified());
    return values;
  }

  /** Value-path entry maps for a user's emails (keys: type/value/primary). */
  private static List<Map<String, Object>> emailEntries(List<ScimEmail> emails) {
    List<Map<String, Object>> out = new ArrayList<>();
    if (emails != null) {
      for (ScimEmail email : emails) {
        if (email != null) {
          out.add(emailEntryMap(email));
        }
      }
    }
    return out;
  }

  /** Every email's {@code type} (or {@code primary}) sub-value, for dotted plain filters. */
  private static List<Object> emailSubValues(List<ScimEmail> emails, String subAttribute) {
    List<Object> out = new ArrayList<>();
    if (emails != null) {
      for (ScimEmail email : emails) {
        if (email != null) {
          out.add("primary".equals(subAttribute) ? email.getPrimary() : email.getType());
        }
      }
    }
    return out;
  }

  /** Every ref's {@code value} (or {@code display}) sub-value, for dotted plain filters. */
  private static List<Object> refSubValues(List<ScimGroupRef> refs, String subAttribute) {
    List<Object> out = new ArrayList<>();
    if (refs != null) {
      for (ScimGroupRef ref : refs) {
        if (ref != null) {
          out.add(
              "display".equals(subAttribute)
                  ? (ref.getDisplay() != null ? ref.getDisplay() : ref.getValue())
                  : ref.getValue());
        }
      }
    }
    return out;
  }

  /** Value-path entry maps for group/member references (keys: value/display). */
  private static List<Map<String, Object>> refEntries(List<ScimGroupRef> refs) {
    List<Map<String, Object>> out = new ArrayList<>();
    if (refs != null) {
      for (ScimGroupRef ref : refs) {
        if (ref != null) {
          out.add(refEntryMap(ref));
        }
      }
    }
    return out;
  }

  // ---------------------------------------------------------------------------------------------
  // Sorting (RFC 7644 section 3.4.2, #9242)
  // ---------------------------------------------------------------------------------------------

  private static final List<String> USER_SORT_ATTRIBUTES =
      List.of(
          "userName",
          "id",
          "displayName",
          "externalId",
          "emails.value",
          "active",
          "meta.lastModified",
          "employeeNumber",
          "costCenter",
          "organization",
          "division",
          "department",
          "manager.value");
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
          case "employeenumber" -> comparingString(user -> enterpriseScalar(user, "employeenumber"));
          case "costcenter" -> comparingString(user -> enterpriseScalar(user, "costcenter"));
          case "organization" -> comparingString(user -> enterpriseScalar(user, "organization"));
          case "division" -> comparingString(user -> enterpriseScalar(user, "division"));
          case "department" -> comparingString(user -> enterpriseScalar(user, "department"));
          case "manager.value" ->
              comparingString(
                  user ->
                      user.getEnterpriseUser() == null
                              || user.getEnterpriseUser().getManager() == null
                          ? null
                          : user.getEnterpriseUser().getManager().getValue());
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

  /** One scalar Enterprise User attribute of {@code user} (lower-cased field), or {@code null}. */
  private static String enterpriseScalar(ScimUser user, String field) {
    if (user.getEnterpriseUser() == null) {
      return null;
    }
    ScimEnterpriseUser enterprise = user.getEnterpriseUser();
    return switch (field) {
      case "employeenumber" -> enterprise.getEmployeeNumber();
      case "costcenter" -> enterprise.getCostCenter();
      case "organization" -> enterprise.getOrganization();
      case "division" -> enterprise.getDivision();
      case "department" -> enterprise.getDepartment();
      default -> null;
    };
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
        Object v = mapValueIgnoreCase(map, "value");
        if (v != null) {
          Object type = mapValueIgnoreCase(map, "type");
          Object primary = mapValueIgnoreCase(map, "primary");
          boolean isPrimary =
              Boolean.TRUE.equals(primary)
                  || (primary instanceof String text && text.equalsIgnoreCase("true"));
          out.add(
              new ScimEmail(
                  String.valueOf(v), type == null ? null : String.valueOf(type), isPrimary));
        }
      } else if (item != null) {
        out.add(new ScimEmail(String.valueOf(item), "work", Boolean.TRUE));
      }
    }
    return out;
  }

  private static List<String> refValues(Object value) {
    List<String> out = new ArrayList<>();
    for (Object item : asList(value)) {
      if (item instanceof Map<?, ?> map) {
        Object v = mapValueIgnoreCase(map, "value");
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
    recordUserMetadataQuietly(userName, externalId, null);
  }

  /**
   * Record a user's {@code externalId}, Enterprise User extension (#9365), and fresh {@code
   * meta.lastModified}. A full replace (PUT) that omits the extension clears it, exactly like an
   * omitted {@code externalId}.
   */
  private void recordUserMetadataQuietly(
      String userName, String externalId, ScimEnterpriseUser enterprise) {
    try {
      metadata.recordUser(userName, externalId, Instant.now(), enterpriseData(enterprise));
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
