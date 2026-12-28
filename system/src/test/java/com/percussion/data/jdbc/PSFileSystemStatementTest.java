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
package com.percussion.data.jdbc;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import com.percussion.cms.IPSConstants;
import com.percussion.security.error.PSExceptionUtils;
import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.util.Comparator;
import java.util.stream.Stream;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Unit tests for the PSFileSystemStatementTest class */
public class PSFileSystemStatementTest {
  private static final Logger log = LogManager.getLogger(IPSConstants.TEST_LOG);

  /**
   * Working directory for the test tree. A relative path under target/ is used because the
   * FileSystem JDBC SQL grammar only accepts forward-slash file specifications with
   * [A-Za-z0-9_.] path components.
   */
  private static final String WORK_ROOT = "target/psfsrecurse";

  private Path workRoot;

  public static void main(String[] args) {
    StringBuilder buf = new StringBuilder(args.length * 10);
    for (String arg : args) {
      buf.append(arg);
      buf.append(" ");
    }

    String query = buf.toString();
    log.info("Executing query: \"");
    log.info(query);
    log.info("\"");

    try {
      PSFileSystemStatement statement = new PSFileSystemStatement(null);
      ResultSet result = statement.executeQuery(query);
      int i = 0;
      while (result.next()) {
        log.info(result.getLong("length") + " ");
        log.info(result.getString("modified") + " ");
        log.info("" + result.getString("fullname"));
        i++;
      }
    } catch (Exception t) {
      log.error(PSExceptionUtils.getDebugMessageForLog(t));
    }
  }

  public PSFileSystemStatementTest() {}

  /** Set up the testing directories and files */
  @BeforeEach
  public void setUp() throws IOException {
    workRoot = Path.of(WORK_ROOT);
    deleteTree(workRoot);
    // make the testing directories
    m_rootDir = workRoot.resolve("Testing").resolve("PSFileSystemStatementTest").toFile();
    m_rootDir.mkdirs();
    m_2Dir = new File(m_rootDir, "Dir2");
    m_3Dir = new File(m_2Dir, "Dir3");
    m_4Dir = new File(m_3Dir, "Dir4");

    m_2Files =
        new String[] {
          "To",
          "him",
          "who",
          "in",
          "the",
          "love",
          "of",
          "nature",
          "holds",
          "Communion",
          "with",
          "her",
          "visible",
          "forms",
          "she",
          "speaks",
          "a",
          "various",
          "language"
        };

    m_3Files =
        new String[] {
          "And",
          "eloquence",
          "of",
          "beauty",
          "she",
          "glides",
          "into",
          "his",
          "darker",
          "musings",
          "with",
          "a",
          "mild",
          "healing",
          "sympathy",
          "that",
          "steals",
          "away",
          "their",
          "sharpness",
          "ere",
          "he",
          "is",
          "aware"
        };

    m_4Files =
        new String[] {
          "When",
          "thoughts",
          "of",
          "the",
          "last",
          "bitter",
          "hour",
          "come",
          "like",
          "a",
          "blight",
          "over",
          "thy",
          "spirit",
          "and",
          "sad",
          "images",
          "stern",
          "agony",
          "shroud",
          "pall",
          "breathless",
          "darkness",
          "narrow",
          "house"
        };

    m_totalNumFiles = 5 + m_2Files.length + m_3Files.length + m_4Files.length;

    try {
      m_4Dir.mkdirs();

      RandomAccessFile file;
      File f;
      for (int i = 0; i < m_2Files.length; i++) {
        f = new File(m_2Dir, m_2Files[i]);
        file = new RandomAccessFile(f, "rw");
        file.write(i);
        file.close();
        f.deleteOnExit();
      }
      for (int i = 0; i < m_3Files.length; i++) {
        f = new File(m_3Dir, m_3Files[i]);
        file = new RandomAccessFile(f, "rw");
        file.write(i);
        file.close();
        f.deleteOnExit();
      }
      for (int i = 0; i < m_4Files.length; i++) {
        f = new File(m_4Dir, m_4Files[i]);
        file = new RandomAccessFile(f, "rw");
        file.write(i);
        file.close();
        f.deleteOnExit();
      }
    } catch (IOException e) {
      log.error(PSExceptionUtils.getDebugMessageForLog(e));
    }
  }

  @AfterEach
  public void tearDown() throws IOException {
    deleteTree(workRoot);
  }

  private static void deleteTree(Path root) throws IOException {
    if (root == null || !Files.exists(root)) {
      return;
    }
    try (Stream<Path> paths = Files.walk(root)) {
      paths
          .sorted(Comparator.reverseOrder())
          .forEach(
              p -> {
                try {
                  Files.deleteIfExists(p);
                } catch (IOException ignored) {
                  // best effort cleanup
                }
              });
    }
  }

  /** Test recursive file building */
  @Test
  public void testRecursive() throws Exception {
    PSFileSystemStatement statement = new PSFileSystemStatement(null);
    String sqlQuery =
        "SELECT name, fullname, path, modified, length FROM \"" + WORK_ROOT + "/*\"";

    ResultSet result = statement.executeQuery(sqlQuery);
    int i = 0;
    while (result.next()) {
      log.info(result.getLong("length") + " ");
      log.info(result.getString("modified") + " ");
      log.info("" + result.getString("fullname"));
      i++;
    }

    // test the meta data and make sure the columns match
    ResultSetMetaData meta = result.getMetaData();
    assertNotNull(meta);

    assertEquals(5, meta.getColumnCount(), "Column count");

    assertEquals(
        java.sql.Types.VARCHAR, meta.getColumnType(1), "Name column type should be VARCHAR");

    assertEquals(
        java.sql.Types.VARCHAR, meta.getColumnType(2), "Fullname column type should be VARCHAR");

    assertEquals(
        java.sql.Types.VARCHAR, meta.getColumnType(3), "Path column type should be VARCHAR");

    assertEquals(
        java.sql.Types.VARCHAR, meta.getColumnType(4), "Modified column type should be VARCHAR");

    assertEquals(
        java.sql.Types.BIGINT, meta.getColumnType(5), "Length column type should be BIGINT");

    assertEquals(m_totalNumFiles, i);
  }

  File m_rootDir; // the root of the testing directory
  File m_2Dir; // the second tier of the testing dir
  File m_3Dir; // the third tier
  File m_4Dir; // the fourth tier
  String[] m_2Files;
  String[] m_3Files;
  String[] m_4Files;
  int m_totalNumFiles;
}
