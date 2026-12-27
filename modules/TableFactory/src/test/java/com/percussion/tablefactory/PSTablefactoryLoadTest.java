/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
package com.percussion.tablefactory;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import com.percussion.security.error.PSExceptionUtils;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.Comparator;
import java.util.Locale;
import java.util.Properties;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Stream;
import org.apache.derby.drda.NetworkServerControl;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInfo;
import org.junit.jupiter.api.io.TempDir;

/**
 * Test adding data to db. Assumes a database with specific credentials, change credentials or add
 * an appropriate db to run the test.
 *
 * @author dougrand
 */
public class PSTablefactoryLoadTest {

  private static final Logger log = LogManager.getLogger(PSTablefactoryLoadTest.class);

  private static final int DERBY_PORT = 1529;

  // Class-scoped Derby lifecycle: an embedded Derby engine reads
  // derby.system.home once, at first boot, inside the reused Surefire JVM.
  // Switching the property per test method (the previous approach) therefore
  // never relocates later databases, and every method silently shared the
  // first method's database - so row-count assertions could false-pass on a
  // previous method's rows. Instead, boot ONE engine under ONE temp home for
  // the whole class and give each test method its own database (see
  // #setup(TestInfo)); a fresh database cannot contain another method's rows.
  private static NetworkServerControl server;
  private static Path derbyHome;
  private static String previousDerbySystemHome;
  private static final Set<String> createdDatabases = ConcurrentHashMap.newKeySet();

  @TempDir public Path temporaryFolder;
  private String rxdeploydir;
  private String databaseName;
  protected String baseDir;

  public PSTablefactoryLoadTest() {}

  @BeforeAll
  public static void startDerbyEngine() {
    previousDerbySystemHome = System.getProperty("derby.system.home");
    try {
      // Portable temp home (Path/temp APIs), set once before the engine boots.
      derbyHome = Files.createTempDirectory("perc-tablefactory-derby-");
      System.setProperty("derby.system.home", derbyHome.toAbsolutePath().toString());
      server = new NetworkServerControl(InetAddress.getByName("localhost"), DERBY_PORT);

      server.start(null);

      // start() returns before the listening socket accepts connections in
      // this environment; wait (bounded) until the port accepts a socket so
      // the factory's first connect cannot race startup.
      long deadline = System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(30);
      boolean ready = false;
      while (System.nanoTime() < deadline) {
        try (java.net.Socket probe = new java.net.Socket()) {
          probe.connect(new InetSocketAddress("localhost", DERBY_PORT), 200);
          ready = true;
          break;
        } catch (Exception notReady) {
          Thread.sleep(100);
        }
      }
      if (!ready) {
        throw new IllegalStateException(
            "Derby network server did not become ready on port " + DERBY_PORT);
      }
    } catch (Exception e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      // A server that never came up makes every load in this test vacuous
      // (main logs connection failures) - fail setup instead of passing.
      throw new IllegalStateException("Failed to start Derby network server", e);
    }
  }

  @AfterAll
  public static void stopDerbyEngine() {
    // Shutdown order matters: shut each database down while the network
    // server is still listening (successful shutdown reports XJ015), then
    // stop the listener, then shut the embedded engine down completely.
    // The previous order (listener first) made the database-shutdown URL
    // fail with 08001 Connection refused and left engine + database open
    // inside a temp home JUnit then deleted. The embedded system shutdown
    // (jdbc:derby:;shutdown=true, also XJ015) releases the home directory
    // so it can be deleted on every platform, Windows included.
    for (String database : createdDatabases) {
      try {
        DriverManager.getConnection(
            "jdbc:derby://localhost:" + DERBY_PORT + "/" + database + ";shutdown=true");
      } catch (SQLException e) {
        if (!"XJ015".equals(e.getSQLState())) {
          log.warn(
              "Error shutting down Derby database {} (SQLState {})",
              database,
              e.getSQLState(),
              e);
        }
      }
    }
    createdDatabases.clear();

    if (server != null) {
      try {
        server.shutdown();
      } catch (Exception e) {
        log.warn("Error shutting down Derby network server", e);
      }
      server = null;
    }

    try {
      DriverManager.getConnection("jdbc:derby:;shutdown=true");
    } catch (SQLException e) {
      if (!"XJ015".equals(e.getSQLState())) {
        log.warn("Error shutting down embedded Derby engine (SQLState {})", e.getSQLState(), e);
      }
    }

    if (previousDerbySystemHome != null) {
      System.setProperty("derby.system.home", previousDerbySystemHome);
    } else {
      System.clearProperty("derby.system.home");
    }
    previousDerbySystemHome = null;

    if (derbyHome != null) {
      deleteTree(derbyHome);
      derbyHome = null;
    }
  }

  private static void deleteTree(Path root) {
    try (Stream<Path> walk = Files.walk(root)) {
      walk.sorted(Comparator.reverseOrder())
          .forEach(
              path -> {
                try {
                  Files.deleteIfExists(path);
                } catch (IOException e) {
                  log.warn("Could not delete Derby temp file {}", path, e);
                }
              });
    } catch (IOException e) {
      log.warn("Could not walk Derby temp home {}", root, e);
    }
  }

  @BeforeEach
  public void setup(TestInfo testInfo) throws IOException {

    rxdeploydir = System.getProperty("rxdeploydir");
    System.setProperty("rxdeploydir", temporaryFolder.toAbsolutePath().toString());

    baseDir = temporaryFolder.toAbsolutePath().toString();

    // One fresh database per test method on the class-scoped engine. The
    // generated db properties point DB_SERVER at this database, and
    // #assertLoadedRows reads only this database, so a method whose load
    // fails cannot false-pass on rows another method loaded.
    String methodName = testInfo.getTestMethod().map(m -> m.getName()).orElse("unknownTest");
    databaseName =
        "CMDB_" + methodName.replaceAll("[^A-Za-z0-9_]", "_").toUpperCase(Locale.ROOT);
    createdDatabases.add(databaseName);
    log.info("Using Derby database {} for test method {}", databaseName, methodName);

    copyFixture("ao_data.xml");
    copyFixture("ao_def.xml");
    copyFixture("multichild.xml");
    copyFixture("multichild_out.xml");
    copyDbProperties("db.properties");
    copyDbProperties("derby-networked_rxrepository.properties");
  }

  private void copyFixture(String fileName) throws IOException {
    Path target = temporaryFolder.resolve(fileName);
    try (InputStream is = openFixture(fileName)) {
      Files.copy(is, target, StandardCopyOption.REPLACE_EXISTING);
    }
  }

  /**
   * Copies a db-properties fixture into the per-method temp dir, rewriting
   * {@code DB_SERVER} to address this method's own database on the
   * class-scoped network server.
   */
  private void copyDbProperties(String fileName) throws IOException {
    Properties props = new Properties();
    try (InputStream is = openFixture(fileName)) {
      props.load(is);
    }
    props.setProperty(
        "DB_SERVER", "//localhost:" + DERBY_PORT + "/" + databaseName + ";create=true");
    Path target = temporaryFolder.resolve(fileName);
    try (OutputStream out = Files.newOutputStream(target)) {
      props.store(out, null);
    }
  }

  private InputStream openFixture(String fileName) {
    InputStream is =
        PSTablefactoryLoadTest.class.getResourceAsStream(
            "/com/percussion/tablefactory/" + fileName);
    if (is == null) {
      throw new IllegalStateException(
          "Missing test fixture /com/percussion/tablefactory/" + fileName);
    }
    return is;
  }

  @AfterEach
  public void teardown() {
    // The Derby engine/database lifecycle is class-scoped (see
    // #stopDerbyEngine); per-method teardown only restores the deploy-dir
    // property this method changed. The per-method @TempDir holding the
    // fixture copies is deleted by JUnit after this method returns.
    if (rxdeploydir != null) System.setProperty("rxdeploydir", rxdeploydir);
    else System.clearProperty("rxdeploydir");
  }

  /**
   * Asserts the factory run actually loaded rows: connects to the networked
   * Derby database the run targeted and checks the table's row count.
   * (PSJdbcTableFactory.main catches and logs connection/load failures, so
   * without this the test passed even when nothing was loaded.)
   */
  private void assertLoadedRows(String qualifiedTable, int minRows) throws Exception {
    try (java.sql.Connection conn =
            DriverManager.getConnection(
                "jdbc:derby://localhost:" + DERBY_PORT + "/" + databaseName + ";create=false",
                "CMDB",
                "CMDB");
        java.sql.Statement stmt = conn.createStatement();
        java.sql.ResultSet rs =
            stmt.executeQuery("SELECT COUNT(*) FROM " + qualifiedTable)) {
      assertTrue(rs.next(), "count query should return a row");
      int count = rs.getInt(1);
      assertTrue(
          count >= minRows,
          "Expected at least " + minRows + " loaded rows in " + qualifiedTable + " but found " + count);
    }
  }

  @Test
  public void testAOCase() throws Exception {
    String args[] =
        new String[] {
          Path.of(baseDir, "db.properties").toString(),
          "dummy.xml",
          Path.of(baseDir, "ao_def.xml").toString(),
          Path.of(baseDir, "ao_data.xml").toString(),
          "-mld"
        };

    PSJdbcTableFactory.main(args);
    assertLoadedRows("CMDB.AO_EDITORIAL", 1);
  }

  @Test
  public void testNetworkedDerby() {
    try {
      String args[] =
          new String[] {
            Path.of(baseDir, "derby-networked_rxrepository.properties").toString(),
            "dummy.xml",
            Path.of(baseDir, "ao_def.xml").toString(),
            Path.of(baseDir, "ao_data.xml").toString(),
            "-mld"
          };

      PSJdbcTableFactory.main(args);
      assertTrue(server != null);
      assertLoadedRows("CMDB.AO_EDITORIAL", 1);
    } catch (Exception e) {
      fail(e.getMessage());
    }
  }

  @Test
  public void testMultiChildCase() throws Exception {
    String args[] =
        new String[] {
          Path.of(baseDir, "db.properties").toString(), "dummy.xml", Path.of(baseDir, "multichild.xml").toString(), "-mldp"
        };

    PSJdbcTableFactory.main(args);
    assertLoadedRows("CMDB.TEST_PARENT", 1);
    // Nested childtable rows from the fixture data (9 x TEST_CHILD1, 4 x TEST_CHILD2)
    assertLoadedRows("CMDB.TEST_CHILD1", 9);
    assertLoadedRows("CMDB.TEST_CHILD2", 4);
  }
}
