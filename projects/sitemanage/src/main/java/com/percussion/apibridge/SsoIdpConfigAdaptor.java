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

import com.percussion.rest.sso.ClaimRoleMapping;
import com.percussion.rest.sso.ISsoIdpConfigAdaptor;
import com.percussion.rest.sso.SsoClaimMappingOutcome;
import com.percussion.rest.sso.SsoClaimMappingPreviewRequest;
import com.percussion.rest.sso.SsoClaimMappingPreviewResult;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoIdpCertificate;
import com.percussion.rest.sso.SsoIdpConfigBundle;
import com.percussion.rest.sso.SsoIdpConfigImportRequest;
import com.percussion.rest.sso.SsoIdpConfigImportResult;
import com.percussion.rest.sso.SsoIdpConfigImportRow;
import com.percussion.rest.sso.SsoIdpConfigTestResult;
import com.percussion.rest.sso.SsoIdpActiveSessions;
import com.percussion.rest.sso.SsoIdpSessionRevocationResult;
import com.percussion.rest.sso.SsoIdpSessionSummary;
import com.percussion.rest.sso.SsoJwksDiagnostics;
import com.percussion.rest.sso.SsoLoginPolicy;
import com.percussion.rest.sso.SsoOidcDiscoveryChange;
import com.percussion.rest.sso.SsoOidcDiscoveryRefreshResult;
import com.percussion.rest.sso.SsoRoleSyncMode;
import com.percussion.rest.sso.SsoProviderType;
import com.intsof.percussioncms.auditlog.codes.SsoAuditErrorCodes;
import com.percussion.services.audit.PSSystemAuditLogger;
import com.percussion.services.auth.IPSAuthSecurityDao;
import com.percussion.services.auth.PSAuthServiceLocator;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.sso.IPSSsoIdpConfigStore;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.PSSsoIdpConfigSnapshot;
import com.percussion.services.auth.sso.PSSsoLoginException;
import com.percussion.security.PSEncryptor;
import com.percussion.security.PSEncryptionException;
import com.percussion.server.PSServer;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import jakarta.servlet.http.HttpSession;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.beans.PropertyChangeEvent;
import java.io.File;
import java.io.IOException;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * SSO identity-provider configuration registry (#8978, parent #8977 Track A).
 *
 * <p>There is no Workbench twin for IdP configuration (no {@code IPS*DesignWs} owns it), so this
 * adaptor is the documented ALT system owner: provider configurations persist in a JSON registry
 * under the install tree ({@code rxconfig/SsoIdp/idp-configs.json} below the Rx dir), resolved
 * with portable NIO {@link Path} APIs — the same pattern as {@link ApiKeyScopeAdaptor}.
 *
 * <p>Secret handling is fail-closed: client secrets and SAML signing private keys are encrypted
 * with {@link PSEncryptor} (AES, key under {@code rxconfig/secure}) before they reach the
 * registry file, are never returned by the REST DTOs, and a failure to encrypt aborts the save
 * instead of falling back to plaintext. Writes are atomic (temp file + move); corrupted registries
 * read as empty (logged); every method requires the Admin role (403 otherwise), and the high-risk
 * mutations ({@code saveConfig}, {@code deleteConfig}, {@code importSamlMetadata}, bundle
 * import apply ({@code dryRun=false} only), OIDC discovery refresh, manual SAML metadata
 * refresh, and SP keypair promotion (#9799)) additionally require recent MFA step-up when the
 * acting admin has an enrolled factor (#9707, #9777). The scheduled background SAML refresher is server-initiated (no acting
 * session) and is not gated.
 */
@PSSiteManageBean
@Lazy
public class SsoIdpConfigAdaptor implements ISsoIdpConfigAdaptor {

  private static final Logger log = LogManager.getLogger(SsoIdpConfigAdaptor.class);

  static final String ADMIN_REQUIRED_LIST = "Admin role required to browse SSO identity providers";
  static final String ADMIN_REQUIRED_WRITE = "Admin role required to update SSO identity providers";
  static final String ADMIN_REQUIRED_DELETE = "Admin role required to delete SSO identity providers";
  static final String ADMIN_REQUIRED_TEST = "Admin role required to test SSO identity providers";
  static final String ADMIN_REQUIRED_JWKS =
      "Admin role required to inspect SSO JWKS diagnostics";
  static final String ADMIN_REQUIRED_PREVIEW =
      "Admin role required to preview SSO claim mappings";
  static final String ADMIN_REQUIRED_DISCOVERY =
      "Admin role required to refresh OIDC discovery for SSO identity providers";
  static final String ADMIN_REQUIRED_SESSIONS =
      "Admin role required to inspect active SSO sessions";
  static final String ADMIN_REQUIRED_REVOKE_SESSIONS =
      "Admin role required to revoke active SSO sessions for an identity provider";

  /**
   * Upper bound on shared-registration claim/enforce/delete passes for one provider kill switch
   * (#9911/#9944): a sign-in that completes while the switch is running is caught, enforced, and
   * deleted on the next pass, while a broken store cannot loop indefinitely — registrations left
   * after the last pass fail the switch retryably instead of reporting success.
   */
  private static final int MAX_PROVIDER_REVOKE_PASSES = 3;
  static final String INVALID_ID = "Invalid identity provider id";
  static final String ID_MISMATCH = "Body id must match the path identity provider id";
  static final String PROVIDER_NOT_FOUND = "Identity provider not found";
  static final String TYPE_CHANGE_FORBIDDEN =
      "Identity provider type cannot be changed; delete and recreate the provider";

  /** Provider ids are registry keys: start with a letter, then letters/digits/dash/dot. */
  private static final Pattern SAFE_ID = Pattern.compile("[A-Za-z][A-Za-z0-9_.-]{0,63}");

  static final String REGISTRY_DIR_NAME = "SsoIdp";
  static final String REGISTRY_FILE_NAME = "idp-configs.json";

  private static final int MAX_TEXT_LENGTH = 1024;
  private static final int MAX_CERT_LENGTH = 16384;
  private static final int MAX_SECRET_LENGTH = 4096;
  private static final int MAX_MAPPINGS = 100;
  private static final int MAX_IDP_CERTIFICATES = 5;
  private static final int MAX_URL_LENGTH = 2048;
  private static final int MAX_CLAIM_NAME_LENGTH = 256;
  /** Bounds for the OIDC authentication-policy controls (#9318). */
  private static final int MAX_PROMPT_LENGTH = 256;
  private static final int MAX_ACR_VALUE_LENGTH = 128;
  private static final int MAX_ACR_VALUES = 10;
  static final int MAX_MAX_AGE_SECONDS = 604800;

  /**
   * Bounds for the persisted SAML metadata refresh schedule (#9364): the interval is 0 (manual
   * refresh only) or 1–720 hours; a stored refresh error is capped so a hostile or broken IdP
   * document can never bloat the registry.
   */
  static final int MAX_METADATA_REFRESH_INTERVAL_HOURS = 720;

  static final int MAX_METADATA_REFRESH_ERROR_LENGTH = 256;

  /** Background metadata-refresh tick: due providers are re-checked hourly (#9364). */
  static final long METADATA_REFRESH_TICK_MINUTES = 60;

  static final long METADATA_REFRESH_INITIAL_DELAY_MINUTES = 5;

  /** OIDC {@code prompt} values accepted on save (#9318); {@code none} must stand alone. */
  private static final Set<String> PROMPT_VALUES =
      Set.of("none", "login", "consent", "select_account");
  /** Bounds for one dry-run sample-claims payload (#9241): generous for real IdP claim sets. */
  private static final int MAX_PREVIEW_CLAIMS = 200;
  private static final int MAX_PREVIEW_CLAIM_VALUES = 100;

  /** OIDC token-endpoint client authentication values accepted on save (#9056, #9361). */
  private static final Set<String> TOKEN_AUTH_METHODS =
      Set.of(
          SsoIdpConfig.TOKEN_AUTH_METHOD_AUTO,
          SsoIdpConfig.TOKEN_AUTH_METHOD_CLIENT_SECRET_BASIC,
          SsoIdpConfig.TOKEN_AUTH_METHOD_CLIENT_SECRET_POST,
          SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT);

  /**
   * SAML NameID formats accepted on save (#9317): only the formats the assertion parser can
   * actually consume <em>and</em> whose values are stable enough to identify a returning user.
   * Blank means the historical {@code unspecified} default; anything else is a 400. The
   * remaining standard formats are deliberately excluded until the needed handling exists —
   * accepting them would save a configuration whose conforming sign-ins are guaranteed to
   * fail: {@code encrypted} requires {@code EncryptedID} decryption (only
   * {@code EncryptedAssertion} decryption exists in {@code SsoSamlLoginService}).
   * {@code persistent} NameIDs are opaque (Core §8.3.7 — commonly {@code =} padding or
   * {@code /}): the parser preserves the bounded opaque subject through account-link
   * resolution and validates only the effective CMS user name (#9354 round 4), so a linked
   * opaque subject signs in as its linked user and an unlinked opaque subject is rejected
   * cleanly instead of being JIT-provisioned under the opaque value. The extended formats
   * ({@code WindowsDomainQualifiedName}, {@code X509SubjectName}, {@code kerberos}) became
   * consumable in #9952: {@link SsoSamlNameIdCanonicalizer} defines their canonicalization
   * (realm/domain upper-casing, RFC 2253 DN normalization) and rejects malformed values
   * fail-closed at sign-in, so the canonical form is a stable account-link key. Canonical
   * extended values that are not usable CMS user names (a DN, {@code DOMAIN&#92;user}, a
   * kerberos principal with an instance) resolve only through an account link or a
   * configured stable attribute — exactly the opaque-persistent posture above.
   * {@code transient} parses, but its identifiers are ephemeral per login (Core §8.3.4), so it
   * is accepted only when a usable {@code stableAttribute} is configured (#9416, after #9422):
   * sign-in then resolves the stable authenticated attribute before any NameID/account-link
   * mapping ({@code SsoSamlLoginService.completeLogin}), and the ephemeral NameID never
   * becomes a CMS user name or link key. Without a stable attribute an honoring IdP would
   * break returning users ({@code PROVISIONING_DENIED} with JIT disabled, a fresh JIT account
   * per login with JIT enabled), so save and {@code testConfig} reject/flag it (#9354 round
   * 3). The {@code SsoIdpConfig.NAMEID_FORMAT_*} constants keep their correct standard URNs
   * (encrypted/kerberos/transient are SAML 2.0; X509/Windows keep their SAML 1.1 URNs with
   * X/W casing, Core §8.3.3/§8.3.4); only {@code encrypted} remains excluded, until
   * {@code EncryptedID} decryption exists. The admin UI offers exactly this consumable set,
   * with transient gated on the stable attribute.
   */
  private static final Set<String> NAMEID_FORMATS =
      Set.of(
          SsoIdpConfig.NAMEID_FORMAT_UNSPECIFIED,
          SsoIdpConfig.NAMEID_FORMAT_PERSISTENT,
          SsoIdpConfig.NAMEID_FORMAT_EMAIL,
          SsoIdpConfig.NAMEID_FORMAT_KERBEROS,
          SsoIdpConfig.NAMEID_FORMAT_X509_SUBJECT_NAME,
          SsoIdpConfig.NAMEID_FORMAT_WINDOWS_DOMAIN_QUALIFIED_NAME);

  /**
   * SAML attribute names commonly carrying the user's email address (#9422). Email attributes
   * never select a CMS user: configuring one as {@code stableAttribute} is rejected on save,
   * and the login path refuses it as defense in depth for legacy/hand-edited registry entries.
   */
  static final String[] EMAIL_ATTRIBUTES = {
    "email",
    "mail",
    "urn:oid:0.9.2342.19200300.100.1.3",
    "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress"
  };

  /** Whether the attribute name is one of the email attributes (case-insensitive, #9422). */
  static boolean isEmailAttributeName(String attributeName) {
    if (attributeName == null) {
      return false;
    }
    String trimmed = attributeName.trim();
    for (String emailAttribute : EMAIL_ATTRIBUTES) {
      if (emailAttribute.equalsIgnoreCase(trimmed)) {
        return true;
      }
    }
    return false;
  }

  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

  private final Supplier<Path> registryFile;
  private final Supplier<IPSSsoIdpConfigStore> databaseStore;
  private final BooleanSupplier adminChecker;
  private final SecretCipher cipher;
  private final SsoLiveIdpProbe.Fetcher liveFetcher;
  private final Supplier<List<String>> allRolesSupplier;
  private transient SsoOidcJwksCache jwksCache;

  /**
   * Serializes registry read-modify-write transactions (save/delete). Atomic file replacement
   * alone loses concurrent updates: two saves can read independent snapshots and the last writer
   * wins, silently dropping the other's provider (Codex P2, #8978).
   */
  private final Object registryLock = new Object();

  /** Injected by Spring in production; unused when {@link #adminChecker} is overridden in tests. */
  @Autowired(required = false)
  private IPSUserService userService;

  /**
   * MFA service for recent-step-up enforcement on high-risk IdP mutations (#9707). Optional so
   * isolated unit contexts without the MFA bean still load, matching {@code AuthProfileAdaptor};
   * production Spring wiring supplies the bean.
   */
  @Autowired(required = false)
  private IPSMfaService mfaService;

  /** Current-session seam for step-up checks; defaults to the request-bound session. */
  Supplier<HttpSession> sessionSupplier = AuthMfaAdaptor::resolveCurrentSession;

  @Autowired(required = false)
  public void setMfaService(IPSMfaService mfaService) {
    this.mfaService = mfaService;
  }

  /** Package-visible seam for isolated unit tests. */
  void setSessionSupplier(Supplier<HttpSession> sessionSupplier) {
    this.sessionSupplier =
        sessionSupplier != null ? sessionSupplier : AuthMfaAdaptor::resolveCurrentSession;
  }

  /**
   * Shared SSO state store for provider-scoped active session inspection and the emergency kill
   * switch (#9911). Optional injection mirroring {@code AuthReadinessAdaptor}/{@code
   * AuthMfaAdaptor} so isolated unit contexts without the SSO state bean still load; {@link
   * #resolveSsoStateStore()} falls back to the {@code sys_ssoStateStore} service-locator bean.
   */
  private IPSSsoStateStore ssoStateStore;

  @Autowired(required = false)
  public void setSsoStateStore(IPSSsoStateStore ssoStateStore) {
    this.ssoStateStore = ssoStateStore;
  }

  /** Package-visible seam for isolated unit tests. */
  void setSsoStateStoreForTest(IPSSsoStateStore ssoStateStore) {
    this.ssoStateStore = ssoStateStore;
  }

  /**
   * Authentication security DAO for the provider kill switch (#9911): cancels pending MFA/passkey
   * login transactions and bumps {@code SESSION_VERSION} for affected accounts. Optional
   * injection with the same lazy {@code sys_authSecurityDao} fallback as above.
   */
  private IPSAuthSecurityDao authSecurityDao;

  @Autowired(required = false)
  public void setAuthSecurityDao(IPSAuthSecurityDao authSecurityDao) {
    this.authSecurityDao = authSecurityDao;
  }

  /** Package-visible seam for isolated unit tests. */
  void setAuthSecurityDaoForTest(IPSAuthSecurityDao authSecurityDao) {
    this.authSecurityDao = authSecurityDao;
  }

  private static final AtomicBoolean ROTATION_LISTENER_REGISTERED = new AtomicBoolean(false);

  public SsoIdpConfigAdaptor() {
    this(
        SsoIdpConfigAdaptor::defaultRegistryFile,
        null,
        new PsEncryptorCipher(),
        SsoLiveIdpProbe.defaultFetcher(),
        SsoIdpConfigAdaptor::definedRolesOrNull,
        SsoIdpConfigStoreResolver::dbStore);
    registerRotationListenerOnce();
    startMetadataRefreshSchedulerOnce();
  }

  /**
   * Starts the bounded background SAML metadata refresher exactly once (#9364), mirroring {@link
   * #registerRotationListenerOnce()}: production constructs this adaptor as a Spring singleton, so
   * the static daemon scheduler drives {@link #refreshDueSamlMetadataProviders(Instant)} on that
   * instance. Test constructors never start it; tests call the tick method directly.
   */
  private void startMetadataRefreshSchedulerOnce() {
    if (!METADATA_SCHEDULER_STARTED.compareAndSet(false, true)) {
      return;
    }
    METADATA_SCHEDULER.scheduleAtFixedRate(
        () -> {
          try {
            refreshDueSamlMetadataProviders(Instant.now());
          } catch (RuntimeException e) {
            log.error("Scheduled SAML metadata refresh tick failed", e);
          }
        },
        METADATA_REFRESH_INITIAL_DELAY_MINUTES,
        METADATA_REFRESH_TICK_MINUTES,
        TimeUnit.MINUTES);
  }

  private static final AtomicBoolean METADATA_SCHEDULER_STARTED = new AtomicBoolean(false);

  private static final ScheduledExecutorService METADATA_SCHEDULER =
      java.util.concurrent.Executors.newSingleThreadScheduledExecutor(
          runnable -> {
            Thread thread = new Thread(runnable, "sso-saml-metadata-refresh");
            thread.setDaemon(true);
            return thread;
          });

  /**
   * Registers the secure-key rotation listener exactly once (peer pattern: {@code
   * PSPubServerService} / {@code PSItemService}). {@link PSEncryptor#encryptString} does not
   * re-encrypt on rotation by itself — after two rotations neither key could decrypt this
   * registry — so the listener re-encrypts stored secrets when the key changes (#8978).
   */
  private void registerRotationListenerOnce() {
    if (!ROTATION_LISTENER_REGISTERED.compareAndSet(false, true)) {
      return;
    }
    try {
      PSEncryptor encryptor = PSEncryptor.getInstance("AES", PsEncryptorCipher.secureDir());
      encryptor.addPropertyChangeListener(this::onSecureKeyRotation);
      // Startup rotation fires inside loadKey during getInstance(), before this listener
      // existed, stranding registry secrets under the previous key (discarded at the next
      // rotation). Reconcile once after registration (Codex round-7 P2, #8978).
      reconcileAfterRegistration();
    } catch (RuntimeException e) {
      ROTATION_LISTENER_REGISTERED.set(false);
      log.error("Failed to register SSO secure-key rotation listener", e);
    }
  }

  /**
   * One-time post-registration migration: decrypt (current key, previous-key fallback) and
   * re-encrypt under the current key, exactly like a rotation notification. Idempotent when no
   * startup rotation occurred (ciphertexts churn once; file contents unchanged in meaning).
   */
  void reconcileAfterRegistration() {
    try {
      rotateSecrets();
    } catch (RuntimeException e) {
      log.error("SSO startup secret reconciliation failed", e);
    }
  }

  /**
   * Single daemon thread for rotation re-encryption. The listener must never block the rotating
   * {@code PSEncryptor} thread on {@link #registryLock}: a concurrent save holds {@code
   * registryLock} while encryption acquires the {@code PSEncryptor} class monitor, so a
   * synchronous listener waiting on {@code registryLock} inverts the lock order and deadlocks
   * (Codex round-6 P1, #8978). Submitting asynchronously breaks the cycle — the encryptor thread
   * returns immediately, and old-key decryption remains available until re-encryption lands.
   */
  private static final java.util.concurrent.ExecutorService ROTATION_EXECUTOR =
      java.util.concurrent.Executors.newSingleThreadExecutor(
          runnable -> {
            Thread thread = new Thread(runnable, "sso-idp-key-rotation");
            thread.setDaemon(true);
            return thread;
          });

  void onSecureKeyRotation(PropertyChangeEvent event) {
    ROTATION_EXECUTOR.submit(
        () -> {
          try {
            rotateSecrets();
          } catch (RuntimeException e) {
            log.error("SSO secure-key rotation re-encryption failed", e);
          }
        });
  }

  /** Maximum reload-and-retry attempts for a rotation write that lost a version race (#9825). */
  static final int MAX_SECRET_ROTATION_ATTEMPTS = 10;

  /**
   * Re-encrypts every stored secret under the current key. During rotation notification {@code
   * PSEncryptor.decryptString} still resolves the previous key, so decrypt-then-encrypt migrates
   * ciphertexts atomically (single registry write under {@link #registryLock}). Providers whose
   * secrets fail to decrypt are left untouched and logged; others still rotate.
   *
   * <p>The database write is version-guarded, and the local {@link #registryLock} cannot exclude
   * a concurrent writer on another cluster node: when the write loses that race (HTTP 409), the
   * rotation reloads the fresh snapshot and re-derives the rotated secrets from it, bounded by
   * {@link #MAX_SECRET_ROTATION_ATTEMPTS}. Re-writing the stale snapshot under the new version
   * would clobber the concurrent edit (resurrecting a deleted provider, dropping a created
   * one), and abandoning the rotation would orphan every secret under the single previous key
   * once the next rotation overwrites it (#9825 review).
   */
  void rotateSecrets() {
    synchronized (registryLock) {
      for (int attempt = 0; attempt < MAX_SECRET_ROTATION_ATTEMPTS; attempt++) {
        StrictRegistry snapshot = readRegistryStrict();
        RotatedRegistry rotated = rotateSnapshotSecrets(snapshot);
        if (!rotated.changed()) {
          return;
        }
        try {
          writeRegistry(rotated.providers(), snapshot.version());
          return;
        } catch (RuntimeException e) {
          if (!isVersionConflict(e) || attempt == MAX_SECRET_ROTATION_ATTEMPTS - 1) {
            throw e;
          }
          log.warn(
              "SSO secure-key rotation lost a version race; reloading and retrying (attempt"
                  + " {}/{}): {}",
              attempt + 2,
              MAX_SECRET_ROTATION_ATTEMPTS,
              e.getMessage());
        }
      }
    }
  }

  /** Rotated provider map plus whether any ciphertext actually changed under the current key. */
  private record RotatedRegistry(Map<String, StoredIdp> providers, boolean changed) {}

  /** Decrypt-then-re-encrypt every provider secret in {@code snapshot} under the current key. */
  private RotatedRegistry rotateSnapshotSecrets(StrictRegistry snapshot) {
    Map<String, StoredIdp> registry = snapshot.providers();
    Map<String, StoredIdp> rotated = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    boolean changed = false;
    for (Map.Entry<String, StoredIdp> e : registry.entrySet()) {
      StoredIdp stored = e.getValue();
      try {
        String clientSecret = decryptSecret(stored.encryptedClientSecret(), "client secret");
        String signingKey =
            decryptSecret(stored.encryptedSigningPrivateKey(), "signing private key");
        String encryptionKey =
            decryptSecret(
                stored.encryptedEncryptionPrivateKey(), "encryption private key");
        String secondarySigningKey =
            decryptSecret(
                stored.encryptedSecondarySigningPrivateKey(),
                "secondary signing private key");
        String secondaryEncryptionKey =
            decryptSecret(
                stored.encryptedSecondaryEncryptionPrivateKey(),
                "secondary encryption private key");
        String encryptedClientSecret =
            clientSecret == null ? stored.encryptedClientSecret() : cipher.encrypt(clientSecret);
        String encryptedSigningKey =
            signingKey == null
                ? stored.encryptedSigningPrivateKey()
                : cipher.encrypt(signingKey);
        String encryptedEncryptionKey =
            encryptionKey == null
                ? stored.encryptedEncryptionPrivateKey()
                : cipher.encrypt(encryptionKey);
        String encryptedSecondarySigningKey =
            secondarySigningKey == null
                ? stored.encryptedSecondarySigningPrivateKey()
                : cipher.encrypt(secondarySigningKey);
        String encryptedSecondaryEncryptionKey =
            secondaryEncryptionKey == null
                ? stored.encryptedSecondaryEncryptionPrivateKey()
                : cipher.encrypt(secondaryEncryptionKey);
        if (!java.util.Objects.equals(encryptedClientSecret, stored.encryptedClientSecret())
            || !java.util.Objects.equals(encryptedSigningKey, stored.encryptedSigningPrivateKey())
            || !java.util.Objects.equals(
                encryptedEncryptionKey, stored.encryptedEncryptionPrivateKey())
            || !java.util.Objects.equals(
                encryptedSecondarySigningKey, stored.encryptedSecondarySigningPrivateKey())
            || !java.util.Objects.equals(
                encryptedSecondaryEncryptionKey,
                stored.encryptedSecondaryEncryptionPrivateKey())) {
          changed = true;
        }
        rotated.put(
            e.getKey(),
            stored.withSecrets(
                encryptedClientSecret,
                encryptedSigningKey,
                encryptedEncryptionKey,
                encryptedSecondarySigningKey,
                encryptedSecondaryEncryptionKey));
      } catch (RuntimeException ex) {
        log.error(
            "SSO secure-key rotation: failed to re-encrypt provider {}, leaving stored secrets untouched",
            e.getKey(),
            ex);
        rotated.put(e.getKey(), stored);
      }
    }
    return new RotatedRegistry(rotated, changed);
  }

  /**
   * True when {@code failure} (or a cause it wraps) is a registry version conflict: the HTTP 409
   * raised by {@link #writeRegistryToDatabase} when the version-guarded replace lost its race,
   * or an optimistic-lock/lock-acquisition failure from a store implementation that surfaces the
   * race as an exception instead. Genuine store outages are not conflicts and must not retry.
   */
  private static boolean isVersionConflict(Throwable failure) {
    for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
      if (cause instanceof WebApplicationException webApplicationException
          && webApplicationException.getResponse() != null
          && webApplicationException.getResponse().getStatus()
              == Response.Status.CONFLICT.getStatusCode()) {
        return true;
      }
      if (cause instanceof jakarta.persistence.OptimisticLockException
          || cause instanceof jakarta.persistence.PessimisticLockException
          || cause instanceof org.springframework.dao.OptimisticLockingFailureException
          || cause instanceof org.springframework.dao.CannotAcquireLockException) {
        return true;
      }
      if (cause == cause.getCause()) {
        break;
      }
    }
    return false;
  }

  /** Package-visible for tests. */
  SsoIdpConfigAdaptor(Supplier<Path> registryFile, BooleanSupplier adminChecker) {
    this(registryFile, adminChecker, new PsEncryptorCipher());
  }

  /** Package-visible for tests with an explicit cipher (fake/round-trip). */
  SsoIdpConfigAdaptor(Supplier<Path> registryFile, BooleanSupplier adminChecker, SecretCipher cipher) {
    this(registryFile, adminChecker, cipher, SsoLiveIdpProbe.defaultFetcher());
  }

  /** Package-visible for tests with an explicit cipher and live-probe fetcher (#9123). */
  SsoIdpConfigAdaptor(
      Supplier<Path> registryFile,
      BooleanSupplier adminChecker,
      SecretCipher cipher,
      SsoLiveIdpProbe.Fetcher liveFetcher) {
    this(registryFile, adminChecker, cipher, liveFetcher, SsoIdpConfigAdaptor::definedRolesOrNull);
  }

  /**
   * Package-visible for tests with an explicit defined-role supplier (#9241): the dry-run preview
   * canonicalizes mapped roles against it, exactly as sign-in canonicalizes against the role
   * directory. A {@code null} result means the directory is unavailable and role names are
   * reported as configured.
   */
  SsoIdpConfigAdaptor(
      Supplier<Path> registryFile,
      BooleanSupplier adminChecker,
      SecretCipher cipher,
      SsoLiveIdpProbe.Fetcher liveFetcher,
      Supplier<List<String>> allRolesSupplier) {
    this(registryFile, adminChecker, cipher, liveFetcher, allRolesSupplier, () -> null);
  }

  /**
   * Package-visible for tests that exercise the database-backed store (#9798). Production wires
   * {@link SsoIdpConfigStoreResolver#dbStore}; isolated file-mode tests use the overloads above
   * which install a {@code null}-returning store supplier.
   */
  SsoIdpConfigAdaptor(
      Supplier<Path> registryFile,
      BooleanSupplier adminChecker,
      SecretCipher cipher,
      SsoLiveIdpProbe.Fetcher liveFetcher,
      Supplier<List<String>> allRolesSupplier,
      Supplier<IPSSsoIdpConfigStore> databaseStore) {
    this.registryFile =
        registryFile != null ? registryFile : SsoIdpConfigAdaptor::defaultRegistryFile;
    this.databaseStore = databaseStore != null ? databaseStore : () -> null;
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
    this.cipher = cipher != null ? cipher : new PsEncryptorCipher();
    this.liveFetcher = liveFetcher != null ? liveFetcher : SsoLiveIdpProbe.defaultFetcher();
    this.allRolesSupplier =
        allRolesSupplier != null ? allRolesSupplier : SsoIdpConfigAdaptor::definedRolesOrNull;
    this.jwksCache = new SsoOidcJwksCache();
  }

  /** The shared database store, or {@code null} in legacy file mode. Fail-soft by design. */
  private IPSSsoIdpConfigStore dbStore() {
    try {
      return databaseStore.get();
    } catch (RuntimeException e) {
      log.debug(
          "SSO IdP database store unavailable; using legacy JSON registry: {}", e.getMessage());
      return null;
    }
  }

  /** True when provider configurations persist in the shared cluster database (#9798). */
  boolean isDatabaseBacked() {
    return dbStore() != null;
  }

  /**
   * True when a legacy {@code idp-configs.json} exists on this node but the one-time database
   * import has not been recorded yet (#9798). A fresh installation with no legacy file needs no
   * migration, while an unreadable/corrupt legacy file keeps mutations blocked until repaired.
   */
  boolean isLegacyMigrationRequired() {
    return !isLegacyImportRecorded() && legacyRegistryFileExists();
  }

  /** True when this node's legacy {@code idp-configs.json} file exists on disk (#9798). */
  private boolean legacyRegistryFileExists() {
    try {
      Path file = registryFile.get();
      return file != null && Files.isRegularFile(file);
    } catch (RuntimeException e) {
      return false;
    }
  }

  /** True when the one-time legacy JSON import marker is recorded in the database (#9798). */
  boolean isLegacyImportRecorded() {
    IPSSsoIdpConfigStore db = dbStore();
    if (db == null) {
      return false;
    }
    try {
      return db.isLegacyImportRecorded();
    } catch (RuntimeException e) {
      log.debug("SSO IdP legacy import marker unavailable: {}", e.getMessage());
      return false;
    }
  }

  /** Secret-free stored provider count for readiness reporting (#9798). */
  int providerCountForReadiness() {
    IPSSsoIdpConfigStore db = dbStore();
    if (db != null) {
      try {
        return db.providerCount();
      } catch (RuntimeException e) {
        log.debug("SSO IdP provider count unavailable: {}", e.getMessage());
        return -1;
      }
    }
    return readRegistry().size();
  }

  /** Defined CMS roles for preview canonicalization; {@code null} when the directory is down. */
  private static List<String> definedRolesOrNull() {
    try {
      return new PsSsoRoleDirectory().allRoles();
    } catch (RuntimeException e) {
      log.debug("SSO role directory unavailable for claim-mapping preview: {}", e.getMessage());
      return null;
    }
  }

  /**
   * Shared JWKS cache (#9192), injected by Spring so Admin diagnostics reflect the key sets
   * cached by OIDC login and back-channel logout validation.
   */
  @Autowired(required = false)
  public void setJwksCache(SsoOidcJwksCache jwksCache) {
    this.jwksCache = jwksCache != null ? jwksCache : new SsoOidcJwksCache();
  }

  /**
   * Provider display order (#9567): configured {@code displayOrder} ascending with {@code null}
   * (unset) last, ties broken by provider id case-insensitively — so pre-existing configs
   * without the field keep the historical id-sorted order. Shared by the Admin list and both
   * login-page listings so the table order and the login button order always agree.
   */
  static final Comparator<SsoIdpConfig> DISPLAY_ORDER_COMPARATOR =
      Comparator.comparing(
              SsoIdpConfig::getDisplayOrder, Comparator.nullsLast(Comparator.naturalOrder()))
          .thenComparing(
              SsoIdpConfig::getId, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER));

  @Override
  public List<SsoIdpConfig> listConfigs() {
    requireAdmin(ADMIN_REQUIRED_LIST);
    List<SsoIdpConfig> out = new ArrayList<>();
    for (Map.Entry<String, StoredIdp> e : readRegistry().entrySet()) {
      out.add(toWire(e.getKey(), e.getValue()));
    }
    out.sort(DISPLAY_ORDER_COMPARATOR);
    return out;
  }

  @Override
  public SsoIdpConfig getConfig(String id) {
    requireAdmin(ADMIN_REQUIRED_LIST);
    String key = normalizeId(id);
    StoredIdp stored = readRegistry().get(key);
    return stored == null ? null : toWire(key, stored);
  }

  /**
   * Non-admin internal seam for the OIDC login flow (#8979): one stored provider by id with
   * secrets redacted. Unlike {@link #getConfig(String)} this does not require the Admin role
   * because the login callback runs before a signed-in CMS subject exists; it is never exposed
   * over REST.
   *
   * @param id provider id
   * @return stored provider (secrets redacted), or empty when missing / registry unreadable
   * @throws IllegalArgumentException invalid provider id
   */
  public Optional<SsoIdpConfig> findConfigForLogin(String id) {
    String key = normalizeId(id);
    StoredIdp stored = readRegistry().get(key);
    return stored == null ? Optional.empty() : Optional.of(toWire(key, stored));
  }

  /**
   * Non-admin internal seam for the login page (#8979): enabled OIDC providers only, secrets
   * redacted, in display order (#9567: {@code displayOrder} ascending, unset last, id tie-break).
   * SAML providers and disabled providers are never offered.
   *
   * @return enabled OIDC provider configurations, never {@code null}
   */
  public List<SsoIdpConfig> listEnabledOidcProvidersForLogin() {
    List<SsoIdpConfig> out = new ArrayList<>();
    for (Map.Entry<String, StoredIdp> e : readRegistry().entrySet()) {
      StoredIdp stored = e.getValue();
      if (stored.type() == SsoProviderType.OIDC && stored.enabled()) {
        out.add(toWire(e.getKey(), stored));
      }
    }
    out.sort(DISPLAY_ORDER_COMPARATOR);
    return out;
  }

  /**
   * Non-admin internal seam for the login page (#8981): enabled providers of <em>both</em>
   * types (OIDC + SAML), secrets redacted, in display order (#9567), so the login page can render a
   * protocol-correct sign-in button per provider. Disabled providers are never offered.
   *
   * @return enabled provider configurations, never {@code null}
   */
  public List<SsoIdpConfig> listEnabledProvidersForLogin() {
    List<SsoIdpConfig> out = new ArrayList<>();
    for (Map.Entry<String, StoredIdp> e : readRegistry().entrySet()) {
      StoredIdp stored = e.getValue();
      if (stored.enabled()) {
        out.add(toWire(e.getKey(), stored));
      }
    }
    out.sort(DISPLAY_ORDER_COMPARATOR);
    return out;
  }

  @Override
  public SsoIdpConfig saveConfig(String id, SsoIdpConfig body) {
    requireAdmin(ADMIN_REQUIRED_WRITE);
    requireStepUpIfEnrolled();
    String key = normalizeId(id);
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    String bodyId = body.getId();
    if (bodyId != null && !bodyId.isBlank() && !bodyId.trim().equalsIgnoreCase(key)) {
      throw new IllegalArgumentException(ID_MISMATCH);
    }
    if (body.getType() == null) {
      throw new IllegalArgumentException("type is required (OIDC or SAML)");
    }

    synchronized (registryLock) {
      return saveConfigLocked(key, body);
    }
  }

  private SsoIdpConfig saveConfigLocked(String key, SsoIdpConfig body) {
    StrictRegistry snapshot = readRegistryStrict();
    Map<String, StoredIdp> registry = snapshot.providers();
    StoredIdp existing = registry.get(key);
    if (existing != null && existing.type() != body.getType()) {
      throw new IllegalArgumentException(TYPE_CHANGE_FORBIDDEN);
    }

    boolean oidc = body.getType() == SsoProviderType.OIDC;
    EffectiveSecrets secrets = resolveEffectiveSecrets(body, oidc, existing);
    StoredIdp candidate = buildCandidate(key, body, oidc, existing, secrets);

    validateForSave(candidate);

    registry.put(key, candidate);
    writeRegistry(registry, snapshot.version());
    // Structured audit (#9238): redacted summary only — the supplied secret itself never
    // reaches the audit log; only whether a new secret was supplied is recorded.
    boolean secretChanged =
        oidc
            ? StringUtils.isNotBlank(body.getClientSecret())
                || StringUtils.isNotBlank(body.getSigningPrivateKey())
                || StringUtils.isNotBlank(body.getSecondarySigningPrivateKey())
                || Boolean.TRUE.equals(body.getClearSigningKeypair())
                || Boolean.TRUE.equals(body.getClearSecondarySigningKeypair())
            : StringUtils.isNotBlank(body.getSigningPrivateKey())
                || StringUtils.isNotBlank(body.getEncryptionPrivateKey())
                || StringUtils.isNotBlank(body.getSecondarySigningPrivateKey())
                || StringUtils.isNotBlank(body.getSecondaryEncryptionPrivateKey())
                || Boolean.TRUE.equals(body.getClearSigningKeypair())
                || Boolean.TRUE.equals(body.getClearEncryptionKeypair())
                || Boolean.TRUE.equals(body.getClearSecondarySigningKeypair())
                || Boolean.TRUE.equals(body.getClearSecondaryEncryptionKeypair());
    String detail =
        "type="
            + candidate.type()
            + " enabled="
            + candidate.enabled()
            + " policy="
            + candidate.policy()
            + " breakGlass="
            + candidate.breakGlassLocalAdminEnabled()
            + " jit="
            + candidate.jitProvisioningEnabled()
            + " roleSyncMode="
            + candidate.roleSyncMode()
            + " metadataRefreshIntervalHours="
            + effectiveMetadataRefreshIntervalHours(candidate)
            + " allowIdpInitiated="
            + candidate.allowIdpInitiated()
            + " displayOrder="
            + candidate.displayOrder()
            + " secretChanged="
            + secretChanged;
    auditSso(
        existing == null ? SsoAuditErrorCodes.CONFIG_CREATED : SsoAuditErrorCodes.CONFIG_UPDATED,
        key,
        detail);
    if (existing != null && secretChanged) {
      auditSso(
          SsoAuditErrorCodes.SECRET_ROTATED,
          key,
          "protocol=" + candidate.type() + " secretChanged=true");
    }
    return toWire(key, candidate);
  }

  /**
   * Effective secret ciphertexts for a save: the selected protocol's secrets, the other's null.
   * The SP signing private key is the exception — it belongs to both protocols (#9361: SAML
   * request signing, OIDC {@code private_key_jwt} client assertions).
   */
  private record EffectiveSecrets(
      String encryptedClientSecret,
      String encryptedSigningKey,
      String encryptedEncryptionKey,
      String encryptedSecondarySigningKey,
      String encryptedSecondaryEncryptionKey) {}

  /**
   * Resolves the effective secrets for a save before any candidate field is cleaned, matching
   * the pre-refactor order (an encryption failure still surfaces ahead of field validation).
   * Supplied secrets pass through {@link #blankToNull(String)} first, so blank keeps the stored
   * ciphertext and an over-long value is rejected even for the inactive protocol. The SP
   * encryption pair is the one exception to blank-keeps-stored: an explicit {@code
   * clearEncryptionKeypair} request (#9272) removes it, and combining that instruction with new
   * encryption material in the same save is rejected instead of guessed at. The staged
   * secondary pairs (#9317) follow the same clear rule via {@code clearSecondarySigningKeypair}
   * and {@code clearSecondaryEncryptionKeypair}. The primary signing pair follows the same rule
   * via {@code clearSigningKeypair} (#9485) for both protocols (it is the shared pair), with
   * candidate validation still rejecting a clear that strands an OIDC {@code private_key_jwt}
   * provider or one with no client secret.
   */
  private EffectiveSecrets resolveEffectiveSecrets(
      SsoIdpConfig body, boolean oidc, StoredIdp existing) {
    String newClientSecret = blankToNull(body.getClientSecret());
    String newSigningKey = blankToNull(body.getSigningPrivateKey());
    String newEncryptionKey = blankToNull(body.getEncryptionPrivateKey());
    String newSecondarySigningKey = blankToNull(body.getSecondarySigningPrivateKey());
    String newSecondaryEncryptionKey = blankToNull(body.getSecondaryEncryptionPrivateKey());
    // Primary signing pair (#9485): shared by both protocols, so unlike the SAML-only clears
    // below this flag is honored for OIDC too. Combining it with new signing material in the
    // same save is ambiguous (replace vs remove) and rejected, exactly like the other clears.
    boolean clearSigning = Boolean.TRUE.equals(body.getClearSigningKeypair());
    if (clearSigning
        && (newSigningKey != null || StringUtils.isNotBlank(body.getSigningCertificate()))) {
      throw new IllegalArgumentException(
          "clearSigningKeypair cannot be combined with a new SP signing certificate or"
              + " private key in the same save");
    }
    boolean clearEncryption = !oidc && Boolean.TRUE.equals(body.getClearEncryptionKeypair());
    if (clearEncryption
        && (newEncryptionKey != null || StringUtils.isNotBlank(body.getEncryptionCertificate()))) {
      throw new IllegalArgumentException(
          "clearEncryptionKeypair cannot be combined with a new SP encryption certificate or"
              + " private key in the same save");
    }
    // The staged secondary signing pair is shared by both protocols (#9659: OIDC private_key_jwt
    // rollover publishes it in the SP JWKS exactly like SAML SP metadata), so its clear flag is
    // honored for OIDC too — unlike the secondary encryption pair below, which stays SAML-only.
    boolean clearSecondarySigning =
        Boolean.TRUE.equals(body.getClearSecondarySigningKeypair());
    if (clearSecondarySigning
        && (newSecondarySigningKey != null
            || StringUtils.isNotBlank(body.getSecondarySigningCertificate()))) {
      throw new IllegalArgumentException(
          "clearSecondarySigningKeypair cannot be combined with a new staged SP signing"
              + " certificate or private key in the same save");
    }
    boolean clearSecondaryEncryption =
        !oidc && Boolean.TRUE.equals(body.getClearSecondaryEncryptionKeypair());
    if (clearSecondaryEncryption
        && (newSecondaryEncryptionKey != null
            || StringUtils.isNotBlank(body.getSecondaryEncryptionCertificate()))) {
      throw new IllegalArgumentException(
          "clearSecondaryEncryptionKeypair cannot be combined with a new staged SP encryption"
              + " certificate or private key in the same save");
    }
    return new EffectiveSecrets(
        effectiveEncryptedSecret(
            oidc, newClientSecret, storedClientSecret(existing), "client secret"),
        // The SP signing key is selected for BOTH protocols (#9361): SAML signs AuthnRequests
        // with it, OIDC private_key_jwt signs client assertions with it. Blank keeps stored;
        // an explicit clearSigningKeypair (#9485) removes it.
        clearSigning
            ? null
            : effectiveEncryptedSecret(
                true, newSigningKey, storedSigningKey(existing), "signing private key"),
        clearEncryption
            ? null
            : effectiveEncryptedSecret(
                !oidc, newEncryptionKey, storedEncryptionKey(existing), "encryption private key"),
        clearSecondarySigning
            ? null
            : effectiveEncryptedSecret(
                // Shared by both protocols (#9659), like the primary signing key above.
                true,
                newSecondarySigningKey,
                storedSecondarySigningKey(existing),
                "secondary signing private key"),
        clearSecondaryEncryption
            ? null
            : effectiveEncryptedSecret(
                !oidc,
                newSecondaryEncryptionKey,
                storedSecondaryEncryptionKey(existing),
                "secondary encryption private key"));
  }

  /**
   * Effective ciphertext for one protocol secret: a newly supplied secret wins (encrypted); a
   * blank keeps the stored ciphertext. Only the selected protocol's secret is kept — a stale
   * secret supplied for the other protocol is dropped, never encrypted or stored (Erlang P2,
   * #8978).
   */
  private String effectiveEncryptedSecret(
      boolean selectedProtocol, String newSecret, String storedCiphertext, String label) {
    if (!selectedProtocol) {
      return null;
    }
    if (newSecret != null) {
      return encryptSecret(newSecret, label);
    }
    return storedCiphertext;
  }

  private static String storedClientSecret(StoredIdp existing) {
    return existing == null ? null : existing.encryptedClientSecret();
  }

  private static String storedSigningKey(StoredIdp existing) {
    return existing == null ? null : existing.encryptedSigningPrivateKey();
  }

  private static String storedEncryptionKey(StoredIdp existing) {
    return existing == null ? null : existing.encryptedEncryptionPrivateKey();
  }

  private static String storedSecondarySigningKey(StoredIdp existing) {
    return existing == null ? null : existing.encryptedSecondarySigningPrivateKey();
  }

  private static String storedSecondaryEncryptionKey(StoredIdp existing) {
    return existing == null ? null : existing.encryptedSecondaryEncryptionPrivateKey();
  }

  /**
   * Builds the save candidate for the selected protocol. Inactive-protocol fields are dropped
   * without validation or storage: a stale hidden value typed for the other protocol (e.g. an
   * OIDC issuer before switching to SAML) must not reject an otherwise valid single-protocol
   * save (Erlang P2, #8978). Each per-protocol builder cleans only its own fields, in the same
   * order the previous inline constructor arguments were evaluated.
   */
  private StoredIdp buildCandidate(
      String key,
      SsoIdpConfig body,
      boolean oidc,
      StoredIdp existing,
      EffectiveSecrets secrets) {
    if (oidc) {
      return oidcCandidate(key, body, secrets, existing);
    }
    return samlCandidate(key, body, existing, secrets);
  }

  private StoredIdp oidcCandidate(
      String key, SsoIdpConfig body, EffectiveSecrets secrets, StoredIdp existing) {
    String authMethod = cleanTokenEndpointAuthMethod(body.getTokenEndpointAuthMethod());
    // SP signing certificate for private_key_jwt (#9361): the certificate is public and
    // round-trips on read, but a blank value on update keeps the stored certificate (the
    // standing secret rule for its private-key half) instead of silently dropping the pair.
    // An explicit clearSigningKeypair (#9485) removes the certificate with its key instead
    // (secret side already nulled in resolveEffectiveSecrets); candidate validation then
    // rejects the save if the effective auth method still needs the pair or a client secret.
    String signingCertificate =
        Boolean.TRUE.equals(body.getClearSigningKeypair())
            ? null
            : cleanText(body.getSigningCertificate(), "signingCertificate", MAX_CERT_LENGTH, null);
    if (signingCertificate == null
        && !Boolean.TRUE.equals(body.getClearSigningKeypair())
        && existing != null) {
      signingCertificate = existing.signingCertificate();
    }
    // Staged secondary signing certificate (#9659): same blank-keeps-stored rule as the primary
    // certificate so an unrelated OIDC save (or a secret-method save that omits the pair) never
    // silently drops the staged rollover key; an explicit clear removes it with its key.
    String secondarySigningCertificate =
        Boolean.TRUE.equals(body.getClearSecondarySigningKeypair())
            ? null
            : cleanText(
                body.getSecondarySigningCertificate(),
                "secondarySigningCertificate",
                MAX_CERT_LENGTH,
                null);
    if (secondarySigningCertificate == null
        && !Boolean.TRUE.equals(body.getClearSecondarySigningKeypair())
        && existing != null) {
      secondarySigningCertificate = existing.secondarySigningCertificate();
    }
    return new StoredIdp(
        cleanDisplayName(body, key),
        body.getType(),
        Boolean.TRUE.equals(body.getEnabled()),
        policyOrDefault(body),
        breakGlassOrDefault(body),
        Boolean.TRUE.equals(body.getJitProvisioningEnabled()),
        roleSyncModeOrDefault(body),
        cleanText(body.getIssuer(), "issuer", MAX_URL_LENGTH, null),
        cleanText(body.getClientId(), "clientId", MAX_TEXT_LENGTH, null),
        secrets.encryptedClientSecret(),
        cleanUrl(body.getAuthorizationEndpoint(), "authorizationEndpoint"),
        cleanUrl(body.getTokenEndpoint(), "tokenEndpoint"),
        authMethod,
        resolveTokenEndpointAuthMethodExplicit(body.getTokenEndpointAuthMethodExplicit(), authMethod),
        cleanUrl(body.getJwksUri(), "jwksUri"),
        cleanUrl(body.getUserInfoEndpoint(), "userInfoEndpoint"),
        cleanUrl(body.getEndSessionEndpoint(), "endSessionEndpoint"),
        cleanUrl(body.getRedirectUri(), "redirectUri"),
        cleanScopes(body.getScopes()),
        cleanClaimName(body.getUsernameClaim(), "usernameClaim"),
        cleanClaimName(body.getEmailClaim(), "emailClaim"),
        cleanClaimName(body.getGroupsClaim(), "groupsClaim"),
        null,
        null,
        null,
        null,
        null,
        null,
        List.of(),
        signingCertificate,
        secrets.encryptedSigningKey(),
        null,
        null,
        cleanMappings(body.getClaimRoleMappings()),
        cleanPrompt(body.getPrompt()),
        cleanAcrValues(body.getAcrValues(), "acrValues"),
        cleanMaxAge(body.getMaxAge()),
        cleanAcrValues(body.getRequiredAcrValues(), "requiredAcrValues"),
        // SAML account selection and protocol options (#9422) are SAML-only; OIDC drops them.
        // The staged secondary signing pair (#9659) is shared (JWKS rollover publication).
        null,
        null,
        false,
        null,
        secondarySigningCertificate,
        secrets.encryptedSecondarySigningKey(),
        null,
        null,
        // SAML metadata refresh schedule (#9364) is SAML-only; OIDC drops it.
        null,
        null,
        null,
        null,
        // IdP-initiated SSO opt-in (#9363) is SAML-only; OIDC drops it (fail-closed false).
        false,
        // Display order (#9567) applies to both protocols: full-replace semantics — an
        // omitted/null value on save clears any stored order (ordered providers first).
        cleanDisplayOrder(body.getDisplayOrder()));
  }

  private StoredIdp samlCandidate(
      String key, SsoIdpConfig body, StoredIdp existing, EffectiveSecrets secrets) {
    // A binding without its endpoint URL is treated as absent (#9219 round 3): clearing the
    // optional SLO URL in the admin UI (or an API client sending only a stale binding) must
    // remove the endpoint, not be rejected. The binding value is still validated first, so an
    // unsupported binding value remains a 400 via cleanSamlBinding, with or without its URL.
    String entityId = cleanText(body.getEntityId(), "entityId", MAX_TEXT_LENGTH, null);
    String ssoServiceUrl = cleanUrl(body.getSsoServiceUrl(), "ssoServiceUrl");
    String ssoServiceBinding = cleanSamlBinding(body.getSsoServiceBinding(), "ssoServiceBinding");
    String sloServiceUrl = cleanUrl(body.getSloServiceUrl(), "sloServiceUrl");
    String sloServiceBinding = cleanSamlBinding(body.getSloServiceBinding(), "sloServiceBinding");
    // Explicit clear (#9485) removes the primary signing certificate with its key; the secret
    // side was already nulled in resolveEffectiveSecrets. The pair is optional for SAML, so a
    // cleared pair validates cleanly (both halves gone, never a half-pair).
    boolean clearSigning = Boolean.TRUE.equals(body.getClearSigningKeypair());
    String primarySigningCertificate =
        clearSigning
            ? null
            : cleanText(body.getSigningCertificate(), "signingCertificate", MAX_CERT_LENGTH, null);
    // Explicit clear (#9272) removes the encryption certificate with its key; the secret side was
    // already nulled in resolveEffectiveSecrets. Without the flag, a blank certificate field
    // cleans to null and pair validation reports the half-pair instead of silently dropping it.
    boolean clearEncryption = Boolean.TRUE.equals(body.getClearEncryptionKeypair());
    String encryptionCertificate =
        clearEncryption
            ? null
            : cleanText(body.getEncryptionCertificate(), "encryptionCertificate", MAX_CERT_LENGTH, null);
    // Staged secondary pairs (#9317): explicit clears remove the certificate with its key,
    // mirroring the primary encryption pair above (secret side nulled in resolveEffectiveSecrets).
    boolean clearSecondarySigning = Boolean.TRUE.equals(body.getClearSecondarySigningKeypair());
    String secondarySigningCertificate =
        clearSecondarySigning
            ? null
            : cleanText(
                body.getSecondarySigningCertificate(),
                "secondarySigningCertificate",
                MAX_CERT_LENGTH,
                null);
    boolean clearSecondaryEncryption =
        Boolean.TRUE.equals(body.getClearSecondaryEncryptionKeypair());
    String secondaryEncryptionCertificate =
        clearSecondaryEncryption
            ? null
            : cleanText(
                body.getSecondaryEncryptionCertificate(),
                "secondaryEncryptionCertificate",
                MAX_CERT_LENGTH,
                null);
    // #9422 three-state stable attribute, resolved before the NameID format so the transient
    // gate (#9416) judges the effective post-save value: omitted (null) keeps the stored
    // attribute so existing Admin UI saves, which do not send the field yet, cannot silently
    // clear it; an explicit blank clears it; an explicit value is cleaned (email rejected).
    String stableAttribute =
        body.getStableAttribute() == null
            ? (existing == null ? null : existing.stableAttribute())
            : cleanStableAttribute(body.getStableAttribute());
    // IdP-initiated opt-in (#9363), three-state like stableAttribute above: omitted (null)
    // keeps the stored value so legacy API clients cannot silently change it, an explicit
    // value is taken as-is, and a new provider defaults to false (fail-closed).
    boolean allowIdpInitiated =
        body.getAllowIdpInitiated() == null
            ? existing != null && existing.allowIdpInitiated()
            : body.getAllowIdpInitiated();
    return new StoredIdp(
        cleanDisplayName(body, key),
        body.getType(),
        Boolean.TRUE.equals(body.getEnabled()),
        policyOrDefault(body),
        breakGlassOrDefault(body),
        Boolean.TRUE.equals(body.getJitProvisioningEnabled()),
        roleSyncModeOrDefault(body),
        null,
        null,
        null,
        null,
        null,
        null,
        false,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        entityId,
        ssoServiceUrl,
        ssoServiceUrl == null ? null : ssoServiceBinding,
        sloServiceUrl,
        sloServiceUrl == null ? null : sloServiceBinding,
        cleanText(body.getIdpCertificate(), "idpCertificate", MAX_CERT_LENGTH, null),
        cleanIdpCertificates(body.getIdpCertificates()),
        primarySigningCertificate,
        secrets.encryptedSigningKey(),
        encryptionCertificate,
        secrets.encryptedEncryptionKey(),
        cleanMappings(body.getClaimRoleMappings()),
        null,
        List.of(),
        null,
        List.of(),
        stableAttribute,
        // #9416: transient is accepted only with a usable effective stableAttribute (above).
        cleanNameIdFormat(body.getNameIdFormat(), stableAttribute),
        Boolean.TRUE.equals(body.getForceAuthn()),
        cleanAuthnContextClassRef(body.getAuthnContextClassRef()),
        secondarySigningCertificate,
        secrets.encryptedSecondarySigningKey(),
        secondaryEncryptionCertificate,
        secrets.encryptedSecondaryEncryptionKey(),
        // SAML metadata refresh schedule (#9364), three-state like stableAttribute above:
        // omitted (null) keeps the stored schedule so legacy Admin saves cannot silently clear
        // it; an explicit blank URL / interval 0 clears it. The last-refresh result fields are
        // server-maintained (#9364): a save always keeps the stored values, never the body's.
        body.getMetadataUrl() == null
            ? (existing == null ? null : existing.metadataUrl())
            : cleanMetadataUrl(body.getMetadataUrl()),
        body.getMetadataRefreshIntervalHours() == null
            ? (existing == null ? null : existing.metadataRefreshIntervalHours())
            : cleanMetadataRefreshIntervalHours(body.getMetadataRefreshIntervalHours()),
        existing == null ? null : existing.metadataLastRefreshedAt(),
        existing == null ? null : existing.metadataLastRefreshError(),
        allowIdpInitiated,
        // Display order (#9567): both protocols, full-replace (see the OIDC candidate).
        cleanDisplayOrder(body.getDisplayOrder()));
  }

  private static String cleanDisplayName(SsoIdpConfig body, String key) {
    return cleanText(body.getDisplayName(), "displayName", MAX_TEXT_LENGTH, key);
  }

  private static SsoLoginPolicy policyOrDefault(SsoIdpConfig body) {
    return body.getPolicy() != null ? body.getPolicy() : SsoLoginPolicy.HYBRID;
  }

  private static boolean breakGlassOrDefault(SsoIdpConfig body) {
    return body.getBreakGlassLocalAdminEnabled() == null
        || body.getBreakGlassLocalAdminEnabled();
  }

  /** Role sync mode for a save (#9316): absent means ADDITIVE, the historical behavior. */
  private static SsoRoleSyncMode roleSyncModeOrDefault(SsoIdpConfig body) {
    return body.getRoleSyncMode() != null ? body.getRoleSyncMode() : SsoRoleSyncMode.ADDITIVE;
  }

  @Override
  public void deleteConfig(String id) {
    requireAdmin(ADMIN_REQUIRED_DELETE);
    requireStepUpIfEnrolled();
    String key = normalizeId(id);
    synchronized (registryLock) {
      StrictRegistry snapshot = readRegistryStrict();
      Map<String, StoredIdp> registry = snapshot.providers();
      // Remove before writing: an unknown id leaves the registry file untouched (404, fail
      // closed) instead of rewriting it. Inside registryLock so a concurrent save cannot be
      // undone by a stale snapshot (Codex P2, #8978).
      StoredIdp removed = registry.remove(key);
      if (removed == null) {
        throw new WebApplicationException(PROVIDER_NOT_FOUND, Response.Status.NOT_FOUND);
      }
      writeRegistry(registry, snapshot.version());
      auditSso(SsoAuditErrorCodes.CONFIG_DELETED, key, "type=" + removed.type());
    }
  }

  @Override
  public SsoIdpConfigBundle exportBundle() {
    requireAdmin(ADMIN_REQUIRED_LIST);
    List<SsoIdpConfig> providers = new ArrayList<>();
    for (Map.Entry<String, StoredIdp> e : readRegistry().entrySet()) {
      providers.add(toWire(e.getKey(), e.getValue()));
    }
    providers.sort(Comparator.comparing(SsoIdpConfig::getId, String.CASE_INSENSITIVE_ORDER));
    // Secret fields stay null on the wire DTO; toRedactedJson() emits ***REDACTED*** only for
    // the *Configured flags, so a stored secret can never reach the bundle.
    return new SsoIdpConfigBundle(
        SsoIdpConfigBundle.FORMAT,
        SsoIdpConfigBundle.SCHEMA_VERSION,
        Instant.now().toString(),
        providers);
  }

  @Override
  public SsoIdpConfigImportResult importBundle(SsoIdpConfigImportRequest request) {
    requireAdmin(ADMIN_REQUIRED_WRITE);
    if (request == null) {
      throw new IllegalArgumentException("body is required");
    }
    if (StringUtils.isNotBlank(request.getFormat())
        && !SsoIdpConfigBundle.FORMAT.equals(request.getFormat().trim())) {
      throw new IllegalArgumentException("Unsupported SSO configuration bundle format");
    }
    if (StringUtils.isNotBlank(request.getSchemaVersion())
        && !SsoIdpConfigBundle.SCHEMA_VERSION.equals(request.getSchemaVersion().trim())) {
      throw new IllegalArgumentException(
          "Unsupported SSO configuration bundle schemaVersion (expected "
              + SsoIdpConfigBundle.SCHEMA_VERSION
              + ")");
    }
    List<SsoIdpConfig> providers = request.getProviders();
    if (providers == null) {
      throw new IllegalArgumentException("providers is required");
    }
    boolean dryRun = request.isDryRunEnabled();
    // Recent-MFA step-up (#9777): applying a bundle overwrites provider configs in bulk, so a
    // hijacked admin session must re-verify first. The dry-run preview is read-only and exempt.
    if (!dryRun) {
      requireStepUpIfEnrolled();
    }
    synchronized (registryLock) {
      long expectedVersion = 0L;
      Map<String, StoredIdp> registry;
      if (dryRun) {
        registry = readRegistry();
      } else {
        StrictRegistry snapshot = readRegistryStrict();
        registry = snapshot.providers();
        expectedVersion = snapshot.version();
      }
      List<SsoIdpConfigImportRow> rows = new ArrayList<>();
      Map<String, StoredIdp> candidates = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
      Map<String, Boolean> candidateExisted = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
      Map<String, Boolean> candidateNewSecret = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
      Set<String> seenIds = new HashSet<>();
      int created = 0;
      int updated = 0;
      int errors = 0;
      for (SsoIdpConfig body : providers) {
        SsoIdpConfigImportRow row = new SsoIdpConfigImportRow();
        row.setApplied(Boolean.FALSE);
        if (body == null) {
          row.setAction(SsoIdpConfigImportRow.ACTION_ERROR);
          row.setError("Provider entry is empty");
          errors++;
          rows.add(row);
          continue;
        }
        row.setId(body.getId());
        try {
          String key = normalizeId(body.getId());
          row.setId(key);
          if (!seenIds.add(key.toLowerCase(Locale.ROOT))) {
            throw new IllegalArgumentException("Duplicate provider id in bundle: " + key);
          }
          if (body.getType() == null) {
            throw new IllegalArgumentException("type is required (OIDC or SAML)");
          }
          StoredIdp existing = registry.get(key);
          if (existing != null && existing.type() != body.getType()) {
            throw new IllegalArgumentException(TYPE_CHANGE_FORBIDDEN);
          }
          // Redacted placeholders from an export mean "keep the stored secret": blank them so
          // the normal save rule preserves stored ciphertext and the placeholder is never
          // encrypted/stored as a secret. A create with a placeholder then fails the normal
          // required-secret validation (fail closed).
          boolean redactedPlaceholder = stripRedactedSecretPlaceholders(body);
          boolean oidc = body.getType() == SsoProviderType.OIDC;
          boolean newSecretSupplied = hasNewSecretMaterial(body, oidc);
          EffectiveSecrets secrets = resolveEffectiveSecrets(body, oidc, existing);
          StoredIdp candidate = buildCandidate(key, body, oidc, existing, secrets);
          validateForSave(candidate);
          row.setAction(
              existing == null
                  ? SsoIdpConfigImportRow.ACTION_CREATE
                  : SsoIdpConfigImportRow.ACTION_UPDATE);
          row.setSecretPreserved(redactedPlaceholder && existing != null);
          if (existing == null) {
            created++;
          } else {
            updated++;
          }
          candidates.put(key, candidate);
          candidateExisted.put(key, existing != null);
          candidateNewSecret.put(key, newSecretSupplied);
        } catch (RuntimeException e) {
          row.setAction(SsoIdpConfigImportRow.ACTION_ERROR);
          row.setSecretPreserved(null);
          row.setError(importErrorMessage(e));
          errors++;
        }
        rows.add(row);
      }
      SsoIdpConfigImportResult result = new SsoIdpConfigImportResult();
      result.setDryRun(dryRun);
      result.setSchemaVersion(SsoIdpConfigBundle.SCHEMA_VERSION);
      result.setCreatedCount(created);
      result.setUpdatedCount(updated);
      result.setErrorCount(errors);
      result.setAppliedCount(0);
      result.setApplied(Boolean.FALSE);
      result.setRows(rows);
      if (dryRun) {
        return result;
      }
      if (errors > 0) {
        // Atomic reject: one invalid entry rejects the whole apply with nothing written.
        throw new IllegalArgumentException(
            "Import rejected: "
                + errors
                + " provider entry(ies) failed validation; nothing was written");
      }
      if (!candidates.isEmpty()) {
        registry.putAll(candidates);
        writeRegistry(registry, expectedVersion);
      }
      for (SsoIdpConfigImportRow row : rows) {
        boolean isCreate = SsoIdpConfigImportRow.ACTION_CREATE.equals(row.getAction());
        boolean isUpdate = SsoIdpConfigImportRow.ACTION_UPDATE.equals(row.getAction());
        if (!isCreate && !isUpdate) {
          continue;
        }
        String key = row.getId();
        StoredIdp candidate = candidates.get(key);
        if (candidate == null) {
          continue;
        }
        row.setApplied(Boolean.TRUE);
        boolean existed = Boolean.TRUE.equals(candidateExisted.get(key));
        boolean newSecret = Boolean.TRUE.equals(candidateNewSecret.get(key));
        // Structured audit (#9238, #9568): redacted summary only — no secret material ever.
        auditSso(
            existed ? SsoAuditErrorCodes.CONFIG_UPDATED : SsoAuditErrorCodes.CONFIG_CREATED,
            key,
            "via=bundleImport"
                + " type="
                + candidate.type()
                + " enabled="
                + candidate.enabled()
                + " policy="
                + candidate.policy()
                + " secretChanged="
                + newSecret);
        if (existed && newSecret) {
          auditSso(
              SsoAuditErrorCodes.SECRET_ROTATED,
              key,
              "via=bundleImport protocol=" + candidate.type() + " secretChanged=true");
        }
      }
      result.setApplied(Boolean.TRUE);
      result.setAppliedCount(created + updated);
      return result;
    }
  }

  /**
   * Replaces redacted secret placeholders in one imported bundle entry with {@code null} so the
   * standing save rule ("blank keeps the stored secret") preserves stored secrets and the
   * placeholder is never encrypted or stored as a secret. Returns {@code true} when at least one
   * placeholder was supplied.
   */
  private static boolean stripRedactedSecretPlaceholders(SsoIdpConfig body) {
    boolean found = false;
    if (isRedactedPlaceholder(body.getClientSecret())) {
      body.setClientSecret(null);
      found = true;
    }
    if (isRedactedPlaceholder(body.getSigningPrivateKey())) {
      body.setSigningPrivateKey(null);
      found = true;
    }
    if (isRedactedPlaceholder(body.getEncryptionPrivateKey())) {
      body.setEncryptionPrivateKey(null);
      found = true;
    }
    if (isRedactedPlaceholder(body.getSecondarySigningPrivateKey())) {
      body.setSecondarySigningPrivateKey(null);
      found = true;
    }
    if (isRedactedPlaceholder(body.getSecondaryEncryptionPrivateKey())) {
      body.setSecondaryEncryptionPrivateKey(null);
      found = true;
    }
    return found;
  }

  private static boolean isRedactedPlaceholder(String value) {
    return value != null && SsoIdpConfigBundle.REDACTED.equals(value.trim());
  }

  /** Whether an import entry supplies new secret material (mirrors saveConfig's secretChanged). */
  private static boolean hasNewSecretMaterial(SsoIdpConfig body, boolean oidc) {
    if (oidc) {
      return StringUtils.isNotBlank(body.getClientSecret())
          || StringUtils.isNotBlank(body.getSigningPrivateKey())
          || Boolean.TRUE.equals(body.getClearSigningKeypair());
    }
    return StringUtils.isNotBlank(body.getSigningPrivateKey())
        || StringUtils.isNotBlank(body.getEncryptionPrivateKey())
        || StringUtils.isNotBlank(body.getSecondarySigningPrivateKey())
        || StringUtils.isNotBlank(body.getSecondaryEncryptionPrivateKey())
        || Boolean.TRUE.equals(body.getClearSigningKeypair())
        || Boolean.TRUE.equals(body.getClearEncryptionKeypair())
        || Boolean.TRUE.equals(body.getClearSecondarySigningKeypair())
        || Boolean.TRUE.equals(body.getClearSecondaryEncryptionKeypair());
  }

  /** Sanitized per-row import error: validation messages only, never cipher/registry internals. */
  private static String importErrorMessage(RuntimeException e) {
    if (e instanceof WebApplicationException wae) {
      return StringUtils.isNotBlank(wae.getMessage())
          ? wae.getMessage()
          : "Provider entry could not be imported";
    }
    if (e instanceof IllegalArgumentException && StringUtils.isNotBlank(e.getMessage())) {
      return e.getMessage();
    }
    return "Provider entry could not be validated";
  }

  @Override
  public SsoIdpConfigTestResult testConfig(String id) {
    return testConfig(id, false);
  }

  /**
   * Configuration test with the optional SSRF-safe live probe (#9123). Local problems always
   * short-circuit: when the stored configuration is invalid no network call is made at all. The
   * live probe targets only the stored issuer/SSO URL (see {@link SsoLiveIdpProbe}); secrets are
   * never sent or echoed.
   */
  @Override
  public SsoIdpConfigTestResult testConfig(String id, boolean live) {
    requireAdmin(ADMIN_REQUIRED_TEST);
    String key = normalizeId(id);
    StoredIdp stored = readRegistry().get(key);
    if (stored == null) {
      return null;
    }
    List<String> problems = collectProblems(stored);
    List<String> liveMessages = new ArrayList<>();
    if (live && problems.isEmpty()) {
      SsoLiveIdpProbe probe = new SsoLiveIdpProbe(liveFetcher);
      SsoLiveIdpProbe.Outcome outcome =
          stored.type() == SsoProviderType.SAML
              ? probe.probeSaml(stored.ssoServiceUrl())
              : probe.probeOidc(stored.issuer());
      if (outcome.reachable()) {
        liveMessages.addAll(outcome.messages());
      } else {
        problems.addAll(outcome.messages());
      }
    }
    SsoIdpConfigTestResult result = new SsoIdpConfigTestResult();
    result.setId(key);
    result.setType(stored.type());
    result.setValid(problems.isEmpty());
    result.setLive(live);
    List<String> messages = new ArrayList<>(problems);
    if (problems.isEmpty()) {
      messages.add("Configuration is complete. Live sign-in handshake is not attempted here.");
      messages.addAll(liveMessages);
    }
    if (!Boolean.TRUE.equals(stored.enabled())) {
      messages.add("Provider is disabled and will not be offered at sign-in.");
    }
    result.setMessages(messages);
    return result;
  }

  // --------------------------------- claim-mapping dry-run preview (#9241, #9564)

  /**
   * Dry-run preview of sample IdP claims/attributes against one stored provider (#9241 OIDC,
   * #9564 SAML). Admin-only and strictly read-only: the registry and the role directory are
   * read, but no user, role, or configuration state is mutated, and nothing about the sample
   * claims is audited or logged. Evaluation delegates to {@link SsoOidcClaimResolution} for
   * OIDC and {@link SsoSamlClaimResolution} for SAML — the same code each sign-in path uses —
   * with the stored provider's claim-name/stable-attribute configuration and mappings, or the
   * request's per-preview overrides when supplied (see {@link SsoClaimMappingPreviewRequest}
   * for the three-state null/blank semantics).
   */
  @Override
  public SsoClaimMappingPreviewResult previewClaimMapping(
      String id, SsoClaimMappingPreviewRequest request) {
    requireAdmin(ADMIN_REQUIRED_PREVIEW);
    String key = normalizeId(id);
    StoredIdp stored = readRegistry().get(key);
    if (stored == null) {
      return null;
    }
    if (request == null) {
      throw new IllegalArgumentException("body is required");
    }
    if (stored.type() == SsoProviderType.SAML) {
      return previewSamlClaimMapping(key, stored, request);
    }
    Map<String, Object> claims = parseSampleClaims(request.getClaimsJson());
    String usernameClaim =
        request.getUsernameClaim() != null
            ? cleanClaimName(request.getUsernameClaim(), "usernameClaim")
            : stored.usernameClaim();
    String emailClaim =
        request.getEmailClaim() != null
            ? cleanClaimName(request.getEmailClaim(), "emailClaim")
            : stored.emailClaim();
    String groupsClaim =
        request.getGroupsClaim() != null
            ? cleanClaimName(request.getGroupsClaim(), "groupsClaim")
            : stored.groupsClaim();
    List<ClaimRoleMapping> mappings =
        request.getClaimRoleMappingsJson() != null
            ? cleanMappings(parseClaimRoleMappingsJson(request.getClaimRoleMappingsJson()))
            : stored.claimRoleMappings();

    List<String> allRoles = null;
    try {
      allRoles = allRolesSupplier.get();
    } catch (RuntimeException e) {
      log.debug("SSO role directory unavailable for claim-mapping preview: {}", e.getMessage());
      allRoles = null;
    }
    List<SsoClaimMappingOutcome> outcomes =
        SsoOidcClaimResolution.evaluateMappings(mappings, claims, allRoles);
    SsoOidcClaimResolution.UserNameResolution resolution =
        SsoOidcClaimResolution.resolveUserName(claims, usernameClaim, emailClaim);

    SsoClaimMappingPreviewResult result = new SsoClaimMappingPreviewResult();
    result.setId(key);
    result.setType(stored.type());
    result.setResolvedUserName(resolution.userName());
    result.setUserNameSource(resolution.source());
    result.setResolvedEmail(SsoOidcClaimResolution.resolveEmail(claims, emailClaim));
    result.setEmailVerified(SsoOidcClaimResolution.isEmailVerified(claims));
    result.setEffectiveUsernameClaim(
        SsoOidcClaimResolution.effectiveUsernameClaim(usernameClaim));
    result.setEffectiveEmailClaim(SsoOidcClaimResolution.effectiveEmailClaim(emailClaim));
    result.setEffectiveGroupsClaim(SsoOidcClaimResolution.effectiveGroupsClaim(groupsClaim));
    result.setGroupValues(
        SsoOidcClaimResolution.claimValues(claims, result.getEffectiveGroupsClaim()));
    result.setMatchedRoles(SsoOidcClaimResolution.matchedRoles(outcomes));
    result.setUnmatchedRoles(SsoOidcClaimResolution.unmatchedRoles(outcomes));
    result.setMappings(outcomes);
    result.setRolesCanonicalized(allRoles != null);
    List<String> messages = new ArrayList<>();
    if (resolution.userName() == null) {
      messages.add("No CMS user name could be resolved from the sample claims.");
    }
    if (allRoles == null) {
      messages.add(
          "CMS role directory is unavailable; role names are shown as configured without"
              + " canonicalization.");
    }
    messages.add("Dry-run preview only: no users, roles, or configuration were changed.");
    result.setMessages(messages);
    return result;
  }

  /**
   * Dry-run preview of sample SAML assertion attributes against one stored SAML provider
   * (#9564, parent #8977). Evaluation delegates to {@link SsoSamlClaimResolution} — the shared
   * helpers SAML sign-in uses — so username/NameID selection, email/display-name resolution,
   * and multi-valued attribute role mapping cannot drift from login. Strictly read-only.
   */
  private SsoClaimMappingPreviewResult previewSamlClaimMapping(
      String key, StoredIdp stored, SsoClaimMappingPreviewRequest request) {
    Map<String, List<String>> attributes =
        parseSampleSamlAttributes(request.getSamlAttributesJson());
    String nameId = cleanSampleNameId(request.getNameId());
    String stableAttribute =
        request.getStableAttribute() != null
            ? cleanStableAttribute(request.getStableAttribute())
            : StringUtils.trimToNull(stored.stableAttribute());
    List<ClaimRoleMapping> mappings =
        request.getClaimRoleMappingsJson() != null
            ? cleanMappings(parseClaimRoleMappingsJson(request.getClaimRoleMappingsJson()))
            : stored.claimRoleMappings();
    List<String> allRoles = allRolesOrNull();
    List<SsoClaimMappingOutcome> outcomes =
        SsoSamlClaimResolution.evaluateMappings(mappings, attributes, allRoles);

    SsoClaimMappingPreviewResult result = new SsoClaimMappingPreviewResult();
    result.setId(key);
    result.setType(stored.type());
    result.setEffectiveStableAttribute(stableAttribute);
    List<String> messages = new ArrayList<>();
    applySamlAccountSelection(
        result, stableAttribute, nameId, stored.nameIdFormat(), attributes, messages);
    appendSamlPreviewWarnings(stored, stableAttribute, messages);
    result.setResolvedEmail(SsoSamlClaimResolution.resolveEmail(attributes));
    result.setResolvedDisplayName(SsoSamlClaimResolution.resolveDisplayName(attributes));
    applySamlMappingOutcomes(result, outcomes, allRoles, messages);
    return result;
  }

  /** Loads the role directory for a preview, returning null when unavailable. */
  private List<String> allRolesOrNull() {
    try {
      return allRolesSupplier.get();
    } catch (RuntimeException e) {
      log.debug("SSO role directory unavailable for claim-mapping preview: {}", e.getMessage());
      return null;
    }
  }

  /**
   * Applies SAML account selection (stable attribute or NameID) to the preview result. For
   * the extended formats (#9952) the sample NameID is canonicalized exactly as sign-in does
   * ({@link SsoSamlNameIdCanonicalizer}) so the preview shows the account-link key sign-in
   * would use; a malformed sample NameID previews as a sign-in rejection, not a silent
   * pass-through.
   */
  private static void applySamlAccountSelection(
      SsoClaimMappingPreviewResult result,
      String stableAttribute,
      String nameId,
      String nameIdFormat,
      Map<String, List<String>> attributes,
      List<String> messages) {
    String selectorNameId = nameId;
    if (nameId != null && SsoSamlNameIdCanonicalizer.isExtendedFormat(nameIdFormat)) {
      try {
        selectorNameId = SsoSamlNameIdCanonicalizer.canonicalize(nameIdFormat, nameId);
      } catch (IllegalArgumentException e) {
        messages.add(
            "The sample SAML NameID is not valid for the configured NameID format"
                + " (kerberos, X509SubjectName, or WindowsDomainQualifiedName); sign-in"
                + " would reject it.");
        return;
      }
    }
    SsoSamlClaimResolution.AccountSelection selection =
        SsoSamlClaimResolution.resolveAccountSelector(stableAttribute, selectorNameId, attributes);
    if (selection.problem() != null) {
      messages.add(samlSelectionProblemMessage(selection.problem()));
      return;
    }
    if (selection.selector() == null) {
      messages.add(
          "No CMS user name could be resolved from the sample NameID or stable attribute.");
      return;
    }
    if (!SsoSamlClaimResolution.isUsableUserName(selection.selector())) {
      messages.add(
          "The SAML account selector is not usable as a CMS user name unless it is linked to an"
              + " existing CMS account.");
      return;
    }
    result.setResolvedUserName(selection.selector().trim());
    result.setUserNameSource(selection.source());
  }

  /** Preview warning for each rejected stable-attribute selection outcome. */
  private static String samlSelectionProblemMessage(
      SsoSamlClaimResolution.AccountSelectorProblem problem) {
    return switch (problem) {
      case EMAIL_ATTRIBUTE ->
          "SAML stable attribute must not be an email attribute: email attributes never select"
              + " a CMS user.";
      case MISSING_OR_AMBIGUOUS ->
          "SAML stable attribute is missing or ambiguous in the sample attributes.";
      case UNUSABLE -> "SAML stable attribute value is not usable as a CMS user name.";
    };
  }

  /** Appends preview warnings that depend on the stored provider configuration. */
  private static void appendSamlPreviewWarnings(
      StoredIdp stored, String stableAttribute, List<String> messages) {
    if (stableAttribute == null
        && SsoIdpConfig.NAMEID_FORMAT_TRANSIENT.equals(stored.nameIdFormat())) {
      messages.add(
          "The provider requests a transient NameID without a stable attribute; account"
              + " selection would fail at sign-in.");
    }
  }

  /** Applies mapping outcomes, role canonicalization state, and summary messages. */
  private static void applySamlMappingOutcomes(
      SsoClaimMappingPreviewResult result,
      List<SsoClaimMappingOutcome> outcomes,
      List<String> allRoles,
      List<String> messages) {
    result.setMatchedRoles(SsoSamlClaimResolution.matchedRoles(outcomes));
    result.setUnmatchedRoles(SsoSamlClaimResolution.unmatchedRoles(outcomes));
    result.setMappings(outcomes);
    result.setRolesCanonicalized(allRoles != null);
    if (allRoles == null) {
      messages.add(
          "CMS role directory is unavailable; role names are shown as configured without"
              + " canonicalization.");
    }
    messages.add("Dry-run preview only: no users, roles, or configuration were changed.");
    result.setMessages(messages);
  }

  /**
   * Parses the raw sample SAML attributes JSON text (#9564) into a bounded attribute map.
   * Attributes travel as a raw JSON string for the same production-CXF binding reason as
   * {@link #parseSampleClaims}; each attribute holds a string or an array of strings, matching
   * the assertion {@code AttributeStatement} shape sign-in consumes.
   */
  private static Map<String, List<String>> parseSampleSamlAttributes(String attributesJson) {
    JsonNode node = readSamlAttributesNode(attributesJson);
    Map<String, List<String>> attributes = new java.util.LinkedHashMap<>();
    int count = 0;
    for (Map.Entry<String, JsonNode> field : node.properties()) {
      if (++count > MAX_PREVIEW_CLAIMS) {
        throw new IllegalArgumentException(
            "samlAttributes exceeds the maximum of " + MAX_PREVIEW_CLAIMS + " entries");
      }
      String name = requireSamlAttributeName(field.getKey());
      List<String> values = parseSamlAttributeValues(name, field.getValue());
      if (!values.isEmpty()) {
        attributes.put(name, values);
      }
    }
    return attributes;
  }

  /** Parses and validates the sample-attributes JSON object root. */
  private static JsonNode readSamlAttributesNode(String attributesJson) {
    if (StringUtils.isBlank(attributesJson)) {
      throw new IllegalArgumentException(
          "samlAttributesJson is required: supply a JSON object of sample SAML attributes");
    }
    JsonNode node;
    try {
      node = MAPPER.readTree(attributesJson);
    } catch (RuntimeException e) {
      throw new IllegalArgumentException("samlAttributesJson must be a valid JSON object");
    }
    if (node == null || !node.isObject()) {
      throw new IllegalArgumentException(
          "samlAttributesJson must be a JSON object of sample SAML attributes");
    }
    return node;
  }

  /** Validates and normalizes one sample SAML attribute name. */
  private static String requireSamlAttributeName(String name) {
    if (name == null || name.isBlank() || name.length() > MAX_CLAIM_NAME_LENGTH) {
      throw new IllegalArgumentException("Every sample SAML attribute needs a non-blank name");
    }
    return name.trim();
  }

  /** Parses one attribute value (string or array of strings) with length bounds. */
  private static List<String> parseSamlAttributeValues(String name, JsonNode valueNode) {
    List<String> values;
    if (valueNode == null || valueNode.isNull()) {
      // Null attribute value: treated as absent, matching an empty AttributeValue list.
      values = List.of();
    } else if (valueNode.isString()) {
      String text = valueNode.stringValue().trim();
      values = text.isEmpty() ? List.of() : List.of(text);
    } else {
      values = parseSamlAttributeArray(name, valueNode);
    }
    for (String value : values) {
      if (value.length() > MAX_TEXT_LENGTH * 2) {
        throw new IllegalArgumentException(
            "samlAttributes." + name + " exceeds the maximum length " + (MAX_TEXT_LENGTH * 2));
      }
    }
    return values;
  }

  /** Parses one multi-valued SAML attribute array, bounded in count and element type. */
  private static List<String> parseSamlAttributeArray(String name, JsonNode valueNode) {
    if (!valueNode.isArray()) {
      throw new IllegalArgumentException(
          "SAML attribute values must be strings or arrays of strings");
    }
    if (valueNode.size() > MAX_PREVIEW_CLAIM_VALUES) {
      throw new IllegalArgumentException(
          "samlAttributes."
              + name
              + " exceeds the maximum of "
              + MAX_PREVIEW_CLAIM_VALUES
              + " values");
    }
    List<String> values = new ArrayList<>();
    valueNode.forEach(
        item -> {
          if (item == null || !item.isString()) {
            throw new IllegalArgumentException(
                "SAML attribute values must be strings or arrays of strings");
          }
          String text = item.stringValue().trim();
          if (!text.isEmpty()) {
            values.add(text);
          }
        });
    return values;
  }

  /**
   * Bounds-checks one optional sample NameID (#9564) against the same limits the assertion
   * parser applies; blank becomes null (the preview resolves only through a stable attribute).
   */
  private static String cleanSampleNameId(String value) {
    String trimmed = StringUtils.trimToNull(value);
    if (trimmed == null) {
      return null;
    }
    if (trimmed.length() > SsoSamlClaimResolution.MAX_NAME_ID_LENGTH
        || trimmed.chars().anyMatch(c -> c < 0x20 || c == 0x7F)) {
      throw new IllegalArgumentException("nameId is not usable");
    }
    return trimmed;
  }

  /**
   * Parses the raw sample-claims JSON text (#9241) into a bounded claims map. Claims travel as
   * a JSON string because the production CXF provider does not bind {@code Map} fields reliably
   * (verified live: the map arrived empty while scalar fields bound). Malformed JSON and
   * non-object documents are a 400 with no evaluation.
   */
  private static Map<String, Object> parseSampleClaims(String claimsJson) {
    if (claimsJson == null || claimsJson.isBlank()) {
      throw new IllegalArgumentException(
          "claimsJson is required: supply a JSON object of sample IdP claims");
    }
    JsonNode node;
    try {
      node = MAPPER.readTree(claimsJson);
    } catch (RuntimeException e) {
      throw new IllegalArgumentException("claimsJson must be a valid JSON object");
    }
    if (node == null || !node.isObject()) {
      throw new IllegalArgumentException("claimsJson must be a JSON object of sample IdP claims");
    }
    Map<String, Object> claims = new java.util.LinkedHashMap<>();
    node.properties().forEach(entry -> claims.put(entry.getKey(), jsonValueToObject(entry.getValue())));
    return validateSampleClaims(claims);
  }

  /**
   * Parses the per-preview mappings JSON array (#9241): same raw-string rationale as {@link
   * #parseSampleClaims}. Elements are read field-by-field so unknown keys are ignored and each
   * entry's bounds are enforced by {@link #cleanMappings} exactly as on save.
   */
  private static List<ClaimRoleMapping> parseClaimRoleMappingsJson(String mappingsJson) {
    JsonNode node;
    try {
      node = MAPPER.readTree(mappingsJson);
    } catch (RuntimeException e) {
      throw new IllegalArgumentException(
          "claimRoleMappingsJson must be a valid JSON array of claim role mappings");
    }
    if (node == null || !node.isArray()) {
      throw new IllegalArgumentException(
          "claimRoleMappingsJson must be a JSON array of claim role mappings");
    }
    List<ClaimRoleMapping> mappings = new ArrayList<>();
    node.forEach(
        item -> {
          if (item == null || !item.isObject()) {
            throw new IllegalArgumentException(
                "claimRoleMappingsJson entries must be JSON objects");
          }
          mappings.add(
              new ClaimRoleMapping(
                  textOrNull(item, "sourceClaim"),
                  textOrNull(item, "externalValue"),
                  textOrNull(item, "roleName")));
        });
    return mappings;
  }

  /** Converts one parsed JSON node to plain Java values (strings/booleans/lists/maps/numbers). */
  private static Object jsonValueToObject(JsonNode node) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (node.isString()) {
      return node.stringValue();
    }
    if (node.isBoolean()) {
      return node.booleanValue();
    }
    if (node.isNumber()) {
      return node.numberValue();
    }
    if (node.isArray()) {
      List<Object> values = new ArrayList<>();
      node.forEach(item -> values.add(jsonValueToObject(item)));
      return values;
    }
    if (node.isObject()) {
      Map<String, Object> nested = new java.util.LinkedHashMap<>();
      node.properties().forEach(entry -> nested.put(entry.getKey(), jsonValueToObject(entry.getValue())));
      return nested;
    }
    return null;
  }

  /**
   * Bounds-checks one sample-claims payload before evaluation (#9241): a JSON object with a
   * bounded claim count and bounded per-claim value counts, so a preview request cannot smuggle
   * an unbounded document into claim evaluation. Values keep their JSON types (strings,
   * booleans, arrays); nested objects are tolerated and ignored by matching, as at sign-in.
   */
  private static Map<String, Object> validateSampleClaims(Map<String, Object> claims) {
    if (claims == null) {
      throw new IllegalArgumentException(
          "claims is required: supply a JSON object of sample IdP claims");
    }
    if (claims.size() > MAX_PREVIEW_CLAIMS) {
      throw new IllegalArgumentException(
          "claims exceeds the maximum of " + MAX_PREVIEW_CLAIMS + " entries");
    }
    for (Map.Entry<String, Object> entry : claims.entrySet()) {
      String name = entry.getKey();
      if (name == null || name.isBlank() || name.length() > MAX_CLAIM_NAME_LENGTH) {
        throw new IllegalArgumentException("Every sample claim needs a non-blank name");
      }
      Object value = entry.getValue();
      if (value instanceof java.util.Collection<?> collection) {
        if (collection.size() > MAX_PREVIEW_CLAIM_VALUES) {
          throw new IllegalArgumentException(
              "claims."
                  + name
                  + " exceeds the maximum of "
                  + MAX_PREVIEW_CLAIM_VALUES
                  + " values");
        }
      } else if (value instanceof String text && text.length() > MAX_TEXT_LENGTH * 2) {
        throw new IllegalArgumentException(
            "claims." + name + " exceeds the maximum length " + (MAX_TEXT_LENGTH * 2));
      }
    }
    return claims;
  }

  // ------------------------------------------------------ OIDC JWKS diagnostics (#9192)

  /**
   * Cached JWKS diagnostics for one stored OIDC provider. Reads the in-memory cache only — never
   * contacts the IdP. The JWKS URI is resolved from the stored provider (configured override or
   * issuer discovery, issuer-origin validated); resolution failures are reported in the result
   * messages instead of throwing. SAML providers are rejected with HTTP 400.
   */
  @Override
  public SsoJwksDiagnostics getJwksDiagnostics(String id) {
    requireAdmin(ADMIN_REQUIRED_JWKS);
    String key = normalizeId(id);
    StoredIdp stored = readRegistry().get(key);
    if (stored == null) {
      return null;
    }
    requireOidcProvider(stored);
    List<String> messages = new ArrayList<>();
    String jwksUri = resolveCachedJwksUriForProvider(key, stored, messages);
    return buildJwksDiagnostics(key, stored, jwksUri, messages);
  }

  /**
   * Manual, SSRF-safe refresh of one stored OIDC provider's JWKS cache. Only the stored
   * provider's issuer-origin-validated JWKS URI is fetched (redirects never followed, bounded
   * timeouts/size, no credentials, no body echo — see {@link SsoOidcJwksCache}); refresh failures
   * are recorded in {@code lastError} and returned in the diagnostics.
   */
  @Override
  public SsoJwksDiagnostics refreshJwks(String id) {
    requireAdmin(ADMIN_REQUIRED_JWKS);
    String key = normalizeId(id);
    StoredIdp stored = readRegistry().get(key);
    if (stored == null) {
      return null;
    }
    requireOidcProvider(stored);
    List<String> messages = new ArrayList<>();
    String jwksUri = resolveJwksUriForProvider(stored, messages);
    if (jwksUri != null) {
      jwksCache.rememberProviderJwksUri(key, jwksUri);
      try {
        jwksCache.refreshJwks(jwksUri, "manual");
        messages.add("JWKS refreshed from the stored provider endpoint.");
      } catch (PSSsoLoginException e) {
        messages.add("JWKS refresh failed: " + e.getMessage());
      }
    }
    return buildJwksDiagnostics(key, stored, jwksUri, messages);
  }

  private static void requireOidcProvider(StoredIdp stored) {
    if (stored.type() != SsoProviderType.OIDC) {
      throw new IllegalArgumentException(
          "JWKS diagnostics are only available for OIDC providers");
    }
  }

  /**
   * Public SP JWKS document for one stored OIDC provider (#9512): the JWKS built from the stored
   * {@code signingCertificate} only (never the write-only private key), for IdP {@code
   * private_key_jwt} registration. When a staged {@code secondarySigningCertificate} is
   * configured (#9659) its public key is published alongside the primary (distinct {@code kid}
   * thumbprints) so the IdP can register the rollover key before promotion. Admin-only like
   * every other {@code /sso/idp-configs} read; the same document is served without sign-in at
   * {@code GET /auth/sso/{id}/jwks} by {@link SsoOidcLoginService#buildSpJwksJson(String)}.
   *
   * @return JWKS JSON, or {@code null} when no provider with that id is stored
   * @throws IllegalArgumentException non-OIDC provider, invalid id, or no usable signing
   *     certificate configured (HTTP 400)
   */
  @Override
  public String getSpJwks(String id) {
    requireAdmin(ADMIN_REQUIRED_JWKS);
    String key = normalizeId(id);
    StoredIdp stored = readRegistry().get(key);
    if (stored == null) {
      return null;
    }
    requireSpPublicationOidcProvider(stored);
    return SsoSpJwksPublisher.buildJwksJson(
        requireSigningCertificate(stored), stored.secondarySigningCertificate());
  }

  /**
   * Downloadable PEM form of one stored OIDC provider's SP signing certificate (#9512), built
   * from the stored {@code signingCertificate} only. Admin-only.
   *
   * @return PEM text, or {@code null} when no provider with that id is stored
   * @throws IllegalArgumentException non-OIDC provider, invalid id, or no usable signing
   *     certificate configured (HTTP 400)
   */
  @Override
  public String getSpSigningCertificatePem(String id) {
    return getSpSigningCertificatePem(id, false);
  }

  /**
   * Role-selected SP signing certificate PEM (#9659): the primary certificate, or the staged
   * secondary signing certificate ({@code ?role=secondary}) for zero-downtime rollover. A
   * secondary request against a provider with no staged secondary certificate is a clean
   * {@link IllegalArgumentException} (HTTP 400 via the resource mapping), mirroring the
   * no-primary-certificate error.
   */
  @Override
  public String getSpSigningCertificatePem(String id, boolean secondarySigningCertificate) {
    requireAdmin(ADMIN_REQUIRED_JWKS);
    String key = normalizeId(id);
    StoredIdp stored = readRegistry().get(key);
    if (stored == null) {
      return null;
    }
    requireSpPublicationOidcProvider(stored);
    return SsoSpJwksPublisher.buildCertificatePem(
        secondarySigningCertificate
            ? requireSecondarySigningCertificate(stored)
            : requireSigningCertificate(stored));
  }

  private static void requireSpPublicationOidcProvider(StoredIdp stored) {
    if (stored.type() != SsoProviderType.OIDC) {
      throw new IllegalArgumentException(
          "SP JWKS publication is only available for OIDC providers");
    }
  }

  private static String requireSigningCertificate(StoredIdp stored) {
    if (StringUtils.isBlank(stored.signingCertificate())) {
      throw new IllegalArgumentException(
          "No SP signing certificate is configured for this provider");
    }
    return stored.signingCertificate();
  }

  private static String requireSecondarySigningCertificate(StoredIdp stored) {
    if (StringUtils.isBlank(stored.secondarySigningCertificate())) {
      throw new IllegalArgumentException(
          "No secondary SP signing certificate is configured for this provider");
    }
    return stored.secondarySigningCertificate();
  }

  /**
   * Promote the staged secondary SP signing keypair to primary (#9799, Admin): atomically swaps
   * the staged secondary signing certificate and encrypted private key into the primary signing
   * slot and clears the secondary slot. The write-only private key never leaves the registry —
   * only ciphertext moves — so an {@code private_key_jwt} or SAML request-signing rollover
   * completes without re-uploading the key. Recent-MFA step-up is required when enrolled
   * (#9707); a provider with no staged secondary signing keypair is a 409 that leaves the
   * stored configuration untouched.
   */
  @Override
  public SsoIdpConfig promoteSigningKeypair(String id) {
    requireAdmin(ADMIN_REQUIRED_WRITE);
    requireStepUpIfEnrolled();
    String key = normalizeId(id);
    synchronized (registryLock) {
      return promoteKeypairLocked(key, true);
    }
  }

  /**
   * Promote the staged secondary SP encryption keypair to primary (#9799, Admin; SAML only).
   * Same atomic swap and step-up/audit posture as {@link #promoteSigningKeypair(String)}; an
   * OIDC provider has no SP encryption keypair, so promotion is a clean 400.
   */
  @Override
  public SsoIdpConfig promoteEncryptionKeypair(String id) {
    requireAdmin(ADMIN_REQUIRED_WRITE);
    requireStepUpIfEnrolled();
    String key = normalizeId(id);
    synchronized (registryLock) {
      return promoteKeypairLocked(key, false);
    }
  }

  /**
   * Active SSO session inspection for one configured provider (#9911, parent #8977): live
   * registrations for the provider from the shared SSO state store, metadata-only (protocol, CMS
   * user name, opaque registration-hash prefix, timestamps). Admin only; read-only, no step-up
   * requirement. Returns {@code null} when the provider is not configured so the REST resource
   * answers 404. When no shared state store is resolvable the count is zero and the summary list
   * is empty (mirroring the #9657 admin user-session inspector).
   */
  @Override
  public SsoIdpActiveSessions getActiveSessions(String id) {
    requireAdmin(ADMIN_REQUIRED_SESSIONS);
    String key = normalizeId(id);
    Map<String, StoredIdp> registry = readRegistry();
    if (registry.get(key) == null) {
      return null;
    }
    String providerKey = canonicalProviderKey(registry, key);
    List<SsoIdpSessionSummary> sessions = new ArrayList<>();
    IPSSsoStateStore store = resolveSsoStateStore();
    if (store != null) {
      for (IPSSsoStateStore.ProviderSessionSummary row :
          store.findSessionRegistrationsByProvider(providerKey, System.currentTimeMillis())) {
        sessions.add(
            new SsoIdpSessionSummary(
                row.protocol() == null ? null : row.protocol().name(),
                row.userName(),
                row.registrationIdHashPrefix(),
                row.createdAtEpochMs(),
                row.expiresAtEpochMs()));
      }
    }
    return new SsoIdpActiveSessions(providerKey, sessions.size(), sessions);
  }

  /**
   * Emergency provider-scoped kill switch (#9911, parent #8977, Admin + recent step-up MFA when
   * enrolled). Revokes every live SSO session for one configured provider and ends the affected
   * accounts' remaining sessions:
   *
   * <ol>
   *   <li>claims this provider's shared session registrations (exact registration-id hashes) and,
   *       for each affected account, enforces first — cancels pending MFA/passkey login
   *       transactions across the cluster, bumps {@code SESSION_VERSION} (ending any remaining
   *       session at its next request on every node), and terminates this node's local SSO
   *       sessions through {@link SsoSessionRevocationSequence#terminateLocalSsoSessions(String)}
   *       — all before any claimed registration is deleted (no database row lock is held while
   *       local session monitors are acquired);
   *   <li>only after enforcement succeeds for a claimed row, atomically deletes exactly those
   *       claimed registrations (and records their per-row subject tombstones); other providers'
   *       registrations are untouched, and a registration created concurrently after the claim
   *       survives and is caught on a following bounded pass — or, if the passes are exhausted
   *       with registrations remaining, is left intact and reported as an incomplete kill instead
   *       of a success (#9944);
   *   <li>emits a structured {@code SSO-2014} audit event with counts only.
   * </ol>
   *
   * <p>An enforcement failure (pending login-transaction cancellation or {@code SESSION_VERSION}
   * bump) is never swallowed and never reported as success: the remaining accounts and steps still
   * run so no account is knowingly left signed in, the claimed registrations stay intact so a
   * retry re-finds and re-attempts them, then a retryable {@link IllegalStateException} surfaces a
   * conflict (HTTP 409) and no success audit is emitted.
   */
  @Override
  public SsoIdpSessionRevocationResult revokeAllActiveSessions(String id) {
    requireAdmin(ADMIN_REQUIRED_REVOKE_SESSIONS);
    requireStepUpIfEnrolled();
    String key = normalizeId(id);
    Map<String, StoredIdp> registry = readRegistry();
    StoredIdp stored = registry.get(key);
    if (stored == null) {
      throw new WebApplicationException(PROVIDER_NOT_FOUND, Response.Status.NOT_FOUND);
    }
    String providerKey = canonicalProviderKey(registry, key);
    IPSSsoStateStore store = resolveSsoStateStore();
    if (store == null) {
      throw new IllegalStateException("SSO session store is unavailable");
    }
    IPSAuthSecurityDao securityDao = resolveAuthSecurityDao();
    if (securityDao == null) {
      throw new IllegalStateException("Authentication security store is unavailable");
    }
    // Provider-wide wildcard tombstone first (#9911): blocks in-flight sign-ins for this
    // provider that started before the kill switch on every node, even for accounts with no
    // registration row yet; other providers are unaffected (the tombstone is keyed to this
    // provider id and protocol only).
    long startedAt = System.currentTimeMillis();
    store.recordSessionRevocation(
        sessionProtocolFor(stored.type()),
        providerKey,
        null,
        null,
        startedAt,
        startedAt + IPSSsoStateStore.SESSION_REVOCATION_TTL_MILLIS);
    // Claim -> enforce -> claimed-delete per pass (#9944). Shared registrations for the target
    // provider only. Each store call commits on its own and no database row lock is held while
    // local session monitors are acquired (#9657 lock-order separation): enforcement happens
    // between the claim snapshot read and the claimed delete, neither of which holds locks across
    // it. Enforcement BEFORE deletion is the retry contract: if any enforcement step fails, the
    // claimed rows stay intact, no success is reported, and a retry re-finds and re-attempts them
    // (already-bumped accounts are simply bumped again). Bounded passes close the
    // register-after-claim race: a sign-in that completes while the switch runs survives the
    // claimed delete (it is not in the claim), is enforced and deleted on the next pass, and —
    // if passes run out with rows remaining — fails the switch retryably below instead of being
    // silently lost.
    Set<String> affectedUsers = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
    int registrationsRemoved = 0;
    int localSessionsTerminated = 0;
    int pendingLoginTxCancelled = 0;
    boolean killComplete = false;
    for (int pass = 0; pass < MAX_PROVIDER_REVOKE_PASSES; pass++) {
      List<IPSSsoStateStore.ProviderSessionRegistrationClaim> claimedRows =
          store.findSessionRegistrationClaimsByProvider(
              providerKey, System.currentTimeMillis());
      if (claimedRows == null || claimedRows.isEmpty()) {
        killComplete = true;
        break;
      }
      Set<String> passUsers = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
      List<String> claimedHashes = new ArrayList<>(claimedRows.size());
      for (IPSSsoStateStore.ProviderSessionRegistrationClaim row : claimedRows) {
        claimedHashes.add(row.registrationIdHash());
        String user = row.userName() == null ? null : row.userName().trim();
        if (user != null && !user.isEmpty()) {
          passUsers.add(user);
          affectedUsers.add(user);
        }
      }
      // Per-affected-account enforcement in the #9657/#9751 order (pending-login-tx cancel,
      // SESSION_VERSION bump, local SSO termination). A failure of either shared-store step is
      // never swallowed: the remaining steps and accounts still run so no account is knowingly
      // left signed in, then the claimed registrations are kept intact and a retryable
      // IllegalStateException surfaces a 409 without a success audit.
      RuntimeException enforcementFailure = null;
      for (String user : passUsers) {
        try {
          pendingLoginTxCancelled += securityDao.cancelPendingLoginTxForUser(user);
        } catch (RuntimeException ex) {
          if (enforcementFailure == null) {
            enforcementFailure = ex;
          }
          log.error(
              "Pending login transaction cancellation failed for an account during the provider"
                  + " kill switch ({}): {}",
              providerKey,
              ex.getMessage(),
              ex);
        }
        try {
          securityDao.incrementSessionVersion(user);
        } catch (RuntimeException ex) {
          if (enforcementFailure == null) {
            enforcementFailure = ex;
          }
          log.error(
              "Session-version bump failed for an account during the provider kill switch ({}): {}",
              providerKey,
              ex.getMessage(),
              ex);
        }
        localSessionsTerminated +=
            SsoSessionRevocationSequence.terminateLocalSsoSessions(user);
      }
      if (enforcementFailure != null) {
        throw new IllegalStateException(
            "Failed to fully enforce provider session revocation for an affected account during"
                + " the provider kill switch; the claimed registrations were left intact and the"
                + " revocation did not fully complete — retry it.",
            enforcementFailure);
      }
      registrationsRemoved +=
          store.removeClaimedSessionRegistrationsByProvider(
              providerKey, System.currentTimeMillis(), claimedHashes);
    }
    if (!killComplete) {
      List<IPSSsoStateStore.ProviderSessionRegistrationClaim> survivors =
          store.findSessionRegistrationClaimsByProvider(providerKey, System.currentTimeMillis());
      if (survivors != null && !survivors.isEmpty()) {
        throw new IllegalStateException(
            "Provider session registrations remain after the provider kill switch passes; the"
                + " revocation did not fully complete — retry it.");
      }
    }
    auditSso(
        SsoAuditErrorCodes.PROVIDER_SESSIONS_REVOKED,
        providerKey,
        "registrationsRemoved="
            + registrationsRemoved
            + " affectedUsers="
            + affectedUsers.size()
            + " localSessionsTerminated="
            + localSessionsTerminated
            + " pendingLoginTxCancelled="
            + pendingLoginTxCancelled);
    String what =
        registrationsRemoved == 1
            ? "1 active SSO session"
            : registrationsRemoved + " active SSO sessions";
    return new SsoIdpSessionRevocationResult(
        true,
        providerKey,
        registrationsRemoved,
        affectedUsers.size(),
        localSessionsTerminated,
        pendingLoginTxCancelled,
        "Signed out " + what + " for identity provider " + providerKey + ".");
  }

  private static IPSSsoStateStore.SessionProtocol sessionProtocolFor(SsoProviderType type) {
    return type == SsoProviderType.SAML
        ? IPSSsoStateStore.SessionProtocol.SAML
        : IPSSsoStateStore.SessionProtocol.OIDC;
  }

  /**
   * Canonical registry key for a normalized provider id (#9911): the provider registry is a
   * case-insensitive map, so an admin-supplied id with different casing resolves to the stored
   * provider id that the session registrations recorded.
   */
  private static String canonicalProviderKey(Map<String, StoredIdp> registry, String key) {
    for (String candidate : registry.keySet()) {
      if (candidate.equalsIgnoreCase(key)) {
        return candidate;
      }
    }
    return key;
  }

  private IPSSsoStateStore resolveSsoStateStore() {
    if (ssoStateStore != null) {
      return ssoStateStore;
    }
    try {
      IPSSsoStateStore bean = PSAuthServiceLocator.getSsoStateStore();
      if (bean != null) {
        ssoStateStore = bean;
      }
      return bean;
    } catch (RuntimeException ex) {
      log.debug("SSO state store bean unavailable: {}", ex.getMessage());
      return null;
    }
  }

  private IPSAuthSecurityDao resolveAuthSecurityDao() {
    if (authSecurityDao != null) {
      return authSecurityDao;
    }
    try {
      IPSAuthSecurityDao bean = PSAuthServiceLocator.getAuthSecurityDao();
      if (bean != null) {
        authSecurityDao = bean;
      }
      return bean;
    } catch (RuntimeException ex) {
      log.debug("Auth security DAO bean unavailable: {}", ex.getMessage());
      return null;
    }
  }

  /**
   * Atomically promote the staged secondary SP keypair into the primary slot (#9799). Caller
   * must hold {@link #registryLock}: the registry is read strict, the promoted candidate is
   * validated with the normal save rules (never persisting an invalid provider), and one
   * {@link #writeRegistry(Map, long)} call swaps both certificate and ciphertext while clearing
   * the secondary slot — a failure anywhere leaves the stored provider unchanged.
   *
   * @param key normalized provider id
   * @param signing {@code true} for the shared signing pair, {@code false} for the SAML
   *     encryption pair
   */
  private SsoIdpConfig promoteKeypairLocked(String key, boolean signing) {
    StrictRegistry snapshot = readRegistryStrict();
    Map<String, StoredIdp> registry = snapshot.providers();
    StoredIdp existing = registry.get(key);
    if (existing == null) {
      throw new WebApplicationException(PROVIDER_NOT_FOUND, Response.Status.NOT_FOUND);
    }
    if (!signing && existing.type() != SsoProviderType.SAML) {
      throw new IllegalArgumentException(
          "SP encryption keypair promotion is only available for SAML providers");
    }
    String stagedCertificate =
        signing
            ? existing.secondarySigningCertificate()
            : existing.secondaryEncryptionCertificate();
    String stagedKey =
        signing
            ? existing.encryptedSecondarySigningPrivateKey()
            : existing.encryptedSecondaryEncryptionPrivateKey();
    if (StringUtils.isBlank(stagedCertificate) || StringUtils.isBlank(stagedKey)) {
      throw new WebApplicationException(
          signing
              ? "No staged secondary SP signing keypair to promote"
              : "No staged secondary SP encryption keypair to promote",
          Response.Status.CONFLICT);
    }
    StoredIdp promoted =
        signing ? existing.withPromotedSigningKeypair() : existing.withPromotedEncryptionKeypair();
    validateForSave(promoted);
    registry.put(key, promoted);
    writeRegistry(registry, snapshot.version());
    auditSso(
        SsoAuditErrorCodes.KEYPAIR_PROMOTED,
        key,
        "type=" + promoted.type() + " keypair=" + (signing ? "signing" : "encryption"));
    return toWire(key, promoted);
  }

  private SsoJwksDiagnostics buildJwksDiagnostics(
      String key, StoredIdp stored, String jwksUri, List<String> messages) {
    SsoOidcJwksCache.Diagnostics snap =
        jwksUri == null ? SsoOidcJwksCache.Diagnostics.empty() : jwksCache.diagnostics(jwksUri);
    SsoJwksDiagnostics out = new SsoJwksDiagnostics();
    out.setId(key);
    out.setType(stored.type());
    out.setJwksUri(jwksUri);
    out.setCached(snap.cached());
    out.setKeyIds(snap.keyIds());
    out.setKeyCount(snap.keyCount());
    out.setLastFetchAt(formatInstant(snap.lastFetchAt()));
    out.setNextRefreshAt(formatInstant(snap.nextRefreshAt()));
    out.setLastError(snap.lastError());
    out.setLastSignatureError(snap.lastSignatureError());
    out.setLastRotationAt(formatInstant(snap.lastRotationAt()));
    boolean healthy =
        snap.cached() && snap.lastError() == null && snap.lastSignatureError() == null;
    out.setValid(healthy);
    List<String> all = new ArrayList<>(messages);
    if (!snap.cached()) {
      all.add("JWKS has not been fetched yet.");
    } else if (healthy) {
      all.add("JWKS cache is healthy.");
    } else {
      all.add("JWKS cache has recorded errors.");
    }
    out.setMessages(all);
    return out;
  }

  /**
   * Cache-only JWKS URI resolution for diagnostics reads (#9192): uses the stored explicit JWKS
   * URI (issuer-origin validated) or the URI last resolved for this provider during login,
   * back-channel logout, or refresh. Never contacts the IdP / discovery, so the diagnostics
   * endpoint stays a pure cache read even during an IdP outage.
   */
  private String resolveCachedJwksUriForProvider(
      String key, StoredIdp stored, List<String> messages) {
    String issuer = StringUtils.trimToNull(stored.issuer());
    String normalizedIssuer = issuer == null ? null : stripTrailingSlash(issuer);
    String explicit = StringUtils.trimToNull(stored.jwksUri());
    if (explicit != null) {
      if (normalizedIssuer == null
          || !isSafeServiceUrl(issuer)
          || !isSafeServiceUrl(explicit)
          || !isSameOriginUrl(explicit, normalizedIssuer)) {
        messages.add(
            "JWKS URI could not be resolved: the JWKS endpoint is missing or not on the issuer"
                + " origin.");
        return null;
      }
      return explicit;
    }
    String remembered = jwksCache.rememberedProviderJwksUri(key);
    if (remembered != null
        && isSafeServiceUrl(remembered)
        && normalizedIssuer != null
        && isSameOriginUrl(remembered, normalizedIssuer)) {
      return remembered;
    }
    return null;
  }

  /**
   * Resolve the stored provider's JWKS URI (configured override or issuer discovery {@code
   * jwks_uri}) with the same issuer-origin allowlist as the login flows. Adds an explanatory
   * message and returns {@code null} when the URI cannot be resolved safely.
   */
  private String resolveJwksUriForProvider(StoredIdp stored, List<String> messages) {
    String issuer = StringUtils.trimToNull(stored.issuer());
    if (issuer == null || !isSafeServiceUrl(issuer)) {
      messages.add("JWKS URI could not be resolved: the stored issuer is missing or not allowed.");
      return null;
    }
    String normalizedIssuer = stripTrailingSlash(issuer);
    String jwksUri = StringUtils.trimToNull(stored.jwksUri());
    if (jwksUri == null) {
      jwksUri = discoverJwksUri(normalizedIssuer);
    }
    if (jwksUri == null || !isSafeServiceUrl(jwksUri) || !isSameOriginUrl(jwksUri, normalizedIssuer)) {
      messages.add(
          "JWKS URI could not be resolved: the JWKS endpoint is missing or not on the issuer"
              + " origin.");
      return null;
    }
    return jwksUri;
  }

  /** Fetches the issuer discovery document (SSRF-safe stored target) and returns its jwks_uri. */
  private String discoverJwksUri(String normalizedIssuer) {
    String discoveryUrl = normalizedIssuer + "/.well-known/openid-configuration";
    if (!isSafeServiceUrl(discoveryUrl)) {
      return null;
    }
    SsoLiveIdpProbe.FetchOutcome fetched;
    try {
      fetched = liveFetcher.fetch(discoveryUrl, "application/json");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return null;
    } catch (IOException | RuntimeException e) {
      return null;
    }
    if (fetched == null
        || fetched.statusCode() / 100 != 2
        || fetched.body() == null
        || fetched.body().length > SsoLiveIdpProbe.MAX_RESPONSE_BYTES) {
      return null;
    }
    JsonNode discovery;
    try {
      discovery = MAPPER.readTree(new String(fetched.body(), StandardCharsets.UTF_8));
    } catch (RuntimeException e) {
      return null;
    }
    if (discovery == null || !discovery.isObject()) {
      return null;
    }
    JsonNode discoveredIssuer = discovery.get("issuer");
    if (discoveredIssuer == null
        || !discoveredIssuer.isString()
        || !stripTrailingSlash(StringUtils.trimToEmpty(discoveredIssuer.stringValue()))
            .equalsIgnoreCase(normalizedIssuer)) {
      return null;
    }
    JsonNode node = discovery.get("jwks_uri");
    if (node == null || !node.isString()) {
      return null;
    }
    return StringUtils.trimToNull(node.stringValue());
  }

  private static String stripTrailingSlash(String value) {
    String out = value == null ? "" : value.trim();
    while (out.endsWith("/")) {
      out = out.substring(0, out.length() - 1);
    }
    return out;
  }

  /**
   * Issuer identity comparison: scheme, host, and effective port are case-insensitive, but the
   * path/query are case-sensitive (URL paths such as {@code /realms/Team} and {@code /realms/team}
   * identify different issuers). Trailing slashes are ignored.
   */
  private static boolean issuersMatch(String first, String second) {
    String left = stripTrailingSlash(first == null ? "" : first.trim());
    String right = stripTrailingSlash(second == null ? "" : second.trim());
    if (left.isEmpty() || right.isEmpty()) {
      return false;
    }
    if (left.equals(right)) {
      return true;
    }
    try {
      URI a = new URI(left);
      URI b = new URI(right);
      if (a.getScheme() == null
          || b.getScheme() == null
          || a.getHost() == null
          || b.getHost() == null) {
        return false;
      }
      return a.getScheme().equalsIgnoreCase(b.getScheme())
          && a.getHost().equalsIgnoreCase(b.getHost())
          && effectivePort(a) == effectivePort(b)
          && equalOrNull(a.getRawPath(), b.getRawPath())
          && equalOrNull(a.getRawQuery(), b.getRawQuery());
    } catch (URISyntaxException e) {
      return false;
    }
  }

  private static boolean equalOrNull(String a, String b) {
    return a == null ? b == null : a.equals(b);
  }

  private static boolean isSameOriginUrl(String candidate, String issuer) {
    try {
      URI a = new URI(candidate.trim());
      URI b = new URI(stripTrailingSlash(issuer));
      if (a.getScheme() == null
          || b.getScheme() == null
          || a.getHost() == null
          || b.getHost() == null) {
        return false;
      }
      return a.getScheme().equalsIgnoreCase(b.getScheme())
          && a.getHost().equalsIgnoreCase(b.getHost())
          && effectivePort(a) == effectivePort(b);
    } catch (URISyntaxException e) {
      return false;
    }
  }

  private static int effectivePort(URI uri) {
    if (uri.getPort() != -1) {
      return uri.getPort();
    }
    return "https".equalsIgnoreCase(uri.getScheme()) ? 443 : 80;
  }

  private static String formatInstant(Instant instant) {
    return instant == null ? null : instant.toString();
  }

  // ------------------------------------------------ OIDC discovery auto-import (#9273)

  /** Discovery-derived OIDC endpoints, already validated safe and issuer-origin restricted. */
  private record OidcDiscoveryResolved(
      String authorizationEndpoint,
      String tokenEndpoint,
      String jwksUri,
      String userInfoEndpoint,
      String endSessionEndpoint,
      List<String> tokenEndpointAuthMethods) {}

  /**
   * Auto-import / refresh one stored OIDC provider's endpoints from its issuer's discovery
   * document ({@code <issuer>/.well-known/openid-configuration}, #9273). The target is the stored
   * provider's validated issuer only (never a caller-supplied URL) and the fetch goes through the
   * shared SSRF-safe {@link SsoLiveIdpProbe} fetcher/allowlist. The discovered issuer must match
   * the configured issuer and every discovered endpoint must be an allowed URL on the issuer
   * origin; any failure leaves the stored provider unchanged. An administrator-explicit basic/post
   * token-endpoint auth-method override is preserved; a method that is {@code auto} or was itself
   * selected by an earlier discovery refresh is re-derived from the current discovery document
   * (provenance flag, so an IdP that drops {@code client_secret_post} adapts to
   * {@code client_secret_basic}).
   */
  @Override
  public SsoOidcDiscoveryRefreshResult refreshOidcDiscovery(String id) {
    requireAdmin(ADMIN_REQUIRED_DISCOVERY);
    DiscoveryTarget target = resolveDiscoveryTarget(id);
    if (target == null) {
      return null;
    }
    // Recent-MFA step-up (#9777): a refresh persists discovered endpoints/auth-method onto the
    // stored provider, so gate before any fetch (a blocked call must not contact the IdP).
    requireStepUpIfEnrolled();
    OidcDiscoveryResolved discovered =
        fetchOidcDiscovery(target.discoveryUrl(), target.normalizedIssuer());

    synchronized (registryLock) {
      return applyOidcDiscovery(target, discovered);
    }
  }

  /** Validated refresh target derived from the stored provider (#9167). */
  private record DiscoveryTarget(String key, String normalizedIssuer, String discoveryUrl) {}

  /**
   * Resolve and validate the discovery target from the stored provider (#9167; formerly inline
   * in {@link #refreshOidcDiscovery}, cognitive 35): {@code null} when the provider is absent;
   * type/issuer/URL-safety failures throw exactly as before. The fetch itself stays outside the
   * registry lock in the caller.
   */
  private DiscoveryTarget resolveDiscoveryTarget(String id) {
    String key = normalizeId(id);
    StoredIdp existing = readRegistry().get(key);
    if (existing == null) {
      return null;
    }
    if (existing.type() != SsoProviderType.OIDC) {
      throw new IllegalArgumentException(
          "OIDC discovery refresh is only available for OIDC providers");
    }
    String issuer = StringUtils.trimToNull(existing.issuer());
    if (issuer == null || !isSafeServiceUrl(issuer)) {
      throw new IllegalArgumentException(
          "issuer must be an absolute https URL (http only for localhost); embedded"
              + " credentials are rejected");
    }
    String normalizedIssuer = stripTrailingSlash(issuer);
    String discoveryUrl = normalizedIssuer + "/.well-known/openid-configuration";
    try {
      SsoLiveIdpProbe.requireSafeProbeUrl(discoveryUrl);
    } catch (IOException e) {
      throw new IllegalArgumentException("OIDC discovery URL is not allowed");
    }
    return new DiscoveryTarget(key, normalizedIssuer, discoveryUrl);
  }

  /** Token-endpoint auth-method resolution for one refresh (#9167). */
  private record AuthRefresh(String currentAuth, boolean explicitAuth, String chosenAuth, String newAuth) {}

  /**
   * Resolve the refreshed token-endpoint auth method (#9167). Provenance (#9273): only an
   * administrator-explicit basic/post override is preserved across refreshes. A method persisted
   * by an earlier discovery refresh (explicit=false) is re-derived from the current discovery
   * document, so an IdP that drops {@code client_secret_post} adapts to
   * {@code client_secret_basic} instead of failing token exchange with a frozen,
   * discovery-derived value masquerading as explicit.
   */
  private static AuthRefresh resolveRefreshedAuthMethod(
      StoredIdp latest, OidcDiscoveryResolved discovered) {
    String currentAuth =
        latest.tokenEndpointAuthMethod() == null
            ? SsoIdpConfig.TOKEN_AUTH_METHOD_AUTO
            : latest.tokenEndpointAuthMethod();
    boolean explicitAuth =
        latest.tokenEndpointAuthMethodExplicit()
            && !SsoIdpConfig.TOKEN_AUTH_METHOD_AUTO.equals(currentAuth);
    boolean hasSigningKeypair =
        StringUtils.isNotBlank(latest.signingCertificate())
            && StringUtils.isNotBlank(latest.encryptedSigningPrivateKey());
    String chosenAuth =
        supportedDiscoveryAuthMethod(discovered.tokenEndpointAuthMethods(), hasSigningKeypair);
    String newAuth = !explicitAuth && chosenAuth != null ? chosenAuth : currentAuth;
    return new AuthRefresh(currentAuth, explicitAuth, chosenAuth, newAuth);
  }

  /** Discovered endpoint when present, otherwise the currently stored one (#9167). */
  private static String preferDiscovered(String discoveredValue, String latestValue) {
    return discoveredValue != null ? discoveredValue : latestValue;
  }

  /**
   * Apply fetched discovery to the stored provider; caller must hold {@code registryLock}
   * (#9167). Re-reads the registry inside the lock, fails closed when the stored issuer changed
   * during the fetch, persists + audits only on actual changes, and assembles the result.
   */
  private SsoOidcDiscoveryRefreshResult applyOidcDiscovery(
      DiscoveryTarget target, OidcDiscoveryResolved discovered) {
    String key = target.key();
    StrictRegistry snapshot = readRegistryStrict();
    Map<String, StoredIdp> registry = snapshot.providers();
    StoredIdp latest = registry.get(key);
    if (latest == null) {
      return null;
    }
    if (latest.type() != SsoProviderType.OIDC) {
      throw new IllegalArgumentException(
          "OIDC discovery refresh is only available for OIDC providers");
    }
    // The endpoints were validated against the issuer fetched above; if another save changed
    // the stored issuer while the fetch was in flight, applying them would leave a provider
    // whose endpoints are outside the current issuer origin (rejected by login). Fail closed.
    String latestIssuer = StringUtils.trimToNull(latest.issuer());
    if (latestIssuer == null || !issuersMatch(latestIssuer, target.normalizedIssuer())) {
      throw new WebApplicationException(
          "Identity provider issuer changed during the discovery refresh; refresh again",
          Response.Status.CONFLICT);
    }
    String newAuthorization =
        preferDiscovered(discovered.authorizationEndpoint(), latest.authorizationEndpoint());
    String newToken = preferDiscovered(discovered.tokenEndpoint(), latest.tokenEndpoint());
    String newJwks = preferDiscovered(discovered.jwksUri(), latest.jwksUri());
    String newUserInfo =
        preferDiscovered(discovered.userInfoEndpoint(), latest.userInfoEndpoint());
    String newEndSession =
        preferDiscovered(discovered.endSessionEndpoint(), latest.endSessionEndpoint());
    AuthRefresh auth = resolveRefreshedAuthMethod(latest, discovered);

    List<SsoOidcDiscoveryChange> changes = new ArrayList<>();
    addDiscoveryChange(
        changes, "authorizationEndpoint", latest.authorizationEndpoint(), newAuthorization);
    addDiscoveryChange(changes, "tokenEndpoint", latest.tokenEndpoint(), newToken);
    addDiscoveryChange(changes, "jwksUri", latest.jwksUri(), newJwks);
    addDiscoveryChange(changes, "userInfoEndpoint", latest.userInfoEndpoint(), newUserInfo);
    addDiscoveryChange(
        changes, "endSessionEndpoint", latest.endSessionEndpoint(), newEndSession);
    addDiscoveryChange(
        changes, "tokenEndpointAuthMethod", latest.tokenEndpointAuthMethod(), auth.newAuth());

    List<String> messages = discoveryRefreshMessages(target.discoveryUrl(), discovered, auth);

    StoredIdp updated = latest;
    if (!changes.isEmpty()) {
      updated =
          latest.withOidcDiscovery(
              newAuthorization,
              newToken,
              newJwks,
              newUserInfo,
              newEndSession,
              auth.newAuth(),
              auth.explicitAuth());
      registry.put(key, updated);
      writeRegistry(registry, snapshot.version());
      auditSso(
          SsoAuditErrorCodes.CONFIG_UPDATED,
          key,
          "source=oidc-discovery changed=" + changedDiscoveryFields(changes));
      messages.add("Discovery updated " + changes.size() + " field(s).");
    } else {
      messages.add("Discovery returned no endpoint changes.");
    }

    SsoOidcDiscoveryRefreshResult out = new SsoOidcDiscoveryRefreshResult();
    out.setId(key);
    out.setType(SsoProviderType.OIDC);
    out.setIssuer(target.normalizedIssuer());
    out.setChanged(!changes.isEmpty());
    out.setChanges(changes);
    out.setConfig(toWire(key, updated));
    out.setMessages(messages);
    return out;
  }

  /** Fetched-document + auth-method-selection messages for one refresh (#9167). */
  private static List<String> discoveryRefreshMessages(
      String discoveryUrl, OidcDiscoveryResolved discovered, AuthRefresh auth) {
    List<String> messages = new ArrayList<>();
    messages.add(
        "OIDC discovery document fetched from " + SsoLiveIdpProbe.hostLabel(discoveryUrl) + ".");
    if (auth.explicitAuth() && !discovered.tokenEndpointAuthMethods().isEmpty()) {
      messages.add(
          "Explicit token endpoint auth method preserved: " + auth.currentAuth() + ".");
    } else if (!auth.explicitAuth() && auth.chosenAuth() != null) {
      messages.add(
          "Token endpoint auth method selected from discovery: " + auth.chosenAuth() + ".");
    } else if (!auth.explicitAuth()) {
      messages.add(
          "Discovery did not advertise a supported token endpoint auth method; keeping "
              + auth.currentAuth()
              + ".");
    }
    return messages;
  }

  /** Comma-joined changed field names for the audit detail (#9167). */
  private static String changedDiscoveryFields(List<SsoOidcDiscoveryChange> changes) {
    StringBuilder changedFields = new StringBuilder();
    for (SsoOidcDiscoveryChange change : changes) {
      if (changedFields.length() > 0) {
        changedFields.append(',');
      }
      changedFields.append(change.getField());
    }
    return changedFields.toString();
  }

  private OidcDiscoveryResolved fetchOidcDiscovery(
      String discoveryUrl, String normalizedIssuer) {
    String label = SsoLiveIdpProbe.hostLabel(discoveryUrl);
    SsoLiveIdpProbe.FetchOutcome fetched;
    try {
      fetched = liveFetcher.fetch(discoveryUrl, "application/json");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new WebApplicationException(
          "OIDC discovery fetch was interrupted", Response.Status.BAD_GATEWAY);
    } catch (IOException e) {
      throw new WebApplicationException(
          "OIDC discovery fetch failed for " + label, Response.Status.BAD_GATEWAY);
    }
    if (fetched == null || fetched.statusCode() / 100 != 2) {
      throw new WebApplicationException(
          "OIDC discovery fetch failed for " + label, Response.Status.BAD_GATEWAY);
    }
    if (fetched.body() == null || fetched.body().length > SsoLiveIdpProbe.MAX_RESPONSE_BYTES) {
      throw new WebApplicationException(
          "OIDC discovery document from " + label + " exceeded the size limit",
          Response.Status.BAD_GATEWAY);
    }
    JsonNode discovery;
    try {
      discovery = MAPPER.readTree(new String(fetched.body(), StandardCharsets.UTF_8));
    } catch (RuntimeException e) {
      throw new WebApplicationException(
          "OIDC discovery document from " + label + " is not valid JSON",
          Response.Status.BAD_GATEWAY);
    }
    if (discovery == null || !discovery.isObject()) {
      throw new WebApplicationException(
          "OIDC discovery document from " + label + " is not a JSON object",
          Response.Status.BAD_GATEWAY);
    }
    String discoveredIssuer = StringUtils.trimToNull(textOrNull(discovery, "issuer"));
    if (discoveredIssuer == null || !issuersMatch(discoveredIssuer, normalizedIssuer)) {
      throw new WebApplicationException(
          "OIDC discovery issuer does not match the configured issuer at " + label,
          Response.Status.BAD_GATEWAY);
    }
    String authorizationEndpoint =
        discoveredEndpoint(discovery, "authorization_endpoint", normalizedIssuer, true, label);
    String tokenEndpoint =
        discoveredEndpoint(discovery, "token_endpoint", normalizedIssuer, true, label);
    String jwksUri = discoveredEndpoint(discovery, "jwks_uri", normalizedIssuer, true, label);
    String userInfoEndpoint =
        discoveredEndpoint(discovery, "userinfo_endpoint", normalizedIssuer, false, label);
    String endSessionEndpoint =
        discoveredEndpoint(discovery, "end_session_endpoint", normalizedIssuer, false, label);
    return new OidcDiscoveryResolved(
        authorizationEndpoint,
        tokenEndpoint,
        jwksUri,
        userInfoEndpoint,
        endSessionEndpoint,
        parseDiscoveryTokenAuthMethods(discovery, label));
  }

  /**
   * Reads and validates one discovery endpoint property. Required endpoints must be present;
   * optional endpoints may be absent (kept as stored). Any present endpoint must be an allowed
   * https URL on the issuer origin (loopback http for mock IdPs) — unsafe or cross-origin
   * metadata fails the refresh closed.
   */
  private static String discoveredEndpoint(
      JsonNode discovery, String property, String normalizedIssuer, boolean required, String label) {
    String raw = StringUtils.trimToNull(textOrNull(discovery, property));
    if (raw == null) {
      if (required) {
        throw new WebApplicationException(
            "OIDC discovery document at " + label + " is missing " + property,
            Response.Status.BAD_GATEWAY);
      }
      return null;
    }
    if (!isSafeServiceUrl(raw) || !isSameOriginUrl(raw, normalizedIssuer)) {
      throw new WebApplicationException(
          "OIDC discovery returned an endpoint that is not allowed or not on the issuer origin",
          Response.Status.BAD_GATEWAY);
    }
    return raw;
  }

  /** Parses discovery {@code token_endpoint_auth_methods_supported}; malformed metadata fails closed. */
  private static List<String> parseDiscoveryTokenAuthMethods(JsonNode discovery, String label) {
    if (discovery == null || !discovery.has("token_endpoint_auth_methods_supported")) {
      return List.of();
    }
    JsonNode raw = discovery.get("token_endpoint_auth_methods_supported");
    if (raw == null || raw.isNull()) {
      return List.of();
    }
    if (!raw.isArray()) {
      throw new WebApplicationException(
          "OIDC discovery token_endpoint_auth_methods_supported at " + label + " is not an array",
          Response.Status.BAD_GATEWAY);
    }
    List<String> methods = new ArrayList<>();
    for (int i = 0; i < raw.size(); i++) {
      JsonNode entry = raw.get(i);
      if (entry == null || !entry.isString() || StringUtils.isBlank(entry.stringValue())) {
        throw new WebApplicationException(
            "OIDC discovery token_endpoint_auth_methods_supported at "
                + label
                + " contains an invalid entry",
            Response.Status.BAD_GATEWAY);
      }
      methods.add(entry.stringValue().trim().toLowerCase(Locale.ROOT));
    }
    return methods;
  }

  /**
   * Supported token-endpoint auth method advertised by discovery: {@code client_secret_post} when
   * offered, otherwise {@code client_secret_basic}, otherwise {@code private_key_jwt} when the
   * provider carries a complete SP signing keypair (#9361); {@code null} when none usable/absent.
   * A discovery-derived method is persisted with {@code explicit=false} and re-derived on the
   * next refresh, so it never freezes as an administrator override.
   */
  private static String supportedDiscoveryAuthMethod(
      List<String> advertised, boolean hasSigningKeypair) {
    if (advertised == null || advertised.isEmpty()) {
      return null;
    }
    if (advertised.contains(SsoIdpConfig.TOKEN_AUTH_METHOD_CLIENT_SECRET_POST)) {
      return SsoIdpConfig.TOKEN_AUTH_METHOD_CLIENT_SECRET_POST;
    }
    if (advertised.contains(SsoIdpConfig.TOKEN_AUTH_METHOD_CLIENT_SECRET_BASIC)) {
      return SsoIdpConfig.TOKEN_AUTH_METHOD_CLIENT_SECRET_BASIC;
    }
    if (hasSigningKeypair
        && advertised.contains(SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT)) {
      return SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT;
    }
    return null;
  }

  private static void addDiscoveryChange(
      List<SsoOidcDiscoveryChange> changes, String field, String previous, String next) {
    if (!StringUtils.equals(StringUtils.trimToNull(previous), StringUtils.trimToNull(next))) {
      changes.add(new SsoOidcDiscoveryChange(field, previous, next));
    }
  }

  /**
   * Import IdP metadata XML into one stored SAML provider (#9193). XXE-hardened parse; entityID,
   * SSO/SLO URLs, and signing certificates replace the stored SAML values (primary certificate =
   * first imported certificate, the remainder become additional rollover certificates).
   */
  @Override
  public SsoIdpConfig importSamlMetadata(String id, String metadataXml) {
    requireAdmin(ADMIN_REQUIRED_WRITE);
    requireStepUpIfEnrolled();
    String key = normalizeId(id);
    SamlIdpMetadataParser.ParsedMetadata parsed = SamlIdpMetadataParser.parse(metadataXml);
    synchronized (registryLock) {
      return applyParsedMetadata(key, parsed);
    }
  }

  /**
   * Refresh one stored SAML provider from a metadata URL (#9193, Admin), SSRF-safe: the URL is
   * re-validated immediately before fetching (https, http only for loopback, no embedded
   * credentials), redirects are never followed by the shared {@link SsoLiveIdpProbe} fetcher, and
   * connect/read timeouts plus the 256 KiB body cap bound the fetch. The provider is confirmed to
   * exist and be SAML before any network call.
   *
   * <p>Persisted schedule (#9364): a supplied URL is stored as the provider's {@code metadataUrl}
   * on success — and on a recorded fetch failure, so the scheduled refresher can retry it — while
   * a blank URL reuses the already-stored one for one-click refresh. Success stamps {@code
   * metadataLastRefreshedAt} and clears {@code metadataLastRefreshError}; failure keeps the active
   * certificates, records a sanitized {@code metadataLastRefreshError}, audits the failure
   * ({@code SSO-2010}), and rethrows exactly as before (400 unsafe/oversized/parse, 502 fetch).
   */
  @Override
  public SsoIdpConfig refreshSamlMetadata(String id, String metadataUrl) {
    requireAdmin(ADMIN_REQUIRED_WRITE);
    String key = normalizeId(id);
    StoredIdp existing = readRegistry().get(key);
    if (existing == null) {
      throw new WebApplicationException(PROVIDER_NOT_FOUND, Response.Status.NOT_FOUND);
    }
    if (existing.type() != SsoProviderType.SAML) {
      throw new IllegalArgumentException(
          "SAML metadata can only be refreshed for a SAML provider");
    }
    String target = StringUtils.trimToNull(metadataUrl);
    if (target == null) {
      target = StringUtils.trimToNull(existing.metadataUrl());
    }
    if (target == null || !isSafeServiceUrl(target)) {
      throw new IllegalArgumentException(
          "metadataUrl must be an absolute https URL (http only for localhost); embedded"
              + " credentials are rejected");
    }
    // Recent-MFA step-up (#9777): a manual refresh persists fetched metadata/certificates and
    // the retry URL, so gate before any fetch (a blocked call records no failure either). The
    // scheduled refresher ({@code refreshSamlMetadataInBackground}) is server-initiated and
    // stays ungated.
    requireStepUpIfEnrolled();
    FetchAttempt attempt = fetchAndParseMetadata(target);
    if (attempt.parsed() == null) {
      recordMetadataRefreshFailure(
          key, target, attempt.sanitizedError(), "manual", false, null);
      if (attempt.parseFailure() != null) {
        throw attempt.parseFailure();
      }
      if (attempt.tooLarge()) {
        throw new IllegalArgumentException("IdP metadata document is too large");
      }
      throw new WebApplicationException(attempt.sanitizedError(), Response.Status.BAD_GATEWAY);
    }
    synchronized (registryLock) {
      return applyParsedMetadata(
              key,
              attempt.parsed(),
              new MetadataRefreshOutcome(
                  target, Instant.now().toString(), null, "manual", false, null))
          .config();
    }
  }

  /**
   * One SSRF-safe fetch+parse of a pre-validated metadata URL. Never throws for fetch/status/
   * size outcomes: the result carries either the parsed metadata or a sanitized error (host label
   * and HTTP status only — never a response body, credentials, or stack trace), plus the original
   * parse failure when the document itself was rejected so the manual path can rethrow it (#9364).
   */
  private FetchAttempt fetchAndParseMetadata(String target) {
    SsoLiveIdpProbe.FetchOutcome fetched;
    try {
      fetched =
          liveFetcher.fetch(target, "application/samlmetadata+xml, application/xml, */*");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return FetchAttempt.failure("Metadata fetch was interrupted");
    } catch (IOException e) {
      return FetchAttempt.failure(
          "Metadata fetch failed for " + SsoLiveIdpProbe.hostLabel(target));
    }
    if (fetched == null || fetched.statusCode() / 100 != 2) {
      int status = fetched == null ? 0 : fetched.statusCode();
      return FetchAttempt.failure(
          "Metadata fetch failed for "
              + SsoLiveIdpProbe.hostLabel(target)
              + " (HTTP "
              + status
              + ")");
    }
    if (fetched.body() == null) {
      return FetchAttempt.oversized();
    }
    try {
      return FetchAttempt.success(
          SamlIdpMetadataParser.parse(new String(fetched.body(), StandardCharsets.UTF_8)));
    } catch (RuntimeException e) {
      return FetchAttempt.parseFailure(e);
    }
  }

  /** Result of one metadata fetch+parse attempt (#9364). Exactly one outcome is set. */
  private record FetchAttempt(
      SamlIdpMetadataParser.ParsedMetadata parsed,
      String sanitizedError,
      boolean tooLarge,
      RuntimeException parseFailure) {
    static FetchAttempt success(SamlIdpMetadataParser.ParsedMetadata parsed) {
      return new FetchAttempt(parsed, null, false, null);
    }

    static FetchAttempt failure(String sanitizedError) {
      return new FetchAttempt(null, sanitizeMetadataRefreshError(sanitizedError), false, null);
    }

    static FetchAttempt oversized() {
      return new FetchAttempt(null, "IdP metadata document is too large", true, null);
    }

    static FetchAttempt parseFailure(RuntimeException failure) {
      return new FetchAttempt(
          null, "Metadata document could not be parsed", false, failure);
    }
  }

  /**
   * Refresh outcome persisted alongside parsed metadata (#9364): the URL used, the success
   * timestamp, and the trigger for audit detail. {@code requireStoredUrlUnchanged} guards the
   * scheduled path against an administrator repointing the provider mid-fetch, and
   * {@code expectedBeforeFetch} (scheduled path only, {@code null} for manual refresh) is the
   * stored provider captured before the fetch began: when it no longer equals the stored
   * provider under {@code registryLock}, a newer refresh/import/save landed during the fetch
   * and the stale scheduled result must not overwrite it — even when the URL is unchanged
   * (manual certificate rotation with the same URL).
   */
  private record MetadataRefreshOutcome(
      String metadataUrl,
      String lastRefreshedAt,
      String lastRefreshError,
      String trigger,
      boolean requireStoredUrlUnchanged,
      StoredIdp expectedBeforeFetch) {}

  /**
   * Records a sanitized refresh failure on the stored provider (#9364): certs and the last
   * <em>successful</em> timestamp are kept (so the provider stays due and the next tick retries),
   * the URL used is persisted when supplied, and a structured {@code SSO-2010} failure event is
   * emitted. A registry that cannot be strict-read (corrupt/unavailable) must never mask the
   * caller's real error — persistence failures are logged and swallowed here. The scheduled
   * path passes {@code requireStoredUrlUnchanged} plus the pre-fetch {@code expectedBeforeFetch}
   * snapshot so a stale failure cannot overwrite an administrator's mid-fetch repoint or a
   * newer same-URL manual refresh (mirroring the success-path guard in
   * {@code applyParsedMetadata}); skipped failures are neither persisted nor audited.
   */
  private void recordMetadataRefreshFailure(
      String key, String metadataUrl, String sanitizedError, String trigger,
      boolean requireStoredUrlUnchanged, StoredIdp expectedBeforeFetch) {
    String error = sanitizeMetadataRefreshError(sanitizedError);
    boolean record = true;
    try {
      synchronized (registryLock) {
        StrictRegistry snapshot = readRegistryStrict();
        Map<String, StoredIdp> registry = snapshot.providers();
        StoredIdp existing = registry.get(key);
        if (existing != null && existing.type() == SsoProviderType.SAML) {
          if ((requireStoredUrlUnchanged
                  && metadataUrl != null
                  && !metadataUrl.equals(StringUtils.trimToNull(existing.metadataUrl())))
              || (expectedBeforeFetch != null && !expectedBeforeFetch.equals(existing))) {
            log.debug(
                "Scheduled SAML metadata refresh failure for provider {} not recorded: stored provider changed during fetch",
                key);
            record = false;
          } else {
            registry.put(
                key,
                existing.withMetadataRefresh(
                    metadataUrl != null ? metadataUrl : existing.metadataUrl(),
                    existing.metadataRefreshIntervalHours(),
                    existing.metadataLastRefreshedAt(),
                    error));
            writeRegistry(registry, snapshot.version());
          }
        }
      }
    } catch (RuntimeException e) {
      log.warn(
          "Unable to record SAML metadata refresh failure for provider {}: {}", key, e.getMessage());
    }
    if (record) {
      auditSso(
          SsoAuditErrorCodes.METADATA_REFRESH_FAILED, key, "trigger=" + trigger + " error=" + error);
    }
  }

  /**
   * Effective stored metadata refresh interval in hours (#9364): {@code null}/non-positive means
   * manual-only (0). Defense-in-depth for legacy/hand-edited registry entries; save validation
   * is stricter.
   */
  static int effectiveMetadataRefreshIntervalHours(StoredIdp stored) {
    Integer interval = stored == null ? null : stored.metadataRefreshIntervalHours();
    return interval != null && interval > 0 ? interval : 0;
  }

  /**
   * Whether a stored SAML provider is due for a scheduled metadata refresh at {@code now} (#9364):
   * SAML type, positive interval, a persisted SSRF-safe metadata URL (re-validated here so a
   * hand-edited registry cannot widen the fetch surface), and either no successful refresh yet or
   * the interval elapsed since {@code metadataLastRefreshedAt}. Unparseable timestamps read as due
   * (bounded by the hourly tick).
   */
  static boolean isMetadataRefreshDue(StoredIdp stored, Instant now) {
    if (stored == null || stored.type() != SsoProviderType.SAML) {
      return false;
    }
    int intervalHours = effectiveMetadataRefreshIntervalHours(stored);
    if (intervalHours <= 0) {
      return false;
    }
    String url = StringUtils.trimToNull(stored.metadataUrl());
    if (url == null || !isSafeServiceUrl(url)) {
      return false;
    }
    String last = StringUtils.trimToNull(stored.metadataLastRefreshedAt());
    if (last == null) {
      return true;
    }
    Instant lastInstant;
    try {
      lastInstant = Instant.parse(last);
    } catch (RuntimeException e) {
      return true;
    }
    return !now.isBefore(lastInstant.plus(Duration.ofHours(intervalHours)));
  }

  /**
   * One scheduled-refresh tick (#9364): attempts every due SAML provider and returns how many
   * were attempted. Package-visible seam for the scheduler and tests; never throws for a single
   * provider's fetch/parse failure (recorded on that provider instead, certs retained).
   *
   * @param now tick instant (success timestamps are stamped from it)
   * @return number of providers attempted this tick
   */
  int refreshDueSamlMetadataProviders(Instant now) {
    int attempted = 0;
    for (Map.Entry<String, StoredIdp> entry : readRegistry().entrySet()) {
      if (!isMetadataRefreshDue(entry.getValue(), now)) {
        continue;
      }
      attempted++;
      try {
        refreshSamlMetadataInBackground(entry.getKey(), now);
      } catch (RuntimeException e) {
        log.warn(
            "Scheduled SAML metadata refresh failed for provider {} ({}): {}",
            entry.getKey(),
            e.getClass().getSimpleName(),
            e.getMessage());
      }
    }
    return attempted;
  }

  /**
   * Scheduled refresh of one provider (#9364): re-reads and re-checks due-ness, captures the
   * stored provider as the pre-fetch snapshot, fetches outside {@code registryLock}, then
   * applies under the lock only when the stored provider is unchanged since the snapshot (an
   * administrator repoint — or a newer same-URL manual refresh/import — mid-fetch wins).
   * Failures keep the active certificates and are recorded/audited; an interrupted scheduler
   * thread records nothing (shutdown).
   *
   * @return true when fresh metadata was applied, false when skipped or failed (recorded)
   */
  boolean refreshSamlMetadataInBackground(String key, Instant now) {
    StoredIdp stored = readRegistry().get(key);
    if (stored == null || !isMetadataRefreshDue(stored, now)) {
      return false;
    }
    String target = stored.metadataUrl().trim();
    FetchAttempt attempt = fetchAndParseMetadata(target);
    if (attempt.parsed() == null) {
      if (Thread.currentThread().isInterrupted()) {
        log.debug("Scheduled SAML metadata refresh for provider {} interrupted; skipping record", key);
        return false;
      }
      recordMetadataRefreshFailure(
          key, target, attempt.sanitizedError(), "scheduled", true, stored);
      return false;
    }
    synchronized (registryLock) {
      return applyParsedMetadata(
              key,
              attempt.parsed(),
              new MetadataRefreshOutcome(target, now.toString(), null, "scheduled", true, stored))
          .applied();
    }
  }

  /** Replace one SAML provider's metadata-derived fields under the registry lock. Caller holds it. */
  private SsoIdpConfig applyParsedMetadata(String key, SamlIdpMetadataParser.ParsedMetadata parsed) {
    return applyParsedMetadata(key, parsed, null).config();
  }

  /**
   * Outcome of {@link #applyParsedMetadata(String, SamlIdpMetadataParser.ParsedMetadata,
   * MetadataRefreshOutcome)} (#9364): the wire config to return, and whether the fetched metadata
   * was actually applied (false only when the scheduled path's pre-fetch snapshot/URL guard
   * skipped it).
   */
  private record ApplyResult(SsoIdpConfig config, boolean applied) {}

  /**
   * Replace one SAML provider's metadata-derived fields under the registry lock. Caller holds it.
   * A {@code null} outcome is the paste/import path (#9193): existing schedule/result fields are
   * kept and the historical {@code CONFIG_UPDATED} audit stands. A refresh outcome (#9364)
   * persists the URL/success stamp and audits {@code SSO-2009} with its trigger.
   */
  private ApplyResult applyParsedMetadata(
      String key, SamlIdpMetadataParser.ParsedMetadata parsed, MetadataRefreshOutcome outcome) {
    StrictRegistry snapshot = readRegistryStrict();
    Map<String, StoredIdp> registry = snapshot.providers();
    StoredIdp existing = registry.get(key);
    if (existing == null) {
      throw new WebApplicationException(PROVIDER_NOT_FOUND, Response.Status.NOT_FOUND);
    }
    if (existing.type() != SsoProviderType.SAML) {
      throw new IllegalArgumentException("SAML metadata can only be imported into a SAML provider");
    }
    if (outcome != null
        && outcome.expectedBeforeFetch() != null
        && !outcome.expectedBeforeFetch().equals(existing)) {
      log.debug(
          "Scheduled SAML metadata refresh for provider {} skipped: stored provider changed during fetch",
          key);
      return new ApplyResult(toWire(key, existing), false);
    }
    if (outcome != null
        && outcome.requireStoredUrlUnchanged()
        && !outcome.metadataUrl().equals(StringUtils.trimToNull(existing.metadataUrl()))) {
      log.debug(
          "Scheduled SAML metadata refresh for provider {} skipped: stored metadataUrl changed during fetch",
          key);
      return new ApplyResult(toWire(key, existing), false);
    }
    List<String> certificates = parsed.certificates();
    StoredIdp candidate =
        new StoredIdp(
            existing.displayName(),
            existing.type(),
            existing.enabled(),
            existing.policy(),
            existing.breakGlassLocalAdminEnabled(),
            existing.jitProvisioningEnabled(),
            existing.roleSyncMode(),
            existing.issuer(),
            existing.clientId(),
            existing.encryptedClientSecret(),
            existing.authorizationEndpoint(),
            existing.tokenEndpoint(),
            existing.tokenEndpointAuthMethod(),
            existing.tokenEndpointAuthMethodExplicit(),
            existing.jwksUri(),
            existing.userInfoEndpoint(),
            existing.endSessionEndpoint(),
            existing.redirectUri(),
            existing.scopes(),
            existing.usernameClaim(),
            existing.emailClaim(),
            existing.groupsClaim(),
            parsed.entityId(),
            parsed.ssoServiceUrl(),
            parsed.ssoServiceBinding(),
            parsed.sloServiceUrl(),
            parsed.sloServiceBinding(),
            certificates.get(0),
            certificates.size() > 1
                ? List.copyOf(certificates.subList(1, certificates.size()))
                : List.of(),
            existing.signingCertificate(),
            existing.encryptedSigningPrivateKey(),
            existing.encryptionCertificate(),
            existing.encryptedEncryptionPrivateKey(),
            existing.claimRoleMappings(),
            existing.prompt(),
            existing.acrValues(),
            existing.maxAge(),
            existing.requiredAcrValues(),
            existing.stableAttribute(),
            existing.nameIdFormat(),
            existing.forceAuthn(),
            existing.authnContextClassRef(),
            existing.secondarySigningCertificate(),
            existing.encryptedSecondarySigningPrivateKey(),
            existing.secondaryEncryptionCertificate(),
            existing.encryptedSecondaryEncryptionPrivateKey(),
            outcome == null ? existing.metadataUrl() : outcome.metadataUrl(),
            existing.metadataRefreshIntervalHours(),
            outcome == null ? existing.metadataLastRefreshedAt() : outcome.lastRefreshedAt(),
            outcome == null ? existing.metadataLastRefreshError() : outcome.lastRefreshError(),
            existing.allowIdpInitiated(),
            existing.displayOrder());
    registry.put(key, candidate);
    writeRegistry(registry, snapshot.version());
    if (outcome == null) {
      // Structured audit (#9238): certificate count only — never certificate material itself.
      auditSso(
          SsoAuditErrorCodes.CONFIG_UPDATED,
          key,
          "source=saml-metadata certificates=" + certificates.size());
    } else {
      auditSso(
          SsoAuditErrorCodes.METADATA_REFRESH_SUCCEEDED,
          key,
          "trigger="
              + outcome.trigger()
              + " source=saml-metadata-refresh certificates="
              + certificates.size());
    }
    return new ApplyResult(toWire(key, candidate), true);
  }

  /**
   * Decrypt the stored secrets for one provider. Internal use only — the forthcoming OIDC (#8979)
   * and SAML (#8980) login flows call this from sitemanage; secrets must never leave via REST.
   *
   * @param id provider id
   * @return decrypted secrets, or {@link Optional#empty()} when the provider is not stored
   */
  public Optional<SsoSecrets> decryptSecrets(String id) {
    String key = normalizeId(id);
    StoredIdp stored = readRegistry().get(key);
    if (stored == null) {
      return Optional.empty();
    }
    return Optional.of(
        new SsoSecrets(
            decryptSecret(stored.encryptedClientSecret(), "client secret"),
            decryptSecret(stored.encryptedSigningPrivateKey(), "signing private key"),
            decryptSecret(stored.encryptedEncryptionPrivateKey(), "encryption private key"),
            decryptSecret(
                stored.encryptedSecondarySigningPrivateKey(),
                "secondary signing private key"),
            decryptSecret(
                stored.encryptedSecondaryEncryptionPrivateKey(),
                "secondary encryption private key")));
  }

  /** Decrypted secrets for internal login flows. Never serialize. */
  public record SsoSecrets(
      String clientSecret,
      String signingPrivateKey,
      String encryptionPrivateKey,
      String secondarySigningPrivateKey,
      String secondaryEncryptionPrivateKey) {}

  /**
   * Non-admin internal seam for the SAML 2.0 login flow (#8980): one stored provider by id with
   * secrets redacted. Unlike {@link #getConfig(String)} this does not require the Admin role
   * because the SP metadata, login start, and ACS callback run before a signed-in CMS subject
   * exists; it is never exposed over REST. Callers must check the provider type.
   *
   * @param id provider id
   * @return stored provider (secrets redacted), or empty when missing
   * @throws IllegalArgumentException invalid provider id
   */
  public Optional<SsoIdpConfig> findSamlConfigForLogin(String id) {
    String key = normalizeId(id);
    StoredIdp stored = readRegistry().get(key);
    return stored == null ? Optional.empty() : Optional.of(toWire(key, stored));
  }

  /** Trim + validate a provider id. Blank or unsafe ids are 400 (fail closed). */
  static String normalizeId(String id) {
    String trimmed = id == null ? "" : id.trim();
    if (trimmed.isEmpty() || !SAFE_ID.matcher(trimmed).matches()) {
      throw new IllegalArgumentException(INVALID_ID);
    }
    return trimmed;
  }

  /**
   * Per-type required-field validation for a save candidate. Effective secrets are already merged
   * (new plaintext encrypted, or stored ciphertext kept), so presence means "a secret is stored".
   */
  static void validateForSave(StoredIdp candidate) {
    List<String> problems = collectProblems(candidate);
    if (!problems.isEmpty()) {
      throw new IllegalArgumentException(problems.get(0));
    }
  }

  /** All configuration problems for a stored/candidate provider; empty means test-valid. */
  static List<String> collectProblems(StoredIdp stored) {
    List<String> problems = new ArrayList<>();
    if (stored.type() == SsoProviderType.OIDC) {
      collectOidcProblems(stored, problems);
    } else if (stored.type() == SsoProviderType.SAML) {
      collectSamlProblems(stored, problems);
    }
    collectUrlProblems(stored, problems);
    collectMappingProblems(stored, problems);
    return problems;
  }

  private static void collectOidcProblems(StoredIdp stored, List<String> problems) {
    if (StringUtils.isBlank(stored.issuer())) {
      problems.add("OIDC issuer is required");
    }
    if (StringUtils.isBlank(stored.clientId())) {
      problems.add("OIDC clientId is required");
    }
    boolean privateKeyJwt =
        SsoIdpConfig.TOKEN_AUTH_METHOD_PRIVATE_KEY_JWT.equals(stored.tokenEndpointAuthMethod());
    // SP signing pair (#9361): all-or-nothing for OIDC exactly as for SAML — half a pair can
    // neither sign a private_key_jwt assertion nor publish a verifiable public key.
    boolean hasCert = StringUtils.isNotBlank(stored.signingCertificate());
    boolean hasKey = StringUtils.isNotBlank(stored.encryptedSigningPrivateKey());
    if (hasCert != hasKey) {
      problems.add("OIDC signingCertificate and signingPrivateKey must be supplied together");
    }
    // Staged secondary signing pair (#9659): optional for OIDC, but all-or-nothing like the
    // primary pair — a staged certificate without its key cannot be promoted at rollover, and
    // a key without its certificate cannot be published for IdP registration.
    boolean hasSecondarySigningCert = StringUtils.isNotBlank(stored.secondarySigningCertificate());
    boolean hasSecondarySigningKey =
        StringUtils.isNotBlank(stored.encryptedSecondarySigningPrivateKey());
    if (hasSecondarySigningCert != hasSecondarySigningKey) {
      problems.add(
          "OIDC secondarySigningCertificate and secondarySigningPrivateKey must be supplied"
              + " together");
    }
    // The shared secret is waived when asymmetric auth is certain: explicit private_key_jwt,
    // or `auto` with a complete signing pair (discovery may select private_key_jwt, #9361;
    // if discovery instead resolves a secret method, sign-in fails closed at exchange).
    boolean auto =
        stored.tokenEndpointAuthMethod() == null
            || SsoIdpConfig.TOKEN_AUTH_METHOD_AUTO.equals(stored.tokenEndpointAuthMethod());
    boolean secretWaived = privateKeyJwt || (auto && hasCert && hasKey);
    if (!secretWaived && StringUtils.isBlank(stored.encryptedClientSecret())) {
      problems.add("OIDC clientSecret is required");
    }
    if (privateKeyJwt && !(hasCert && hasKey)) {
      problems.add(
          "OIDC private_key_jwt requires a signingCertificate and signingPrivateKey");
    }
  }

  private static void collectSamlProblems(StoredIdp stored, List<String> problems) {
    if (StringUtils.isBlank(stored.entityId())) {
      problems.add("SAML entityId (IdP entityID) is required");
    }
    if (StringUtils.isBlank(stored.ssoServiceUrl())) {
      problems.add("SAML ssoServiceUrl (IdP SingleSignOnService) is required");
    }
    // A binding without its endpoint URL is treated as absent, not a problem (#9219 round 3):
    // a blank SSO URL is already reported above, and a blank SLO URL means local-only logout
    // at runtime. Save drops such bindings in samlCandidate; this keeps testConfig tolerant
    // of legacy stored entries that still carry a stale binding.
    if (stored.effectiveIdpCertificates().isEmpty()) {
      problems.add("SAML idpCertificate is required");
    }
    // A stored NameID format outside the consumable set (#9354 round 2) — e.g. a legacy entry
    // saved before the allowlist narrowed, or a hand-edited registry — cannot complete
    // sign-in, so testConfig flags it instead of reporting the provider complete. Save rejects
    // such values earlier in cleanNameIdFormat; this covers already-stored entries. Transient
    // (#9416) is supported only with a usable stable attribute: without one its ephemeral
    // per-login NameIDs cannot identify a returning user.
    // A stored stable account-selection attribute that names an email attribute (#9422) is
    // never usable: email attributes never select a CMS user. Save rejects it earlier in
    // cleanStableAttribute; this covers legacy/hand-edited registry entries.
    String stableAttribute = StringUtils.trimToNull(stored.stableAttribute());
    if (stableAttribute != null && isEmailAttributeName(stableAttribute)) {
      problems.add(
          "SAML stableAttribute must not be an email attribute: email attributes never select"
              + " a CMS user");
    }
    String storedNameIdFormat = StringUtils.trimToNull(stored.nameIdFormat());
    boolean transientFormat =
        SsoIdpConfig.NAMEID_FORMAT_TRANSIENT.equals(storedNameIdFormat);
    boolean supportedNameIdFormat =
        storedNameIdFormat != null
            && (NAMEID_FORMATS.contains(storedNameIdFormat)
                || (transientFormat && isUsableStableAttribute(stableAttribute)));
    if (storedNameIdFormat != null && !supportedNameIdFormat) {
      if (transientFormat) {
        problems.add(
            "SAML nameIdFormat transient requires a stableAttribute that is not an email"
                + " attribute: transient NameIDs are ephemeral per login and cannot identify"
                + " a returning CMS user (the NameID is used as the username/account-link"
                + " key); configure stableAttribute, or use unspecified, persistent,"
                + " emailAddress, kerberos, X509SubjectName, or WindowsDomainQualifiedName");
      } else {
        problems.add(
            "SAML nameIdFormat is not a supported format the assertion parser can consume"
                + " (unspecified, persistent, transient with stableAttribute, emailAddress,"
                + " kerberos, X509SubjectName, WindowsDomainQualifiedName)");
      }
    }
    // A stored metadata refresh interval outside 0-720 (#9364) — a legacy/hand-edited registry
    // entry — can never run as configured, so testConfig flags it. Save rejects it earlier in
    // cleanMetadataRefreshIntervalHours; an unsafe stored metadataUrl is flagged by
    // collectUrlProblems below (SAML URL list).
    Integer metadataInterval = stored.metadataRefreshIntervalHours();
    if (metadataInterval != null
        && (metadataInterval < 0 || metadataInterval > MAX_METADATA_REFRESH_INTERVAL_HOURS)) {
      problems.add(
          "SAML metadataRefreshIntervalHours must be between 0 and "
              + MAX_METADATA_REFRESH_INTERVAL_HOURS
              + " (0 = manual refresh only)");
    }
    boolean hasCert = StringUtils.isNotBlank(stored.signingCertificate());
    boolean hasKey = StringUtils.isNotBlank(stored.encryptedSigningPrivateKey());
    if (hasCert != hasKey) {
      problems.add("SAML signingCertificate and signingPrivateKey must be supplied together");
    }
    // The SP encryption pair (#9272) is optional but likewise all-or-nothing: without both
    // halves the IdP cannot encrypt to this SP and encrypted assertions cannot be decrypted.
    boolean hasEncryptionCert = StringUtils.isNotBlank(stored.encryptionCertificate());
    boolean hasEncryptionKey = StringUtils.isNotBlank(stored.encryptedEncryptionPrivateKey());
    if (hasEncryptionCert != hasEncryptionKey) {
      problems.add(
          "SAML encryptionCertificate and encryptionPrivateKey must be supplied together");
    }
    // Staged secondary pairs (#9317) are optional but likewise all-or-nothing.
    boolean hasSecondarySigningCert = StringUtils.isNotBlank(stored.secondarySigningCertificate());
    boolean hasSecondarySigningKey =
        StringUtils.isNotBlank(stored.encryptedSecondarySigningPrivateKey());
    if (hasSecondarySigningCert != hasSecondarySigningKey) {
      problems.add(
          "SAML secondarySigningCertificate and secondarySigningPrivateKey must be supplied"
              + " together");
    }
    boolean hasSecondaryEncryptionCert =
        StringUtils.isNotBlank(stored.secondaryEncryptionCertificate());
    boolean hasSecondaryEncryptionKey =
        StringUtils.isNotBlank(stored.encryptedSecondaryEncryptionPrivateKey());
    if (hasSecondaryEncryptionCert != hasSecondaryEncryptionKey) {
      problems.add(
          "SAML secondaryEncryptionCertificate and secondaryEncryptionPrivateKey must be"
              + " supplied together");
    }
  }

  private static void collectUrlProblems(StoredIdp stored, List<String> problems) {
    // URL shape for the URL fields of the selected protocol only (already validated on
    // save; re-checked for test). A stale invalid URL stored for the other protocol must
    // not flag an otherwise valid provider (Erlang P2, #8978).
    // (ArrayList, not List.of: optional fields may be null.)
    List<String> urls = new ArrayList<>();
    if (stored.type() == SsoProviderType.OIDC) {
      urls.add(stored.issuer());
      urls.add(stored.authorizationEndpoint());
      urls.add(stored.tokenEndpoint());
      urls.add(stored.jwksUri());
      urls.add(stored.userInfoEndpoint());
      urls.add(stored.endSessionEndpoint());
      urls.add(stored.redirectUri());
    } else if (stored.type() == SsoProviderType.SAML) {
      urls.add(stored.ssoServiceUrl());
      urls.add(stored.sloServiceUrl());
      // The persisted metadata URL is server-fetched (#9364), so it must pass the same SSRF
      // rule every time it is read back (a hand-edited registry cannot widen the surface).
      urls.add(stored.metadataUrl());
    } else {
      // Unknown type (e.g. a hand-seeded registry entry): fall back to every URL field.
      urls.add(stored.issuer());
      urls.add(stored.authorizationEndpoint());
      urls.add(stored.tokenEndpoint());
      urls.add(stored.jwksUri());
      urls.add(stored.userInfoEndpoint());
      urls.add(stored.endSessionEndpoint());
      urls.add(stored.redirectUri());
      urls.add(stored.ssoServiceUrl());
      urls.add(stored.sloServiceUrl());
    }
    for (String url : urls) {
      if (StringUtils.isNotBlank(url) && !isSafeServiceUrl(url)) {
        problems.add("Invalid service URL: " + urlLabel(url));
        break;
      }
    }
  }

  private static void collectMappingProblems(StoredIdp stored, List<String> problems) {
    for (ClaimRoleMapping m : stored.claimRoleMappings()) {
      if (StringUtils.isBlank(m.getSourceClaim()) || StringUtils.isBlank(m.getRoleName())) {
        problems.add("Every claim role mapping needs a sourceClaim and a roleName");
        break;
      }
    }
  }

  private static String urlLabel(String url) {
    // Never echo credentials: strip any userinfo before labelling.
    int at = url.indexOf('@');
    int scheme = url.indexOf("://");
    if (at > scheme && scheme >= 0) {
      return url.substring(0, scheme + 3) + "***" + url.substring(at);
    }
    return url.length() > 80 ? url.substring(0, 80) + "..." : url;
  }

  /**
   * Service URLs must be absolute https URLs — except plain http to a loopback host (local mock
   * IdPs in dev/QA). Userinfo (embedded credentials) is rejected.
   */
  static boolean isSafeServiceUrl(String value) {
    if (value == null || value.isBlank() || value.length() > MAX_URL_LENGTH) {
      return false;
    }
    try {
      URI uri = new URI(value.trim());
      if (uri.getUserInfo() != null || uri.getHost() == null) {
        return false;
      }
      String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
      if ("https".equals(scheme)) {
        return true;
      }
      if ("http".equals(scheme)) {
        // URI.getHost() may retain IPv6 brackets ("[::1]"); normalize before comparing.
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        if (host.startsWith("[") && host.endsWith("]")) {
          host = host.substring(1, host.length() - 1);
        }
        return host.equals("localhost") || host.equals("127.0.0.1") || host.equals("::1");
      }
      return false;
    } catch (URISyntaxException e) {
      return false;
    }
  }

  private static String cleanUrl(String value, String field) {
    String cleaned = cleanText(value, field, MAX_URL_LENGTH, null);
    if (cleaned != null && !isSafeServiceUrl(cleaned)) {
      throw new IllegalArgumentException(
          field + " must be an absolute https URL (http is allowed only for localhost)");
    }
    return cleaned;
  }

  /**
   * Normalizes the persisted SAML metadata URL on save (#9364): blank means {@code null} (no
   * scheduled/manual-reuse URL); otherwise the same SSRF-safe rule as every service URL,
   * additionally naming embedded credentials because this URL is fetched by the server.
   */
  private static String cleanMetadataUrl(String value) {
    String cleaned = cleanText(value, "metadataUrl", MAX_URL_LENGTH, null);
    if (cleaned != null && !isSafeServiceUrl(cleaned)) {
      throw new IllegalArgumentException(
          "metadataUrl must be an absolute https URL (http is allowed only for localhost);"
              + " embedded credentials are rejected");
    }
    return cleaned;
  }

  /**
   * Normalizes the SAML metadata refresh interval on save (#9364): 0 = manual refresh only,
   * otherwise 1–{@link #MAX_METADATA_REFRESH_INTERVAL_HOURS} hours; anything else is a 400.
   * Absent ({@code null}) never reaches here — the caller keeps the stored interval.
   */
  private static Integer cleanMetadataRefreshIntervalHours(Integer value) {
    if (value < 0 || value > MAX_METADATA_REFRESH_INTERVAL_HOURS) {
      throw new IllegalArgumentException(
          "metadataRefreshIntervalHours must be between 0 and "
              + MAX_METADATA_REFRESH_INTERVAL_HOURS
              + " (0 = manual refresh only)");
    }
    return value;
  }

  /**
   * Sanitizes a metadata-refresh error for persistence and audit (#9364): control characters are
   * collapsed to single spaces and the result is capped at {@link
   * #MAX_METADATA_REFRESH_ERROR_LENGTH}. Callers pass only internally generated messages (host
   * labels / HTTP status / fixed strings) — never exception text, response bodies, or URLs with
   * userinfo — so neither stack traces nor secrets can reach the stored field or audit detail.
   */
  static String sanitizeMetadataRefreshError(String raw) {
    if (raw == null || raw.isBlank()) {
      return "Metadata refresh failed";
    }
    StringBuilder out = new StringBuilder(Math.min(raw.length(), MAX_METADATA_REFRESH_ERROR_LENGTH + 1));
    boolean lastWasSpace = false;
    for (int i = 0; i < raw.length(); i++) {
      char c = raw.charAt(i);
      if (Character.isISOControl(c) || Character.isWhitespace(c)) {
        if (!lastWasSpace) {
          out.append(' ');
          lastWasSpace = true;
        }
      } else {
        out.append(c);
        lastWasSpace = false;
      }
      if (out.length() >= MAX_METADATA_REFRESH_ERROR_LENGTH) {
        break;
      }
    }
    String cleaned = out.toString().trim();
    if (cleaned.length() > MAX_METADATA_REFRESH_ERROR_LENGTH) {
      cleaned = cleaned.substring(0, MAX_METADATA_REFRESH_ERROR_LENGTH).trim();
    }
    return cleaned.isEmpty() ? "Metadata refresh failed" : cleaned;
  }

  /**
   * Normalizes the OIDC token-endpoint auth-method override on save (#9056): blank means {@code
   * auto}; values are trimmed/lowercased and must be one of {@code auto}, {@code
   * client_secret_basic}, {@code client_secret_post}, or {@code private_key_jwt} (anything else
   * is a 400 on save).
   */
  private static String cleanTokenEndpointAuthMethod(String value) {
    if (value == null || value.isBlank()) {
      return SsoIdpConfig.TOKEN_AUTH_METHOD_AUTO;
    }
    String normalized = value.trim().toLowerCase(Locale.ROOT);
    if (!TOKEN_AUTH_METHODS.contains(normalized)) {
      throw new IllegalArgumentException(
          "tokenEndpointAuthMethod must be one of auto, client_secret_basic, client_secret_post,"
              + " private_key_jwt");
    }
    return normalized;
  }

  /**
   * Reads the stored token-endpoint auth-method override (#9056). Missing or unrecognized values
   * fall back to {@code auto}, mirroring the tolerant {@link #parseEnum} registry-read pattern;
   * save-time validation is strict.
   */
  private static String tokenEndpointAuthMethodOrAuto(JsonNode node) {
    String raw = textOrNull(node, "tokenEndpointAuthMethod");
    if (raw == null) {
      return SsoIdpConfig.TOKEN_AUTH_METHOD_AUTO;
    }
    String normalized = raw.trim().toLowerCase(Locale.ROOT);
    return TOKEN_AUTH_METHODS.contains(normalized)
        ? normalized
        : SsoIdpConfig.TOKEN_AUTH_METHOD_AUTO;
  }

  /**
   * Whether a save-time {@code tokenEndpointAuthMethod} value is an administrator-explicit
   * override (non-{@code auto}). Evaluated after {@link #cleanTokenEndpointAuthMethod} in the
   * candidate constructor, so invalid values have already been rejected there.
   */
  private static boolean isExplicitTokenEndpointAuthMethod(String value) {
    return value != null
        && !value.isBlank()
        && !SsoIdpConfig.TOKEN_AUTH_METHOD_AUTO.equals(value.trim().toLowerCase(Locale.ROOT));
  }

  /**
   * Save-time provenance of the token-endpoint auth method (#9332). The wire DTO carries the
   * stored provenance so an ordinary Admin UI round-trip of a discovery-derived value keeps
   * {@code explicit=false} instead of freezing it as an administrator override. A client that
   * omits the field keeps the legacy value-derived rule. An {@code auto} method is never
   * explicit: Automatic carries no override to preserve.
   */
  private static boolean resolveTokenEndpointAuthMethodExplicit(
      Boolean supplied, String cleanedTokenEndpointAuthMethod) {
    boolean explicit =
        supplied != null ? supplied : isExplicitTokenEndpointAuthMethod(cleanedTokenEndpointAuthMethod);
    return explicit && !SsoIdpConfig.TOKEN_AUTH_METHOD_AUTO.equals(cleanedTokenEndpointAuthMethod);
  }

  /**
   * Stored provenance of the token-endpoint auth method (#9273): {@code true} only when an
   * administrator explicitly saved {@code client_secret_basic}/{@code client_secret_post}.
   * Registries written before provenance was recorded have no field; a non-{@code auto} value
   * there predates discovery persistence and is treated as explicit, while {@code auto} is not.
   */
  private static boolean tokenEndpointAuthMethodExplicit(
      JsonNode node, String tokenEndpointAuthMethod) {
    if (node != null && node.has("tokenEndpointAuthMethodExplicit")) {
      JsonNode raw = node.get("tokenEndpointAuthMethodExplicit");
      if (raw != null && raw.isBoolean()) {
        return raw.booleanValue();
      }
    }
    return tokenEndpointAuthMethod != null
        && !SsoIdpConfig.TOKEN_AUTH_METHOD_AUTO.equals(tokenEndpointAuthMethod);
  }

  private static final String SAML_BINDING_POST_URN =
      "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST";
  private static final String SAML_BINDING_REDIRECT_URN =
      "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect";

  /**
   * Normalizes a SAML endpoint binding on save to its short form ({@code post}/{@code redirect});
   * the full SAML binding URNs are accepted from API clients. Blank keeps {@code null} (legacy
   * entries default to Redirect at sign-in/out); anything else is a 400.
   */
  private static String cleanSamlBinding(String value, String field) {
    String normalized = normalizeSamlBinding(value);
    if (normalized == null && StringUtils.isNotBlank(value)) {
      throw new IllegalArgumentException(field + " must be 'post' or 'redirect'");
    }
    return normalized;
  }

  /**
   * Tolerant registry-read normalization for stored SAML bindings: short forms and full binding
   * URNs map to {@code post}/{@code redirect}; missing or unrecognized values read as {@code null}
   * (Redirect default), mirroring {@link #tokenEndpointAuthMethodOrAuto}.
   */
  private static String normalizeSamlBinding(String value) {
    if (value == null || value.isBlank()) {
      return null;
    }
    String normalized = value.trim().toLowerCase(Locale.ROOT);
    if (SsoIdpConfig.SAML_BINDING_POST.equals(normalized)
        || SAML_BINDING_POST_URN.equalsIgnoreCase(value.trim())) {
      return SsoIdpConfig.SAML_BINDING_POST;
    }
    if (SsoIdpConfig.SAML_BINDING_REDIRECT.equals(normalized)
        || SAML_BINDING_REDIRECT_URN.equalsIgnoreCase(value.trim())) {
      return SsoIdpConfig.SAML_BINDING_REDIRECT;
    }
    return null;
  }

  /**
   * Normalizes the SAML stable account-selection attribute on save (#9422): blank means
   * {@code null} (historical NameID mapping); otherwise the trimmed attribute name must be a
   * single token (no whitespace/control characters) of bounded length and must not name an
   * email attribute — email attributes never select a CMS user.
   */
  private static String cleanStableAttribute(String value) {
    String cleaned = cleanClaimName(value, "stableAttribute");
    if (cleaned == null) {
      return null;
    }
    if (isEmailAttributeName(cleaned)) {
      throw new IllegalArgumentException(
          "stableAttribute must not be an email attribute: email attributes never select a"
              + " CMS user");
    }
    return cleaned;
  }

  /**
   * Whether the (effective, post-save) stable attribute can select an account for a transient
   * NameID provider (#9416): present and not an email attribute. The login path additionally
   * requires exactly one usable asserted value and fails closed otherwise (#9422).
   */
  private static boolean isUsableStableAttribute(String stableAttribute) {
    String trimmed = StringUtils.trimToNull(stableAttribute);
    return trimmed != null && !isEmailAttributeName(trimmed);
  }

  /**
   * Normalizes the requested SAML NameID format on save (#9317): blank means {@code null}
   * (the historical unspecified default at runtime); otherwise the trimmed value must be one
   * of the consumable {@link #NAMEID_FORMATS} or the save is a 400. The one remaining
   * standard-but-unconsumable format ({@code encrypted}) is rejected here rather than saved
   * into a guaranteed-failing sign-in configuration; the extended formats (kerberos,
   * X509SubjectName, WindowsDomainQualifiedName) are accepted since #9952. {@code transient}
   * (#9354 round 3, re-enabled by #9416) is accepted only when the effective post-save {@code
   * stableAttribute} is usable: its ephemeral per-login identifiers cannot identify a
   * returning user because sign-in otherwise uses the NameID itself as the CMS username/link
   * key, but with a stable attribute configured account selection resolves that attribute
   * before any NameID mapping (#9422), so the NameID is never a user name or link key.
   * {@code persistent} is accepted: its opaque values are preserved (bounded) through
   * account-link resolution at sign-in and the effective CMS user name is validated
   * separately (#9354 round 4).
   */
  private static String cleanNameIdFormat(String value, String effectiveStableAttribute) {
    String cleaned = cleanText(value, "nameIdFormat", MAX_TEXT_LENGTH, null);
    if (cleaned == null) {
      return null;
    }
    if (SsoIdpConfig.NAMEID_FORMAT_TRANSIENT.equals(cleaned)) {
      if (!isUsableStableAttribute(effectiveStableAttribute)) {
        throw new IllegalArgumentException(
            "nameIdFormat transient requires a stableAttribute: transient NameIDs are"
                + " ephemeral per login and cannot identify a returning CMS user (the NameID"
                + " is used as the username/account-link key); configure stableAttribute so"
                + " account selection uses the stable authenticated attribute, or use"
                + " unspecified, persistent, emailAddress, kerberos, X509SubjectName, or"
                + " WindowsDomainQualifiedName");
      }
      return cleaned;
    }
    if (!NAMEID_FORMATS.contains(cleaned)) {
      throw new IllegalArgumentException(
          "nameIdFormat must be one of the supported SAML nameid-format URNs (unspecified,"
              + " persistent, transient with stableAttribute, emailAddress, kerberos,"
              + " X509SubjectName, WindowsDomainQualifiedName; blank uses unspecified)");
    }
    return cleaned;
  }

  /**
   * Normalizes the required SAML AuthnContext class reference on save (#9317): blank means
   * {@code null} (no required context); otherwise the trimmed value must be a single
   * URI-like token (scheme plus {@code :}, no whitespace, control, or XML-breaking
   * characters) — enterprise IdPs use custom class-ref URIs, so no allowlist applies beyond
   * shape.
   */
  private static String cleanAuthnContextClassRef(String value) {
    String cleaned = cleanText(value, "authnContextClassRef", MAX_TEXT_LENGTH, null);
    if (cleaned == null) {
      return null;
    }
    int colon = cleaned.indexOf(':');
    if (colon < 1) {
      throw new IllegalArgumentException(
          "authnContextClassRef must be a URI (for example"
              + " urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport)");
    }
    for (int i = 0; i < cleaned.length(); i++) {
      char c = cleaned.charAt(i);
      if (Character.isWhitespace(c)
          || Character.isISOControl(c)
          || c == '<'
          || c == '>'
          || c == '&'
          || c == '"'
          || c == '\'') {
        throw new IllegalArgumentException(
            "authnContextClassRef must be a single URI without spaces or markup characters");
      }
    }
    return cleaned;
  }

  private static String cleanText(String value, String field, int maxLength, String fallback) {
    if (value == null || value.isBlank()) {
      return fallback;
    }
    String trimmed = value.trim();
    if (trimmed.length() > maxLength) {
      throw new IllegalArgumentException(field + " exceeds maximum length " + maxLength);
    }
    return trimmed;
  }

  /**
   * Normalizes a configurable claim-name override (#9241): blank means the historical default
   * ({@code null} here); otherwise the trimmed name is kept. Claim names are single tokens —
   * embedded whitespace or control characters are a 400, as is an over-long name.
   */
  private static String cleanClaimName(String value, String field) {
    String cleaned = cleanText(value, field, MAX_CLAIM_NAME_LENGTH, null);
    if (cleaned == null) {
      return null;
    }
    for (int i = 0; i < cleaned.length(); i++) {
      char c = cleaned.charAt(i);
      if (Character.isWhitespace(c) || Character.isISOControl(c)) {
        throw new IllegalArgumentException(field + " must be a single claim name without spaces");
      }
    }
    return cleaned;
  }

  /**
   * Normalizes the OIDC {@code prompt} control on save (#9318): blank means unset; otherwise the
   * space-separated tokens are lowercased, deduplicated in order, and must each be one of {@code
   * none}, {@code login}, {@code consent}, {@code select_account} — {@code none} cannot be
   * combined with other values (OIDC Core). Anything else is a 400.
   */
  private static String cleanPrompt(String value) {
    String cleaned = cleanText(value, "prompt", MAX_PROMPT_LENGTH, null);
    if (cleaned == null) {
      return null;
    }
    List<String> tokens = new ArrayList<>();
    for (String raw : cleaned.split("\\s+")) {
      String token = raw.toLowerCase(Locale.ROOT);
      if (!PROMPT_VALUES.contains(token)) {
        throw new IllegalArgumentException(
            "prompt must be a space-separated combination of none, login, consent,"
                + " select_account");
      }
      if (!tokens.contains(token)) {
        tokens.add(token);
      }
    }
    if (tokens.contains("none") && tokens.size() > 1) {
      throw new IllegalArgumentException("prompt value none cannot be combined with other values");
    }
    return String.join(" ", tokens);
  }

  /**
   * Normalizes an OIDC acr-value list on save (#9318) — requested {@code acrValues} or enforced
   * {@code requiredAcrValues}: trimmed, blank-dropped, deduplicated in order, at most {@value
   * #MAX_ACR_VALUES} single-token entries of at most {@value #MAX_ACR_VALUE_LENGTH} characters.
   */
  private static List<String> cleanAcrValues(List<String> values, String field) {
    List<String> out = new ArrayList<>();
    if (values != null) {
      for (String value : values) {
        if (value == null || value.isBlank()) {
          continue;
        }
        String entry = value.trim();
        if (entry.length() > MAX_ACR_VALUE_LENGTH
            || entry.chars().anyMatch(c -> Character.isWhitespace(c) || Character.isISOControl(c))) {
          // Never echo the raw entry: it may carry control characters (log/response hygiene).
          throw new IllegalArgumentException(
              field + " entries must be single tokens of at most " + MAX_ACR_VALUE_LENGTH
                  + " characters");
        }
        if (!out.contains(entry)) {
          out.add(entry);
        }
      }
    }
    if (out.size() > MAX_ACR_VALUES) {
      throw new IllegalArgumentException(field + " exceeds maximum of " + MAX_ACR_VALUES + " entries");
    }
    return out;
  }

  /**
   * Normalizes the {@code displayOrder} control on save (#9567): any 32-bit integer is a valid
   * order (negative values simply sort before positive ones); {@code null} means unordered and
   * sorts after every ordered provider. The wire type is already {@link Integer}, so the only
   * normalization is the pass-through — kept as a named seam mirroring {@link #cleanMaxAge}.
   */
  private static Integer cleanDisplayOrder(Integer value) {
    return value;
  }

  /** Normalizes the OIDC {@code maxAge} control on save (#9318): {@code null} or 0..{@value #MAX_MAX_AGE_SECONDS} seconds. */
  private static Integer cleanMaxAge(Integer value) {
    if (value == null) {
      return null;
    }
    if (value < 0 || value > MAX_MAX_AGE_SECONDS) {
      throw new IllegalArgumentException(
          "maxAge must be a whole number of seconds between 0 and " + MAX_MAX_AGE_SECONDS);
    }
    return value;
  }

  private static List<String> cleanScopes(List<String> scopes) {
    List<String> out = new ArrayList<>();
    if (scopes != null) {
      for (String s : scopes) {
        if (s == null || s.isBlank()) {
          continue;
        }
        String scope = s.trim();
        if (scope.length() > 128 || scope.chars().anyMatch(Character::isWhitespace)) {
          throw new IllegalArgumentException("Invalid OIDC scope: " + scope);
        }
        if (!out.contains(scope)) {
          out.add(scope);
        }
      }
    }
    return out;
  }

  /**
   * Cleans additional IdP signing certificates (#9193): trimmed, blank-dropped, length-capped,
   * deduplicated, at most {@value #MAX_IDP_CERTIFICATES}. Entries are public certificates (never
   * secrets); parseability is enforced at verification/metadata-import time, matching the lenient
   * save-time posture of the primary {@code idpCertificate}.
   */
  private static List<String> cleanIdpCertificates(List<SsoIdpCertificate> certificates) {
    List<String> out = new ArrayList<>();
    if (certificates == null) {
      return out;
    }
    java.util.LinkedHashSet<String> seen = new java.util.LinkedHashSet<>();
    for (SsoIdpCertificate entry : certificates) {
      if (entry == null) {
        continue;
      }
      String cleaned =
          cleanText(entry.getCertificate(), "idpCertificates.certificate", MAX_CERT_LENGTH, null);
      if (cleaned != null && seen.add(cleaned)) {
        out.add(cleaned);
      }
    }
    if (out.size() > MAX_IDP_CERTIFICATES) {
      throw new IllegalArgumentException(
          "idpCertificates exceeds maximum of " + MAX_IDP_CERTIFICATES + " entries");
    }
    return out;
  }

  private static List<ClaimRoleMapping> cleanMappings(List<ClaimRoleMapping> mappings) {
    List<ClaimRoleMapping> out = new ArrayList<>();
    if (mappings == null) {
      return out;
    }
    if (mappings.size() > MAX_MAPPINGS) {
      throw new IllegalArgumentException(
          "claimRoleMappings exceeds maximum of " + MAX_MAPPINGS + " entries");
    }
    Set<String> seen = new HashSet<>();
    for (ClaimRoleMapping m : mappings) {
      if (m == null) {
        throw new IllegalArgumentException("claimRoleMappings must not contain null entries");
      }
      String claim = cleanText(m.getSourceClaim(), "sourceClaim", MAX_TEXT_LENGTH, null);
      String role = cleanText(m.getRoleName(), "roleName", MAX_TEXT_LENGTH, null);
      if (claim == null || role == null) {
        throw new IllegalArgumentException(
            "Every claim role mapping needs a sourceClaim and a roleName");
      }
      String externalValue =
          cleanText(m.getExternalValue(), "externalValue", MAX_TEXT_LENGTH, null);
      String dedupeKey = claim + "\n" + (externalValue == null ? "" : externalValue);
      if (!seen.add(dedupeKey)) {
        throw new IllegalArgumentException(
            "Duplicate claim role mapping for claim: " + claim);
      }
      out.add(new ClaimRoleMapping(claim, externalValue, role));
    }
    return out;
  }

  /**
   * Secrets are opaque credentials: a nonblank value is preserved exactly (significant leading/
   * trailing whitespace included, Codex round-3 P2 #8978); only all-whitespace counts as blank
   * (keep-stored semantics on update).
   */
  private static String blankToNull(String value) {
    if (value == null || value.isBlank()) {
      return null;
    }
    if (value.length() > MAX_SECRET_LENGTH) {
      throw new IllegalArgumentException(
          "Secret exceeds maximum length " + MAX_SECRET_LENGTH);
    }
    return value;
  }

  private String encryptSecret(String plaintext, String label) {
    try {
      String encrypted = cipher.encrypt(plaintext);
      if (StringUtils.isBlank(encrypted)) {
        throw new IllegalStateException("Encryption produced no output for " + label);
      }
      return encrypted;
    } catch (RuntimeException e) {
      // Fail closed: never persist plaintext when encryption is unavailable.
      log.error("Failed to encrypt SSO {}: {}", label, e.getMessage());
      throw new WebApplicationException(
          "Unable to encrypt SSO secret; configuration was not saved",
          Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  private String decryptSecret(String ciphertext, String label) {
    if (StringUtils.isBlank(ciphertext)) {
      return null;
    }
    try {
      return cipher.decrypt(ciphertext);
    } catch (RuntimeException e) {
      log.error("Failed to decrypt SSO {}: {}", label, e.getMessage());
      throw new IllegalStateException("Unable to decrypt stored SSO secret", e);
    }
  }

  private SsoIdpConfig toWire(String id, StoredIdp stored) {
    SsoIdpConfig out = new SsoIdpConfig();
    out.setId(id);
    out.setDisplayName(stored.displayName());
    out.setType(stored.type());
    out.setEnabled(stored.enabled());
    out.setPolicy(stored.policy());
    out.setBreakGlassLocalAdminEnabled(stored.breakGlassLocalAdminEnabled());
    out.setJitProvisioningEnabled(stored.jitProvisioningEnabled());
    out.setRoleSyncMode(stored.roleSyncMode());
    out.setIssuer(stored.issuer());
    out.setClientId(stored.clientId());
    out.setClientSecret(null);
    out.setClientSecretConfigured(StringUtils.isNotBlank(stored.encryptedClientSecret()));
    out.setAuthorizationEndpoint(stored.authorizationEndpoint());
    out.setTokenEndpoint(stored.tokenEndpoint());
    out.setTokenEndpointAuthMethod(stored.tokenEndpointAuthMethod());
    // Provenance is exposed on the wire (#9332) so an unrelated Admin UI save round-trips a
    // discovery-derived value as explicit=false instead of freezing it as an override.
    out.setTokenEndpointAuthMethodExplicit(
        stored.tokenEndpointAuthMethod() == null ? null : stored.tokenEndpointAuthMethodExplicit());
    out.setJwksUri(stored.jwksUri());
    out.setUserInfoEndpoint(stored.userInfoEndpoint());
    out.setEndSessionEndpoint(stored.endSessionEndpoint());
    out.setRedirectUri(stored.redirectUri());
    out.setScopes(new ArrayList<>(stored.scopes()));
    out.setUsernameClaim(stored.usernameClaim());
    out.setEmailClaim(stored.emailClaim());
    out.setGroupsClaim(stored.groupsClaim());
    out.setPrompt(stored.prompt());
    out.setAcrValues(new ArrayList<>(stored.acrValues()));
    out.setMaxAge(stored.maxAge());
    out.setRequiredAcrValues(new ArrayList<>(stored.requiredAcrValues()));
    out.setEntityId(stored.entityId());
    out.setSsoServiceUrl(stored.ssoServiceUrl());
    out.setSsoServiceBinding(stored.ssoServiceBinding());
    out.setSloServiceUrl(stored.sloServiceUrl());
    out.setSloServiceBinding(stored.sloServiceBinding());
    out.setIdpCertificate(stored.idpCertificate());
    out.setIdpCertificates(toWireCertificates(stored.idpCertificates()));
    out.setSigningCertificate(stored.signingCertificate());
    out.setSigningPrivateKey(null);
    out.setSigningPrivateKeyConfigured(StringUtils.isNotBlank(stored.encryptedSigningPrivateKey()));
    out.setClearSigningKeypair(null);
    out.setEncryptionCertificate(stored.encryptionCertificate());
    out.setEncryptionPrivateKey(null);
    out.setEncryptionPrivateKeyConfigured(
        StringUtils.isNotBlank(stored.encryptedEncryptionPrivateKey()));
    out.setClearEncryptionKeypair(null);
    out.setClaimRoleMappings(new ArrayList<>(stored.claimRoleMappings()));
    out.setStableAttribute(stored.stableAttribute());
    out.setNameIdFormat(stored.nameIdFormat());
    out.setForceAuthn(stored.forceAuthn());
    out.setAuthnContextClassRef(stored.authnContextClassRef());
    out.setSecondarySigningCertificate(stored.secondarySigningCertificate());
    out.setSecondarySigningPrivateKey(null);
    out.setSecondarySigningPrivateKeyConfigured(
        StringUtils.isNotBlank(stored.encryptedSecondarySigningPrivateKey()));
    out.setClearSecondarySigningKeypair(null);
    out.setSecondaryEncryptionCertificate(stored.secondaryEncryptionCertificate());
    out.setSecondaryEncryptionPrivateKey(null);
    out.setSecondaryEncryptionPrivateKeyConfigured(
        StringUtils.isNotBlank(stored.encryptedSecondaryEncryptionPrivateKey()));
    out.setClearSecondaryEncryptionKeypair(null);
    // SAML metadata refresh schedule (#9364): the interval reads back as its effective value
    // (0 = manual only) so an unrelated Admin save round-trips it instead of dropping it to
    // "keep stored" by omission; OIDC carries none of the four fields.
    out.setMetadataUrl(stored.metadataUrl());
    out.setMetadataRefreshIntervalHours(
        stored.type() == SsoProviderType.SAML
            ? effectiveMetadataRefreshIntervalHours(stored)
            : null);
    out.setMetadataLastRefreshedAt(stored.metadataLastRefreshedAt());
    out.setMetadataLastRefreshError(stored.metadataLastRefreshError());
    // IdP-initiated opt-in (#9363): always carried on read (false for OIDC and legacy
    // entries without the persisted flag) so an Admin save round-trips the stored value.
    out.setAllowIdpInitiated(stored.allowIdpInitiated());
    // Display order (#9567): carried on read (null for legacy entries) so an Admin save
    // round-trips the stored value instead of silently clearing the ordering.
    out.setDisplayOrder(stored.displayOrder());
    return out;
  }

  /** Wire certificates with server-derived expiry (#9193); unparseable values carry no expiry. */
  private static List<SsoIdpCertificate> toWireCertificates(List<String> certificates) {
    List<SsoIdpCertificate> out = new ArrayList<>();
    if (certificates != null) {
      for (String certificate : certificates) {
        out.add(new SsoIdpCertificate(certificate, certNotAfterOrNull(certificate)));
      }
    }
    return out;
  }

  private static String certNotAfterOrNull(String certificate) {
    try {
      return SamlSpSigner.parseX509Certificate(certificate)
          .getNotAfter()
          .toInstant()
          .toString();
    } catch (RuntimeException e) {
      return null;
    }
  }

  /** Registry read. Corrupt or unreadable files read as empty (logged, fail closed). */
  Map<String, StoredIdp> readRegistry() {
    IPSSsoIdpConfigStore db = dbStore();
    if (db != null) {
      try {
        return parseProviderRows(db.loadSnapshot().providers());
      } catch (RuntimeException e) {
        log.error("SSO IdP registry unreadable, treating as empty", e);
        return new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
      }
    }
    Path file = registryFileOrWarn();
    if (file == null || !Files.isRegularFile(file)) {
      return new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    }
    try {
      return parseRegistryText(Files.readString(file, StandardCharsets.UTF_8));
    } catch (IOException | RuntimeException e) {
      log.error("SSO IdP registry unreadable, treating as empty", e);
      return new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    }
  }

  /**
   * Registry read for mutations. Unlike {@link #readRegistry()}, an existing-but-unreadable or
   * malformed file is a hard failure (500): overwriting it from an empty snapshot would silently
   * destroy every previously configured provider and secret (Codex round-4 P2, #8978). An absent
   * file is still an empty registry.
   */
  /** Strict registry snapshot plus the database version it was read at (#9798). */
  private record StrictRegistry(Map<String, StoredIdp> providers, long version) {}

  StrictRegistry readRegistryStrict() {
    IPSSsoIdpConfigStore db = dbStore();
    if (db != null) {
      try {
        if (!db.isLegacyImportRecorded() && legacyRegistryFileExists()) {
          throw new IllegalStateException(
              "Legacy SSO IdP configuration registry has not been imported");
        }
        PSSsoIdpConfigSnapshot snapshot = db.loadSnapshot();
        return new StrictRegistry(
            parseProviderRowsStrict(snapshot.providers()), snapshot.version());
      } catch (RuntimeException e) {
        log.error("SSO IdP registry unreadable; refusing mutation", e);
        throw new WebApplicationException(
            "SSO identity provider registry is unreadable; refusing to overwrite it",
            Response.Status.INTERNAL_SERVER_ERROR);
      }
    }
    Path file = registryFile.get();
    if (file == null) {
      throw new WebApplicationException(
          "SSO identity provider registry location unavailable",
          Response.Status.INTERNAL_SERVER_ERROR);
    }
    if (!Files.isRegularFile(file)) {
      return new StrictRegistry(new TreeMap<>(String.CASE_INSENSITIVE_ORDER), 0L);
    }
    try {
      return new StrictRegistry(
          parseRegistryTextStrict(Files.readString(file, StandardCharsets.UTF_8)), 0L);
    } catch (IOException | RuntimeException e) {
      log.error("SSO IdP registry unreadable; refusing mutation", e);
      throw new WebApplicationException(
          "SSO identity provider registry is unreadable; refusing to overwrite it",
          Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * Parse database provider rows (provider id → serialized provider node). Malformed rows are
   * skipped (logged) for the read-only seam.
   */
  static Map<String, StoredIdp> parseProviderRows(Map<String, String> rows) {
    Map<String, StoredIdp> out = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    if (rows == null) {
      return out;
    }
    for (Map.Entry<String, String> row : rows.entrySet()) {
      try {
        JsonNode node = MAPPER.readTree(row.getValue());
        parseStoredEntry(row.getKey(), node).ifPresent(e -> out.put(e.getKey(), e.getValue()));
      } catch (RuntimeException e) {
        log.warn("Skipping unreadable SSO provider entry in database: {}", row.getKey(), e);
      }
    }
    return out;
  }

  /** Strict database row parse for mutations: any unreadable/unsafe row refuses the write. */
  static Map<String, StoredIdp> parseProviderRowsStrict(Map<String, String> rows) {
    Map<String, StoredIdp> out = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    if (rows == null) {
      return out;
    }
    for (Map.Entry<String, String> row : rows.entrySet()) {
      JsonNode node = MAPPER.readTree(row.getValue());
      Optional<Map.Entry<String, StoredIdp>> parsed = parseStoredEntry(row.getKey(), node);
      if (parsed.isEmpty()) {
        throw new IllegalStateException("SSO IdP database row is unusable: " + row.getKey());
      }
      out.put(parsed.get().getKey(), parsed.get().getValue());
    }
    return out;
  }

  /**
   * Parse the legacy {@code rxconfig/SsoIdp/idp-configs.json} document into canonical provider
   * JSON rows for the one-time database import (#9798). Malformed or unsafe entries are skipped
   * (logged), mirroring the file registry's tolerance.
   */
  static Map<String, String> parseLegacyProviderJsonRows(String text) {
    Map<String, String> out = new java.util.LinkedHashMap<>();
    if (text == null || text.isBlank()) {
      return out;
    }
    JsonNode providers = MAPPER.readTree(text).get("providers");
    if (providers == null || !providers.isObject()) {
      throw new IllegalStateException("SSO IdP registry has no providers object");
    }
    providers.properties().forEach(
        entry -> {
          String candidate = entry.getKey() == null ? "" : entry.getKey().trim();
          if (!SAFE_ID.matcher(candidate).matches()) {
            log.warn("Skipping unsafe SSO provider id in legacy registry: {}", entry.getKey());
            return;
          }
          parseStoredEntry(candidate, entry.getValue())
              .ifPresent(
                  parsed -> {
                    try {
                      out.put(parsed.getKey(), providerNodeJson(parsed.getValue()));
                    } catch (RuntimeException e) {
                      throw new IllegalStateException(
                          "Unable to serialize legacy SSO identity provider", e);
                    }
                  });
        });
    return out;
  }

  static Map<String, StoredIdp> parseRegistryTextStrict(String text) {
    Map<String, StoredIdp> out = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    if (text == null || text.isBlank()) {
      return out;
    }
    JsonNode providers = MAPPER.readTree(text).get("providers");
    if (providers == null || !providers.isObject()) {
      throw new IllegalStateException("SSO IdP registry has no providers object");
    }
    providers.properties().forEach(e -> parseStoredEntry(e.getKey(), e.getValue()).ifPresent(
        entry -> out.put(entry.getKey(), entry.getValue())));
    return out;
  }

  private Path registryFileOrWarn() {
    try {
      return registryFile.get();
    } catch (RuntimeException e) {
      log.error("SSO IdP registry location unavailable", e);
      return null;
    }
  }

  /** Parse registry JSON text; unknown/unsafe entries are skipped, never thrown. */
  static Map<String, StoredIdp> parseRegistryText(String text) {
    Map<String, StoredIdp> out = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    if (text == null || text.isBlank()) {
      return out;
    }
    try {
      JsonNode providers = MAPPER.readTree(text).get("providers");
      if (providers == null || !providers.isObject()) {
        return out;
      }
      providers.properties().forEach(e -> parseStoredEntry(e.getKey(), e.getValue()).ifPresent(
          entry -> out.put(entry.getKey(), entry.getValue())));
    } catch (RuntimeException e) {
      log.error("SSO IdP registry unreadable, treating as empty", e);
      return new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    }
    return out;
  }

  /** Parse one registry entry; empty when the id is unsafe or the node is unusable. */
  static Optional<Map.Entry<String, StoredIdp>> parseStoredEntry(String id, JsonNode node) {
    String candidate = id == null ? "" : id.trim();
    if (!SAFE_ID.matcher(candidate).matches()) {
      log.warn("Skipping unsafe SSO provider id in registry: {}", id);
      return Optional.empty();
    }
    try {
      return Optional.of(Map.entry(candidate, storedFromNode(candidate, node)));
    } catch (RuntimeException ex) {
      log.warn("Skipping unreadable SSO provider entry in registry: {}", id, ex);
      return Optional.empty();
    }
  }

  private static StoredIdp storedFromNode(String id, JsonNode node) {
    SsoProviderType type = parseEnum(node, "type", SsoProviderType.class, SsoProviderType.OIDC);
    List<ClaimRoleMapping> mappings = new ArrayList<>();
    JsonNode rawMappings = node == null ? null : node.get("claimRoleMappings");
    if (rawMappings != null && rawMappings.isArray()) {
      for (JsonNode m : rawMappings) {
        mappings.add(
            new ClaimRoleMapping(
                textOrNull(m, "sourceClaim"), textOrNull(m, "externalValue"), textOrNull(m, "roleName")));
      }
    }
    return new StoredIdp(
        firstNonBlank(textOrNull(node, "displayName"), id),
        type,
        booleanOrFalse(node, "enabled"),
        parseEnum(node, "policy", SsoLoginPolicy.class, SsoLoginPolicy.HYBRID),
        booleanOrTrue(node, "breakGlassLocalAdminEnabled"),
        booleanOrFalse(node, "jitProvisioningEnabled"),
        parseEnum(node, "roleSyncMode", SsoRoleSyncMode.class, SsoRoleSyncMode.ADDITIVE),
        textOrNull(node, "issuer"),
        textOrNull(node, "clientId"),
        textOrNull(node, "encryptedClientSecret"),
        textOrNull(node, "authorizationEndpoint"),
        textOrNull(node, "tokenEndpoint"),
        type == SsoProviderType.OIDC ? tokenEndpointAuthMethodOrAuto(node) : null,
        type == SsoProviderType.OIDC
            ? tokenEndpointAuthMethodExplicit(node, tokenEndpointAuthMethodOrAuto(node))
            : false,
        textOrNull(node, "jwksUri"),
        textOrNull(node, "userInfoEndpoint"),
        textOrNull(node, "endSessionEndpoint"),
        textOrNull(node, "redirectUri"),
        stringListOrEmpty(node, "scopes"),
        textOrNull(node, "usernameClaim"),
        textOrNull(node, "emailClaim"),
        textOrNull(node, "groupsClaim"),
        textOrNull(node, "entityId"),
        textOrNull(node, "ssoServiceUrl"),
        normalizeSamlBinding(textOrNull(node, "ssoServiceBinding")),
        textOrNull(node, "sloServiceUrl"),
        normalizeSamlBinding(textOrNull(node, "sloServiceBinding")),
        textOrNull(node, "idpCertificate"),
        stringListOrEmpty(node, "idpCertificates"),
        textOrNull(node, "signingCertificate"),
        textOrNull(node, "encryptedSigningPrivateKey"),
        textOrNull(node, "encryptionCertificate"),
        textOrNull(node, "encryptedEncryptionPrivateKey"),
        mappings,
        // OIDC policy controls (#9318): absent in pre-#9318 registries reads as unconfigured.
        type == SsoProviderType.OIDC ? textOrNull(node, "prompt") : null,
        type == SsoProviderType.OIDC ? stringListOrEmpty(node, "acrValues") : List.of(),
        type == SsoProviderType.OIDC ? intOrNull(node, "maxAge") : null,
        type == SsoProviderType.OIDC ? stringListOrEmpty(node, "requiredAcrValues") : List.of(),
        // SAML account selection, protocol options, and staged pairs (#9422/#9317): absent on
        // legacy entries reads as the historical defaults (NameID mapping, unspecified format,
        // no ForceAuthn, no required context).
        textOrNull(node, "stableAttribute"),
        textOrNull(node, "nameIdFormat"),
        booleanOrFalse(node, "forceAuthn"),
        textOrNull(node, "authnContextClassRef"),
        textOrNull(node, "secondarySigningCertificate"),
        textOrNull(node, "encryptedSecondarySigningPrivateKey"),
        textOrNull(node, "secondaryEncryptionCertificate"),
        textOrNull(node, "encryptedSecondaryEncryptionPrivateKey"),
        // SAML metadata refresh schedule (#9364): absent on legacy entries reads as
        // manual-only (no URL, no interval, no result) — the historical behavior.
        type == SsoProviderType.SAML ? textOrNull(node, "metadataUrl") : null,
        type == SsoProviderType.SAML ? intOrNull(node, "metadataRefreshIntervalHours") : null,
        type == SsoProviderType.SAML ? textOrNull(node, "metadataLastRefreshedAt") : null,
        type == SsoProviderType.SAML ? textOrNull(node, "metadataLastRefreshError") : null,
        // IdP-initiated opt-in (#9363): absent on legacy entries reads as false (fail-closed).
        type == SsoProviderType.SAML && booleanOrFalse(node, "allowIdpInitiated"),
        // Display order (#9567): both protocols; absent on legacy entries reads as null
        // (unordered — the historical id-sorted order).
        intOrNull(node, "displayOrder"));
  }

  /** Tolerant registry read for the optional OIDC {@code maxAge} (#9318); absent/non-numeric is null. */
  private static Integer intOrNull(JsonNode node, String field) {
    if (node == null || !node.has(field)) {
      return null;
    }
    JsonNode value = node.get(field);
    if (value != null && value.isNumber() && value.canConvertToInt()) {
      return value.intValue();
    }
    return null;
  }

  private static String textOrNull(JsonNode node, String field) {
    if (node == null || !node.has(field) || !node.get(field).isString()) {
      return null;
    }
    String value = node.get(field).stringValue();
    return value == null || value.isBlank() ? null : value;
  }

  private static String firstNonBlank(String value, String fallback) {
    return value != null && !value.isBlank() ? value : fallback;
  }

  private static boolean booleanOrFalse(JsonNode node, String field) {
    return node != null && node.has(field) && node.get(field).isBoolean() && node.get(field).booleanValue();
  }

  private static boolean booleanOrTrue(JsonNode node, String field) {
    if (node == null || !node.has(field) || !node.get(field).isBoolean()) {
      return true;
    }
    return node.get(field).booleanValue();
  }

  private static <E extends Enum<E>> E parseEnum(JsonNode node, String field, Class<E> type, E fallback) {
    String raw = textOrNull(node, field);
    if (raw == null) {
      return fallback;
    }
    try {
      return Enum.valueOf(type, raw.trim().toUpperCase(Locale.ROOT));
    } catch (IllegalArgumentException e) {
      return fallback;
    }
  }

  private static List<String> stringListOrEmpty(JsonNode node, String field) {
    List<String> out = new ArrayList<>();
    JsonNode raw = node == null ? null : node.get(field);
    if (raw != null && raw.isArray()) {
      for (JsonNode item : raw) {
        if (item.isString() && !item.stringValue().isBlank()) {
          out.add(item.stringValue().trim());
        }
      }
    }
    return out;
  }

  /**
   * Registry write: database-backed when the shared store is available (#9798), otherwise the
   * atomic JSON file (temp file + move). Parent dirs are created on first file write.
   */
  void writeRegistry(Map<String, StoredIdp> registry, long expectedVersion) {
    IPSSsoIdpConfigStore db = dbStore();
    if (db != null) {
      writeRegistryToDatabase(db, registry, expectedVersion);
      return;
    }
    Path file = registryFile.get();
    if (file == null) {
      throw new IllegalStateException("SSO IdP registry location unavailable");
    }
    try {
      Path parent = file.toAbsolutePath().normalize().getParent();
      if (parent != null) {
        Files.createDirectories(parent);
      }
      ObjectNode root = MAPPER.createObjectNode();
      ObjectNode providers = root.putObject("providers");
      for (Map.Entry<String, StoredIdp> e : registry.entrySet()) {
        putStoredIdp(providers, e.getKey(), e.getValue());
      }
      writeRegistryAtomically(file, parent, root);
    } catch (IOException e) {
      throw new IllegalStateException("Unable to persist SSO identity providers", e);
    }
  }

  /**
   * Persist the full provider map as per-provider database rows (#9798): only added/changed
   * providers are written and rows absent from {@code registry} are deleted. Diffing means a
   * concurrent edit of a different provider on another node is never clobbered by this node's
   * snapshot.
   */
  private static void writeRegistryToDatabase(
      IPSSsoIdpConfigStore db, Map<String, StoredIdp> registry, long expectedVersion) {
    Map<String, String> next = new java.util.LinkedHashMap<>();
    for (Map.Entry<String, StoredIdp> e : registry.entrySet()) {
      next.put(e.getKey(), providerNodeJson(e.getValue()));
    }
    boolean replaced;
    try {
      replaced = db.replaceProvidersIfVersion(expectedVersion, next);
    } catch (RuntimeException e) {
      throw new IllegalStateException("Unable to persist SSO identity providers", e);
    }
    if (!replaced) {
      throw new WebApplicationException(
          "SSO identity provider registry was modified concurrently; reload and retry",
          Response.Status.CONFLICT);
    }
  }

  /** Serialize one provider node alone (the database row payload) (#9798). */
  static String providerNodeJson(StoredIdp s) {
    ObjectNode node = MAPPER.createObjectNode();
    putStoredIdpFields(node, s);
    try {
      return MAPPER.writeValueAsString(node);
    } catch (RuntimeException e) {
      throw new IllegalStateException("Unable to serialize SSO identity provider", e);
    }
  }

  /**
   * Serialize one stored provider into the registry document (#9167; formerly inline in {@link
   * #writeRegistry}, cognitive 22). Field insertion order is the on-disk contract and is
   * unchanged; conditional fields keep their former presence rules.
   */
  private static void putStoredIdp(ObjectNode providers, String key, StoredIdp s) {
    putStoredIdpFields(providers.putObject(key), s);
  }

  private static void putStoredIdpFields(ObjectNode node, StoredIdp s) {
    putText(node, "displayName", s.displayName());
    node.put("type", s.type().name());
    node.put("enabled", s.enabled());
    node.put("policy", s.policy().name());
    node.put("breakGlassLocalAdminEnabled", s.breakGlassLocalAdminEnabled());
    node.put("jitProvisioningEnabled", s.jitProvisioningEnabled());
    node.put("roleSyncMode", s.roleSyncMode().name());
    putText(node, "issuer", s.issuer());
    putText(node, "clientId", s.clientId());
    putText(node, "encryptedClientSecret", s.encryptedClientSecret());
    putText(node, "authorizationEndpoint", s.authorizationEndpoint());
    putText(node, "tokenEndpoint", s.tokenEndpoint());
    putText(node, "tokenEndpointAuthMethod", s.tokenEndpointAuthMethod());
    if (s.tokenEndpointAuthMethod() != null) {
      node.put("tokenEndpointAuthMethodExplicit", s.tokenEndpointAuthMethodExplicit());
    }
    putText(node, "jwksUri", s.jwksUri());
    putText(node, "userInfoEndpoint", s.userInfoEndpoint());
    putText(node, "endSessionEndpoint", s.endSessionEndpoint());
    putText(node, "redirectUri", s.redirectUri());
    for (String scope : s.scopes()) {
      node.withArrayProperty("scopes").add(scope);
    }
    putText(node, "usernameClaim", s.usernameClaim());
    putText(node, "emailClaim", s.emailClaim());
    putText(node, "groupsClaim", s.groupsClaim());
    putText(node, "prompt", s.prompt());
    for (String acrValue : s.acrValues()) {
      node.withArrayProperty("acrValues").add(acrValue);
    }
    if (s.maxAge() != null) {
      node.put("maxAge", s.maxAge().intValue());
    }
    for (String requiredAcrValue : s.requiredAcrValues()) {
      node.withArrayProperty("requiredAcrValues").add(requiredAcrValue);
    }
    putText(node, "entityId", s.entityId());
    putText(node, "ssoServiceUrl", s.ssoServiceUrl());
    putText(node, "ssoServiceBinding", s.ssoServiceBinding());
    putText(node, "sloServiceUrl", s.sloServiceUrl());
    putText(node, "sloServiceBinding", s.sloServiceBinding());
    putText(node, "idpCertificate", s.idpCertificate());
    for (String certificate : s.idpCertificates()) {
      node.withArrayProperty("idpCertificates").add(certificate);
    }
    putText(node, "signingCertificate", s.signingCertificate());
    putText(node, "encryptedSigningPrivateKey", s.encryptedSigningPrivateKey());
    putText(node, "encryptionCertificate", s.encryptionCertificate());
    putText(node, "encryptedEncryptionPrivateKey", s.encryptedEncryptionPrivateKey());
    putText(node, "stableAttribute", s.stableAttribute());
    putText(node, "nameIdFormat", s.nameIdFormat());
    if (s.forceAuthn()) {
      node.put("forceAuthn", true);
    }
    putText(node, "authnContextClassRef", s.authnContextClassRef());
    putText(node, "secondarySigningCertificate", s.secondarySigningCertificate());
    putText(
        node,
        "encryptedSecondarySigningPrivateKey",
        s.encryptedSecondarySigningPrivateKey());
    putText(node, "secondaryEncryptionCertificate", s.secondaryEncryptionCertificate());
    putText(
        node,
        "encryptedSecondaryEncryptionPrivateKey",
        s.encryptedSecondaryEncryptionPrivateKey());
    putText(node, "metadataUrl", s.metadataUrl());
    if (s.metadataRefreshIntervalHours() != null) {
      node.put("metadataRefreshIntervalHours", s.metadataRefreshIntervalHours().intValue());
    }
    putText(node, "metadataLastRefreshedAt", s.metadataLastRefreshedAt());
    putText(node, "metadataLastRefreshError", s.metadataLastRefreshError());
    if (s.allowIdpInitiated()) {
      node.put("allowIdpInitiated", true);
    }
    // Display order (#9567): persisted only when configured, so legacy registry documents
    // (and providers never ordered) stay byte-identical to their pre-#9567 shape.
    if (s.displayOrder() != null) {
      node.put("displayOrder", s.displayOrder().intValue());
    }
    for (ClaimRoleMapping m : s.claimRoleMappings()) {
      ObjectNode mapping = node.withArrayProperty("claimRoleMappings").addObject();
      putText(mapping, "sourceClaim", m.getSourceClaim());
      putText(mapping, "externalValue", m.getExternalValue());
      putText(mapping, "roleName", m.getRoleName());
    }
  }

  /**
   * Atomically replace the registry file with {@code root} (#9167): temp file in the target
   * directory (system temp when no parent), UTF-8 write, atomic move with plain-move fallback,
   * temp cleanup in {@code finally} — exactly the former inline sequence.
   */
  private static void writeRegistryAtomically(Path file, Path parent, ObjectNode root)
      throws IOException {
    Path tmp =
        Files.createTempFile(
            parent != null ? parent : Path.of(System.getProperty("java.io.tmpdir")),
            "idp-configs",
            ".tmp");
    try {
      Files.writeString(
          tmp, MAPPER.writeValueAsString(root), StandardCharsets.UTF_8,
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
  }

  private static void putText(ObjectNode node, String field, String value) {
    if (value != null && !value.isBlank()) {
      node.put(field, value);
    }
  }

  static Path defaultRegistryFile() {
    Path base = rxDirFromServer();
    if (base == null) {
      return null;
    }
    return base.resolve("rxconfig").resolve(REGISTRY_DIR_NAME).resolve(REGISTRY_FILE_NAME);
  }

  static Path rxDirFromServer() {
    try {
      File rx = PSServer.getRxDir();
      return rx == null ? null : rx.toPath();
    } catch (RuntimeException e) {
      log.debug("Unable to resolve Rx dir for SSO IdP registry: {}", e.getMessage());
      return null;
    }
  }

  /**
   * Recent-MFA step-up for high-risk IdP mutations (#9707): when the acting admin has an enrolled
   * MFA factor, {@link IPSMfaService#requireStepUpIfEnrolled} throws {@code
   * PSStepUpRequiredException} (mapped to HTTP 428 by the REST resource) until the admin
   * re-verifies in this session; unenrolled admins pass through. A missing MFA service (isolated
   * unit contexts) skips the check, matching {@code AuthProfileAdaptor}.
   */
  private void requireStepUpIfEnrolled() {
    if (mfaService == null) {
      return;
    }
    mfaService.requireStepUpIfEnrolled(resolveActor(), sessionSupplier.get());
  }

  private void requireAdmin(String message) {
    boolean allowed;
    try {
      allowed = adminChecker.getAsBoolean();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.error("Admin check failed unexpectedly", e);
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
    if (!allowed) {
      throw new WebApplicationException(message, Response.Status.FORBIDDEN);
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

  /** Current CMS user name for audit attribution; {@code "unknown"} when unavailable (#9238). */
  private String resolveActor() {
    if (userService == null) {
      return "unknown";
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      if (current != null && StringUtils.isNotBlank(current.getName())) {
        return current.getName().trim();
      }
    } catch (Exception e) {
      log.debug("Unable to resolve current user for SSO audit: {}", e.getMessage());
    }
    return "unknown";
  }

  /**
   * Emits a structured SSO audit event (#9238). Failures are swallowed (debug-logged) so an audit
   * sink problem never fails the configuration mutation itself — the same posture as {@code
   * AuthReadinessAdaptor} mail-test audit.
   */
  private void auditSso(SsoAuditErrorCodes code, String target, String detail) {
    try {
      PSSystemAuditLogger.ssoEvent(code, resolveActor(), target, detail);
    } catch (RuntimeException e) {
      log.debug("SSO audit emission skipped for {}: {}", code, e.getMessage());
    }
  }

  /** Stored registry entry. Secret fields hold ciphertext only. */
  record StoredIdp(
      String displayName,
      SsoProviderType type,
      boolean enabled,
      SsoLoginPolicy policy,
      boolean breakGlassLocalAdminEnabled,
      boolean jitProvisioningEnabled,
      SsoRoleSyncMode roleSyncMode,
      String issuer,
      String clientId,
      String encryptedClientSecret,
      String authorizationEndpoint,
      String tokenEndpoint,
      String tokenEndpointAuthMethod,
      boolean tokenEndpointAuthMethodExplicit,
      String jwksUri,
      String userInfoEndpoint,
      String endSessionEndpoint,
      String redirectUri,
      List<String> scopes,
      String usernameClaim,
      String emailClaim,
      String groupsClaim,
      String entityId,
      String ssoServiceUrl,
      String ssoServiceBinding,
      String sloServiceUrl,
      String sloServiceBinding,
      String idpCertificate,
      List<String> idpCertificates,
      String signingCertificate,
      String encryptedSigningPrivateKey,
      String encryptionCertificate,
      String encryptedEncryptionPrivateKey,
      List<ClaimRoleMapping> claimRoleMappings,
      String prompt,
      List<String> acrValues,
      Integer maxAge,
      List<String> requiredAcrValues,
      String stableAttribute,
      String nameIdFormat,
      boolean forceAuthn,
      String authnContextClassRef,
      String secondarySigningCertificate,
      String encryptedSecondarySigningPrivateKey,
      String secondaryEncryptionCertificate,
      String encryptedSecondaryEncryptionPrivateKey,
      String metadataUrl,
      Integer metadataRefreshIntervalHours,
      String metadataLastRefreshedAt,
      String metadataLastRefreshError,
      boolean allowIdpInitiated,
      // Display order (#9567) is appended last so every pre-existing positional construction
      // site only gains one trailing argument; null means unordered (sorts last, by id).
      Integer displayOrder) {
    StoredIdp(String displayName, SsoProviderType type, boolean enabled, SsoLoginPolicy policy,
        boolean breakGlassLocalAdminEnabled, boolean jitProvisioningEnabled, SsoRoleSyncMode roleSyncMode, String issuer, String clientId, String encryptedClientSecret,
        String authorizationEndpoint, String tokenEndpoint, String tokenEndpointAuthMethod, boolean tokenEndpointAuthMethodExplicit, String jwksUri, String userInfoEndpoint,
        String endSessionEndpoint, String redirectUri, List<String> scopes, String usernameClaim,
        String emailClaim, String groupsClaim, String entityId,
        String ssoServiceUrl, String ssoServiceBinding, String sloServiceUrl, String sloServiceBinding,
        String idpCertificate, List<String> idpCertificates, String signingCertificate,
        String encryptedSigningPrivateKey, String encryptionCertificate,
        String encryptedEncryptionPrivateKey, List<ClaimRoleMapping> claimRoleMappings,
        String prompt, List<String> acrValues, Integer maxAge, List<String> requiredAcrValues,
        String stableAttribute, String nameIdFormat, boolean forceAuthn,
        String authnContextClassRef,
        String secondarySigningCertificate, String encryptedSecondarySigningPrivateKey,
        String secondaryEncryptionCertificate, String encryptedSecondaryEncryptionPrivateKey,
        String metadataUrl, Integer metadataRefreshIntervalHours, String metadataLastRefreshedAt,
        String metadataLastRefreshError, boolean allowIdpInitiated, Integer displayOrder) {
      this.displayName = displayName;
      this.type = type;
      this.enabled = enabled;
      this.policy = policy != null ? policy : SsoLoginPolicy.HYBRID;
      this.breakGlassLocalAdminEnabled = breakGlassLocalAdminEnabled;
      this.jitProvisioningEnabled = jitProvisioningEnabled;
      this.roleSyncMode = roleSyncMode != null ? roleSyncMode : SsoRoleSyncMode.ADDITIVE;
      this.issuer = issuer;
      this.clientId = clientId;
      this.encryptedClientSecret = encryptedClientSecret;
      this.authorizationEndpoint = authorizationEndpoint;
      this.tokenEndpoint = tokenEndpoint;
      this.tokenEndpointAuthMethod = tokenEndpointAuthMethod;
      this.tokenEndpointAuthMethodExplicit = tokenEndpointAuthMethodExplicit;
      this.jwksUri = jwksUri;
      this.userInfoEndpoint = userInfoEndpoint;
      this.endSessionEndpoint = endSessionEndpoint;
      this.redirectUri = redirectUri;
      this.scopes = scopes != null ? List.copyOf(scopes) : List.of();
      this.usernameClaim = usernameClaim;
      this.emailClaim = emailClaim;
      this.groupsClaim = groupsClaim;
      this.entityId = entityId;
      this.ssoServiceUrl = ssoServiceUrl;
      this.ssoServiceBinding = ssoServiceBinding;
      this.sloServiceUrl = sloServiceUrl;
      this.sloServiceBinding = sloServiceBinding;
      this.idpCertificate = idpCertificate;
      this.idpCertificates =
          idpCertificates != null ? List.copyOf(idpCertificates) : List.of();
      this.signingCertificate = signingCertificate;
      this.encryptedSigningPrivateKey = encryptedSigningPrivateKey;
      this.encryptionCertificate = encryptionCertificate;
      this.encryptedEncryptionPrivateKey = encryptedEncryptionPrivateKey;
      this.claimRoleMappings = claimRoleMappings != null ? List.copyOf(claimRoleMappings) : List.of();
      this.prompt = prompt;
      this.acrValues = acrValues != null ? List.copyOf(acrValues) : List.of();
      this.maxAge = maxAge;
      this.requiredAcrValues =
          requiredAcrValues != null ? List.copyOf(requiredAcrValues) : List.of();
      this.stableAttribute = stableAttribute;
      this.nameIdFormat = nameIdFormat;
      this.forceAuthn = forceAuthn;
      this.authnContextClassRef = authnContextClassRef;
      this.secondarySigningCertificate = secondarySigningCertificate;
      this.encryptedSecondarySigningPrivateKey = encryptedSecondarySigningPrivateKey;
      this.secondaryEncryptionCertificate = secondaryEncryptionCertificate;
      this.encryptedSecondaryEncryptionPrivateKey = encryptedSecondaryEncryptionPrivateKey;
      this.metadataUrl = metadataUrl;
      this.metadataRefreshIntervalHours = metadataRefreshIntervalHours;
      this.metadataLastRefreshedAt = metadataLastRefreshedAt;
      this.metadataLastRefreshError = metadataLastRefreshError;
      this.allowIdpInitiated = allowIdpInitiated;
      this.displayOrder = displayOrder;
    }

    /**
     * Effective trusted IdP certificates (#9193): primary first, then additional, trimmed and
     * deduplicated — mirrors {@link SsoIdpConfig#effectiveIdpCertificates()} for stored entries.
     */
    List<String> effectiveIdpCertificates() {
      java.util.LinkedHashSet<String> seen = new java.util.LinkedHashSet<>();
      List<String> out = new ArrayList<>();
      if (idpCertificate != null && !idpCertificate.isBlank() && seen.add(idpCertificate.trim())) {
        out.add(idpCertificate.trim());
      }
      for (String certificate : idpCertificates) {
        if (certificate != null
            && !certificate.isBlank()
            && seen.add(certificate.trim())) {
          out.add(certificate.trim());
        }
      }
      return out;
    }

    /** Copy with OIDC discovery-derived endpoint fields updated (#9273). */
    StoredIdp withOidcDiscovery(
        String newAuthorizationEndpoint,
        String newTokenEndpoint,
        String newJwksUri,
        String newUserInfoEndpoint,
        String newEndSessionEndpoint,
        String newTokenEndpointAuthMethod,
        boolean newTokenEndpointAuthMethodExplicit) {
      return new StoredIdp(
          displayName,
          type,
          enabled,
          policy,
          breakGlassLocalAdminEnabled,
          jitProvisioningEnabled,
          roleSyncMode,
          issuer,
          clientId,
          encryptedClientSecret,
          newAuthorizationEndpoint,
          newTokenEndpoint,
          newTokenEndpointAuthMethod,
          newTokenEndpointAuthMethodExplicit,
          newJwksUri,
          newUserInfoEndpoint,
          newEndSessionEndpoint,
          redirectUri,
          scopes,
          usernameClaim,
          emailClaim,
          groupsClaim,
          entityId,
          ssoServiceUrl,
          ssoServiceBinding,
          sloServiceUrl,
          sloServiceBinding,
          idpCertificate,
          idpCertificates,
          signingCertificate,
          encryptedSigningPrivateKey,
          encryptionCertificate,
          encryptedEncryptionPrivateKey,
          claimRoleMappings,
          prompt,
          acrValues,
          maxAge,
          requiredAcrValues,
          stableAttribute,
          nameIdFormat,
          forceAuthn,
          authnContextClassRef,
          secondarySigningCertificate,
          encryptedSecondarySigningPrivateKey,
          secondaryEncryptionCertificate,
          encryptedSecondaryEncryptionPrivateKey,
          metadataUrl,
          metadataRefreshIntervalHours,
          metadataLastRefreshedAt,
          metadataLastRefreshError,
          allowIdpInitiated,
          displayOrder);
    }

    /** Copy with rotated secret ciphertexts (key-rotation re-encryption). */
    StoredIdp withSecrets(
        String newEncryptedClientSecret,
        String newEncryptedSigningKey,
        String newEncryptedEncryptionKey,
        String newEncryptedSecondarySigningKey,
        String newEncryptedSecondaryEncryptionKey) {
      return new StoredIdp(
          displayName,
          type,
          enabled,
          policy,
          breakGlassLocalAdminEnabled,
          jitProvisioningEnabled,
          roleSyncMode,
          issuer,
          clientId,
          newEncryptedClientSecret,
          authorizationEndpoint,
          tokenEndpoint,
          tokenEndpointAuthMethod,
          tokenEndpointAuthMethodExplicit,
          jwksUri,
          userInfoEndpoint,
          endSessionEndpoint,
          redirectUri,
          scopes,
          usernameClaim,
          emailClaim,
          groupsClaim,
          entityId,
          ssoServiceUrl,
          ssoServiceBinding,
          sloServiceUrl,
          sloServiceBinding,
          idpCertificate,
          idpCertificates,
          signingCertificate,
          newEncryptedSigningKey,
          encryptionCertificate,
          newEncryptedEncryptionKey,
          claimRoleMappings,
          prompt,
          acrValues,
          maxAge,
          requiredAcrValues,
          stableAttribute,
          nameIdFormat,
          forceAuthn,
          authnContextClassRef,
          secondarySigningCertificate,
          newEncryptedSecondarySigningKey,
          secondaryEncryptionCertificate,
          newEncryptedSecondaryEncryptionKey,
          metadataUrl,
          metadataRefreshIntervalHours,
          metadataLastRefreshedAt,
          metadataLastRefreshError,
          allowIdpInitiated,
          displayOrder);
    }

    /** Copy with the SAML metadata refresh schedule/result fields replaced (#9364). */
    StoredIdp withMetadataRefresh(
        String newMetadataUrl,
        Integer newMetadataRefreshIntervalHours,
        String newMetadataLastRefreshedAt,
        String newMetadataLastRefreshError) {
      return new StoredIdp(
          displayName,
          type,
          enabled,
          policy,
          breakGlassLocalAdminEnabled,
          jitProvisioningEnabled,
          roleSyncMode,
          issuer,
          clientId,
          encryptedClientSecret,
          authorizationEndpoint,
          tokenEndpoint,
          tokenEndpointAuthMethod,
          tokenEndpointAuthMethodExplicit,
          jwksUri,
          userInfoEndpoint,
          endSessionEndpoint,
          redirectUri,
          scopes,
          usernameClaim,
          emailClaim,
          groupsClaim,
          entityId,
          ssoServiceUrl,
          ssoServiceBinding,
          sloServiceUrl,
          sloServiceBinding,
          idpCertificate,
          idpCertificates,
          signingCertificate,
          encryptedSigningPrivateKey,
          encryptionCertificate,
          encryptedEncryptionPrivateKey,
          claimRoleMappings,
          prompt,
          acrValues,
          maxAge,
          requiredAcrValues,
          stableAttribute,
          nameIdFormat,
          forceAuthn,
          authnContextClassRef,
          secondarySigningCertificate,
          encryptedSecondarySigningPrivateKey,
          secondaryEncryptionCertificate,
          encryptedSecondaryEncryptionPrivateKey,
          newMetadataUrl,
          newMetadataRefreshIntervalHours,
          newMetadataLastRefreshedAt,
          newMetadataLastRefreshError,
          allowIdpInitiated,
          displayOrder);
    }

    /**
     * Copy with the staged secondary SP signing pair promoted to primary and the secondary slot
     * cleared (#9799). The private key ciphertext moves verbatim — no decrypt/re-encrypt — so
     * the write-only key never leaves the registry.
     */
    StoredIdp withPromotedSigningKeypair() {
      return new StoredIdp(
          displayName,
          type,
          enabled,
          policy,
          breakGlassLocalAdminEnabled,
          jitProvisioningEnabled,
          roleSyncMode,
          issuer,
          clientId,
          encryptedClientSecret,
          authorizationEndpoint,
          tokenEndpoint,
          tokenEndpointAuthMethod,
          tokenEndpointAuthMethodExplicit,
          jwksUri,
          userInfoEndpoint,
          endSessionEndpoint,
          redirectUri,
          scopes,
          usernameClaim,
          emailClaim,
          groupsClaim,
          entityId,
          ssoServiceUrl,
          ssoServiceBinding,
          sloServiceUrl,
          sloServiceBinding,
          idpCertificate,
          idpCertificates,
          secondarySigningCertificate,
          encryptedSecondarySigningPrivateKey,
          encryptionCertificate,
          encryptedEncryptionPrivateKey,
          claimRoleMappings,
          prompt,
          acrValues,
          maxAge,
          requiredAcrValues,
          stableAttribute,
          nameIdFormat,
          forceAuthn,
          authnContextClassRef,
          null,
          null,
          secondaryEncryptionCertificate,
          encryptedSecondaryEncryptionPrivateKey,
          metadataUrl,
          metadataRefreshIntervalHours,
          metadataLastRefreshedAt,
          metadataLastRefreshError,
          allowIdpInitiated,
          displayOrder);
    }

    /**
     * Copy with the staged secondary SP encryption pair promoted to primary and the secondary
     * slot cleared (#9799; SAML only).
     */
    StoredIdp withPromotedEncryptionKeypair() {
      return new StoredIdp(
          displayName,
          type,
          enabled,
          policy,
          breakGlassLocalAdminEnabled,
          jitProvisioningEnabled,
          roleSyncMode,
          issuer,
          clientId,
          encryptedClientSecret,
          authorizationEndpoint,
          tokenEndpoint,
          tokenEndpointAuthMethod,
          tokenEndpointAuthMethodExplicit,
          jwksUri,
          userInfoEndpoint,
          endSessionEndpoint,
          redirectUri,
          scopes,
          usernameClaim,
          emailClaim,
          groupsClaim,
          entityId,
          ssoServiceUrl,
          ssoServiceBinding,
          sloServiceUrl,
          sloServiceBinding,
          idpCertificate,
          idpCertificates,
          signingCertificate,
          encryptedSigningPrivateKey,
          secondaryEncryptionCertificate,
          encryptedSecondaryEncryptionPrivateKey,
          claimRoleMappings,
          prompt,
          acrValues,
          maxAge,
          requiredAcrValues,
          stableAttribute,
          nameIdFormat,
          forceAuthn,
          authnContextClassRef,
          secondarySigningCertificate,
          encryptedSecondarySigningPrivateKey,
          null,
          null,
          metadataUrl,
          metadataRefreshIntervalHours,
          metadataLastRefreshedAt,
          metadataLastRefreshError,
          allowIdpInitiated,
          displayOrder);
    }

    /**
     * Effective SP signing certificates (#9317): primary first, then staged secondary,
     * trimmed and deduplicated — mirrors {@link SsoIdpConfig#effectiveSigningCertificates()}.
     */
    List<String> effectiveSigningCertificates() {
      return dedupedCertificates(signingCertificate, secondarySigningCertificate);
    }

    /** Effective SP encryption certificates (#9317): primary first, then staged secondary. */
    List<String> effectiveEncryptionCertificates() {
      return dedupedCertificates(encryptionCertificate, secondaryEncryptionCertificate);
    }

    private static List<String> dedupedCertificates(String primary, String secondary) {
      java.util.LinkedHashSet<String> seen = new java.util.LinkedHashSet<>();
      List<String> out = new ArrayList<>();
      for (String certificate : new String[] {primary, secondary}) {
        if (certificate != null
            && !certificate.isBlank()
            && seen.add(certificate.trim())) {
          out.add(certificate.trim());
        }
      }
      return out;
    }
  }

  /** Secret cipher seam: production {@link PSEncryptor}; tests inject a reversible fake. */
  interface SecretCipher {
    String encrypt(String plaintext);

    String decrypt(String ciphertext);
  }

  /** Production cipher over {@link PSEncryptor} with the Rx secure directory. Fail-closed. */
  static final class PsEncryptorCipher implements SecretCipher {
    @Override
    public String encrypt(String plaintext) {
      try {
        return PSEncryptor.encryptString(secureDir(), plaintext);
      } catch (PSEncryptionException e) {
        throw new IllegalStateException("SSO secret encryption unavailable", e);
      }
    }

    @Override
    public String decrypt(String ciphertext) {
      try {
        return PSEncryptor.decryptString(secureDir(), ciphertext);
      } catch (PSEncryptionException e) {
        throw new IllegalStateException("SSO secret decryption unavailable", e);
      }
    }

    /**
     * Secure directory in the exact form {@link PSEncryptor} expects: the Rx dir plus {@link
     * PSEncryptor#SECURE_DIR}, whose trailing separator {@code loadKey} relies on when it
     * concatenates the key file name (peer pattern in {@code PSPubServerService}; missing
     * separator would silently use {@code rxconfig/secure.key} instead of the cluster key
     * at {@code rxconfig/secure/.key} — Codex round-5 P2, #8978).
     */
    static String secureDir() {
      Path rx = rxDirFromServer();
      if (rx == null) {
        throw new IllegalStateException("Rx dir unavailable for SSO secret encryption");
      }
      return rx.toString() + PSEncryptor.SECURE_DIR;
    }
  }

  /** Visible for tests: file the adaptor persists to. */
  Path registryPathForTest() {
    return registryFile.get();
  }
}
