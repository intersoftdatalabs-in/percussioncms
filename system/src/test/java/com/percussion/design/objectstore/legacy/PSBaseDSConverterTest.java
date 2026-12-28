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
package com.percussion.design.objectstore.legacy;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.design.objectstore.PSUnknownNodeTypeException;
import com.percussion.legacy.security.deprecated.PSLegacyEncrypter;
import com.percussion.security.PSEncryptor;
import com.percussion.utils.container.IPSJndiDatasource;
import com.percussion.utils.container.PSJndiDatasourceImpl;
import com.percussion.utils.container.config.model.impl.BaseContainerUtils;
import com.percussion.utils.io.PathUtils;
import com.percussion.utils.jdbc.IPSDatasourceConfig;
import com.percussion.utils.jdbc.IPSDatasourceResolver;
import com.percussion.utils.jdbc.PSDatasourceConfig;
import com.percussion.utils.jdbc.PSDatasourceResolver;
import com.percussion.utils.testing.PSTestResourceUtils;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Regression tests for {@link PSBaseDSConverter} datasource resolution (Erlang BLOCK #1/#2, PR
 * #9350). The shipped Jetty {@code server-beans.xml} comments out the {@code
 * sys_datasourceResolver} bean properties, so loading that bean throws; resolution must fall
 * back to the container-backed resolver (the canonical Jetty {@code perc-ds.properties} store),
 * and newly created configurations resolved through the container must be saved through the
 * container store.
 */
public class PSBaseDSConverterTest extends PSBaseConverterTest {

  @TempDir private Path m_tempDir;

  /** Converter under test with the container resolver/save seams replaced by fixtures. */
  private static class TestConverter extends PSBaseDSConverter {
    private final IPSDatasourceResolver m_containerResolver;
    private boolean m_containerSaved;
    private final List<String> m_events = new ArrayList<>();
    private List<String> m_syncedJndiNames = List.of();
    private List<String> m_savedConfigNames = List.of();
    private List<String> m_savedJndiNames = List.of();
    private BaseContainerUtils m_containerConfig;
    private boolean m_useProductionSync;

    TestConverter(
        PSConfigurationCtx ctx,
        IPSRepositoryInfo repositoryInfo,
        boolean updateConfig,
        IPSDatasourceResolver containerResolver) {
      super(ctx, repositoryInfo, updateConfig);
      m_containerResolver = containerResolver;
    }

    @Override
    protected IPSDatasourceResolver getContainerDatasourceResolver() {
      return m_containerResolver;
    }

    @Override
    protected BaseContainerUtils getContainerConfig() {
      return m_containerConfig != null
          ? m_containerConfig
          : super.getContainerConfig();
    }

    @Override
    protected void syncJndiDatasourcesToContainerConfig() {
      if (m_useProductionSync) {
        // Run the production merge-by-name sync against the fake container config.
        super.syncJndiDatasourcesToContainerConfig();
        m_syncedJndiNames =
            m_containerConfig.getDatasources().stream().map(IPSJndiDatasource::getName).toList();
      } else {
        m_syncedJndiNames =
            m_configCtx.getJndiDatasources().stream().map(IPSJndiDatasource::getName).toList();
      }
      m_events.add("sync");
    }

    @Override
    protected void saveContainerDatasourceConfig() {
      m_containerSaved = true;
      m_savedConfigNames =
          m_containerResolver.getDatasourceConfigurations().stream()
              .map(IPSDatasourceConfig::getName)
              .toList();
      if (m_containerConfig != null) {
        m_savedJndiNames =
            m_containerConfig.getDatasources().stream().map(IPSJndiDatasource::getName).toList();
      }
      m_events.add("save");
    }

    boolean isContainerSaved() {
      return m_containerSaved;
    }

    String resolve(IPSJndiDatasource ds, String database, String origin) {
      return getDatasourceName(ds, database, origin);
    }

    String resolveFull(String driverName, String server, String database, String origin)
        throws PSUnknownNodeTypeException {
      return super.resolveToDatasource(driverName, server, database, origin);
    }
  }

  /**
   * The shipped Jetty shape: the {@code sys_datasourceResolver} bean exists but its {@code
   * <property>} elements are commented out, so {@code PSDatasourceResolver.fromXml} fails.
   */
  @Test
  public void testGetDatasourceNameWithEmptySpringBeanFallsBackToContainer() throws Exception {
    PSConfigurationCtx ctx = new PSConfigurationCtx(initLocatorWithEmptyDatasourceBean(), "test-secret-key");
    PSDatasourceResolver containerResolver = containerResolver();
    TestConverter converter = new TestConverter(ctx, null, false, containerResolver);

    IPSJndiDatasource ds =
        new PSJndiDatasourceImpl(
            "jdbc/rxdefault", "driver", "com.example.Driver", "server", "sa", "demo");

    // Matches the container repository configuration: empty name signifies the
    // repository datasource, and no "Unable to load datasource resolver" failure.
    assertEquals("", converter.resolve(ds, "rxrhino", "dbo"));
    assertFalse(converter.isContainerSaved());
  }

  /** A new configuration created via the container resolver is saved to the container store. */
  @Test
  public void testNewDatasourceConfigViaContainerIsSavedToContainerStore() throws Exception {
    PSConfigurationCtx ctx = new PSConfigurationCtx(initLocatorWithEmptyDatasourceBean(), "test-secret-key");
    PSDatasourceResolver containerResolver = containerResolver();
    TestConverter converter =
        new TestConverter(ctx, nonMatchingRepositoryInfo(), true, containerResolver);

    IPSJndiDatasource ds =
        new PSJndiDatasourceImpl(
            "jdbc/otherds", "otherdriver", "com.example.OtherDriver", "otherserver", "sa", "demo");

    assertEquals("otherds", converter.resolve(ds, "otherdb", "dbo"));
    assertTrue(
        converter.isContainerSaved(),
        "new config resolved through the container must be saved through the container store");

    List<IPSDatasourceConfig> configs = containerResolver.getDatasourceConfigurations();
    assertEquals(2, configs.size());
    IPSDatasourceConfig created = configs.get(1);
    assertEquals("otherds", created.getName());
    assertEquals("jdbc/otherds", created.getDataSource());
    assertEquals("otherdb", created.getDatabase());
    assertEquals("dbo", created.getOrigin());

    // The state the Jetty adapter's container save persists to perc-ds.properties.
    assertTrue(containerResolver.getProperties().containsValue("jdbc/otherds"));
  }

  /**
   * Conversion that creates both a new JNDI datasource (from the backend credential) and a new
   * resolver config persists them atomically: the context JNDI list is synced into the container
   * config before the container save, so the resolver entry does not dangle when the ctx list is
   * detached from the container list (Erlang BLOCK #2, PR #9350).
   */
  @Test
  public void testConversionCreatesJndiAndResolverPersistedTogether() throws Exception {
    PSConfigurationCtx ctx =
        new PSConfigurationCtx(initLocatorWithEmptyDatasourceBean(), oldSecurityKey());
    // The rx-ds fixture list is detached from the container config list.
    assertEquals(1, ctx.getJndiDatasources().size());

    PSDatasourceResolver containerResolver = containerResolver();
    TestConverter converter =
        new TestConverter(ctx, nonMatchingRepositoryInfo(), true, containerResolver);

    // Driver + backend credential ("Lookup DB" on //other) exist in the
    // server fixture, but no JNDI datasource or resolver config matches this
    // server/database yet.
    String configName = converter.resolveFull("jtds:sqlserver", "//other", "otherdb", "dbo");

    assertEquals("LookupDB", configName);

    // The converter created the JNDI datasource from the backend credential.
    assertEquals(2, ctx.getJndiDatasources().size());
    assertTrue(
        ctx.getJndiDatasources().stream().anyMatch(ds -> ds.getName().equals("jdbc/LookupDB")));

    // The sync ran before the container save and carried the new JNDI
    // datasource into the state the save persists, together with the new
    // resolver config.
    assertTrue(converter.isContainerSaved());
    assertEquals(List.of("sync", "save"), converter.m_events);
    assertTrue(converter.m_syncedJndiNames.contains("jdbc/LookupDB"));
    assertTrue(converter.m_savedConfigNames.contains("LookupDB"));
    assertTrue(
        containerResolver.getDatasourceConfigurations().stream()
            .anyMatch(
                config ->
                    config.getName().equals("LookupDB")
                        && config.getDataSource().equals("jdbc/LookupDB")));
  }

  /**
   * Regression (Erlang BLOCK/P1, PR #9350): the production sync runs the merge-by-name install,
   * so when the legacy rx-ds.xml-derived context list is synced into the container config
   * before the container save, a datasource that exists only in the container store (on Jetty,
   * {@code perc-ds.properties}) and is absent from rx-ds.xml survives the save alongside the
   * context/converter-created entries — instead of being deleted when the save rewrites {@code
   * perc-ds.properties} from the installed list alone. A same-named container entry loses to the
   * context entry (no duplicate).
   */
  @Test
  public void testSyncPreservesJettyOnlyDatasourcesOnContainerSave() throws Exception {
    PSConfigurationCtx ctx =
        new PSConfigurationCtx(initLocatorWithEmptyDatasourceBean(), oldSecurityKey());
    // rx-ds fixture: one context datasource (jdbc/rxdefault), detached from the container list.
    assertEquals(1, ctx.getJndiDatasources().size());

    IPSJndiDatasource jettyOnly =
        new PSJndiDatasourceImpl(
            "jdbc/JettyOnly", "driver", "com.example.Driver", "jettyserver", "sa", "demo");
    IPSJndiDatasource staleRxDefault =
        new PSJndiDatasourceImpl(
            "jdbc/rxdefault", "driver", "com.example.Driver", "stale-server", "sa", "demo");
    BaseContainerUtils containerConfig = new BaseContainerUtils();
    containerConfig.setDatasources(new ArrayList<>(List.of(jettyOnly, staleRxDefault)));

    PSDatasourceResolver containerResolver = containerResolver();
    TestConverter converter =
        new TestConverter(ctx, nonMatchingRepositoryInfo(), true, containerResolver);
    converter.m_containerConfig = containerConfig;
    converter.m_useProductionSync = true;

    // Same conversion as the atomic-persist test: creates jdbc/LookupDB + resolver config.
    String configName = converter.resolveFull("jtds:sqlserver", "//other", "otherdb", "dbo");

    assertEquals("LookupDB", configName);
    assertTrue(converter.isContainerSaved());
    assertEquals(List.of("sync", "save"), converter.m_events);

    List<IPSJndiDatasource> installed = containerConfig.getDatasources();
    List<String> installedNames = installed.stream().map(IPSJndiDatasource::getName).toList();
    // Context entries (rxdefault + converter-created LookupDB) plus the preserved
    // Jetty-only entry; the stale same-named container entry is replaced, not duplicated.
    assertEquals(3, installed.size());
    assertTrue(installedNames.contains("jdbc/JettyOnly"));
    assertTrue(installedNames.contains("jdbc/LookupDB"));
    assertEquals(
        1, installedNames.stream().filter(name -> name.equals("jdbc/rxdefault")).count());
    IPSJndiDatasource installedRxDefault =
        installed.stream()
            .filter(ds -> ds.getName().equals("jdbc/rxdefault"))
            .findFirst()
            .orElseThrow();
    assertSame(ctx.getJndiDatasources().get(0), installedRxDefault);

    // The state persisted at save time (what perc-ds.properties is rewritten from) preserved
    // the Jetty-only entry alongside the new one.
    assertTrue(converter.m_syncedJndiNames.contains("jdbc/JettyOnly"));
    assertTrue(converter.m_savedJndiNames.contains("jdbc/JettyOnly"));
    assertTrue(converter.m_savedJndiNames.contains("jdbc/LookupDB"));
  }

  private static String oldSecurityKey() {
    return PSLegacyEncrypter.getInstance(
            PathUtils.getRxDir().getAbsolutePath().concat(PSEncryptor.SECURE_DIR))
        .OLD_SECURITY_KEY();
  }

  private IPSConfigFileLocator initLocatorWithEmptyDatasourceBean() throws Exception {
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
    return initFileLocator(
        PSTestResourceUtils.getFile(
                PSBaseConverterTest.class, PSLegacyServerConfigTest.TEST_LEGACY_CONFIG_FILE, null)
            .getAbsolutePath(),
        springFile.toAbsolutePath().toString(),
        PSTestResourceUtils.getFile(PSBaseConverterTest.class, TEST_DATASOURCE_FILE, null)
            .getAbsolutePath(),
        PSTestResourceUtils.getFile(PSBaseConverterTest.class, TEST_LOGIN_CFG_FILE, null)
            .getAbsolutePath());
  }

  private static PSDatasourceResolver containerResolver() {
    PSDatasourceResolver resolver = new PSDatasourceResolver();
    resolver.setDatasourceConfigurations(
        new ArrayList<>(
            List.of(new PSDatasourceConfig("rxdefault", "jdbc/rxdefault", "dbo", "rxrhino"))));
    resolver.setRepositoryDatasource("rxdefault");
    return resolver;
  }

  private static IPSRepositoryInfo nonMatchingRepositoryInfo() {
    return new IPSRepositoryInfo() {
      @Override
      public String getDriver() {
        return "no-such-driver";
      }

      @Override
      public String getServer() {
        return "no-such-server";
      }

      @Override
      public String getDatabase() {
        return "no-such-db";
      }

      @Override
      public String getOrigin() {
        return "no-such-origin";
      }
    };
  }
}
