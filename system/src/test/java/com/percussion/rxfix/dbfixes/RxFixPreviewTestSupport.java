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
package com.percussion.rxfix.dbfixes;

import com.percussion.utils.container.IPSHibernateDialectConfig;
import com.percussion.utils.jdbc.IPSConnectionInfo;
import com.percussion.utils.jdbc.IPSDatasourceManager;
import com.percussion.utils.jdbc.PSConnectionDetail;
import com.percussion.utils.jdbc.PSConnectionHelper;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.sql.CallableStatement;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import javax.naming.NamingException;

/** H2-backed test support for RxFix preview safety tests (#8234). */
final class RxFixPreviewTestSupport {

  private static final List<String> WRITE_KEYWORDS =
      List.of("UPDATE", "INSERT", "DELETE", "MERGE", "REPLACE", "TRUNCATE", "CREATE", "ALTER", "DROP");

  private RxFixPreviewTestSupport() {}

  /**
   * Installs a standalone datasource manager into the static {@link PSConnectionHelper} singleton
   * for the duration of a test, restoring the prior instance on {@link #close()}.
   */
  static ConnectionOverride installConnectionHelper(IPSDatasourceManager manager) throws Exception {
    return new ConnectionOverride(manager);
  }

  static final class ConnectionOverride implements AutoCloseable {
    private final Field instanceField;
    private final Object previous;

    private ConnectionOverride(IPSDatasourceManager manager) throws Exception {
      instanceField = PSConnectionHelper.class.getDeclaredField("ms_instance");
      instanceField.setAccessible(true);
      previous = instanceField.get(null);

      Constructor<PSConnectionHelper> ctor = PSConnectionHelper.class.getDeclaredConstructor();
      ctor.setAccessible(true);
      PSConnectionHelper helper = ctor.newInstance();
      Field mgrField = PSConnectionHelper.class.getDeclaredField("m_dsMgr");
      mgrField.setAccessible(true);
      mgrField.set(helper, manager);
      instanceField.set(null, helper);
    }

    @Override
    public void close() throws Exception {
      instanceField.set(null, previous);
    }
  }

  /**
   * Minimal {@link IPSDatasourceManager} that opens fresh H2 connections and records any mutating
   * SQL prepared for execution.
   */
  static final class H2DatasourceManager implements IPSDatasourceManager {
    private final String jdbcUrl;
    private final List<String> recordedWrites;

    H2DatasourceManager(String jdbcUrl, List<String> recordedWrites) {
      this.jdbcUrl = jdbcUrl;
      this.recordedWrites = recordedWrites;
    }

    @Override
    public PSConnectionDetail getConnectionDetail(IPSConnectionInfo info) {
      return new PSConnectionDetail("rxdefault", "h2", "RXFIX", "PUBLIC", jdbcUrl);
    }

    @Override
    public Connection getDbConnection(IPSConnectionInfo info)
        throws NamingException, SQLException {
      Connection raw = DriverManager.getConnection(jdbcUrl, "sa", "");
      return recordedWrites == null ? raw : wrapConnection(raw, recordedWrites);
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
      // no hibernate in these standalone preview tests
    }

    @Override
    public IPSHibernateDialectConfig getDialectCfg() {
      return null;
    }

    @Override
    public void setDialectCfg(IPSHibernateDialectConfig dialectCfg) {
      // no hibernate in these standalone preview tests
    }
  }

  static boolean isWriteSql(String sql) {
    if (sql == null) {
      return false;
    }
    String normalized = sql.stripLeading().toUpperCase(Locale.ROOT);
    for (String keyword : WRITE_KEYWORDS) {
      if (normalized.startsWith(keyword)) {
        return true;
      }
    }
    return false;
  }

  private static Connection wrapConnection(Connection delegate, List<String> writes) {
    InvocationHandler handler =
        (proxy, method, args) -> {
          String name = method.getName();
          if ("prepareStatement".equals(name)
              && args != null
              && args.length > 0
              && args[0] instanceof String sql) {
            PreparedStatement ps = (PreparedStatement) invokeDelegate(delegate, method, args);
            return wrapPreparedStatement(ps, PreparedStatement.class, sql, writes);
          }
          if ("prepareCall".equals(name)
              && args != null
              && args.length > 0
              && args[0] instanceof String sql) {
            CallableStatement cs = (CallableStatement) invokeDelegate(delegate, method, args);
            return wrapPreparedStatement(cs, CallableStatement.class, sql, writes);
          }
          if ("createStatement".equals(name)) {
            Statement st = (Statement) invokeDelegate(delegate, method, args);
            return wrapStatement(st, writes);
          }
          return invokeDelegate(delegate, method, args);
        };
    return (Connection)
        Proxy.newProxyInstance(
            Connection.class.getClassLoader(), new Class<?>[] {Connection.class}, handler);
  }

  private static <T extends PreparedStatement> T wrapPreparedStatement(
      T delegate, Class<T> iface, String sql, List<String> writes) {
    InvocationHandler handler =
        (proxy, method, args) -> {
          if (method.getName().startsWith("execute") && isWriteSql(sql)) {
            writes.add(sql);
          }
          return invokeDelegate(delegate, method, args);
        };
    return iface.cast(
        Proxy.newProxyInstance(
            iface.getClassLoader(), new Class<?>[] {iface}, handler));
  }

  private static Statement wrapStatement(Statement delegate, List<String> writes) {
    InvocationHandler handler =
        (proxy, method, args) -> {
          String name = method.getName();
          if (name.startsWith("execute")
              && args != null
              && args.length > 0
              && args[0] instanceof String sql
              && isWriteSql(sql)) {
            writes.add(sql);
          }
          return invokeDelegate(delegate, method, args);
        };
    return (Statement)
        Proxy.newProxyInstance(
            Statement.class.getClassLoader(), new Class<?>[] {Statement.class}, handler);
  }

  private static Object invokeDelegate(Object target, Method method, Object[] args)
      throws Throwable {
    try {
      return method.invoke(target, args);
    } catch (InvocationTargetException e) {
      throw e.getCause();
    }
  }
}
