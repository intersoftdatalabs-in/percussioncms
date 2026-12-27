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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRequest;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportResult;
import jakarta.ws.rs.WebApplicationException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Outbound security &amp; publishing read-only discovery (#9237, Slice of #9029): SSRF URL glob
 * lists ({@code allowedUrls.properties}/{@code blockedUrls.properties}), the outbound proxy
 * ({@code proxy-config.xml}), and publishing delivery targets ({@code delivery-servers.xml})
 * surface as {@code readOnly=true}, ADMIN-only catalog entries with every credential masked,
 * XXE-safe XML parsing, and graceful no-ops for missing/malformed files. Writes, rollbacks,
 * and import changes against these keys are rejected exactly like the #9122 domains.
 */
@Tag("UnitTest")
class ReadOnlyConfigDomainsTest {

  // mkd-code-review[secrets.heuristic]: mock fixture credentials only — never real secrets (#9237)
  private static final String RAW_PROXY_USER = "proxy-operator";
  private static final String RAW_PROXY_PASSWORD = "proxy-s3cr3t-value";
  private static final String RAW_DELIVERY_USER = "delivery-operator";
  private static final String RAW_DELIVERY_PASSWORD = "-7a817995ebf59950e59a1641964fdd61";
  private static final String RAW_URL_USERINFO = "svc-user:s3cr3t-userinfo";

  private static final String ALLOWED_URLS =
      """
      # allowedUrls.properties — additional permitted outbound URL patterns
      # https://api.example.com/* (commented example stays inactive)

      https://api.openweathermap.org/*
      *
      http://hr.internal.example.com:8080/api/*
      https://""" + RAW_URL_USERINFO + """
      @conf.example.com/*?token=raw-token-value
      """;

  private static final String BLOCKED_URLS =
      """
      http://169.254.169.254/*
      https://169.254.169.254/*
      http://metadata.google.internal/*
      """;

  private static final String PROXY_CONFIG =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <ProxyConfigurations>
        <ProxyConfig>
          <host>proxy.internal.example.com</host>
          <port>3128</port>
          <user>""" + RAW_PROXY_USER + """
          </user>
          <password encrypted="true">""" + RAW_PROXY_PASSWORD + """
          </password>
          <protocols>
            <protocol>http</protocol>
            <protocol>https</protocol>
          </protocols>
        </ProxyConfig>
        <ProxyConfig>
          <host>backup.proxy.example.com</host>
          <port>8080</port>
        </ProxyConfig>
      </ProxyConfigurations>
      """;

  private static final String DELIVERY_SERVERS =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <DeliveryServerConfig>
        <DeliveryServer>
          <server-type>production</server-type>
          <connection-url>http://""" + RAW_URL_USERINFO + """
      @dts.internal.example.com:9980</connection-url>
          <user>""" + RAW_DELIVERY_USER + """
          </user>
          <password encrypted="true">""" + RAW_DELIVERY_PASSWORD + """
          </password>
          <admin-connection-url>https://dts.internal.example.com:8443</admin-connection-url>
          <allow-self-signed-certificate>true</allow-self-signed-certificate>
          <availableServices>
            <service>perc-form-processor</service>
            <service>feeds</service>
          </availableServices>
        </DeliveryServer>
        <DeliveryServer>
          <server-type>license</server-type>
          <connection-url>https://delivery.example.com</connection-url>
          <allow-self-signed-certificate>false</allow-self-signed-certificate>
          <availableServices>
            <service>perc-thirdparty-services</service>
          </availableServices>
        </DeliveryServer>
      </DeliveryServerConfig>
      """;

  @TempDir Path tempDir;

  private Path write(String fileName, String content) throws Exception {
    Path path = tempDir.resolve(fileName);
    Files.writeString(path, content);
    return path;
  }

  /** Admin adaptor whose discovery seam reads only the outbound files under test. */
  private ConfigurationCatalogAdaptor adaptor(
      Path allowed, Path blocked, Path proxy, Path delivery) {
    return new ConfigurationCatalogAdaptor(
        () -> true,
        () -> true,
        k -> null,
        Map::of,
        null,
        null,
        null,
        null,
        null,
        null,
        () ->
            ReadOnlyConfigDomains.discover(
                null, null, null, allowed, blocked, proxy, delivery));
  }

  private static void assertNoFieldContains(ConfigurationCatalogEntry entry, String secret) {
    for (var field : ConfigurationCatalogEntry.class.getDeclaredFields()) {
      field.setAccessible(true);
      try {
        Object v = field.get(entry);
        if (v instanceof String s) {
          assertFalse(
              s.contains(secret), "raw secret leaked via field " + field.getName() + ": " + s);
        }
      } catch (IllegalAccessException e) {
        throw new AssertionError(e);
      }
    }
  }

  private static void assertEntryCleanAndReadOnlyAdmin(ConfigurationCatalogEntry entry) {
    assertTrue(entry.getReadOnly(), entry.getKey() + " must be read-only");
    assertEquals("ADMIN", entry.getVisibility(), entry.getKey() + " must be ADMIN-only");
    assertNoFieldContains(entry, RAW_PROXY_PASSWORD);
    assertNoFieldContains(entry, RAW_PROXY_USER);
    assertNoFieldContains(entry, RAW_DELIVERY_PASSWORD);
    assertNoFieldContains(entry, RAW_DELIVERY_USER);
    assertNoFieldContains(entry, RAW_URL_USERINFO);
    assertNoFieldContains(entry, "raw-token-value");
  }

  @Test
  void urlListPatternsAreDiscoveredReadOnlySkippingCommentsAndLoneStar() throws Exception {
    ConfigurationCatalogAdaptor adaptor =
        adaptor(
            write("allowedUrls.properties", ALLOWED_URLS),
            write("blockedUrls.properties", BLOCKED_URLS),
            null,
            null);

    ConfigurationCatalogEntry allowed0 = adaptor.findEntryByKey("outbound.allowedUrls.pattern.0");
    assertNotNull(allowed0);
    assertEquals("https://api.openweathermap.org/*", allowed0.getCurrentValue());
    assertEquals("Outbound", allowed0.getCategory());
    assertEquals("allowedUrls.properties", allowed0.getSourceFile());
    assertTrue(allowed0.getRestartRequired());

    assertEquals(
        "http://hr.internal.example.com:8080/api/*",
        adaptor.findEntryByKey("outbound.allowedUrls.pattern.1").getCurrentValue());
    // Commented example and the lone '*' produced no entries; the credential-bearing
    // pattern survives only with userinfo/token stripped.
    ConfigurationCatalogEntry allowed2 = adaptor.findEntryByKey("outbound.allowedUrls.pattern.2");
    assertEquals("https://conf.example.com/*?token=********", allowed2.getCurrentValue());
    assertNull(adaptor.findEntryByKey("outbound.allowedUrls.pattern.3"));

    assertEquals(
        "http://169.254.169.254/*",
        adaptor.findEntryByKey("outbound.blockedUrls.pattern.0").getCurrentValue());
    assertEquals(
        "http://metadata.google.internal/*",
        adaptor.findEntryByKey("outbound.blockedUrls.pattern.2").getCurrentValue());
    assertEquals(
        "blockedUrls.properties",
        adaptor.findEntryByKey("outbound.blockedUrls.pattern.0").getSourceFile());
    assertNull(adaptor.findEntryByKey("outbound.blockedUrls.pattern.3"));

    // Category and sourceFile filters reach the outbound domain.
    assertFalse(adaptor.listEntries(null, "Outbound", null).isEmpty());
    assertTrue(
        adaptor.listEntries(null, null, "allowedUrls.properties").stream()
            .allMatch(e -> "allowedUrls.properties".equals(e.getSourceFile())));
  }

  @Test
  void proxyConfigIsDiscoveredWithCredentialsMasked() throws Exception {
    ConfigurationCatalogAdaptor adaptor =
        adaptor(null, null, write("proxy-config.xml", PROXY_CONFIG), null);

    ConfigurationCatalogEntry host = adaptor.findEntryByKey("proxy.config.0.host");
    assertEquals("proxy.internal.example.com", host.getCurrentValue());
    assertEquals("proxy-config.xml", host.getSourceFile());
    assertEquals("Outbound", host.getCategory());
    assertFalse(host.getSecret());

    ConfigurationCatalogEntry port = adaptor.findEntryByKey("proxy.config.0.port");
    assertEquals("3128", port.getCurrentValue());
    assertEquals("integer", port.getDataType());

    ConfigurationCatalogEntry user = adaptor.findEntryByKey("proxy.config.0.user");
    assertTrue(user.getSecret());
    assertEquals("********", user.getCurrentValue());
    assertTrue(user.getSecretConfigured());

    ConfigurationCatalogEntry password = adaptor.findEntryByKey("proxy.config.0.password");
    assertTrue(password.getSecret());
    assertEquals("********", password.getCurrentValue());
    assertTrue(password.getSecretConfigured());

    assertEquals(
        "http, https", adaptor.findEntryByKey("proxy.config.0.protocols").getCurrentValue());

    // Second config carries host/port only — no user/password/protocol entries.
    assertEquals(
        "backup.proxy.example.com", adaptor.findEntryByKey("proxy.config.1.host").getCurrentValue());
    assertNull(adaptor.findEntryByKey("proxy.config.1.user"));
    assertNull(adaptor.findEntryByKey("proxy.config.1.password"));
    assertNull(adaptor.findEntryByKey("proxy.config.1.protocols"));

    for (ConfigurationCatalogEntry e : adaptor.listEntries(null, null, "proxy-config.xml")) {
      assertEntryCleanAndReadOnlyAdmin(e);
    }
    for (ConfigurationCatalogEntry e :
        adaptor.exportEntries(null, null, "proxy-config.xml").getEntries()) {
      assertEntryCleanAndReadOnlyAdmin(e);
    }
  }

  @Test
  void deliveryServersAreDiscoveredWithCredentialsMaskedAndUrlsSanitized() throws Exception {
    ConfigurationCatalogAdaptor adaptor =
        adaptor(null, null, null, write("delivery-servers.xml", DELIVERY_SERVERS));

    ConfigurationCatalogEntry type = adaptor.findEntryByKey("delivery.server.0.serverType");
    assertEquals("production", type.getCurrentValue());
    assertEquals("Publishing", type.getCategory());
    assertEquals("delivery-servers.xml", type.getSourceFile());

    // Userinfo is stripped from the connection URL; the host/port survive.
    assertEquals(
        "http://dts.internal.example.com:9980",
        adaptor.findEntryByKey("delivery.server.0.connectionUrl").getCurrentValue());
    assertEquals(
        "https://dts.internal.example.com:8443",
        adaptor.findEntryByKey("delivery.server.0.adminConnectionUrl").getCurrentValue());

    ConfigurationCatalogEntry user = adaptor.findEntryByKey("delivery.server.0.user");
    assertTrue(user.getSecret());
    assertEquals("********", user.getCurrentValue());
    assertTrue(user.getSecretConfigured());

    ConfigurationCatalogEntry password = adaptor.findEntryByKey("delivery.server.0.password");
    assertTrue(password.getSecret());
    assertEquals("********", password.getCurrentValue());
    assertTrue(password.getSecretConfigured());

    ConfigurationCatalogEntry selfSigned =
        adaptor.findEntryByKey("delivery.server.0.allowSelfSignedCertificate");
    assertEquals("true", selfSigned.getCurrentValue());
    assertEquals("boolean", selfSigned.getDataType());

    assertEquals(
        "perc-form-processor, feeds",
        adaptor.findEntryByKey("delivery.server.0.availableServices").getCurrentValue());

    // License server: no credentials configured, flags still discovered.
    assertEquals(
        "https://delivery.example.com",
        adaptor.findEntryByKey("delivery.server.1.connectionUrl").getCurrentValue());
    assertEquals(
        "false",
        adaptor.findEntryByKey("delivery.server.1.allowSelfSignedCertificate").getCurrentValue());
    assertNull(adaptor.findEntryByKey("delivery.server.1.user"));
    assertNull(adaptor.findEntryByKey("delivery.server.1.password"));

    for (ConfigurationCatalogEntry e :
        adaptor.listEntries(null, "Publishing", "delivery-servers.xml")) {
      assertEntryCleanAndReadOnlyAdmin(e);
    }
    for (ConfigurationCatalogEntry e :
        adaptor.exportEntries(null, null, "delivery-servers.xml").getEntries()) {
      assertEntryCleanAndReadOnlyAdmin(e);
    }
  }

  @Test
  void urlPatternSanitizationStripsUserinfoAndRedactsCredentials() {
    assertEquals(
        "https://conf.example.com/*", ReadOnlyConfigDomains.sanitizeUrlPattern("https://u:p@conf.example.com/*"));
    assertEquals(
        "https://conf.example.com/*?password=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://conf.example.com/*?password=hunter2&x=1"));
    assertEquals(
        "http://169.254.169.254/*",
        ReadOnlyConfigDomains.sanitizeUrlPattern("http://169.254.169.254/*"));
    assertNull(ReadOnlyConfigDomains.sanitizeUrlPattern(null));
    // Percent-encoded credential parameter names cannot smuggle values through (Codex P2):
    // %74oken decodes to "token" and %70assword to "password".
    assertEquals(
        "https://api.example.com/*?token=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?%74oken=fixture-sensitive-value&x=1"));
    assertEquals(
        "https://api.example.com/*?password=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?%70assword=hunter2"));
    // Credential values containing glob/query characters are consumed whole (Codex P2 r2).
    assertEquals(
        "https://api.example.com/?token=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/?token=*private-value"));
    assertEquals(
        "https://api.example.com/?token=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/?token=a?b*c&x=1"));
    // Underscore/digit-led credential parameter names are classified too (Codex P2 r3).
    assertEquals(
        "https://api.example.com/*?_token=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?_token=fixture-sensitive-value"));
    assertEquals(
        "https://api.example.com/*?1password=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?1password=hunter2"));
    // Bracketed parameter names are classified on their complete decoded name (Codex P2 r4).
    assertEquals(
        "https://api.example.com/*?credentials[password]=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?credentials[password]=sensitive-value"));
    assertEquals(
        "https://api.example.com/*?token[]=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?token[]=sensitive-value&x=1"));
    // A credential nested inside a non-credential redirect value is still redacted.
    assertEquals(
        "https://api.example.com/*?redirect=https://evil.example/cb?token=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?redirect=https://evil.example/cb?token=sensitive-value"));
    // Non-credential parameters (including encoded names) pass through verbatim.
    assertEquals(
        "https://api.example.com/*?%71=keep-me",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?%71=keep-me"));
  }

  @Test
  void urlPatternSanitizationMasksSemicolonBearingCredentialsWhole() {
    // Erlang BLOCK (Codex P2 round 5): a literal ';' inside a credential query value must not
    // terminate the redaction — `?password=alpha;bravo&x=1` previously leaked `;bravo`.
    assertEquals(
        "https://conf.example.com/*?password=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://conf.example.com/*?password=alpha;bravo&x=1"));
    assertEquals(
        "https://api.example.com/*?token=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?token=alpha;bravo;charlie&x=1"));
    // No following '&': the semicolon-bearing value is consumed to end-of-string.
    assertEquals(
        "https://api.example.com/*?password=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?password=alpha;bravo"));
    // Fail-closed: a ';'-separated lookalike parameter inside a credential value is consumed
    // as part of that value rather than rescanned and leaked.
    assertEquals(
        "https://api.example.com/*?password=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?password=alpha;token=bravo&x=1"));
    // Fragment termination: '#' ends the credential value and the fragment is preserved.
    assertEquals(
        "https://api.example.com/*?password=********#section",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?password=alpha;bravo#section"));
    assertEquals(
        "https://api.example.com/*?token=********#frag",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?token=alpha#frag"));
    // Whitespace still terminates a plain credential value.
    assertEquals(
        "https://api.example.com/*?password=******** tail",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?password=alpha;bravo tail"));
    // Bearer/Basic scheme prefixes: the token after the scheme (including any ';') is masked.
    assertEquals(
        "https://api.example.com/*?token=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?token=Bearer alpha;bravo&x=1"));
    assertEquals(
        "https://api.example.com/*?authorization=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?authorization=Basic alpha;bravo&x=1"));
    assertEquals(
        "https://api.example.com/*?Authorization=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?Authorization: Bearer alpha;bravo&x=1"));
    // A ';' after a NON-credential value still separates parameters, so the credential
    // parameter that follows it is rescanned and redacted (consuming its own ';' suffix).
    assertEquals(
        "https://api.example.com/*?q=keep;password=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?q=keep;password=alpha;bravo&x=1"));
  }

  @Test
  void urlPatternSanitizationMasksKeySigAndAmzSignatureParams() {
    // Codex P2 (#9267 round 2): bare key/sig/X-Amz-Signature values previously passed verbatim
    // into secret=false catalog entries. They are credential names — exact token/compact match.
    assertEquals(
        "https://api.example.com/*?key=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?key=private-api-key&x=1"));
    assertEquals(
        "https://api.example.com/*?sig=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?sig=sas-signature-value&x=1"));
    assertEquals(
        "https://api.example.com/*?X-Amz-Signature=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?X-Amz-Signature=amz-signed-value&x=1"));
    // Case-insensitive and separator/underscore/camel/compact variants.
    assertEquals(
        "https://api.example.com/*?KEY=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?KEY=private-api-key"));
    assertEquals(
        "https://api.example.com/*?Sig=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?Sig=sas-signature-value"));
    assertEquals(
        "https://api.example.com/*?x-amz-signature=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?x-amz-signature=amz-signed-value"));
    assertEquals(
        "https://api.example.com/*?x_amz_signature=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?x_amz_signature=amz-signed-value"));
    assertEquals(
        "https://api.example.com/*?XAmzSignature=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?XAmzSignature=amz-signed-value"));
    assertEquals(
        "https://api.example.com/*?_key=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?_key=private-api-key"));
    assertEquals(
        "https://api.example.com/*?apiKey=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?apiKey=private-api-key"));
    // Percent-encoded names decode before classification (%6b = 'k', %73 = 's').
    assertEquals(
        "https://api.example.com/*?key=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?%6bey=private-api-key"));
    assertEquals(
        "https://api.example.com/*?sig=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?%73ig=sas-signature-value"));
    // Semicolon-bearing values of the new names are consumed whole (round-1 ';' fix intact),
    // as are Bearer-scheme values.
    assertEquals(
        "https://api.example.com/*?key=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?key=alpha;bravo&x=1"));
    assertEquals(
        "https://api.example.com/*?sig=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?sig=alpha;bravo&x=1"));
    assertEquals(
        "https://api.example.com/*?key=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?key=Bearer alpha;bravo&x=1"));
    // Negative substring cases: longer names merely containing key/sig pass through verbatim.
    assertEquals(
        "https://api.example.com/*?monkey=keep-me&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?monkey=keep-me&x=1"));
    assertEquals(
        "https://api.example.com/*?keyboard=keep-me",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?keyboard=keep-me"));
    assertEquals(
        "https://api.example.com/*?signal=keep-me",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?signal=keep-me"));
    assertEquals(
        "https://api.example.com/*?design=keep-me",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?design=keep-me"));
    assertEquals(
        "https://api.example.com/*?keyStore=keep-me",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?keyStore=keep-me"));
  }

  /**
   * Erlang r3 (#9270) sweep for the URL-pattern/delivery sanitizer: the short credential names
   * {@code loginPw}/{@code loginId}/{@code pw}/{@code auth} and the long compounds {@code
   * credential}/{@code passphrase}/{@code privateKey}/{@code signingKey} must redact like
   * {@code password}, including percent-encoded, compound ({@code myLoginPw}), and
   * semicolon-bearing forms, while look-alikes ({@code authType}/{@code author}/{@code login})
   * pass through verbatim.
   */
  @Test
  void urlPatternSanitizationMasksLoginAuthAndCompoundCredentialParams() {
    assertEquals(
        "https://api.example.com/*?loginPw=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?loginPw=provider-loginpw-secret&x=1"));
    assertEquals(
        "https://api.example.com/*?loginId=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?loginId=provider-loginid-secret"));
    assertEquals(
        "https://api.example.com/*?pw=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?pw=provider-pw-secret"));
    assertEquals(
        "https://api.example.com/*?auth=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?auth=provider-auth-secret"));
    assertEquals(
        "https://api.example.com/*?credential=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?credential=provider-credential-secret"));
    assertEquals(
        "https://api.example.com/*?passphrase=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?passphrase=provider-passphrase-secret"));
    assertEquals(
        "https://api.example.com/*?privateKey=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?privateKey=provider-privatekey-secret"));
    assertEquals(
        "https://api.example.com/*?signingKey=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?signingKey=provider-signingkey-secret"));
    assertEquals(
        "https://api.example.com/*?myLoginPw=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?myLoginPw=compound-loginpw-secret&x=1"));
    // Percent-encoded names decode before classification (%6c = 'l').
    assertEquals(
        "https://api.example.com/*?loginPw=********",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?%6coginPw=encoded-loginpw-secret"));
    // Semicolon-bearing values of the new names are consumed whole.
    assertEquals(
        "https://api.example.com/*?loginPw=********&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?loginPw=alpha;bravo&x=1"));
    // Negatives: longer look-alike names pass through verbatim.
    assertEquals(
        "https://api.example.com/*?authType=visible-type&x=1",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?authType=visible-type&x=1"));
    assertEquals(
        "https://api.example.com/*?author=visible-author",
        ReadOnlyConfigDomains.sanitizeUrlPattern("https://api.example.com/*?author=visible-author"));
    assertEquals(
        "https://api.example.com/*?login=visible-login-action",
        ReadOnlyConfigDomains.sanitizeUrlPattern(
            "https://api.example.com/*?login=visible-login-action"));
  }

  @Test
  void deliveryConnectionUrlRedactsLoginCredentialParamsButStaysVisible() throws Exception {
    String deliveryServers =
        """
        <DeliveryServerConfig>
          <DeliveryServer>
            <server-type>production</server-type>
            <connection-url>https://dts.internal.example.com:8443?loginPw=delivery-loginpw-secret&amp;authType=visible-type</connection-url>
            <user>delivery-operator</user>
            <password>delivery-password-secret</password>
          </DeliveryServer>
        </DeliveryServerConfig>
        """;
    ConfigurationCatalogAdaptor adaptor =
        adaptor(null, null, null, write("delivery-servers.xml", deliveryServers));

    ConfigurationCatalogEntry connectionUrl =
        adaptor.findEntryByKey("delivery.server.0.connectionUrl");
    assertNotNull(connectionUrl);
    assertEquals(
        "https://dts.internal.example.com:8443?loginPw=********&authType=visible-type",
        connectionUrl.getCurrentValue());
    assertFalse(connectionUrl.getSecret());
    assertTrue(adaptor.findEntryByKey("delivery.server.0.user").getSecret());
    assertTrue(adaptor.findEntryByKey("delivery.server.0.password").getSecret());
  }

  @Test
  void missingFilesYieldEmptyOutboundDiscovery() {
    assertTrue(
        ReadOnlyConfigDomains.discover(null, null, null, null, null, null, null)
            .definitions()
            .isEmpty());
    ConfigurationCatalogAdaptor adaptor = adaptor(null, null, null, null);
    assertTrue(adaptor.listEntries(null, "Outbound", null).isEmpty());
    assertTrue(adaptor.listEntries(null, null, "proxy-config.xml").isEmpty());
    assertTrue(adaptor.listEntries(null, null, "delivery-servers.xml").isEmpty());
    assertNotNull(adaptor.findEntryByKey("bindPort"), "static catalog unaffected");
  }

  @Test
  void entityBearingAndMalformedXmlContributeNoOutboundEntries() throws Exception {
    String xxeProxy =
        """
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE ProxyConfigurations [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>
        <ProxyConfigurations><ProxyConfig><host>&xxe;</host></ProxyConfig></ProxyConfigurations>
        """;
    Path xxePath = write("proxy-config-xxe.xml", xxeProxy);
    Path malformedPath = write("delivery-servers-broken.xml", "<DeliveryServerConfig><DeliveryServer>");

    assertTrue(
        ReadOnlyConfigDomains.discover(null, null, null, null, null, xxePath, null)
            .definitions()
            .isEmpty());
    assertTrue(
        ReadOnlyConfigDomains.discover(null, null, null, null, null, null, malformedPath)
            .definitions()
            .isEmpty());

    ConfigurationCatalogAdaptor adaptor = adaptor(null, null, xxePath, malformedPath);
    assertTrue(adaptor.listEntries(null, null, "proxy-config.xml").isEmpty());
    assertTrue(adaptor.listEntries(null, null, "delivery-servers.xml").isEmpty());
    assertNotNull(adaptor.findEntryByKey("bindPort"));
  }

  @Test
  void writesAndRollbackOnOutboundEntriesAre405AndTouchNothing() throws Exception {
    Path blocked = write("blockedUrls.properties", BLOCKED_URLS);
    Path proxy = write("proxy-config.xml", PROXY_CONFIG);
    Path delivery = write("delivery-servers.xml", DELIVERY_SERVERS);
    ConfigurationCatalogAdaptor adaptor = adaptor(null, blocked, proxy, delivery);
    String blockedBefore = Files.readString(blocked);
    String proxyBefore = Files.readString(proxy);
    String deliveryBefore = Files.readString(delivery);

    assertEquals(
        405,
        assertThrows(
                WebApplicationException.class,
                () -> adaptor.updateValue("outbound.blockedUrls.pattern.0", "http://evil.example/*"))
            .getResponse()
            .getStatus());
    assertEquals(
        405,
        assertThrows(
                WebApplicationException.class,
                () -> adaptor.updateValue("proxy.config.0.password", "rotated-secret-value"))
            .getResponse()
            .getStatus());
    assertEquals(
        405,
        assertThrows(
                WebApplicationException.class,
                () -> adaptor.rollback("delivery.server.0.connectionUrl"))
            .getResponse()
            .getStatus());

    assertEquals(blockedBefore, Files.readString(blocked), "blockedUrls.properties untouched");
    assertEquals(proxyBefore, Files.readString(proxy), "proxy-config.xml untouched");
    assertEquals(deliveryBefore, Files.readString(delivery), "delivery-servers.xml untouched");
  }

  @Test
  void importRestatedOutboundValuesAreUnchangedAndChangesInvalid() throws Exception {
    ConfigurationCatalogAdaptor adaptor =
        adaptor(
            write("allowedUrls.properties", ALLOWED_URLS),
            null,
            write("proxy-config.xml", PROXY_CONFIG),
            write("delivery-servers.xml", DELIVERY_SERVERS));

    ConfigurationCatalogEntry restated = new ConfigurationCatalogEntry();
    restated.setKey("outbound.allowedUrls.pattern.0");
    restated.setCurrentValue("https://api.openweathermap.org/*");
    ConfigurationCatalogEntry changed = new ConfigurationCatalogEntry();
    changed.setKey("delivery.server.0.connectionUrl");
    changed.setCurrentValue("http://dts.internal.example.com:9980");
    // The import restates the *sanitized* discovered value for the production server, so it
    // is UNCHANGED; a genuinely different URL below is INVALID.
    ConfigurationCatalogEntry changedUrl = new ConfigurationCatalogEntry();
    changedUrl.setKey("delivery.server.1.connectionUrl");
    changedUrl.setCurrentValue("https://attacker.example.com");
    ConfigurationCatalogEntry maskedSecret = new ConfigurationCatalogEntry();
    maskedSecret.setKey("proxy.config.0.password");
    maskedSecret.setCurrentValue("********");

    ConfigurationCatalogImportRequest request = new ConfigurationCatalogImportRequest();
    request.setSchemaVersion("1");
    request.setDryRun(true);
    request.setEntries(List.of(restated, changed, changedUrl, maskedSecret));

    ConfigurationCatalogImportResult result = adaptor.importEntries(request);
    assertEquals(
        "UNCHANGED",
        result.getRows().stream()
            .filter(r -> r.getKey().equals("outbound.allowedUrls.pattern.0"))
            .findFirst()
            .orElseThrow()
            .getStatus());
    assertEquals(
        "UNCHANGED",
        result.getRows().stream()
            .filter(r -> r.getKey().equals("delivery.server.0.connectionUrl"))
            .findFirst()
            .orElseThrow()
            .getStatus());
    assertEquals(
        "INVALID",
        result.getRows().stream()
            .filter(r -> r.getKey().equals("delivery.server.1.connectionUrl"))
            .findFirst()
            .orElseThrow()
            .getStatus());
    assertEquals(
        "SKIPPED_SECRET",
        result.getRows().stream()
            .filter(r -> r.getKey().equals("proxy.config.0.password"))
            .findFirst()
            .orElseThrow()
            .getStatus());

    request.setDryRun(false);
    IllegalArgumentException applyEx =
        assertThrows(IllegalArgumentException.class, () -> adaptor.importEntries(request));
    assertTrue(applyEx.getMessage().contains("delivery.server.1.connectionUrl"));
  }
}
