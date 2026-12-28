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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

import com.percussion.utils.container.DefaultConfigurationContextImpl;
import com.percussion.utils.container.IPSJndiDatasource;
import com.percussion.utils.container.PSContainerUtilsFactory;
import com.percussion.utils.container.PSJndiDatasourceImpl;
import com.percussion.utils.container.config.model.impl.BaseContainerUtils;
import com.percussion.utils.io.PathUtils;
import com.percussion.utils.jdbc.IPSDatasourceConfig;
import com.percussion.utils.jdbc.PSDatasourceConfig;
import com.percussion.utils.jdbc.PSDatasourceResolver;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Behavioral tests for {@link PSBaseDSConverter#getDatasourceName(IPSJndiDatasource, String,
 * String)} covering matching, null normalization, no-match, create/update, repository matching,
 * and unique-name generation.
 */
public class PSBaseDSConverterDatasourceNameTest {

  @TempDir private Path m_tempDir;

  /** Converter under test that exposes the protected datasource name lookup. */
  private static final class TestConverter extends PSBaseDSConverter {
    TestConverter(IPSRepositoryInfo repositoryInfo, boolean updateConfig) {
      super(mock(PSConfigurationCtx.class), repositoryInfo, updateConfig);
    }

    String resolve(IPSJndiDatasource ds, String database, String origin) {
      return getDatasourceName(ds, database, origin);
    }
  }

  @BeforeEach
  public void setUp() throws IOException {
    PathUtils.setThreadOnlyRxDir(m_tempDir.toFile());
    Files.createDirectories(m_tempDir.resolve("jetty").resolve("base").resolve("etc"));
  }

  @AfterEach
  public void tearDown() {
    PathUtils.unsetThreadOnlyRxDir(m_tempDir.toFile());
  }

  @Test
  public void testNullDatasourceThrowsIllegalArgumentException() {
    TestConverter converter = new TestConverter(null, false);

    assertThrows(IllegalArgumentException.class, () -> converter.resolve(null, "db", "dbo"));
  }

  @Test
  public void testMatchingRepositoryConfigReturnsEmptyName() throws Exception {
    configureContainer(
        List.of(new PSDatasourceConfig("rxdefault", "jdbc/rxdefault", "dbo", "rxrhino")),
        "rxdefault");

    TestConverter converter = new TestConverter(null, false);
    String result = converter.resolve(jndiDatasource("jdbc/rxdefault"), "RXRHINO", "DBO");

    assertEquals("", result, "repository match must return an empty datasource name");
  }

  @Test
  public void testMatchingNonRepositoryConfigReturnsName() throws Exception {
    configureContainer(
        List.of(
            new PSDatasourceConfig("rxdefault", "jdbc/rxdefault", "dbo", "rxrhino"),
            new PSDatasourceConfig("otherconfig", "jdbc/otherds", "OtherOrigin", "OtherDb")),
        "rxdefault");

    TestConverter converter = new TestConverter(null, false);
    String result = converter.resolve(jndiDatasource("jdbc/otherds"), "otherdb", "otherorigin");

    assertEquals("otherconfig", result);
  }

  @Test
  public void testNullDatabaseAndOriginAreNormalizedToEmpty() throws Exception {
    configureContainer(
        List.of(new PSDatasourceConfig("emptymatch", "jdbc/emptyds", "", "")), null);

    TestConverter converter = new TestConverter(null, false);
    String result = converter.resolve(jndiDatasource("jdbc/emptyds"), null, null);

    assertEquals("emptymatch", result);
  }

  @Test
  public void testNoMatchWithoutUpdateReturnsNull() throws Exception {
    configureContainer(
        List.of(new PSDatasourceConfig("rxdefault", "jdbc/rxdefault", "dbo", "rxrhino")),
        "rxdefault");

    TestConverter converter = new TestConverter(null, false);
    String result = converter.resolve(jndiDatasource("jdbc/missing"), "db", "dbo");

    assertNull(result);
    assertEquals(1, resolver().getDatasourceConfigurations().size());
  }

  @Test
  public void testNoMatchWithUpdateCreatesConfigAndSaves() throws Exception {
    configureContainer(
        List.of(new PSDatasourceConfig("rxdefault", "jdbc/rxdefault", "dbo", "rxrhino")),
        "rxdefault");

    TestConverter converter = new TestConverter(nonMatchingRepositoryInfo(), true);
    String result = converter.resolve(jndiDatasource("jdbc/otherds"), "otherdb", "dbo");

    assertEquals("otherds", result);
    List<IPSDatasourceConfig> configs = resolver().getDatasourceConfigurations();
    assertEquals(2, configs.size());
    IPSDatasourceConfig created = configs.get(1);
    assertEquals("otherds", created.getName());
    assertEquals("jdbc/otherds", created.getDataSource());
    assertEquals("otherdb", created.getDatabase());
    assertEquals("dbo", created.getOrigin());

    Path dsProperties = m_tempDir.resolve("jetty").resolve("base").resolve("etc").resolve("perc-ds.properties");
    assertTrue(Files.exists(dsProperties), "container save must persist perc-ds.properties");
  }

  @Test
  public void testNoMatchWithUpdateGeneratesUniqueName() throws Exception {
    configureContainer(
        List.of(
            new PSDatasourceConfig("rxdefault", "jdbc/rxdefault", "dbo", "rxrhino"),
            new PSDatasourceConfig("otherds", "jdbc/unrelated", "elsewhere", "unrelateddb")),
        "rxdefault");

    TestConverter converter = new TestConverter(nonMatchingRepositoryInfo(), true);
    String result = converter.resolve(jndiDatasource("jdbc/otherds"), "otherdb", "dbo");

    assertEquals("otherds1", result);
  }

  private void configureContainer(List<IPSDatasourceConfig> configs, String repositoryName)
      throws IOException {
    DefaultConfigurationContextImpl context =
        PSContainerUtilsFactory.getConfigurationContextInstance();
    BaseContainerUtils utils = context.getConfig();

    PSDatasourceResolver resolver = new PSDatasourceResolver();
    resolver.setDatasourceConfigurations(new ArrayList<>(configs));
    if (repositoryName != null) {
      resolver.setRepositoryDatasource(repositoryName);
    }
    utils.setDatasourceResolver(resolver);

    // save() persists the container datasource list, so seed one datasource.
    List<IPSJndiDatasource> datasources = new ArrayList<>();
    datasources.add(jndiDatasource("jdbc/rxdefault"));
    utils.setDatasources(datasources);
  }

  private static PSDatasourceResolver resolver() {
    return (PSDatasourceResolver)
        PSContainerUtilsFactory.getInstance().getDatasourceResolver();
  }

  private static IPSJndiDatasource jndiDatasource(String name) {
    return new PSJndiDatasourceImpl(
        name, "driver", "com.example.Driver", "server", "sa", "");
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
