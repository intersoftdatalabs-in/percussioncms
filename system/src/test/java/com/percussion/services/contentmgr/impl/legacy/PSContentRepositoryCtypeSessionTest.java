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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.services.contentmgr.impl.legacy;

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.withSettings;

import java.lang.reflect.Field;
import java.sql.Connection;
import java.util.Map;
import javax.sql.DataSource;
import org.hibernate.Session;
import org.hibernate.SessionFactory;
import org.hibernate.engine.jdbc.connections.spi.ConnectionProvider;
import org.hibernate.engine.jdbc.spi.JdbcCoordinator;
import org.hibernate.engine.spi.SessionFactoryImplementor;
import org.hibernate.engine.spi.SessionImplementor;
import org.hibernate.resource.jdbc.internal.LogicalConnectionManagedImpl;
import org.hibernate.resource.jdbc.internal.LogicalConnectionProvidedImpl;
import org.hibernate.service.spi.ServiceRegistryImplementor;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Regression tests for reconnect of the content-type Hibernate session (#8338). */
@Tag("UnitTest")
@DisplayName("PSContentRepository content-type session reconnect")
class PSContentRepositoryCtypeSessionTest {

  @Test
  @DisplayName("disconnected provided connection is reconnected from the data source")
  void reconnectsDisconnectedProvidedConnection() throws Exception {
    PSContentRepository repository = newRepositoryWithoutConstructor();
    SessionFactory ctypeFactory = mock(SessionFactory.class);
    SessionImplementor session = mock(SessionImplementor.class);
    JdbcCoordinator coordinator = mock(JdbcCoordinator.class);
    LogicalConnectionProvidedImpl logicalConnection =
        mock(LogicalConnectionProvidedImpl.class);
    DataSource dataSource = mock(DataSource.class);
    Connection connection = mock(Connection.class);

    when(ctypeFactory.getCurrentSession()).thenReturn(session);
    when(session.getJdbcCoordinator()).thenReturn(coordinator);
    when(coordinator.getLogicalConnection()).thenReturn(logicalConnection);
    when(logicalConnection.isPhysicallyConnected()).thenReturn(false);
    when(dataSource.getConnection()).thenReturn(connection);
    setField(repository, "ctypeFactory", ctypeFactory);
    setField(repository, "ctypeDataSource", dataSource);

    assertSame(session, repository.getSession());
    verify(logicalConnection).manualReconnect(connection);
  }

  @Test
  @DisplayName("connected provided connection is returned without touching the data source")
  void leavesConnectedProvidedConnectionUntouched() throws Exception {
    PSContentRepository repository = newRepositoryWithoutConstructor();
    SessionFactory ctypeFactory = mock(SessionFactory.class);
    SessionImplementor session = mock(SessionImplementor.class);
    JdbcCoordinator coordinator = mock(JdbcCoordinator.class);
    LogicalConnectionProvidedImpl logicalConnection =
        mock(LogicalConnectionProvidedImpl.class);
    DataSource dataSource = mock(DataSource.class);

    when(ctypeFactory.getCurrentSession()).thenReturn(session);
    when(session.getJdbcCoordinator()).thenReturn(coordinator);
    when(coordinator.getLogicalConnection()).thenReturn(logicalConnection);
    when(logicalConnection.isPhysicallyConnected()).thenReturn(true);
    setField(repository, "ctypeFactory", ctypeFactory);
    setField(repository, "ctypeDataSource", dataSource);

    assertSame(session, repository.getSession());
    verify(logicalConnection, never()).manualReconnect(any());
    verify(dataSource, never()).getConnection();
  }

  @Test
  @DisplayName("managed logical connection reconnects lazily and is not manually reconnected")
  void doesNotManuallyReconnectManagedConnection() throws Exception {
    PSContentRepository repository = newRepositoryWithoutConstructor();
    SessionFactory ctypeFactory = mock(SessionFactory.class);
    SessionImplementor session = mock(SessionImplementor.class);
    JdbcCoordinator coordinator = mock(JdbcCoordinator.class);
    LogicalConnectionManagedImpl logicalConnection = mock(LogicalConnectionManagedImpl.class);
    DataSource dataSource = mock(DataSource.class);

    when(ctypeFactory.getCurrentSession()).thenReturn(session);
    when(session.getJdbcCoordinator()).thenReturn(coordinator);
    when(coordinator.getLogicalConnection()).thenReturn(logicalConnection);
    when(logicalConnection.isPhysicallyConnected()).thenReturn(false);
    setField(repository, "ctypeFactory", ctypeFactory);
    setField(repository, "ctypeDataSource", dataSource);

    assertSame(session, repository.getSession());
    verify(logicalConnection, never()).manualReconnect(any());
    verify(dataSource, never()).getConnection();
  }

  @Test
  @DisplayName("resolves data source from jakarta.persistence.nonJtaDataSource property")
  void resolvesDataSourceFromFactoryProperties() throws Exception {
    PSContentRepository repository = newRepositoryWithoutConstructor();
    SessionFactory ctypeFactory = mock(SessionFactory.class);
    SessionImplementor session = mock(SessionImplementor.class);
    JdbcCoordinator coordinator = mock(JdbcCoordinator.class);
    LogicalConnectionProvidedImpl logicalConnection =
        mock(LogicalConnectionProvidedImpl.class);
    DataSource dataSource = mock(DataSource.class);
    Connection connection = mock(Connection.class);

    when(ctypeFactory.getCurrentSession()).thenReturn(session);
    when(session.getJdbcCoordinator()).thenReturn(coordinator);
    when(coordinator.getLogicalConnection()).thenReturn(logicalConnection);
    when(logicalConnection.isPhysicallyConnected()).thenReturn(false);
    when(ctypeFactory.getProperties())
        .thenReturn(Map.of("jakarta.persistence.nonJtaDataSource", dataSource));
    when(dataSource.getConnection()).thenReturn(connection);
    setField(repository, "ctypeFactory", ctypeFactory);

    assertSame(session, repository.getSession());
    verify(logicalConnection).manualReconnect(connection);
  }

  @Test
  @DisplayName("falls back to connection provider DataSource unwrap")
  void resolvesDataSourceFromConnectionProvider() throws Exception {
    PSContentRepository repository = newRepositoryWithoutConstructor();
    SessionFactoryImplementor ctypeFactory = mock(SessionFactoryImplementor.class);
    ServiceRegistryImplementor registry = mock(ServiceRegistryImplementor.class);
    ConnectionProvider provider = mock(ConnectionProvider.class);
    SessionImplementor session = mock(SessionImplementor.class);
    JdbcCoordinator coordinator = mock(JdbcCoordinator.class);
    LogicalConnectionProvidedImpl logicalConnection =
        mock(LogicalConnectionProvidedImpl.class);
    DataSource dataSource = mock(DataSource.class);
    Connection connection = mock(Connection.class);

    when(ctypeFactory.getCurrentSession()).thenReturn(session);
    when(session.getJdbcCoordinator()).thenReturn(coordinator);
    when(coordinator.getLogicalConnection()).thenReturn(logicalConnection);
    when(logicalConnection.isPhysicallyConnected()).thenReturn(false);
    when(ctypeFactory.getProperties()).thenReturn(Map.of());
    when(ctypeFactory.getServiceRegistry()).thenReturn(registry);
    when(registry.getService(ConnectionProvider.class)).thenReturn(provider);
    when(provider.unwrap(DataSource.class)).thenReturn(dataSource);
    when(dataSource.getConnection()).thenReturn(connection);
    setField(repository, "ctypeFactory", ctypeFactory);

    assertSame(session, repository.getSession());
    verify(logicalConnection).manualReconnect(connection);
  }

  @Test
  @DisplayName("ignores connection providers that cannot unwrap a DataSource")
  void toleratesProviderUnwrapFailure() throws Exception {
    PSContentRepository repository = newRepositoryWithoutConstructor();
    SessionFactoryImplementor ctypeFactory = mock(SessionFactoryImplementor.class);
    ServiceRegistryImplementor registry = mock(ServiceRegistryImplementor.class);
    ConnectionProvider provider = mock(ConnectionProvider.class);
    SessionImplementor session = mock(SessionImplementor.class);
    JdbcCoordinator coordinator = mock(JdbcCoordinator.class);
    LogicalConnectionProvidedImpl logicalConnection =
        mock(LogicalConnectionProvidedImpl.class);

    when(ctypeFactory.getCurrentSession()).thenReturn(session);
    when(session.getJdbcCoordinator()).thenReturn(coordinator);
    when(coordinator.getLogicalConnection()).thenReturn(logicalConnection);
    when(logicalConnection.isPhysicallyConnected()).thenReturn(false);
    when(ctypeFactory.getProperties()).thenReturn(Map.of());
    when(ctypeFactory.getServiceRegistry()).thenReturn(registry);
    when(registry.getService(ConnectionProvider.class)).thenReturn(provider);
    when(provider.unwrap(DataSource.class)).thenThrow(new IllegalStateException("no DataSource"));
    setField(repository, "ctypeFactory", ctypeFactory);

    assertSame(session, repository.getSession());
    verify(logicalConnection, never()).manualReconnect(any());
  }

  @Test
  @DisplayName("returns session unchanged when factory properties are null and no DataSource resolves")
  void toleratesMissingDataSource() throws Exception {
    PSContentRepository repository = newRepositoryWithoutConstructor();
    SessionFactory ctypeFactory = mock(SessionFactory.class);
    SessionImplementor session = mock(SessionImplementor.class);
    JdbcCoordinator coordinator = mock(JdbcCoordinator.class);
    LogicalConnectionProvidedImpl logicalConnection =
        mock(LogicalConnectionProvidedImpl.class);

    when(ctypeFactory.getCurrentSession()).thenReturn(session);
    when(session.getJdbcCoordinator()).thenReturn(coordinator);
    when(coordinator.getLogicalConnection()).thenReturn(logicalConnection);
    when(logicalConnection.isPhysicallyConnected()).thenReturn(false);
    when(ctypeFactory.getProperties()).thenReturn(null);
    setField(repository, "ctypeFactory", ctypeFactory);

    assertSame(session, repository.getSession());
    verify(logicalConnection, never()).manualReconnect(any());
  }

  @Test
  @DisplayName("returns the JPA session when no content-type session factory is configured")
  void fallsBackToEntityManagerSession() throws Exception {
    PSContentRepository repository = newRepositoryWithoutConstructor();
    jakarta.persistence.EntityManager entityManager = mock(jakarta.persistence.EntityManager.class);
    Session session = mock(Session.class);
    when(entityManager.unwrap(Session.class)).thenReturn(session);
    setField(repository, "entityManager", entityManager);

    assertSame(session, repository.getSession());
  }

  private static PSContentRepository newRepositoryWithoutConstructor() {
    return mock(
        PSContentRepository.class,
        withSettings().defaultAnswer(org.mockito.Answers.CALLS_REAL_METHODS));
  }

  private static void setField(Object target, String name, Object value) throws Exception {
    Field field = PSContentRepository.class.getDeclaredField(name);
    field.setAccessible(true);
    field.set(target, value);
  }
}
