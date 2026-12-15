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
package com.percussion.doctor;

import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixEngine;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixReport;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixResult;
import com.intsof.percussioncms.doctor.rxfix.DoctorRxFixSummary;
import com.percussion.rxfix.IPSFix;
import com.percussion.rxfix.PSFixResult;
import com.percussion.rxfix.PSRxFix;
import com.percussion.services.PSBaseServiceLocator;
import com.percussion.tablefactory.PSJdbcDbmsDef;
import com.percussion.utils.container.IPSHibernateDialectConfig;
import com.percussion.utils.io.PathUtils;
import com.percussion.utils.jdbc.IPSConnectionInfo;
import com.percussion.utils.jdbc.IPSDatasourceManager;
import com.percussion.utils.jdbc.PSConnectionDetail;
import com.percussion.utils.jdbc.PSConnectionHelper;
import com.percussion.utils.jdbc.PSJdbcUtils;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Properties;
import java.util.Set;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Server-side {@link DoctorRxFixEngine} backed by the legacy {@code PSRxFix} fix modules.
 *
 * <p>Loaded by the {@code perc-doctor} CLI through {@link java.util.ServiceLoader} (see {@code
 * META-INF/services}) and used directly by the sitemanage Admin Doctor adaptor. When the CLI runs
 * outside the CMS server JVM, {@link #prepare(Path)} wires a lightweight standalone {@link
 * IPSDatasourceManager} from the install's {@code rxconfig/Installer/rxrepository.properties}
 * (decrypted via {@link PSJdbcDbmsDef}) so the fix modules can query the repository without booting
 * the full CMS Spring/JNDI stack.
 */
public class PSDoctorRxFixEngine implements DoctorRxFixEngine {

  private static final Logger log = LogManager.getLogger(PSDoctorRxFixEngine.class);

  private static final String NO_SELECTION = "At least one RxFix must be selected";

  private volatile Path installRoot;
  private volatile boolean contextPrepared;

  public PSDoctorRxFixEngine() {}

  @Override
  public synchronized void prepare(Path installRoot) {
    if (installRoot == null) {
      return;
    }
    Path normalized = installRoot.toAbsolutePath().normalize();
    if (contextPrepared && normalized.equals(this.installRoot)) {
      return;
    }
    this.installRoot = normalized;
    if (!PSBaseServiceLocator.isInitialized()) {
      initStandaloneContext(normalized);
    }
    contextPrepared = true;
  }

  @Override
  public List<DoctorRxFixSummary> listFixes() {
    return toSummaries(new PSRxFix().getEntries());
  }

  @Override
  public List<DoctorRxFixReport> run(List<String> fixes, boolean preview) {
    Set<String> requested = normalizeRequested(fixes);
    PSRxFix fixer = new PSRxFix();
    applySelection(fixer.getEntries(), requested);
    if (PSBaseServiceLocator.isInitialized()) {
      // Full server context: use PSRxFix's own runner (includes cache flush).
      fixer.doFix(preview);
      return toReports(fixer.getRunentries());
    }
    // Standalone CLI context: run each selected module with per-module Throwable containment so
    // one module that needs full server services cannot abort the whole report.
    return runStandalone(fixer.getRunentries(), preview);
  }

  static List<DoctorRxFixReport> runStandalone(
      List<PSRxFix.Entry> entries, boolean preview) {
    List<DoctorRxFixReport> reports = new ArrayList<>();
    for (PSRxFix.Entry entry : entries) {
      if (entry == null) {
        continue;
      }
      List<PSFixResult> results;
      try {
        IPSFix fixInstance = entry.getFix().getDeclaredConstructor().newInstance();
        fixInstance.fix(preview);
        results = fixInstance.getResults();
      } catch (Throwable t) {
        String detail = StringUtils.isBlank(t.getMessage())
            ? t.getClass().getSimpleName()
            : t.getClass().getSimpleName() + ": " + t.getMessage();
        if (detail.length() > 500) {
          detail = detail.substring(0, 500);
        }
        results =
            List.of(
                new PSFixResult(
                    PSFixResult.Status.FAILURE,
                    null,
                    entry.getFixname(),
                    "Module failed: " + detail));
        log.debug("Standalone RxFix module {} failed", entry.getFixname(), t);
      }
      reports.add(new DoctorRxFixReport(entry.getFixname(), toResults(results)));
    }
    return reports;
  }

  /** Trim, drop blanks, de-duplicate requested fix names, and reject an empty selection. */
  static Set<String> normalizeRequested(List<String> fixes) {
    Set<String> requested = new LinkedHashSet<>();
    if (fixes != null) {
      for (String fix : fixes) {
        if (StringUtils.isNotBlank(fix)) {
          requested.add(fix.trim());
        }
      }
    }
    if (requested.isEmpty()) {
      throw new IllegalArgumentException(NO_SELECTION);
    }
    return requested;
  }

  /** Mark the requested entries in scope and reject any unknown fix name. */
  static void applySelection(List<PSRxFix.Entry> entries, Set<String> requested) {
    Set<String> matched = new LinkedHashSet<>();
    if (entries != null) {
      for (PSRxFix.Entry entry : entries) {
        boolean selected = requested.contains(entry.getFixname());
        entry.setDofix(selected);
        if (selected) {
          matched.add(entry.getFixname());
        }
      }
    }
    for (String fix : requested) {
      if (!matched.contains(fix)) {
        throw new IllegalArgumentException("Unknown RxFix: " + fix);
      }
    }
  }

  static List<DoctorRxFixSummary> toSummaries(List<PSRxFix.Entry> entries) {
    List<DoctorRxFixSummary> out = new ArrayList<>();
    if (entries == null) {
      return out;
    }
    for (PSRxFix.Entry entry : entries) {
      if (entry != null && entry.getFixname() != null) {
        out.add(new DoctorRxFixSummary(entry.getFixname()));
      }
    }
    return out;
  }

  static List<DoctorRxFixReport> toReports(List<PSRxFix.Entry> entries) {
    List<DoctorRxFixReport> reports = new ArrayList<>();
    if (entries == null) {
      return reports;
    }
    for (PSRxFix.Entry entry : entries) {
      if (entry == null) {
        continue;
      }
      reports.add(new DoctorRxFixReport(entry.getFixname(), toResults(entry.getResults())));
    }
    return reports;
  }

  static List<DoctorRxFixResult> toResults(List<PSFixResult> results) {
    List<DoctorRxFixResult> out = new ArrayList<>();
    if (results == null) {
      return out;
    }
    for (PSFixResult result : results) {
      if (result == null) {
        continue;
      }
      out.add(
          new DoctorRxFixResult(
              result.getStatus() == null ? null : result.getStatus().name(),
              result.getId(),
              result.getMessage()));
    }
    return out;
  }

  /**
   * Initialize the standalone JDBC datasource used by the legacy fix modules from the install's
   * repository configuration. Credentials stay in memory only (never argv/logs).
   */
  private void initStandaloneContext(Path root) {
    Path repoProps =
        root.resolve("rxconfig").resolve("Installer").resolve("rxrepository.properties");
    if (!Files.isRegularFile(repoProps)) {
      throw new IllegalStateException("RxFix repository configuration not found: " + repoProps);
    }
    try {
      PathUtils.setRxDir(root.toFile());
      System.setProperty(PathUtils.DEPLOY_DIR_PROP, root.toString());

      Properties props = loadRepositoryProperties(repoProps);
      normalizeRelativeH2Server(props, root);
      PSJdbcDbmsDef dbmsDef = new PSJdbcDbmsDef(props);
      String driverClassName = nullToEmpty(dbmsDef.getDriverClassName());
      if (driverClassName.isBlank()) {
        throw new IllegalStateException("Repository JDBC driver class name is missing");
      }
      try {
        Class.forName(driverClassName);
      } catch (ClassNotFoundException e) {
        throw new IllegalStateException(
            "JDBC driver not available on the perc-doctor classpath: " + driverClassName, e);
      }
      String url = buildJdbcUrl(dbmsDef);
      String database = dbmsDef.getDataBase();
      if (database == null || "null".equals(database)) {
        database = "";
      }
      String driverName = nullToEmpty(dbmsDef.getDriver());
      if (driverName.isBlank()) {
        driverName = driverClassName;
      }
      StandaloneDatasourceManager manager =
          new StandaloneDatasourceManager(
              driverName,
              url,
              nullToEmpty(dbmsDef.getUserId()),
              nullToEmpty(dbmsDef.getPassword()),
              database,
              nullToEmpty(dbmsDef.getSchema()));
      try {
        PSConnectionHelper.createInstance(manager);
      } catch (IllegalStateException alreadyInitialized) {
        log.debug("PSConnectionHelper already initialized; keeping existing datasource manager");
      }
    } catch (IllegalStateException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalStateException(
          "Failed to initialize standalone RxFix repository context: " + e.getMessage(), e);
    }
  }

  /**
   * Build the JDBC URL for the repository connection.
   *
   * @param dbmsDef repository dbms definition
   * @return JDBC URL
   */
  static String buildJdbcUrl(PSJdbcDbmsDef dbmsDef) {
    return PSJdbcUtils.getJdbcUrl(dbmsDef.getDriver(), dbmsDef.getServer());
  }

  private static Properties loadRepositoryProperties(Path repoProps) throws IOException {
    Properties props = new Properties();
    try (InputStream in = Files.newInputStream(repoProps)) {
      props.load(in);
    }
    return props;
  }

  /**
   * H2 repository URLs are stored relative to the Jetty base directory (the server working
   * directory). Resolve a relative {@code file:} URL against {@code <install-root>/jetty/base} so
   * the standalone CLI reaches the same database regardless of process cwd.
   */
  static Properties normalizeRelativeH2Server(Properties props, Path installRoot) {
    String server = props.getProperty("DB_SERVER");
    if (server == null) {
      return props;
    }
    String resolved = PSJdbcUtils.resolveEmbeddedFileServer(server, installRoot);
    if (resolved != null) {
      props.setProperty("DB_SERVER", resolved);
    }
    return props;
  }

  private static String nullToEmpty(String value) {
    return value == null ? "" : value;
  }

  /**
   * Minimal {@link IPSDatasourceManager} for the standalone CLI: opens connections directly via the
   * configured JDBC driver/URL and reports the repository connection detail.
   */
  static final class StandaloneDatasourceManager implements IPSDatasourceManager {

    private final String url;
    private final String userId;
    private final String password;
    private final String repositoryName = "rxdefault";
    private final PSConnectionDetail detail;
    private volatile Properties defaultHibernateProperties = new Properties();
    private volatile IPSHibernateDialectConfig dialectCfg;

    StandaloneDatasourceManager(
        String driverName,
        String url,
        String userId,
        String password,
        String database,
        String schema) {
      this.url = url;
      this.userId = userId;
      this.password = password;
      String driver = nullToEmpty(driverName).isBlank() ? "jdbc" : driverName;
      this.detail = new PSConnectionDetail(repositoryName, driver, database, schema, url);
    }

    @Override
    public PSConnectionDetail getConnectionDetail(IPSConnectionInfo info) {
      return detail;
    }

    @Override
    public Connection getDbConnection(IPSConnectionInfo info) throws SQLException {
      Connection connection = DriverManager.getConnection(url, userId, password);
      String database = detail.getDatabase();
      if (StringUtils.isNotBlank(database) && !database.equals(connection.getCatalog())) {
        try {
          connection.setCatalog(database);
        } catch (SQLException e) {
          log.debug("Unable to set catalog {}: {}", database, e.toString());
        }
      }
      return connection;
    }

    @Override
    public List<String> getDatasources() {
      return List.of(repositoryName);
    }

    @Override
    public String getRepositoryDatasource() {
      return repositoryName;
    }

    @Override
    public Properties getHibernateProperties(IPSConnectionInfo info) {
      Properties props = new Properties();
      props.putAll(defaultHibernateProperties);
      return props;
    }

    @Override
    public void setDefaultHibernateProperties(Properties properties) {
      if (properties != null) {
        defaultHibernateProperties = properties;
      }
    }

    @Override
    public IPSHibernateDialectConfig getDialectCfg() {
      return dialectCfg;
    }

    @Override
    public void setDialectCfg(IPSHibernateDialectConfig dialectCfg) {
      this.dialectCfg = dialectCfg;
    }
  }
}
