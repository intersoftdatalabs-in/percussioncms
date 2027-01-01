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

import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

import com.percussion.services.auth.sso.IPSSsoAccountLinkService;
import com.percussion.services.auth.sso.PSSsoLinkedIdentity;
import java.lang.reflect.Field;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;

/**
 * Spring wiring regression for #9785 (found via #9706, observed on a fresh QA cell): two beans
 * implement {@link IPSSsoAccountLinkService} in the same webapp context — the delegating {@code
 * sys_ssoAccountLinkService} ({@link SsoAccountLinkService}) and the database-backed store {@code
 * sys_ssoAccountLinkStore}. The OIDC and SAML login services inject the interface by type, so
 * without a bean-name qualifier context refresh fails with {@code
 * NoUniqueBeanDefinitionException} ({@code sys_ssoOidcLoginService}) and the Rhythmyx ROOT
 * context never starts.
 *
 * <p>This test reproduces that production pairing in one {@link
 * AnnotationConfigApplicationContext}: both interface beans are registered under their production
 * bean names (neither is {@code @Primary} in this test configuration, so only the injection-point
 * {@code @Qualifier} can disambiguate), alongside both login services. Refresh must succeed and
 * both login services must receive the delegating bean — the store it delegates to — never the
 * store bean itself.
 */
@Tag("UnitTest")
class SsoAccountLinkWiringTest {

  // Static so the nested @Configuration can resolve the registry path; JUnit owns cleanup.
  @TempDir static Path tempDir;

  /** Stand-in for the database-backed {@code sys_ssoAccountLinkStore} bean (#9706). */
  static final class FakeDatabaseStore implements IPSSsoAccountLinkService {

    @Override
    public Optional<PSSsoLinkedIdentity> findLink(String providerId, String subject) {
      return Optional.empty();
    }

    @Override
    public List<PSSsoLinkedIdentity> linksForUser(String userName) {
      return List.of();
    }

    @Override
    public PSSsoLinkedIdentity link(
        String providerId, String providerType, String subject, String userName) {
      throw new UnsupportedOperationException("fake store: wiring test only");
    }

    @Override
    public boolean unlink(String userName, String providerId, String subject) {
      return false;
    }
  }

  @Configuration
  static class WiringConfig {

    @Bean
    SsoIdpConfigAdaptor ssoIdpConfigAdaptor() {
      return mock(SsoIdpConfigAdaptor.class);
    }

    @Bean(name = "sys_ssoAccountLinkStore")
    IPSSsoAccountLinkService sysSsoAccountLinkStore() {
      return new FakeDatabaseStore();
    }

    @Bean(name = "sys_ssoAccountLinkService")
    IPSSsoAccountLinkService sysSsoAccountLinkService() {
      Path registryFile = tempDir.resolve("account-links.json");
      return new SsoAccountLinkService(() -> registryFile);
    }

    @Bean
    SsoOidcLoginService ssoOidcLoginService(SsoIdpConfigAdaptor configAdaptor) {
      return new SsoOidcLoginService(configAdaptor);
    }

    @Bean
    SsoSamlLoginService ssoSamlLoginService(SsoIdpConfigAdaptor configAdaptor) {
      return new SsoSamlLoginService(configAdaptor);
    }
  }

  @Test
  void bothLoginServicesReceiveDelegatingBeanWhenStoreBeanCoexists() throws Exception {
    try (AnnotationConfigApplicationContext context =
        new AnnotationConfigApplicationContext(WiringConfig.class)) {
      // The constructor refresh above is the #9785 regression: before the qualifier fix it
      // threw UnsatisfiedDependencyException / NoUniqueBeanDefinitionException for
      // sys_ssoOidcLoginService (and the SAML twin), failing ROOT context startup.

      Object delegating = context.getBean("sys_ssoAccountLinkService");
      Object store = context.getBean("sys_ssoAccountLinkStore");
      assertNotSame(store, delegating, "test fixture must register two distinct interface beans");

      SsoOidcLoginService oidc = context.getBean(SsoOidcLoginService.class);
      assertSame(
          delegating,
          readField(oidc, "accountLinkService"),
          "OIDC login service must be injected with sys_ssoAccountLinkService, not the store");

      SsoSamlLoginService saml = context.getBean(SsoSamlLoginService.class);
      assertSame(
          delegating,
          readField(saml, "accountLinkService"),
          "SAML login service must be injected with sys_ssoAccountLinkService, not the store");
    }
  }

  @Test
  void delegatingServiceIsPrimaryForUnqualifiedTypeResolution() {
    // Defense in depth (#9785): production component scanning registers the delegating
    // service as the @Primary IPSSsoAccountLinkService candidate, so any future unqualified
    // by-type injection also lands on it instead of failing startup; the store bean remains
    // reachable by name (sys_ssoAccountLinkStore).
    assertTrue(
        SsoAccountLinkService.class.isAnnotationPresent(Primary.class),
        "SsoAccountLinkService must be @Primary so by-type resolution picks the delegating bean");
  }

  private static Object readField(Object bean, String fieldName) throws Exception {
    Field field = bean.getClass().getDeclaredField(fieldName);
    field.setAccessible(true);
    return field.get(bean);
  }
}
