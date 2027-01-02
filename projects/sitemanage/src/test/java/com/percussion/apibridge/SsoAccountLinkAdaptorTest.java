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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import com.percussion.rest.sso.SsoLinkedIdentity;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.mfa.PSStepUpRequiredException;
import jakarta.servlet.http.HttpSession;
import jakarta.ws.rs.WebApplicationException;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockHttpSession;

/**
 * Self-service SSO account-link adaptor (#8981): only the signed-in user's own links, plus
 * recent-MFA step-up enforcement on unlink (#9912, parent #8977).
 */
@Tag("UnitTest")
class SsoAccountLinkAdaptorTest {

  @TempDir Path tempDir;
  private SsoAccountLinkService linkService;
  private AtomicReference<String> currentUser;
  private SsoAccountLinkAdaptor adaptor;

  @BeforeEach
  void setUp() {
    Path file = tempDir.resolve("account-links.json");
    linkService = new SsoAccountLinkService(() -> file);
    currentUser = new AtomicReference<>("alice");
    adaptor = new SsoAccountLinkAdaptor(linkService, currentUser::get);
  }

  @Test
  void listsOnlyCurrentUsersLinksAsWireDtos() {
    linkService.link("corp", "OIDC", "sub-1", "alice");
    linkService.link("corp", "OIDC", "sub-2", "bob");

    List<SsoLinkedIdentity> mine = adaptor.listMyLinks();

    assertEquals(1, mine.size());
    assertEquals("corp", mine.get(0).getProviderId());
    assertEquals("sub-1", mine.get(0).getSubject());
    assertEquals("OIDC", String.valueOf(mine.get(0).getProviderType()));
    assertTrue(mine.get(0).getLinkedAtEpochMs() > 0);
  }

  @Test
  void unlinkAffectsOnlyCurrentUsersLinks() {
    linkService.link("corp", "OIDC", "sub-1", "alice");
    linkService.link("corp", "OIDC", "sub-2", "bob");

    assertFalse(adaptor.unlinkMyLink("corp", "sub-2"));
    assertTrue(adaptor.unlinkMyLink("corp", "sub-1"));
    assertEquals("bob", linkService.resolveLinkedUserName("corp", "sub-2").orElseThrow());
  }

  @Test
  void signedOutCallerIsForbidden() {
    currentUser.set(null);

    WebApplicationException listEx =
        assertThrows(WebApplicationException.class, adaptor::listMyLinks);
    assertEquals(403, listEx.getResponse().getStatus());
    WebApplicationException unlinkEx =
        assertThrows(WebApplicationException.class, () -> adaptor.unlinkMyLink("corp", "sub-1"));
    assertEquals(403, unlinkEx.getResponse().getStatus());
  }

  @Test
  void unlinkRequiresRecentStepUpWhenMfaEnrolled() {
    linkService.link("corp", "OIDC", "sub-1", "alice");
    HttpSession session = new MockHttpSession();
    IPSMfaService mfa = mock(IPSMfaService.class);
    doThrow(new PSStepUpRequiredException("Recent MFA verification is required"))
        .when(mfa)
        .requireStepUpIfEnrolled("alice", session);
    adaptor.setMfaService(mfa);
    adaptor.setSessionSupplier(() -> session);

    PSStepUpRequiredException ex =
        assertThrows(PSStepUpRequiredException.class, () -> adaptor.unlinkMyLink("corp", "sub-1"));
    assertEquals("Recent MFA verification is required", ex.getMessage());
    verify(mfa).requireStepUpIfEnrolled("alice", session);
    // The link must remain when step-up blocks the unlink.
    assertTrue(linkService.resolveLinkedUserName("corp", "sub-1").isPresent());
  }

  @Test
  void unlinkSucceedsWhenMfaNotEnrolledOrRecentlyVerified() {
    linkService.link("corp", "OIDC", "sub-1", "alice");
    linkService.link("corp", "OIDC", "sub-2", "alice");
    HttpSession session = new MockHttpSession();
    IPSMfaService mfa = mock(IPSMfaService.class);
    adaptor.setMfaService(mfa);
    adaptor.setSessionSupplier(() -> session);

    // No exception from requireStepUpIfEnrolled means unenrolled or within the step-up window.
    assertTrue(adaptor.unlinkMyLink("corp", "sub-1"));
    verify(mfa).requireStepUpIfEnrolled("alice", session);
    assertFalse(linkService.resolveLinkedUserName("corp", "sub-1").isPresent());
    assertTrue(linkService.resolveLinkedUserName("corp", "sub-2").isPresent());
  }

  @Test
  void listDoesNotRequireStepUpEvenWhenMfaEnrolled() {
    linkService.link("corp", "OIDC", "sub-1", "alice");
    IPSMfaService mfa = mock(IPSMfaService.class);
    adaptor.setMfaService(mfa);

    assertEquals(1, adaptor.listMyLinks().size());
    verifyNoInteractions(mfa);
  }

  @Test
  void missingMfaServiceSkipsStepUpCheck() {
    // Isolated unit contexts without an MFA service behave like unenrolled users.
    linkService.link("corp", "OIDC", "sub-1", "alice");
    IPSMfaService mfa = mock(IPSMfaService.class);
    adaptor.setMfaService(mfa);
    adaptor.setMfaService(null);

    assertTrue(adaptor.unlinkMyLink("corp", "sub-1"));
    verifyNoInteractions(mfa);
  }
}
