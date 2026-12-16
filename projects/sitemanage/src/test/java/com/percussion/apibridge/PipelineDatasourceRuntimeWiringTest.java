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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.server.PSServer;
import com.percussion.services.pipeline.IPSPipelineRuntimeService;
import com.percussion.services.pipeline.PSPipelineIrException;
import com.percussion.services.pipeline.model.BackendTableRefIr;
import com.percussion.services.pipeline.model.BackendTankStageIr;
import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import com.percussion.services.pipeline.model.SelectorStageIr;
import com.percussion.util.PSProperties;
import com.percussion.utils.container.IPSHibernateDialectConfig;
import com.percussion.utils.jdbc.IPSDatasourceManager;
import com.percussion.utils.jdbc.IPSConnectionInfo;
import com.percussion.utils.jdbc.PSConnectionDetail;
import com.percussion.utils.jdbc.PSConnectionHelper;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.Properties;
import java.util.UUID;
import javax.naming.NamingException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Production datasource routing wiring (parent #1690, BDT slice; issue #8213 criterion 2): the
 * default Pipelines runtime resolves an allow-listed backend-tank {@code datasourceId} through
 * the {@code databaseExplorer.allowListedDatasources} catalog to a real JDBC adapter, and unknown
 * ids fail closed instead of silently running on the default adapter.
 */
@Tag("UnitTest")
@DisplayName("Pipeline runtime datasource routing (production wiring)")
class PipelineDatasourceRuntimeWiringTest {

  private String jdbcUrl;
  private Field propsField;
  private PSProperties previousProps;
  private Field helperInstanceField;
  private Object previousHelper;

  @BeforeEach
  void setUp() throws Exception {
    jdbcUrl = "jdbc:h2:mem:pipelinewiring" + UUID.randomUUID().toString().replace("-", "")
        + ";DB_CLOSE_DELAY=-1";
    try (Connection conn = DriverManager.getConnection(jdbcUrl, "sa", "");
        Statement st = conn.createStatement()) {
      st.execute(
          "CREATE TABLE PSX_ADMINLOOKUP (TYPE VARCHAR(32), NAME VARCHAR(32), LOOKUPVALUE INT)");
      st.execute("INSERT INTO PSX_ADMINLOOKUP VALUES ('workflow', 'wf1', 42)");
    }

    propsField = PSServer.class.getDeclaredField("ms_serverProps");
    propsField.setAccessible(true);
    previousProps = (PSProperties) propsField.get(null);
    PSProperties props = new PSProperties();
    props.setProperty(
        DatabaseExplorerAdaptor.PROP_ALLOW_LISTED_DATASOURCES,
        "cms=repository;other=rxdefault");
    propsField.set(null, props);

    installConnectionHelper(new H2DatasourceManager(jdbcUrl));
  }

  @AfterEach
  void tearDown() throws Exception {
    if (helperInstanceField != null) {
      helperInstanceField.set(null, previousHelper);
    }
    if (propsField != null) {
      propsField.set(null, previousProps);
    }
  }

  @Test
  @DisplayName("allow-listed datasource id executes on the resolved JDBC adapter")
  void allowListedDatasourceRoutesToJdbcAdapter() throws Exception {
    PipelineIrDocument doc = singleTableDoc("app1", "Q");
    doc.findResource("Q").getStages().getBackendTank().setDatasourceId("cms");

    IPSPipelineRuntimeService runtime = PipelinesAdaptor.defaultRuntimeSupplier().get();
    PipelineExecuteResult result = runtime.execute(doc, doc.findResource("Q"), null);

    assertEquals("query", result.getOperation());
    assertEquals(1, result.getRows().size());
    assertEquals("workflow", result.getRows().get(0).get("Type"));
    assertEquals("cms", result.getMeta().get("datasourceId"));
  }

  @Test
  @DisplayName("unknown datasource id fails closed and executes nothing")
  void unknownDatasourceFailsClosed() {
    PipelineIrDocument doc = singleTableDoc("app1", "Q");
    doc.findResource("Q").getStages().getBackendTank().setDatasourceId("nope");

    IPSPipelineRuntimeService runtime = PipelinesAdaptor.defaultRuntimeSupplier().get();
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class, () -> runtime.execute(doc, doc.findResource("Q"), null));
    assertTrue(ex.getMessage().contains("nope"), ex.getMessage());
  }

  @Test
  @DisplayName("tank without datasource binding keeps the unconfigured default adapter")
  void noDatasourceBindingKeepsDefaultAdapter() {
    PipelineIrDocument doc = singleTableDoc("app1", "Q");

    IPSPipelineRuntimeService runtime = PipelinesAdaptor.defaultRuntimeSupplier().get();
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class, () -> runtime.execute(doc, doc.findResource("Q"), null));
    assertTrue(ex.getMessage().contains("not configured"), ex.getMessage());
  }

  /** Installs an H2-backed manager into the static {@link PSConnectionHelper} singleton. */
  private void installConnectionHelper(IPSDatasourceManager manager) throws Exception {
    helperInstanceField = PSConnectionHelper.class.getDeclaredField("ms_instance");
    helperInstanceField.setAccessible(true);
    previousHelper = helperInstanceField.get(null);

    Constructor<PSConnectionHelper> ctor = PSConnectionHelper.class.getDeclaredConstructor();
    ctor.setAccessible(true);
    PSConnectionHelper helper = ctor.newInstance();
    Field mgrField = PSConnectionHelper.class.getDeclaredField("m_dsMgr");
    mgrField.setAccessible(true);
    mgrField.set(helper, manager);
    helperInstanceField.set(null, helper);
  }

  private static PipelineIrDocument singleTableDoc(String appName, String resourceName) {
    PipelineIrDocument doc = new PipelineIrDocument();
    doc.setSource(PipelineIrDocument.SOURCE_NATIVE);
    doc.getApp().setName(appName);
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName(resourceName);
    res.setKind(PipelineResourceIr.KIND_QUERY);
    PipelineStagesIr stages = new PipelineStagesIr();
    BackendTankStageIr tank = new BackendTankStageIr();
    tank.setPresent(true);
    BackendTableRefIr table = new BackendTableRefIr();
    table.setTable("PSX_ADMINLOOKUP");
    table.setAlias("PSX_ADMINLOOKUP");
    tank.setTables(List.of(table));
    stages.setBackendTank(tank);
    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    MappingEntryIr entry = new MappingEntryIr();
    entry.setDocumentField("Properties/@Type");
    entry.setBackend("PSX_ADMINLOOKUP.TYPE");
    entry.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    mapper.setMappings(List.of(entry));
    stages.setMapper(mapper);
    SelectorStageIr selector = new SelectorStageIr();
    selector.setPresent(true);
    selector.setMethod(SelectorStageIr.METHOD_WHERE);
    stages.setSelector(selector);
    res.setStages(stages);
    doc.getResources().add(res);
    return doc;
  }

  /** Minimal {@link IPSDatasourceManager} opening fresh H2 connections. */
  private static final class H2DatasourceManager implements IPSDatasourceManager {
    private final String jdbcUrl;

    H2DatasourceManager(String jdbcUrl) {
      this.jdbcUrl = jdbcUrl;
    }

    @Override
    public PSConnectionDetail getConnectionDetail(IPSConnectionInfo info) {
      return new PSConnectionDetail("rxdefault", "h2", "PIPELINE", "PUBLIC", jdbcUrl);
    }

    @Override
    public Connection getDbConnection(IPSConnectionInfo info)
        throws NamingException, SQLException {
      return DriverManager.getConnection(jdbcUrl, "sa", "");
    }

    @Override
    public List<String> getDatasources() {
      return List.of("rxdefault");
    }

    @Override
    public String getRepositoryDatasource() {
      return "rxdefault";
    }

    @Override
    public Properties getHibernateProperties(IPSConnectionInfo info) {
      return new Properties();
    }

    @Override
    public void setDefaultHibernateProperties(Properties properties) {
      // no-op for the test manager
    }

    @Override
    public IPSHibernateDialectConfig getDialectCfg() {
      return null;
    }

    @Override
    public void setDialectCfg(IPSHibernateDialectConfig dialectCfg) {
      // no-op for the test manager
    }
  }
}
