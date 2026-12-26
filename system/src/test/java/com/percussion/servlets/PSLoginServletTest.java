/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

package com.percussion.servlets;

import static org.junit.jupiter.api.Assertions.*;

import com.percussion.services.auth.sso.IPSSsoLoginPolicyService;
import com.percussion.services.auth.sso.IPSSsoSingleLogoutService;
import com.percussion.services.auth.sso.PSSsoLogoutStart;
import com.percussion.services.auth.sso.PSSsoSessionIdentity;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

public class PSLoginServletTest {

  MockHttpServletRequest request = new MockHttpServletRequest();

  @Test
  public void testIsValidRedirectUri() throws Exception {
    request.setScheme("http");
    request.setServerPort(9992);
    request.setServerName("perc-test");
    request.setRequestURI("/stuff");
    assertEquals("http://perc-test:9992/stuff", request.getRequestURL().toString());
    assertTrue(PSLoginServlet.isValidRedirectUri(request, "http://perc-test:9992/logout"));
    assertFalse(PSLoginServlet.isValidRedirectUri(request, "http://badsite.com/login"));
    assertTrue(PSLoginServlet.isValidRedirectUri(request, "/login"));
  }

  @Test
  public void testSanitizeRedirectPathRemovesBackslashesAndDoubleSlashes() {
    // Jetty 12 UriCompliance: Ambiguous URI path separator
    assertEquals("/cm/app", PSLoginServlet.sanitizeRedirectPath("\\cm\\app"));
    assertEquals("/cm/app", PSLoginServlet.sanitizeRedirectPath("//cm//app"));
    assertEquals("index.jsp", PSLoginServlet.sanitizeRedirectPath("index.jsp"));
    assertNull(PSLoginServlet.sanitizeRedirectPath(null));
    // scheme:// must not collapse
    assertEquals(
        "http://localhost:9992/Rhythmyx",
        PSLoginServlet.sanitizeRedirectPath("http://localhost:9992/Rhythmyx"));
  }

  @Test
  public void testResolveSafePostLoginRedirectAcceptsInternalPathsAndDefaults() {
    request.setScheme("http");
    request.setServerPort(9992);
    request.setServerName("perc-test");

    assertEquals("/cm/app", PSLoginServlet.resolveSafePostLoginRedirect(request, "/cm/app"));
    assertEquals("/cm/app", PSLoginServlet.resolveSafePostLoginRedirect(request, "\\cm\\app"));
    // SPA entry is accepted
    assertEquals(
        "/cm/app/spa.jsp?entry=home",
        PSLoginServlet.resolveSafePostLoginRedirect(request, "/cm/app/spa.jsp?entry=home"));
    // Default CMS index when blank / null — dispatcher (homepage resolve, #3219)
    assertEquals("/cm/app/", PSLoginServlet.resolveSafePostLoginRedirect(request, null));
    assertEquals("/cm/app/", PSLoginServlet.resolveSafePostLoginRedirect(request, "   "));
    // App-relative entry points still allowed
    assertEquals("index.jsp", PSLoginServlet.resolveSafePostLoginRedirect(request, "index.jsp"));
    assertEquals(
        "Rhythmyx/sys_cx/mainpage.html",
        PSLoginServlet.resolveSafePostLoginRedirect(request, "Rhythmyx/sys_cx/mainpage.html"));
  }

  @Test
  public void testResolveSafePostLoginRedirectRejectsOpenRedirects() {
    request.setScheme("http");
    request.setServerPort(9992);
    request.setServerName("perc-test");

    // External host → fall back to CMS SPA index
    assertEquals(
        "/cm/app/",
        PSLoginServlet.resolveSafePostLoginRedirect(request, "http://evil.example/phish"));
    // Path traversal
    assertEquals(
        "/cm/app/",
        PSLoginServlet.resolveSafePostLoginRedirect(request, "/../../etc/passwd"));
    // javascript: scheme (relative form rejected by colon rule)
    assertEquals(
        "/cm/app/",
        PSLoginServlet.resolveSafePostLoginRedirect(request, "javascript:alert(1)"));
    // Same-host absolute is allowed
    assertEquals(
        "http://perc-test:9992/logout",
        PSLoginServlet.resolveSafePostLoginRedirect(request, "http://perc-test:9992/logout"));
  }

  @Test
  public void testValidatePostLoginRedirectCandidate() {
    request.setServerName("perc-test");
    assertEquals("/admin", PSLoginServlet.validatePostLoginRedirectCandidate(request, "/admin"));
    assertNull(PSLoginServlet.validatePostLoginRedirectCandidate(request, "/../secret"));
    assertNull(
        PSLoginServlet.validatePostLoginRedirectCandidate(request, "http://evil.example/path"));
    assertEquals(
        "index.jsp", PSLoginServlet.validatePostLoginRedirectCandidate(request, "index.jsp"));
  }

  @Test
  public void testRebuildRedirectTargetDoesNotDoubleEncode() {
    // Jetty 12: Ambiguous URI path encoding when % is re-encoded to %25
    String withEncodedSpace = "http://perc-test:9992/path%20x";
    assertEquals(withEncodedSpace, PSLoginServlet.rebuildRedirectTarget(withEncodedSpace));
    assertFalse(PSLoginServlet.rebuildRedirectTarget(withEncodedSpace).contains("%25"));

    String loginSysRedirect =
        "/login?sys_redirect=http%3a%2f%2flocalhost%3a9992%2fRhythmyx%2fcm%2fapp";
    assertEquals(loginSysRedirect, PSLoginServlet.rebuildRedirectTarget(loginSysRedirect));
  }

  @Test
  public void testResolveSafePostLoginRedirectDecodesOverEncodedSysRedirect() {
    // Realistic session value after getParameter once-decodes a double-encoded Location query
    request.setScheme("http");
    request.setServerPort(9992);
    request.setServerName("localhost");

    String stillEncoded = "http%3a%2f%2flocalhost%3a9992%2fRhythmyx%2fcm%2fapp";
    assertEquals(
        "http://localhost:9992/Rhythmyx/cm/app",
        PSLoginServlet.resolveSafePostLoginRedirect(request, stillEncoded));
  }

  @Test
  public void testFirstNonBlankLocaleNormalizesAndRejects() {
    assertEquals("fr-fr", PSLoginServlet.firstNonBlankLocale("FR_FR"));
    assertEquals("en-us", PSLoginServlet.firstNonBlankLocale(" en-us "));
    assertEquals("hi", PSLoginServlet.firstNonBlankLocale("hi"));
    assertNull(PSLoginServlet.firstNonBlankLocale(null));
    assertNull(PSLoginServlet.firstNonBlankLocale(""));
    assertNull(PSLoginServlet.firstNonBlankLocale("   "));
    assertNull(PSLoginServlet.firstNonBlankLocale("../etc"));
    assertNull(PSLoginServlet.firstNonBlankLocale("en us"));
    assertNull(PSLoginServlet.firstNonBlankLocale("<script>"));
  }

  @Test
  public void testBuildLogoutLoginHrefCarriesJLocale() {
    assertEquals("login?j_locale=fr-fr", PSLoginServlet.buildLogoutLoginHref("fr-fr"));
    assertEquals("login?j_locale=en-us", PSLoginServlet.buildLogoutLoginHref("EN_US"));
    assertEquals("login", PSLoginServlet.buildLogoutLoginHref(null));
    assertEquals("login", PSLoginServlet.buildLogoutLoginHref(""));
    assertEquals("login", PSLoginServlet.buildLogoutLoginHref("not a locale"));
  }

  @Test
  public void testResolveLogoutLocalePrefersQueryThenSession() {
    // Query j_locale wins over session
    request.setParameter("j_locale", "es-es");
    request
        .getSession()
        .setAttribute(com.percussion.i18n.PSI18nUtils.USER_SESSION_OBJECT_SYS_LANG, "de-de");
    assertEquals("es-es", PSLoginServlet.resolveLogoutLocale(request));

    // sys_lang preferred over j_locale
    MockHttpServletRequest req2 = new MockHttpServletRequest();
    req2.setParameter("sys_lang", "fr-fr");
    req2.setParameter("j_locale", "es-es");
    assertEquals("fr-fr", PSLoginServlet.resolveLogoutLocale(req2));

    // Session when no query
    MockHttpServletRequest req3 = new MockHttpServletRequest();
    req3.getSession()
        .setAttribute(com.percussion.i18n.PSI18nUtils.USER_SESSION_OBJECT_SYS_LANG, "hi-in");
    assertEquals("hi-in", PSLoginServlet.resolveLogoutLocale(req3));

    // Invalid query falls through to session
    MockHttpServletRequest req4 = new MockHttpServletRequest();
    req4.setParameter("j_locale", "javascript:alert(1)");
    req4.getSession()
        .setAttribute(com.percussion.i18n.PSI18nUtils.USER_SESSION_OBJECT_SYS_LANG, "nl-nl");
    assertEquals("nl-nl", PSLoginServlet.resolveLogoutLocale(req4));

    // No session / no params → system language (never null/empty)
    MockHttpServletRequest req5 = new MockHttpServletRequest();
    String system = PSLoginServlet.resolveLogoutLocale(req5);
    assertNotNull(system);
    assertFalse(system.isEmpty());
  }

  @Test
  public void testSsoPolicyGateFailsOpenWhenServiceUnavailable() {
    // #8981: no policy service (or a throwing one) must never lock local sign-in out.
    assertTrue(PSLoginServlet.ssoPolicyAllowsLocalSignIn(null, "alice"));
    IPSSsoLoginPolicyService throwing = policyService(user -> {
      throw new IllegalStateException("registry down");
    });
    assertTrue(PSLoginServlet.ssoPolicyAllowsLocalSignIn(throwing, "alice"));

    assertFalse(PSLoginServlet.ssoPolicyAllowsLocalSignIn(policyService(u -> false), "editor"));
    assertTrue(PSLoginServlet.ssoPolicyAllowsLocalSignIn(policyService(u -> true), "root-admin"));
  }

  private static IPSSsoLoginPolicyService policyService(
      java.util.function.Predicate<String> allowedFor) {
    return new IPSSsoLoginPolicyService() {
      @Override
      public com.percussion.services.auth.sso.PSSsoLocalLoginPolicy publicLoginPolicy() {
        return com.percussion.services.auth.sso.PSSsoLocalLoginPolicy.HYBRID_DEFAULT;
      }

      @Override
      public boolean isLocalPasswordAllowedFor(String userName) {
        return allowedFor.test(userName);
      }
    };
  }

  @Test
  public void testSloRedirectResolutionIsFailSoft() {
    PSSsoSessionIdentity identity =
        new PSSsoSessionIdentity("corp", "OIDC", "sub-1", null, "tok");
    assertTrue(PSLoginServlet.resolveSloRedirect(null, Optional.of(identity), "https://cms/logout").isEmpty());
    assertTrue(
        PSLoginServlet.resolveSloRedirect(
                (id, uri) -> Optional.of("https://idp.example.com/logout?x=1"),
                Optional.empty(),
                "https://cms/logout")
            .isEmpty());
    IPSSsoSingleLogoutService throwing =
        (id, uri) -> {
          throw new IllegalStateException("down");
        };
    assertTrue(
        PSLoginServlet.resolveSloRedirect(throwing, Optional.of(identity), "https://cms/logout")
            .isEmpty());
    assertEquals(
        Optional.of("https://idp.example.com/logout?x=1"),
        PSLoginServlet.resolveSloRedirect(
            (id, uri) -> Optional.of("https://idp.example.com/logout?x=1"),
            Optional.of(identity),
            "https://cms/logout"));
  }

  @Test
  public void testSloStartResolutionIsFailSoftAndBindingAware() {
    // #9219 follow-up: POST-binding SLO starts surface as postHtml for the logout handler.
    PSSsoSessionIdentity identity =
        new PSSsoSessionIdentity("corp", "SAML", "alice@idp", "sess-9", null);
    PSSsoLogoutStart postStart = new PSSsoLogoutStart(null, "<form method=\"post\"></form>");
    IPSSsoSingleLogoutService postService =
        new IPSSsoSingleLogoutService() {
          @Override
          public Optional<String> buildLogoutRedirect(PSSsoSessionIdentity id, String uri) {
            return Optional.empty();
          }

          @Override
          public Optional<PSSsoLogoutStart> buildLogoutStart(
              PSSsoSessionIdentity id, String uri) {
            return Optional.of(postStart);
          }
        };
    assertEquals(
        Optional.of(postStart),
        PSLoginServlet.resolveSloStart(postService, Optional.of(identity), "https://cms/logout"));
    assertTrue(postStart.isPostBinding());
    assertTrue(
        PSLoginServlet.resolveSloStart(null, Optional.of(identity), "https://cms/logout")
            .isEmpty());
    assertTrue(
        PSLoginServlet.resolveSloStart(postService, Optional.empty(), "https://cms/logout")
            .isEmpty());
    IPSSsoSingleLogoutService throwing =
        new IPSSsoSingleLogoutService() {
          @Override
          public Optional<String> buildLogoutRedirect(PSSsoSessionIdentity id, String uri) {
            throw new IllegalStateException("down");
          }
        };
    assertTrue(
        PSLoginServlet.resolveSloStart(throwing, Optional.of(identity), "https://cms/logout")
            .isEmpty());
  }

  @Test
  public void testBuildPostLogoutUriDerivesAbsoluteLogoutUrl() {
    MockHttpServletRequest req = new MockHttpServletRequest();
    req.setScheme("https");
    req.setServerName("cms.example.com");
    req.setServerPort(443);
    req.setContextPath("/Rhythmyx");
    assertEquals("https://cms.example.com/Rhythmyx/logout", PSLoginServlet.buildPostLogoutUri(req));

    req.setServerPort(8443);
    assertEquals(
        "https://cms.example.com:8443/Rhythmyx/logout", PSLoginServlet.buildPostLogoutUri(req));

    req.addHeader("X-Forwarded-Proto", "http");
    req.setServerPort(8080);
    assertEquals(
        "http://cms.example.com:8080/Rhythmyx/logout", PSLoginServlet.buildPostLogoutUri(req));
  }
}
