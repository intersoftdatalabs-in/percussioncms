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

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import java.util.regex.Pattern;

/**
 * RFC 7644 section 3.9 {@code attributes} / {@code excludedAttributes} response projection (#9275,
 * parent #8977).
 *
 * <p>Parsing is fail-fast and bounded in the same spirit as {@code ScimFilter}: malformed names
 * (empty comma-separated tokens, leading/trailing/doubled dots, bracket value-paths, whitespace
 * inside a name, more than one dot separator, over-long input) fail with {@code 400 invalidValue}
 * and a generic detail that never echoes the offending token. Well-formed names this server does
 * not support (for example {@code name.givenName}, {@code password}, or names qualified with a
 * different schema URN) are ignored, so an IdP that asks for standard SCIM attributes this lean
 * server does not store still receives the minimum set plus whatever supported attributes it
 * named. {@code password} is write-only and is never retained by any projection.
 *
 * <p>Semantics: {@code schemas} and {@code id} are the minimum ("always") set and are retained in
 * every mode, even when {@code excludedAttributes} names them. When {@code attributes} is
 * supplied it takes precedence and {@code excludedAttributes} is ignored entirely (issue #9275;
 * RFC 7644 declares the two mutually exclusive). A bare complex attribute ({@code emails})
 * retains/removes the whole attribute; a dotted name ({@code emails.value}, {@code
 * meta.lastModified}) retains/removes only that sub-attribute. Attribute names, sub-attribute
 * names, and schema-URN prefixes compare case-insensitively (RFC 7644 section 3.10).
 *
 * <p>Projection mutates the DTO in place. Callers that need a projection-invariant value derived
 * from the full resource (the strong ETag / {@code meta.version}, RFC 7644 section 3.14) must
 * compute it before applying the projection; the HTTP resources do exactly that.
 *
 * <p>The Enterprise User extension (#9365) is projected on users: bare enterprise attribute names
 * ({@code department}, {@code manager.value}) and names qualified with {@link
 * ScimEnterpriseUser#SCHEMA} select enterprise attributes, and naming the extension URN itself
 * selects the whole extension. The enterprise URN is added to / removed from {@code schemas} to
 * match the projected result.
 */
public final class ScimAttributeProjection {

  /** Maximum accepted serialized length of one projection parameter, in characters. */
  private static final int MAX_PARAMETER_LENGTH = 4096;

  /** Maximum comma-separated attribute names accepted in one projection parameter. */
  private static final int MAX_ATTRIBUTE_NAMES = 100;

  /** Maximum length of one (trimmed) attribute name token, in characters. */
  private static final int MAX_ATTRIBUTE_NAME_LENGTH = 256;

  /** One attribute or sub-attribute segment ({@code userName}, {@code value}, {@code $ref}). */
  private static final Pattern ATTRIBUTE_SEGMENT =
      Pattern.compile("\\$?[A-Za-z][A-Za-z0-9_-]*");

  /** Schema-URN prefix tolerated before the final {@code :} of a qualified attribute name. */
  private static final Pattern SCHEMA_PREFIX = Pattern.compile("[A-Za-z0-9][A-Za-z0-9:._-]*");

  private static final Set<String> EMAIL_SUB_ATTRIBUTES = Set.of("value", "type", "primary");
  private static final Set<String> REF_SUB_ATTRIBUTES = Set.of("value", "display", "$ref");
  private static final Set<String> META_SUB_ATTRIBUTES =
      Set.of("resourcetype", "version", "location", "lastmodified");

  /** Enterprise User scalar attributes (lower-cased, #9365); none collide with core User names. */
  private static final Set<String> ENTERPRISE_ATTRIBUTES =
      Set.of("employeenumber", "costcenter", "organization", "division", "department", "manager");

  private static final Set<String> MANAGER_SUB_ATTRIBUTES = Set.of("value", "$ref", "displayname");

  private enum Mode {
    NONE,
    INCLUDE,
    EXCLUDE
  }

  private final Mode mode;
  /** Bare attribute names (lower-cased) requested whole, e.g. {@code emails}. */
  private final Set<String> wholeAttributes = new LinkedHashSet<>();
  /** Dotted requests (lower-cased base to lower-cased subs), e.g. {@code emails.value}. */
  private final Map<String, Set<String>> subAttributes = new LinkedHashMap<>();
  /** Enterprise User whole attributes requested (lower-cased, #9365). */
  private final Set<String> enterpriseWholeAttributes = new LinkedHashSet<>();
  /** Enterprise dotted requests (lower-cased base to lower-cased subs), e.g. {@code manager.value}. */
  private final Map<String, Set<String>> enterpriseSubAttributes = new LinkedHashMap<>();

  private ScimAttributeProjection(Mode mode) {
    this.mode = mode;
  }

  /**
   * Parse {@code attributes} / {@code excludedAttributes} for one resource schema. {@code
   * attributes} wins when both are non-blank; blank parameters are treated as absent.
   *
   * @param schemaUrn the resource's core schema URN ({@link ScimUser#SCHEMA} or {@link
   *     ScimGroup#SCHEMA}); tokens qualified with any other URN are ignored as unsupported
   * @throws ScimException {@code 400 invalidValue} on a malformed attribute name
   */
  public static ScimAttributeProjection parse(
      String attributes, String excludedAttributes, String schemaUrn) {
    if (attributes != null && !attributes.isBlank()) {
      ScimAttributeProjection projection = new ScimAttributeProjection(Mode.INCLUDE);
      projection.parseList(attributes, "attributes", schemaUrn);
      return projection;
    }
    if (excludedAttributes != null && !excludedAttributes.isBlank()) {
      ScimAttributeProjection projection = new ScimAttributeProjection(Mode.EXCLUDE);
      projection.parseList(excludedAttributes, "excludedAttributes", schemaUrn);
      return projection;
    }
    return new ScimAttributeProjection(Mode.NONE);
  }

  /** Parse and apply an {@code attributes}/{@code excludedAttributes} pair to one user. */
  public static ScimUser projectUser(ScimUser user, String attributes, String excludedAttributes) {
    return parse(attributes, excludedAttributes, ScimUser.SCHEMA).applyToUser(user);
  }

  /** Parse and apply an {@code attributes}/{@code excludedAttributes} pair to one group. */
  public static ScimGroup projectGroup(
      ScimGroup group, String attributes, String excludedAttributes) {
    return parse(attributes, excludedAttributes, ScimGroup.SCHEMA).applyToGroup(group);
  }

  /** Apply this projection to {@code user} in place (no-op when neither parameter was supplied). */
  public ScimUser applyToUser(ScimUser user) {
    if (user == null || mode == Mode.NONE) {
      return user;
    }
    // Write-only secret: no projection mode may ever retain it (or leak it via "password").
    user.setPassword(null);
    if (mode == Mode.INCLUDE) {
      if (!wholeAttributes.contains("username")) {
        user.setUserName(null);
      }
      if (!wholeAttributes.contains("displayname")) {
        user.setDisplayName(null);
      }
      if (!wholeAttributes.contains("externalid")) {
        user.setExternalId(null);
      }
      if (!wholeAttributes.contains("active")) {
        user.setActive(null);
      }
      applyIncludedEmails(user);
      applyIncludedRefs(user.getGroups(), "groups", user::setGroups);
      applyIncludedMeta(user::setMeta, user.getMeta());
      applyIncludedEnterprise(user);
    } else {
      if (wholeAttributes.contains("username")) {
        user.setUserName(null);
      }
      if (wholeAttributes.contains("displayname")) {
        user.setDisplayName(null);
      }
      if (wholeAttributes.contains("externalid")) {
        user.setExternalId(null);
      }
      if (wholeAttributes.contains("active")) {
        user.setActive(null);
      }
      applyExcludedEmails(user);
      applyExcludedRefs(user.getGroups(), "groups", user::setGroups);
      applyExcludedMeta(user::setMeta, user.getMeta());
      applyExcludedEnterprise(user);
    }
    return user;
  }

  /** Apply this projection to {@code group} in place (no-op when no parameter was supplied). */
  public ScimGroup applyToGroup(ScimGroup group) {
    if (group == null || mode == Mode.NONE) {
      return group;
    }
    if (mode == Mode.INCLUDE) {
      if (!wholeAttributes.contains("displayname")) {
        group.setDisplayName(null);
      }
      if (!wholeAttributes.contains("externalid")) {
        group.setExternalId(null);
      }
      applyIncludedRefs(group.getMembers(), "members", group::setMembers);
      applyIncludedMeta(group::setMeta, group.getMeta());
    } else {
      if (wholeAttributes.contains("displayname")) {
        group.setDisplayName(null);
      }
      if (wholeAttributes.contains("externalid")) {
        group.setExternalId(null);
      }
      applyExcludedRefs(group.getMembers(), "members", group::setMembers);
      applyExcludedMeta(group::setMeta, group.getMeta());
    }
    return group;
  }

  // ---------------------------------------------------------------------------------------------
  // Parsing
  // ---------------------------------------------------------------------------------------------

  private void parseList(String raw, String parameterName, String schemaUrn) {
    if (raw.length() > MAX_PARAMETER_LENGTH) {
      throw ScimException.invalidValue(
          parameterName + " exceeds maximum length of " + MAX_PARAMETER_LENGTH + " characters");
    }
    String[] tokens = raw.split(",", -1);
    if (tokens.length > MAX_ATTRIBUTE_NAMES) {
      throw ScimException.invalidValue(
          parameterName + " exceeds maximum of " + MAX_ATTRIBUTE_NAMES + " attribute names");
    }
    for (String rawToken : tokens) {
      parseToken(rawToken, parameterName, schemaUrn);
    }
  }

  /** A token split at its last {@code :}: schema-URN prefix ({@code null} when absent) and name. */
  private record QualifiedName(String prefix, String rest) {}

  /** Validate and record one comma-separated attribute name token. */
  private void parseToken(String rawToken, String parameterName, String schemaUrn) {
    String token = trimmedToken(rawToken, parameterName);
    if (ScimEnterpriseUser.SCHEMA.equalsIgnoreCase(token)) {
      // The whole Enterprise User extension requested by its URN (#9365).
      enterpriseWholeAttributes.addAll(ENTERPRISE_ATTRIBUTES);
      return;
    }
    QualifiedName qualified = splitQualifiedName(token, parameterName);
    String[] segments = validatedSegments(qualified.rest(), parameterName);
    if (isUnsupportedSchema(qualified.prefix(), schemaUrn)) {
      // Qualified with a schema this resource does not carry: unsupported, hence ignored.
      return;
    }
    recordAttribute(segments, isEnterprise(qualified.prefix(), segments[0], schemaUrn));
  }

  private static String trimmedToken(String rawToken, String parameterName) {
    String token = rawToken.trim();
    if (token.isEmpty()) {
      throw ScimException.invalidValue(parameterName + " contains an empty attribute name");
    }
    if (token.length() > MAX_ATTRIBUTE_NAME_LENGTH) {
      throw ScimException.invalidValue(
          parameterName + " contains an attribute name that is too long");
    }
    return token;
  }

  private static QualifiedName splitQualifiedName(String token, String parameterName) {
    int colon = token.lastIndexOf(':');
    if (colon < 0) {
      return new QualifiedName(null, token);
    }
    String prefix = token.substring(0, colon);
    String rest = token.substring(colon + 1);
    if (prefix.isEmpty() || rest.isEmpty() || !SCHEMA_PREFIX.matcher(prefix).matches()) {
      throw invalidName(parameterName);
    }
    return new QualifiedName(prefix, rest);
  }

  private static String[] validatedSegments(String rest, String parameterName) {
    String[] segments = rest.split("\\.", -1);
    if (segments.length > 2) {
      throw invalidName(parameterName);
    }
    for (String segment : segments) {
      if (!ATTRIBUTE_SEGMENT.matcher(segment).matches()) {
        throw invalidName(parameterName);
      }
    }
    return segments;
  }

  private static boolean isUnsupportedSchema(String prefix, String schemaUrn) {
    return prefix != null
        && !prefix.equalsIgnoreCase(ScimEnterpriseUser.SCHEMA)
        && (schemaUrn == null || !prefix.equalsIgnoreCase(schemaUrn));
  }

  private static boolean isEnterprise(String prefix, String firstSegment, String schemaUrn) {
    if (prefix != null) {
      return prefix.equalsIgnoreCase(ScimEnterpriseUser.SCHEMA);
    }
    String base = firstSegment.toLowerCase(Locale.ROOT);
    return ScimUser.SCHEMA.equalsIgnoreCase(schemaUrn) && ENTERPRISE_ATTRIBUTES.contains(base);
  }

  private void recordAttribute(String[] segments, boolean enterprise) {
    String base = segments[0].toLowerCase(Locale.ROOT);
    Set<String> whole = enterprise ? enterpriseWholeAttributes : wholeAttributes;
    Map<String, Set<String>> subs = enterprise ? enterpriseSubAttributes : subAttributes;
    if (segments.length == 1) {
      whole.add(base);
    } else {
      subs.computeIfAbsent(base, ignored -> new LinkedHashSet<>())
          .add(segments[1].toLowerCase(Locale.ROOT));
    }
  }

  private static ScimException invalidName(String parameterName) {
    return ScimException.invalidValue("Invalid attribute name in " + parameterName + " parameter");
  }

  // ---------------------------------------------------------------------------------------------
  // INCLUDE-mode application
  // ---------------------------------------------------------------------------------------------

  /**
   * Sub-attributes to keep for one complex attribute in INCLUDE mode: all known sub-attributes
   * when the bare attribute was requested, the requested-and-known subset for dotted requests,
   * or an empty set when nothing supported was requested (attribute dropped entirely).
   */
  private Set<String> includedSubAttributes(String base, Set<String> knownSubAttributes) {
    if (wholeAttributes.contains(base)) {
      return knownSubAttributes;
    }
    Set<String> keep = new LinkedHashSet<>(subAttributes.getOrDefault(base, Set.of()));
    keep.retainAll(knownSubAttributes);
    return keep;
  }

  private void applyIncludedEmails(ScimUser user) {
    Set<String> keep = includedSubAttributes("emails", EMAIL_SUB_ATTRIBUTES);
    if (keep.isEmpty()) {
      user.setEmails(null);
      return;
    }
    if (user.getEmails() != null) {
      for (ScimEmail email : user.getEmails()) {
        if (email == null) {
          continue;
        }
        if (!keep.contains("value")) {
          email.setValue(null);
        }
        if (!keep.contains("type")) {
          email.setType(null);
        }
        if (!keep.contains("primary")) {
          email.setPrimary(null);
        }
      }
    }
  }

  private void applyIncludedRefs(
      List<ScimGroupRef> refs, String base, Consumer<List<ScimGroupRef>> setter) {
    Set<String> keep = includedSubAttributes(base, REF_SUB_ATTRIBUTES);
    if (keep.isEmpty()) {
      setter.accept(null);
      return;
    }
    if (refs != null) {
      for (ScimGroupRef ref : refs) {
        if (ref == null) {
          continue;
        }
        if (!keep.contains("value")) {
          ref.setValue(null);
        }
        if (!keep.contains("display")) {
          ref.setDisplay(null);
        }
        if (!keep.contains("$ref")) {
          ref.setRef(null);
        }
      }
    }
  }

  private void applyIncludedMeta(
      java.util.function.Consumer<ScimMeta> setter, ScimMeta meta) {
    Set<String> keep = includedSubAttributes("meta", META_SUB_ATTRIBUTES);
    if (keep.isEmpty()) {
      setter.accept(null);
      return;
    }
    if (meta != null) {
      if (!keep.contains("resourcetype")) {
        meta.setResourceType(null);
      }
      if (!keep.contains("version")) {
        meta.setVersion(null);
      }
      if (!keep.contains("location")) {
        meta.setLocation(null);
      }
      if (!keep.contains("lastmodified")) {
        meta.setLastModified(null);
      }
    }
  }

  // ---------------------------------------------------------------------------------------------
  // EXCLUDE-mode application
  // ---------------------------------------------------------------------------------------------

  /** Requested-and-known sub-attributes to remove for one complex attribute in EXCLUDE mode. */
  private Set<String> excludedSubAttributes(String base, Set<String> knownSubAttributes) {
    Set<String> remove = new LinkedHashSet<>(subAttributes.getOrDefault(base, Set.of()));
    remove.retainAll(knownSubAttributes);
    return remove;
  }

  private void applyExcludedEmails(ScimUser user) {
    if (wholeAttributes.contains("emails")) {
      user.setEmails(null);
      return;
    }
    Set<String> remove = excludedSubAttributes("emails", EMAIL_SUB_ATTRIBUTES);
    if (remove.isEmpty() || user.getEmails() == null) {
      return;
    }
    for (ScimEmail email : user.getEmails()) {
      if (email == null) {
        continue;
      }
      if (remove.contains("value")) {
        email.setValue(null);
      }
      if (remove.contains("type")) {
        email.setType(null);
      }
      if (remove.contains("primary")) {
        email.setPrimary(null);
      }
    }
  }

  private void applyExcludedRefs(
      List<ScimGroupRef> refs, String base, Consumer<List<ScimGroupRef>> setter) {
    if (wholeAttributes.contains(base)) {
      setter.accept(null);
      return;
    }
    Set<String> remove = excludedSubAttributes(base, REF_SUB_ATTRIBUTES);
    if (remove.isEmpty() || refs == null) {
      return;
    }
    for (ScimGroupRef ref : refs) {
      if (ref == null) {
        continue;
      }
      if (remove.contains("value")) {
        ref.setValue(null);
      }
      if (remove.contains("display")) {
        ref.setDisplay(null);
      }
      if (remove.contains("$ref")) {
        ref.setRef(null);
      }
    }
  }

  private void applyExcludedMeta(
      java.util.function.Consumer<ScimMeta> setter, ScimMeta meta) {
    if (wholeAttributes.contains("meta")) {
      setter.accept(null);
      return;
    }
    Set<String> remove = excludedSubAttributes("meta", META_SUB_ATTRIBUTES);
    if (remove.isEmpty() || meta == null) {
      return;
    }
    if (remove.contains("resourcetype")) {
      meta.setResourceType(null);
    }
    if (remove.contains("version")) {
      meta.setVersion(null);
    }
    if (remove.contains("location")) {
      meta.setLocation(null);
    }
    if (remove.contains("lastmodified")) {
      meta.setLastModified(null);
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Enterprise User extension (#9365)
  // ---------------------------------------------------------------------------------------------

  private void applyIncludedEnterprise(ScimUser user) {
    ScimEnterpriseUser enterprise = user.getEnterpriseUser();
    if (enterprise == null) {
      return;
    }
    if (!enterpriseWholeAttributes.contains("employeenumber")) {
      enterprise.setEmployeeNumber(null);
    }
    if (!enterpriseWholeAttributes.contains("costcenter")) {
      enterprise.setCostCenter(null);
    }
    if (!enterpriseWholeAttributes.contains("organization")) {
      enterprise.setOrganization(null);
    }
    if (!enterpriseWholeAttributes.contains("division")) {
      enterprise.setDivision(null);
    }
    if (!enterpriseWholeAttributes.contains("department")) {
      enterprise.setDepartment(null);
    }
    applyIncludedManager(enterprise);
    if (enterprise.isEmpty()) {
      user.setEnterpriseUser(null);
    }
    syncEnterpriseSchema(user, user.getEnterpriseUser() != null);
  }

  private void applyIncludedManager(ScimEnterpriseUser enterprise) {
    ScimEnterpriseManager manager = enterprise.getManager();
    if (manager == null) {
      return;
    }
    Set<String> keep =
        enterpriseWholeAttributes.contains("manager")
            ? MANAGER_SUB_ATTRIBUTES
            : includedManagerSubAttributes();
    if (keep.isEmpty()) {
      enterprise.setManager(null);
      return;
    }
    if (!keep.contains("value")) {
      manager.setValue(null);
    }
    if (!keep.contains("$ref")) {
      manager.setRef(null);
    }
    if (!keep.contains("displayname")) {
      manager.setDisplayName(null);
    }
    if (manager.getValue() == null && manager.getRef() == null && manager.getDisplayName() == null) {
      enterprise.setManager(null);
    }
  }

  private Set<String> includedManagerSubAttributes() {
    Set<String> keep =
        new LinkedHashSet<>(enterpriseSubAttributes.getOrDefault("manager", Set.of()));
    keep.retainAll(MANAGER_SUB_ATTRIBUTES);
    return keep;
  }

  private void applyExcludedEnterprise(ScimUser user) {
    ScimEnterpriseUser enterprise = user.getEnterpriseUser();
    if (enterprise == null) {
      return;
    }
    if (enterpriseWholeAttributes.contains("employeenumber")) {
      enterprise.setEmployeeNumber(null);
    }
    if (enterpriseWholeAttributes.contains("costcenter")) {
      enterprise.setCostCenter(null);
    }
    if (enterpriseWholeAttributes.contains("organization")) {
      enterprise.setOrganization(null);
    }
    if (enterpriseWholeAttributes.contains("division")) {
      enterprise.setDivision(null);
    }
    if (enterpriseWholeAttributes.contains("department")) {
      enterprise.setDepartment(null);
    }
    applyExcludedManager(enterprise);
    if (enterprise.isEmpty()) {
      user.setEnterpriseUser(null);
    }
    syncEnterpriseSchema(user, user.getEnterpriseUser() != null);
  }

  private void applyExcludedManager(ScimEnterpriseUser enterprise) {
    if (enterpriseWholeAttributes.contains("manager")) {
      enterprise.setManager(null);
      return;
    }
    ScimEnterpriseManager manager = enterprise.getManager();
    if (manager == null) {
      return;
    }
    Set<String> remove = includedManagerSubAttributes();
    if (remove.contains("value")) {
      manager.setValue(null);
    }
    if (remove.contains("$ref")) {
      manager.setRef(null);
    }
    if (remove.contains("displayname")) {
      manager.setDisplayName(null);
    }
    if (manager.getValue() == null
        && manager.getRef() == null
        && manager.getDisplayName() == null) {
      enterprise.setManager(null);
    }
  }

  /** Keep {@code schemas} truthful after projection: enterprise URN present iff extension kept. */
  private static void syncEnterpriseSchema(ScimUser user, boolean enterprisePresent) {
    List<String> schemas = new ArrayList<>();
    if (user.getSchemas() != null) {
      schemas.addAll(user.getSchemas());
    }
    if (schemas.isEmpty()) {
      schemas.add(ScimUser.SCHEMA);
    }
    boolean listed =
        schemas.stream().anyMatch(s -> s != null && ScimEnterpriseUser.SCHEMA.equalsIgnoreCase(s));
    if (enterprisePresent && !listed) {
      schemas.add(ScimEnterpriseUser.SCHEMA);
    } else if (!enterprisePresent && listed) {
      schemas.removeIf(s -> s != null && ScimEnterpriseUser.SCHEMA.equalsIgnoreCase(s));
    } else {
      return;
    }
    user.setSchemas(schemas);
  }
}
