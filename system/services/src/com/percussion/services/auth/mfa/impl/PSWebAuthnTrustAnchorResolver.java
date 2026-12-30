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
package com.percussion.services.auth.mfa.impl;

import com.webauthn4j.anchor.TrustAnchorRepository;
import com.webauthn4j.data.attestation.authenticator.AAGUID;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.Signature;
import java.security.cert.CertPath;
import java.security.cert.CertPathValidator;
import java.security.cert.CertPathValidatorException;
import java.security.cert.Certificate;
import java.security.cert.CertificateException;
import java.security.cert.CertificateFactory;
import java.security.cert.PKIXParameters;
import java.security.cert.TrustAnchor;
import java.security.cert.X509Certificate;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Collections;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.apache.commons.lang3.StringUtils;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Resolves WebAuthn attestation certificate-chain trust anchors for the {@code direct} / AAGUID
 * policy (#9436) from {@code server.properties}: an operator-provisioned JKS/PKCS12 keystore of
 * manufacturer root certificates and/or optional FIDO Metadata Service (MDS) metadata BLOB
 * entries whose certificates are scoped to the authenticator AAGUID.
 *
 * <p>Every failure is fail closed: an unreadable or invalid keystore, an MDS URL without its
 * verification root, a non-HTTPS MDS URL, an MDS BLOB whose signature or certificate chain does
 * not verify, or an AAGUID with no matching anchor rejects the registration rather than silently
 * widening trust. With no trust anchors configured at all the resolver returns an empty
 * repository, which makes WebAuthn4J reject certificate-based attestation with {@code
 * TrustAnchorNotFoundException}.
 *
 * <p>MDS metadata is fetched lazily only when {@code auth.webauthn.trustAnchors.mdsMetadataUrl}
 * is configured, verified against {@code auth.webauthn.trustAnchors.mdsRootCertificatePath}, and
 * cached in memory for {@code auth.webauthn.trustAnchors.mdsCacheMinutes}. The FIDO MDS {@code no}
 * BLOB sequence is retained per cache key: a verified BLOB with a strictly lower sequence than the
 * last accepted BLOB is rejected fail-closed, so a stale re-served BLOB cannot restore revoked
 * anchors after cache expiry (an equal re-fetch of the same BLOB is accepted). The current root
 * certificate is re-read and fingerprinted (SHA-256 of its encoding) before any cache hit is
 * served, so replacing or removing the root file at the same path invalidates cached metadata
 * immediately (fail-closed, or re-fetch verified under the new root) instead of trusting anchors
 * authenticated by the previous root until expiry. After a fetch failure no fetch is retried until
 * a bounded exponential-backoff deadline (base 30s, cap 15 minutes; a {@code Retry-After} carried
 * by a 429/503 {@link MdsFetchException} is honored instead, capped at one hour): registrations
 * fail promptly during backoff and expired cached anchors are never served. No external network
 * access happens unless an operator configures an MDS URL; tests inject an MDS fetcher.
 */
public class PSWebAuthnTrustAnchorResolver {

  public static final String PROP_KEYSTORE_PATH = "auth.webauthn.trustAnchors.keystorePath";
  public static final String PROP_KEYSTORE_PASSWORD = "auth.webauthn.trustAnchors.keystorePassword";
  public static final String PROP_KEYSTORE_TYPE = "auth.webauthn.trustAnchors.keystoreType";
  public static final String PROP_MDS_METADATA_URL = "auth.webauthn.trustAnchors.mdsMetadataUrl";
  public static final String PROP_MDS_ROOT_CERTIFICATE_PATH =
      "auth.webauthn.trustAnchors.mdsRootCertificatePath";
  public static final String PROP_MDS_CACHE_MINUTES =
      "auth.webauthn.trustAnchors.mdsCacheMinutes";

  public static final String KEYSTORE_TYPE_JKS = "JKS";
  public static final String KEYSTORE_TYPE_PKCS12 = "PKCS12";
  public static final int DEFAULT_MDS_CACHE_MINUTES = 1440;
  public static final int MIN_MDS_CACHE_MINUTES = 1;
  public static final int MAX_MDS_CACHE_MINUTES = 10080;

  private static final int MAX_MDS_BLOB_BYTES = 5 * 1024 * 1024;
  /** First MDS fetch-failure backoff; doubles per consecutive fetch failure up to the cap. */
  static final Duration MDS_FETCH_BACKOFF_BASE = Duration.ofSeconds(30);
  /** Upper bound for the exponential MDS fetch-failure backoff. */
  static final Duration MDS_FETCH_BACKOFF_MAX = Duration.ofMinutes(15);
  /** Upper bound applied to a server-supplied {@code Retry-After} delay. */
  static final Duration MDS_FETCH_RETRY_AFTER_MAX = Duration.ofHours(1);
  private static final Duration MDS_CONNECT_TIMEOUT = Duration.ofSeconds(10);
  private static final Duration MDS_REQUEST_TIMEOUT = Duration.ofSeconds(20);
  private static final Set<String> UNTRUSTED_MDS_STATUSES =
      Set.of(
          "REVOKED",
          "ATTESTATION_KEY_COMPROMISE",
          "USER_KEY_REMOTE_COMPROMISE",
          "USER_KEY_PHYSICAL_COMPROMISE",
          "USER_VERIFICATION_BYPASS");
  private static final ObjectMapper JSON = JsonMapper.builder().build();
  private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {};

  /**
   * Parsed trust-anchor configuration. Values are normalized and validated.
   *
   * @param keystorePath path to the JKS/PKCS12 trust-anchor keystore, or empty
   * @param keystorePassword password for the trust-anchor keystore
   * @param keystoreType normalized keystore type ({@code JKS} or {@code PKCS12})
   * @param mdsMetadataUrl https URL of the FIDO MDS metadata BLOB, or empty
   * @param mdsRootCertificatePath path to the root certificate verifying the MDS BLOB, or empty
   * @param mdsCacheMinutes in-memory MDS metadata cache lifetime in minutes
   */
  public record TrustAnchorConfig(
      String keystorePath,
      String keystorePassword,
      String keystoreType,
      String mdsMetadataUrl,
      String mdsRootCertificatePath,
      int mdsCacheMinutes) {

    public boolean keystoreConfigured() {
      return !keystorePath.isEmpty();
    }

    public boolean mdsConfigured() {
      return !mdsMetadataUrl.isEmpty();
    }

    @Override
    public String toString() {
      return "TrustAnchorConfig[keystorePath="
          + keystorePath
          + ", keystorePassword=(redacted), keystoreType="
          + keystoreType
          + ", mdsMetadataUrl="
          + mdsMetadataUrl
          + ", mdsRootCertificatePath="
          + mdsRootCertificatePath
          + ", mdsCacheMinutes="
          + mdsCacheMinutes
          + "]";
    }
  }

  /**
   * FIDO MDS metadata BLOB fetcher; package-visible seam so tests never touch the network. A
   * fetcher may throw {@link MdsFetchException} for an HTTP 429/503 response to convey its {@code
   * Retry-After} delay to the backoff logic.
   */
  @FunctionalInterface
  public interface MdsBlobFetcher {
    byte[] fetch(URI uri) throws Exception;
  }

  /**
   * MDS fetch failure carrying the HTTP status and optional {@code Retry-After} delay. The
   * production HTTP fetcher throws this for 429/503 responses; any other fetch exception is
   * backed off exponentially by the resolver.
   */
  public static final class MdsFetchException extends IOException {
    private static final long serialVersionUID = 1L;

    private final int statusCode;
    private final Duration retryAfter;

    public MdsFetchException(int statusCode, Duration retryAfter, String message) {
      super(message);
      this.statusCode = statusCode;
      this.retryAfter = retryAfter;
    }

    public int statusCode() {
      return statusCode;
    }

    /** Server-supplied retry delay, or {@code null} when the response carried none parseable. */
    public Duration retryAfter() {
      return retryAfter;
    }
  }

  private record CachedMds(
      Map<String, Set<TrustAnchor>> anchorsByAaguid,
      Instant expiresAt,
      String rootCertificateFingerprint) {}

  private record ParsedMdsBlob(
      Map<String, Set<TrustAnchor>> anchorsByAaguid,
      Instant nextUpdate,
      Instant earliestPendingDistrust,
      long sequenceNumber) {}

  private final Clock clock;
  private final MdsBlobFetcher mdsBlobFetcher;
  private final Map<String, CachedMds> mdsCache = new ConcurrentHashMap<>();
  private final Map<String, Long> mdsHighestSequenceByCacheKey = new ConcurrentHashMap<>();
  // Fetch-backoff state per cache key; only touched under mdsLock.
  private final Map<String, Instant> mdsFetchRetryAtByCacheKey = new ConcurrentHashMap<>();
  private final Map<String, Integer> mdsConsecutiveFetchFailuresByCacheKey =
      new ConcurrentHashMap<>();
  private final Object mdsLock = new Object();

  public PSWebAuthnTrustAnchorResolver(Clock clock) {
    this(clock, PSWebAuthnTrustAnchorResolver::fetchMdsBlobOverHttp);
  }

  PSWebAuthnTrustAnchorResolver(Clock clock, MdsBlobFetcher mdsBlobFetcher) {
    this.clock = java.util.Objects.requireNonNull(clock, "clock");
    this.mdsBlobFetcher = java.util.Objects.requireNonNull(mdsBlobFetcher, "mdsBlobFetcher");
  }

  /** Resolves and validates the trust-anchor configuration from server properties. */
  public TrustAnchorConfig resolveConfig(Properties props) {
    Properties safeProps = props != null ? props : new Properties();
    String keystorePath = StringUtils.trimToEmpty(safeProps.getProperty(PROP_KEYSTORE_PATH));
    // Preserve the secret verbatim: trimming would alter a password with leading/trailing
    // spaces and make an otherwise valid keystore fail closed.
    String keystorePassword = safeProps.getProperty(PROP_KEYSTORE_PASSWORD);
    if (keystorePassword == null) {
      keystorePassword = "";
    }
    String keystoreType =
        StringUtils.trimToEmpty(safeProps.getProperty(PROP_KEYSTORE_TYPE)).toUpperCase(Locale.ROOT);
    if (keystoreType.isEmpty()) {
      keystoreType = KEYSTORE_TYPE_JKS;
    }
    if (!KEYSTORE_TYPE_JKS.equals(keystoreType) && !KEYSTORE_TYPE_PKCS12.equals(keystoreType)) {
      throw new IllegalStateException(
          PROP_KEYSTORE_TYPE + " must be JKS or PKCS12: " + keystoreType);
    }
    String mdsMetadataUrl = StringUtils.trimToEmpty(safeProps.getProperty(PROP_MDS_METADATA_URL));
    String mdsRootCertificatePath =
        StringUtils.trimToEmpty(safeProps.getProperty(PROP_MDS_ROOT_CERTIFICATE_PATH));
    int mdsCacheMinutes = parseCacheMinutes(safeProps.getProperty(PROP_MDS_CACHE_MINUTES));
    if (!mdsMetadataUrl.isEmpty()) {
      URI uri;
      try {
        uri = URI.create(mdsMetadataUrl);
      } catch (IllegalArgumentException ex) {
        throw new IllegalStateException(
            PROP_MDS_METADATA_URL + " is not a valid URI: " + mdsMetadataUrl, ex);
      }
      if (!"https".equalsIgnoreCase(uri.getScheme()) || StringUtils.isBlank(uri.getHost())) {
        throw new IllegalStateException(PROP_MDS_METADATA_URL + " must be an https:// URL.");
      }
      if (mdsRootCertificatePath.isEmpty()) {
        throw new IllegalStateException(
            PROP_MDS_ROOT_CERTIFICATE_PATH
                + " is required when "
                + PROP_MDS_METADATA_URL
                + " is set.");
      }
    }
    return new TrustAnchorConfig(
        keystorePath,
        keystorePassword,
        keystoreType,
        mdsMetadataUrl,
        mdsRootCertificatePath,
        mdsCacheMinutes);
  }

  /**
   * Builds the WebAuthn4J trust-anchor repository for the current server properties. Returns an
   * empty repository (fail closed for certificate attestation) when no anchors are configured.
   */
  public TrustAnchorRepository resolveRepository(Properties props) {
    TrustAnchorConfig cfg = resolveConfig(props);
    Set<TrustAnchor> keystoreAnchors =
        cfg.keystoreConfigured() ? loadKeystoreAnchors(cfg) : Set.of();
    Map<String, Set<TrustAnchor>> mdsAnchors =
        cfg.mdsConfigured() ? loadMdsAnchors(cfg) : Map.of();
    return new CompositeTrustAnchorRepository(Set.copyOf(keystoreAnchors), mdsAnchors);
  }

  private static int parseCacheMinutes(String raw) {
    if (StringUtils.isBlank(raw)) {
      return DEFAULT_MDS_CACHE_MINUTES;
    }
    String trimmed = raw.trim();
    final int parsed;
    try {
      parsed = Integer.parseInt(trimmed);
    } catch (NumberFormatException ex) {
      throw new IllegalStateException(
          PROP_MDS_CACHE_MINUTES
              + " must be between "
              + MIN_MDS_CACHE_MINUTES
              + " and "
              + MAX_MDS_CACHE_MINUTES
              + " minutes: "
              + trimmed,
          ex);
    }
    if (parsed < MIN_MDS_CACHE_MINUTES || parsed > MAX_MDS_CACHE_MINUTES) {
      throw new IllegalStateException(
          PROP_MDS_CACHE_MINUTES
              + " must be between "
              + MIN_MDS_CACHE_MINUTES
              + " and "
              + MAX_MDS_CACHE_MINUTES
              + " minutes: "
              + trimmed);
    }
    return parsed;
  }

  private static Set<TrustAnchor> loadKeystoreAnchors(TrustAnchorConfig cfg) {
    Path path = Path.of(cfg.keystorePath());
    if (!Files.isRegularFile(path)) {
      throw new IllegalStateException(
          "WebAuthn trust anchor keystore not found: " + cfg.keystorePath());
    }
    try (InputStream in = Files.newInputStream(path)) {
      KeyStore keyStore = KeyStore.getInstance(cfg.keystoreType());
      keyStore.load(in, cfg.keystorePassword().toCharArray());
      Set<TrustAnchor> anchors = new LinkedHashSet<>();
      for (String alias : Collections.list(keyStore.aliases())) {
        Certificate cert = keyStore.getCertificate(alias);
        if (cert instanceof X509Certificate x509) {
          anchors.add(new TrustAnchor(x509, null));
        }
      }
      return anchors;
    } catch (IOException | java.security.GeneralSecurityException ex) {
      // Do not echo the password or key material into the failure message.
      throw new IllegalStateException(
          "WebAuthn trust anchor keystore could not be loaded: " + cfg.keystorePath(), ex);
    }
  }

  private Map<String, Set<TrustAnchor>> loadMdsAnchors(TrustAnchorConfig cfg) {
    String cacheKey =
        cfg.mdsMetadataUrl() + "\n" + cfg.mdsRootCertificatePath() + "\n" + cfg.mdsCacheMinutes();
    // Load and fingerprint the current root before any cache hit is served: replacing the root
    // file at the same path must invalidate metadata authenticated by the previous root, and
    // removing the file must fail closed, even inside the cache TTL. The captured certificate is
    // reused for verification after a fetch so the fingerprint-checked identity is the one the
    // BLOB chain is verified against.
    X509Certificate root = loadMdsRootCertificate(cfg.mdsRootCertificatePath());
    String rootFingerprint = rootCertificateFingerprint(root);
    Instant now = clock.instant();
    CachedMds cached = mdsCache.get(cacheKey);
    if (cached != null
        && cached.expiresAt().isAfter(now)
        && rootFingerprint.equals(cached.rootCertificateFingerprint())) {
      return cached.anchorsByAaguid();
    }
    synchronized (mdsLock) {
      now = clock.instant();
      cached = mdsCache.get(cacheKey);
      if (cached != null
          && cached.expiresAt().isAfter(now)
          && rootFingerprint.equals(cached.rootCertificateFingerprint())) {
        return cached.anchorsByAaguid();
      }
      if (cached != null && !rootFingerprint.equals(cached.rootCertificateFingerprint())) {
        // Signing root changed: metadata authenticated by the old root is never served again.
        mdsCache.remove(cacheKey, cached);
      }
      Instant retryAt = mdsFetchRetryAtByCacheKey.get(cacheKey);
      if (retryAt != null && now.isBefore(retryAt)) {
        // Inside the fetch-failure backoff window: fail promptly, do not re-invoke the fetcher,
        // and never serve the expired cached anchors above.
        throw new IllegalStateException(
            "WebAuthn MDS metadata fetch failed; backing off until "
                + retryAt
                + " after repeated fetch failures.");
      }
      final byte[] blob;
      try {
        blob = mdsBlobFetcher.fetch(URI.create(cfg.mdsMetadataUrl()));
      } catch (Exception ex) {
        recordMdsFetchFailure(cacheKey, clock.instant(), retryAfterFrom(ex));
        throw new IllegalStateException("WebAuthn MDS metadata fetch failed.", ex);
      }
      if (blob == null || blob.length == 0 || blob.length > MAX_MDS_BLOB_BYTES) {
        recordMdsFetchFailure(cacheKey, clock.instant(), null);
        throw new IllegalStateException("WebAuthn MDS metadata response is empty or too large.");
      }
      // The fetch itself succeeded, so consecutive fetch failures reset. Verification failures
      // below (expired/stale/invalid BLOB) deliberately do not back off: re-fetching promptly is
      // how a corrected BLOB is picked up, and each attempt still verifies fail-closed.
      mdsConsecutiveFetchFailuresByCacheKey.remove(cacheKey);
      mdsFetchRetryAtByCacheKey.remove(cacheKey);
      // Re-read the clock after the network fetch: nextUpdate or a pending distrust report may
      // have become effective while the download was in flight.
      Instant validationTime = clock.instant();
      ParsedMdsBlob parsed = parseAndVerifyMdsBlob(blob, root, validationTime);
      // FIDO MDS §3.2: `no` is strictly monotonic. Reject a lower sequence fail-closed so a
      // stale (but still correctly signed and unexpired) BLOB re-served after cache expiry
      // cannot restore anchors revoked by a newer BLOB. An equal sequence is a re-fetch of
      // the same BLOB and stays accepted.
      Long highestAcceptedSequence = mdsHighestSequenceByCacheKey.get(cacheKey);
      if (highestAcceptedSequence != null && parsed.sequenceNumber() < highestAcceptedSequence) {
        throw new IllegalStateException(
            "WebAuthn MDS metadata BLOB sequence "
                + parsed.sequenceNumber()
                + " is lower than the last accepted sequence "
                + highestAcceptedSequence
                + " (possible rollback); refusing stale MDS metadata.");
      }
      mdsHighestSequenceByCacheKey.put(cacheKey, parsed.sequenceNumber());
      Instant cacheExpiry = validationTime.plus(Duration.ofMinutes(cfg.mdsCacheMinutes()));
      cacheExpiry = earlierOf(cacheExpiry, parsed.nextUpdate());
      cacheExpiry = earlierOf(cacheExpiry, parsed.earliestPendingDistrust());
      mdsCache.put(
          cacheKey, new CachedMds(parsed.anchorsByAaguid(), cacheExpiry, rootFingerprint));
      return parsed.anchorsByAaguid();
    }
  }

  /** SHA-256 fingerprint (hex) of a certificate's encoding; identifies the signing root. */
  private static String rootCertificateFingerprint(X509Certificate root) {
    try {
      return HexFormat.of()
          .formatHex(MessageDigest.getInstance("SHA-256").digest(root.getEncoded()));
    } catch (java.security.GeneralSecurityException ex) {
      throw new IllegalStateException("WebAuthn MDS root certificate could not be read.", ex);
    }
  }

  private void recordMdsFetchFailure(String cacheKey, Instant now, Duration retryAfter) {
    int consecutiveFailures =
        mdsConsecutiveFetchFailuresByCacheKey.merge(cacheKey, 1, Integer::sum);
    mdsFetchRetryAtByCacheKey.put(
        cacheKey, now.plus(mdsFetchBackoffDelay(consecutiveFailures, retryAfter)));
  }

  /**
   * Bounded backoff delay after {@code consecutiveFailures} consecutive fetch failures: a
   * server-supplied {@code Retry-After} delay wins (capped at {@link
   * #MDS_FETCH_RETRY_AFTER_MAX}); otherwise exponential ({@link #MDS_FETCH_BACKOFF_BASE} doubling
   * per failure, capped at {@link #MDS_FETCH_BACKOFF_MAX}).
   */
  static Duration mdsFetchBackoffDelay(int consecutiveFailures, Duration retryAfter) {
    if (retryAfter != null && !retryAfter.isZero() && !retryAfter.isNegative()) {
      return retryAfter.compareTo(MDS_FETCH_RETRY_AFTER_MAX) > 0
          ? MDS_FETCH_RETRY_AFTER_MAX
          : retryAfter;
    }
    int shift = Math.min(Math.max(consecutiveFailures - 1, 0), 10);
    Duration exponential =
        Duration.ofSeconds(MDS_FETCH_BACKOFF_BASE.toSeconds() * (1L << shift));
    return exponential.compareTo(MDS_FETCH_BACKOFF_MAX) > 0 ? MDS_FETCH_BACKOFF_MAX : exponential;
  }

  /** First {@code Retry-After} delay carried by an {@link MdsFetchException} in the cause chain. */
  private static Duration retryAfterFrom(Throwable ex) {
    for (Throwable current = ex; current != null; current = current.getCause()) {
      if (current instanceof MdsFetchException fetchEx && fetchEx.retryAfter() != null) {
        return fetchEx.retryAfter();
      }
    }
    return null;
  }

  /**
   * Parses an HTTP {@code Retry-After} header value: delta-seconds or an RFC 1123 HTTP-date
   * relative to {@code now}. Returns {@code null} for blank/malformed values and {@link
   * Duration#ZERO} for a date already in the past; callers fall back to exponential backoff when
   * the result is null or zero.
   */
  static Duration parseRetryAfter(String headerValue, Instant now) {
    if (headerValue == null || headerValue.isBlank()) {
      return null;
    }
    String trimmed = headerValue.trim();
    try {
      long seconds = Long.parseLong(trimmed);
      return seconds < 0 ? null : Duration.ofSeconds(seconds);
    } catch (NumberFormatException ignored) {
      // Fall through to the HTTP-date form.
    }
    try {
      Instant retryAt =
          ZonedDateTime.parse(trimmed, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant();
      Duration delay = Duration.between(now, retryAt);
      return delay.isNegative() ? Duration.ZERO : delay;
    } catch (DateTimeParseException ignored) {
      return null;
    }
  }

  private static X509Certificate loadMdsRootCertificate(String pathValue) {
    Path path = Path.of(pathValue);
    if (!Files.isRegularFile(path)) {
      throw new IllegalStateException("WebAuthn MDS root certificate not found: " + pathValue);
    }
    try {
      return parseCertificate(Files.readAllBytes(path));
    } catch (IOException | CertificateException ex) {
      throw new IllegalStateException(
          "WebAuthn MDS root certificate could not be read: " + pathValue, ex);
    }
  }

  private static ParsedMdsBlob parseAndVerifyMdsBlob(
      byte[] blob, X509Certificate mdsRoot, Instant validationTime) {
    String jws = new String(blob, StandardCharsets.US_ASCII).trim();
    String[] parts = jws.split("\\.");
    if (parts.length != 3 || parts[0].isEmpty() || parts[1].isEmpty() || parts[2].isEmpty()) {
      throw new IllegalStateException("WebAuthn MDS metadata is not a compact JWS BLOB.");
    }
    try {
      Map<String, Object> header = parseJsonMap(decodeBase64Url(parts[0]));
      String alg = header.get("alg") instanceof String s ? s : "";
      if (alg.isEmpty()) {
        throw new IllegalStateException("WebAuthn MDS BLOB header is missing alg.");
      }
      Object x5cRaw = header.get("x5c");
      if (!(x5cRaw instanceof List<?> x5c) || x5c.isEmpty()) {
        throw new IllegalStateException("WebAuthn MDS BLOB header is missing x5c.");
      }
      List<X509Certificate> chain = new ArrayList<>();
      for (Object item : x5c) {
        if (!(item instanceof String encoded) || encoded.isBlank()) {
          throw new IllegalStateException("WebAuthn MDS BLOB x5c contains an invalid entry.");
        }
        chain.add(parseCertificate(decodeBase64Flexible(encoded)));
      }
      verifyChainToRoot(chain, mdsRoot, validationTime);
      X509Certificate signerCert = chain.get(0);
      byte[] signingInput = (parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII);
      byte[] signatureBytes = decodeBase64Url(parts[2]);
      verifyJwsSignature(alg, signerCert, signingInput, signatureBytes);
      Map<String, Object> payload = parseJsonMap(decodeBase64Url(parts[1]));
      Instant nextUpdate = requireNextUpdate(payload, validationTime);
      return new ParsedMdsBlob(
          extractAaguidAnchors(payload, validationTime),
          nextUpdate,
          earliestPendingDistrust(payload, validationTime),
          requireSequenceNumber(payload));
    } catch (IllegalStateException ex) {
      throw ex;
    } catch (Exception ex) {
      throw new IllegalStateException("WebAuthn MDS metadata verification failed.", ex);
    }
  }

  /**
   * Requires a parsable {@code nextUpdate} timestamp strictly after {@code now} so expired but
   * correctly signed metadata cannot mint fresh trust anchors.
   */
  private static Instant requireNextUpdate(Map<String, Object> payload, Instant now) {
    Object raw = payload.get("nextUpdate");
    if (!(raw instanceof String text) || text.isBlank()) {
      throw new IllegalStateException("WebAuthn MDS metadata BLOB is missing nextUpdate.");
    }
    Instant deadline = parseMdsInstant(text.trim());
    if (deadline == null) {
      throw new IllegalStateException(
          "WebAuthn MDS metadata BLOB nextUpdate is malformed: " + text);
    }
    if (!deadline.isAfter(now)) {
      throw new IllegalStateException(
          "WebAuthn MDS metadata BLOB is expired (nextUpdate " + text + ").");
    }
    return deadline;
  }

  /**
   * Requires the FIDO MDS BLOB sequence number ({@code no}) as a non-negative integer so a
   * rollback to an older BLOB can be detected and rejected by the caller. The BLOB signature has
   * already been verified when this runs, so the value is trustworthy.
   */
  private static long requireSequenceNumber(Map<String, Object> payload) {
    Object raw = payload.get("no");
    if (!(raw instanceof Number number)
        || raw instanceof Double
        || raw instanceof Float
        || raw instanceof java.math.BigDecimal) {
      throw new IllegalStateException(
          "WebAuthn MDS metadata BLOB is missing a valid no sequence number.");
    }
    final long sequence;
    if (number instanceof java.math.BigInteger bigInteger) {
      try {
        sequence = bigInteger.longValueExact();
      } catch (ArithmeticException ex) {
        throw new IllegalStateException(
            "WebAuthn MDS metadata BLOB no sequence number is out of range.", ex);
      }
    } else {
      sequence = number.longValue();
    }
    if (sequence < 0) {
      throw new IllegalStateException(
          "WebAuthn MDS metadata BLOB no sequence number is negative: " + sequence + ".");
    }
    return sequence;
  }

  /** Parses an MDS ISO-8601 instant, offset timestamp, or date-only value (UTC midnight). */
  private static Instant parseMdsInstant(String value) {
    try {
      return Instant.parse(value);
    } catch (DateTimeParseException ignored) {
      // Try the less strict ISO representations below.
    }
    try {
      return OffsetDateTime.parse(value).toInstant();
    } catch (DateTimeParseException ignored) {
      // Fall through to date-only.
    }
    try {
      return LocalDate.parse(value).atStartOfDay(ZoneOffset.UTC).toInstant();
    } catch (DateTimeParseException ignored) {
      return null;
    }
  }

  private static void verifyChainToRoot(
      List<X509Certificate> chain, X509Certificate root, Instant validationTime)
      throws java.security.GeneralSecurityException {
    List<X509Certificate> pathCerts = new ArrayList<>(chain);
    pathCerts.removeIf(cert -> cert.equals(root));
    if (pathCerts.isEmpty()) {
      throw new IllegalStateException(
          "WebAuthn MDS BLOB x5c does not contain a signer certificate.");
    }
    CertPath certPath =
        CertificateFactory.getInstance("X.509").generateCertPath(pathCerts);
    CertPathValidator validator = CertPathValidator.getInstance("PKIX");
    PKIXParameters params = new PKIXParameters(Set.of(new TrustAnchor(root, null)));
    params.setRevocationEnabled(false);
    params.setDate(Date.from(validationTime));
    try {
      validator.validate(certPath, params);
    } catch (CertPathValidatorException ex) {
      throw new IllegalStateException(
          "WebAuthn MDS BLOB certificate chain is not trusted by the configured MDS root.", ex);
    }
  }

  private static void verifyJwsSignature(
      String alg, X509Certificate signerCert, byte[] signingInput, byte[] signatureBytes)
      throws Exception {
    String signatureAlgorithm =
        switch (alg) {
          case "ES256" -> "SHA256withECDSAinP1363Format";
          case "ES384" -> "SHA384withECDSAinP1363Format";
          case "ES512" -> "SHA512withECDSAinP1363Format";
          case "RS256" -> "SHA256withRSA";
          case "RS384" -> "SHA384withRSA";
          case "RS512" -> "SHA512withRSA";
          default -> throw new IllegalStateException(
              "WebAuthn MDS BLOB uses an unsupported signature algorithm: " + alg);
        };
    Signature verifier = Signature.getInstance(signatureAlgorithm);
    verifier.initVerify(signerCert.getPublicKey());
    verifier.update(signingInput);
    if (!verifier.verify(signatureBytes)) {
      throw new IllegalStateException("WebAuthn MDS BLOB signature verification failed.");
    }
  }

  private static Map<String, Set<TrustAnchor>> extractAaguidAnchors(
      Map<String, Object> payload, Instant validationTime) {
    Map<String, Set<TrustAnchor>> anchorsByAaguid = new LinkedHashMap<>();
    for (Map<String, Object> entry : extractEntries(payload)) {
      addEntryAnchors(anchorsByAaguid, entry, validationTime);
    }
    anchorsByAaguid.entrySet().removeIf(entry -> entry.getValue().isEmpty());
    return anchorsByAaguid;
  }

  private static List<Map<String, Object>> extractEntries(Map<String, Object> payload) {
    Object entriesRaw = payload.get("entries");
    List<Map<String, Object>> entries = new ArrayList<>();
    if (entriesRaw instanceof Map<?, ?> entriesMap) {
      for (Map.Entry<?, ?> entry : entriesMap.entrySet()) {
        if (!(entry.getValue() instanceof Map<?, ?> valueMap)) {
          continue;
        }
        Map<String, Object> entryCopy = stringKeyed(valueMap);
        if (entry.getKey() instanceof String key && !entryCopy.containsKey("aaguid")) {
          entryCopy.put("aaguid", key);
        }
        entries.add(entryCopy);
      }
    } else if (entriesRaw instanceof List<?> entriesList) {
      for (Object entry : entriesList) {
        if (entry instanceof Map<?, ?> valueMap) {
          entries.add(stringKeyed(valueMap));
        }
      }
    }
    return entries;
  }

  private static void addEntryAnchors(
      Map<String, Set<TrustAnchor>> anchorsByAaguid,
      Map<String, Object> entry,
      Instant validationTime) {
    if (isDistrustedByStatusReports(entry, validationTime)) {
      return;
    }
    Map<String, Object> statement =
        entry.get("metadataStatement") instanceof Map<?, ?> stmtMap
            ? stringKeyed(stmtMap)
            : entry;
    String aaguid = normalizedEntryAaguid(entry, statement);
    if (aaguid == null) {
      return;
    }
    Object rootsRaw = statement.get("attestationRootCertificates");
    if (!(rootsRaw instanceof List<?> roots)) {
      return;
    }
    Set<TrustAnchor> anchors =
        anchorsByAaguid.computeIfAbsent(aaguid, key -> new LinkedHashSet<>());
    for (Object rootItem : roots) {
      if (!(rootItem instanceof String rootText) || rootText.isBlank()) {
        continue;
      }
      try {
        anchors.add(new TrustAnchor(parseCertificateString(rootText), null));
      } catch (CertificateException | IllegalArgumentException ex) {
        throw new IllegalStateException(
            "WebAuthn MDS metadata contains an invalid attestation root certificate for AAGUID "
                + aaguid,
            ex);
      }
    }
  }

  private static String normalizedEntryAaguid(
      Map<String, Object> entry, Map<String, Object> statement) {
    Object aaguidRaw =
        entry.get("aaguid") != null ? entry.get("aaguid") : statement.get("aaguid");
    if (!(aaguidRaw instanceof String aaguidText)
        || !PSWebAuthnConfigResolver.isValidAaguid(aaguidText)) {
      return null;
    }
    return UUID.fromString(aaguidText.trim()).toString();
  }

  /**
   * Earliest future effective date among untrusted status reports, so the cached anchor set is
   * invalidated when a revocation/compromise report becomes effective before the cache TTL.
   */
  private static Instant earliestPendingDistrust(
      Map<String, Object> payload, Instant validationTime) {
    Instant earliest = null;
    for (Map<String, Object> entry : extractEntries(payload)) {
      Object reportsRaw = entry.get("statusReports");
      if (!(reportsRaw instanceof List<?> reports)) {
        continue;
      }
      for (Object reportRaw : reports) {
        if (!(reportRaw instanceof Map<?, ?> reportMap)) {
          continue;
        }
        Map<String, Object> report = stringKeyed(reportMap);
        String status =
            report.get("status") instanceof String text
                ? text.trim().toUpperCase(Locale.ROOT)
                : "";
        if (!UNTRUSTED_MDS_STATUSES.contains(status)) {
          continue;
        }
        Object effectiveRaw = report.get("effectiveDate");
        if (!(effectiveRaw instanceof String effectiveText) || effectiveText.isBlank()) {
          continue;
        }
        Instant effective = parseMdsInstant(effectiveText.trim());
        if (effective != null && effective.isAfter(validationTime)) {
          earliest = earlierOf(earliest, effective);
        }
      }
    }
    return earliest;
  }

  private static Instant earlierOf(Instant first, Instant second) {
    if (second == null) {
      return first;
    }
    return first == null || second.isBefore(first) ? second : first;
  }

  /**
   * True when an applicable MDS status report marks the authenticator as revoked, compromised,
   * or user-verification-bypassable. Future-dated reports do not apply yet; malformed
   * effective dates are treated as applicable (fail closed).
   */
  private static boolean isDistrustedByStatusReports(
      Map<String, Object> entry, Instant validationTime) {
    Object reportsRaw = entry.get("statusReports");
    if (!(reportsRaw instanceof List<?> reports)) {
      return false;
    }
    for (Object reportRaw : reports) {
      if (!(reportRaw instanceof Map<?, ?> reportMap)) {
        continue;
      }
      Map<String, Object> report = stringKeyed(reportMap);
      String status =
          report.get("status") instanceof String text
              ? text.trim().toUpperCase(Locale.ROOT)
              : "";
      if (!UNTRUSTED_MDS_STATUSES.contains(status)) {
        continue;
      }
      Object effectiveRaw = report.get("effectiveDate");
      if (!(effectiveRaw instanceof String effectiveText) || effectiveText.isBlank()) {
        return true;
      }
      Instant effective = parseMdsInstant(effectiveText.trim());
      if (effective == null || !effective.isAfter(validationTime)) {
        return true;
      }
    }
    return false;
  }

  private static Map<String, Object> parseJsonMap(byte[] jsonBytes) {
    try {
      Map<String, Object> parsed =
          JSON.readValue(new String(jsonBytes, StandardCharsets.UTF_8), MAP_TYPE);
      if (parsed == null) {
        throw new IllegalStateException("WebAuthn MDS BLOB JSON payload is empty.");
      }
      return parsed;
    } catch (IllegalStateException ex) {
      throw ex;
    } catch (Exception ex) {
      throw new IllegalStateException("WebAuthn MDS BLOB JSON payload is malformed.", ex);
    }
  }

  private static Map<String, Object> stringKeyed(Map<?, ?> map) {
    Map<String, Object> out = new LinkedHashMap<>();
    for (Map.Entry<?, ?> entry : map.entrySet()) {
      if (entry.getKey() instanceof String key) {
        out.put(key, entry.getValue());
      }
    }
    return out;
  }

  private static byte[] decodeBase64Url(String value) {
    return Base64.getUrlDecoder().decode(value.trim());
  }

  private static byte[] decodeBase64Flexible(String value) {
    String compact = value.replaceAll("\\s", "");
    return Base64.getDecoder().decode(compact);
  }

  private static X509Certificate parseCertificateString(String value) throws CertificateException {
    String trimmed = value.trim();
    if (trimmed.contains("BEGIN CERTIFICATE")) {
      return parseCertificate(trimmed.getBytes(StandardCharsets.US_ASCII));
    }
    return parseCertificate(decodeBase64Flexible(trimmed));
  }

  private static X509Certificate parseCertificate(byte[] raw) throws CertificateException {
    if (raw == null || raw.length == 0) {
      throw new CertificateException("Empty X.509 certificate");
    }
    byte[] der = raw;
    String text = new String(raw, StandardCharsets.US_ASCII);
    if (text.contains("BEGIN CERTIFICATE")) {
      String compact =
          text.replace("-----BEGIN CERTIFICATE-----", "")
              .replace("-----END CERTIFICATE-----", "")
              .replaceAll("\\s", "");
      der = Base64.getDecoder().decode(compact);
    }
    CertificateFactory factory = CertificateFactory.getInstance("X.509");
    return (X509Certificate) factory.generateCertificate(new ByteArrayInputStream(der));
  }

  private static byte[] fetchMdsBlobOverHttp(URI uri) throws Exception {
    HttpClient client =
        HttpClient.newBuilder()
            .connectTimeout(MDS_CONNECT_TIMEOUT)
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();
    HttpRequest request =
        HttpRequest.newBuilder(uri)
            .timeout(MDS_REQUEST_TIMEOUT)
            .header("Accept", "application/jwt, application/json;q=0.9")
            .GET()
            .build();
    long deadlineNanos = System.nanoTime() + MDS_REQUEST_TIMEOUT.toNanos();
    CompletableFuture<HttpResponse<InputStream>> responseFuture =
        client.sendAsync(request, HttpResponse.BodyHandlers.ofInputStream());
    HttpResponse<InputStream> response;
    try {
      response =
          responseFuture.get(remainingMillis(deadlineNanos, "request"), TimeUnit.MILLISECONDS);
    } catch (TimeoutException ex) {
      responseFuture.cancel(true);
      throw new IOException("WebAuthn MDS metadata request timed out", ex);
    }
    try (InputStream body = response.body()) {
      if (response.statusCode() != 200) {
        int statusCode = response.statusCode();
        Duration retryAfter =
            statusCode == 429 || statusCode == 503
                ? parseRetryAfter(
                    response.headers().firstValue("Retry-After").orElse(null), Instant.now())
                : null;
        throw new MdsFetchException(
            statusCode, retryAfter, "Unexpected HTTP status " + statusCode);
      }
      ExecutorService reader =
          Executors.newSingleThreadExecutor(
              runnable -> {
                Thread thread = new Thread(runnable, "webauthn-mds-blob-reader");
                thread.setDaemon(true);
                return thread;
              });
      try {
        Future<byte[]> readFuture = reader.submit(() -> readBoundedMdsBody(body));
        try {
          return readFuture.get(
              remainingMillis(deadlineNanos, "body read"), TimeUnit.MILLISECONDS);
        } catch (TimeoutException ex) {
          readFuture.cancel(true);
          throw new IOException("WebAuthn MDS metadata body read timed out", ex);
        }
      } finally {
        reader.shutdownNow();
      }
    }
  }

  private static long remainingMillis(long deadlineNanos, String stage) throws IOException {
    long remainingNanos = deadlineNanos - System.nanoTime();
    if (remainingNanos <= 0L) {
      throw new IOException("WebAuthn MDS metadata " + stage + " timed out");
    }
    return Math.max(1L, TimeUnit.NANOSECONDS.toMillis(remainingNanos));
  }

  private static byte[] readBoundedMdsBody(InputStream body) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    byte[] buffer = new byte[8192];
    int total = 0;
    int read;
    while ((read = body.read(buffer)) != -1) {
      total += read;
      if (total > MAX_MDS_BLOB_BYTES) {
        // Closing the stream cancels the download instead of buffering it.
        throw new IOException("WebAuthn MDS metadata response exceeds maximum size");
      }
      out.write(buffer, 0, read);
    }
    return out.toByteArray();
  }

  /**
   * Composite repository: keystore anchors are global manufacturer roots; MDS anchors are scoped
   * to the AAGUID they are published for. U2F subject-key-identifier lookups use the global
   * keystore anchors only (MDS metadata is keyed by AAGUID in this resolver).
   */
  private static final class CompositeTrustAnchorRepository implements TrustAnchorRepository {

    private final Set<TrustAnchor> globalAnchors;
    private final Map<String, Set<TrustAnchor>> anchorsByAaguid;

    private CompositeTrustAnchorRepository(
        Set<TrustAnchor> globalAnchors, Map<String, Set<TrustAnchor>> anchorsByAaguid) {
      this.globalAnchors = globalAnchors;
      Map<String, Set<TrustAnchor>> copy = new LinkedHashMap<>();
      anchorsByAaguid.forEach(
          (aaguid, anchors) -> copy.put(aaguid, Set.copyOf(anchors)));
      this.anchorsByAaguid = Map.copyOf(copy);
    }

    @Override
    public Set<TrustAnchor> find(AAGUID aaguid) {
      Set<TrustAnchor> out = new LinkedHashSet<>(globalAnchors);
      if (aaguid != null) {
        Set<TrustAnchor> scoped =
            anchorsByAaguid.get(aaguid.toString().toLowerCase(Locale.ROOT));
        if (scoped != null) {
          out.addAll(scoped);
        }
      }
      return out;
    }

    @Override
    public Set<TrustAnchor> find(byte[] subjectKeyIdentifier) {
      return globalAnchors;
    }
  }
}
