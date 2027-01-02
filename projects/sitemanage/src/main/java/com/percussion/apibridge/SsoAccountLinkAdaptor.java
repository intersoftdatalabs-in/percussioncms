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

import com.percussion.rest.sso.ISsoAccountLinkAdaptor;
import com.percussion.rest.sso.SsoLinkedIdentity;
import com.percussion.rest.sso.SsoProviderType;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.sso.PSSsoLinkedIdentity;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import jakarta.servlet.http.HttpSession;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;

/**
 * Self-service SSO account-link adaptor (#8981): the signed-in user's own links only.
 * Current user comes from {@link IPSUserService#getCurrentUser()} (peer: {@code
 * SsoIdpConfigAdaptor}); there is deliberately no way to list/unlink another user's links or
 * to create a link through REST.
 *
 * <p>Unlinking is a sensitive self-service action (#9912, parent #8977): when the signed-in user
 * has an enrolled MFA factor, {@link IPSMfaService#requireStepUpIfEnrolled} throws {@code
 * PSStepUpRequiredException} (mapped to HTTP 428 by {@code SsoAccountLinksResource}) until the
 * user re-verifies in this session; unenrolled users unlink without friction.
 */
@PSSiteManageBean
@Lazy
public class SsoAccountLinkAdaptor implements ISsoAccountLinkAdaptor {

  private static final Logger log = LogManager.getLogger(SsoAccountLinkAdaptor.class);

  private final SsoAccountLinkService linkService;
  private final Supplier<String> currentUserName;
  private IPSMfaService mfaService;

  Supplier<HttpSession> sessionSupplier = AuthMfaAdaptor::resolveCurrentSession;

  @Autowired
  public SsoAccountLinkAdaptor(SsoAccountLinkService linkService, IPSUserService userService) {
    this(linkService, () -> resolveCurrentUserName(userService));
  }

  /** Package-visible constructor for isolated tests. */
  SsoAccountLinkAdaptor(SsoAccountLinkService linkService, Supplier<String> currentUserName) {
    if (linkService == null) {
      throw new IllegalArgumentException("linkService may not be null");
    }
    this.linkService = linkService;
    this.currentUserName = currentUserName != null ? currentUserName : () -> null;
  }

  @Autowired(required = false)
  public void setMfaService(IPSMfaService mfaService) {
    this.mfaService = mfaService;
  }

  /** Package-visible test seam for the current HTTP session used by step-up enforcement. */
  void setSessionSupplier(Supplier<HttpSession> sessionSupplier) {
    this.sessionSupplier =
        sessionSupplier != null ? sessionSupplier : AuthMfaAdaptor::resolveCurrentSession;
  }

  @Override
  public List<SsoLinkedIdentity> listMyLinks() {
    String userName = requireCurrentUserName();
    List<SsoLinkedIdentity> out = new ArrayList<>();
    for (PSSsoLinkedIdentity link : linkService.linksForUser(userName)) {
      out.add(toWire(link));
    }
    out.sort(
        Comparator.comparing(
            SsoLinkedIdentity::getProviderId, String.CASE_INSENSITIVE_ORDER));
    return out;
  }

  @Override
  public boolean unlinkMyLink(String providerId, String subject) {
    String userName = requireCurrentUserName();
    // Recent-MFA step-up (#9912): enrolled users must verify recently; unenrolled users pass
    // through. Checked before mutating so a 428 always precedes any 404 for a missing link.
    if (mfaService != null) {
      mfaService.requireStepUpIfEnrolled(userName, sessionSupplier.get());
    }
    return linkService.unlink(userName, providerId, subject);
  }

  private String requireCurrentUserName() {
    String userName = StringUtils.trimToNull(currentUserName.get());
    if (userName == null) {
      throw new WebApplicationException(
          "Signed-in user required", Response.Status.FORBIDDEN);
    }
    return userName;
  }

  private static String resolveCurrentUserName(IPSUserService userService) {
    if (userService == null) {
      return null;
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      return current == null ? null : StringUtils.trimToNull(current.getName());
    } catch (Exception e) {
      log.debug("Unable to resolve current user for SSO account links: {}", e.getMessage());
      return null;
    }
  }

  static SsoLinkedIdentity toWire(PSSsoLinkedIdentity link) {
    SsoLinkedIdentity wire = new SsoLinkedIdentity();
    wire.setProviderId(link.providerId());
    try {
      wire.setProviderType(SsoProviderType.valueOf(link.providerType()));
    } catch (RuntimeException e) {
      wire.setProviderType(null);
    }
    wire.setSubject(link.subject());
    wire.setLinkedAtEpochMs(link.linkedAtEpochMs());
    return wire;
  }
}
