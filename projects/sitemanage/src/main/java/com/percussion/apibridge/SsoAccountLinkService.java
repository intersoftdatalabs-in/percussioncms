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

import com.intsof.percussioncms.auditlog.codes.SsoAuditErrorCodes;
import com.percussion.services.audit.PSSystemAuditLogger;
import com.percussion.services.auth.sso.IPSSsoAccountLinkService;
import com.percussion.services.auth.sso.PSSsoLinkedIdentity;
import com.percussion.system.utils.PSSiteManageBean;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.context.annotation.Lazy;
import org.springframework.context.annotation.Primary;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * Implementation of {@link IPSSsoAccountLinkService} (#8981); database-backed in production
 * (#9706).
 *
 * <p>When the shared database store bean ({@code sys_ssoAccountLinkStore}, {@code
 * PSX_SSO_ACCOUNT_LINK}) is available, every operation delegates to it so links are shared
 * across cluster nodes, and the one-time legacy import runs on first resolve (see {@link
 * SsoAccountLinkStoreResolver}). Without that bean (isolated unit tests, single-node fallback)
 * links persist in {@code rxconfig/SsoIdp/account-links.json} below the Rx dir via portable NIO
 * {@link Path} APIs, writes are atomic (temp file + move) under a lock, reads fail soft to
 * empty (logged) while mutations refuse to overwrite an unreadable registry. Subjects are IdP
 * identifiers, not secrets, but are treated as account-identifying data: comparisons at sign-in
 * use constant-time equality and this store is never rendered outside the owning user's profile.
 * Structured audit events (#9238) are emitted here for both storage modes.
 *
 * <p>This delegating bean is {@code @Primary} for {@link IPSSsoAccountLinkService} (#9785): the
 * database store bean ({@code sys_ssoAccountLinkStore}, #9706) implements the same interface in
 * the same webapp context, so unqualified by-type resolution must still land here (the store
 * stays reachable by bean name). Known login-service injection points also name this bean
 * explicitly via {@code @Qualifier}.
 */
@PSSiteManageBean("sys_ssoAccountLinkService")
@Lazy
@Primary
public class SsoAccountLinkService implements IPSSsoAccountLinkService {

  private static final Logger log = LogManager.getLogger(SsoAccountLinkService.class);

  static final String REGISTRY_FILE_NAME = "account-links.json";
  static final String ALREADY_LINKED_TO_OTHER = IPSSsoAccountLinkService.ALREADY_LINKED_TO_OTHER;

  private static final Pattern PROVIDER_ID = Pattern.compile("[A-Za-z][A-Za-z0-9_.-]{0,63}");
  private static final Pattern USER_NAME = Pattern.compile("[A-Za-z0-9._@+|~-]{1,128}");
  /**
   * Shared subject bound: the SAML and OIDC login services preserve NameID/{@code sub} subjects
   * up to this length through account-link resolution (#9354 SAML, #9417 OIDC).
   */
  static final int MAX_SUBJECT_LENGTH = 512;

  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

  private final Supplier<Path> registryFile;
  private final Supplier<IPSSsoAccountLinkService> databaseStore;
  private final Object registryLock = new Object();

  public SsoAccountLinkService() {
    this(SsoAccountLinkService::defaultRegistryFile, SsoAccountLinkStoreResolver::dbStore);
  }

  /**
   * Package-visible constructor for isolated tests (temp registry file, legacy file mode only).
   * Production/test seams that exercise the database delegate use the two-arg constructor.
   */
  SsoAccountLinkService(Supplier<Path> registryFile) {
    this(registryFile, () -> null);
  }

  /** Package-visible constructor for tests that install a fake database-backed store. */
  SsoAccountLinkService(
      Supplier<Path> registryFile, Supplier<IPSSsoAccountLinkService> databaseStore) {
    this.registryFile =
        registryFile != null ? registryFile : SsoAccountLinkService::defaultRegistryFile;
    this.databaseStore = databaseStore != null ? databaseStore : () -> null;
  }

  /** The shared database store, or {@code null} in legacy file mode. Fail-soft by design. */
  private IPSSsoAccountLinkService databaseStore() {
    try {
      return databaseStore.get();
    } catch (RuntimeException e) {
      log.debug("SSO account-link database store unavailable; using legacy registry: {}", e.getMessage());
      return null;
    }
  }

  @Override
  public boolean isDatabaseBacked() {
    return databaseStore() != null;
  }

  @Override
  public int linkCount() {
    IPSSsoAccountLinkService db = databaseStore();
    return db != null ? db.linkCount() : readLinks().size();
  }

  @Override
  public boolean isLegacyImportRecorded() {
    IPSSsoAccountLinkService db = databaseStore();
    return db != null && db.isLegacyImportRecorded();
  }

  static Path defaultRegistryFile() {
    Path base = SsoIdpConfigAdaptor.rxDirFromServer();
    if (base == null) {
      return null;
    }
    return base.resolve("rxconfig")
        .resolve(SsoIdpConfigAdaptor.REGISTRY_DIR_NAME)
        .resolve(REGISTRY_FILE_NAME);
  }

  @Override
  public Optional<PSSsoLinkedIdentity> findLink(String providerId, String subject) {
    IPSSsoAccountLinkService db = databaseStore();
    if (db != null) {
      return db.findLink(providerId, subject);
    }
    String provider = cleanProviderId(providerId);
    String subj = cleanSubject(subject);
    if (provider == null || subj == null) {
      return Optional.empty();
    }
    for (PSSsoLinkedIdentity link : readLinks()) {
      if (link.providerId().equalsIgnoreCase(provider) && constantTimeEquals(link.subject(), subj)) {
        return Optional.of(link);
      }
    }
    return Optional.empty();
  }

  @Override
  public List<PSSsoLinkedIdentity> linksForUser(String userName) {
    IPSSsoAccountLinkService db = databaseStore();
    if (db != null) {
      return db.linksForUser(userName);
    }
    String user = cleanUserName(userName);
    if (user == null) {
      return List.of();
    }
    List<PSSsoLinkedIdentity> out = new ArrayList<>();
    for (PSSsoLinkedIdentity link : readLinks()) {
      if (link.userName().equalsIgnoreCase(user)) {
        out.add(link);
      }
    }
    return out;
  }

  @Override
  public PSSsoLinkedIdentity link(
      String providerId, String providerType, String subject, String userName) {
    String provider = requireProviderId(providerId);
    String type = requireProviderType(providerType);
    String subj = requireSubject(subject);
    String user = requireUserName(userName);
    IPSSsoAccountLinkService db = databaseStore();
    if (db != null) {
      // Idempotent re-link mutates nothing and emits no audit event (file-mode parity). A
      // concurrent cross-node create can still double-emit the best-effort audit record; the
      // stored link itself stays unique via the database primary key.
      Optional<PSSsoLinkedIdentity> existing = db.findLink(provider, subj);
      if (existing.isPresent()) {
        if (!existing.get().userName().equalsIgnoreCase(user)) {
          throw new IllegalStateException(ALREADY_LINKED_TO_OTHER);
        }
        return existing.get();
      }
      PSSsoLinkedIdentity created = db.link(provider, type, subj, user);
      auditSso(
          SsoAuditErrorCodes.ACCOUNT_LINKED,
          user,
          user,
          "provider=" + provider + " type=" + type + " subjectDigest=" + subjectDigest(subj));
      return created;
    }
    synchronized (registryLock) {
      List<PSSsoLinkedIdentity> links = readLinksStrict();
      for (PSSsoLinkedIdentity existing : links) {
        if (existing.providerId().equalsIgnoreCase(provider)
            && constantTimeEquals(existing.subject(), subj)) {
          if (!existing.userName().equalsIgnoreCase(user)) {
            throw new IllegalStateException(ALREADY_LINKED_TO_OTHER);
          }
          return existing;
        }
      }
      PSSsoLinkedIdentity created =
          new PSSsoLinkedIdentity(provider, type, subj, user, System.currentTimeMillis());
      links.add(created);
      writeLinks(links);
      // Structured audit (#9238): the raw subject is account-identifying data, so only a
      // short SHA-256 digest prefix is recorded for correlation.
      auditSso(
          SsoAuditErrorCodes.ACCOUNT_LINKED,
          user,
          user,
          "provider=" + provider + " type=" + type + " subjectDigest=" + subjectDigest(subj));
      return created;
    }
  }

  @Override
  public boolean unlink(String userName, String providerId, String subject) {
    String user = cleanUserName(userName);
    if (user == null) {
      return false;
    }
    return unlinkInternal(user, user, providerId, subject, false);
  }

  /**
   * Administrator force-unlink (#9401): removes one external identity from {@code userName} on
   * behalf of {@code actor} and records the acting administrator in the structured SSO audit
   * event. Uses the same strict provider/subject validation and atomic persistence as {@link
   * #unlink}.
   *
   * @param actor authenticated administrator performing the unlink (non-blank)
   * @return {@code true} when a link was removed
   * @throws IllegalArgumentException when {@code actor} is blank
   */
  public boolean unlinkAsAdmin(
      String actor, String userName, String providerId, String subject) {
    String cleanActor = StringUtils.trimToNull(actor);
    if (cleanActor == null) {
      throw new IllegalArgumentException("Administrator identity is required");
    }
    String user = cleanUserName(userName);
    if (user == null) {
      return false;
    }
    return unlinkInternal(cleanActor, user, providerId, subject, true);
  }

  private boolean unlinkInternal(
      String actor, String user, String providerId, String subject, boolean admin) {
    String provider = cleanProviderId(providerId);
    String subj = cleanSubject(subject);
    if (provider == null || subj == null) {
      return false;
    }
    IPSSsoAccountLinkService db = databaseStore();
    if (db != null) {
      boolean removed = db.unlink(user, provider, subj);
      if (removed) {
        String detail =
            "provider="
                + provider
                + " subjectDigest="
                + subjectDigest(subj)
                + (admin ? " admin=true" : "");
        auditSso(SsoAuditErrorCodes.ACCOUNT_UNLINKED, actor, user, detail);
      }
      return removed;
    }
    synchronized (registryLock) {
      List<PSSsoLinkedIdentity> links = readLinksStrict();
      boolean removed = false;
      for (Iterator<PSSsoLinkedIdentity> it = links.iterator(); it.hasNext(); ) {
        PSSsoLinkedIdentity link = it.next();
        if (link.userName().equalsIgnoreCase(user)
            && link.providerId().equalsIgnoreCase(provider)
            && constantTimeEquals(link.subject(), subj)) {
          it.remove();
          removed = true;
        }
      }
      if (removed) {
        writeLinks(links);
        String detail =
            "provider="
                + provider
                + " subjectDigest="
                + subjectDigest(subj)
                + (admin ? " admin=true" : "");
        auditSso(SsoAuditErrorCodes.ACCOUNT_UNLINKED, actor, user, detail);
      }
      return removed;
    }
  }

  // ---------------------------------------------------------------- validation

  static String cleanProviderId(String providerId) {
    String value = StringUtils.trimToNull(providerId);
    return value != null && PROVIDER_ID.matcher(value).matches() ? value : null;
  }

  static String cleanSubject(String subject) {
    String value = StringUtils.trimToNull(subject);
    return value != null && value.length() <= MAX_SUBJECT_LENGTH ? value : null;
  }

  static String cleanUserName(String userName) {
    String value = StringUtils.trimToNull(userName);
    return value != null && USER_NAME.matcher(value).matches() ? value : null;
  }

  private static String requireProviderId(String providerId) {
    String value = cleanProviderId(providerId);
    if (value == null) {
      throw new IllegalArgumentException("Invalid identity provider id");
    }
    return value;
  }

  private static String requireProviderType(String providerType) {
    String value = StringUtils.trimToEmpty(providerType).toUpperCase(Locale.ROOT);
    if (!"OIDC".equals(value) && !"SAML".equals(value)) {
      throw new IllegalArgumentException("Invalid identity provider type");
    }
    return value;
  }

  private static String requireSubject(String subject) {
    String value = cleanSubject(subject);
    if (value == null) {
      throw new IllegalArgumentException("Identity subject is required");
    }
    return value;
  }

  private static String requireUserName(String userName) {
    String value = cleanUserName(userName);
    if (value == null) {
      throw new IllegalArgumentException("Invalid CMS user name");
    }
    return value;
  }

  /**
   * Emits a structured SSO account-link audit event (#9238) for the given actor and target CMS
   * account. Failures are swallowed (debug-logged) so audit problems never fail the link mutation.
   */
  private static void auditSso(
      SsoAuditErrorCodes code, String actor, String target, String detail) {
    try {
      PSSystemAuditLogger.ssoEvent(code, actor, target, detail);
    } catch (RuntimeException e) {
      log.debug("SSO account-link audit emission skipped for {}: {}", code, e.getMessage());
    }
  }

  /** First 12 hex chars of the subject SHA-256 — correlatable without recording the subject. */
  static String subjectDigest(String subject) {
    try {
      byte[] hash = MessageDigest.getInstance("SHA-256").digest(subject.getBytes(StandardCharsets.UTF_8));
      StringBuilder out = new StringBuilder(12);
      for (int i = 0; i < 6; i++) {
        out.append(String.format(Locale.ROOT, "%02x", hash[i]));
      }
      return out.toString();
    } catch (java.security.NoSuchAlgorithmException e) {
      return "unavailable";
    }
  }

  static boolean constantTimeEquals(String left, String right) {
    if (left == null || right == null) {
      return false;
    }
    return MessageDigest.isEqual(
        left.getBytes(StandardCharsets.UTF_8), right.getBytes(StandardCharsets.UTF_8));
  }

  // ---------------------------------------------------------------- storage

  /** Fail-soft read for lookups: missing/unreadable registry reads as no links (logged). */
  List<PSSsoLinkedIdentity> readLinks() {
    Path file = registryFile.get();
    if (file == null || !Files.isRegularFile(file)) {
      return new ArrayList<>();
    }
    try {
      return parseLinks(Files.readString(file, StandardCharsets.UTF_8));
    } catch (IOException | RuntimeException e) {
      log.error("SSO account-link registry unreadable, treating as empty", e);
      return new ArrayList<>();
    }
  }

  /** Strict read for mutations: never overwrite an unreadable registry from an empty snapshot. */
  List<PSSsoLinkedIdentity> readLinksStrict() {
    Path file = registryFile.get();
    if (file == null) {
      throw new IllegalStateException("SSO account-link registry location unavailable");
    }
    if (!Files.isRegularFile(file)) {
      return new ArrayList<>();
    }
    try {
      return parseLinks(Files.readString(file, StandardCharsets.UTF_8));
    } catch (IOException | RuntimeException e) {
      log.error("SSO account-link registry unreadable; refusing mutation", e);
      throw new IllegalStateException("SSO account-link registry is unreadable", e);
    }
  }

  static List<PSSsoLinkedIdentity> parseLinks(String text) {
    List<PSSsoLinkedIdentity> out = new ArrayList<>();
    if (text == null || text.isBlank()) {
      return out;
    }
    JsonNode root = MAPPER.readTree(text);
    JsonNode links = root == null ? null : root.get("links");
    if (links == null || !links.isArray()) {
      return out;
    }
    for (JsonNode node : links) {
      String providerId = textOrNull(node, "providerId");
      String providerType = textOrNull(node, "providerType");
      String subject = textOrNull(node, "subject");
      String userName = textOrNull(node, "userName");
      if (cleanProviderId(providerId) == null
          || cleanSubject(subject) == null
          || cleanUserName(userName) == null) {
        continue;
      }
      String type;
      try {
        type = requireProviderType(providerType);
      } catch (IllegalArgumentException e) {
        continue;
      }
      JsonNode linkedAtNode = node.get("linkedAtEpochMs");
      long linkedAt =
          linkedAtNode != null && linkedAtNode.isNumber() ? linkedAtNode.longValue() : 0L;
      out.add(new PSSsoLinkedIdentity(providerId.trim(), type, subject.trim(), userName.trim(), linkedAt));
    }
    return out;
  }

  void writeLinks(List<PSSsoLinkedIdentity> links) {
    Path file = registryFile.get();
    if (file == null) {
      throw new IllegalStateException("SSO account-link registry location unavailable");
    }
    try {
      Path parent = file.toAbsolutePath().normalize().getParent();
      if (parent != null) {
        Files.createDirectories(parent);
      }
      ObjectNode root = MAPPER.createObjectNode();
      ArrayNode array = root.putArray("links");
      for (PSSsoLinkedIdentity link : links) {
        ObjectNode node = array.addObject();
        node.put("providerId", link.providerId());
        node.put("providerType", link.providerType());
        node.put("subject", link.subject());
        node.put("userName", link.userName());
        node.put("linkedAtEpochMs", link.linkedAtEpochMs());
      }
      Path tmp =
          Files.createTempFile(
              parent != null ? parent : Path.of(System.getProperty("java.io.tmpdir")),
              "account-links",
              ".tmp");
      try {
        Files.writeString(
            tmp,
            MAPPER.writeValueAsString(root),
            StandardCharsets.UTF_8,
            StandardOpenOption.TRUNCATE_EXISTING);
        try {
          Files.move(
              tmp, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (AtomicMoveNotSupportedException amnse) {
          Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
        }
      } finally {
        Files.deleteIfExists(tmp);
      }
    } catch (IOException e) {
      throw new IllegalStateException("Unable to persist SSO account links", e);
    }
  }

  private static String textOrNull(JsonNode node, String field) {
    JsonNode value = node == null ? null : node.get(field);
    return value != null && value.isString() ? value.stringValue() : null;
  }
}
