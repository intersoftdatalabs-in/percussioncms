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

package com.percussion.services.assembly.jexl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.datasource.PSDatasourceMgrLocator;
import com.percussion.utils.jdbc.IPSDatasourceManager;
import java.io.IOException;
import java.io.StringWriter;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.util.HashMap;
import java.util.Map;
import javax.jcr.Value;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.apache.velocity.VelocityContext;
import org.apache.velocity.app.VelocityEngine;
import org.apache.velocity.exception.MethodInvocationException;
import org.apache.velocity.exception.ParseErrorException;
import org.apache.velocity.exception.ResourceNotFoundException;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Hermetic unit tests for the velocity JEXL database extensions. The JDBC layer is mocked through
 * the datasource manager locator so no live database is required.
 */
public class PSJexlDbExtensionsTest {

  private static final Logger log = LogManager.getLogger(PSJexlDbExtensionsTest.class);

  /**
   * Get a precomputed velocity context with the jexl extensions registered.
   *
   * @return the context, never <code>null</code>
   */
  public VelocityContext getContext() {
    VelocityContext rval = new VelocityContext();
    Map<String, Object> sys = new HashMap<String, Object>();
    rval.put("sys", sys);

    sys.put("string", new PSStringUtils());
    sys.put("db", new PSDbUtils());
    sys.put("doc", new PSDocumentUtils());
    sys.put("guid", new PSGuidUtils());
    sys.put("codec", new PSCodecUtils());
    sys.put("link", new PSLinkUtils());
    sys.put("cond", new PSCondUtils());
    return rval;
  }

  /**
   * Run the velocity engine. We use this here to run most of the tests
   *
   * @param ctx the context, from {@link #getContext()}
   * @param template the template to run, never <code>null</code> or empty
   * @return the result
   * @throws ParseErrorException
   * @throws MethodInvocationException
   * @throws ResourceNotFoundException
   * @throws IOException
   */
  public String run(VelocityContext ctx, String template)
      throws ParseErrorException,
          MethodInvocationException,
          ResourceNotFoundException,
          IOException {
    if (StringUtils.isBlank(template)) {
      throw new IllegalArgumentException("template may not be null or empty");
    }
    StringWriter out = new StringWriter();
    ms_engine.evaluate(ctx, out, "Velo", template);
    return out.toString();
  }

  /**
   * Evaluates {@code $sys.db.get} with a mocked JDBC layer and verifies the returned row is exposed
   * to the velocity template.
   */
  @Test
  public void testDbUtils() throws Exception {
    IPSDatasourceManager dsmgr = mock(IPSDatasourceManager.class);
    Connection connection = mock(Connection.class);
    PreparedStatement statement = mock(PreparedStatement.class);
    ResultSet resultSet = mock(ResultSet.class);
    ResultSetMetaData metaData = mock(ResultSetMetaData.class);

    when(dsmgr.getDbConnection(any())).thenReturn(connection);
    when(connection.prepareStatement(
            anyString(), eq(ResultSet.TYPE_FORWARD_ONLY), eq(ResultSet.CONCUR_READ_ONLY)))
        .thenReturn(statement);
    when(statement.executeQuery()).thenReturn(resultSet);
    when(resultSet.getMetaData()).thenReturn(metaData);
    when(metaData.getColumnCount()).thenReturn(2);
    when(metaData.getColumnName(1)).thenReturn("SLOTID");
    when(metaData.getColumnName(2)).thenReturn("SLOTNAME");
    when(resultSet.next()).thenReturn(true, false);
    when(resultSet.getObject(1)).thenReturn(504);
    when(resultSet.getObject(2)).thenReturn("rffContacts");

    VelocityContext ctx = getContext();
    String sql = "select SLOTID, SLOTNAME from RXSLOTTYPE where SLOTID = 504";
    String out;
    try (MockedStatic<PSDatasourceMgrLocator> locator =
        mockStatic(PSDatasourceMgrLocator.class)) {
      locator.when(PSDatasourceMgrLocator::getDatasourceMgr).thenReturn(dsmgr);
      out = run(ctx, "$sys.db.get('rxdefault','" + sql + "')");
    }

    // Velocity renders the List<Map> result; HashMap iteration order is not guaranteed.
    assertTrue(out.startsWith("[{") && out.endsWith("}]"), out);
    assertTrue(out.contains("SLOTID=504"), out);
    assertTrue(out.contains("SLOTNAME=rffContacts"), out);
    verify(connection).prepareStatement(
        eq(sql), eq(ResultSet.TYPE_FORWARD_ONLY), eq(ResultSet.CONCUR_READ_ONLY));
  }

  @Test
  public void testDbUtilsRejectsBlankSql() {
    PSDbUtils dbUtils = new PSDbUtils();
    assertThrows(IllegalArgumentException.class, () -> dbUtils.get("rxdefault", " "));
    assertThrows(IllegalArgumentException.class, () -> dbUtils.get("rxdefault", null));
  }

  @Test
  public void testSequenceValue() throws Exception {
    PSDbUtils dbUtils = new PSDbUtils();
    Value sequence = dbUtils.sequence(5, 2);
    assertEquals("5", sequence.getString());
    assertEquals("7", sequence.getString());
    assertEquals(9L, sequence.getLong());
  }

  /** Velocity engine eis initialized in the static block, never <code>null</code> afterward */
  public static VelocityEngine ms_engine = null;

  static {
    ms_engine = new VelocityEngine();
    try {
      ms_engine.init();
    } catch (Exception e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }
  }
}
