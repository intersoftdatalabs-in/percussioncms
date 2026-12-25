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

import com.percussion.rest.sso.SsoIdpConfig;
import com.percussion.rest.sso.SsoLoginPolicy;
import com.percussion.server.PSServer;
import com.percussion.services.auth.sso.IPSSsoLoginPolicyService;
import com.percussion.services.auth.sso.PSSsoLocalLoginPolicy;
import com.percussion.system.utils.PSSiteManageBean;
import java.util.List;
import java.util.function.Function;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;

/**
 * {@code SSO_ONLY} / break-glass policy over the IdP configuration registry (#8981).
 *
 * <p>Decision table (see {@link PSSsoLocalLoginPolicy}): no enabled {@code SSO_ONLY}
 * provider → local passwords allowed for everyone. Any enabled {@code SSO_ONLY} provider →
 * local passwords allowed only for break-glass admins: a credential-verified user holding the
 * exact CMS {@code Admin} role while break-glass is enabled. Break-glass enablement comes
 * from the {@code auth.sso.breakGlassLocalAdminEnabled} server property when set (an
 * emergency override independent of IdP configuration), otherwise from the enabled
 * {@code SSO_ONLY} providers' {@code breakGlassLocalAdminEnabled} flags (at least one must
 * permit it; the stored default is {@code true}). Registry failures evaluate as {@link
 * PSSsoLocalLoginPolicy#HYBRID_DEFAULT} so an IdP misconfiguration can never lock local
 * sign-in out entirely.
 */
@PSSiteManageBean("sys_ssoLoginPolicyService")
@Lazy
public class SsoLoginPolicyService implements IPSSsoLoginPolicyService {

  private static final Logger log = LogManager.getLogger(SsoLoginPolicyService.class);

  static final String BREAK_GLASS_PROPERTY = "auth.sso.breakGlassLocalAdminEnabled";
  static final String ADMIN_ROLE = "Admin";

  private final SsoIdpConfigAdaptor configAdaptor;
  private final Function<String, List<String>> rolesForUser;
  private final Supplier<String> breakGlassOverride;

  @Autowired
  public SsoLoginPolicyService(SsoIdpConfigAdaptor configAdaptor) {
    this(
        configAdaptor,
        userName -> new PsSsoRoleDirectory().rolesForUser(userName),
        SsoLoginPolicyService::serverBreakGlassOverride);
  }

  /** Package-visible constructor for isolated tests (fake configs, roles, server property). */
  SsoLoginPolicyService(
      SsoIdpConfigAdaptor configAdaptor,
      Function<String, List<String>> rolesForUser,
      Supplier<String> breakGlassOverride) {
    if (configAdaptor == null) {
      throw new IllegalArgumentException("configAdaptor may not be null");
    }
    this.configAdaptor = configAdaptor;
    this.rolesForUser = rolesForUser != null ? rolesForUser : userName -> List.of();
    this.breakGlassOverride =
        breakGlassOverride != null ? breakGlassOverride : () -> null;
  }

  @Override
  public PSSsoLocalLoginPolicy publicLoginPolicy() {
    List<SsoIdpConfig> enabled;
    try {
      enabled = configAdaptor.listEnabledProvidersForLogin();
    } catch (RuntimeException e) {
      log.warn("SSO login policy unavailable, defaulting to hybrid local sign-in: {}", e.getMessage());
      return PSSsoLocalLoginPolicy.HYBRID_DEFAULT;
    }
    return evaluate(enabled, parseOverride(breakGlassOverride.get()));
  }

  @Override
  public boolean isLocalPasswordAllowedFor(String userName) {
    PSSsoLocalLoginPolicy policy = publicLoginPolicy();
    if (!policy.ssoOnly()) {
      return true;
    }
    return policy.allowsLocalPasswordFor(isAdmin(userName));
  }

  private boolean isAdmin(String userName) {
    if (StringUtils.isBlank(userName)) {
      return false;
    }
    try {
      List<String> roles = rolesForUser.apply(userName.trim());
      if (roles == null) {
        return false;
      }
      for (String role : roles) {
        if (ADMIN_ROLE.equalsIgnoreCase(StringUtils.trimToEmpty(role))) {
          return true;
        }
      }
      return false;
    } catch (RuntimeException e) {
      log.warn("SSO break-glass role lookup failed for user: {}", e.getMessage());
      return false;
    }
  }

  /**
   * Pure policy aggregation over the enabled providers. Package-visible for isolated tests.
   *
   * @param enabled enabled provider configurations (may be {@code null})
   * @param breakGlassOverride server-property override, or {@code null} for provider flags
   */
  static PSSsoLocalLoginPolicy evaluate(List<SsoIdpConfig> enabled, Boolean breakGlassOverride) {
    boolean ssoOnly = false;
    boolean providerBreakGlass = false;
    if (enabled != null) {
      for (SsoIdpConfig cfg : enabled) {
        if (cfg == null || !Boolean.TRUE.equals(cfg.getEnabled())) {
          continue;
        }
        if (cfg.getPolicy() == SsoLoginPolicy.SSO_ONLY) {
          ssoOnly = true;
          if (!Boolean.FALSE.equals(cfg.getBreakGlassLocalAdminEnabled())) {
            providerBreakGlass = true;
          }
        }
      }
    }
    boolean breakGlass = breakGlassOverride != null ? breakGlassOverride : providerBreakGlass;
    if (!ssoOnly) {
      return new PSSsoLocalLoginPolicy(true, false, true);
    }
    return new PSSsoLocalLoginPolicy(false, true, breakGlass);
  }

  static Boolean parseOverride(String raw) {
    String value = StringUtils.trimToEmpty(raw);
    if (value.isEmpty()) {
      return null;
    }
    if ("true".equalsIgnoreCase(value)) {
      return Boolean.TRUE;
    }
    if ("false".equalsIgnoreCase(value)) {
      return Boolean.FALSE;
    }
    return null;
  }

  private static String serverBreakGlassOverride() {
    try {
      return PSServer.getProperty(BREAK_GLASS_PROPERTY, null);
    } catch (RuntimeException e) {
      // Server not initialized (unit tests) — provider flags govern.
      return null;
    }
  }
}
