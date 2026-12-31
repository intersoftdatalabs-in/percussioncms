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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.intsof.percussioncms.auditlog.AuditRecord;
import com.intsof.percussioncms.auditlog.DefaultAuditLogService;
import com.intsof.percussioncms.auditlog.spi.ConcurrentMemoryAuditLogRepository;
import com.percussion.rest.scim.ScimEmail;
import com.percussion.rest.scim.ScimEnterpriseManager;
import com.percussion.rest.scim.ScimEnterpriseUser;
import com.percussion.rest.scim.ScimEtag;
import com.percussion.rest.scim.ScimException;
import com.percussion.rest.scim.ScimGroup;
import com.percussion.rest.scim.ScimGroupRef;
import com.percussion.rest.scim.ScimPatchOp;
import com.percussion.rest.scim.ScimScopes;
import com.percussion.rest.scim.ScimSearchRequest;
import com.percussion.rest.scim.ScimTokenPrincipal;
import com.percussion.rest.scim.ScimUser;
import com.percussion.role.data.PSRole;
import com.percussion.role.service.impl.PSRoleService;
import com.percussion.services.auth.ratelimit.IPSAuthRateLimiter;
import com.percussion.services.auth.ratelimit.impl.PSAuthRateLimiter;
import com.percussion.share.data.PSStringWrapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.user.data.PSRoleList;
import com.percussion.user.data.PSUser;
import com.percussion.user.data.PSUserList;
import com.percussion.user.service.IPSUserService;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Supplier;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * SCIM provisioning against in-memory user/role fakes: bearer authentication, user lifecycle
 * (create/replace/patch/deactivate/delete with SESSION_VERSION bumps), group membership sync, and
 * filter/pagination (#9124).
 */
@Tag("UnitTest")
class ScimProvisioningAdaptorTest {

  @TempDir Path tempDir;

  private final Map<String, PSUser> users = new LinkedHashMap<>();
  private final Set<String> roles = new LinkedHashSet<>();
  private final Map<String, String> passwords = new LinkedHashMap<>();
  private final List<String> bumped = new ArrayList<>();

  private ScimConfigStore store;
  private ScimProvisioningAdaptor adaptor;
  private ConcurrentMemoryAuditLogRepository auditRepo;

  @BeforeEach
  void setUpAuditCapture() {
    auditRepo = new ConcurrentMemoryAuditLogRepository();
    DefaultAuditLogService.Holder.set(DefaultAuditLogService.create(auditRepo));
  }

  @AfterEach
  void resetAuditHolder() {
    DefaultAuditLogService.Holder.resetToDefault();
  }

  private List<AuditRecord> recordsWithCode(String qualifiedCode) {
    return auditRepo.findAll().stream()
        .filter(r -> qualifiedCode.equals(r.code().qualifiedCode()))
        .toList();
  }

  @BeforeEach
  void setUp() throws Exception {
    users.clear();
    roles.clear();
    roles.add("Editors");
    roles.add("System");
    roles.add("Default");
    passwords.clear();
    bumped.clear();
    seedUser("alice", "alice@example.com", List.of("Editors"));
    seedUser("bob", "bob@example.com", List.of());

    store = new ScimConfigStore(() -> tempDir.resolve("scim-config.json"));
    store.save(
        new ScimConfigStore.Config(true, ScimConfigStore.sha256Hex("good-token"), "2026-01-01T00:00:00Z"));

    adaptor =
        new ScimProvisioningAdaptor(
            () -> tempDir.resolve("scim-config.json"), fakeUserService(), fakeRoleService(), bumped::add);
  }

  private void seedUser(String name, String email, List<String> userRoles) {
    PSUser user = new PSUser();
    user.setName(name);
    user.setEmail(email);
    user.setRoles(new ArrayList<>(userRoles));
    users.put(name, user);
  }

  private IPSUserService fakeUserService() throws Exception {
    IPSUserService service = mock(IPSUserService.class);
    when(service.getUsers())
        .thenAnswer(
            inv -> {
              PSUserList list = new PSUserList();
              list.setUsers(new ArrayList<>(users.keySet()));
              return list;
            });
    when(service.getRoles())
        .thenAnswer(
            inv -> {
              PSRoleList list = new PSRoleList();
              list.setRoles(new ArrayList<>(roles));
              return list;
            });
    when(service.find(any(String.class)))
        .thenAnswer(
            inv -> {
              String name = inv.getArgument(0);
              PSUser found = users.get(name);
              if (found == null) {
                throw new PSDataServiceException("No such user: " + name);
              }
              return copy(found);
            });
    when(service.create(any(PSUser.class)))
        .thenAnswer(
            inv -> {
              PSUser created = inv.getArgument(0);
              users.put(created.getName(), copy(created));
              passwords.put(created.getName(), created.getPassword());
              return copy(created);
            });
    when(service.update(any(PSUser.class)))
        .thenAnswer(
            inv -> {
              PSUser updated = inv.getArgument(0);
              users.put(updated.getName(), copy(updated));
              return copy(updated);
            });
    when(service.changePassword(any(PSUser.class)))
        .thenAnswer(
            inv -> {
              PSUser change = inv.getArgument(0);
              passwords.put(change.getName(), change.getPassword());
              return change;
            });
    org.mockito.Mockito.doAnswer(
            inv -> {
              users.remove(inv.getArgument(0));
              return null;
            })
        .when(service)
        .delete(any(String.class));
    when(service.getUsersByRole(any(String.class)))
        .thenAnswer(
            inv -> {
              String role = inv.getArgument(0);
              PSUserList list = new PSUserList();
              List<String> members = new ArrayList<>();
              for (PSUser user : users.values()) {
                if (user.getRoles() != null
                    && user.getRoles().stream().anyMatch(r -> r.equalsIgnoreCase(role))) {
                  members.add(user.getName());
                }
              }
              list.setUsers(members);
              return list;
            });
    return service;
  }

  private PSRoleService fakeRoleService() throws Exception {
    PSRoleService service = mock(PSRoleService.class);
    when(service.create(any(PSRole.class)))
        .thenAnswer(
            inv -> {
              PSRole created = inv.getArgument(0);
              roles.add(created.getName());
              return created;
            });
    org.mockito.Mockito.doAnswer(
            inv -> {
              roles.remove(((PSStringWrapper) inv.getArgument(0)).getValue());
              return null;
            })
        .when(service)
        .delete(any(PSStringWrapper.class));
    return service;
  }

  private static PSUser copy(PSUser source) {
    PSUser copy = new PSUser();
    copy.setName(source.getName());
    copy.setEmail(source.getEmail());
    copy.setRoles(source.getRoles() == null ? null : new ArrayList<>(source.getRoles()));
    return copy;
  }

  // -------------------------------------------------------------------------------------------
  // Authentication
  // -------------------------------------------------------------------------------------------

  @Test
  void validBearerTokenAuthenticates() {
    adaptor.authenticate("Bearer good-token");
    adaptor.authenticate("bearer good-token");
  }

  @Test
  void missingOrInvalidBearerIs401() {
    assertEquals(401, assertThrows(ScimException.class, () -> adaptor.authenticate(null)).getHttpStatus());
    assertEquals(
        401,
        assertThrows(ScimException.class, () -> adaptor.authenticate("Bearer wrong")).getHttpStatus());
    assertEquals(
        401,
        assertThrows(ScimException.class, () -> adaptor.authenticate("Basic good-token")).getHttpStatus());
    assertEquals(
        401,
        assertThrows(ScimException.class, () -> adaptor.authenticate("good-token")).getHttpStatus());
  }

  @Test
  void disabledProvisioningRejectsEvenValidToken() {
    store.save(new ScimConfigStore.Config(false, ScimConfigStore.sha256Hex("good-token"), "2026-01-01T00:00:00Z"));
    assertEquals(
        401,
        assertThrows(ScimException.class, () -> adaptor.authenticate("Bearer good-token")).getHttpStatus());
  }

  @Test
  void expiredPrimaryTokenIs401OnAuthPath() {
    String pastExpiry = java.time.Instant.now().minus(java.time.Duration.ofDays(1)).toString();
    store.save(
        new ScimConfigStore.Config(
            true,
            ScimConfigStore.sha256Hex("good-token"),
            "2026-01-01T00:00:00Z",
            pastExpiry,
            null,
            null));
    assertEquals(
        401,
        assertThrows(ScimException.class, () -> adaptor.authenticate("Bearer good-token"))
            .getHttpStatus());
  }

  @Test
  void previousTokenAuthenticatesOnlyInsideOverlapGrace() {
    String futureGrace = java.time.Instant.now().plus(java.time.Duration.ofHours(1)).toString();
    store.save(
        new ScimConfigStore.Config(
            true,
            ScimConfigStore.sha256Hex("new-token"),
            "2026-01-01T00:00:00Z",
            null,
            ScimConfigStore.sha256Hex("good-token"),
            futureGrace));
    adaptor.authenticate("Bearer good-token");
    adaptor.authenticate("Bearer new-token");

    String pastGrace = java.time.Instant.now().minus(java.time.Duration.ofHours(1)).toString();
    store.save(
        new ScimConfigStore.Config(
            true,
            ScimConfigStore.sha256Hex("new-token"),
            "2026-01-01T00:00:00Z",
            null,
            ScimConfigStore.sha256Hex("good-token"),
            pastGrace));
    assertEquals(
        401,
        assertThrows(ScimException.class, () -> adaptor.authenticate("Bearer good-token"))
            .getHttpStatus());
    adaptor.authenticate("Bearer new-token");
  }

  @Test
  void namedTokenScopesAreReturnedAndMissingScopeIs403WithAudit() {
    store.save(
        new ScimConfigStore.Config(
            true,
            List.of(
                new ScimConfigStore.Token(
                    "aud",
                    "Directory auditor",
                    List.of(ScimScopes.USERS_READ),
                    ScimConfigStore.sha256Hex("read-token"),
                    "2026-01-01T00:00:00Z",
                    null,
                    null),
                new ScimConfigStore.Token(
                    "wr",
                    "Okta connector",
                    List.of(ScimScopes.USERS_WRITE, ScimScopes.GROUPS_WRITE),
                    ScimConfigStore.sha256Hex("write-token"),
                    "2026-01-01T00:00:00Z",
                    null,
                    null))));

    ScimTokenPrincipal readOnly = adaptor.authenticate("Bearer read-token");
    assertEquals("aud", readOnly.getTokenId());
    assertEquals("Directory auditor", readOnly.getTokenName());
    assertEquals(Set.of(ScimScopes.USERS_READ), readOnly.getScopes());
    adaptor.requireScope(readOnly, ScimScopes.USERS_READ);

    ScimException denied =
        assertThrows(
            ScimException.class, () -> adaptor.requireScope(readOnly, ScimScopes.USERS_WRITE));
    assertEquals(403, denied.getHttpStatus());
    assertTrue(denied.getMessage().contains(ScimScopes.USERS_WRITE));
    List<AuditRecord> denials = recordsWithCode("SCIM-3006");
    assertEquals(1, denials.size());
    assertTrue(denials.get(0).attributes().get("detail").contains("tokenId=aud"));
    assertTrue(denials.get(0).attributes().get("detail").contains("requiredScope=users:write"));

    ScimTokenPrincipal writer = adaptor.authenticate("Bearer write-token");
    adaptor.requireScope(writer, ScimScopes.USERS_WRITE);
    adaptor.requireScope(writer, ScimScopes.GROUPS_WRITE);
    assertEquals(1, recordsWithCode("SCIM-3006").size(), "authorized calls emit no denial");

    assertEquals(
        401,
        assertThrows(
                ScimException.class,
                () -> adaptor.requireScope(null, ScimScopes.USERS_READ))
            .getHttpStatus());
  }

  @Test
  void expiredNamedTokenIs401WhileAnotherTokenStillAuthenticates() {
    String past = Instant.now().minus(java.time.Duration.ofHours(1)).toString();
    store.save(
        new ScimConfigStore.Config(
            true,
            List.of(
                new ScimConfigStore.Token(
                    "expired",
                    "Expired auditor",
                    List.of(ScimScopes.USERS_READ),
                    ScimConfigStore.sha256Hex("expired-token"),
                    "2026-01-01T00:00:00Z",
                    past,
                    null),
                new ScimConfigStore.Token(
                    "live",
                    "Live connector",
                    List.of(ScimScopes.USERS_WRITE),
                    ScimConfigStore.sha256Hex("live-token"),
                    "2026-01-01T00:00:00Z",
                    null,
                    null))));

    assertEquals(
        401,
        assertThrows(ScimException.class, () -> adaptor.authenticate("Bearer expired-token"))
            .getHttpStatus());
    ScimTokenPrincipal live = adaptor.authenticate("Bearer live-token");
    assertEquals("live", live.getTokenId());
  }

  @Test
  void authenticationRecordsLastUsedTimestamp() throws Exception {
    java.util.concurrent.atomic.AtomicReference<Instant> clock =
        new java.util.concurrent.atomic.AtomicReference<>(Instant.parse("2026-02-01T12:00:00Z"));
    adaptor =
        new ScimProvisioningAdaptor(
            () -> tempDir.resolve("scim-config.json"),
            fakeUserService(),
            fakeRoleService(),
            bumped::add,
            clock::get);

    adaptor.authenticate("Bearer good-token");

    assertEquals(
        "2026-02-01T12:00:00Z", store.load().tokens().get(0).lastUsedAt());
  }

  @Test
  void revokedNamedTokenIs401() {
    // Only the surviving named token remains in the registry after a revocation removes the
    // revoked token's entry; the revoked credential must fail with 401.
    store.save(
        new ScimConfigStore.Config(
            true,
            List.of(
                new ScimConfigStore.Token(
                    "live",
                    "Surviving token",
                    List.of(ScimScopes.USERS_READ),
                    ScimConfigStore.sha256Hex("live-token"),
                    "2026-01-01T00:00:00Z",
                    null,
                    null))));

    assertEquals(
        401,
        assertThrows(ScimException.class, () -> adaptor.authenticate("Bearer revoked-token"))
            .getHttpStatus());
    assertNotNull(adaptor.authenticate("Bearer live-token"));
  }

  // -------------------------------------------------------------------------------------------
  // Rate limiting (#9708)
  // -------------------------------------------------------------------------------------------

  private static ScimRequestRateLimiter limiterFor(
      IPSAuthRateLimiter buckets, Properties props, String ip, Supplier<String> path) {
    return new ScimRequestRateLimiter(
        () -> buckets, () -> props, () -> ip, path);
  }

  @Test
  void failedAuthFloodFromOneIpIsThrottledWith429AndRetryAfter() {
    Properties props = new Properties();
    props.setProperty(ScimRequestRateLimiter.PROP_FAILED_AUTH_PER_IP, "2");
    IPSAuthRateLimiter buckets = new PSAuthRateLimiter();
    adaptor.setRequestRateLimiter(
        limiterFor(buckets, props, "203.0.113.7", () -> "/Rhythmyx/services/scim/v2/Users"));

    assertEquals(
        401,
        assertThrows(ScimException.class, () -> adaptor.authenticate("Bearer wrong"))
            .getHttpStatus());
    assertEquals(
        401,
        assertThrows(ScimException.class, () -> adaptor.authenticate("Bearer good-token-typo"))
            .getHttpStatus());
    ScimException throttled =
        assertThrows(ScimException.class, () -> adaptor.authenticate("Bearer wrong"));
    assertEquals(429, throttled.getHttpStatus());
    assertEquals(60L, throttled.getRetryAfterSeconds());
    assertTrue(throttled.getMessage().contains("failed SCIM authentication"));
    assertNotNull(throttled.toError().getStatus());
    assertEquals("429", throttled.toError().getStatus());

    // A different source IP has its own failed-auth budget and still authenticates.
    adaptor.setRequestRateLimiter(
        limiterFor(buckets, props, "198.51.100.4", () -> "/Rhythmyx/services/scim/v2/Users"));
    assertNotNull(adaptor.authenticate("Bearer good-token"));
  }

  @Test
  void validTokenRequestsAreThrottledPerTokenWith429() {
    store.save(
        new ScimConfigStore.Config(
            true,
            List.of(
                new ScimConfigStore.Token(
                    "tok-a",
                    "IdP A",
                    ScimScopes.ALL,
                    ScimConfigStore.sha256Hex("token-a"),
                    "2026-01-01T00:00:00Z",
                    null,
                    null),
                new ScimConfigStore.Token(
                    "tok-b",
                    "IdP B",
                    ScimScopes.ALL,
                    ScimConfigStore.sha256Hex("token-b"),
                    "2026-01-01T00:00:00Z",
                    null,
                    null))));
    Properties props = new Properties();
    props.setProperty(ScimRequestRateLimiter.PROP_REQUESTS_PER_TOKEN, "2");
    IPSAuthRateLimiter buckets = new PSAuthRateLimiter();
    adaptor.setRequestRateLimiter(
        limiterFor(buckets, props, "203.0.113.7", () -> "/Rhythmyx/services/scim/v2/Users"));

    assertNotNull(adaptor.authenticate("Bearer token-a"));
    assertNotNull(adaptor.authenticate("Bearer token-a"));
    ScimException throttled =
        assertThrows(ScimException.class, () -> adaptor.authenticate("Bearer token-a"));
    assertEquals(429, throttled.getHttpStatus());
    assertEquals(60L, throttled.getRetryAfterSeconds());
    assertTrue(throttled.getMessage().contains("rate limit"));
    // A second bearer token keeps its own throughput budget.
    assertNotNull(adaptor.authenticate("Bearer token-b"));
  }

  @Test
  void bulkRequestsUseStricterPerTokenBudget() {
    Properties props = new Properties();
    props.setProperty(ScimRequestRateLimiter.PROP_REQUESTS_PER_TOKEN, "100");
    props.setProperty(ScimRequestRateLimiter.PROP_BULK_PER_TOKEN, "1");
    IPSAuthRateLimiter buckets = new PSAuthRateLimiter();
    AtomicReference<String> path = new AtomicReference<>("/Rhythmyx/services/scim/v2/Bulk");
    adaptor.setRequestRateLimiter(limiterFor(buckets, props, "203.0.113.7", path::get));

    assertNotNull(adaptor.authenticate("Bearer good-token"));
    ScimException throttled =
        assertThrows(ScimException.class, () -> adaptor.authenticate("Bearer good-token"));
    assertEquals(429, throttled.getHttpStatus());
    assertEquals(60L, throttled.getRetryAfterSeconds());
    assertTrue(throttled.getMessage().contains("bulk"));

    // Non-bulk requests with the same token still draw from the general budget.
    path.set("/Rhythmyx/services/scim/v2/Users");
    assertNotNull(adaptor.authenticate("Bearer good-token"));
  }

  @Test
  void authenticateLoadsScimConfigOncePerRequest() throws Exception {
    CountingStore counting = new CountingStore(() -> tempDir.resolve("scim-config.json"));
    counting.save(
        new ScimConfigStore.Config(
            true, ScimConfigStore.sha256Hex("good-token"), "2026-01-01T00:00:00Z"));
    ScimProvisioningAdaptor countingAdaptor =
        new ScimProvisioningAdaptor(counting, fakeUserService(), fakeRoleService(), bumped::add);

    assertNotNull(countingAdaptor.authenticate("Bearer good-token"));
    assertEquals(1, counting.loads.get(), "one registry load per authenticated request");

    assertNotNull(countingAdaptor.authenticate("Bearer good-token"));
    assertEquals(2, counting.loads.get());

    assertThrows(ScimException.class, () -> countingAdaptor.authenticate("Bearer wrong"));
    assertEquals(3, counting.loads.get(), "failed authentication also loads once");
  }

  /** Config store wrapper counting every registry snapshot read. */
  private static final class CountingStore extends ScimConfigStore {
    private final AtomicInteger loads = new AtomicInteger();

    CountingStore(Supplier<Path> registryFile) {
      super(registryFile);
    }

    @Override
    ScimConfigStore.Config load() {
      loads.incrementAndGet();
      return super.load();
    }
  }

  // -------------------------------------------------------------------------------------------
  // Users
  // -------------------------------------------------------------------------------------------

  @Test
  void createUserGeneratesPasswordAndNeverReturnsIt() {
    ScimUser body = new ScimUser();
    body.setUserName("carol");
    body.setEmails(List.of(new ScimEmail("carol@example.com", "work", Boolean.TRUE)));
    body.setGroups(List.of(new ScimGroupRef("Editors")));

    ScimUser created = adaptor.createUser(body);

    assertEquals("carol", created.getId());
    assertEquals("carol@example.com", created.getEmails().get(0).getValue());
    assertEquals("Editors", created.getGroups().get(0).getValue());
    assertNull(created.getPassword());
    assertNotNull(passwords.get("carol"), "CMS create must receive a generated password");
  }

  @Test
  void createUserWithoutGroupsFallsBackToDefaultRole() {
    ScimUser body = new ScimUser();
    body.setUserName("erin");

    ScimUser created = adaptor.createUser(body);

    assertEquals(1, created.getGroups().size());
    assertEquals("Default", created.getGroups().get(0).getValue());
  }

  @Test
  void createUserWithoutGroupsAndWithoutDefaultRoleUsesFirstNonAdminRole() {
    roles.remove("Default");
    roles.add("Admin");
    ScimUser body = new ScimUser();
    body.setUserName("frank");

    ScimUser created = adaptor.createUser(body);

    assertEquals("Editors", created.getGroups().get(0).getValue());
  }

  @Test
  void createDuplicateUserIs409AndUnknownGroupIs400() {
    ScimUser duplicate = new ScimUser();
    duplicate.setUserName("alice");
    assertEquals(409, assertThrows(ScimException.class, () -> adaptor.createUser(duplicate)).getHttpStatus());

    ScimUser unknownGroup = new ScimUser();
    unknownGroup.setUserName("dave");
    unknownGroup.setGroups(List.of(new ScimGroupRef("NoSuchRole")));
    ScimException error =
        assertThrows(ScimException.class, () -> adaptor.createUser(unknownGroup));
    assertEquals(400, error.getHttpStatus());
    assertEquals("invalidValue", error.getScimType());
  }

  @Test
  void getAndListUsersSupportFilterAndPagination() {
    assertEquals("alice@example.com", adaptor.getUser("alice").getEmails().get(0).getValue());
    assertEquals(
        404, assertThrows(ScimException.class, () -> adaptor.getUser("nobody")).getHttpStatus());

    var filtered = adaptor.listUsers("userName eq \"alice\"", 1, 100);
    assertEquals(1, filtered.getTotalResults());
    assertEquals("alice", filtered.getResources().get(0).getUserName());

    var page = adaptor.listUsers(null, 2, 1);
    assertEquals(2, page.getTotalResults());
    assertEquals(1, page.getResources().size());
    assertEquals("bob", page.getResources().get(0).getUserName());

    ScimException badFilter =
        assertThrows(ScimException.class, () -> adaptor.listUsers("userName xx \"alice\"", 1, 100));
    assertEquals("invalidFilter", badFilter.getScimType());
  }

  @Test
  void listUsersSortsByAllowlistedAttributesBeforePagination() {
    // Seeded users: alice (alice@example.com), bob (bob@example.com), both active, no externalId.
    var byUserNameDesc = adaptor.listUsers(null, 1, 100, "userName", "descending");
    assertEquals(
        List.of("bob", "alice"),
        byUserNameDesc.getResources().stream().map(ScimUser::getUserName).toList());

    // Attribute names are case-insensitive and blank sortOrder means ascending.
    var byEmailAsc = adaptor.listUsers(null, 1, 100, "EMAILS.VALUE", null);
    assertEquals(
        List.of("alice", "bob"),
        byEmailAsc.getResources().stream().map(ScimUser::getUserName).toList());

    // Sorting happens before pagination: the first descending page holds bob, not alice.
    var firstPage = adaptor.listUsers(null, 1, 1, "userName", "descending");
    assertEquals(2, firstPage.getTotalResults());
    assertEquals("bob", firstPage.getResources().get(0).getUserName());

    // Equal keys fall back to id order (ascending); descending reverses the whole order.
    var byActiveAsc = adaptor.listUsers(null, 1, 100, "active", "ascending");
    assertEquals(
        List.of("alice", "bob"),
        byActiveAsc.getResources().stream().map(ScimUser::getUserName).toList());
    var byLastModifiedDesc = adaptor.listUsers(null, 1, 100, "meta.lastModified", "DESCENDING");
    assertEquals(
        List.of("bob", "alice"),
        byLastModifiedDesc.getResources().stream().map(ScimUser::getUserName).toList());

    // Missing externalIds sort last ascending, ahead of none of the present values.
    createUserWithExternalId("charlie", "charlie@example.com", "ext-charlie");
    var byExternalId = adaptor.listUsers(null, 1, 100, "externalId", "ascending");
    assertEquals(
        List.of("charlie", "alice", "bob"),
        byExternalId.getResources().stream().map(ScimUser::getUserName).toList());

    // Schema-qualified sortBy attributes resolve to the bare attribute name.
    var qualified = adaptor.listUsers(null, 1, 100, ScimUser.SCHEMA + ":userName", "descending");
    assertEquals("charlie", qualified.getResources().get(0).getUserName());
  }

  @Test
  void listUsersAndGroupsRejectUnsupportedSortAttributesAndOrders() {
    ScimException badUserAttr =
        assertThrows(
            ScimException.class, () -> adaptor.listUsers(null, 1, 100, "password", "ascending"));
    assertEquals(400, badUserAttr.getHttpStatus());
    assertEquals("invalidValue", badUserAttr.getScimType());

    ScimException badGroupAttr =
        assertThrows(
            ScimException.class, () -> adaptor.listGroups(null, 1, 100, "userName", null));
    assertEquals(400, badGroupAttr.getHttpStatus());
    assertEquals("invalidValue", badGroupAttr.getScimType());

    ScimException badOrder =
        assertThrows(
            ScimException.class, () -> adaptor.listUsers(null, 1, 100, "userName", "sideways"));
    assertEquals(400, badOrder.getHttpStatus());
    assertEquals("invalidValue", badOrder.getScimType());

    // An invalid sortOrder is rejected even without a sortBy.
    assertThrows(ScimException.class, () -> adaptor.listGroups(null, 1, 100, null, "up"));
  }

  @Test
  void listGroupsSortsByDisplayName() {
    // Seeded roles: Editors, System, Default.
    var descending = adaptor.listGroups(null, 1, 100, "displayName", "descending");
    assertEquals(
        List.of("System", "Editors", "Default"),
        descending.getResources().stream().map(ScimGroup::getDisplayName).toList());

    var ascendingPage = adaptor.listGroups(null, 1, 2, "id", "ascending");
    assertEquals(3, ascendingPage.getTotalResults());
    assertEquals(
        List.of("Default", "Editors"),
        ascendingPage.getResources().stream().map(ScimGroup::getDisplayName).toList());
  }

  @Test
  void getUserAppliesAttributesProjectionCaseInsensitively() {
    createUserWithExternalId("charlie", "charlie@example.com", "ext-charlie");

    ScimUser projected = adaptor.getUser("charlie", "USERname,ExternalId,emails.VALUE", null);

    assertEquals(ScimUser.SCHEMA, projected.getSchemas().get(0));
    assertEquals("charlie", projected.getId());
    assertEquals("charlie", projected.getUserName());
    assertEquals("ext-charlie", projected.getExternalId());
    assertEquals("charlie@example.com", projected.getEmails().get(0).getValue());
    assertNull(projected.getEmails().get(0).getType());
    assertNull(projected.getDisplayName());
    assertNull(projected.getActive());
    assertTrue(projected.getGroups().isEmpty());
    assertNull(projected.getPassword());
  }

  @Test
  void listUsersAppliesProjectionAfterFilterAndSort() {
    var projected = adaptor.listUsers(null, 1, 100, "userName", "descending", "userName,active", null);

    assertEquals(2, projected.getTotalResults());
    // bob sorts first descending; projection does not disturb filter/sort order.
    assertEquals("bob", projected.getResources().get(0).getUserName());
    assertEquals(Boolean.TRUE, projected.getResources().get(0).getActive());
    assertNull(projected.getResources().get(0).getDisplayName());
    assertTrue(projected.getResources().get(0).getEmails().isEmpty());

    var filtered =
        adaptor.listUsers("userName eq \"alice\"", 1, 100, null, null, "userName", null);
    assertEquals(1, filtered.getTotalResults());
    assertEquals("alice", filtered.getResources().get(0).getUserName());
    assertTrue(filtered.getResources().get(0).getGroups().isEmpty());
  }

  @Test
  void getAndListGroupsApplyProjection() {
    ScimGroup created = new ScimGroup();
    created.setDisplayName("TeamAlpha");
    created.setExternalId("grp-1");
    adaptor.createGroup(created);

    ScimGroup projected = adaptor.getGroup("Editors", "displayName,members.value", null);
    assertEquals(ScimGroup.SCHEMA, projected.getSchemas().get(0));
    assertEquals("Editors", projected.getId());
    assertEquals("Editors", projected.getDisplayName());
    assertEquals("alice", projected.getMembers().get(0).getValue());
    assertNull(projected.getMembers().get(0).getDisplay());
    assertNull(projected.getExternalId());

    ScimGroup withExternalId = adaptor.getGroup("TeamAlpha", "displayName,externalId", null);
    assertEquals("grp-1", withExternalId.getExternalId());
    assertTrue(withExternalId.getMembers().isEmpty());

    var excluded = adaptor.listGroups(null, 1, 100, null, null, null, "members");
    assertEquals(4, excluded.getTotalResults());
    assertTrue(excluded.getResources().stream().allMatch(g -> g.getMembers().isEmpty()));
    assertTrue(excluded.getResources().stream().allMatch(g -> g.getId() != null));
  }

  @Test
  void excludedAttributesNeverRemoveSchemasOrIdAndAttributesWinsOverExcluded() {
    ScimUser projected = adaptor.getUser("alice", null, "id,schemas,active,emails");

    assertEquals(ScimUser.SCHEMA, projected.getSchemas().get(0));
    assertEquals("alice", projected.getId());
    assertEquals("alice", projected.getUserName());
    assertNull(projected.getActive());
    assertTrue(projected.getEmails().isEmpty());

    ScimUser precedence = adaptor.getUser("alice", "userName", "userName,displayName");
    assertEquals("alice", precedence.getUserName());
    assertNull(precedence.getDisplayName());
  }

  @Test
  void unsupportedProjectionNamesAreIgnoredAndPasswordNeverReturned() {
    ScimUser projected = adaptor.getUser("alice", "name.givenName,password,userName", null);

    assertEquals("alice", projected.getId());
    assertEquals("alice", projected.getUserName());
    assertNull(projected.getPassword());
    assertTrue(projected.getEmails().isEmpty());
  }

  @Test
  void malformedProjectionNamesAre400InvalidValue() {
    ScimException badUser =
        assertThrows(
            ScimException.class, () -> adaptor.getUser("alice", "userName,,emails", null));
    assertEquals(400, badUser.getHttpStatus());
    assertEquals("invalidValue", badUser.getScimType());

    ScimException badList =
        assertThrows(
            ScimException.class,
            () -> adaptor.listUsers(null, 1, 100, null, null, "emails[value eq \"x\"]", null));
    assertEquals(400, badList.getHttpStatus());
    assertEquals("invalidValue", badList.getScimType());

    ScimException badGroup =
        assertThrows(
            ScimException.class, () -> adaptor.getGroup("Editors", null, "members..value"));
    assertEquals(400, badGroup.getHttpStatus());
    assertEquals("invalidValue", badGroup.getScimType());
    assertTrue(badGroup.getMessage().contains("excludedAttributes"));
  }

  private ScimUser createUserWithExternalId(String name, String email, String externalId) {
    ScimUser body = new ScimUser();
    body.setUserName(name);
    body.setExternalId(externalId);
    body.setEmails(List.of(new ScimEmail(email, "work", Boolean.TRUE)));
    return adaptor.createUser(body);
  }

  @Test
  void extendedFilterGrammarEvaluatesCompoundUserFilters() {
    createUserWithExternalId("charlie", "charlie@example.com", "ext-charlie");
    createUserWithExternalId("dave", "dave@example.com", "ext-dave");

    // Precedence and grouping: and binds tighter than or.
    assertEquals(
        1,
        adaptor
            .listUsers("userName eq \"alice\" or userName eq \"bob\" and active eq false", 1, 100)
            .getTotalResults());
    assertEquals(
        2,
        adaptor
            .listUsers("(userName eq \"alice\" or userName eq \"bob\") and active pr", 1, 100)
            .getTotalResults());
    assertEquals(4, adaptor.listUsers("active pr", 1, 100).getTotalResults());

    // Substring and ordering operators.
    assertEquals(
        2,
        adaptor
            .listUsers("userName gt \"bob\" and userName le \"dave\"", 1, 100)
            .getTotalResults());
    assertEquals(1, adaptor.listUsers("userName lt \"bob\"", 1, 100).getTotalResults());
    assertEquals(
        1,
        adaptor
            .listUsers("emails.value ew \"@example.com\" and userName sw \"ch\"", 1, 100)
            .getTotalResults());
    assertEquals(
        1, adaptor.listUsers("userName co \"ave\" and userName ne \"bob\"", 1, 100).getTotalResults());

    // externalId and meta.lastModified (only resources written through SCIM carry them).
    assertEquals(1, adaptor.listUsers("externalId eq \"EXT-CHARLIE\"", 1, 100).getTotalResults());
    var externalNe = adaptor.listUsers("externalId ne \"ext-charlie\"", 1, 100);
    assertEquals(1, externalNe.getTotalResults());
    assertEquals("dave", externalNe.getResources().get(0).getUserName());
    assertEquals(2, adaptor.listUsers("externalId pr", 1, 100).getTotalResults());
    assertEquals(2, adaptor.listUsers("not (externalId pr)", 1, 100).getTotalResults());
    assertEquals(
        2,
        adaptor.listUsers("meta.lastModified gt \"2000-01-01T00:00:00Z\"", 1, 100).getTotalResults());
    assertEquals(
        1,
        adaptor
            .listUsers(
                "meta.lastModified pr and userName eq \"charlie\"", 1, 100)
            .getTotalResults());
    assertEquals(
        0,
        adaptor.listUsers("meta.lastModified lt \"2000-01-01T00:00:00Z\"", 1, 100).getTotalResults());

    // Negation and ne on the active flag.
    ScimPatchOp deactivate = new ScimPatchOp();
    deactivate.setOp("replace");
    deactivate.setPath("active");
    deactivate.setValue(Boolean.FALSE);
    adaptor.patchUser("alice", List.of(deactivate));
    assertEquals(1, adaptor.listUsers("not (active eq true)", 1, 100).getTotalResults());
    assertEquals(1, adaptor.listUsers("active ne true", 1, 100).getTotalResults());
    assertEquals(
        4,
        adaptor.listUsers("active eq true or active eq \"false\"", 1, 100).getTotalResults());

    for (String invalid :
        List.of(
            "userName eq \"alice\" and",
            "active gt true",
            "unknown eq \"value\"",
            "userName eq \"alice\" or (active eq true")) {
      ScimException error =
          assertThrows(ScimException.class, () -> adaptor.listUsers(invalid, 1, 100), invalid);
      assertEquals(400, error.getHttpStatus(), invalid);
      assertEquals("invalidFilter", error.getScimType(), invalid);
    }
  }

  @Test
  void extendedFilterGrammarEvaluatesCompoundGroupFilters() {
    ScimGroup alpha = new ScimGroup();
    alpha.setDisplayName("TeamAlpha");
    alpha.setExternalId("grp-1");
    adaptor.createGroup(alpha);
    ScimGroup beta = new ScimGroup();
    beta.setDisplayName("TeamBeta");
    beta.setExternalId("grp-2");
    adaptor.createGroup(beta);

    assertEquals(
        2,
        adaptor
            .listGroups("displayName co \"team\" and externalId pr", 1, 100)
            .getTotalResults());
    assertEquals(
        1,
        adaptor
            .listGroups("displayName sw \"Team\" and externalId ne \"grp-1\"", 1, 100)
            .getTotalResults());
    assertEquals(
        2,
        adaptor
            .listGroups("displayName eq \"Editors\" or displayName eq \"TeamAlpha\"", 1, 100)
            .getTotalResults());
    assertEquals(
        3, adaptor.listGroups("not (displayName sw \"Team\")", 1, 100).getTotalResults());
    assertEquals(
        2,
        adaptor
            .listGroups("meta.lastModified gt \"2000-01-01T00:00:00Z\"", 1, 100)
            .getTotalResults());
    assertEquals(1, adaptor.listGroups("externalId eq \"GRP-2\"", 1, 100).getTotalResults());
    assertEquals(1, adaptor.listGroups("id eq \"TeamAlpha\"", 1, 100).getTotalResults());
    assertEquals(
        2,
        adaptor
            .listGroups("displayName ge \"TeamAlpha\" and displayName le \"TeamBeta\"", 1, 100)
            .getTotalResults());

    ScimException unsupported =
        assertThrows(
            ScimException.class, () -> adaptor.listGroups("active eq true", 1, 100));
    assertEquals(400, unsupported.getHttpStatus());
    assertEquals("invalidFilter", unsupported.getScimType());

    ScimException malformed =
        assertThrows(
            ScimException.class, () -> adaptor.listGroups("displayName eq \"Editors\" or", 1, 100));
    assertEquals(400, malformed.getHttpStatus());
    assertEquals("invalidFilter", malformed.getScimType());
  }

  @Test
  void externalIdAndLastModifiedRoundTripOnUsersAndGroups() {
    ScimUser charlie = createUserWithExternalId("charlie", "charlie@example.com", "ext-1");
    assertEquals("ext-1", charlie.getExternalId());
    assertNotNull(charlie.getMeta());
    String firstModified = charlie.getMeta().getLastModified();
    assertNotNull(firstModified);
    ScimUser loaded = adaptor.getUser("charlie");
    assertEquals("ext-1", loaded.getExternalId());
    assertEquals(firstModified, loaded.getMeta().getLastModified());

    ScimPatchOp setExternal = new ScimPatchOp();
    setExternal.setOp("add");
    setExternal.setPath("externalId");
    setExternal.setValue("ext-2");
    ScimUser patched = adaptor.patchUser("charlie", List.of(setExternal));
    assertEquals("ext-2", patched.getExternalId());
    assertEquals(1, adaptor.listUsers("externalId eq \"ext-2\"", 1, 100).getTotalResults());

    ScimUser replacement = new ScimUser();
    replacement.setUserName("charlie");
    replacement.setEmails(List.of(new ScimEmail("charlie@example.com", "work", Boolean.TRUE)));
    ScimUser replaced = adaptor.replaceUser("charlie", replacement);
    assertNull(replaced.getExternalId());
    assertEquals(0, adaptor.listUsers("externalId eq \"ext-2\"", 1, 100).getTotalResults());
    assertNotNull(replaced.getMeta().getLastModified());

    adaptor.deleteUser("charlie", null);
    ScimUser recreated = createUserWithExternalId("charlie", "charlie@example.com", null);
    assertNull(recreated.getExternalId());

    ScimGroup alpha = new ScimGroup();
    alpha.setDisplayName("TeamAlpha");
    alpha.setExternalId("grp-1");
    ScimGroup createdGroup = adaptor.createGroup(alpha);
    assertEquals("grp-1", createdGroup.getExternalId());
    assertNotNull(createdGroup.getMeta().getLastModified());
    assertEquals("grp-1", adaptor.getGroup("TeamAlpha").getExternalId());

    ScimGroup replacementGroup = new ScimGroup();
    replacementGroup.setDisplayName("TeamAlpha");
    replacementGroup.setExternalId("grp-2");
    ScimGroup replacedGroup = adaptor.replaceGroup("TeamAlpha", replacementGroup, null);
    assertEquals("grp-2", replacedGroup.getExternalId());
    assertEquals(1, adaptor.listGroups("externalId eq \"grp-2\"", 1, 100).getTotalResults());

    ScimPatchOp removeExternal = new ScimPatchOp();
    removeExternal.setOp("remove");
    removeExternal.setPath("externalId");
    ScimGroup patchedGroup = adaptor.patchGroup("TeamAlpha", List.of(removeExternal), null);
    assertNull(patchedGroup.getExternalId());
    assertEquals(0, adaptor.listGroups("externalId eq \"grp-2\"", 1, 100).getTotalResults());
  }

  @Test
  void membershipChangesRefreshAffectedResourceTimestamps() throws Exception {
    ScimGroup alpha = new ScimGroup();
    alpha.setDisplayName("TeamAlpha");
    alpha.setExternalId("grp-1");
    adaptor.createGroup(alpha);
    createUserWithExternalId("charlie", "charlie@example.com", "ext-1");
    String charlieBefore = adaptor.getUser("charlie").getMeta().getLastModified();

    Instant threshold = Instant.now();
    Thread.sleep(10);
    ScimPatchOp add = new ScimPatchOp();
    add.setOp("add");
    add.setPath("members");
    add.setValue(List.of(Map.of("value", "charlie")));
    adaptor.patchGroup("TeamAlpha", List.of(add), null);

    var changedUsers = adaptor.listUsers("meta.lastModified gt \"" + threshold + "\"", 1, 100);
    assertEquals(1, changedUsers.getTotalResults());
    assertEquals("charlie", changedUsers.getResources().get(0).getUserName());
    assertNotEquals(charlieBefore, adaptor.getUser("charlie").getMeta().getLastModified());

    Instant groupThreshold = Instant.now();
    Thread.sleep(10);
    ScimPatchOp replaceGroups = new ScimPatchOp();
    replaceGroups.setOp("replace");
    replaceGroups.setPath("groups");
    replaceGroups.setValue(List.of());
    adaptor.patchUser("charlie", List.of(replaceGroups), null);

    var changedGroups =
        adaptor.listGroups("meta.lastModified gt \"" + groupThreshold + "\"", 1, 100);
    assertEquals(1, changedGroups.getTotalResults());
    assertEquals("TeamAlpha", changedGroups.getResources().get(0).getDisplayName());
    assertEquals("grp-1", adaptor.getGroup("TeamAlpha").getExternalId());
  }

  @Test
  void replaceUserDeactivationBumpsSessionVersion() {
    ScimUser body = new ScimUser();
    body.setUserName("alice");
    body.setActive(Boolean.FALSE);
    body.setEmails(List.of(new ScimEmail("new@example.com", "work", Boolean.TRUE)));

    ScimUser replaced = adaptor.replaceUser("alice", body);

    assertEquals(List.of("alice"), bumped);
    assertEquals("new@example.com", replaced.getEmails().get(0).getValue());
    assertEquals(Boolean.FALSE, replaced.getActive());
    assertEquals(Boolean.FALSE, adaptor.getUser("alice").getActive());
  }

  @Test
  void patchUserActiveFalseReadsBackInactiveAndMatchesActiveFilter() {
    ScimPatchOp deactivate = new ScimPatchOp();
    deactivate.setOp("replace");
    deactivate.setPath("active");
    deactivate.setValue(Boolean.FALSE);

    ScimUser patched = adaptor.patchUser("alice", List.of(deactivate));

    assertEquals(Boolean.FALSE, patched.getActive());
    assertEquals(Boolean.FALSE, adaptor.getUser("alice").getActive());
    assertEquals(Boolean.TRUE, adaptor.getUser("bob").getActive());

    var inactive = adaptor.listUsers("active eq \"false\"", 1, 100);
    assertEquals(1, inactive.getTotalResults());
    assertEquals("alice", inactive.getResources().get(0).getUserName());
    assertEquals(Boolean.FALSE, inactive.getResources().get(0).getActive());

    var active = adaptor.listUsers("active eq \"true\"", 1, 100);
    assertEquals(1, active.getTotalResults());
    assertEquals("bob", active.getResources().get(0).getUserName());
    assertEquals(Boolean.TRUE, active.getResources().get(0).getActive());
  }

  @Test
  void deactivationPersistsAcrossAdaptorInstancesAndReactivatesOnActiveTrue() throws Exception {
    ScimPatchOp deactivate = new ScimPatchOp();
    deactivate.setOp("replace");
    deactivate.setPath("active");
    deactivate.setValue(Boolean.FALSE);
    adaptor.patchUser("alice", List.of(deactivate));

    ScimProvisioningAdaptor reloaded =
        new ScimProvisioningAdaptor(
            () -> tempDir.resolve("scim-config.json"), fakeUserService(), fakeRoleService(), bumped::add);
    assertEquals(Boolean.FALSE, reloaded.getUser("alice").getActive());

    ScimUser body = new ScimUser();
    body.setUserName("alice");
    body.setActive(Boolean.TRUE);
    body.setEmails(List.of(new ScimEmail("alice@example.com", "work", Boolean.TRUE)));
    ScimUser reactivated = reloaded.replaceUser("alice", body);

    assertEquals(Boolean.TRUE, reactivated.getActive());
    assertEquals(Boolean.TRUE, reloaded.getUser("alice").getActive());
    assertEquals(0, reloaded.listUsers("active eq \"false\"", 1, 100).getTotalResults());
  }

  @Test
  void createUserWithActiveFalseReadsBackInactive() {
    ScimUser body = new ScimUser();
    body.setUserName("carol");
    body.setActive(Boolean.FALSE);
    body.setGroups(List.of(new ScimGroupRef("Editors")));

    ScimUser created = adaptor.createUser(body);

    assertEquals(Boolean.FALSE, created.getActive());
    assertEquals(Boolean.FALSE, adaptor.getUser("carol").getActive());
    assertEquals(List.of("carol"), bumped);
  }

  @Test
  void deleteUserClearsDeactivationStateSoRecreatedUserIsActive() {
    ScimPatchOp deactivate = new ScimPatchOp();
    deactivate.setOp("replace");
    deactivate.setPath("active");
    deactivate.setValue(Boolean.FALSE);
    adaptor.patchUser("bob", List.of(deactivate));
    adaptor.deleteUser("bob");

    ScimUser body = new ScimUser();
    body.setUserName("bob");
    body.setGroups(List.of(new ScimGroupRef("Editors")));
    ScimUser recreated = adaptor.createUser(body);

    assertEquals(Boolean.TRUE, recreated.getActive());
    assertEquals(Boolean.TRUE, adaptor.getUser("bob").getActive());
  }

  @Test
  void patchUserActiveFalseBumpsAndPasswordApplies() {
    ScimPatchOp deactivate = new ScimPatchOp();
    deactivate.setOp("replace");
    deactivate.setPath("active");
    deactivate.setValue(Boolean.FALSE);
    ScimPatchOp password = new ScimPatchOp();
    password.setOp("replace");
    password.setPath("password");
    password.setValue("s3cret-new");

    adaptor.patchUser("bob", List.of(deactivate, password));

    assertEquals(List.of("bob"), bumped);
    assertEquals("s3cret-new", passwords.get("bob"));

    ScimPatchOp bogus = new ScimPatchOp();
    bogus.setOp("replace");
    bogus.setPath("bogus");
    bogus.setValue("x");
    assertEquals(
        "invalidPath",
        assertThrows(ScimException.class, () -> adaptor.patchUser("bob", List.of(bogus))).getScimType());
  }

  @Test
  void patchUserNullOperationIs400Not500() {
    List<ScimPatchOp> ops = new ArrayList<>();
    ops.add(null);
    ScimException error = assertThrows(ScimException.class, () -> adaptor.patchUser("bob", ops));
    assertEquals(400, error.getHttpStatus());
    assertEquals("invalidValue", error.getScimType());
  }

  @Test
  void patchUserGroupsAddMergesInsteadOfReplacing() {
    roles.add("Authors");
    ScimPatchOp add = new ScimPatchOp();
    add.setOp("add");
    add.setPath("groups");
    add.setValue(List.of(Map.of("value", "Authors")));

    ScimUser patched = adaptor.patchUser("alice", List.of(add));

    assertEquals(2, patched.getGroups().size());
    assertTrue(patched.getGroups().stream().anyMatch(g -> g.getValue().equals("Editors")));
    assertTrue(patched.getGroups().stream().anyMatch(g -> g.getValue().equals("Authors")));
  }

  @Test
  void deleteUserBumpsSessionVersionThenDeletes() {
    adaptor.deleteUser("alice");

    assertEquals(List.of("alice"), bumped);
    assertEquals(
        404, assertThrows(ScimException.class, () -> adaptor.getUser("alice")).getHttpStatus());
  }

  private ScimProvisioningAdaptor adaptorWithFailingBumper() throws Exception {
    return new ScimProvisioningAdaptor(
        () -> tempDir.resolve("scim-config.json"),
        fakeUserService(),
        fakeRoleService(),
        name -> {
          throw new IllegalStateException("session-store-down");
        });
  }

  @Test
  void replaceUserSessionBumpFailureIs500NotSilentSuccess() throws Exception {
    ScimUser body = new ScimUser();
    body.setUserName("alice");
    body.setActive(Boolean.FALSE);
    ScimProvisioningAdaptor failing = adaptorWithFailingBumper();

    ScimException error =
        assertThrows(ScimException.class, () -> failing.replaceUser("alice", body));

    assertEquals(500, error.getHttpStatus());
    assertNull(error.getScimType());
    assertTrue(error.getMessage().contains("alice"), error.getMessage());
    assertTrue(error.getMessage().contains("session-store-down"), error.getMessage());
  }

  @Test
  void patchUserSessionBumpFailureIs500NotSilentSuccess() throws Exception {
    ScimPatchOp deactivate = new ScimPatchOp();
    deactivate.setOp("replace");
    deactivate.setPath("active");
    deactivate.setValue(Boolean.FALSE);
    ScimProvisioningAdaptor failing = adaptorWithFailingBumper();

    ScimException error =
        assertThrows(ScimException.class, () -> failing.patchUser("bob", List.of(deactivate)));

    assertEquals(500, error.getHttpStatus());
  }

  @Test
  void createInactiveUserSessionBumpFailureIs500NotSilentSuccess() throws Exception {
    ScimUser body = new ScimUser();
    body.setUserName("carol");
    body.setActive(Boolean.FALSE);
    ScimProvisioningAdaptor failing = adaptorWithFailingBumper();

    ScimException error = assertThrows(ScimException.class, () -> failing.createUser(body));

    assertEquals(500, error.getHttpStatus());
    assertTrue(error.getMessage().contains("carol"), error.getMessage());
    assertTrue(error.getMessage().contains("session-store-down"), error.getMessage());
    // The creation is rolled back on a bump failure (#9148 re-review): the user must not
    // survive as an active=true ghost, otherwise GET would report it active and a POST
    // retry would only return 409 uniqueness instead of completing the inactive create.
    assertFalse(users.containsKey("carol"), "failed inactive create must be rolled back");
    assertEquals(
        404, assertThrows(ScimException.class, () -> failing.getUser("carol")).getHttpStatus());
    // A POST retry against a healthy bumper completes the requested inactive create.
    ScimUser created = adaptor.createUser(body);

    assertEquals(Boolean.FALSE, created.getActive());
    assertEquals(Boolean.FALSE, adaptor.getUser("carol").getActive());
    assertEquals(List.of("carol"), bumped);
  }

  @Test
  void deleteUserSessionBumpFailureIs500AndUserSurvivesForRetry() throws Exception {
    ScimProvisioningAdaptor failing = adaptorWithFailingBumper();

    ScimException error = assertThrows(ScimException.class, () -> failing.deleteUser("alice"));

    assertEquals(500, error.getHttpStatus());
    // The bump runs before the delete, so a failed bump must not strand the IdP:
    // the user still exists and a retried DELETE can succeed.
    assertEquals("alice", failing.getUser("alice").getUserName());
    assertTrue(users.containsKey("alice"));
  }

  // -------------------------------------------------------------------------------------------
  // Groups
  // -------------------------------------------------------------------------------------------

  @Test
  void createGroupSyncsMembers() {
    ScimGroup body = new ScimGroup();
    body.setDisplayName("Authors");
    body.setMembers(List.of(new ScimGroupRef("bob")));

    ScimGroup created = adaptor.createGroup(body);

    assertEquals("Authors", created.getId());
    assertEquals(1, created.getMembers().size());
    assertEquals("bob", created.getMembers().get(0).getValue());
    assertTrue(users.get("bob").getRoles().contains("Authors"));
  }

  @Test
  void replaceGroupSyncsMembershipDiff() {
    ScimGroup body = new ScimGroup();
    body.setDisplayName("Editors");
    body.setMembers(List.of(new ScimGroupRef("bob")));

    ScimGroup replaced = adaptor.replaceGroup("Editors", body);

    assertEquals(1, replaced.getMembers().size());
    assertEquals("bob", replaced.getMembers().get(0).getValue());
    assertTrue(users.get("bob").getRoles().contains("Editors"));
  }

  @Test
  void patchGroupMembersAddAndRemove() {
    ScimPatchOp add = new ScimPatchOp();
    add.setOp("add");
    add.setPath("members");
    add.setValue(List.of(Map.of("value", "bob")));
    ScimGroup patched = adaptor.patchGroup("Editors", List.of(add));
    assertEquals(2, patched.getMembers().size());

    ScimPatchOp remove = new ScimPatchOp();
    remove.setOp("remove");
    remove.setPath("members");
    // Differently-cased IdP values must still match the canonical CMS user name.
    remove.setValue(List.of(Map.of("value", "ALICE")));
    patched = adaptor.patchGroup("Editors", List.of(remove));
    assertEquals(1, patched.getMembers().size());
    assertEquals("bob", patched.getMembers().get(0).getValue());
  }

  // -------------------------------------------------------------------------------------------
  // Entra/Okta PATCH & value-path interop (#9315, RFC 7644 section 3.5.2)
  // -------------------------------------------------------------------------------------------

  private static ScimPatchOp patchOp(String op, String path, Object value) {
    ScimPatchOp patch = new ScimPatchOp();
    patch.setOp(op);
    patch.setPath(path);
    patch.setValue(value);
    return patch;
  }

  @Test
  void pathlessReplaceActiveFalseDeactivatesAndPathlessAddReactivates() {
    // Entra deprovisioning shape: no `path`, attributes carried in the value object.
    ScimPatchOp deactivate =
        patchOp("replace", null, Map.of("active", false));
    ScimUser patched = adaptor.patchUser("alice", List.of(deactivate));

    assertEquals(Boolean.FALSE, patched.getActive());
    assertEquals(Boolean.FALSE, adaptor.getUser("alice").getActive());
    assertEquals(List.of("alice"), bumped);

    ScimPatchOp reactivate = patchOp("add", null, Map.of("active", true));
    patched = adaptor.patchUser("alice", List.of(reactivate));
    assertEquals(Boolean.TRUE, patched.getActive());
    assertEquals(Boolean.TRUE, adaptor.getUser("alice").getActive());
  }

  @Test
  void pathlessGroupAddMembersMergesMembership() {
    ScimPatchOp add =
        patchOp("add", null, Map.of("members", List.of(Map.of("value", "bob"))));

    ScimGroup patched = adaptor.patchGroup("Editors", List.of(add), null);

    assertEquals(2, patched.getMembers().size());
    assertTrue(patched.getMembers().stream().anyMatch(m -> m.getValue().equals("alice")));
    assertTrue(patched.getMembers().stream().anyMatch(m -> m.getValue().equals("bob")));
  }

  @Test
  void pathlessRemoveAndNonObjectPathlessValueAreRejected() {
    ScimPatchOp remove = patchOp("remove", null, Map.of("active", false));
    ScimException removeError =
        assertThrows(ScimException.class, () -> adaptor.patchUser("alice", List.of(remove)));
    assertEquals(400, removeError.getHttpStatus());
    assertEquals("invalidPath", removeError.getScimType());

    ScimPatchOp scalar = patchOp("replace", null, "active=false");
    ScimException scalarError =
        assertThrows(ScimException.class, () -> adaptor.patchUser("alice", List.of(scalar)));
    assertEquals(400, scalarError.getHttpStatus());
    assertEquals("invalidValue", scalarError.getScimType());

    ScimPatchOp unknown = patchOp("replace", null, Map.of("bogusAttribute", "x"));
    ScimException unknownError =
        assertThrows(ScimException.class, () -> adaptor.patchUser("alice", List.of(unknown)));
    assertEquals("invalidPath", unknownError.getScimType());
  }

  @Test
  void emailsAddMergesInsteadOfOverwritingPrimaryAddress() {
    // `emails` add must merge (RFC 7644): a secondary home address does not replace the
    // existing primary work address the CMS stores.
    ScimPatchOp add =
        patchOp(
            "add",
            "emails",
            List.of(Map.of("value", "alice@home.example", "type", "home")));
    ScimUser patched = adaptor.patchUser("alice", List.of(add));

    assertEquals("alice@example.com", patched.getEmails().get(0).getValue());
    assertEquals("alice@example.com", adaptor.getUser("alice").getEmails().get(0).getValue());

    // Re-adding the existing address (any case) is a merge no-op, not a duplicate/overwrite.
    ScimPatchOp reAdd =
        patchOp(
            "add",
            "emails",
            List.of(
                Map.of(
                    "value", "ALICE@example.com", "type", "work", "primary", true)));
    patched = adaptor.patchUser("alice", List.of(reAdd));
    assertEquals("alice@example.com", patched.getEmails().get(0).getValue());

    // An incoming primary address demotes the previous primary instead of being silently
    // discarded behind it (the CMS persists the first primary address).
    ScimPatchOp promotePrimary =
        patchOp(
            "add",
            "emails",
            List.of(
                Map.of(
                    "value", "alice.primary@example.com", "type", "work", "primary", true)));
    patched = adaptor.patchUser("alice", List.of(promotePrimary));
    assertEquals("alice.primary@example.com", patched.getEmails().get(0).getValue());
    assertEquals(
        "alice.primary@example.com", adaptor.getUser("alice").getEmails().get(0).getValue());
  }

  @Test
  void emailsValuePathReplaceUpdatesMatchingEntryOnly() {
    ScimPatchOp replaceWork =
        patchOp("replace", "emails[type eq \"work\"].value", "alice.new@example.com");

    ScimUser patched = adaptor.patchUser("alice", List.of(replaceWork));

    assertEquals("alice.new@example.com", patched.getEmails().get(0).getValue());
    assertEquals(
        "alice.new@example.com", adaptor.getUser("alice").getEmails().get(0).getValue());

    // No `home` entry exists: the filtered replace appends a non-primary home entry, which the
    // single-primary-address CMS mapping does not surface over the work address.
    ScimPatchOp replaceHome =
        patchOp("replace", "emails[type eq \"home\"].value", "alice@home.example");
    patched = adaptor.patchUser("alice", List.of(replaceHome));
    assertEquals("alice.new@example.com", patched.getEmails().get(0).getValue());
  }

  @Test
  void filteredEmailPromotionDemotesPreviousPrimary() {
    // Add a secondary (non-primary) home address first; the work primary still wins.
    adaptor.patchUser(
        "alice",
        List.of(
            patchOp(
                "add",
                "emails",
                List.of(
                    Map.of(
                        "value", "alice.secondary@example.com", "type", "home", "primary", false)))));
    assertEquals("alice@example.com", adaptor.getUser("alice").getEmails().get(0).getValue());

    // Promoting that filtered entry with primary:true must demote the old primary, or the
    // CMS single-primary mapping silently keeps discarding the requested address.
    ScimUser patched =
        adaptor.patchUser(
            "alice",
            List.of(
                patchOp(
                    "replace",
                    "emails[type eq \"home\"]",
                    Map.of(
                        "value", "alice.secondary@example.com", "type", "home", "primary", true))));

    assertEquals("alice.secondary@example.com", patched.getEmails().get(0).getValue());
    assertEquals(
        "alice.secondary@example.com", adaptor.getUser("alice").getEmails().get(0).getValue());
  }

  @Test
  void filteredWholeEntryReplacePreservesAllReferences() {
    seedUser("charlie", "charlie@example.com", List.of());

    // Codex round 3: a filtered whole-entry replace carrying several references must not
    // silently truncate to the first one.
    ScimGroup patchedGroup =
        adaptor.patchGroup(
            "Editors",
            List.of(
                patchOp(
                    "replace",
                    "members[value pr]",
                    List.of(Map.of("value", "alice"), Map.of("value", "charlie")))),
            null);
    assertEquals(2, patchedGroup.getMembers().size());
    assertTrue(patchedGroup.getMembers().stream().anyMatch(m -> m.getValue().equals("alice")));
    assertTrue(patchedGroup.getMembers().stream().anyMatch(m -> m.getValue().equals("charlie")));

    // A multi-reference payload for a scalar `.value` target is rejected, not truncated.
    ScimException scalarError =
        assertThrows(
            ScimException.class,
            () ->
                adaptor.patchGroup(
                    "Editors",
                    List.of(
                        patchOp(
                            "replace",
                            "members[value eq \"alice\"].value",
                            List.of(Map.of("value", "bob"), Map.of("value", "charlie")))),
                    null));
    assertEquals("invalidValue", scalarError.getScimType());

    roles.add("Reviewers");
    ScimUser patchedUser =
        adaptor.patchUser(
            "alice",
            List.of(
                patchOp(
                    "replace",
                    "groups[value pr]",
                    List.of(Map.of("value", "Editors"), Map.of("value", "Reviewers")))));
    assertEquals(2, patchedUser.getGroups().size());
    assertTrue(patchedUser.getGroups().stream().anyMatch(g -> g.getValue().equals("Editors")));
    assertTrue(patchedUser.getGroups().stream().anyMatch(g -> g.getValue().equals("Reviewers")));

    // The second payload email (promoted primary) must win, proving it was not truncated away.
    ScimUser patchedEmail =
        adaptor.patchUser(
            "alice",
            List.of(
                patchOp(
                    "replace",
                    "emails[type eq \"work\"]",
                    List.of(
                        Map.of(
                            "value",
                            "alice.secondary@example.com",
                            "type",
                            "home",
                            "primary",
                            false),
                        Map.of(
                            "value",
                            "alice.promoted@example.com",
                            "type",
                            "work",
                            "primary",
                            true)))));
    assertEquals("alice.promoted@example.com", patchedEmail.getEmails().get(0).getValue());
  }

  @Test
  void emailsFilteredRemoveDeletesMatchingEntry() {
    ScimPatchOp removeOther =
        patchOp(
            "remove",
            "emails",
            List.of(Map.of("value", "nobody@example.com", "type", "work")));
    adaptor.patchUser("alice", List.of(removeOther));
    assertEquals("alice@example.com", adaptor.getUser("alice").getEmails().get(0).getValue());

    ScimPatchOp removeWork = patchOp("remove", "emails[type eq \"work\"]", null);
    ScimUser patched = adaptor.patchUser("alice", List.of(removeWork));

    assertTrue(patched.getEmails() == null || patched.getEmails().isEmpty());
    assertNull(users.get("alice").getEmail());
  }

  @Test
  void nameFormattedAndGroupsValueFilterPatchOnUser() {
    // Dotted `name.formatted` is accepted (displayName is derived from userName by the CMS
    // mapping, so the observable contract is acceptance without disturbing other attributes).
    ScimPatchOp formatted = patchOp("replace", "name.formatted", "Alice Smith");
    ScimUser patched = adaptor.patchUser("alice", List.of(formatted));
    assertEquals("alice", patched.getUserName());
    assertEquals("alice@example.com", patched.getEmails().get(0).getValue());

    // `groups[value eq "..."]` remove on the user's only role falls back to the default role
    // (CMS users must keep at least one role), deterministically instead of a silent no-op.
    ScimPatchOp removeGroup = patchOp("remove", "groups[value eq \"Editors\"]", null);
    patched = adaptor.patchUser("alice", List.of(removeGroup));
    assertEquals(1, patched.getGroups().size());
    assertEquals("Default", patched.getGroups().get(0).getValue());
  }

  @Test
  void groupMembersValueFilterRemoveAndRename() {
    adaptor.patchGroup(
        "Editors",
        List.of(patchOp("add", "members", List.of(Map.of("value", "bob")))),
        null);

    ScimPatchOp removeAlice = patchOp("remove", "members[value eq \"ALICE\"]", null);
    ScimGroup patched = adaptor.patchGroup("Editors", List.of(removeAlice), null);
    assertEquals(1, patched.getMembers().size());
    assertEquals("bob", patched.getMembers().get(0).getValue());

    ScimPatchOp renameBob = patchOp("replace", "members[value eq \"bob\"].value", "alice");
    patched = adaptor.patchGroup("Editors", List.of(renameBob), null);
    assertEquals(1, patched.getMembers().size());
    assertEquals("alice", patched.getMembers().get(0).getValue());
  }

  @Test
  void removeMembersOrGroupsWithoutValueClearsExplicitly() {
    adaptor.patchGroup(
        "Editors",
        List.of(patchOp("add", "members", List.of(Map.of("value", "bob")))),
        null);

    // RFC 7644 remove with a path but no value removes every value at the path; previously
    // this was a silent no-op leaving membership unchanged.
    ScimGroup patched =
        adaptor.patchGroup("Editors", List.of(patchOp("remove", "members", null)), null);
    assertEquals(0, patched.getMembers().size());

    ScimUser patchedUser =
        adaptor.patchUser("alice", List.of(patchOp("remove", "groups", null)));
    assertEquals(1, patchedUser.getGroups().size());
    assertEquals("Default", patchedUser.getGroups().get(0).getValue());
  }

  @Test
  void malformedPatchValueFilterIsInvalidPath() {
    ScimPatchOp unterminated = patchOp("remove", "members[value eq \"alice\"", null);
    ScimException error =
        assertThrows(
            ScimException.class, () -> adaptor.patchGroup("Editors", List.of(unterminated), null));
    assertEquals(400, error.getHttpStatus());
    assertEquals("invalidPath", error.getScimType());

    ScimPatchOp badOperator = patchOp("replace", "emails[type xx \"work\"].value", "x@example.com");
    ScimException emailError =
        assertThrows(ScimException.class, () -> adaptor.patchUser("alice", List.of(badOperator)));
    assertEquals("invalidPath", emailError.getScimType());
  }

  @Test
  void valuePathFiltersApplyToUserAndGroupLists() {
    assertEquals(
        1,
        adaptor
            .listUsers("emails[type eq \"work\"].value eq \"alice@example.com\"", 1, 100)
            .getTotalResults());
    assertEquals(
        1, adaptor.listUsers("groups[value eq \"Editors\"]", 1, 100).getTotalResults());
    assertEquals(
        0, adaptor.listUsers("groups[value eq \"Admins\"]", 1, 100).getTotalResults());
    assertEquals(
        1, adaptor.listGroups("members[value eq \"alice\"]", 1, 100).getTotalResults());
    assertEquals(
        0, adaptor.listGroups("members[value eq \"bob\"]", 1, 100).getTotalResults());
    // Plain dotted sub-attributes evaluate any-entry too (no silent empty results).
    assertEquals(1, adaptor.listUsers("groups.value eq \"Editors\"", 1, 100).getTotalResults());
    assertEquals(1, adaptor.listGroups("members.value eq \"alice\"", 1, 100).getTotalResults());
    assertEquals(2, adaptor.listUsers("emails.type eq \"work\"", 1, 100).getTotalResults());

    for (String invalid :
        List.of(
            "emails[type eq \"work\"].value eq",
            "groups[value eq \"Editors\"",
            "emails[type eq \"work\"].bogus eq \"x\"")) {
      ScimException error =
          assertThrows(ScimException.class, () -> adaptor.listUsers(invalid, 1, 100), invalid);
      assertEquals(400, error.getHttpStatus(), invalid);
      assertEquals("invalidFilter", error.getScimType(), invalid);
    }
  }

  @Test
  void replaceGroupRemovingLastRoleKeepsDefaultRole() {
    // alice has Editors as her only role; a group PUT that drops her from Editors
    // must not persist an empty role list (@NotEmpty on PSUser.roles) — the
    // default-role fallback used by create/replace applies here too.
    ScimGroup body = new ScimGroup();
    body.setDisplayName("Editors");
    body.setMembers(List.of(new ScimGroupRef("bob")));

    adaptor.replaceGroup("Editors", body);

    assertEquals(List.of("Default"), users.get("alice").getRoles());
  }

  @Test
  void patchGroupRemovingLastRoleKeepsDefaultRole() {
    ScimPatchOp remove = new ScimPatchOp();
    remove.setOp("remove");
    remove.setPath("members");
    remove.setValue(List.of(Map.of("value", "alice")));

    adaptor.patchGroup("Editors", List.of(remove));

    assertEquals(List.of("Default"), users.get("alice").getRoles());
  }

  @Test
  void groupRemovalOfNonLastRoleRemovesNormally() {
    roles.add("Authors");
    seedUser("carol", "carol@example.com", List.of("Editors", "Authors"));
    ScimGroup body = new ScimGroup();
    body.setDisplayName("Editors");
    body.setMembers(List.of());

    adaptor.replaceGroup("Editors", body);

    assertEquals(List.of("Authors"), users.get("carol").getRoles());
  }

  @Test
  void deleteGroupRejectsSystemRolesAndUnknownGroups() {
    assertEquals(
        400, assertThrows(ScimException.class, () -> adaptor.deleteGroup("System")).getHttpStatus());
    assertEquals(
        404, assertThrows(ScimException.class, () -> adaptor.deleteGroup("NoSuch")).getHttpStatus());

    adaptor.deleteGroup("Editors");
    assertTrue(roles.stream().noneMatch(r -> r.equalsIgnoreCase("Editors")));
  }

  // -------------------------------------------------------------------------------------------
  // ETag / If-Match optimistic concurrency (#9194)
  // -------------------------------------------------------------------------------------------

  @Test
  void userEtagChangesAfterMutationAndMatchingIfMatchSucceeds() {
    String etag = ScimEtag.forUser(adaptor.getUser("alice"));

    ScimUser body = new ScimUser();
    body.setUserName("alice");
    body.setActive(Boolean.TRUE);
    body.setEmails(List.of(new ScimEmail("changed@example.com", "work", Boolean.TRUE)));
    body.setGroups(List.of(new ScimGroupRef("Editors")));

    ScimUser replaced = adaptor.replaceUser("alice", body, etag);
    String next = ScimEtag.forUser(replaced);
    assertNotEquals(etag, next, "email change must produce a new ETag");
    assertEquals(next, ScimEtag.forUser(adaptor.getUser("alice")));

    // The same ETag can be reused for another unconditional replacement and the wildcard works.
    adaptor.replaceUser("alice", body, next);
    adaptor.replaceUser("alice", body, "*");
  }

  @Test
  void staleIfMatchOnUserReplacePatchAndDeleteIs412WithoutMutation() {
    String etag = ScimEtag.forUser(adaptor.getUser("alice"));

    ScimUser staleBody = new ScimUser();
    staleBody.setUserName("alice");
    staleBody.setEmails(List.of(new ScimEmail("stale@example.com", "work", Boolean.TRUE)));
    staleBody.setGroups(List.of(new ScimGroupRef("Editors")));
    ScimException replaceError =
        assertThrows(ScimException.class, () -> adaptor.replaceUser("alice", staleBody, "\"stale\""));
    assertEquals(412, replaceError.getHttpStatus());
    assertNull(replaceError.getScimType());
    assertEquals("alice@example.com", adaptor.getUser("alice").getEmails().get(0).getValue());

    ScimPatchOp deactivate = new ScimPatchOp();
    deactivate.setOp("replace");
    deactivate.setPath("active");
    deactivate.setValue(Boolean.FALSE);
    ScimException patchError =
        assertThrows(ScimException.class, () -> adaptor.patchUser("alice", List.of(deactivate), "\"stale\""));
    assertEquals(412, patchError.getHttpStatus());
    assertEquals(Boolean.TRUE, adaptor.getUser("alice").getActive());
    assertTrue(bumped.isEmpty(), "stale PATCH must not bump sessions");

    ScimException deleteError =
        assertThrows(ScimException.class, () -> adaptor.deleteUser("alice", "\"stale\""));
    assertEquals(412, deleteError.getHttpStatus());
    assertTrue(users.containsKey("alice"));
    assertTrue(bumped.isEmpty(), "stale DELETE must not bump sessions");

    // Matching ETag still allows the conditional mutation to proceed.
    adaptor.patchUser("alice", List.of(deactivate), etag);
    assertEquals(Boolean.FALSE, adaptor.getUser("alice").getActive());
  }

  @Test
  void groupEtagTracksMembershipAndStaleIfMatchIs412ForReplacePatchDelete() {
    String etag = ScimEtag.forGroup(adaptor.getGroup("Editors"));

    ScimGroup body = new ScimGroup();
    body.setDisplayName("Editors");
    body.setMembers(List.of(new ScimGroupRef("bob")));

    ScimException replaceError =
        assertThrows(ScimException.class, () -> adaptor.replaceGroup("Editors", body, "\"stale\""));
    assertEquals(412, replaceError.getHttpStatus());
    assertTrue(
        users.get("alice").getRoles().contains("Editors"),
        "stale group PUT must not change membership");

    ScimGroup replaced = adaptor.replaceGroup("Editors", body, etag);
    String next = ScimEtag.forGroup(replaced);
    assertNotEquals(etag, next, "membership change must produce a new ETag");

    ScimPatchOp add = new ScimPatchOp();
    add.setOp("add");
    add.setPath("members");
    add.setValue(List.of(Map.of("value", "alice")));
    assertEquals(
        412,
        assertThrows(ScimException.class, () -> adaptor.patchGroup("Editors", List.of(add), "\"stale\""))
            .getHttpStatus());
    assertEquals(
        412,
        assertThrows(ScimException.class, () -> adaptor.deleteGroup("Editors", "\"stale\""))
            .getHttpStatus());
    assertTrue(roles.contains("Editors"));

    // Wildcard and matching ETag allow the conditional mutations.
    adaptor.patchGroup("Editors", List.of(add), next);
    assertTrue(users.get("alice").getRoles().contains("Editors"));
    adaptor.deleteGroup("Editors", "*");
    assertFalse(roles.contains("Editors"));
  }

  @Test
  void timestampOnlyReplaceChangesStrongEtagAndRejectsOldIfMatch() throws Exception {
    createUserWithExternalId("charlie", "charlie@example.com", "ext-1");
    String userEtag = ScimEtag.forUser(adaptor.getUser("charlie"));
    Thread.sleep(10);

    ScimUser body = new ScimUser();
    body.setUserName("charlie");
    body.setExternalId("ext-1");
    body.setEmails(List.of(new ScimEmail("charlie@example.com", "work", Boolean.TRUE)));
    ScimUser replaced = adaptor.replaceUser("charlie", body, userEtag);
    String nextUserEtag = ScimEtag.forUser(replaced);
    assertNotEquals(userEtag, nextUserEtag, "timestamp-only PUT must change the strong ETag");
    assertEquals(
        412,
        assertThrows(ScimException.class, () -> adaptor.replaceUser("charlie", body, userEtag))
            .getHttpStatus());

    ScimGroup alpha = new ScimGroup();
    alpha.setDisplayName("TeamAlpha");
    alpha.setExternalId("grp-1");
    adaptor.createGroup(alpha);
    String groupEtag = ScimEtag.forGroup(adaptor.getGroup("TeamAlpha"));
    Thread.sleep(10);

    ScimGroup groupBody = new ScimGroup();
    groupBody.setDisplayName("TeamAlpha");
    groupBody.setExternalId("grp-1");
    ScimGroup replacedGroup = adaptor.replaceGroup("TeamAlpha", groupBody, groupEtag);
    assertNotEquals(
        groupEtag, ScimEtag.forGroup(replacedGroup), "timestamp-only group PUT must change the ETag");
    assertEquals(
        412,
        assertThrows(
                ScimException.class, () -> adaptor.replaceGroup("TeamAlpha", groupBody, groupEtag))
            .getHttpStatus());
  }

  @Test
  void concurrentConditionalReplaceSerializesCheckAndWrite() throws Exception {
    IPSUserService service = fakeUserService();
    CountDownLatch inFirstUpdate = new CountDownLatch(1);
    CountDownLatch releaseFirstUpdate = new CountDownLatch(1);
    AtomicBoolean firstUpdate = new AtomicBoolean(true);
    org.mockito.Mockito.doAnswer(
            inv -> {
              PSUser updated = inv.getArgument(0);
              if (firstUpdate.compareAndSet(true, false)) {
                inFirstUpdate.countDown();
                assertTrue(releaseFirstUpdate.await(5, TimeUnit.SECONDS));
              }
              users.put(updated.getName(), copy(updated));
              return copy(updated);
            })
        .when(service)
        .update(any(PSUser.class));

    ScimProvisioningAdaptor concurrent =
        new ScimProvisioningAdaptor(
            () -> tempDir.resolve("scim-config.json"), service, fakeRoleService(), bumped::add);

    String etag = ScimEtag.forUser(concurrent.getUser("alice"));
    ScimUser firstBody = userBody("alice", "first@example.com");
    ScimUser staleBody = userBody("alice", "stale@example.com");

    ExecutorService pool = Executors.newFixedThreadPool(2);
    try {
      Future<ScimUser> winner = pool.submit(() -> concurrent.replaceUser("alice", firstBody, etag));
      assertTrue(inFirstUpdate.await(5, TimeUnit.SECONDS), "first replace must reach update");

      Future<ScimUser> stale = pool.submit(() -> concurrent.replaceUser("alice", staleBody, etag));
      // The stale writer must wait behind the in-flight mutation instead of racing past the
      // version check with the same ETag (lost-update prevention, #9194 re-review).
      assertThrows(TimeoutException.class, () -> stale.get(200, TimeUnit.MILLISECONDS));

      releaseFirstUpdate.countDown();
      winner.get(5, TimeUnit.SECONDS);
      ExecutionException failure =
          assertThrows(ExecutionException.class, () -> stale.get(5, TimeUnit.SECONDS));
      ScimException precondition = (ScimException) failure.getCause();
      assertEquals(412, precondition.getHttpStatus());
      assertEquals("first@example.com", concurrent.getUser("alice").getEmails().get(0).getValue());
    } finally {
      releaseFirstUpdate.countDown();
      pool.shutdownNow();
    }
  }

  @Test
  void userLifecycleMutationsEmitScimAuditEventsWithoutPassword() {
    ScimUser body = userBody("carol", "carol@example.com");
    body.setPassword("scim-password-9238-secret");
    adaptor.createUser(body);

    List<AuditRecord> created = recordsWithCode("SCIM-3101");
    assertEquals(1, created.size());
    assertEquals("scim", created.get(0).actor().orElseThrow());
    assertEquals("carol", created.get(0).target().orElseThrow());
    assertTrue(created.get(0).attributes().get("detail").contains("active=true"));
    assertTrue(created.get(0).attributes().get("detail").contains("Editors"));

    ScimUser replacement = userBody("carol", "carol2@example.com");
    replacement.setActive(Boolean.FALSE);
    adaptor.replaceUser("carol", replacement);

    List<AuditRecord> updated = recordsWithCode("SCIM-3102");
    assertEquals(1, updated.size());
    assertEquals("carol", updated.get(0).target().orElseThrow());
    assertTrue(updated.get(0).attributes().get("detail").contains("active=false"));

    adaptor.deleteUser("carol", null);
    assertEquals(1, recordsWithCode("SCIM-3103").size());
    assertEquals("carol", recordsWithCode("SCIM-3103").get(0).target().orElseThrow());

    for (AuditRecord record : auditRepo.findAll()) {
      String text = record.formattedLine() + record.logMessage() + record.attributes();
      assertFalse(text.contains("scim-password-9238-secret"), "password must never be audited");
      assertFalse(text.contains("good-token"), "bearer token must never be audited");
    }
  }

  @Test
  void groupLifecycleMutationsEmitScimAuditEvents() {
    ScimGroup alpha = new ScimGroup();
    alpha.setDisplayName("AuditTeam");
    alpha.setMembers(List.of(new ScimGroupRef("alice")));
    adaptor.createGroup(alpha);

    List<AuditRecord> created = recordsWithCode("SCIM-3201");
    assertEquals(1, created.size());
    assertEquals("scim", created.get(0).actor().orElseThrow());
    assertEquals("AuditTeam", created.get(0).target().orElseThrow());
    assertTrue(created.get(0).attributes().get("detail").contains("members=1"));

    ScimGroup replacement = new ScimGroup();
    replacement.setDisplayName("AuditTeam");
    replacement.setMembers(List.of(new ScimGroupRef("alice"), new ScimGroupRef("bob")));
    adaptor.replaceGroup("AuditTeam", replacement, null);

    List<AuditRecord> updated = recordsWithCode("SCIM-3202");
    assertEquals(1, updated.size());
    assertTrue(updated.get(0).attributes().get("detail").contains("members=2"));

    adaptor.deleteGroup("AuditTeam", null);
    assertEquals(1, recordsWithCode("SCIM-3203").size());
    assertEquals("AuditTeam", recordsWithCode("SCIM-3203").get(0).target().orElseThrow());
  }

  // -------------------------------------------------------------------------------------------
  // Enterprise User extension & POST /.search (#9365, RFC 7643 section 4.2 / RFC 7644 section 3.4.3)
  // -------------------------------------------------------------------------------------------

  private static ScimEnterpriseUser fullEnterprise() {
    ScimEnterpriseUser enterprise = new ScimEnterpriseUser();
    enterprise.setEmployeeNumber("E-100");
    enterprise.setCostCenter("CC-9");
    enterprise.setOrganization("Acme");
    enterprise.setDivision("EMEA");
    enterprise.setDepartment("Engineering");
    ScimEnterpriseManager manager = new ScimEnterpriseManager("bob");
    manager.setRef("https://example.com/scim/v2/Users/bob");
    manager.setDisplayName("Bob Boss");
    enterprise.setManager(manager);
    return enterprise;
  }

  private ScimUser createUserWithEnterprise(String name, ScimEnterpriseUser enterprise) {
    ScimUser body = userBody(name, name + "@example.com");
    body.setEnterpriseUser(enterprise);
    return adaptor.createUser(body);
  }

  @Test
  void createAndGetUserRoundTripEnterpriseExtension() {
    ScimUser created = createUserWithEnterprise("carol", fullEnterprise());

    assertNotNull(created.getEnterpriseUser());
    assertEquals("E-100", created.getEnterpriseUser().getEmployeeNumber());
    assertEquals("CC-9", created.getEnterpriseUser().getCostCenter());
    assertEquals("Acme", created.getEnterpriseUser().getOrganization());
    assertEquals("EMEA", created.getEnterpriseUser().getDivision());
    assertEquals("Engineering", created.getEnterpriseUser().getDepartment());
    assertEquals("bob", created.getEnterpriseUser().getManager().getValue());
    assertEquals(
        "https://example.com/scim/v2/Users/bob", created.getEnterpriseUser().getManager().getRef());
    assertEquals("Bob Boss", created.getEnterpriseUser().getManager().getDisplayName());
    assertTrue(created.getSchemas().contains(ScimEnterpriseUser.SCHEMA));
    assertTrue(created.getSchemas().contains(ScimUser.SCHEMA));

    // Read-back through a fresh GET path (sidecar-backed, not the create echo).
    ScimUser fetched = adaptor.getUser("carol");
    assertEquals("Engineering", fetched.getEnterpriseUser().getDepartment());
    assertNull(adaptor.getUser("alice").getEnterpriseUser());
  }

  @Test
  void mixedCaseEnterpriseScalarsRoundTripOnCreateAndReplace() throws Exception {
    // Regression (#9460 round 2): mixed-case enterprise scalar keys (Department,
    // EMPLOYEENUMBER, ...) were dropped on POST and erased on PUT by the case-sensitive bean
    // binding while manager sub-keys already resolved case-insensitively. Parse with
    // production-mapper settings (unknown properties ignored) the way the REST resources do.
    var mapper =
        JsonMapper.builder().disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();
    String createJson =
        "{\"userName\":\"carol\",\"active\":true,"
            + "\"emails\":[{\"value\":\"carol@example.com\",\"primary\":true}],\""
            + ScimEnterpriseUser.SCHEMA
            + "\":{\"Department\":\"Engineering\",\"EMPLOYEENUMBER\":\"E-200\","
            + "\"CostCenter\":\"CC-1\",\"ORGANIZATION\":\"Acme\",\"Division\":\"EMEA\","
            + "\"MANAGER\":{\"VaLuE\":\"bob\",\"$REF\":\"https://example.com/scim/v2/Users/bob\","
            + "\"DISPLAY\":\"Bob Boss\"},\"unknownThing\":\"ignored\"}}";

    ScimUser created = adaptor.createUser(mapper.readValue(createJson, ScimUser.class));

    assertEquals("Engineering", created.getEnterpriseUser().getDepartment());
    assertEquals("E-200", created.getEnterpriseUser().getEmployeeNumber());
    assertEquals("CC-1", created.getEnterpriseUser().getCostCenter());
    assertEquals("Acme", created.getEnterpriseUser().getOrganization());
    assertEquals("EMEA", created.getEnterpriseUser().getDivision());
    assertEquals("bob", created.getEnterpriseUser().getManager().getValue());
    assertEquals(
        "https://example.com/scim/v2/Users/bob", created.getEnterpriseUser().getManager().getRef());
    assertEquals("Bob Boss", created.getEnterpriseUser().getManager().getDisplayName());
    assertEquals("Engineering", adaptor.getUser("carol").getEnterpriseUser().getDepartment());

    // PUT with differently-cased keys updates the stored values instead of erasing them.
    String putJson =
        "{\"userName\":\"carol\",\"active\":true,"
            + "\"emails\":[{\"value\":\"carol@example.com\",\"primary\":true}],\""
            + ScimEnterpriseUser.SCHEMA
            + "\":{\"department\":\"Operations\",\"EmployeeNumber\":\"E-201\","
            + "\"MANAGER\":{\"VALUE\":\"alice\"}}}";
    ScimUser replaced = adaptor.replaceUser("carol", mapper.readValue(putJson, ScimUser.class));

    assertEquals("Operations", replaced.getEnterpriseUser().getDepartment());
    assertEquals("E-201", replaced.getEnterpriseUser().getEmployeeNumber());
    assertEquals("alice", replaced.getEnterpriseUser().getManager().getValue());
    assertEquals("Operations", adaptor.getUser("carol").getEnterpriseUser().getDepartment());
    assertEquals("E-201", adaptor.getUser("carol").getEnterpriseUser().getEmployeeNumber());
  }

  @Test
  void replaceUserRoundTripsAndClearsEnterpriseExtension() {
    createUserWithEnterprise("carol", fullEnterprise());

    ScimUser replacement = userBody("carol", "carol@example.com");
    ScimEnterpriseUser updated = fullEnterprise();
    updated.setDepartment("Operations");
    updated.setManager(new ScimEnterpriseManager("alice"));
    replacement.setEnterpriseUser(updated);
    ScimUser replaced = adaptor.replaceUser("carol", replacement);
    assertEquals("Operations", replaced.getEnterpriseUser().getDepartment());
    assertEquals("alice", replaced.getEnterpriseUser().getManager().getValue());
    assertNull(replaced.getEnterpriseUser().getManager().getDisplayName());

    // PUT without the extension clears it, exactly like an omitted externalId.
    ScimUser bare = userBody("carol", "carol@example.com");
    ScimUser cleared = adaptor.replaceUser("carol", bare);
    assertNull(cleared.getEnterpriseUser());
    assertNull(adaptor.getUser("carol").getEnterpriseUser());
    assertFalse(cleared.getSchemas().contains(ScimEnterpriseUser.SCHEMA));
  }

  @Test
  void patchEnterpriseScalarBareQualifiedAndRemove() {
    createUserWithEnterprise("carol", fullEnterprise());

    // Schema-qualified path (Entra form): prefix stripped by the PATCH target parser.
    ScimUser patched =
        adaptor.patchUser(
            "carol",
            List.of(
                patchOp(
                    "replace",
                    ScimEnterpriseUser.SCHEMA + ":department",
                    "Platform")));
    assertEquals("Platform", patched.getEnterpriseUser().getDepartment());
    // Untouched enterprise attributes survive the patch fold.
    assertEquals("E-100", patched.getEnterpriseUser().getEmployeeNumber());
    assertEquals("bob", patched.getEnterpriseUser().getManager().getValue());

    // Bare scalar patch.
    patched =
        adaptor.patchUser("carol", List.of(patchOp("add", "employeeNumber", "E-200")));
    assertEquals("E-200", patched.getEnterpriseUser().getEmployeeNumber());

    // Remove clears only the addressed attribute.
    patched = adaptor.patchUser("carol", List.of(patchOp("remove", "costCenter", null)));
    assertNull(patched.getEnterpriseUser().getCostCenter());
    assertEquals("Platform", patched.getEnterpriseUser().getDepartment());
  }

  @Test
  void patchEnterpriseManagerWholeSubAttributesAndRemove() {
    createUserWithEnterprise("carol", fullEnterprise());

    // manager.value dot-path updates only the value.
    ScimUser patched =
        adaptor.patchUser("carol", List.of(patchOp("replace", "manager.value", "alice")));
    assertEquals("alice", patched.getEnterpriseUser().getManager().getValue());
    assertEquals("Bob Boss", patched.getEnterpriseUser().getManager().getDisplayName());

    // Qualified manager.displayName.
    patched =
        adaptor.patchUser(
            "carol",
            List.of(
                patchOp(
                    "replace",
                    ScimEnterpriseUser.SCHEMA + ":manager.displayName",
                    "Alice Chief")));
    assertEquals("Alice Chief", patched.getEnterpriseUser().getManager().getDisplayName());

    // Whole manager object replace.
    patched =
        adaptor.patchUser(
            "carol",
            List.of(
                patchOp(
                    "replace",
                    "manager",
                    Map.of("value", "bob", "displayName", "Bob Boss", "$ref", "https://x/bob"))));
    assertEquals("bob", patched.getEnterpriseUser().getManager().getValue());
    assertEquals("https://x/bob", patched.getEnterpriseUser().getManager().getRef());

    // Bare-string manager form.
    patched = adaptor.patchUser("carol", List.of(patchOp("replace", "manager", "alice")));
    assertEquals("alice", patched.getEnterpriseUser().getManager().getValue());

    // Remove manager sub-attribute, then the whole manager.
    patched = adaptor.patchUser("carol", List.of(patchOp("remove", "manager.displayName", null)));
    assertNull(patched.getEnterpriseUser().getManager().getDisplayName());
    patched = adaptor.patchUser("carol", List.of(patchOp("remove", "manager", null)));
    assertNull(patched.getEnterpriseUser().getManager());
    assertEquals("Engineering", patched.getEnterpriseUser().getDepartment());
  }

  @Test
  void patchManagerAddPreservesUnspecifiedSubAttributesAndAppliesSupplied() {
    createUserWithEnterprise("carol", fullEnterprise());

    // Whole-manager add (path form) mentioning only displayName must keep value/$ref.
    ScimUser patched =
        adaptor.patchUser(
            "carol",
            List.of(patchOp("add", "manager", Map.of("displayName", "Alice Chief"))));
    assertEquals("bob", patched.getEnterpriseUser().getManager().getValue());
    assertEquals(
        "https://example.com/scim/v2/Users/bob", patched.getEnterpriseUser().getManager().getRef());
    assertEquals("Alice Chief", patched.getEnterpriseUser().getManager().getDisplayName());

    // Every supplied field of an add is applied (value + $ref here), unspecified displayName kept.
    patched =
        adaptor.patchUser(
            "carol",
            List.of(
                patchOp(
                    "add",
                    "manager",
                    Map.of("value", "alice", "$ref", "https://example.com/scim/v2/Users/alice"))));
    assertEquals("alice", patched.getEnterpriseUser().getManager().getValue());
    assertEquals(
        "https://example.com/scim/v2/Users/alice", patched.getEnterpriseUser().getManager().getRef());
    assertEquals("Alice Chief", patched.getEnterpriseUser().getManager().getDisplayName());

    // Pathless add:{manager:{...}} merges the same way.
    patched =
        adaptor.patchUser(
            "carol",
            List.of(patchOp("add", null, Map.of("manager", Map.of("displayName", "Alice Boss")))));
    assertEquals("alice", patched.getEnterpriseUser().getManager().getValue());
    assertEquals(
        "https://example.com/scim/v2/Users/alice", patched.getEnterpriseUser().getManager().getRef());
    assertEquals("Alice Boss", patched.getEnterpriseUser().getManager().getDisplayName());

    // Bare-string add updates value but keeps the seeded $ref/displayName.
    patched = adaptor.patchUser("carol", List.of(patchOp("add", "manager", "carol-boss")));
    assertEquals("carol-boss", patched.getEnterpriseUser().getManager().getValue());
    assertEquals(
        "https://example.com/scim/v2/Users/alice", patched.getEnterpriseUser().getManager().getRef());
    assertEquals("Alice Boss", patched.getEnterpriseUser().getManager().getDisplayName());

    // Replace still swaps wholesale: unmentioned sub-attributes are cleared.
    patched =
        adaptor.patchUser(
            "carol", List.of(patchOp("replace", "manager", Map.of("value", "bob2"))));
    assertEquals("bob2", patched.getEnterpriseUser().getManager().getValue());
    assertNull(patched.getEnterpriseUser().getManager().getRef());
    assertNull(patched.getEnterpriseUser().getManager().getDisplayName());
  }

  @Test
  void patchManagerRefPathIsCaseInsensitive() {
    createUserWithEnterprise("carol", fullEnterprise());

    // SCIM attribute names are case-insensitive: manager.$REF must apply like manager.$ref.
    ScimUser patched =
        adaptor.patchUser(
            "carol",
            List.of(
                patchOp("replace", "manager.$REF", "https://example.com/scim/v2/Users/alice")));
    assertEquals(
        "https://example.com/scim/v2/Users/alice", patched.getEnterpriseUser().getManager().getRef());
    assertEquals("bob", patched.getEnterpriseUser().getManager().getValue());
    assertEquals("Bob Boss", patched.getEnterpriseUser().getManager().getDisplayName());

    // Schema-qualified mixed-case form resolves the same sub-attribute.
    patched =
        adaptor.patchUser(
            "carol",
            List.of(
                patchOp(
                    "replace",
                    ScimEnterpriseUser.SCHEMA + ":manager.$Ref",
                    "https://example.com/scim/v2/Users/dave")));
    assertEquals(
        "https://example.com/scim/v2/Users/dave", patched.getEnterpriseUser().getManager().getRef());
    assertEquals("bob", patched.getEnterpriseUser().getManager().getValue());
  }

  @Test
  void patchManagerNullValueClearsManager() {
    createUserWithEnterprise("carol", fullEnterprise());

    // Whole-manager replace with null clears the optional manager, keeping sibling attributes.
    ScimUser patched =
        adaptor.patchUser("carol", List.of(patchOp("replace", "manager", null)));
    assertNull(patched.getEnterpriseUser().getManager());
    assertEquals("Engineering", patched.getEnterpriseUser().getDepartment());

    // Recreate, then clear via a whole-extension add body carrying manager:null.
    patched =
        adaptor.patchUser(
            "carol", List.of(patchOp("replace", "manager", Map.of("value", "bob"))));
    assertEquals("bob", patched.getEnterpriseUser().getManager().getValue());
    Map<String, Object> extensionWithNullManager = new LinkedHashMap<>();
    extensionWithNullManager.put("manager", null);
    patched =
        adaptor.patchUser(
            "carol", List.of(patchOp("add", ScimEnterpriseUser.SCHEMA, extensionWithNullManager)));
    assertNull(patched.getEnterpriseUser().getManager());
    assertEquals("Engineering", patched.getEnterpriseUser().getDepartment());

    // Recreate, then clear via a pathless body carrying manager:null.
    patched =
        adaptor.patchUser(
            "carol", List.of(patchOp("replace", "manager", Map.of("value", "bob"))));
    assertEquals("bob", patched.getEnterpriseUser().getManager().getValue());
    Map<String, Object> pathlessNullManager = new LinkedHashMap<>();
    pathlessNullManager.put("manager", null);
    patched =
        adaptor.patchUser("carol", List.of(patchOp("replace", null, pathlessNullManager)));
    assertNull(patched.getEnterpriseUser().getManager());
    assertEquals("Engineering", patched.getEnterpriseUser().getDepartment());
  }

  @Test
  void patchWholeEnterpriseExtensionByUrnPathAndPathlessKey() {
    createUserWithEnterprise("carol", fullEnterprise());

    // Whole-extension replace by URN path: unmentioned attributes are cleared.
    ScimUser patched =
        adaptor.patchUser(
            "carol",
            List.of(
                patchOp(
                    "replace",
                    ScimEnterpriseUser.SCHEMA,
                    Map.of("department", "Security", "employeeNumber", "E-300"))));
    assertEquals("Security", patched.getEnterpriseUser().getDepartment());
    assertEquals("E-300", patched.getEnterpriseUser().getEmployeeNumber());
    assertNull(patched.getEnterpriseUser().getCostCenter());
    assertNull(patched.getEnterpriseUser().getManager());

    // Whole-extension add merges into the existing extension.
    patched =
        adaptor.patchUser(
            "carol",
            List.of(
                patchOp(
                    "add",
                    ScimEnterpriseUser.SCHEMA,
                    Map.of("organization", "Acme2", "manager", Map.of("value", "bob")))));
    assertEquals("Security", patched.getEnterpriseUser().getDepartment());
    assertEquals("Acme2", patched.getEnterpriseUser().getOrganization());
    assertEquals("bob", patched.getEnterpriseUser().getManager().getValue());

    // Pathless body carrying the extension URN as a member key (#9460 round 3): a pathless
    // replace applies the supplied attributes onto the existing extension, like every other
    // pathless form, so unmentioned enterprise fields survive (only a URN-addressed replace
    // swaps the whole extension).
    patched =
        adaptor.patchUser(
            "carol",
            List.of(
                patchOp(
                    "replace",
                    null,
                    Map.of(ScimEnterpriseUser.SCHEMA, Map.of("division", "APAC")))));
    assertEquals("APAC", patched.getEnterpriseUser().getDivision());
    assertEquals("Security", patched.getEnterpriseUser().getDepartment());
    assertEquals("E-300", patched.getEnterpriseUser().getEmployeeNumber());
    assertEquals("Acme2", patched.getEnterpriseUser().getOrganization());
    assertEquals("bob", patched.getEnterpriseUser().getManager().getValue());

    // Whole-extension remove clears everything.
    patched =
        adaptor.patchUser(
            "carol", List.of(patchOp("remove", ScimEnterpriseUser.SCHEMA, null)));
    assertNull(patched.getEnterpriseUser());
  }

  @Test
  void pathlessEnterpriseReplacePreservesUnmentionedFields() {
    // Regression (#9460 round 3): a pathless replace carrying the enterprise URN used to
    // delegate to whole-extension replace, wiping every unmentioned field. It must preserve
    // unmentioned enterprise fields like every other pathless form.
    createUserWithEnterprise("carol", fullEnterprise());

    ScimUser patched =
        adaptor.patchUser(
            "carol",
            List.of(
                patchOp(
                    "replace",
                    null,
                    Map.of(ScimEnterpriseUser.SCHEMA, Map.of("division", "APAC")))));
    assertEquals("APAC", patched.getEnterpriseUser().getDivision());
    assertEquals("E-100", patched.getEnterpriseUser().getEmployeeNumber());
    assertEquals("CC-9", patched.getEnterpriseUser().getCostCenter());
    assertEquals("Acme", patched.getEnterpriseUser().getOrganization());
    assertEquals("Engineering", patched.getEnterpriseUser().getDepartment());
    assertEquals("bob", patched.getEnterpriseUser().getManager().getValue());
    assertEquals(
        "https://example.com/scim/v2/Users/bob", patched.getEnterpriseUser().getManager().getRef());
    assertEquals("Bob Boss", patched.getEnterpriseUser().getManager().getDisplayName());

    // A supplied manager still swaps wholesale on pathless replace, siblings preserved.
    patched =
        adaptor.patchUser(
            "carol",
            List.of(
                patchOp(
                    "replace",
                    null,
                    Map.of(
                        ScimEnterpriseUser.SCHEMA, Map.of("manager", Map.of("value", "alice"))))));
    assertEquals("alice", patched.getEnterpriseUser().getManager().getValue());
    assertNull(patched.getEnterpriseUser().getManager().getRef());
    assertNull(patched.getEnterpriseUser().getManager().getDisplayName());
    assertEquals("Engineering", patched.getEnterpriseUser().getDepartment());
    assertEquals("APAC", patched.getEnterpriseUser().getDivision());

    // Pathless add merges the manager's mentioned sub-attributes, keeping the rest.
    patched =
        adaptor.patchUser(
            "carol",
            List.of(
                patchOp(
                    "add",
                    null,
                    Map.of(
                        ScimEnterpriseUser.SCHEMA,
                        Map.of("manager", Map.of("displayName", "Alice Chief"))))));
    assertEquals("alice", patched.getEnterpriseUser().getManager().getValue());
    assertEquals("Alice Chief", patched.getEnterpriseUser().getManager().getDisplayName());
    assertEquals("Engineering", patched.getEnterpriseUser().getDepartment());
  }

  @Test
  void uppercaseEnterpriseUrnKeyRoundTripsOnCreateAndReplace() throws Exception {
    // Regression (#9460 round 3): the enterprise URN property bound exact-case only, so an
    // uppercase URN key silently dropped the extension on create and erased stored data on
    // PUT. Parse with production-mapper settings the way the REST resources do.
    var mapper =
        JsonMapper.builder().disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();
    String upperUrn = ScimEnterpriseUser.SCHEMA.toUpperCase(Locale.ROOT);
    String createJson =
        "{\"userName\":\"carol\",\"active\":true,"
            + "\"emails\":[{\"value\":\"carol@example.com\",\"primary\":true}],\""
            + upperUrn
            + "\":{\"department\":\"Engineering\",\"employeeNumber\":\"E-200\","
            + "\"manager\":{\"value\":\"bob\"}}}";

    ScimUser created = adaptor.createUser(mapper.readValue(createJson, ScimUser.class));

    assertNotNull(created.getEnterpriseUser());
    assertEquals("Engineering", created.getEnterpriseUser().getDepartment());
    assertEquals("E-200", created.getEnterpriseUser().getEmployeeNumber());
    assertEquals("bob", created.getEnterpriseUser().getManager().getValue());
    assertEquals("Engineering", adaptor.getUser("carol").getEnterpriseUser().getDepartment());

    // PUT with the uppercase URN updates the stored extension instead of erasing it.
    String putJson =
        "{\"userName\":\"carol\",\"active\":true,"
            + "\"emails\":[{\"value\":\"carol@example.com\",\"primary\":true}],\""
            + upperUrn
            + "\":{\"department\":\"Operations\",\"employeeNumber\":\"E-201\"}}";
    ScimUser replaced = adaptor.replaceUser("carol", mapper.readValue(putJson, ScimUser.class));

    assertEquals("Operations", replaced.getEnterpriseUser().getDepartment());
    assertEquals("E-201", replaced.getEnterpriseUser().getEmployeeNumber());
    assertEquals("Operations", adaptor.getUser("carol").getEnterpriseUser().getDepartment());
    assertEquals("E-201", adaptor.getUser("carol").getEnterpriseUser().getEmployeeNumber());
  }

  @Test
  void patchEnterpriseErrorsAre400() {
    createUserWithEnterprise("carol", fullEnterprise());

    ScimException unknownField =
        assertThrows(
            ScimException.class,
            () ->
                adaptor.patchUser(
                    "carol",
                    List.of(patchOp("replace", ScimEnterpriseUser.SCHEMA + ":nickname", "car"))));
    assertEquals(400, unknownField.getHttpStatus());
    assertEquals("invalidPath", unknownField.getScimType());

    ScimException unknownManagerSub =
        assertThrows(
            ScimException.class,
            () ->
                adaptor.patchUser(
                    "carol",
                    List.of(patchOp("replace", "manager", Map.of("nickname", "boss")))));
    assertEquals(400, unknownManagerSub.getHttpStatus());
    assertEquals("invalidPath", unknownManagerSub.getScimType());

    ScimException objectScalar =
        assertThrows(
            ScimException.class,
            () ->
                adaptor.patchUser(
                    "carol",
                    List.of(patchOp("replace", "department", Map.of("x", "y")))));
    assertEquals(400, objectScalar.getHttpStatus());
    assertEquals("invalidValue", objectScalar.getScimType());

    ScimException wholeNotObject =
        assertThrows(
            ScimException.class,
            () ->
                adaptor.patchUser(
                    "carol", List.of(patchOp("replace", ScimEnterpriseUser.SCHEMA, "nope"))));
    assertEquals(400, wholeNotObject.getHttpStatus());
    assertEquals("invalidValue", wholeNotObject.getScimType());
  }

  @Test
  void enterpriseAttributesAreFilterableAndSortable() {
    createUserWithEnterprise("carol", fullEnterprise());
    ScimEnterpriseUser daveEnterprise = fullEnterprise();
    daveEnterprise.setDepartment("Analytics");
    daveEnterprise.setEmployeeNumber("E-050");
    createUserWithEnterprise("dave", daveEnterprise);

    // Bare and schema-qualified enterprise filters (the qualified form is what Entra sends).
    assertEquals(1, adaptor.listUsers("department eq \"Engineering\"", 1, 100).getTotalResults());
    assertEquals(
        1,
        adaptor
            .listUsers(
                ScimEnterpriseUser.SCHEMA + ":department eq \"Engineering\"", 1, 100)
            .getTotalResults());
    assertEquals(
        "carol",
        adaptor
            .listUsers(ScimEnterpriseUser.SCHEMA + ":employeeNumber eq \"E-100\"", 1, 100)
            .getResources()
            .get(0)
            .getUserName());
    assertEquals(2, adaptor.listUsers("manager.value eq \"bob\"", 1, 100).getTotalResults());
    assertEquals(2, adaptor.listUsers("manager pr", 1, 100).getTotalResults());
    assertEquals(0, adaptor.listUsers("department eq \"Nowhere\"", 1, 100).getTotalResults());

    // Sorting by an enterprise attribute (bare and qualified), Nones last ascending.
    var ascending = adaptor.listUsers(null, 1, 100, "department", "ascending");
    assertEquals("dave", ascending.getResources().get(0).getUserName());
    assertEquals("carol", ascending.getResources().get(1).getUserName());
    var descending =
        adaptor.listUsers(null, 1, 100, ScimEnterpriseUser.SCHEMA + ":department", "descending");
    List<String> descendingEnterpriseUsers =
        descending.getResources().stream()
            .filter(u -> u.getEnterpriseUser() != null)
            .map(ScimUser::getUserName)
            .toList();
    assertEquals(List.of("carol", "dave"), descendingEnterpriseUsers);
  }

  @Test
  void searchUsersAndGroupsReuseFilterSortAndPagination() {
    createUserWithEnterprise("carol", fullEnterprise());
    createUserWithExternalId("dave", "dave@example.com", "ext-dave");

    ScimSearchRequest search = new ScimSearchRequest();
    search.setSchemas(List.of(ScimSearchRequest.SCHEMA));
    search.setFilter("department eq \"Engineering\"");
    search.setStartIndex(1);
    search.setCount(10);
    var users = adaptor.searchUsers(search);
    assertEquals(1, users.getTotalResults());
    assertEquals("carol", users.getResources().get(0).getUserName());
    assertEquals("Engineering", users.getResources().get(0).getEnterpriseUser().getDepartment());

    // Pagination + sorting through .search.
    ScimSearchRequest page = new ScimSearchRequest();
    page.setSortBy("userName");
    page.setSortOrder("descending");
    page.setStartIndex(1);
    page.setCount(2);
    var firstPage = adaptor.searchUsers(page);
    assertEquals(4, firstPage.getTotalResults());
    assertEquals(2, firstPage.getResources().size());
    assertEquals("dave", firstPage.getResources().get(0).getUserName());

    // Defaults: empty request lists with GET defaults.
    assertEquals(4, adaptor.searchUsers(new ScimSearchRequest()).getTotalResults());

    // Invalid requests fail 400 invalidValue before any listing.
    ScimSearchRequest badCount = new ScimSearchRequest();
    badCount.setCount(-1);
    assertEquals(400, assertThrows(ScimException.class, () -> adaptor.searchUsers(badCount)).getHttpStatus());
    assertEquals(
        400,
        assertThrows(ScimException.class, () -> adaptor.searchUsers(null)).getHttpStatus());

    // Bad filter keeps the invalidFilter contract.
    ScimSearchRequest badFilter = new ScimSearchRequest();
    badFilter.setFilter("nope eq \"x\"");
    ScimException filterError =
        assertThrows(ScimException.class, () -> adaptor.searchGroups(badFilter));
    assertEquals("invalidFilter", filterError.getScimType());

    ScimSearchRequest groupSearch = new ScimSearchRequest();
    groupSearch.setFilter("displayName eq \"Editors\"");
    assertEquals(1, adaptor.searchGroups(groupSearch).getTotalResults());
  }

  @Test
  void deleteUserClearsEnterpriseExtension() {
    createUserWithEnterprise("carol", fullEnterprise());
    adaptor.deleteUser("carol", null);

    // Re-created user starts with no enterprise residue from the deleted record.
    ScimUser recreated = adaptor.createUser(userBody("carol", "carol@example.com"));
    assertNull(recreated.getEnterpriseUser());
    assertNull(adaptor.getUser("carol").getEnterpriseUser());
  }

  private static ScimUser userBody(String name, String email) {
    ScimUser body = new ScimUser();
    body.setUserName(name);
    body.setActive(Boolean.TRUE);
    body.setEmails(List.of(new ScimEmail(email, "work", Boolean.TRUE)));
    body.setGroups(List.of(new ScimGroupRef("Editors")));
    return body;
  }
}
