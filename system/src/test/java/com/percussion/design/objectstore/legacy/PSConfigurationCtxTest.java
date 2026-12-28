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
package com.percussion.design.objectstore.legacy;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.legacy.security.deprecated.PSLegacyEncrypter;
import com.percussion.utils.container.IPSJndiDatasource;
import com.percussion.utils.container.PSJndiDatasourceImpl;
import com.percussion.utils.container.PSMissingApplicationPolicyException;
import com.percussion.utils.testing.PSTestResourceUtils;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Behavioral tests for {@link PSConfigurationCtx} JNDI datasource loading (Erlang BLOCK #1, PR
 * #9350). Datasources that reference a JBoss security domain must have their credentials resolved
 * from the login configuration file the way the container loading path does, instead of loading
 * with null userId/password and a retained security domain.
 */
public class PSConfigurationCtxTest extends PSBaseConverterTest {

  private static final String SECRET_KEY = "test-secret-key-123";
  private static final String SECURITY_DOMAIN = "rx.datasource.jdbc_RhythmyxData";
  private static final String PLAIN_PASSWORD = "demo-secret";

  @TempDir private Path m_tempDir;

  /**
   * A security-domain datasource loads with the userId/password from the matching login-config
   * policy (password decrypted with the context secret key) and a cleared security domain.
   */
  @Test
  public void testSecurityDomainCredentialsResolvedFromLoginConfig() throws Exception {
    IPSConfigFileLocator locator =
        initLocator(securityDomainDsXml(SECURITY_DOMAIN), loginConfigXml(SECURITY_DOMAIN));

    PSConfigurationCtx ctx = new PSConfigurationCtx(locator, SECRET_KEY);

    List<IPSJndiDatasource> datasources = ctx.getJndiDatasources();
    assertEquals(1, datasources.size());
    IPSJndiDatasource ds = datasources.get(0);
    assertEquals("jdbc/RhythmyxData", ds.getName());
    assertEquals("cmsper", ds.getUserId());
    assertEquals(PLAIN_PASSWORD, ds.getPassword());
    assertNull(ds.getSecurityDomain(), "security domain must be cleared after resolution");
  }

  /**
   * A security domain with no matching login-config policy fails fast instead of silently loading
   * a credential-less datasource.
   */
  @Test
  public void testMissingSecurityDomainPolicyThrows() throws Exception {
    IPSConfigFileLocator locator =
        initLocator(
            securityDomainDsXml("rx.datasource.jdbc_NoSuchDatasource"),
            loginConfigXml(SECURITY_DOMAIN));

    assertThrows(
        PSMissingApplicationPolicyException.class,
        () -> new PSConfigurationCtx(locator, SECRET_KEY));
  }

  /**
   * Regression (Erlang BLOCK/P1, PR #9350): installing the rx-ds.xml-derived context list into
   * the container config must not delete Jetty-only datasources. The merge keeps the incoming
   * (context) entries in order — they win on a JNDI-name conflict — and then appends
   * container-only entries that are absent from the incoming list, in container order. This is
   * the list the container save rewrites into {@code perc-ds.properties}, so the Jetty-only
   * entry must survive alongside the context entries.
   */
  @Test
  public void testMergeDatasourcesByNamePreservesContainerOnlyEntries() {
    IPSJndiDatasource jettyOnly =
        new PSJndiDatasourceImpl(
            "jdbc/JettyOnly", "driver", "com.example.Driver", "jettyserver", "sa", "demo");
    IPSJndiDatasource staleRxDefault =
        new PSJndiDatasourceImpl(
            "jdbc/rxdefault", "driver", "com.example.Driver", "stale-server", "sa", "demo");
    IPSJndiDatasource ctxRxDefault =
        new PSJndiDatasourceImpl(
            "jdbc/rxdefault", "driver", "com.example.Driver", "bender", "sa", "demo");
    IPSJndiDatasource created =
        new PSJndiDatasourceImpl(
            "jdbc/LookupDB", "driver", "com.example.Driver", "other", "sa", "demo");

    List<IPSJndiDatasource> merged =
        PSConfigurationCtx.mergeDatasourcesByName(
            List.of(jettyOnly, staleRxDefault), List.of(ctxRxDefault, created));

    assertEquals(
        List.of("jdbc/rxdefault", "jdbc/LookupDB", "jdbc/JettyOnly"),
        merged.stream().map(IPSJndiDatasource::getName).toList());
    // The context entry wins on conflict: the stale container rxdefault is not installed.
    assertSame(ctxRxDefault, merged.get(0));
    assertSame(created, merged.get(1));
    assertSame(jettyOnly, merged.get(2));
  }

  /**
   * The merge is a no-op copy for the degenerate sides (Erlang BLOCK/P1, PR #9350): a null or
   * empty incoming list leaves every container entry installed, and the same-reference case
   * (missing/empty rx-ds.xml fallback, where the context list IS the container list) neither
   * drops nor duplicates entries.
   */
  @Test
  public void testMergeDatasourcesByNameWithNullOrEmptySides() {
    IPSJndiDatasource jettyOnly =
        new PSJndiDatasourceImpl(
            "jdbc/JettyOnly", "driver", "com.example.Driver", "jettyserver", "sa", "demo");
    IPSJndiDatasource created =
        new PSJndiDatasourceImpl(
            "jdbc/LookupDB", "driver", "com.example.Driver", "other", "sa", "demo");
    List<IPSJndiDatasource> container = List.of(jettyOnly);
    List<IPSJndiDatasource> incoming = List.of(created);

    assertEquals(container, PSConfigurationCtx.mergeDatasourcesByName(container, null));
    assertEquals(container, PSConfigurationCtx.mergeDatasourcesByName(container, List.of()));
    assertEquals(incoming, PSConfigurationCtx.mergeDatasourcesByName(null, incoming));
    assertTrue(PSConfigurationCtx.mergeDatasourcesByName(null, null).isEmpty());

    List<IPSJndiDatasource> sameReference = new ArrayList<>(List.of(jettyOnly, created));
    List<IPSJndiDatasource> mergedSame =
        PSConfigurationCtx.mergeDatasourcesByName(sameReference, sameReference);
    assertEquals(sameReference, mergedSame);
    assertEquals(2, mergedSame.size());
  }

  private IPSConfigFileLocator initLocator(String jndiDsXml, String loginConfigXml)
      throws Exception {
    Path springFile = m_tempDir.resolve("server-beans-empty-ds.xml");
    Files.writeString(
        springFile,
        """
        <beans xmlns="http://www.springframework.org/schema/beans">
          <bean id="sys_datasourceResolver" class="com.percussion.utils.jdbc.PSDatasourceResolver">
            <!--<property name="repositoryDatasource" value="rxdefault"/>-->
          </bean>
        </beans>
        """);
    Path jndiFile = m_tempDir.resolve("rx-ds.xml");
    Files.writeString(jndiFile, jndiDsXml);
    Path loginFile = m_tempDir.resolve("login-config.xml");
    Files.writeString(loginFile, loginConfigXml);

    return initFileLocator(
        PSTestResourceUtils.getFile(
                PSBaseConverterTest.class, PSLegacyServerConfigTest.TEST_LEGACY_CONFIG_FILE, null)
            .getAbsolutePath(),
        springFile.toAbsolutePath().toString(),
        jndiFile.toAbsolutePath().toString(),
        loginFile.toAbsolutePath().toString());
  }

  private static String securityDomainDsXml(String securityDomain) {
    return """
        <?xml version="1.0" encoding="UTF-8"?>
        <datasources>
          <local-tx-datasource>
            <jndi-name>jdbc/RhythmyxData</jndi-name>
            <connection-url>jdbc:jtds:sqlserver://bender</connection-url>
            <driver-class>net.sourceforge.jtds.jdbc.Driver</driver-class>
            <security-domain>%s</security-domain>
            <metadata>
              <type-mapping>MS SQLSERVER2000</type-mapping>
            </metadata>
            <min-pool-size>5</min-pool-size>
            <max-pool-size>100</max-pool-size>
            <idle-timeout-minutes>15</idle-timeout-minutes>
          </local-tx-datasource>
        </datasources>
        """
        .formatted(securityDomain);
  }

  private static String loginConfigXml(String securityDomain) {
    String encryptedPassword =
        PSLegacyEncrypter.getInstance(null).encrypt(PLAIN_PASSWORD, SECRET_KEY);
    return """
        <?xml version="1.0" encoding="UTF-8"?>
        <policy>
          <application-policy name="%s">
            <authentication>
              <login-module
                  code="com.percussion.services.security.loginmods.PSSecureIdentityLoginModule"
                  flag="required">
                <module-option name="username">cmsper</module-option>
                <module-option name="password">%s</module-option>
                <module-option name="managedConnectionFactoryName">jboss.jca:service=LocalTxCM,name=jdbc/RhythmyxData</module-option>
              </login-module>
            </authentication>
          </application-policy>
        </policy>
        """
        .formatted(securityDomain, encryptedPassword);
  }
}
