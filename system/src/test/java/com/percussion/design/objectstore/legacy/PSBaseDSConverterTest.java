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
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.utils.container.IPSJndiDatasource;
import com.percussion.utils.container.PSJndiDatasourceImpl;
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
    protected void saveContainerDatasourceConfig() {
      m_containerSaved = true;
    }

    boolean isContainerSaved() {
      return m_containerSaved;
    }

    String resolve(IPSJndiDatasource ds, String database, String origin) {
      return getDatasourceName(ds, database, origin);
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
