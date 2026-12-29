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

package com.percussion.rest.scim;

import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * SCIM 2.0 bulk operations (#9242, parent #8977): {@code POST /scim/v2/Bulk} (RFC 7644 section
 * 3.7) supporting {@code POST}/{@code PUT}/{@code PATCH}/{@code DELETE} on {@code /Users} and
 * {@code /Groups} in one bounded request.
 *
 * <p>Bearer-token authenticated exactly like the Users/Groups resources. The request is rejected
 * before any operation runs when it exceeds the advertised bounds ({@link
 * ScimDiscovery#MAX_BULK_OPERATIONS} operations or {@link ScimDiscovery#MAX_BULK_PAYLOAD_SIZE}
 * request body bytes, {@code 413}), when {@code failOnErrors} is negative, or when it carries no
 * operations ({@code 400}). Otherwise operations run sequentially through the same adaptor
 * methods as the single-resource endpoints (so audit events, session revocation, and ETag
 * semantics are identical), and the {@code 200} BulkResponse reports a per-operation RFC 7644
 * status. {@code failOnErrors} (default {@code 1}; {@code 0} disables aborting) stops processing
 * once that many operations have failed; the failing operation is still reported and later
 * operations are not attempted.
 *
 * <p>A {@code POST} may carry a {@code bulkId}; later operations may reference the created
 * resource as {@code bulkId:{bulkId}} in the operation path ({@code /Users/bulkId:x}) or in any
 * id-carrying data position of a {@code groups}/{@code members} reference: {@code value},
 * {@code display}, or {@code $ref} (bare {@code bulkId:x} or the final segment of a resource URL
 * such as {@code ../Groups/bulkId:x}); a reference carried only by {@code $ref} also populates
 * {@code value} with the created id (#9297). The Enterprise User {@code manager} reference is
 * resolved the same way in its {@code value} and {@code $ref} positions on user create/replace
 * and in every user PATCH manager form (whole {@code manager}, {@code manager.value}/
 * {@code manager.$ref}, whole-extension and pathless bodies), so a {@code bulkId:*} manager
 * reference is never persisted literally (#9460). References must match the created resource type
 * and must name an earlier successful {@code POST}; anything else fails that operation with {@code
 * 400 invalidValue}. An operation {@code version} is passed through as the {@code If-Match}
 * precondition for {@code PUT}/{@code PATCH}/{@code DELETE}.
 */
@PSSiteManageBean(value = "restScimBulkResource")
@Path("/scim/v2/Bulk")
@XmlRootElement
@Tag(
    name = "SCIM 2.0 provisioning",
    description = "SCIM 2.0 bulk operations (Bearer token; SCIM error schema)")
public class ScimBulkResource {

  private static final Logger log = LogManager.getLogger(ScimBulkResource.class);

  /** SCIM-shaped mapper for payload-size measurement and operation data conversion. */
  private static final JsonMapper MAPPER =
      JsonMapper.builder().disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();

  private static final String USERS = "/Users";
  private static final String GROUPS = "/Groups";
  private static final String BULK_ID_PREFIX = "bulkId:";

  private final IScimProvisioningAdaptor adaptor;

  @Context private UriInfo uriInfo;

  public ScimBulkResource() {
    this.adaptor = null;
  }

  @Autowired
  public ScimBulkResource(IScimProvisioningAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @POST
  @Consumes({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Produces({ScimResponses.SCIM_JSON, MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Execute SCIM bulk operations",
      responses = {
        @ApiResponse(responseCode = "200", description = "BulkResponse with per-operation results"),
        @ApiResponse(responseCode = "400", description = "Invalid bulk request"),
        @ApiResponse(responseCode = "401", description = "Bearer token required"),
        @ApiResponse(responseCode = "413", description = "Bulk request exceeds advertised bounds")
      })
  public Response bulk(@HeaderParam("Authorization") String authorization, String rawBody) {
    try {
      IScimProvisioningAdaptor a = requireAdaptor();
      ScimTokenPrincipal principal = a.authenticate(authorization);
      a.requireScope(principal, ScimScopes.BULK);
      // Enforce the payload bound on the incoming bytes, before deserialization, so whitespace
      // or properties this server ignores cannot smuggle an oversized request past the limit
      // advertised in ServiceProviderConfig (#9242 review round 2).
      if (rawBody == null || rawBody.isBlank()) {
        throw ScimException.invalidValue("Bulk request body is required");
      }
      if (rawBody.getBytes(StandardCharsets.UTF_8).length > ScimDiscovery.MAX_BULK_PAYLOAD_SIZE) {
        throw new ScimException(
            413,
            null,
            "Bulk request exceeds the maximum payload size of "
                + ScimDiscovery.MAX_BULK_PAYLOAD_SIZE
                + " bytes");
      }
      ScimBulkRequest body = parseRequest(rawBody);
      validateRequest(body);
      int failOnErrors = body.getFailOnErrors() == null ? 1 : body.getFailOnErrors();
      List<ScimBulkOperationResult> results = new ArrayList<>();
      Map<String, CreatedRef> createdByBulkId = new LinkedHashMap<>();
      Set<String> definedBulkIds = new LinkedHashSet<>();
      int errorCount = 0;
      for (ScimBulkOperation op : body.getOperations()) {
        ScimBulkOperationResult result =
            executeOperation(a, principal, op, createdByBulkId, definedBulkIds);
        results.add(result);
        if (isError(result)) {
          errorCount++;
          if (failOnErrors > 0 && errorCount >= failOnErrors) {
            break;
          }
        }
      }
      ScimBulkResponse response = new ScimBulkResponse();
      response.setOperations(results);
      return Response.ok(response, ScimResponses.WIRE_JSON).build();
    } catch (ScimException e) {
      return ScimResponses.error(e);
    } catch (RuntimeException e) {
      return ScimResponses.serverError(e);
    }
  }

  /** A resource created earlier in the same bulk request, keyed by its client {@code bulkId}. */
  private record CreatedRef(String id, String resourceType) {}

  private void validateRequest(ScimBulkRequest body) {
    if (body == null || body.getOperations() == null || body.getOperations().isEmpty()) {
      throw ScimException.invalidValue("At least one bulk operation is required");
    }
    if (body.getFailOnErrors() != null && body.getFailOnErrors() < 0) {
      throw ScimException.invalidValue("failOnErrors must be >= 0");
    }
    if (body.getOperations().size() > ScimDiscovery.MAX_BULK_OPERATIONS) {
      throw new ScimException(
          413,
          null,
          "Bulk request exceeds the maximum of "
              + ScimDiscovery.MAX_BULK_OPERATIONS
              + " operations");
    }
  }

  private static ScimBulkRequest parseRequest(String rawBody) {
    try {
      return MAPPER.readValue(rawBody, ScimBulkRequest.class);
    } catch (RuntimeException e) {
      throw ScimException.invalidValue("Invalid bulk request body: " + e.getMessage());
    }
  }

  private ScimBulkOperationResult executeOperation(
      IScimProvisioningAdaptor a,
      ScimTokenPrincipal principal,
      ScimBulkOperation op,
      Map<String, CreatedRef> createdByBulkId,
      Set<String> definedBulkIds) {
    String method = op == null || op.getMethod() == null ? "" : op.getMethod().trim();
    ScimBulkOperationResult result = new ScimBulkOperationResult();
    result.setMethod(method.isEmpty() ? null : method.toUpperCase(Locale.ROOT));
    result.setBulkId(op == null ? null : op.getBulkId());
    try {
      if (op == null) {
        throw ScimException.invalidValue("Bulk operation is required");
      }
      switch (method.toUpperCase(Locale.ROOT)) {
        case "POST" -> executeCreate(a, principal, op, createdByBulkId, definedBulkIds, result);
        case "PUT" -> executeReplace(a, principal, op, createdByBulkId, result);
        case "PATCH" -> executePatch(a, principal, op, createdByBulkId, result);
        case "DELETE" -> executeDelete(a, principal, op, createdByBulkId, result);
        default -> throw ScimException.invalidValue("Unsupported bulk method: " + method);
      }
      return result;
    } catch (ScimException e) {
      result.setStatus(String.valueOf(e.getHttpStatus()));
      result.setResponse(e.toError());
      result.setLocation(null);
      return result;
    } catch (RuntimeException e) {
      log.error("SCIM bulk operation failure ({})", method, e);
      result.setStatus("500");
      result.setResponse(new ScimError(500, null, "Internal provisioning error"));
      result.setLocation(null);
      return result;
    }
  }

  private void executeCreate(
      IScimProvisioningAdaptor a,
      ScimTokenPrincipal principal,
      ScimBulkOperation op,
      Map<String, CreatedRef> createdByBulkId,
      Set<String> definedBulkIds,
      ScimBulkOperationResult result) {
    ParsedPath path = parsePath(op.getPath());
    a.requireScope(
        principal, path.isUser() ? ScimScopes.USERS_WRITE : ScimScopes.GROUPS_WRITE);
    if (path.idPart() != null) {
      throw ScimException.invalidPath("POST path must not include a resource id: " + op.getPath());
    }
    requireData(op);
    String bulkId = blankToNull(op.getBulkId());
    if (bulkId != null && !definedBulkIds.add(bulkId)) {
      throw ScimException.invalidValue("Duplicate bulkId: " + bulkId);
    }
    if (path.isUser()) {
      ScimUser user = convert(op.getData(), ScimUser.class, "user");
      resolveUserGroups(user, createdByBulkId);
      resolveEnterpriseManager(user, createdByBulkId);
      ScimUser created = a.createUser(user);
      applyUserMeta(created);
      result.setVersion(created == null || created.getMeta() == null ? null : created.getMeta().getVersion());
      registerCreated(createdByBulkId, bulkId, created == null ? null : created.getId(), "User");
      result.setStatus("201");
      result.setLocation(locationFor("User", created == null ? null : created.getId()));
      result.setResponse(created);
    } else {
      ScimGroup group = convert(op.getData(), ScimGroup.class, "group");
      resolveGroupMembers(group, createdByBulkId);
      ScimGroup created = a.createGroup(group);
      applyGroupMeta(created);
      result.setVersion(created == null || created.getMeta() == null ? null : created.getMeta().getVersion());
      registerCreated(createdByBulkId, bulkId, created == null ? null : created.getId(), "Group");
      result.setStatus("201");
      result.setLocation(locationFor("Group", created == null ? null : created.getId()));
      result.setResponse(created);
    }
  }

  private void executeReplace(
      IScimProvisioningAdaptor a,
      ScimTokenPrincipal principal,
      ScimBulkOperation op,
      Map<String, CreatedRef> createdByBulkId,
      ScimBulkOperationResult result) {
    ParsedPath path = parsePath(op.getPath());
    a.requireScope(
        principal, path.isUser() ? ScimScopes.USERS_WRITE : ScimScopes.GROUPS_WRITE);
    String id = requireId(path, op, createdByBulkId);
    requireData(op);
    if (path.isUser()) {
      ScimUser user = convert(op.getData(), ScimUser.class, "user");
      resolveUserGroups(user, createdByBulkId);
      resolveEnterpriseManager(user, createdByBulkId);
      ScimUser replaced = a.replaceUser(id, user, op.getVersion());
      applyUserMeta(replaced);
      result.setVersion(replaced == null || replaced.getMeta() == null ? null : replaced.getMeta().getVersion());
      result.setStatus("200");
      result.setLocation(locationFor("User", id));
      result.setResponse(replaced);
    } else {
      ScimGroup group = convert(op.getData(), ScimGroup.class, "group");
      resolveGroupMembers(group, createdByBulkId);
      ScimGroup replaced = a.replaceGroup(id, group, op.getVersion());
      applyGroupMeta(replaced);
      result.setVersion(replaced == null || replaced.getMeta() == null ? null : replaced.getMeta().getVersion());
      result.setStatus("200");
      result.setLocation(locationFor("Group", id));
      result.setResponse(replaced);
    }
  }

  private void executePatch(
      IScimProvisioningAdaptor a,
      ScimTokenPrincipal principal,
      ScimBulkOperation op,
      Map<String, CreatedRef> createdByBulkId,
      ScimBulkOperationResult result) {
    ParsedPath path = parsePath(op.getPath());
    a.requireScope(
        principal, path.isUser() ? ScimScopes.USERS_WRITE : ScimScopes.GROUPS_WRITE);
    String id = requireId(path, op, createdByBulkId);
    requireData(op);
    List<ScimPatchOp> ops = patchOperations(op.getData());
    resolvePatchReferences(path, ops, createdByBulkId);
    if (path.isUser()) {
      applyUserPatchResult(a.patchUser(id, ops, op.getVersion()), id, result);
    } else {
      applyGroupPatchResult(a.patchGroup(id, ops, op.getVersion()), id, result);
    }
  }

  /**
   * Resolves {@code bulkId:*} references in each PATCH operation's value for the target collection
   * (group members when patching a group, group refs or enterprise manager when patching a user).
   */
  private static void resolvePatchReferences(
      ParsedPath path, List<ScimPatchOp> ops, Map<String, CreatedRef> createdByBulkId) {
    for (ScimPatchOp patchOp : ops) {
      if (patchOp == null) {
        continue;
      }
      String patchPath = patchOp.getPath() == null ? "" : patchOp.getPath().trim();
      if (path.isUser() && patchPath.equalsIgnoreCase("groups")) {
        patchOp.setValue(resolveRefValue(patchOp.getValue(), "Group", createdByBulkId));
      } else if (!path.isUser() && patchPath.equalsIgnoreCase("members")) {
        patchOp.setValue(resolveRefValue(patchOp.getValue(), "User", createdByBulkId));
      } else if (path.isUser()) {
        resolvePatchManagerValue(patchOp, patchPath, createdByBulkId);
      }
    }
  }

  /** Applies meta/location/version and the {@code 200} status for a patched user result. */
  private void applyUserPatchResult(
      ScimUser patched, String id, ScimBulkOperationResult result) {
    applyUserMeta(patched);
    result.setVersion(
        patched == null || patched.getMeta() == null ? null : patched.getMeta().getVersion());
    result.setStatus("200");
    result.setLocation(locationFor("User", id));
    result.setResponse(patched);
  }

  /** Applies meta/location/version and the {@code 200} status for a patched group result. */
  private void applyGroupPatchResult(
      ScimGroup patched, String id, ScimBulkOperationResult result) {
    applyGroupMeta(patched);
    result.setVersion(
        patched == null || patched.getMeta() == null ? null : patched.getMeta().getVersion());
    result.setStatus("200");
    result.setLocation(locationFor("Group", id));
    result.setResponse(patched);
  }

  private void executeDelete(
      IScimProvisioningAdaptor a,
      ScimTokenPrincipal principal,
      ScimBulkOperation op,
      Map<String, CreatedRef> createdByBulkId,
      ScimBulkOperationResult result) {
    ParsedPath path = parsePath(op.getPath());
    a.requireScope(
        principal, path.isUser() ? ScimScopes.USERS_WRITE : ScimScopes.GROUPS_WRITE);
    String id = requireId(path, op, createdByBulkId);
    if (path.isUser()) {
      a.deleteUser(id, op.getVersion());
      result.setLocation(locationFor("User", id));
    } else {
      a.deleteGroup(id, op.getVersion());
      result.setLocation(locationFor("Group", id));
    }
    result.setStatus("204");
    result.setResponse(null);
  }

  // ---------------------------------------------------------------------------------------------
  // Path and bulkId reference resolution
  // ---------------------------------------------------------------------------------------------

  /** Parsed bulk operation path: a known collection plus an optional raw id segment. */
  private record ParsedPath(boolean isUser, String idPart) {}

  private static ParsedPath parsePath(String rawPath) {
    if (rawPath == null || rawPath.isBlank()) {
      throw ScimException.invalidPath("Bulk operation path is required");
    }
    String path = rawPath.trim();
    if (path.startsWith("/")) {
      path = path.substring(1);
    }
    if (path.toLowerCase(Locale.ROOT).startsWith("scim/v2/")) {
      path = path.substring("scim/v2/".length());
    }
    String[] parts = path.split("/", -1);
    boolean isUser;
    if (parts[0].equalsIgnoreCase("Users")) {
      isUser = true;
    } else if (parts[0].equalsIgnoreCase("Groups")) {
      isUser = false;
    } else {
      throw ScimException.invalidPath("Unsupported bulk path: " + rawPath);
    }
    if (parts.length == 1) {
      return new ParsedPath(isUser, null);
    }
    if (parts.length == 2 && !parts[1].isBlank()) {
      return new ParsedPath(isUser, percentDecode(parts[1].trim()));
    }
    throw ScimException.invalidPath("Unsupported bulk path: " + rawPath);
  }

  private static String requireId(
      ParsedPath path, ScimBulkOperation op, Map<String, CreatedRef> createdByBulkId) {
    if (path.idPart() == null) {
      throw ScimException.invalidPath(
          "Bulk " + op.getMethod() + " path must include a resource id: " + op.getPath());
    }
    return resolveId(path.idPart(), path.isUser() ? "User" : "Group", createdByBulkId);
  }

  private static String resolveId(
      String value, String expectedType, Map<String, CreatedRef> createdByBulkId) {
    String bulkId = bulkIdOf(value);
    if (bulkId == null) {
      return value;
    }
    return resolveBulkId(bulkId, expectedType, createdByBulkId);
  }

  private static String resolveBulkId(
      String bulkId, String expectedType, Map<String, CreatedRef> createdByBulkId) {
    CreatedRef created = createdByBulkId.get(bulkId);
    if (created == null) {
      throw ScimException.invalidValue("Unresolved bulkId: " + bulkId);
    }
    if (!expectedType.equals(created.resourceType())) {
      throw ScimException.invalidValue(
          "bulkId " + bulkId + " references a " + created.resourceType() + ", not a " + expectedType);
    }
    return created.id();
  }

  /** The {@code bulkId} named by a {@code bulkId:*} reference (colon may arrive URL-encoded). */
  private static String bulkIdOf(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    String normalized = trimmed.replaceFirst("(?i)^bulkId%3A", BULK_ID_PREFIX);
    if (normalized.length() > BULK_ID_PREFIX.length()
        && normalized.regionMatches(true, 0, BULK_ID_PREFIX, 0, BULK_ID_PREFIX.length())) {
      return normalized.substring(BULK_ID_PREFIX.length()).trim();
    }
    return null;
  }

  private static void registerCreated(
      Map<String, CreatedRef> createdByBulkId, String bulkId, String id, String resourceType) {
    if (bulkId != null && id != null) {
      createdByBulkId.put(bulkId, new CreatedRef(id, resourceType));
    }
  }

  private void resolveUserGroups(ScimUser user, Map<String, CreatedRef> createdByBulkId) {
    if (user == null || user.getGroups() == null) {
      return;
    }
    for (ScimGroupRef ref : user.getGroups()) {
      resolveGroupRef(ref, "Group", createdByBulkId);
    }
  }

  private void resolveGroupMembers(ScimGroup group, Map<String, CreatedRef> createdByBulkId) {
    if (group == null || group.getMembers() == null) {
      return;
    }
    for (ScimGroupRef ref : group.getMembers()) {
      resolveGroupRef(ref, "User", createdByBulkId);
    }
  }

  /**
   * Resolves {@code bulkId:*} references in the Enterprise User {@code manager} of a user being
   * created/replaced in bulk (#9460): {@code manager.value} (bare {@code bulkId:x} or a resource
   * URL whose final segment is {@code bulkId:x}) and {@code manager.$ref}, reusing the group/member
   * machinery. A reference carried only by {@code $ref} also populates {@code value}. Unresolvable
   * or type-mismatched references fail the operation with {@code 400 invalidValue} instead of
   * persisting the literal token.
   */
  private static void resolveEnterpriseManager(
      ScimUser user, Map<String, CreatedRef> createdByBulkId) {
    ScimEnterpriseUser enterprise = user == null ? null : user.getEnterpriseUser();
    if (enterprise == null) {
      return;
    }
    ScimEnterpriseManager manager = enterprise.getManager();
    if (manager == null) {
      return;
    }
    String resolvedValue = resolvedIdOf(manager.getValue(), "User", createdByBulkId);
    if (resolvedValue != null) {
      manager.setValue(resolvedValue);
    }
    ResolvedRefValue resolvedRef = resolveRefString(manager.getRef(), "User", createdByBulkId);
    if (resolvedRef != null) {
      manager.setRef(resolvedRef.value());
      if (manager.getValue() == null || manager.getValue().isBlank()) {
        manager.setValue(resolvedRef.id());
      }
    }
  }

  /**
   * Resolves {@code bulkId:*} manager references in one user PATCH operation (#9460). Covers the
   * whole-{@code manager} forms (object or bare string), the {@code manager.value} /
   * {@code manager.$ref} sub-attribute paths (plain or schema-qualified), the whole-extension
   * body addressed by the enterprise URN, and pathless bodies whose attributes may be plain,
   * schema-qualified, or the extension URN itself. Filtered manager paths are left untouched:
   * the adaptor rejects them, so no literal can be persisted through them.
   */
  private static void resolvePatchManagerValue(
      ScimPatchOp patchOp, String patchPath, Map<String, CreatedRef> createdByBulkId) {
    if (patchPath.equalsIgnoreCase(ScimEnterpriseUser.SCHEMA)) {
      patchOp.setValue(resolveEnterpriseExtensionValue(patchOp.getValue(), createdByBulkId));
      return;
    }
    if (patchPath.isEmpty()) {
      if (patchOp.getValue() instanceof Map<?, ?> attributes) {
        patchOp.setValue(resolvePathlessManagerValue(attributes, createdByBulkId));
      }
      return;
    }
    if (patchPath.contains("[")) {
      return;
    }
    String attribute = patchAttributeOf(patchPath);
    if (attribute.equals("manager")) {
      patchOp.setValue(resolveManagerPatchValue(patchOp.getValue(), createdByBulkId));
    } else if (attribute.startsWith("manager.")) {
      patchOp.setValue(
          resolveManagerSubAttributeValue(
              patchOp.getValue(), attribute.substring("manager.".length()), createdByBulkId));
    }
  }

  /** Resolves manager sub-attribute scalar PATCH values ({@code manager.value} / {@code manager.$ref}). */
  private static Object resolveManagerSubAttributeValue(
      Object value, String subAttribute, Map<String, CreatedRef> createdByBulkId) {
    if (!(value instanceof String text)) {
      return value;
    }
    if (subAttribute.equals("value")) {
      String resolved = resolvedIdOf(text, "User", createdByBulkId);
      return resolved == null ? value : resolved;
    }
    if (subAttribute.equals("$ref")) {
      ResolvedRefValue resolved = resolveRefString(text, "User", createdByBulkId);
      return resolved == null ? value : resolved.value();
    }
    return value;
  }

  /** Resolves the {@code manager} entry of a whole-extension PATCH value map (any key casing). */
  private static Object resolveEnterpriseExtensionValue(
      Object value, Map<String, CreatedRef> createdByBulkId) {
    if (!(value instanceof Map<?, ?> attributes)) {
      return value;
    }
    Map<Object, Object> copy = new LinkedHashMap<>();
    for (Map.Entry<?, ?> entry : attributes.entrySet()) {
      Object entryValue = entry.getValue();
      if (patchAttributeOf(String.valueOf(entry.getKey())).equals("manager")) {
        entryValue = resolveManagerPatchValue(entryValue, createdByBulkId);
      }
      copy.put(entry.getKey(), entryValue);
    }
    return copy;
  }

  /** Resolves manager references carried by a pathless PATCH attribute map. */
  private static Object resolvePathlessManagerValue(
      Map<?, ?> attributes, Map<String, CreatedRef> createdByBulkId) {
    Map<Object, Object> copy = new LinkedHashMap<>();
    for (Map.Entry<?, ?> entry : attributes.entrySet()) {
      String key = String.valueOf(entry.getKey()).trim();
      Object entryValue = entry.getValue();
      if (key.equalsIgnoreCase(ScimEnterpriseUser.SCHEMA)) {
        entryValue = resolveEnterpriseExtensionValue(entryValue, createdByBulkId);
      } else {
        String attribute = patchAttributeOf(key);
        if (attribute.equals("manager")) {
          entryValue = resolveManagerPatchValue(entryValue, createdByBulkId);
        } else if (attribute.startsWith("manager.")) {
          entryValue =
              resolveManagerSubAttributeValue(
                  entryValue, attribute.substring("manager.".length()), createdByBulkId);
        }
      }
      copy.put(entry.getKey(), entryValue);
    }
    return copy;
  }

  /**
   * Resolves one whole-{@code manager} PATCH value (bare string or object map): {@code value} and
   * {@code $ref} entries (any casing) are resolved like {@link #resolveEnterpriseManager}, and a
   * map carried only by {@code $ref} gains a {@code value} with the created id.
   */
  private static Object resolveManagerPatchValue(
      Object value, Map<String, CreatedRef> createdByBulkId) {
    if (value instanceof String text) {
      String resolved = resolvedIdOf(text, "User", createdByBulkId);
      return resolved == null ? value : resolved;
    }
    if (!(value instanceof Map<?, ?> map)) {
      return value;
    }
    Map<Object, Object> copy = new LinkedHashMap<>();
    for (Map.Entry<?, ?> entry : map.entrySet()) {
      copy.put(entry.getKey(), entry.getValue());
    }
    Object valueKey = null;
    Object currentValue = null;
    String refOnlyId = null;
    for (Map.Entry<Object, Object> entry : copy.entrySet()) {
      String sub = String.valueOf(entry.getKey()).trim().toLowerCase(Locale.ROOT);
      if (sub.equals("value") && entry.getValue() instanceof String text) {
        valueKey = entry.getKey();
        currentValue = entry.getValue();
        String resolved = resolvedIdOf(text, "User", createdByBulkId);
        if (resolved != null) {
          entry.setValue(resolved);
          currentValue = resolved;
        }
      } else if (sub.equals("$ref") && entry.getValue() instanceof String text) {
        ResolvedRefValue resolvedRef = resolveRefString(text, "User", createdByBulkId);
        if (resolvedRef != null) {
          entry.setValue(resolvedRef.value());
          if (!(currentValue instanceof String current) || current.isBlank()) {
            refOnlyId = resolvedRef.id();
          }
        }
      }
    }
    boolean valueBlank =
        currentValue == null
            || (currentValue instanceof String current && current.isBlank());
    if (refOnlyId != null && valueBlank) {
      // Applied after the loop so adding a new "value" key cannot invalidate the iteration;
      // a blank existing value entry under another casing of the key is reused when present, and
      // a non-blank value seen after the $ref entry is never overwritten.
      copy.put(valueKey != null ? valueKey : "value", refOnlyId);
    }
    return copy;
  }

  /** Lower-cased attribute named by a PATCH path/key, with any schema-URN prefix stripped. */
  private static String patchAttributeOf(String rawPath) {
    String path = rawPath == null ? "" : rawPath.trim();
    int colon = path.lastIndexOf(':');
    String attribute = colon >= 0 ? path.substring(colon + 1) : path;
    return attribute.trim().toLowerCase(Locale.ROOT);
  }

  /**
   * Resolves {@code bulkId:*} references in every id-carrying position of one group/member
   * reference (#9297): {@code value}, {@code $ref}, and the {@code display} mirror. A reference
   * carried only by {@code $ref} also populates {@code value} with the created id, because the
   * provisioning adaptor reads membership ids from {@code value} alone.
   */
  private static void resolveGroupRef(
      ScimGroupRef ref, String expectedType, Map<String, CreatedRef> createdByBulkId) {
    if (ref == null) {
      return;
    }
    String resolvedValue = resolvedIdOf(ref.getValue(), expectedType, createdByBulkId);
    if (resolvedValue != null) {
      ref.setValue(resolvedValue);
    }
    ResolvedRefValue resolvedRef = resolveRefString(ref.getRef(), expectedType, createdByBulkId);
    if (resolvedRef != null) {
      ref.setRef(resolvedRef.value());
      if (ref.getValue() == null || ref.getValue().isBlank()) {
        ref.setValue(resolvedRef.id());
      }
    }
    String displayBulkId = bulkIdOf(ref.getDisplay());
    if (displayBulkId != null) {
      ref.setDisplay(resolveBulkId(displayBulkId, expectedType, createdByBulkId));
    }
  }

  /**
   * Replaces {@code bulkId:*} references in a PATCH {@code groups}/{@code members} value (a scalar,
   * a list, or a list of {@code {"value": ...}} maps) with the created resource ids. Map entries
   * also resolve {@code $ref} and {@code display} positions (#9297), and a map carried only by
   * {@code $ref} gains a {@code value} with the created id (the adaptor reads {@code value} alone).
   */
  private static Object resolveRefValue(
      Object value, String expectedType, Map<String, CreatedRef> createdByBulkId) {
    if (value instanceof String text) {
      String resolved = resolvedIdOf(text, expectedType, createdByBulkId);
      return resolved == null ? value : resolved;
    }
    if (value instanceof List<?> list) {
      List<Object> resolved = new ArrayList<>(list.size());
      for (Object item : list) {
        resolved.add(resolveRefValue(item, expectedType, createdByBulkId));
      }
      return resolved;
    }
    if (value instanceof Map<?, ?> map) {
      return resolveRefMapValue(map, expectedType, createdByBulkId);
    }
    return value;
  }

  /** Resolves the {@code value}/{@code display}/{@code $ref} entries of one PATCH ref map. */
  private static Map<Object, Object> resolveRefMapValue(
      Map<?, ?> map, String expectedType, Map<String, CreatedRef> createdByBulkId) {
    Map<Object, Object> copy = new LinkedHashMap<>(map);
    Object refValue = copy.get("value");
    if (refValue instanceof String text) {
      String resolved = resolvedIdOf(text, expectedType, createdByBulkId);
      if (resolved != null) {
        copy.put("value", resolved);
      }
    }
    Object display = copy.get("display");
    if (display instanceof String text) {
      String displayBulkId = bulkIdOf(text);
      if (displayBulkId != null) {
        copy.put("display", resolveBulkId(displayBulkId, expectedType, createdByBulkId));
      }
    }
    Object refEntry = copy.get("$ref");
    if (refEntry instanceof String text) {
      ResolvedRefValue resolvedRef = resolveRefString(text, expectedType, createdByBulkId);
      if (resolvedRef != null) {
        copy.put("$ref", resolvedRef.value());
        Object currentValue = copy.get("value");
        if (!(currentValue instanceof String current) || current.isBlank()) {
          copy.put("value", resolvedRef.id());
        }
      }
    }
    return copy;
  }

  /**
   * The created id named by an id value carrying a {@code bulkId:*} reference — bare ({@code
   * bulkId:x}) or as the final segment of a resource URL ({@code ../Groups/bulkId:x}) — or {@code
   * null} when the value carries no bulkId token.
   */
  private static String resolvedIdOf(
      String raw, String expectedType, Map<String, CreatedRef> createdByBulkId) {
    String bulkId = bulkIdOf(raw);
    if (bulkId != null) {
      return resolveBulkId(bulkId, expectedType, createdByBulkId);
    }
    ResolvedRefValue resolved = resolveRefString(raw, expectedType, createdByBulkId);
    return resolved == null ? null : resolved.id();
  }

  /** A {@code $ref} string with its {@code bulkId:*} token replaced, plus the created id. */
  private record ResolvedRefValue(String value, String id) {}

  /**
   * Resolves a {@code bulkId:*} token inside a {@code $ref} string (#9297): either the whole value
   * ({@code bulkId:x}, the complete remainder is the bulkId) or the final path segment of a
   * resource URL ({@code ../Groups/bulkId:x}, {@code https://host/scim/v2/Users/bulkId:x}). Only
   * the URL path is inspected; any query/fragment suffix passes through unchanged. The token is
   * replaced in place (percent-encoded in URL form, raw in bare form) so the surrounding URL shape
   * survives. Returns {@code null}
   * when the string carries no bulkId token; fails the operation with {@code 400 invalidValue}
   * when the token names no earlier created resource, or when a {@code Users}/{@code Groups}
   * collection segment disagrees with the expected type.
   */
  private static ResolvedRefValue resolveRefString(
      String ref, String expectedType, Map<String, CreatedRef> createdByBulkId) {
    if (ref == null) {
      return null;
    }
    String trimmed = ref.trim();
    // A bare reference is a JSON literal: the complete remainder is the bulkId (it may contain
    // '/', '?', or '#'), so recognize it before any URL path/query splitting.
    String bareBulkId = bulkIdOf(trimmed);
    if (bareBulkId != null) {
      String id = resolveBulkId(bareBulkId, expectedType, createdByBulkId);
      return new ResolvedRefValue(id, id);
    }
    // Only the URL path carries a resource reference; query/fragment content is left untouched.
    int pathEnd = urlPathEnd(trimmed);
    String pathPart = trimmed.substring(0, pathEnd);
    BulkIdToken token = bulkIdTokenIn(pathPart);
    if (token == null) {
      return null;
    }
    // Only a token occupying the final path segment references the resource itself; an
    // intermediate segment (for example /Groups/bulkId:g1/members) is not a membership
    // reference to the created resource and passes through untouched.
    if (token.urlForm() && token.end() != pathPart.length()) {
      return null;
    }
    if (token.collectionType() != null && !token.collectionType().equals(expectedType)) {
      throw ScimException.invalidValue(
          "bulkId reference "
              + trimmed
              + " references a "
              + token.collectionType()
              + ", not a "
              + expectedType);
    }
    // URL-form tokens arrive percent-encoded (a bulkId containing '/' or ' ' is sent as %2F/%20);
    // decode before the raw-keyed lookup. Bare tokens are JSON literals and stay as-is.
    String bulkId = token.urlForm() ? percentDecodeLenient(token.bulkId()) : token.bulkId();
    String id = resolveBulkId(bulkId, expectedType, createdByBulkId);
    String replacement = token.urlForm() ? encodePathSegment(id) : id;
    String resolvedPath =
        pathPart.substring(0, token.start())
            + replacement
            + pathPart.substring(token.end());
    return new ResolvedRefValue(resolvedPath + trimmed.substring(pathEnd), id);
  }

  /** A located {@code bulkId:*} token inside a {@code $ref} string. */
  private record BulkIdToken(
      int start, int end, String bulkId, String collectionType, boolean urlForm) {}

  /**
   * Finds the first {@code bulkId:*} token (colon literal or {@code %3A}) at the start of the
   * string or immediately after a {@code /}. A bare token (at the start) runs to the end of the
   * string; a URL-form token runs to the next {@code /} or whitespace. {@code collectionType} is
   * the {@code User}/{@code Group} named by
   * the preceding path segment when it is {@code Users}/{@code Groups}, else {@code null}.
   */
  private static BulkIdToken bulkIdTokenIn(String ref) {
    for (int i = 0; i < ref.length(); i++) {
      if (i > 0 && ref.charAt(i - 1) != '/') {
        continue;
      }
      int prefixLength = bulkIdPrefixLengthAt(ref, i);
      if (prefixLength == 0) {
        continue;
      }
      int tokenStart = i;
      int bulkIdStart = i + prefixLength;
      // A bare reference (token at the string start) names the whole remainder as the bulkId —
      // it may itself contain '/'. URL-form tokens run to the next segment delimiter.
      int tokenEnd = tokenStart == 0 ? ref.length() : bulkIdStart;
      while (tokenEnd < ref.length()) {
        char c = ref.charAt(tokenEnd);
        if (c == '/' || c == '?' || c == '#' || Character.isWhitespace(c)) {
          break;
        }
        tokenEnd++;
      }
      String bulkId = ref.substring(bulkIdStart, tokenEnd).trim();
      if (bulkId.isEmpty()) {
        return null;
      }
      boolean urlForm = tokenStart > 0;
      String collectionType = urlForm ? collectionTypeBefore(ref, tokenStart - 1) : null;
      return new BulkIdToken(tokenStart, tokenEnd, bulkId, collectionType, urlForm);
    }
    return null;
  }

  /**
   * Percent-decodes a URL-form bulkId token; malformed escapes keep the raw token, which then
   * fails the lookup as an unresolved reference ({@code 400 invalidValue}).
   */
  private static String percentDecodeLenient(String encoded) {
    if (!encoded.contains("%")) {
      return encoded;
    }
    try {
      return percentDecode(encoded);
    } catch (RuntimeException e) {
      return encoded;
    }
  }

  /** Length of the {@code bulkId:} / {@code bulkId%3A} prefix at {@code index}, else {@code 0}. */
  private static int bulkIdPrefixLengthAt(String ref, int index) {
    if (ref.regionMatches(true, index, BULK_ID_PREFIX, 0, BULK_ID_PREFIX.length())) {
      return BULK_ID_PREFIX.length();
    }
    if (ref.regionMatches(true, index, "bulkId%3A", 0, "bulkId%3A".length())) {
      return "bulkId%3A".length();
    }
    return 0;
  }

  /** End index of the URL path part (first {@code ?} or {@code #}, else the string length). */
  private static int urlPathEnd(String ref) {
    int query = ref.indexOf('?');
    int fragment = ref.indexOf('#');
    if (query < 0) {
      return fragment < 0 ? ref.length() : fragment;
    }
    return fragment < 0 ? query : Math.min(query, fragment);
  }

  /** The {@code User}/{@code Group} named by the path segment ending at {@code slashIndex}. */
  private static String collectionTypeBefore(String ref, int slashIndex) {
    int segmentStart = ref.lastIndexOf('/', slashIndex - 1) + 1;
    String segment = ref.substring(segmentStart, slashIndex);
    if (segment.equalsIgnoreCase("Users")) {
      return "User";
    }
    if (segment.equalsIgnoreCase("Groups")) {
      return "Group";
    }
    return null;
  }

  // ---------------------------------------------------------------------------------------------
  // Data conversion
  // ---------------------------------------------------------------------------------------------

  private static void requireData(ScimBulkOperation op) {
    if (op.getData() == null) {
      throw ScimException.invalidValue(
          "Bulk " + op.getMethod() + " requires a data payload for path: " + op.getPath());
    }
  }

  private static <T> T convert(Object data, Class<T> type, String what) {
    if (type.isInstance(data)) {
      return type.cast(data);
    }
    try {
      T converted = MAPPER.convertValue(data, type);
      if (converted == null) {
        throw ScimException.invalidValue("Invalid bulk " + what + " data");
      }
      return converted;
    } catch (ScimException e) {
      throw e;
    } catch (RuntimeException e) {
      throw ScimException.invalidValue("Invalid bulk " + what + " data: " + e.getMessage());
    }
  }

  private static List<ScimPatchOp> patchOperations(Object data) {
    if (data instanceof ScimPatchRequest patchRequest) {
      return patchRequest.getOperations();
    }
    if (data instanceof Map<?, ?> map) {
      Object ops = map.containsKey("Operations") ? map.get("Operations") : map.get("operations");
      if (ops instanceof List<?> list) {
        List<ScimPatchOp> out = new ArrayList<>(list.size());
        for (Object item : list) {
          out.add(convert(item, ScimPatchOp.class, "PATCH operation"));
        }
        if (!out.isEmpty()) {
          return out;
        }
      }
    }
    List<ScimPatchOp> ops = convert(data, ScimPatchRequest.class, "PATCH").getOperations();
    if (ops == null || ops.isEmpty()) {
      throw ScimException.invalidValue("PATCH bulk operation requires at least one operation");
    }
    return ops;
  }

  // ---------------------------------------------------------------------------------------------
  // Meta / location helpers (mirrors ScimUsersResource / ScimGroupsResource)
  // ---------------------------------------------------------------------------------------------

  private void applyUserMeta(ScimUser user) {
    if (user == null) {
      return;
    }
    ScimMeta meta = user.getMeta();
    if (meta == null) {
      meta = new ScimMeta();
      user.setMeta(meta);
    }
    meta.setResourceType("User");
    meta.setVersion(ScimEtag.forUser(user));
    String location = locationFor("User", user.getId());
    if (location != null) {
      meta.setLocation(location);
    }
  }

  private void applyGroupMeta(ScimGroup group) {
    if (group == null) {
      return;
    }
    ScimMeta meta = group.getMeta();
    if (meta == null) {
      meta = new ScimMeta();
      group.setMeta(meta);
    }
    meta.setResourceType("Group");
    meta.setVersion(ScimEtag.forGroup(group));
    String location = locationFor("Group", group.getId());
    if (location != null) {
      meta.setLocation(location);
    }
  }

  private String locationFor(String resourceType, String id) {
    String relative = ("/Users".equals(resourceType) || "User".equals(resourceType) ? USERS : GROUPS)
        + (id == null ? "" : "/" + encodePathSegment(id));
    if (uriInfo == null) {
      return relative;
    }
    try {
      return uriInfo.getBaseUri().resolve("scim/v2" + relative).toString();
    } catch (RuntimeException e) {
      return relative;
    }
  }

  /** Percent-encodes one path segment for a location URI (space as {@code %20}, never {@code +}). */
  private static String encodePathSegment(String segment) {
    StringBuilder out = new StringBuilder(segment.length());
    for (byte b : segment.getBytes(StandardCharsets.UTF_8)) {
      int c = b & 0xFF;
      boolean unreserved =
          (c >= 'A' && c <= 'Z')
              || (c >= 'a' && c <= 'z')
              || (c >= '0' && c <= '9')
              || c == '-'
              || c == '.'
              || c == '_'
              || c == '~';
      if (unreserved) {
        out.append((char) c);
      } else {
        out.append('%').append(String.format("%02X", c));
      }
    }
    return out.toString();
  }

  /**
   * Percent-decodes one bulk path id segment (a JSON body path, not a request URI, so JAX-RS has
   * not decoded it). {@code +} stays a literal plus, unlike form decoding; malformed escapes or
   * invalid UTF-8 fail the operation with {@code 400 invalidPath}.
   */
  private static String percentDecode(String segment) {
    java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream(segment.length());
    for (int i = 0; i < segment.length(); ) {
      char c = segment.charAt(i);
      if (c == '%') {
        if (i + 2 >= segment.length()) {
          throw ScimException.invalidPath("Malformed percent-encoding in bulk path: " + segment);
        }
        int hi = Character.digit(segment.charAt(i + 1), 16);
        int lo = Character.digit(segment.charAt(i + 2), 16);
        if (hi < 0 || lo < 0) {
          throw ScimException.invalidPath("Malformed percent-encoding in bulk path: " + segment);
        }
        bytes.write((hi << 4) + lo);
        i += 3;
      } else {
        // Encode whole code points so supplementary characters (surrogate pairs) survive.
        int codePoint = segment.codePointAt(i);
        byte[] encoded =
            new String(Character.toChars(codePoint)).getBytes(StandardCharsets.UTF_8);
        bytes.write(encoded, 0, encoded.length);
        i += Character.charCount(codePoint);
      }
    }
    try {
      return StandardCharsets.UTF_8
          .newDecoder()
          .onMalformedInput(java.nio.charset.CodingErrorAction.REPORT)
          .onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPORT)
          .decode(java.nio.ByteBuffer.wrap(bytes.toByteArray()))
          .toString();
    } catch (java.nio.charset.CharacterCodingException e) {
      throw ScimException.invalidPath("Malformed percent-encoding in bulk path: " + segment);
    }
  }

  private static boolean isError(ScimBulkOperationResult result) {
    String status = result.getStatus();
    if (status == null) {
      return true;
    }
    try {
      return Integer.parseInt(status) >= 400;
    } catch (NumberFormatException e) {
      return true;
    }
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }

  private IScimProvisioningAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new ScimException(503, null, "SCIM provisioning adaptor not configured");
    }
    return adaptor;
  }
}
