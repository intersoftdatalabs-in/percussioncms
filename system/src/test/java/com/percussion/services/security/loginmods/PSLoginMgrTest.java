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
package com.percussion.services.security.loginmods;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;

import com.percussion.design.objectstore.PSSecurityProviderInstance;
import com.percussion.design.objectstore.PSServerConfiguration;
import com.percussion.security.PSSecurityProvider;
import com.percussion.security.PSSecurityProviderPool;
import com.percussion.services.security.IPSBackEndRoleMgr;
import com.percussion.services.security.IPSRoleMgr;
import com.percussion.services.security.PSRoleMgrLocator;
import com.percussion.services.security.loginmods.impl.PSLoginMgr;
import com.percussion.util.PSCollection;
import com.percussion.utils.jdbc.PSConnectionDetail;
import com.percussion.utils.jdbc.PSConnectionHelper;
import com.percussion.utils.jdbc.PSJdbcUtils;
import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.IOException;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.Properties;
import java.util.UUID;
import javax.security.auth.Subject;
import javax.security.auth.callback.Callback;
import javax.security.auth.callback.CallbackHandler;
import javax.security.auth.callback.UnsupportedCallbackException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.w3c.dom.Document;

/**
 * Hermetic restoration of the archived Batch-3 live-DB test ({@link IPSLoginMgr}) (#9636, split of
 * #9451).
 *
 * <p>The archived test initialized the real security provider pool from {@code
 * com/percussion/security/config.xml} and authenticated {@code admin1}/{@code demo} through a
 * backend-table security provider against the live repository database. It now runs against a
 * private in-memory H2 {@code USERLOGIN} table with the same plain-text seed row: the real {@link
 * PSLoginMgr} delegates to the real {@code PSBackEndTableProvider}, whose JDBC access is routed to
 * H2 via the {@link PSConnectionHelper} static stub (same pattern as {@code
 * PSBackEndTableDirectoryCatalogerTest}, #9669).
 *
 * <p>The login manager locator and the role-manager locators used by the {@code loginDisabled}
 * attribute lookup are stubbed to hermetic instances; the archived {@code setRequestInfo} call
 * only supplied server request context for best-effort audit logging in the provider and is not
 * needed for the authentication contract asserted here.
 */
public class PSLoginMgrTest {

  private static final String JDBC_URL =
      "jdbc:h2:mem:perc_loginmgr_" + UUID.randomUUID().toString().replace("-", "") + ";DB_CLOSE_DELAY=-1";

  private static final String TABLE_NAME = "USERLOGIN";

  @BeforeEach
  public void seedUserLoginTable() throws Exception {
    try (Connection setup = DriverManager.getConnection(JDBC_URL, "sa", "");
        Statement statement = setup.createStatement()) {
      statement.execute(
          "CREATE TABLE " + TABLE_NAME + " (USERID VARCHAR(100) PRIMARY KEY, PASSWORD VARCHAR(255))");
      statement.execute(
          "INSERT INTO " + TABLE_NAME + " (USERID, PASSWORD) VALUES ('admin1', 'demo')");
    }
  }

  @AfterEach
  public void shutdownProviderPool() {
    PSSecurityProviderPool.shutdown();
  }

  /**
   * Test login thru the backend table provider.
   *
   * @throws Exception if the test fails
   */
  @Test
  public void testLogin() throws Exception {
    Document doc =
        PSXmlDocumentBuilder.createXmlDocument(
            PSLoginMgrTest.class.getResourceAsStream("/com/percussion/security/config.xml"), false);
    PSServerConfiguration config = new PSServerConfiguration(doc);

    // Wire the backend-table provider against the private H2 USERLOGIN table.
    PSSecurityProviderInstance instance =
        new PSSecurityProviderInstance("e2srv-backendtable", PSSecurityProvider.SP_TYPE_BETABLE);
    Properties props = new Properties();
    props.setProperty("datasourceName", "");
    props.setProperty("tableName", TABLE_NAME);
    props.setProperty("uidColumn", "USERID");
    props.setProperty("passwordColumn", "PASSWORD");
    instance.setProperties(props);
    PSCollection instances = new PSCollection(PSSecurityProviderInstance.class);
    instances.add(instance);
    config.setSecurityProviderInstances(instances);
    PSSecurityProviderPool.init(config);

    PSConnectionDetail detail =
        new PSConnectionDetail("perc-hermetic", PSJdbcUtils.H2_DRIVER, "PERC", "PUBLIC", JDBC_URL);
    CallbackHandler callbackHandler =
        new CallbackHandler() {
          public void handle(Callback[] callbacks)
              throws IOException, UnsupportedCallbackException {
            if (callbacks.length > 0) throw new UnsupportedCallbackException(callbacks[0]);
          }
        };

    try (MockedStatic<PSConnectionHelper> connectionHelper =
            mockStatic(PSConnectionHelper.class);
        MockedStatic<PSLoginMgrLocator> loginMgrLocator =
            mockStatic(PSLoginMgrLocator.class);
        MockedStatic<PSRoleMgrLocator> roleMgrLocator = mockStatic(PSRoleMgrLocator.class)) {
      connectionHelper
          .when(() -> PSConnectionHelper.getDbConnection(any()))
          .thenAnswer(invocation -> DriverManager.getConnection(JDBC_URL, "sa", ""));
      connectionHelper
          .when(() -> PSConnectionHelper.getConnectionDetail(any()))
          .thenReturn(detail);
      loginMgrLocator
          .when(PSLoginMgrLocator::getLoginManager)
          .thenReturn(new PSLoginMgr());
      roleMgrLocator.when(PSRoleMgrLocator::getRoleManager).thenReturn(mock(IPSRoleMgr.class));
      roleMgrLocator
          .when(PSRoleMgrLocator::getBackEndRoleManager)
          .thenReturn(mock(IPSBackEndRoleMgr.class));

      IPSLoginMgr mgr = PSLoginMgrLocator.getLoginManager();

      Subject sub = mgr.login("admin1", "demo", callbackHandler);
      assertNotNull(sub);
      assertFalse(sub.getPublicCredentials().isEmpty());
      assertTrue(sub.getPublicCredentials().contains("admin1"));

      sub = mgr.login("admin1", "foo", callbackHandler);
      assertNull(sub);
    }
  }
}
