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
package com.percussion.services.auth;

import com.percussion.error.PSMissingBeanConfigurationException;
import com.percussion.services.PSBaseServiceLocator;
import com.percussion.services.auth.account.IPSAccountSecurityService;
import com.percussion.services.auth.mail.IPSAuthMailService;
import com.percussion.services.auth.mfa.IPSMfaService;
import com.percussion.services.auth.mfa.IPSPasskeyService;
import com.percussion.services.auth.mfa.IPSRecoveryCodeService;
import com.percussion.services.auth.mfa.IPSTotpService;
import com.percussion.services.auth.policy.IPSAuthPolicyService;
import com.percussion.services.auth.ratelimit.IPSAuthRateLimiter;
import com.percussion.services.auth.readiness.IPSAuthReadinessService;
import com.percussion.services.auth.recovery.IPSAccountRecoveryService;
import com.percussion.services.auth.sso.IPSSsoAccountLinkService;
import com.percussion.services.auth.sso.IPSSsoIdpConfigStore;
import com.percussion.services.auth.sso.IPSSsoLoginPolicyService;
import com.percussion.services.auth.sso.IPSSsoOidcLoginService;
import com.percussion.services.auth.sso.IPSSsoSingleLogoutService;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.scim.IPSScimStateStore;
import com.percussion.services.auth.token.IPSAuthTokenService;

/** Service locator for authentication, MFA, mail, and readiness Spring beans. */
public final class PSAuthServiceLocator extends PSBaseServiceLocator {

  private PSAuthServiceLocator() {}

  public static IPSAuthSecurityDao getAuthSecurityDao()
      throws PSMissingBeanConfigurationException {
    return (IPSAuthSecurityDao) getBean("sys_authSecurityDao");
  }

  public static IPSAuthMailService getAuthMailService()
      throws PSMissingBeanConfigurationException {
    return (IPSAuthMailService) getBean("sys_authMailService");
  }

  public static IPSAuthReadinessService getAuthReadinessService()
      throws PSMissingBeanConfigurationException {
    return (IPSAuthReadinessService) getBean("sys_authReadinessService");
  }

  public static IPSAuthRateLimiter getAuthRateLimiter()
      throws PSMissingBeanConfigurationException {
    return (IPSAuthRateLimiter) getBean("sys_authRateLimiter");
  }

  public static IPSAuthTokenService getAuthTokenService()
      throws PSMissingBeanConfigurationException {
    return (IPSAuthTokenService) getBean("sys_authTokenService");
  }

  public static IPSAccountSecurityService getAccountSecurityService()
      throws PSMissingBeanConfigurationException {
    return (IPSAccountSecurityService) getBean("sys_accountSecurityService");
  }

  public static IPSTotpService getTotpService() throws PSMissingBeanConfigurationException {
    return (IPSTotpService) getBean("sys_totpService");
  }

  public static IPSRecoveryCodeService getRecoveryCodeService()
      throws PSMissingBeanConfigurationException {
    return (IPSRecoveryCodeService) getBean("sys_recoveryCodeService");
  }

  public static IPSAuthPolicyService getAuthPolicyService()
      throws PSMissingBeanConfigurationException {
    return (IPSAuthPolicyService) getBean("sys_authPolicyService");
  }

  public static IPSMfaService getMfaService() throws PSMissingBeanConfigurationException {
    return (IPSMfaService) getBean("sys_mfaService");
  }

  public static IPSPasskeyService getPasskeyService()
      throws PSMissingBeanConfigurationException {
    return (IPSPasskeyService) getBean("sys_passkeyService");
  }

  public static IPSAccountRecoveryService getAccountRecoveryService()
      throws PSMissingBeanConfigurationException {
    return (IPSAccountRecoveryService) getBean("sys_accountRecoveryService");
  }

  /**
   * OIDC Authorization Code + PKCE login service (#8979). The implementation lives in {@code
   * projects/sitemanage} and is published in the shared Rhythmyx application context.
   */
  public static IPSSsoOidcLoginService getSsoOidcLoginService()
      throws PSMissingBeanConfigurationException {
    return (IPSSsoOidcLoginService) getBean("sys_ssoOidcLoginService");
  }

  /**
   * SSO account-linking store (#8981). The implementation lives in {@code projects/sitemanage}
   * and is published in the shared Rhythmyx application context.
   */
  public static IPSSsoAccountLinkService getSsoAccountLinkService()
      throws PSMissingBeanConfigurationException {
    return (IPSSsoAccountLinkService) getBean("sys_ssoAccountLinkService");
  }

  /** SSO_ONLY / break-glass local-login policy (#8981); implementation in {@code sitemanage}. */
  public static IPSSsoLoginPolicyService getSsoLoginPolicyService()
      throws PSMissingBeanConfigurationException {
    return (IPSSsoLoginPolicyService) getBean("sys_ssoLoginPolicyService");
  }

  /** Single Logout redirect builder (#8981); implementation in {@code sitemanage}. */
  public static IPSSsoSingleLogoutService getSsoSingleLogoutService()
      throws PSMissingBeanConfigurationException {
    return (IPSSsoSingleLogoutService) getBean("sys_ssoSingleLogoutService");
  }

  /**
   * Shared SSO state store (#9533): database-backed SAML assertion replay records and pending
   * login transactions shared across cluster nodes ({@code PSSsoStateStoreDao}).
   */
  public static IPSSsoStateStore getSsoStateStore() throws PSMissingBeanConfigurationException {
    return (IPSSsoStateStore) getBean("sys_ssoStateStore");
  }

  /**
   * Shared SCIM provisioning state store (#9705): database-backed SCIM configuration/tokens,
   * deactivated users, and resource metadata shared across cluster nodes ({@code
   * PSScimStateStoreDao}).
   */
  public static IPSScimStateStore getScimStateStore() throws PSMissingBeanConfigurationException {
    return (IPSScimStateStore) getBean("sys_scimStateStore");
  }

  /**
   * Shared SSO account-link store (#9706): database-backed user-to-IdP-subject links over {@code
   * PSX_SSO_ACCOUNT_LINK} ({@code PSSsoAccountLinkDao}), shared across cluster nodes. The
   * sitemanage {@code sys_ssoAccountLinkService} bean delegates to it when available and keeps
   * the legacy JSON registry otherwise.
   */
  public static IPSSsoAccountLinkService getSsoAccountLinkStore()
      throws PSMissingBeanConfigurationException {
    return (IPSSsoAccountLinkService) getBean("sys_ssoAccountLinkStore");
  }

  /**
   * Shared SSO IdP configuration store (#9798): database-backed provider configurations over
   * {@code PSX_SSO_IDP_CONFIG} ({@code PSSsoIdpConfigDao}), shared across cluster nodes. The
   * sitemanage {@code SsoIdpConfigAdaptor} delegates to it when available and keeps the legacy
   * {@code rxconfig/SsoIdp/idp-configs.json} registry otherwise.
   */
  public static IPSSsoIdpConfigStore getSsoIdpConfigStore()
      throws PSMissingBeanConfigurationException {
    return (IPSSsoIdpConfigStore) getBean("sys_ssoIdpConfigStore");
  }
}
