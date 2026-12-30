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

package com.percussion.webui.filter;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Properties;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.BeforeClass;
import org.junit.Test;
import org.owasp.csrfguard.CsrfGuard;
import org.owasp.csrfguard.CsrfGuardFilter;
import org.owasp.csrfguard.CsrfValidator;
import org.springframework.mock.web.MockFilterConfig;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;

/**
 * Proves the shipped OWASP CSRFGuard rules exempt the cross-site SAML ACS/SLO POSTs (#8980) while
 * ordinary protected POSTs remain protected.
 */
public class PSSsoSamlCsrfGuardExemptionTest {

  private static Properties shippedCsrfGuardProperties() throws Exception {
    Path path = Path.of("src", "main", "webapp", "WEB-INF", "classes", "Owasp.CsrfGuard.properties");
    if (!Files.exists(path)) {
      path =
          Path.of(
              "WebUI",
              "src",
              "main",
              "webapp",
              "WEB-INF",
              "classes",
              "Owasp.CsrfGuard.properties");
    }
    Properties raw = new Properties();
    try (InputStream in = Files.newInputStream(path)) {
      raw.load(in);
    }
    Properties adjusted = new Properties();
    for (String key : raw.stringPropertyNames()) {
      adjusted.setProperty(key, raw.getProperty(key).replace("%servletContext%", "/Rhythmyx"));
    }
    return adjusted;
  }

  private static MockHttpServletRequest postRequest(String path) {
    MockHttpServletRequest req = new MockHttpServletRequest("POST", path);
    req.setContextPath("/Rhythmyx");
    req.setServletPath(path.substring("/Rhythmyx".length()));
    req.setRequestURI(path);
    MockHttpSession session = new MockHttpSession();
    session.setAttribute("perc-test", "existing-session");
    req.setSession(session);
    return req;
  }

  @BeforeClass
  public static void loadShippedRulesInProtectAllMode() throws Exception {
    Properties props = shippedCsrfGuardProperties();
    props.setProperty(
        "org.owasp.csrfguard.configuration.provider.factory",
        "org.owasp.csrfguard.config.PropertiesConfigurationProviderFactory");
    // Protect-all mode (all pages protected except the unprotected list) proves the narrow SAML
    // exemption does not weaken ordinary POST protection. CsrfGuard caches its provider, so load
    // once class-wide.
    props.setProperty("org.owasp.csrfguard.Protect", "false");
    CsrfGuard.load(props);
  }

  @Test
  public void shippedRulesExemptSamlAcsAndSloButProtectOrdinaryPosts() {
    CsrfValidator validator = new CsrfValidator();

    assertFalse(
        "SAML ACS POST must be exempt from CSRFGuard",
        validator.isProtectedPage("/Rhythmyx/auth/saml/corp/acs").isProtected());
    assertFalse(
        "SAML SLO POST must be exempt from CSRFGuard",
        validator.isProtectedPage("/Rhythmyx/auth/saml/corp/slo").isProtected());
    assertTrue(
        "ordinary POST routes must remain protected",
        validator.isProtectedPage("/Rhythmyx/private/action").isProtected());
  }

  @Test
  public void shippedRulesExemptOidcBackChannelLogoutButProtectOrdinaryAuthPosts() {
    CsrfValidator validator = new CsrfValidator();

    assertFalse(
        "OIDC back-channel logout POST must be exempt from CSRFGuard (#9192)",
        validator
            .isProtectedPage("/Rhythmyx/auth/sso/corp/backchannel-logout")
            .isProtected());
    assertTrue(
        "other OIDC auth POST routes must remain protected",
        validator.isProtectedPage("/Rhythmyx/auth/sso/corp/login").isProtected());
  }

  @Test
  public void shippedRulesExemptOidcFrontChannelLogoutButProtectOrdinaryAuthPosts() {
    CsrfValidator validator = new CsrfValidator();

    assertFalse(
        "OIDC front-channel logout GET must be exempt from CSRFGuard (#9563)",
        validator
            .isProtectedPage("/Rhythmyx/auth/sso/corp/frontchannel-logout")
            .isProtected());
    assertFalse(
        "OIDC front-channel logout exemption must keep the back-channel exemption (#9563)",
        validator
            .isProtectedPage("/Rhythmyx/auth/sso/corp/backchannel-logout")
            .isProtected());
    assertTrue(
        "other OIDC auth routes must remain protected",
        validator.isProtectedPage("/Rhythmyx/auth/sso/corp/login").isProtected());
    assertTrue(
        "front-channel exemption must not broaden to sibling logout-like routes",
        validator.isProtectedPage("/Rhythmyx/auth/sso/corp/frontchannel-logout/extra").isProtected());
  }

  @Test
  public void filterChainAllowsTokenlessOidcBackChannelLogoutPost() throws Exception {
    CsrfGuardFilter filter = new CsrfGuardFilter();
    filter.init(new MockFilterConfig());

    AtomicBoolean passed = new AtomicBoolean(false);
    filter.doFilter(
        postRequest("/Rhythmyx/auth/sso/corp/backchannel-logout"),
        new MockHttpServletResponse(),
        (req, res) -> passed.set(true));
    assertTrue("tokenless OIDC back-channel logout POST must reach the servlet", passed.get());
  }

  @Test
  public void filterChainAllowsTokenlessSamlAcsPostButBlocksOrdinaryPost() throws Exception {
    CsrfGuardFilter filter = new CsrfGuardFilter();
    filter.init(new MockFilterConfig());

    AtomicBoolean acsPassed = new AtomicBoolean(false);
    filter.doFilter(
        postRequest("/Rhythmyx/auth/saml/corp/acs"),
        new MockHttpServletResponse(),
        (req, res) -> acsPassed.set(true));
    assertTrue("tokenless SAML ACS POST must reach the servlet", acsPassed.get());

    AtomicBoolean ordinaryPassed = new AtomicBoolean(false);
    filter.doFilter(
        postRequest("/Rhythmyx/private/action"),
        new MockHttpServletResponse(),
        (req, res) -> ordinaryPassed.set(true));
    assertFalse("ordinary POST without CSRF token must be blocked", ordinaryPassed.get());
  }
}
