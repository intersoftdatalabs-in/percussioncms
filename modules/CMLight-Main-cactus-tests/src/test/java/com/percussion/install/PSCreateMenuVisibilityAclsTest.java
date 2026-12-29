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
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.PSBaseServiceLocator;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.security.IPSAcl;
import com.percussion.services.security.IPSAclEntry;
import com.percussion.services.security.IPSAclService;
import com.percussion.services.security.IPSBackEndRoleMgr;
import com.percussion.services.security.PSAclServiceLocator;
import com.percussion.services.security.PSRoleMgrLocator;
import com.percussion.utils.jdbc.PSConnectionDetail;
import com.percussion.utils.jdbc.PSConnectionHelper;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;

/**
 * Test menu visibility acl install plugin.
 *
 * <p>Adjudicated under #9372 (parent #4530, batch 3). The original test extended the live Spring
 * context test base and invoked {@code process(null, null)} against real database tables. The
 * restored test keeps the plugin's public entry point but stubs the connection helper, role
 * manager and ACL service locators so the SQL/ACL flow is exercised hermetically.
 */
public class PSCreateMenuVisibilityAclsTest {

  private static IPSAclService aclService;
  private static IPSBackEndRoleMgr roleMgr;
  private static MockedStatic<PSBaseServiceLocator> baseLocator;
  private static MockedStatic<PSAclServiceLocator> aclLocator;
  private static MockedStatic<PSRoleMgrLocator> roleLocator;
  private static MockedStatic<PSConnectionHelper> connectionHelper;
  private static PSConnectionDetail connectionDetail;

  @BeforeAll
  static void setUpLocators() {
    aclService = mock(IPSAclService.class);
    roleMgr = mock(IPSBackEndRoleMgr.class);
    connectionDetail =
        new PSConnectionDetail("test-ds", "derby", "testdb", "", "jdbc:derby:memory:testdb");

    baseLocator = mockStatic(PSBaseServiceLocator.class);
    baseLocator.when(PSBaseServiceLocator::isInitialized).thenReturn(true);
    aclLocator = mockStatic(PSAclServiceLocator.class);
    aclLocator.when(PSAclServiceLocator::getAclService).thenReturn(aclService);
    roleLocator = mockStatic(PSRoleMgrLocator.class);
    roleLocator.when(PSRoleMgrLocator::getBackEndRoleManager).thenReturn(roleMgr);
    connectionHelper = mockStatic(PSConnectionHelper.class);
    connectionHelper.when(PSConnectionHelper::getConnectionDetail).thenReturn(connectionDetail);
    when(roleMgr.findCommunitiesByName(null)).thenReturn(Collections.emptyList());
  }

  @AfterAll
  static void tearDownLocators() {
    connectionHelper.close();
    roleLocator.close();
    aclLocator.close();
    baseLocator.close();
  }

  /** Test visibility acl checker when the upgrade tables are empty. */
  @Test
  public void testMenuVisibility() throws Exception {
    QueryFixture fixture = stubEmptyQueries();

    PSCreateMenuVisibilityAcls mva = new PSCreateMenuVisibilityAcls();
    PSPluginResponse response = mva.process(null, null);

    assertEquals(PSPluginResponse.SUCCESS, response.getType());
    assertEquals("", response.getMessage());
    fixture.close();
  }

  /** An action without an ACL gets a new ACL persisted through the ACL service. */
  @Test
  public void testCreatesAclForActionWithoutExistingAcl() throws Exception {
    QueryFixture fixture = stubEmptyQueries();
    when(fixture.actionResult.next()).thenReturn(true, false);
    when(fixture.actionResult.getInt(1)).thenReturn(42);

    IPSAcl acl = mock(IPSAcl.class);
    IPSAclEntry entry = mock(IPSAclEntry.class);
    when(aclService.loadAclForObjectModifiable(any())).thenReturn(null);
    when(aclService.createAcl(any(), any())).thenReturn(acl);
    when(acl.createEntry(any())).thenReturn(entry);
    when(acl.findEntry(any())).thenReturn(entry);
    when(acl.createDefaultEntry(anyBoolean(), any())).thenReturn(entry);

    PSCreateMenuVisibilityAcls mva = new PSCreateMenuVisibilityAcls();
    PSPluginResponse response = mva.process(null, null);

    assertEquals(PSPluginResponse.SUCCESS, response.getType());
    verify(aclService).createAcl(eq(new PSGuid(PSTypeEnum.ACTION, 42)), any());
    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<IPSAcl>> saved = ArgumentCaptor.forClass(List.class);
    verify(aclService).saveAcls(saved.capture());
    assertTrue(saved.getValue().contains(acl));
    fixture.close();
  }

  private QueryFixture stubEmptyQueries() throws Exception {
    Connection connection = mock(Connection.class);
    PreparedStatement visibilityStmt = mock(PreparedStatement.class);
    PreparedStatement actionStmt = mock(PreparedStatement.class);
    ResultSet visibilityResult = mock(ResultSet.class);
    ResultSet actionResult = mock(ResultSet.class);
    when(visibilityStmt.executeQuery()).thenReturn(visibilityResult);
    when(actionStmt.executeQuery()).thenReturn(actionResult);
    when(connection.prepareStatement(anyString()))
        .thenAnswer(
            inv ->
                ((String) inv.getArgument(0)).contains("RXMENUVISIBILITY")
                    ? visibilityStmt
                    : actionStmt);
    connectionHelper.when(PSConnectionHelper::getDbConnection).thenReturn(connection);
    return new QueryFixture(connection, visibilityResult, actionResult);
  }

  private static final class QueryFixture {
    final Connection connection;
    final ResultSet visibilityResult;
    final ResultSet actionResult;

    QueryFixture(Connection connection, ResultSet visibilityResult, ResultSet actionResult) {
      this.connection = connection;
      this.visibilityResult = visibilityResult;
      this.actionResult = actionResult;
    }

    void close() throws Exception {
      verify(connection).close();
    }
  }
}
