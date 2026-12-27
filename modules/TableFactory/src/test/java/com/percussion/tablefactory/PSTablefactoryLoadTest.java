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
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.sql.SQLException;
import org.apache.commons.io.FileUtils;
import org.apache.derby.drda.NetworkServerControl;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Test adding data to db. Assumes a database with specific credentials, change credentials or add
 * an appropriate db to run the test.
 *
 * @author dougrand
 */
public class PSTablefactoryLoadTest {

  private static final Logger log = LogManager.getLogger(PSTablefactoryLoadTest.class);

  @TempDir public Path temporaryFolder;
  private String rxdeploydir;
  private String derbySystemHome;
  protected String baseDir;
  private NetworkServerControl server;

  public PSTablefactoryLoadTest() {}

  @BeforeEach
  public void setup() throws IOException {

    rxdeploydir = System.getProperty("rxdeploydir");
    System.setProperty("rxdeploydir", temporaryFolder.toAbsolutePath().toString());

    // Keep the Derby network server's database files inside the temp dir
    // (hermetic, cross-platform) instead of the surefire working directory.
    derbySystemHome = System.getProperty("derby.system.home");
    System.setProperty(
        "derby.system.home", temporaryFolder.resolve("derby-home").toAbsolutePath().toString());

    baseDir = temporaryFolder.toAbsolutePath().toString();

    File ao_data = new File(baseDir, "ao_data.xml");
    ao_data.deleteOnExit();
    InputStream is =
        PSTablefactoryLoadTest.class.getResourceAsStream(
            "/com/percussion/tablefactory/ao_data.xml");
    FileUtils.copyInputStreamToFile(is, ao_data);

    File ao_def = new File(baseDir, "ao_def.xml");
    ao_def.deleteOnExit();
    is =
        PSTablefactoryLoadTest.class.getResourceAsStream("/com/percussion/tablefactory/ao_def.xml");
    FileUtils.copyInputStreamToFile(is, ao_def);

    File db = new File(baseDir, "db.properties");
    db.deleteOnExit();
    is =
        PSTablefactoryLoadTest.class.getResourceAsStream(
            "/com/percussion/tablefactory/db.properties");
    FileUtils.copyInputStreamToFile(is, db);

    File mc = new File(baseDir, "multichild.xml");
    mc.deleteOnExit();
    is =
        PSTablefactoryLoadTest.class.getResourceAsStream(
            "/com/percussion/tablefactory/multichild.xml");
    FileUtils.copyInputStreamToFile(is, mc);

    File networkedDerbyDB = new File(baseDir, "derby-networked_rxrepository.properties");
    networkedDerbyDB.deleteOnExit();
    is =
        PSTablefactoryLoadTest.class.getResourceAsStream(
            "/com/percussion/tablefactory/derby-networked_rxrepository.properties");
    FileUtils.copyInputStreamToFile(is, networkedDerbyDB);

    File mco = new File(baseDir, "multichild_out.xml");
    mco.deleteOnExit();
    is =
        PSTablefactoryLoadTest.class.getResourceAsStream(
            "/com/percussion/tablefactory/multichild_out.xml");
    FileUtils.copyInputStreamToFile(is, mco);

    try {
      server = new NetworkServerControl(InetAddress.getByName("localhost"), 1529);

      server.start(null);
      // start() returns before the listening socket accepts connections in
      // this environment; wait (bounded) until the port accepts a socket so
      // the factory's first connect cannot race startup.
      long deadline = System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(30);
      boolean ready = false;
      while (System.nanoTime() < deadline) {
        try (java.net.Socket probe = new java.net.Socket()) {
          probe.connect(new InetSocketAddress("localhost", 1529), 200);
          ready = true;
          break;
        } catch (Exception notReady) {
          Thread.sleep(100);
        }
      }
      if (!ready) {
        throw new IllegalStateException("Derby network server did not become ready on port 1529");
      }
    } catch (Exception e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      // A server that never came up makes every load in this test vacuous
      // (main logs connection failures) - fail setup instead of passing.
      throw new IllegalStateException("Failed to start Derby network server", e);
    }
  }

  @AfterEach
  public void teardown() {
    try {
      // Reset the deploy dir property if it was set prior to test
      if (rxdeploydir != null) System.setProperty("rxdeploydir", rxdeploydir);
      if (derbySystemHome != null) System.setProperty("derby.system.home", derbySystemHome);
      else System.clearProperty("derby.system.home");

      // Shut down the Derby network server
      if (server != null) {
        server.shutdown();
      }

      // Shut down the Derby database
      try {
        DriverManager.getConnection("jdbc:derby://localhost:1529/CMDB;shutdown=true");
      } catch (SQLException e) {
        // XJ015 is the expected SQL state for successful shutdown
        if (!"XJ015".equals(e.getSQLState())) {
          log.error("Error shutting down Derby database", e);
        }
      }
    } catch (Exception e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }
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
                "jdbc:derby://localhost:1529/CMDB;create=false", "CMDB", "CMDB");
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
