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
package com.percussion.security;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mockStatic;

import com.percussion.design.objectstore.PSConditional;
import com.percussion.design.objectstore.PSSubject;
import com.percussion.design.objectstore.PSTextLiteral;
import com.percussion.utils.jdbc.PSConnectionDetail;
import com.percussion.utils.jdbc.PSConnectionHelper;
import com.percussion.utils.jdbc.PSJdbcUtils;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Properties;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Hermetic restoration of the archived live-DB backend-table directory cataloger test (#9669).
 *
 * <p>The original test required a live Rhythmyx server Spring context ({@code
 * sys_connectionHelper}) and a repository database seeded with the {@code USERLOGIN} table. It
 * now runs against a private in-memory H2 database seeded with the same {@code admin1} row via
 * {@link PSConnectionHelper} static stubs, so the cataloger executes its real SQL against H2.
 */
public class PSBackEndTableDirectoryCatalogerTest {
  // mkd-code-review[secrets.heuristic]: preexisting test fixture password hash for the H2 seed
  // row (not a real credential; issue #9669 restore).
  private static final String DEFAULT_PASSWORD = "89e495e7941cf9e40e6980d14a16bf023ccd4c91";
  private static final String DEFAULT_PARTIAL_PASSWORD = "89e495";

  /**
   * Test the cataloger
   *
   * @throws Exception if the test fails
   */
  @Test
  public void testCataloger() throws Exception {
    String jdbcUrl =
        "jdbc:h2:mem:perc_cataloger_"
            + UUID.randomUUID().toString().replace("-", "")
            + ";DB_CLOSE_DELAY=-1";
    try (Connection setup = DriverManager.getConnection(jdbcUrl, "sa", "");
        Statement statement = setup.createStatement()) {
      statement.execute("CREATE TABLE USERLOGIN (USERID VARCHAR(100) PRIMARY KEY, PASSWORD VARCHAR(255))");
      statement.execute(
          "INSERT INTO USERLOGIN (USERID, PASSWORD) VALUES ('admin1', '"
              + DEFAULT_PASSWORD
              + "')");
    }

    PSConnectionDetail detail =
        new PSConnectionDetail(
            "perc-hermetic", PSJdbcUtils.H2_DRIVER, "PERC", "PUBLIC", jdbcUrl);
    try (MockedStatic<PSConnectionHelper> connectionHelper =
        mockStatic(PSConnectionHelper.class)) {
      connectionHelper
          .when(() -> PSConnectionHelper.getDbConnection(any()))
          .thenAnswer(invocation -> DriverManager.getConnection(jdbcUrl, "sa", ""));
      connectionHelper
          .when(() -> PSConnectionHelper.getConnectionDetail(any()))
          .thenReturn(detail);

      Properties props = new Properties();
      props.setProperty("tableName", "USERLOGIN");
      props.setProperty("datasourceName", "");
      props.setProperty("uidColumn", "USERID");
      props.setProperty("passwordColumn", "PASSWORD");

      // reuse password col as an attribute
      String testAttr = "testAttr";
      props.setProperty(testAttr, "PASSWORD");

      PSBackEndTableDirectoryCataloger cat = new PSBackEndTableDirectoryCataloger(props);

      // test user w/ single attribute
      assertEquals(
          DEFAULT_PASSWORD, cat.getAttribute("admin1", testAttr), "test user w/ single attribute");

      // test subject and attr list
      PSSubject sub = cat.getAttributes("admin1");
      Collection<String> attrs = new ArrayList<String>(1);
      attrs.add(testAttr);
      PSSubject sub2 = cat.getAttributes("admin1", attrs);
      assertEquals(sub, sub2, "test subject and attr list");
      assertEquals(
          DEFAULT_PASSWORD,
          sub.getAttributes().getAttribute(testAttr).getValues().get(0),
          "test subject and attr list");

      // test subject and null attr list
      sub = cat.getAttributes("admin1");
      sub2 = cat.getAttributes("admin1", null);
      assertEquals(sub, sub2, "test subject and null attr list");
      assertEquals(
          DEFAULT_PASSWORD,
          sub.getAttributes().getAttribute(testAttr).getValues().get(0),
          "test subject and null attr list");

      // test subject with extra non-present attribute
      Collection<String> attrs2 = new ArrayList<String>(attrs);
      attrs2.add("foo");
      sub2 = cat.getAttributes("admin1", attrs2);
      assertFalse(sub.equals(sub2), "test subject with extra non-present attribute");

      PSConditional cond;
      Collection subs;
      // test find user with user name
      cond =
          new PSConditional(
              new PSTextLiteral(cat.getObjectAttributeName()),
              PSConditional.OPTYPE_EQUALS,
              new PSTextLiteral("admin1"));
      subs = cat.findUsers(new PSConditional[] {cond}, attrs);
      assertTrue(subs.size() > 0, "should find user with user name");

      // test find user with equals
      cond =
          new PSConditional(
              new PSTextLiteral(testAttr),
              PSConditional.OPTYPE_EQUALS,
              new PSTextLiteral(DEFAULT_PASSWORD));
      subs = cat.findUsers(new PSConditional[] {cond}, attrs);
      assertTrue(subs.size() > 0, "should find user with equals");

      // test find user with like
      cond =
          new PSConditional(
              new PSTextLiteral(testAttr),
              PSConditional.OPTYPE_LIKE,
              new PSTextLiteral(DEFAULT_PARTIAL_PASSWORD + "%"));
      subs = cat.findUsers(new PSConditional[] {cond}, attrs);
      assertTrue(subs.size() > 0, "should find user with like");

      // test find user with equals and bad criteria
      cond =
          new PSConditional(
              new PSTextLiteral(testAttr),
              PSConditional.OPTYPE_EQUALS,
              new PSTextLiteral(DEFAULT_PARTIAL_PASSWORD));
      subs = cat.findUsers(new PSConditional[] {cond}, attrs);
      assertTrue(subs.isEmpty(), "should not find user with equals and bad criteria");

      // test find user with like and no attributes
      cond =
          new PSConditional(
              new PSTextLiteral(testAttr),
              PSConditional.OPTYPE_LIKE,
              new PSTextLiteral(DEFAULT_PARTIAL_PASSWORD + "%"));
      subs = cat.findUsers(new PSConditional[] {cond}, null);
      assertTrue(subs.size() > 0, "should find user with like and no attributes");

      // test find user with bad criteria and no attributes
      cond =
          new PSConditional(
              new PSTextLiteral(testAttr),
              PSConditional.OPTYPE_EQUALS,
              new PSTextLiteral(DEFAULT_PARTIAL_PASSWORD));
      subs = cat.findUsers(new PSConditional[] {cond}, null);
      assertTrue(subs.isEmpty(), "should not find user with bad criteria and no attributes");
    }
  }
}
