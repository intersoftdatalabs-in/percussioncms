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
package com.percussion.install;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.PSBaseServiceLocator;
import com.percussion.services.security.IPSAclService;
import com.percussion.services.security.IPSBackEndRoleMgr;
import com.percussion.services.security.PSAclServiceLocator;
import com.percussion.services.security.PSRoleMgrLocator;
import com.percussion.utils.jdbc.PSConnectionDetail;
import com.percussion.utils.jdbc.PSConnectionHelper;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collections;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Unit tests for the menu-visibility ACL upgrade plugin.
 *
 * <p>Restored as hermetic tests: the legacy {@code PSAbstractSpringContextTest} base class and
 * {@code PSSpringContextTestConfig} were disabled scaffolding (superseded by the hermetic H2/Spring
 * harness under {@code com.percussion.testing.hermetic}). This test mocks the service locators and
 * JDBC connection so it runs without a live Rhythmyx server or database.
 */
@Tag("UnitTest")
public class PSCreateMenuVisibilityAclsTest {

  @Test
  public void testMenuVisibilityProcessReportsSuccessForEmptyTables() throws Exception {
    IPSAclService aclService = mock(IPSAclService.class);
    IPSBackEndRoleMgr roleMgr = mock(IPSBackEndRoleMgr.class);
    when(roleMgr.findCommunitiesByName(null)).thenReturn(Collections.emptyList());

    PSConnectionDetail detail =
        new PSConnectionDetail("dsName", "mock-driver", "db", "origin", "jdbc:mock:db");
    Connection connection = mock(Connection.class);
    PreparedStatement visibilityStmt = mock(PreparedStatement.class);
    PreparedStatement actionStmt = mock(PreparedStatement.class);
    ResultSet empty = mock(ResultSet.class);
    when(empty.next()).thenReturn(false);
    when(visibilityStmt.executeQuery()).thenReturn(empty);
    when(actionStmt.executeQuery()).thenReturn(empty);
    when(connection.prepareStatement(anyString())).thenReturn(visibilityStmt, actionStmt);

    try (MockedStatic<PSBaseServiceLocator> baseLocator =
            mockStatic(PSBaseServiceLocator.class);
        MockedStatic<PSAclServiceLocator> aclLocator = mockStatic(PSAclServiceLocator.class);
        MockedStatic<PSRoleMgrLocator> roleLocator = mockStatic(PSRoleMgrLocator.class);
        MockedStatic<PSConnectionHelper> connHelper = mockStatic(PSConnectionHelper.class)) {
      baseLocator.when(PSBaseServiceLocator::isInitialized).thenReturn(true);
      aclLocator.when(PSAclServiceLocator::getAclService).thenReturn(aclService);
      roleLocator.when(PSRoleMgrLocator::getBackEndRoleManager).thenReturn(roleMgr);
      connHelper.when(PSConnectionHelper::getConnectionDetail).thenReturn(detail);
      connHelper.when(PSConnectionHelper::getDbConnection).thenReturn(connection);

      PSCreateMenuVisibilityAcls plugin = new PSCreateMenuVisibilityAcls();
      PSPluginResponse response = plugin.process(null, null);

      assertEquals(PSPluginResponse.SUCCESS, response.getType());
      assertEquals("", response.getMessage());
    }

    verify(connection).close();
  }

  @Test
  public void testMenuVisibilityProcessReportsWarningOnDbFailure() throws Exception {
    try (MockedStatic<PSBaseServiceLocator> baseLocator =
            mockStatic(PSBaseServiceLocator.class);
        MockedStatic<PSAclServiceLocator> aclLocator = mockStatic(PSAclServiceLocator.class);
        MockedStatic<PSRoleMgrLocator> roleLocator = mockStatic(PSRoleMgrLocator.class);
        MockedStatic<PSConnectionHelper> connHelper = mockStatic(PSConnectionHelper.class)) {
      baseLocator.when(PSBaseServiceLocator::isInitialized).thenReturn(true);
      aclLocator
          .when(PSAclServiceLocator::getAclService)
          .thenReturn(mock(IPSAclService.class));
      roleLocator
          .when(PSRoleMgrLocator::getBackEndRoleManager)
          .thenReturn(mock(IPSBackEndRoleMgr.class));
      connHelper.when(PSConnectionHelper::getConnectionDetail).thenThrow(new SQLException("db down"));

      PSCreateMenuVisibilityAcls plugin = new PSCreateMenuVisibilityAcls();
      PSPluginResponse response = plugin.process(null, null);

      assertEquals(PSPluginResponse.WARNING, response.getType());
      assertTrue(response.getMessage().contains("db down"));
    }
  }
}
