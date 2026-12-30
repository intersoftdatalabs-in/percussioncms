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

import com.percussion.rest.sso.ClaimRoleMapping;
import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoProviderType;
import com.intsof.percussioncms.auditlog.codes.SsoAuditErrorCodes;
import com.percussion.services.audit.PSSystemAuditLogger;
import com.percussion.services.auth.sso.IPSSsoAccountLinkService;
import com.percussion.services.auth.sso.IPSSsoSamlLoginService;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.PSSsoSamlException;
import com.percussion.services.auth.sso.PSSsoSamlException.ErrorCode;
import com.percussion.services.auth.sso.PSSsoSamlLoginResult;
import com.percussion.services.auth.sso.PSSsoSamlLoginStart;
import com.percussion.services.auth.sso.PSSsoSamlLoginState;
import com.percussion.services.auth.sso.PSSsoSamlSpEndpoints;
import com.percussion.services.auth.sso.impl.PSInMemorySsoStateStore;
import com.percussion.system.utils.PSSiteManageBean;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.cert.CertificateException;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.time.Clock;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.zip.Deflater;
import javax.xml.XMLConstants;
import javax.xml.crypto.dsig.Reference;
import javax.xml.crypto.dsig.SignedInfo;
import javax.xml.crypto.dsig.Transform;
import javax.xml.crypto.dsig.XMLSignature;
import javax.xml.crypto.dsig.XMLSignatureFactory;
import javax.xml.crypto.dsig.dom.DOMValidateContext;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import org.xml.sax.SAXException;

/**
 * SAML 2.0 WebSSO Service Provider login service (#8980, parent #8977 Track A).
 *
 * <p>Uses the persisted SSO identity-provider configuration registry (#8978) and JDK XML
 * Signature / X.509 APIs (no custom cryptography and no additional SAML runtime dependency):
 *
 * <ol>
 *   <li>{@link #buildSpMetadata} renders SP metadata (entityID, HTTP-POST ACS URL, SLO URL, and
 *       the configured SP signing and encryption certificates) for import into an IdP.
 *   <li>{@link #startLogin} builds an AuthnRequest with a fresh request ID and single-use
 *       RelayState, returned as an HTTP-Redirect URL or auto-submitting HTTP-POST form.
 *   <li>{@link #completeLogin} enforces an XXE-hardened XML parse, XML signature verification
 *       against the configured IdP certificate, Destination/Status/Issuer checks, Conditions
 *       (NotBefore/NotOnOrAfter with bounded skew), AudienceRestriction, SubjectConfirmationData
 *       Recipient/InResponseTo/NotOnOrAfter, single-use assertion replay protection, and maps
 *       NameID plus attributes (email, display name, groups/roles through configured {@link
 *       ClaimRoleMapping} rules) to a CMS user and roles.
 * </ol>
 */
@PSSiteManageBean("sys_ssoSamlLoginService")
public class SsoSamlLoginService implements IPSSsoSamlLoginService {

  private static final Logger log = LogManager.getLogger(SsoSamlLoginService.class);

  private static final String NS_SAML_PROTOCOL = "urn:oasis:names:tc:SAML:2.0:protocol";
  private static final String NS_SAML_ASSERTION = "urn:oasis:names:tc:SAML:2.0:assertion";
  private static final String NS_SAML_METADATA = "urn:oasis:names:tc:SAML:2.0:metadata";
  private static final String NS_XMLDSIG = "http://www.w3.org/2000/09/xmldsig#";
  private static final String BINDING_POST = "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST";
  private static final String BINDING_REDIRECT = "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect";
  private static final String STATUS_SUCCESS = "urn:oasis:names:tc:SAML:2.0:status:Success";
  private static final String CONFIRMATION_BEARER = "urn:oasis:names:tc:SAML:2.0:cm:bearer";

  private static final Set<String> ALLOWED_SIGNATURE_METHODS =
      Set.of(
          "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
          "http://www.w3.org/2001/04/xmldsig-more#rsa-sha384",
          "http://www.w3.org/2001/04/xmldsig-more#rsa-sha512",
          "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256",
          "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha384",
          "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha512");

  private static final Set<String> ALLOWED_DIGEST_METHODS =
      Set.of(
          "http://www.w3.org/2001/04/xmlenc#sha256",
          "http://www.w3.org/2001/04/xmldsig-more#sha384",
          "http://www.w3.org/2001/04/xmlenc#sha512");

  private static final Set<String> ALLOWED_TRANSFORMS =
      Set.of(
          "http://www.w3.org/2000/09/xmldsig#enveloped-signature",
          "http://www.w3.org/2001/10/xml-exc-c14n#",
          "http://www.w3.org/TR/2001/REC-xml-c14n-20010315");

  private static final SecureRandom RANDOM = new SecureRandom();

  private static final int MAX_BASE64_CHARS = 2_000_000;
  private static final int MAX_XML_BYTES = 512 * 1024;
  private static final int MAX_TEXT_LENGTH = 2048;
  private static final int MAX_REDIRECT_LENGTH = 2048;

  /**
   * Maximum accepted assertion lifetime (#9363 Codex round 7): the replay cache retains
   * each assertion ID until its expiry, so assertions living beyond this bound are
   * rejected outright rather than recorded under a truncated expiry that would let a
   * still-valid unsolicited assertion replay after retention lapses.
   */
  private static final long MAX_ASSERTION_LIFETIME_MILLIS = 24L * 60L * 60L * 1000L;
  private static final int MAX_LOCALE_LENGTH = 32;

  private static final Pattern PROVIDER_ID = Pattern.compile("[A-Za-z][A-Za-z0-9_.-]{0,63}");
  private static final Pattern REQUEST_ID = Pattern.compile("_[A-Za-z0-9_-]{20,64}");
  private static final Pattern RELAY_STATE = Pattern.compile("[A-Za-z0-9_-]{32,64}");
  private static final Pattern USER_NAME = Pattern.compile("[A-Za-z0-9._@+|~-]{1,128}");

  /**
   * Upper bound for a preserved NameID subject (#9354): persistent NameIDs are opaque
   * (SAML Core §8.3.7) and commonly contain characters such as {@code =} or {@code /}, so the
   * raw subject is bounded here and carried through account-link resolution instead of being
   * forced through the CMS {@link #USER_NAME} pattern; only the effective CMS user name is
   * validated against that pattern. The bound matches the account-link store's subject limit
   * ({@code SsoAccountLinkService.MAX_SUBJECT_LENGTH}), so every linkable subject survives.
   */
  private static final int MAX_NAME_ID_LENGTH = SsoAccountLinkService.MAX_SUBJECT_LENGTH;
  private static final Pattern EMAIL =
      Pattern.compile("[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}");
  private static final Pattern LOCALE_TAG =
      Pattern.compile("[a-z]{2,8}(-[a-z0-9]{2,8})*");

  private final transient SsoIdpConfigAdaptor configAdaptor;
  private final transient SsoSamlRoleDirectory directory;
  private transient IPSSsoAccountLinkService accountLinkService;
  private final transient Clock clock;
  // Shared SSO state store (#9533): assertion replay records live here instead of a JVM-local
  // map so an assertion accepted on one node is rejected on every node and after restart. The
  // production Spring wiring injects the database-backed store; tests and contexts without the
  // store bean fall back to a per-instance in-memory store.
  private transient IPSSsoStateStore stateStore;

  @Autowired
  public SsoSamlLoginService(SsoIdpConfigAdaptor configAdaptor) {
    this(
        configAdaptor,
        new PsSsoSamlRoleDirectory(),
        Clock.systemUTC(),
        new PSInMemorySsoStateStore());
  }

  /** Package-visible constructor for isolated tests (fake role directory, fixed clock). */
  SsoSamlLoginService(
      SsoIdpConfigAdaptor configAdaptor, SsoSamlRoleDirectory directory, Clock clock) {
    this(configAdaptor, directory, clock, new PSInMemorySsoStateStore());
  }

  SsoSamlLoginService(
      SsoIdpConfigAdaptor configAdaptor,
      SsoSamlRoleDirectory directory,
      Clock clock,
      IPSSsoStateStore stateStore) {
    if (configAdaptor == null) {
      throw new IllegalArgumentException("configAdaptor may not be null");
    }
    if (directory == null) {
      throw new IllegalArgumentException("directory may not be null");
    }
    this.configAdaptor = configAdaptor;
    this.directory = directory;
    this.clock = clock != null ? clock : Clock.systemUTC();
    this.stateStore = stateStore != null ? stateStore : new PSInMemorySsoStateStore();
  }

  /**
   * Shared state store (#9533), injected by Spring; {@code null} keeps the current store. The
   * database-backed {@code sys_ssoStateStore} bean is the production default so SAML replay
   * protection is cluster-wide and survives restarts.
   */
  @Autowired(required = false)
  public void setSsoStateStore(IPSSsoStateStore stateStore) {
    if (stateStore != null) {
      this.stateStore = stateStore;
    }
  }

  /** Linking store (#8981), injected by Spring; {@code null} disables linking/reresolution. */
  @Autowired(required = false)
  public void setAccountLinkService(IPSSsoAccountLinkService accountLinkService) {
    this.accountLinkService = accountLinkService;
  }

  @Override
  public String buildSpMetadata(String providerId, String baseUrl) throws PSSsoSamlException {
    SsoIdpConfig cfg = requireUsableSamlProvider(providerId, false);
    PSSsoSamlSpEndpoints endpoints;
    try {
      endpoints = PSSsoSamlSpEndpoints.forProvider(baseUrl, cfg.getId());
    } catch (IllegalArgumentException e) {
      throw new PSSsoSamlException(ErrorCode.CONFIG_ERROR, e.getMessage(), e);
    }
    // Primary plus staged secondary certificates (#9317): every configured SP certificate is
    // published as its own KeyDescriptor so the IdP can trust the staged key during rollover
    // before it becomes the active primary.
    List<String> signingCertBase64s =
        normalizeSpCertificates(
            cfg.effectiveSigningCertificates(),
            "SP signing certificate is not a valid X.509 certificate",
            "staged SP signing certificate is not a valid X.509 certificate");
    List<String> encryptionCertBase64s =
        normalizeSpCertificates(
            cfg.effectiveEncryptionCertificates(),
            "SP encryption certificate is not a valid X.509 certificate",
            "staged SP encryption certificate is not a valid X.509 certificate");
    StringBuilder sb = new StringBuilder(1024);
    sb.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
    sb.append("<md:EntityDescriptor xmlns:md=\"")
        .append(NS_SAML_METADATA)
        .append("\" entityID=\"")
        .append(escapeXml(endpoints.entityId()))
        .append("\">\n");
    String authnRequestsSigned = hasSpSigningPair(cfg) ? "true" : "false";
    sb.append("  <md:SPSSODescriptor AuthnRequestsSigned=\"")
        .append(authnRequestsSigned)
        .append("\" WantAssertionsSigned=\"true\"")
        .append(" protocolSupportEnumeration=\"")
        .append(NS_SAML_PROTOCOL)
        .append("\">\n");
    for (String signingCertBase64 : signingCertBase64s) {
      appendKeyDescriptor(sb, "signing", signingCertBase64);
    }
    // #9272: advertise the SP encryption certificate so the IdP can encrypt assertions to it.
    // #9317: a staged secondary encryption certificate is published the same way, so the IdP
    // may encrypt to either key while rollover is in flight.
    for (String encryptionCertBase64 : encryptionCertBase64s) {
      appendKeyDescriptor(sb, "encryption", encryptionCertBase64);
    }
    sb.append("    <md:SingleLogoutService Binding=\"")
        .append(BINDING_REDIRECT)
        .append("\" Location=\"")
        .append(escapeXml(endpoints.sloUrl()))
        .append("\"/>\n");
    sb.append("    <md:SingleLogoutService Binding=\"")
        .append(BINDING_POST)
        .append("\" Location=\"")
        .append(escapeXml(endpoints.sloUrl()))
        .append("\"/>\n");
    sb.append("    <md:NameIDFormat>")
        .append(escapeXml(cfg.effectiveNameIdFormat()))
        .append("</md:NameIDFormat>\n");
    sb.append("    <md:AssertionConsumerService Binding=\"")
        .append(BINDING_POST)
        .append("\" Location=\"")
        .append(escapeXml(endpoints.acsUrl()))
        .append("\" index=\"0\" isDefault=\"true\"/>\n");
    sb.append("  </md:SPSSODescriptor>\n");
    sb.append("</md:EntityDescriptor>\n");
    return sb.toString();
  }

  /**
   * Validates and base64-normalizes configured SP certificates (#9317) for SP metadata. The
   * first entry is the primary certificate; later entries are staged secondaries, each with
   * its own config-error message so an operator can tell which pair to fix.
   */
  private static List<String> normalizeSpCertificates(
      List<String> certificates, String primaryError, String secondaryError)
      throws PSSsoSamlException {
    List<String> out = new ArrayList<>();
    for (int i = 0; i < certificates.size(); i++) {
      String certificate = certificates.get(i);
      try {
        out.add(normalizeCertificateBase64(certificate));
        parseCertificate(certificate);
      } catch (CertificateException | IllegalArgumentException e) {
        throw new PSSsoSamlException(
            ErrorCode.CONFIG_ERROR, i == 0 ? primaryError : secondaryError, e);
      }
    }
    return out;
  }

  private static void appendKeyDescriptor(StringBuilder sb, String use, String certBase64) {
    sb.append("    <md:KeyDescriptor use=\"").append(use).append("\">\n");
    sb.append("      <ds:KeyInfo xmlns:ds=\"").append(NS_XMLDSIG).append("\">\n");
    sb.append("        <ds:X509Data><ds:X509Certificate>")
        .append(certBase64)
        .append("</ds:X509Certificate></ds:X509Data>\n");
    sb.append("      </ds:KeyInfo>\n");
    sb.append("    </md:KeyDescriptor>\n");
  }

  @Override
  public PSSsoSamlLoginStart startLogin(
      String providerId,
      String baseUrl,
      String postLoginRedirect,
      String locale,
      String binding)
      throws PSSsoSamlException {
    return startLogin(providerId, baseUrl, postLoginRedirect, locale, binding, null);
  }

  @Override
  public PSSsoSamlLoginStart startLogin(
      String providerId,
      String baseUrl,
      String postLoginRedirect,
      String locale,
      String binding,
      String linkingUserName)
      throws PSSsoSamlException {
    SsoIdpConfig cfg = requireUsableSamlProvider(providerId, true);
    PSSsoSamlSpEndpoints endpoints;
    try {
      endpoints = PSSsoSamlSpEndpoints.forProvider(baseUrl, cfg.getId());
    } catch (IllegalArgumentException e) {
      throw new PSSsoSamlException(ErrorCode.CONFIG_ERROR, e.getMessage(), e);
    }
    String ssoUrl = StringUtils.trimToNull(cfg.getSsoServiceUrl());
    if (ssoUrl == null || !isSafeServiceUrl(ssoUrl)) {
      throw new PSSsoSamlException(ErrorCode.CONFIG_ERROR, "IdP SSO URL is not allowed");
    }
    // Binding selection (#9219 follow-up): an explicit request binding wins; a blank one honors
    // the binding recorded for the stored SSO endpoint (set by metadata import, where POST and
    // Redirect Locations may differ), defaulting to Redirect for legacy/manual entries.
    boolean postBinding;
    if (StringUtils.isBlank(binding)) {
      postBinding = SsoIdpConfig.SAML_BINDING_POST.equalsIgnoreCase(cfg.getSsoServiceBinding());
    } else if ("post".equalsIgnoreCase(binding.trim())) {
      postBinding = true;
    } else if ("redirect".equalsIgnoreCase(binding.trim())) {
      postBinding = false;
    } else {
      throw new PSSsoSamlException(ErrorCode.INVALID_BINDING, "Unsupported SAML binding");
    }

    SamlSpSigner spSigner = resolveSpSigner(cfg);

    String requestId = "_" + randomToken(24);
    String relayState = randomToken(32);
    String issueInstant = clock.instant().toString();
    String authnRequest =
        buildAuthnRequestXml(
            requestId,
            issueInstant,
            ssoUrl,
            endpoints,
            cfg.effectiveNameIdFormat(),
            cfg.effectiveForceAuthn(),
            cfg.effectiveAuthnContextClassRef());

    String redirect = null;
    String html = null;
    try {
      if (postBinding) {
        String postXml =
            spSigner == null ? authnRequest : spSigner.signAuthnRequestXml(authnRequest);
        html = buildPostFormHtml(ssoUrl, postXml, relayState);
      } else {
        redirect = buildRedirectUrl(ssoUrl, authnRequest, relayState, spSigner);
      }
    } catch (RuntimeException e) {
      throw new PSSsoSamlException(
          ErrorCode.CONFIG_ERROR, "SAML AuthnRequest signing failed", e);
    }
    PSSsoSamlLoginState state =
        new PSSsoSamlLoginState(
            cfg.getId(),
            requestId,
            relayState,
            sanitizeRedirectTarget(postLoginRedirect),
            sanitizeLocale(locale),
            clock.millis(),
            StringUtils.trimToNull(linkingUserName));
    return new PSSsoSamlLoginStart(redirect, html, state);
  }

  @Override
  public PSSsoSamlLoginResult completeLogin(
      String providerId,
      String samlResponse,
      PSSsoSamlLoginState pendingState,
      String baseUrl)
      throws PSSsoSamlException {
    // IdP-initiated mode (#9363): a null pending state means no SP AuthnRequest is live for
    // this callback. That path is fail-closed — it proceeds only when the provider explicitly
    // opted in via allowIdpInitiated — and every other validation below (signature, Issuer,
    // Audience, Recipient, validity windows, replay) applies unchanged. A non-null pending
    // state keeps the exact historical SP-initiated contract.
    boolean idpInitiated = pendingState == null;
    Instant now = clock.instant();
    long nowMs = now.toEpochMilli();
    if (!idpInitiated) {
      requireMatchingPendingState(providerId, pendingState);
      requirePendingStateFreshness(pendingState, nowMs);
      requirePendingStateIdentifiers(pendingState);
    }
    requireNonBlankProviderId(providerId);
    SsoIdpConfig cfg = requireUsableSamlProvider(providerId, true);
    if (idpInitiated && !cfg.effectiveAllowIdpInitiated()) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_STATE,
          "Unsolicited SAML responses are not enabled for this identity provider");
    }
    PSSsoSamlSpEndpoints endpoints = resolveSpEndpoints(baseUrl, cfg);
    List<X509Certificate> idpCerts = requireIdpCertificates(cfg);

    Document doc =
        parseSecureXml(
            decodeBase64Limited(
                samlResponse,
                MAX_BASE64_CHARS,
                MAX_XML_BYTES,
                ErrorCode.INVALID_RESPONSE));
    Element response = doc.getDocumentElement();
    requireValidResponseEnvelope(response, endpoints, pendingState, idpInitiated);
    Element assertion =
        resolveAssertion(doc, response, cfg, idpCerts);

    validateIssuer(response, assertion, cfg.getEntityId());
    NameIdExtraction nameIdExtraction = extractNameId(assertion);
    Map<String, List<String>> attributes = extractAttributes(assertion);
    String nameId = nameIdExtraction.nameId();
    // Stable-attribute account selection (#9422): a configured stable authenticated attribute
    // is resolved before any NameID/link-key mapping, so account selection, JIT naming, and
    // account linking use the stable attribute value and never an ephemeral NameID. Without
    // one configured, the NameID remains the selector exactly as before.
    String accountSelector = resolveAccountSelector(cfg, nameId, attributes);
    // Explicit account link wins (#8981, #9354): a linked (opaque) selector resolves to its CMS
    // user even when the selector itself is not a CMS user name, and a profile-linking
    // handshake (pending state carries the already-authenticated CMS user) resolves to that
    // user so the validated subject can be linked to it. Only the effective CMS user name
    // must match the USER_NAME pattern; an unlinked opaque subject is rejected cleanly here —
    // before replay recording and before any JIT provisioning could create an account named
    // by an opaque identifier. Email attributes never select a user.
    String linkedUserName = resolveLinkedUserName(cfg, accountSelector);
    // An IdP-initiated completion has no pending state, so it can never be a profile-linking
    // handshake (#9363): the effective name is the linked user or the account selector.
    String effectiveUserName =
        linkedUserName != null
            ? linkedUserName
            : pendingState != null && StringUtils.isNotBlank(pendingState.linkingUserName())
                ? pendingState.linkingUserName().trim()
                : accountSelector;
    if (!USER_NAME.matcher(effectiveUserName).matches()) {
      throw new PSSsoSamlException(ErrorCode.INVALID_NAME_ID, "SAML NameID is not usable");
    }
    long assertionExpiryMs =
        validateSubjectConfirmations(assertion, endpoints, pendingState, now, idpInitiated);
    long conditionsExpiryMs = validateConditions(assertion, endpoints, now);
    // #9317: a configured required AuthnContext must match the assertion before the replay
    // cache records the assertion id, so a mismatched assertion never burns its id.
    requireRequiredAuthnContext(cfg, assertion);
    long expiryMs = Math.max(assertionExpiryMs, conditionsExpiryMs);
    if (expiryMs > nowMs + MAX_ASSERTION_LIFETIME_MILLIS) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_CONDITIONS,
          "SAML Assertion validity exceeds the maximum accepted lifetime");
    }
    long cappedExpiry = expiryMs;
    String assertionId = requireAssertionId(assertion);
    boolean recorded;
    try {
      recorded = stateStore.insertAssertionIfAbsent(assertionId, cappedExpiry, nowMs);
    } catch (RuntimeException e) {
      // Fail closed (#9533): a shared-store outage must never admit an assertion whose replay
      // status is unknown. The assertion ID is not logged (account-identifying IdP data).
      log.error("SSO state store unavailable during SAML replay check; rejecting assertion", e);
      throw new PSSsoSamlException(
          ErrorCode.CONFIG_ERROR, "SAML Assertion replay check is unavailable", e);
    }
    if (!recorded) {
      throw new PSSsoSamlException(ErrorCode.REPLAY_DETECTED, "SAML Assertion was replayed");
    }

    String sessionIndex = extractSessionIndex(assertion);
    // No SSO-2011 audit here (#9363 Codex P2): the login-mode event is emitted by the
    // servlet layer only after the session (including any MFA challenge) completes, so an
    // abandoned MFA challenge never records a successful IdP-initiated login. The mode
    // travels on the result (and then the stamped session identity) to that point.
    return mapIdentity(
        cfg,
        effectiveUserName,
        attributes,
        nameId,
        accountSelector,
        sessionIndex,
        nameIdExtraction.nameIdFormat(),
        idpInitiated);
  }

  private static void requireMatchingPendingState(
      String providerId, PSSsoSamlLoginState pendingState) throws PSSsoSamlException {
    if (pendingState == null
        || StringUtils.isBlank(pendingState.providerId())
        || !StringUtils.equals(StringUtils.trimToEmpty(providerId), pendingState.providerId())) {
      throw new PSSsoSamlException(ErrorCode.INVALID_STATE, "Pending login state mismatch");
    }
  }

  private static void requirePendingStateFreshness(
      PSSsoSamlLoginState pendingState, long nowMs) throws PSSsoSamlException {
    long createdAt = pendingState.createdAtEpochMs();
    if (nowMs - createdAt > IPSSsoSamlLoginService.LOGIN_STATE_TTL_MILLIS
        || createdAt - nowMs > IPSSsoSamlLoginService.CLOCK_SKEW_MILLIS) {
      throw new PSSsoSamlException(ErrorCode.INVALID_STATE, "Pending login state expired");
    }
  }

  private static void requirePendingStateIdentifiers(PSSsoSamlLoginState pendingState)
      throws PSSsoSamlException {
    if (StringUtils.isBlank(pendingState.requestId())
        || !REQUEST_ID.matcher(pendingState.requestId()).matches()
        || StringUtils.isBlank(pendingState.relayState())
        || !RELAY_STATE.matcher(pendingState.relayState()).matches()) {
      throw new PSSsoSamlException(ErrorCode.INVALID_STATE, "Pending login state is incomplete");
    }
  }

  private static void requireNonBlankProviderId(String providerId) throws PSSsoSamlException {
    if (StringUtils.isBlank(providerId)) {
      throw new PSSsoSamlException(ErrorCode.PROVIDER_NOT_FOUND, "Provider id is required");
    }
  }

  private static PSSsoSamlSpEndpoints resolveSpEndpoints(String baseUrl, SsoIdpConfig cfg)
      throws PSSsoSamlException {
    try {
      return PSSsoSamlSpEndpoints.forProvider(baseUrl, cfg.getId());
    } catch (IllegalArgumentException e) {
      throw new PSSsoSamlException(ErrorCode.CONFIG_ERROR, e.getMessage(), e);
    }
  }

  /**
   * Trusted IdP signing certificates for rollover (#9193): the primary certificate plus any
   * additional staged certificates. Unparseable entries are skipped when at least one trusted
   * certificate parses; when none parse (or none are configured) the provider is a config error.
   */
  private static List<X509Certificate> requireIdpCertificates(SsoIdpConfig cfg)
      throws PSSsoSamlException {
    List<String> effective = cfg.effectiveIdpCertificates();
    if (effective.isEmpty()) {
      throw new PSSsoSamlException(
          ErrorCode.CONFIG_ERROR, "SAML identity provider configuration is incomplete");
    }
    List<X509Certificate> certs = new ArrayList<>();
    for (String raw : effective) {
      try {
        certs.add(parseCertificate(raw));
      } catch (CertificateException | IllegalArgumentException e) {
        log.debug("Skipping unparseable IdP signing certificate during rollover verification");
      }
    }
    if (certs.isEmpty()) {
      throw new PSSsoSamlException(
          ErrorCode.CONFIG_ERROR,
          "IdP signing certificates are not valid X.509 certificates");
    }
    return certs;
  }

  private static void requireValidResponseEnvelope(
      Element response,
      PSSsoSamlSpEndpoints endpoints,
      PSSsoSamlLoginState pendingState,
      boolean idpInitiated)
      throws PSSsoSamlException {
    if (!isElement(response, NS_SAML_PROTOCOL, "Response")) {
      throw new PSSsoSamlException(ErrorCode.INVALID_RESPONSE, "SAML payload is not a Response");
    }
    if (!"2.0".equals(StringUtils.trimToEmpty(response.getAttribute("Version")))) {
      throw new PSSsoSamlException(ErrorCode.INVALID_RESPONSE, "Unsupported SAML version");
    }
    if (!endpoints.acsUrl().equals(StringUtils.trimToEmpty(response.getAttribute("Destination")))) {
      throw new PSSsoSamlException(ErrorCode.INVALID_DESTINATION, "SAML Destination mismatch");
    }
    String responseInResponseTo = StringUtils.trimToNull(response.getAttribute("InResponseTo"));
    if (responseInResponseTo != null) {
      // #9363: an unsolicited response that nevertheless claims to answer a request is
      // rejected — with no live pending request it can never match. SP-initiated keeps the
      // exact correlation check against the pending AuthnRequest ID.
      if (idpInitiated
          || !constantTimeEquals(responseInResponseTo, pendingState.requestId())) {
        throw new PSSsoSamlException(
            ErrorCode.INVALID_IN_RESPONSE_TO, "SAML Response InResponseTo mismatch");
      }
    }
    requireSuccessStatus(response);
  }

  private static Element requireSingleAssertion(Document doc, Element response)
      throws PSSsoSamlException {
    List<Element> assertions = childElements(response, NS_SAML_ASSERTION, "Assertion");
    List<Element> encrypted =
        childElements(response, NS_SAML_ASSERTION, "EncryptedAssertion");
    NodeList allAssertions = doc.getElementsByTagNameNS(NS_SAML_ASSERTION, "Assertion");
    NodeList allEncrypted =
        doc.getElementsByTagNameNS(NS_SAML_ASSERTION, "EncryptedAssertion");
    if (assertions.size() != 1 || allAssertions.getLength() != 1 || !encrypted.isEmpty()
        || allEncrypted.getLength() != 0) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_RESPONSE, "SAML Response must contain exactly one Assertion");
    }
    rejectDuplicateIds(doc);
    return assertions.get(0);
  }

  /**
   * Resolve the single assertion from a Response, decrypting an {@code EncryptedAssertion} when
   * present (#9272). Ordering is security-critical: a Response signature covers the encrypted
   * form, so it is verified <em>before</em> decryption replaces the element; the Assertion
   * signature (inside the encrypted content) is verified <em>after</em> the decrypted assertion
   * is installed. At least one of the two signatures must be present and valid, exactly as for
   * plaintext assertions. Decrypted bytes go through the same XXE-hardened parse as the outer
   * document, must be a single Assertion element, and must not duplicate any outer ID.
   */
  private Element resolveAssertion(
      Document doc, Element response, SsoIdpConfig cfg, List<X509Certificate> idpCerts)
      throws PSSsoSamlException {
    List<Element> encrypted =
        childElements(response, NS_SAML_ASSERTION, "EncryptedAssertion");
    if (encrypted.isEmpty()) {
      Element assertion = requireSingleAssertion(doc, response);
      verifySignatures(doc, response, assertion, idpCerts);
      return assertion;
    }
    List<Element> assertions = childElements(response, NS_SAML_ASSERTION, "Assertion");
    NodeList allAssertions = doc.getElementsByTagNameNS(NS_SAML_ASSERTION, "Assertion");
    NodeList allEncrypted =
        doc.getElementsByTagNameNS(NS_SAML_ASSERTION, "EncryptedAssertion");
    if (encrypted.size() != 1 || !assertions.isEmpty() || allAssertions.getLength() != 0
        || allEncrypted.getLength() != 1) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_RESPONSE,
          "SAML Response must contain exactly one Assertion or EncryptedAssertion");
    }
    rejectDuplicateIds(doc);
    boolean responseSigned = verifyResponseSignatureIfPresent(doc, response, idpCerts);

    SamlAssertionDecryptor decryptor;
    try {
      decryptor = SamlAssertionDecryptor.resolveForProvider(cfg, configAdaptor);
    } catch (IllegalArgumentException e) {
      throw new PSSsoSamlException(
          ErrorCode.CONFIG_ERROR, "SP encryption key pair is not usable", e);
    }
    if (decryptor == null) {
      throw new PSSsoSamlException(
          ErrorCode.CONFIG_ERROR,
          "SAML EncryptedAssertion received but no SP encryption key pair is configured");
    }
    byte[] decrypted = decryptor.decrypt(encrypted.get(0));
    Document plainDoc = parseSecureXml(decrypted);
    Element plainAssertion = plainDoc.getDocumentElement();
    if (!isElement(plainAssertion, NS_SAML_ASSERTION, "Assertion")
        || plainDoc.getElementsByTagNameNS(NS_SAML_ASSERTION, "Assertion").getLength() != 1
        || plainDoc.getElementsByTagNameNS(NS_SAML_ASSERTION, "EncryptedAssertion").getLength()
            != 0) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_RESPONSE,
          "Decrypted SAML assertion is not a single Assertion element");
    }
    Element assertion = (Element) doc.importNode(plainAssertion, true);
    response.replaceChild(assertion, encrypted.get(0));
    rejectDuplicateIds(doc);
    verifyAssertionSignature(doc, assertion, idpCerts, responseSigned);
    return assertion;
  }

  /** Verify the Response signature over the as-received (possibly encrypted) form, if present. */
  private static boolean verifyResponseSignatureIfPresent(
      Document doc, Element response, List<X509Certificate> idpCerts)
      throws PSSsoSamlException {
    List<Element> responseSigs = childElements(response, NS_XMLDSIG, "Signature");
    if (responseSigs.size() > 1) {
      throw new PSSsoSamlException(ErrorCode.INVALID_SIGNATURE, "Multiple SAML signatures found");
    }
    if (responseSigs.isEmpty()) {
      return false;
    }
    verifyWithAnyTrustedKey(doc, responseSigs.get(0), response, "Response", idpCerts);
    return true;
  }

  /**
   * Verify the decrypted Assertion signature. When the Response was already verified over the
   * encrypted form, an unsigned assertion is acceptable; otherwise the assertion signature is
   * the required trust root.
   */
  private static void verifyAssertionSignature(
      Document doc, Element assertion, List<X509Certificate> idpCerts, boolean responseSigned)
      throws PSSsoSamlException {
    List<Element> assertionSigs = childElements(assertion, NS_XMLDSIG, "Signature");
    if (assertionSigs.size() > 1) {
      throw new PSSsoSamlException(ErrorCode.INVALID_SIGNATURE, "Multiple SAML signatures found");
    }
    if (assertionSigs.isEmpty()) {
      if (!responseSigned) {
        throw new PSSsoSamlException(
            ErrorCode.INVALID_SIGNATURE, "SAML Response or Assertion is not signed");
      }
      return;
    }
    verifyWithAnyTrustedKey(doc, assertionSigs.get(0), assertion, "Assertion", idpCerts);
  }

  private static String requireAssertionId(Element assertion) throws PSSsoSamlException {
    String assertionId = StringUtils.trimToEmpty(assertion.getAttribute("ID"));
    if (assertionId.isEmpty()) {
      throw new PSSsoSamlException(ErrorCode.INVALID_RESPONSE, "SAML Assertion ID is missing");
    }
    return assertionId;
  }

  /**
   * Enforces the configured required authentication context (#9317): when {@code
   * authnContextClassRef} is set, at least one {@code AuthnContextClassRef} value in the
   * assertion's {@code AuthnStatement} must equal it exactly. Assertions without an
   * {@code AuthnStatement} (or without a class reference) never satisfy a requirement.
   */
  private static void requireRequiredAuthnContext(SsoIdpConfig cfg, Element assertion)
      throws PSSsoSamlException {
    String required = cfg.effectiveAuthnContextClassRef();
    if (required == null) {
      return;
    }
    if (!extractAuthnContextClassRefs(assertion).contains(required)) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_RESPONSE,
          "SAML assertion AuthnContext does not match the required authentication context");
    }
  }

  private static List<String> extractAuthnContextClassRefs(Element assertion) {
    List<String> out = new ArrayList<>();
    for (Element statement : childElements(assertion, NS_SAML_ASSERTION, "AuthnStatement")) {
      for (Element context : childElements(statement, NS_SAML_ASSERTION, "AuthnContext")) {
        for (Element classRef :
            childElements(context, NS_SAML_ASSERTION, "AuthnContextClassRef")) {
          String value = StringUtils.trimToNull(classRef.getTextContent());
          if (value != null) {
            out.add(value);
          }
        }
      }
    }
    return out;
  }

  private static String extractSessionIndex(Element assertion) {
    List<Element> statements = childElements(assertion, NS_SAML_ASSERTION, "AuthnStatement");
    if (statements.isEmpty()) {
      return null;
    }
    return StringUtils.trimToNull(statements.get(0).getAttribute("SessionIndex"));
  }

  /**
   * Resolves the authenticated account selector for this assertion (#9422). When the provider
   * configures a stable attribute, the assertion must carry exactly one usable value for that
   * attribute: it is the account-link key, the JIT/user-name candidate, and the auto-link
   * subject, so an ephemeral or opaque NameID never selects or names a CMS account. Missing,
   * ambiguous, or unusable values fail closed. Email attributes are refused outright (email
   * attributes never select a user) as defense in depth for unvalidated registry entries.
   * Without a configured stable attribute the NameID remains the selector, unchanged.
   */
  private static String resolveAccountSelector(
      SsoIdpConfig cfg, String nameId, Map<String, List<String>> attributes)
      throws PSSsoSamlException {
    String stableAttribute = cfg.effectiveStableAttribute();
    if (stableAttribute == null) {
      return nameId;
    }
    if (SsoIdpConfigAdaptor.isEmailAttributeName(stableAttribute)) {
      throw new PSSsoSamlException(
          ErrorCode.CONFIG_ERROR,
          "SAML stable attribute must not be an email attribute");
    }
    // SAML attribute names are case-sensitive: select by the exact configured name only.
    // The case-insensitive helper used for role/profile attributes would let a differently
    // named attribute (e.g. UID for uid) select an account the administrator did not configure.
    List<String> rawValues = attributes.get(stableAttribute);
    Set<String> distinctValues = new LinkedHashSet<>();
    if (rawValues != null) {
      for (String raw : rawValues) {
        String value = StringUtils.trimToNull(raw);
        if (value != null) {
          distinctValues.add(value);
        }
      }
    }
    if (distinctValues.size() != 1) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_NAME_ID,
          "SAML stable attribute is missing or ambiguous");
    }
    String value = distinctValues.iterator().next();
    if (value.length() > MAX_NAME_ID_LENGTH
        || value.chars().anyMatch(c -> c < 0x20 || c == 0x7F)) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_NAME_ID, "SAML stable attribute is not usable");
    }
    return value;
  }

  private String resolveLinkedUserName(SsoIdpConfig cfg, String subject) {
    if (accountLinkService == null || StringUtils.isBlank(subject)) {
      return null;
    }
    try {
      return accountLinkService.resolveLinkedUserName(cfg.getId().trim(), subject.trim()).orElse(null);
    } catch (RuntimeException e) {
      log.warn(
          "SAML account-link lookup failed, falling back to selector mapping: {}",
          e.getMessage());
      return null;
    }
  }

  private SsoIdpConfig requireUsableSamlProvider(String providerId, boolean requireEnabled)
      throws PSSsoSamlException {
    String id = StringUtils.trimToEmpty(providerId);
    if (id.isEmpty() || !PROVIDER_ID.matcher(id).matches()) {
      throw new PSSsoSamlException(ErrorCode.PROVIDER_NOT_FOUND, "Invalid provider id");
    }
    Optional<SsoIdpConfig> found;
    try {
      found = configAdaptor.findSamlConfigForLogin(id);
    } catch (IllegalArgumentException e) {
      throw new PSSsoSamlException(ErrorCode.PROVIDER_NOT_FOUND, "Invalid provider id", e);
    } catch (RuntimeException e) {
      throw new PSSsoSamlException(
          ErrorCode.CONFIG_ERROR, "Identity provider configuration unavailable", e);
    }
    SsoIdpConfig cfg = found == null ? null : found.orElse(null);
    if (cfg == null) {
      throw new PSSsoSamlException(ErrorCode.PROVIDER_NOT_FOUND, "Identity provider not found");
    }
    if (cfg.getType() != SsoProviderType.SAML) {
      throw new PSSsoSamlException(
          ErrorCode.PROVIDER_UNSUPPORTED, "Identity provider is not a SAML provider");
    }
    if (requireEnabled && !Boolean.TRUE.equals(cfg.getEnabled())) {
      throw new PSSsoSamlException(
          ErrorCode.PROVIDER_DISABLED, "Identity provider is not enabled for sign-in");
    }
    if (StringUtils.isBlank(cfg.getEntityId())
        || StringUtils.isBlank(cfg.getSsoServiceUrl())
        || cfg.effectiveIdpCertificates().isEmpty()) {
      throw new PSSsoSamlException(
          ErrorCode.CONFIG_ERROR, "SAML identity provider configuration is incomplete");
    }
    if (!isSafeServiceUrl(cfg.getSsoServiceUrl())) {
      throw new PSSsoSamlException(ErrorCode.CONFIG_ERROR, "IdP SSO URL is not allowed");
    }
    return cfg;
  }

  private static String buildAuthnRequestXml(
      String requestId,
      String issueInstant,
      String ssoUrl,
      PSSsoSamlSpEndpoints endpoints,
      String nameIdFormat,
      boolean forceAuthn,
      String authnContextClassRef) {
    // #9317: with the historical defaults (unspecified format, no ForceAuthn, no required
    // context) the emitted shape is unchanged; configured values only add the ForceAuthn
    // attribute and the RequestedAuthnContext element.
    StringBuilder sb = new StringBuilder(512);
    sb.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>");
    sb.append("<samlp:AuthnRequest xmlns:samlp=\"")
        .append(NS_SAML_PROTOCOL)
        .append("\" xmlns:saml=\"")
        .append(NS_SAML_ASSERTION)
        .append("\" ID=\"")
        .append(escapeXml(requestId))
        .append("\" Version=\"2.0\" IssueInstant=\"")
        .append(escapeXml(issueInstant))
        .append("\" Destination=\"")
        .append(escapeXml(ssoUrl))
        .append("\" ProtocolBinding=\"")
        .append(BINDING_POST)
        .append("\" AssertionConsumerServiceURL=\"")
        .append(escapeXml(endpoints.acsUrl()))
        .append("\"");
    if (forceAuthn) {
      sb.append(" ForceAuthn=\"true\"");
    }
    sb.append("><saml:Issuer>")
        .append(escapeXml(endpoints.entityId()))
        .append("</saml:Issuer><samlp:NameIDPolicy Format=\"")
        .append(escapeXml(nameIdFormat))
        .append("\"");
    // SAML 2.0 Errata E14 (§3.4.1.1): AllowCreate MUST NOT be used with the transient
    // NameID format (a conforming IdP may reject it with InvalidNameIDPolicy), so it is
    // omitted for transient and emitted as true for every other format. Transient is accepted
    // on save only with a configured stable attribute (#9416 — account selection then uses
    // the stable attribute, never the ephemeral NameID); this branch also remains
    // protocol-correct defense for legacy/hand-edited stored entries.
    if (!SsoIdpConfig.NAMEID_FORMAT_TRANSIENT.equals(nameIdFormat)) {
      sb.append(" AllowCreate=\"true\"");
    }
    sb.append("/>");
    if (authnContextClassRef != null) {
      sb.append("<samlp:RequestedAuthnContext Comparison=\"exact\">")
          .append("<saml:AuthnContextClassRef>")
          .append(escapeXml(authnContextClassRef))
          .append("</saml:AuthnContextClassRef></samlp:RequestedAuthnContext>");
    }
    sb.append("</samlp:AuthnRequest>");
    return sb.toString();
  }

  private static String buildRedirectUrl(
      String ssoUrl, String authnRequestXml, String relayState, SamlSpSigner spSigner) {
    String encodedRequest =
        URLEncoder.encode(deflateAndBase64(authnRequestXml), StandardCharsets.UTF_8)
            .replace("+", "%20");
    String encodedRelay =
        URLEncoder.encode(relayState, StandardCharsets.UTF_8).replace("+", "%20");
    String separator = ssoUrl.indexOf('?') >= 0 ? "&" : "?";
    String query = "SAMLRequest=" + encodedRequest + "&RelayState=" + encodedRelay;
    if (spSigner != null) {
      query = spSigner.appendRedirectSignature(query);
    }
    return ssoUrl + separator + query;
  }

  private static boolean hasSpSigningPair(SsoIdpConfig cfg) {
    return StringUtils.isNotBlank(cfg.getSigningCertificate())
        && Boolean.TRUE.equals(cfg.getSigningPrivateKeyConfigured());
  }

  /** Resolve the SP request signer; {@code null} keeps the unsigned posture when unconfigured. */
  private SamlSpSigner resolveSpSigner(SsoIdpConfig cfg) throws PSSsoSamlException {
    try {
      return SamlSpSigner.resolveForProvider(cfg, configAdaptor);
    } catch (IllegalArgumentException e) {
      throw new PSSsoSamlException(
          ErrorCode.CONFIG_ERROR, "SP signing key pair is not usable", e);
    }
  }

  private static String deflateAndBase64(String xml) {
    byte[] input = xml.getBytes(StandardCharsets.UTF_8);
    Deflater deflater = new Deflater(Deflater.DEFAULT_COMPRESSION, true);
    try {
      deflater.setInput(input);
      deflater.finish();
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      byte[] buffer = new byte[512];
      while (!deflater.finished()) {
        int count = deflater.deflate(buffer);
        out.write(buffer, 0, count);
      }
      return Base64.getEncoder().encodeToString(out.toByteArray());
    } finally {
      deflater.end();
    }
  }

  private static String buildPostFormHtml(
      String ssoUrl, String authnRequestXml, String relayState) {
    String encodedRequest =
        Base64.getEncoder().encodeToString(authnRequestXml.getBytes(StandardCharsets.UTF_8));
    return "<!DOCTYPE html><html><head><meta charset=\"UTF-8\">"
        + "<title>SAML 2.0 Sign-in</title></head>"
        + "<body onload=\"document.forms[0].submit()\">"
        + "<noscript><p>JavaScript is required to continue SAML sign-in.</p></noscript>"
        + "<form method=\"post\" action=\""
        + escapeXml(ssoUrl)
        + "\">"
        + "<input type=\"hidden\" name=\"SAMLRequest\" value=\""
        + escapeXml(encodedRequest)
        + "\"/>"
        + "<input type=\"hidden\" name=\"RelayState\" value=\""
        + escapeXml(relayState)
        + "\"/>"
        + "<noscript><button type=\"submit\">Continue</button></noscript>"
        + "</form></body></html>";
  }

  private static void requireSuccessStatus(Element response) throws PSSsoSamlException {
    List<Element> statuses = childElements(response, NS_SAML_PROTOCOL, "Status");
    if (statuses.isEmpty()) {
      throw new PSSsoSamlException(ErrorCode.INVALID_RESPONSE, "SAML Status is missing");
    }
    List<Element> codes = childElements(statuses.get(0), NS_SAML_PROTOCOL, "StatusCode");
    if (codes.isEmpty()
        || !STATUS_SUCCESS.equals(StringUtils.trimToEmpty(codes.get(0).getAttribute("Value")))) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_RESPONSE, "SAML Response status is not Success");
    }
  }

  private static void rejectDuplicateIds(Document doc) throws PSSsoSamlException {
    Set<String> seen = new LinkedHashSet<>();
    collectAndCheckIds(doc.getDocumentElement(), seen);
  }

  private static void collectAndCheckIds(Element element, Set<String> seen)
      throws PSSsoSamlException {
    if (element.hasAttribute("ID")) {
      String id = StringUtils.trimToEmpty(element.getAttribute("ID"));
      if (id.isEmpty() || !seen.add(id)) {
        throw new PSSsoSamlException(
            ErrorCode.INVALID_RESPONSE, "SAML document contains an empty or duplicate ID");
      }
    }
    for (Node child = element.getFirstChild(); child != null; child = child.getNextSibling()) {
      if (child.getNodeType() == Node.ELEMENT_NODE) {
        collectAndCheckIds((Element) child, seen);
      }
    }
  }

  private static void verifySignatures(
      Document doc, Element response, Element assertion, List<X509Certificate> idpCerts)
      throws PSSsoSamlException {
    List<Element> assertionSigs = childElements(assertion, NS_XMLDSIG, "Signature");
    List<Element> responseSigs = childElements(response, NS_XMLDSIG, "Signature");
    if (assertionSigs.size() > 1 || responseSigs.size() > 1) {
      throw new PSSsoSamlException(ErrorCode.INVALID_SIGNATURE, "Multiple SAML signatures found");
    }
    if (assertionSigs.isEmpty() && responseSigs.isEmpty()) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_SIGNATURE, "SAML Response or Assertion is not signed");
    }
    // Rollover (#9193 + #9219 follow-up): each present signature must independently validate
    // under some trusted certificate (active or staged). Assertion and Response signatures may
    // legitimately be made with different rollover keys (e.g. Assertion with the staged key,
    // Response re-signed with the active key), so requiring one shared key wrongly rejects
    // valid mixed-key responses; unknown certificates never validate either signature.
    if (!assertionSigs.isEmpty()) {
      verifyWithAnyTrustedKey(
          doc, assertionSigs.get(0), assertion, "Assertion", idpCerts);
    }
    if (!responseSigs.isEmpty()) {
      verifyWithAnyTrustedKey(doc, responseSigs.get(0), response, "Response", idpCerts);
    }
  }

  /** Validate one signature element against the first trusted certificate whose key verifies it. */
  private static void verifyWithAnyTrustedKey(
      Document doc,
      Element signatureElement,
      Element signedRoot,
      String rootName,
      List<X509Certificate> idpCerts)
      throws PSSsoSamlException {
    PSSsoSamlException lastFailure = null;
    boolean anyKey = false;
    for (X509Certificate cert : idpCerts) {
      PublicKey key = cert.getPublicKey();
      if (key == null) {
        continue;
      }
      anyKey = true;
      try {
        verifyOneSignature(doc, signatureElement, signedRoot, rootName, key);
        return;
      } catch (PSSsoSamlException e) {
        lastFailure = e;
      }
    }
    if (!anyKey) {
      throw new PSSsoSamlException(ErrorCode.CONFIG_ERROR, "IdP certificate has no public key");
    }
    throw lastFailure != null
        ? lastFailure
        : new PSSsoSamlException(
            ErrorCode.INVALID_SIGNATURE, "SAML XML signature validation failed");
  }

  private static void verifyOneSignature(
      Document doc, Element signatureElement, Element signedRoot, String rootName, PublicKey key)
      throws PSSsoSamlException {
    String rootId = StringUtils.trimToEmpty(signedRoot.getAttribute("ID"));
    if ("Assertion".equals(rootName) && rootId.isEmpty()) {
      throw new PSSsoSamlException(ErrorCode.INVALID_SIGNATURE, "Signed Assertion has no ID");
    }
    try {
      DOMValidateContext context = new DOMValidateContext(key, signatureElement);
      context.setProperty("org.jcp.xml.dsig.secureValidation", Boolean.TRUE);
      registerIds(doc.getDocumentElement(), context);
      XMLSignatureFactory factory = XMLSignatureFactory.getInstance("DOM");
      XMLSignature signature = factory.unmarshalXMLSignature(context);
      validateAlgorithmsAndReferences(signature, signedRoot, rootName, rootId);
      boolean valid = signature.validate(context);
      if (!valid) {
        throw new PSSsoSamlException(
            ErrorCode.INVALID_SIGNATURE, "SAML XML signature validation failed");
      }
    } catch (PSSsoSamlException e) {
      throw e;
    } catch (Exception e) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_SIGNATURE, "SAML XML signature could not be validated", e);
    }
  }

  private static void registerIds(Element element, DOMValidateContext context) {
    if (element.hasAttribute("ID")) {
      context.setIdAttributeNS(element, null, "ID");
    }
    for (Node child = element.getFirstChild(); child != null; child = child.getNextSibling()) {
      if (child.getNodeType() == Node.ELEMENT_NODE) {
        registerIds((Element) child, context);
      }
    }
  }

  private static void validateAlgorithmsAndReferences(
      XMLSignature signature, Element signedRoot, String rootName, String rootId)
      throws PSSsoSamlException {
    SignedInfo signedInfo = requireSignedInfo(signature);
    requireAllowedSignatureMethod(signedInfo);
    for (Reference reference : requireReferences(signedInfo)) {
      validateReference(reference, signedRoot, rootName, rootId);
    }
  }

  private static SignedInfo requireSignedInfo(XMLSignature signature) throws PSSsoSamlException {
    SignedInfo signedInfo = signature.getSignedInfo();
    if (signedInfo == null) {
      throw new PSSsoSamlException(ErrorCode.INVALID_SIGNATURE, "SAML signature has no SignedInfo");
    }
    return signedInfo;
  }

  private static void requireAllowedSignatureMethod(SignedInfo signedInfo)
      throws PSSsoSamlException {
    if (!ALLOWED_SIGNATURE_METHODS.contains(signedInfo.getSignatureMethod().getAlgorithm())) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_SIGNATURE, "SAML signature algorithm is not allowed");
    }
  }

  private static List<Reference> requireReferences(SignedInfo signedInfo)
      throws PSSsoSamlException {
    List<Reference> references = signedInfo.getReferences();
    if (references == null || references.isEmpty()) {
      throw new PSSsoSamlException(ErrorCode.INVALID_SIGNATURE, "SAML signature has no reference");
    }
    return references;
  }

  private static void validateReference(
      Reference reference, Element signedRoot, String rootName, String rootId)
      throws PSSsoSamlException {
    requireAllowedDigestMethod(reference);
    requireAllowedTransforms(reference);
    validateReferenceUri(reference, signedRoot, rootName, rootId);
  }

  private static void requireAllowedDigestMethod(Reference reference)
      throws PSSsoSamlException {
    if (!ALLOWED_DIGEST_METHODS.contains(reference.getDigestMethod().getAlgorithm())) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_SIGNATURE, "SAML digest algorithm is not allowed");
    }
  }

  private static void requireAllowedTransforms(Reference reference) throws PSSsoSamlException {
    List<?> transforms = reference.getTransforms();
    if (transforms == null) {
      return;
    }
    for (Object transformObj : transforms) {
      if (!(transformObj instanceof Transform transform)
          || !ALLOWED_TRANSFORMS.contains(transform.getAlgorithm())) {
        throw new PSSsoSamlException(
            ErrorCode.INVALID_SIGNATURE, "SAML signature transform is not allowed");
      }
    }
  }

  private static void validateReferenceUri(
      Reference reference, Element signedRoot, String rootName, String rootId)
      throws PSSsoSamlException {
    String uri = StringUtils.defaultString(reference.getURI());
    if ("Assertion".equals(rootName)) {
      if (!uri.equals("#" + rootId)) {
        throw new PSSsoSamlException(
            ErrorCode.INVALID_SIGNATURE, "SAML Assertion signature reference mismatch");
      }
      return;
    }
    if (!isValidResponseReferenceUri(uri, signedRoot, rootId)) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_SIGNATURE, "SAML Response signature reference mismatch");
    }
  }

  private static boolean isValidResponseReferenceUri(
      String uri, Element signedRoot, String rootId) {
    return uri.isEmpty()
        || uri.equals("#" + rootId)
        || (signedRoot != null && uri.equals("#" + signedRoot.getAttribute("ID")));
  }

  private static void validateIssuer(
      Element response, Element assertion, String configuredEntityId)
      throws PSSsoSamlException {
    String expected = StringUtils.trimToEmpty(configuredEntityId);
    if (expected.isEmpty()) {
      throw new PSSsoSamlException(ErrorCode.CONFIG_ERROR, "IdP entityId is required");
    }
    List<Element> assertionIssuers = childElements(assertion, NS_SAML_ASSERTION, "Issuer");
    if (assertionIssuers.isEmpty()
        || !constantTimeEquals(textOf(assertionIssuers.get(0)), expected)) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_ISSUER, "SAML Assertion issuer does not match configured IdP");
    }
    List<Element> responseIssuers = childElements(response, NS_SAML_ASSERTION, "Issuer");
    if (!responseIssuers.isEmpty()
        && !constantTimeEquals(textOf(responseIssuers.get(0)), expected)) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_ISSUER, "SAML Response issuer does not match configured IdP");
    }
  }

  /**
   * Assertion NameID value plus its {@code Format} attribute (#9354): the format is preserved
   * into the login result/session identity so Single Logout emits the same format the IdP
   * asserted instead of a hardcoded {@code unspecified}.
   */
  private record NameIdExtraction(String nameId, String nameIdFormat) {}

  private static NameIdExtraction extractNameId(Element assertion) throws PSSsoSamlException {
    List<Element> subjects = childElements(assertion, NS_SAML_ASSERTION, "Subject");
    if (subjects.isEmpty()) {
      throw new PSSsoSamlException(ErrorCode.INVALID_NAME_ID, "SAML Subject is missing");
    }
    List<Element> nameIds = childElements(subjects.get(0), NS_SAML_ASSERTION, "NameID");
    if (nameIds.isEmpty()) {
      throw new PSSsoSamlException(ErrorCode.INVALID_NAME_ID, "SAML NameID is missing");
    }
    String nameId = textOf(nameIds.get(0));
    // Preserve the bounded opaque subject (#9354): persistent NameIDs (§8.3.7) commonly
    // contain '=' or '/' (e.g. base64 padding) and must survive to account-link resolution
    // in completeLogin, which validates the effective CMS user name separately. Only a
    // blank, overlong, or control-character-bearing subject is unusable at this stage.
    if (StringUtils.isBlank(nameId)
        || nameId.length() > MAX_NAME_ID_LENGTH
        || nameId.chars().anyMatch(c -> c < 0x20 || c == 0x7F)) {
      throw new PSSsoSamlException(ErrorCode.INVALID_NAME_ID, "SAML NameID is not usable");
    }
    String nameIdFormat = StringUtils.trimToNull(nameIds.get(0).getAttribute("Format"));
    return new NameIdExtraction(nameId, nameIdFormat);
  }

  private static long validateSubjectConfirmations(
      Element assertion,
      PSSsoSamlSpEndpoints endpoints,
      PSSsoSamlLoginState pendingState,
      Instant now,
      boolean idpInitiated)
      throws PSSsoSamlException {
    List<Element> subjects = childElements(assertion, NS_SAML_ASSERTION, "Subject");
    List<Element> confirmations =
        subjects.isEmpty()
            ? List.of()
            : childElements(subjects.get(0), NS_SAML_ASSERTION, "SubjectConfirmation");
    boolean sawBearer = false;
    boolean foundValid = false;
    long latestExpiryMs = 0;
    ErrorCode lastError = ErrorCode.INVALID_CONDITIONS;
    String lastMessage = "Bearer SubjectConfirmation is missing";
    for (Element confirmation : confirmations) {
      if (!CONFIRMATION_BEARER.equals(
          StringUtils.trimToEmpty(confirmation.getAttribute("Method")))) {
        continue;
      }
      sawBearer = true;
      List<Element> dataList =
          childElements(confirmation, NS_SAML_ASSERTION, "SubjectConfirmationData");
      if (dataList.isEmpty()) {
        lastError = ErrorCode.INVALID_CONDITIONS;
        lastMessage = "Bearer SubjectConfirmationData is missing";
        continue;
      }
      try {
        Instant notOnOrAfter =
            validateBearerConfirmation(dataList.get(0), endpoints, pendingState, now, idpInitiated);
        foundValid = true;
        latestExpiryMs =
            Math.max(
                latestExpiryMs,
                notOnOrAfter.toEpochMilli() + IPSSsoSamlLoginService.CLOCK_SKEW_MILLIS);
      } catch (PSSsoSamlException e) {
        // Multiple bearer SubjectConfirmation alternatives are allowed; accept only when at
        // least one alternative satisfies every check (SAML WebSSO profile).
        lastError = e.getErrorCode();
        lastMessage = e.getMessage();
      }
    }
    if (!foundValid) {
      throw new PSSsoSamlException(
          sawBearer ? lastError : ErrorCode.INVALID_CONDITIONS,
          sawBearer ? lastMessage : "Bearer SubjectConfirmation is missing");
    }
    return latestExpiryMs;
  }

  private static Instant validateBearerConfirmation(
      Element data,
      PSSsoSamlSpEndpoints endpoints,
      PSSsoSamlLoginState pendingState,
      Instant now,
      boolean idpInitiated)
      throws PSSsoSamlException {
    String recipient = StringUtils.trimToEmpty(data.getAttribute("Recipient"));
    if (!endpoints.acsUrl().equals(recipient)) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_RECIPIENT, "SAML SubjectConfirmation Recipient mismatch");
    }
    String inResponseTo = StringUtils.trimToEmpty(data.getAttribute("InResponseTo"));
    if (idpInitiated) {
      // #9363: unsolicited assertions must carry no InResponseTo at all. A non-empty value
      // claims a correlation this SP cannot honor, because no AuthnRequest is live — reject
      // even when IdP-initiated SSO is opted in (fail-closed correlation).
      if (!inResponseTo.isEmpty()) {
        throw new PSSsoSamlException(
            ErrorCode.INVALID_IN_RESPONSE_TO,
            "SAML InResponseTo must be absent for IdP-initiated responses");
      }
    } else if (!constantTimeEquals(inResponseTo, pendingState.requestId())) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_IN_RESPONSE_TO, "SAML InResponseTo does not match AuthnRequest");
    }
    Instant notOnOrAfter =
        parseInstant(data.getAttribute("NotOnOrAfter"), "SubjectConfirmationData NotOnOrAfter");
    if (!now.isBefore(notOnOrAfter.plusMillis(IPSSsoSamlLoginService.CLOCK_SKEW_MILLIS))) {
      throw new PSSsoSamlException(
          ErrorCode.EXPIRED_ASSERTION, "SAML SubjectConfirmation has expired");
    }
    String notBeforeRaw = StringUtils.trimToNull(data.getAttribute("NotBefore"));
    if (notBeforeRaw != null) {
      Instant notBefore = parseInstant(notBeforeRaw, "SubjectConfirmationData NotBefore");
      if (now.isBefore(notBefore.minusMillis(IPSSsoSamlLoginService.CLOCK_SKEW_MILLIS))) {
        throw new PSSsoSamlException(
            ErrorCode.NOT_YET_VALID, "SAML SubjectConfirmation is not yet valid");
      }
    }
    return notOnOrAfter;
  }

  private static long validateConditions(
      Element assertion, PSSsoSamlSpEndpoints endpoints, Instant now)
      throws PSSsoSamlException {
    List<Element> conditionsList = childElements(assertion, NS_SAML_ASSERTION, "Conditions");
    if (conditionsList.size() != 1) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_CONDITIONS, "SAML Assertion must contain one Conditions element");
    }
    Element conditions = conditionsList.get(0);
    String notBeforeRaw = StringUtils.trimToNull(conditions.getAttribute("NotBefore"));
    if (notBeforeRaw != null) {
      Instant notBefore = parseInstant(notBeforeRaw, "Conditions NotBefore");
      if (now.isBefore(notBefore.minusMillis(IPSSsoSamlLoginService.CLOCK_SKEW_MILLIS))) {
        throw new PSSsoSamlException(
            ErrorCode.NOT_YET_VALID, "SAML Assertion is not yet valid");
      }
    }
    Instant notOnOrAfter =
        parseInstant(conditions.getAttribute("NotOnOrAfter"), "Conditions NotOnOrAfter");
    if (!now.isBefore(notOnOrAfter.plusMillis(IPSSsoSamlLoginService.CLOCK_SKEW_MILLIS))) {
      throw new PSSsoSamlException(ErrorCode.EXPIRED_ASSERTION, "SAML Assertion has expired");
    }
    List<Element> restrictions =
        childElements(conditions, NS_SAML_ASSERTION, "AudienceRestriction");
    if (restrictions.isEmpty()) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_AUDIENCE, "SAML AudienceRestriction does not include this SP");
    }
    // SAML combines separate AudienceRestriction elements with AND; within one restriction the
    // Audience values are alternatives. Every restriction must include this SP.
    for (Element restriction : restrictions) {
      boolean matched = false;
      for (Element audience : childElements(restriction, NS_SAML_ASSERTION, "Audience")) {
        if (endpoints.entityId().equals(textOf(audience))) {
          matched = true;
          break;
        }
      }
      if (!matched) {
        throw new PSSsoSamlException(
            ErrorCode.INVALID_AUDIENCE, "SAML AudienceRestriction does not include this SP");
      }
    }
    return notOnOrAfter.toEpochMilli() + IPSSsoSamlLoginService.CLOCK_SKEW_MILLIS;
  }

  private static Map<String, List<String>> extractAttributes(Element assertion) {
    Map<String, List<String>> attributes = new LinkedHashMap<>();
    for (Element statement : childElements(assertion, NS_SAML_ASSERTION, "AttributeStatement")) {
      for (Element attribute : childElements(statement, NS_SAML_ASSERTION, "Attribute")) {
        String name = StringUtils.trimToNull(attribute.getAttribute("Name"));
        if (name == null) {
          continue;
        }
        List<String> values = new ArrayList<>();
        for (Element value : childElements(attribute, NS_SAML_ASSERTION, "AttributeValue")) {
          String text = textOf(value);
          if (StringUtils.isNotBlank(text)) {
            values.add(text);
          }
        }
        if (!values.isEmpty()) {
          attributes.computeIfAbsent(name, k -> new ArrayList<>()).addAll(values);
        }
      }
    }
    return attributes;
  }

  /** Role sets loaded from the CMS directory for one identity mapping (#9167). */
  private record RoleSets(List<String> allRoles, List<String> existingRoles) {}

  /** Load all + existing roles, wrapping directory failures as CONFIG_ERROR (#9167). */
  private RoleSets loadRoleSets(String userName) throws PSSsoSamlException {
    try {
      return new RoleSets(nullSafe(directory.allRoles()), nullSafe(directory.rolesForUser(userName)));
    } catch (RuntimeException e) {
      throw new PSSsoSamlException(
          ErrorCode.CONFIG_ERROR, "CMS role directory lookup failed", e);
    }
  }

  /**
   * Sync roles for an existing CMS account (#9167): ADDITIVE (default) only adds mapped roles;
   * AUTHORITATIVE also revokes roles this provider maps that the IdP no longer asserts,
   * preserving local Admin and non-mapped local roles (see SsoRoleSync, #9316). The
   * authoritative-empty guardrail denies sign-in instead of persisting a roleless account.
   * Persisted only when the final set differs, then audited.
   */
  private List<String> syncExistingUserRoles(
      SsoIdpConfig cfg,
      String userName,
      List<String> allRoles,
      List<String> existingRoles,
      List<String> mappedRoles)
      throws PSSsoSamlException {
    List<String> finalRoles =
        SsoRoleSync.syncRoles(
            SsoRoleSync.effectiveMode(cfg),
            existingRoles,
            mappedRoles,
            SsoRoleSync.mappableRoleKeys(cfg.getClaimRoleMappings(), allRoles));
    if (SsoRoleSync.isAuthoritative(cfg) && finalRoles.isEmpty()) {
      // Guardrail: never persist an empty role set or strip the account roleless on an
      // IdP-side removal of every mapped group; deny sign-in instead (existing roles in
      // the CMS directory are left untouched).
      log.warn(
          "SAML authoritative role sync for {} would leave the account roleless; denying sign-in",
          userName);
      throw new PSSsoSamlException(
          ErrorCode.NO_ROLES,
          "Authoritative SSO role sync would leave this account without any CMS role");
    }
    if (!sameRoleSet(existingRoles, finalRoles)) {
      try {
        directory.setUserRoles(userName, finalRoles);
      } catch (RuntimeException e) {
        throw new PSSsoSamlException(
            ErrorCode.CONFIG_ERROR, "Failed to update CMS roles for SAML user", e);
      }
      auditRoleSync(cfg, userName, existingRoles, finalRoles, "saml");
    }
    return finalRoles;
  }

  /**
   * JIT-provision a new CMS account with the mapped roles (#9167): denied when JIT is disabled
   * or no role is mapped; email/display-name stores are best-effort (logged and skipped) while
   * the role write is required. Audited after provisioning.
   */
  private void provisionNewUser(
      SsoIdpConfig cfg, String userName, Map<String, List<String>> attributes, List<String> mappedRoles)
      throws PSSsoSamlException {
    if (!Boolean.TRUE.equals(cfg.getJitProvisioningEnabled())) {
      throw new PSSsoSamlException(
          ErrorCode.PROVISIONING_DENIED,
          "No CMS account exists and JIT provisioning is disabled");
    }
    if (mappedRoles.isEmpty()) {
      throw new PSSsoSamlException(
          ErrorCode.NO_ROLES, "No CMS role is mapped for this identity");
    }
    try {
      directory.setUserRoles(userName, mappedRoles);
      String email = firstAttribute(attributes, SsoIdpConfigAdaptor.EMAIL_ATTRIBUTES);
      if (email != null && EMAIL.matcher(email).matches()) {
        try {
          directory.setUserEmail(userName, email);
        } catch (RuntimeException e) {
          log.debug("SAML JIT email store skipped for {}: {}", userName, e.getMessage());
        }
      }
      String displayName = firstAttribute(attributes, DISPLAY_NAME_ATTRIBUTES);
      if (displayName != null) {
        try {
          directory.setUserDisplayName(userName, displayName);
        } catch (RuntimeException e) {
          log.debug("SAML JIT display name store skipped for {}: {}", userName, e.getMessage());
        }
      }
    } catch (RuntimeException e) {
      throw new PSSsoSamlException(
          ErrorCode.CONFIG_ERROR, "Failed to provision CMS roles for SAML user", e);
    }
    auditJitProvisioned(cfg, userName, mappedRoles, "saml");
  }

  private PSSsoSamlLoginResult mapIdentity(
      SsoIdpConfig cfg,
      String userName,
      Map<String, List<String>> attributes,
      String nameId,
      String linkSubject,
      String sessionIndex,
      String nameIdFormat,
      boolean idpInitiated)
      throws PSSsoSamlException {
    RoleSets roleSets = loadRoleSets(userName);
    List<String> mappedRoles =
        canonicalRoles(cfg.getClaimRoleMappings(), attributes, roleSets.allRoles());
    List<String> finalRoles;
    if (!roleSets.existingRoles().isEmpty()) {
      finalRoles =
          syncExistingUserRoles(
              cfg, userName, roleSets.allRoles(), roleSets.existingRoles(), mappedRoles);
    } else {
      provisionNewUser(cfg, userName, attributes, mappedRoles);
      finalRoles = mappedRoles;
    }
    if (finalRoles.isEmpty()) {
      throw new PSSsoSamlException(ErrorCode.NO_ROLES, "No CMS role is assigned for this user");
    }
    // Record the (provider, selector) subject link (#8981, #9422). The selector is the
    // configured stable attribute value when set, otherwise the NameID — never an email
    // attribute — so this is bookkeeping for a subject-proven sign-in, not an email-collision
    // link. The asserted NameID stays the result subject for Single Logout, while the
    // selector travels separately as the result linkSubject so the servlet profile-linking
    // callback links by the selector and never re-links by (possibly ephemeral) NameID.
    maybeAutoLink(cfg, linkSubject, userName);
    return new PSSsoSamlLoginResult(
        userName, finalRoles, nameId, sessionIndex, nameIdFormat, linkSubject, idpInitiated);
  }

  /**
   * Structured audit for claim-driven role sync (#9238): role names only, never assertion
   * attributes or tokens. Failures are swallowed so audit problems never fail a sign-in.
   */
  private static void auditRoleSync(
      SsoIdpConfig cfg, String userName, List<String> before, List<String> after, String source) {
    try {
      PSSystemAuditLogger.ssoEvent(
          SsoAuditErrorCodes.ROLE_SYNCED,
          userName,
          userName,
          "provider="
              + StringUtils.defaultString(cfg == null ? null : cfg.getId()).trim()
              + " source="
              + source
              + " added="
              + minus(after, before)
              + " removed="
              + minus(before, after));
    } catch (RuntimeException e) {
      log.debug("SAML role-sync audit emission skipped for {}: {}", userName, e.getMessage());
    }
  }

  /** Structured audit for SAML JIT provisioning (#9238); never fails the sign-in. */
  private static void auditJitProvisioned(
      SsoIdpConfig cfg, String userName, List<String> roles, String source) {
    try {
      PSSystemAuditLogger.ssoEvent(
          SsoAuditErrorCodes.JIT_PROVISIONED,
          userName,
          userName,
          "provider="
              + StringUtils.defaultString(cfg == null ? null : cfg.getId()).trim()
              + " source="
              + source
              + " roles="
              + roles);
    } catch (RuntimeException e) {
      log.debug("SAML JIT audit emission skipped for {}: {}", userName, e.getMessage());
    }
  }

  private static List<String> minus(List<String> left, List<String> right) {
    List<String> out = new ArrayList<>();
    if (left != null) {
      for (String value : left) {
        if (right == null || !right.contains(value)) {
          out.add(value);
        }
      }
    }
    return out;
  }

  private void maybeAutoLink(SsoIdpConfig cfg, String subject, String userName)
      throws PSSsoSamlException {
    if (accountLinkService == null || StringUtils.isBlank(subject)) {
      return;
    }
    try {
      accountLinkService.link(cfg.getId().trim(), "SAML", subject.trim(), userName);
    } catch (IllegalStateException e) {
      if (StringUtils.defaultString(e.getMessage()).contains("different CMS account")) {
        throw new PSSsoSamlException(
            ErrorCode.PROVISIONING_DENIED,
            "Identity is already linked to a different CMS account",
            e);
      }
      log.warn("SAML auto-link skipped: {}", e.getMessage());
    } catch (RuntimeException e) {
      log.warn("SAML auto-link skipped: {}", e.getMessage());
    }
  }

  private static final String[] DISPLAY_NAME_ATTRIBUTES = {
    "displayName",
    "displayname",
    "name",
    "cn",
    "urn:oid:2.16.840.1.113730.3.1.241",
    "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name"
  };

  private static List<String> canonicalRoles(
      List<ClaimRoleMapping> mappings,
      Map<String, List<String>> attributes,
      List<String> allRoles) {
    if (mappings == null || mappings.isEmpty()) {
      return new ArrayList<>();
    }
    Set<String> roles = new LinkedHashSet<>();
    for (ClaimRoleMapping mapping : mappings) {
      if (mapping == null) {
        continue;
      }
      String attributeName = StringUtils.trimToNull(mapping.getSourceClaim());
      String roleName = StringUtils.trimToNull(mapping.getRoleName());
      if (attributeName == null || roleName == null) {
        continue;
      }
      List<String> values = valuesForAttribute(attributes, attributeName);
      if (values.isEmpty()) {
        continue;
      }
      String expected = StringUtils.trimToNull(mapping.getExternalValue());
      boolean matched =
          expected == null || values.stream().anyMatch(value -> value.trim().equals(expected));
      if (!matched) {
        continue;
      }
      String canonical = canonicalRoleName(allRoles, roleName);
      if (canonical != null) {
        roles.add(canonical);
      }
    }
    return new ArrayList<>(roles);
  }

  private static List<String> valuesForAttribute(
      Map<String, List<String>> attributes, String name) {
    List<String> exact = attributes.get(name);
    if (exact != null) {
      return exact;
    }
    for (Map.Entry<String, List<String>> entry : attributes.entrySet()) {
      if (entry.getKey().equalsIgnoreCase(name)) {
        return entry.getValue();
      }
    }
    return List.of();
  }

  private static String firstAttribute(
      Map<String, List<String>> attributes, String[] candidates) {
    for (String candidate : candidates) {
      List<String> values = valuesForAttribute(attributes, candidate);
      if (!values.isEmpty()) {
        String value = StringUtils.trimToNull(values.get(0));
        if (value != null && value.length() <= MAX_TEXT_LENGTH) {
          return value;
        }
      }
    }
    return null;
  }

  private static String canonicalRoleName(List<String> allRoles, String candidate) {
    for (String role : allRoles) {
      if (role != null && role.trim().equalsIgnoreCase(candidate)) {
        return role.trim();
      }
    }
    return null;
  }

  private static boolean sameRoleSet(List<String> left, List<String> right) {
    return lowerSet(left).equals(lowerSet(right));
  }

  private static Set<String> lowerSet(List<String> roles) {
    Set<String> out = new LinkedHashSet<>();
    for (String role : roles) {
      if (StringUtils.isNotBlank(role)) {
        out.add(role.trim().toLowerCase(Locale.ROOT));
      }
    }
    return out;
  }

  private static List<String> nullSafe(List<String> values) {
    return values == null ? List.of() : new ArrayList<>(values);
  }

  private static Document parseSecureXml(byte[] xmlBytes) throws PSSsoSamlException {
    String text = new String(xmlBytes, StandardCharsets.UTF_8);
    String upper = text.toUpperCase(Locale.ROOT);
    if (upper.contains("<!DOCTYPE") || upper.contains("<!ENTITY")) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_RESPONSE, "SAML XML DOCTYPE and ENTITY declarations are forbidden");
    }
    try {
      DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
      factory.setNamespaceAware(true);
      factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
      factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
      factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
      factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
      factory.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false);
      factory.setXIncludeAware(false);
      factory.setExpandEntityReferences(false);
      try {
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
      } catch (IllegalArgumentException ignored) {
        // Attributes are supported by the JDK parser; tolerate older/alternate implementations.
      }
      DocumentBuilder builder = factory.newDocumentBuilder();
      builder.setEntityResolver(
          (publicId, systemId) -> {
            throw new SAXException("External entities are disabled");
          });
      return builder.parse(new ByteArrayInputStream(xmlBytes));
    } catch (Exception e) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_RESPONSE, "SAML response XML could not be parsed", e);
    }
  }

  private static byte[] decodeBase64Limited(
      String value, int maxEncodedChars, int maxDecodedBytes, ErrorCode code)
      throws PSSsoSamlException {
    if (value == null || value.isBlank() || value.length() > maxEncodedChars) {
      throw new PSSsoSamlException(code, "SAML payload is missing or too large");
    }
    StringBuilder compact = new StringBuilder(value.length());
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      if (!Character.isWhitespace(c)) {
        compact.append(c);
      }
    }
    byte[] decoded;
    try {
      decoded = Base64.getDecoder().decode(compact.toString());
    } catch (IllegalArgumentException e) {
      throw new PSSsoSamlException(code, "SAML payload is not valid Base64", e);
    }
    if (decoded.length == 0 || decoded.length > maxDecodedBytes) {
      throw new PSSsoSamlException(code, "SAML payload is empty or too large");
    }
    return decoded;
  }

  private static X509Certificate parseCertificate(String raw) throws CertificateException {
    String normalized = normalizeCertificateBase64(raw);
    byte[] der;
    try {
      der = Base64.getDecoder().decode(normalized);
    } catch (IllegalArgumentException e) {
      throw new CertificateException("Certificate is not valid Base64", e);
    }
    CertificateFactory factory = CertificateFactory.getInstance("X.509");
    X509Certificate cert =
        (X509Certificate) factory.generateCertificate(new ByteArrayInputStream(der));
    if (cert == null) {
      throw new CertificateException("Certificate could not be parsed");
    }
    return cert;
  }

  private static String normalizeCertificateBase64(String raw) throws CertificateException {
    if (raw == null || raw.isBlank()) {
      throw new CertificateException("Certificate is empty");
    }
    String normalized =
        raw.replace("-----BEGIN CERTIFICATE-----", "")
            .replace("-----END CERTIFICATE-----", "")
            .replaceAll("\\s+", "");
    if (normalized.isEmpty()) {
      throw new CertificateException("Certificate is empty");
    }
    return normalized;
  }

  private static Instant parseInstant(String raw, String label) throws PSSsoSamlException {
    String value = StringUtils.trimToNull(raw);
    if (value == null) {
      throw new PSSsoSamlException(ErrorCode.INVALID_CONDITIONS, label + " is missing");
    }
    try {
      return Instant.parse(value);
    } catch (DateTimeParseException e) {
      throw new PSSsoSamlException(
          ErrorCode.INVALID_CONDITIONS, label + " is not a valid timestamp", e);
    }
  }

  private static boolean isSafeServiceUrl(String value) {
    if (value == null || value.isBlank() || value.length() > MAX_TEXT_LENGTH) {
      return false;
    }
    try {
      URI uri = new URI(value.trim());
      if (uri.getUserInfo() != null || uri.getHost() == null || uri.getRawFragment() != null) {
        return false;
      }
      String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
      if ("https".equals(scheme)) {
        return true;
      }
      if ("http".equals(scheme)) {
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

  private static String sanitizeRedirectTarget(String raw) {
    String value = StringUtils.trimToNull(raw);
    if (value == null
        || value.length() > MAX_REDIRECT_LENGTH
        || value.indexOf('\r') >= 0
        || value.indexOf('\n') >= 0) {
      return null;
    }
    return value;
  }

  private static String sanitizeLocale(String raw) {
    String value = StringUtils.trimToNull(raw);
    if (value == null) {
      return null;
    }
    String normalized = value.toLowerCase(Locale.ROOT).replace('_', '-');
    if (normalized.length() > MAX_LOCALE_LENGTH
        || !LOCALE_TAG.matcher(normalized).matches()) {
      return null;
    }
    return normalized;
  }

  private static boolean isElement(Element element, String ns, String localName) {
    return element != null
        && ns.equals(element.getNamespaceURI())
        && localName.equals(element.getLocalName());
  }

  private static List<Element> childElements(Element parent, String ns, String localName) {
    List<Element> out = new ArrayList<>();
    if (parent == null) {
      return out;
    }
    for (Node child = parent.getFirstChild(); child != null; child = child.getNextSibling()) {
      if (child.getNodeType() == Node.ELEMENT_NODE) {
        Element element = (Element) child;
        if (isElement(element, ns, localName)) {
          out.add(element);
        }
      }
    }
    return out;
  }

  private static String textOf(Element element) {
    return element == null ? "" : StringUtils.trimToEmpty(element.getTextContent());
  }

  private static boolean constantTimeEquals(String left, String right) {
    if (left == null || right == null) {
      return false;
    }
    return MessageDigest.isEqual(
        left.getBytes(StandardCharsets.UTF_8), right.getBytes(StandardCharsets.UTF_8));
  }

  private static String escapeXml(String value) {
    if (value == null) {
      return "";
    }
    StringBuilder out = new StringBuilder(value.length() + 16);
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      switch (c) {
        case '&' -> out.append("&amp;");
        case '<' -> out.append("&lt;");
        case '>' -> out.append("&gt;");
        case '"' -> out.append("&quot;");
        case '\'' -> out.append("&apos;");
        default -> out.append(c);
      }
    }
    return out.toString();
  }

  private static String randomToken(int bytes) {
    byte[] buf = new byte[bytes];
    RANDOM.nextBytes(buf);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(buf);
  }
}
