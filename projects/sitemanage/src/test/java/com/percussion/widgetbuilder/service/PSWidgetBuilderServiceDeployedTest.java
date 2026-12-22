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

package com.percussion.widgetbuilder.service;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.cms.IPSConstants;
import com.percussion.server.PSServer;
import com.percussion.services.notification.IPSNotificationService;
import com.percussion.services.widgetbuilder.IPSWidgetBuilderDefinitionDao;
import com.percussion.services.widgetbuilder.PSWidgetBuilderDefinition;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;
import java.util.Properties;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.MockedStatic;

/**
 * Unit tests for {@link PSWidgetBuilderService#isWidgetDefinitionDeployed(long)} against the
 * generated widget package locations written by {@code deployWidget}.
 */
@Tag("UnitTest")
class PSWidgetBuilderServiceDeployedTest {

  private static final long DEFINITION_ID = 42L;
  private static final String PACKAGE_FILE_NAME = "perc.widget.alabel.ppkg";

  @TempDir Path tempDir;

  @Test
  void deployedDefinitionReturnsTrue() throws IOException {
    var rxDir = createRxDir();
    createPackageFile(rxDir.resolve("rx_resources").resolve("widgets_generated"));
    var dao = mockDaoForDefinition(newDefinition());
    try (var server = mockStatic(PSServer.class)) {
      var service = createService(server, dao, rxDir, null);

      assertTrue(service.isWidgetDefinitionDeployed(DEFINITION_ID));
    }
  }

  @Test
  void neverDeployedDefinitionReturnsFalse() throws IOException {
    var rxDir = createRxDir();
    var dao = mockDaoForDefinition(newDefinition());
    try (var server = mockStatic(PSServer.class)) {
      var service = createService(server, dao, rxDir, null);

      assertFalse(service.isWidgetDefinitionDeployed(DEFINITION_ID));
    }
  }

  @Test
  void unknownDefinitionReturnsFalse() throws IOException {
    var rxDir = createRxDir();
    createPackageFile(rxDir.resolve("rx_resources").resolve("widgets_generated"));
    var dao = mock(IPSWidgetBuilderDefinitionDao.class);
    when(dao.find(999L)).thenReturn(Optional.empty());
    try (var server = mockStatic(PSServer.class)) {
      var service = createService(server, dao, rxDir, null);

      assertFalse(service.isWidgetDefinitionDeployed(999L));
    }
  }

  @Test
  void incompleteDefinitionReturnsFalse() throws IOException {
    var rxDir = createRxDir();
    createPackageFile(rxDir.resolve("rx_resources").resolve("widgets_generated"));
    var definition = newDefinition();
    definition.setPrefix(null);
    var dao = mockDaoForDefinition(definition);
    try (var server = mockStatic(PSServer.class)) {
      var service = createService(server, dao, rxDir, null);

      assertFalse(service.isWidgetDefinitionDeployed(DEFINITION_ID));
    }
  }

  @Test
  void blankHtmlDefinitionReturnsFalseEvenWhenPackageExists() throws IOException {
    // #8791 fresh-cell contract: a definition saved without widget HTML can
    // never be deployed (PSWidgetPackageSpec rejects blank HTML), so it
    // reports not deployed even if a stale package file is on disk.
    var rxDir = createRxDir();
    createPackageFile(rxDir.resolve("rx_resources").resolve("widgets_generated"));
    var definition = newDefinition();
    definition.setWidgetHtml("");
    var dao = mockDaoForDefinition(definition);
    try (var server = mockStatic(PSServer.class)) {
      var service = createService(server, dao, rxDir, null);

      assertFalse(service.isWidgetDefinitionDeployed(DEFINITION_ID));
    }
  }

  @Test
  void saasMutablePackageReturnsTrueWhenSaasEnabled() throws IOException {
    var rxDir = createRxDir();
    createPackageFile(rxDir.resolve("var").resolve("widgets_generated"));
    var props = new Properties();
    props.setProperty(IPSConstants.SAAS_FLAG, "true");
    var dao = mockDaoForDefinition(newDefinition());
    try (var server = mockStatic(PSServer.class)) {
      var service = createService(server, dao, rxDir, props);

      assertTrue(service.isWidgetDefinitionDeployed(DEFINITION_ID));
    }
  }

  @Test
  void saasMutablePackageIgnoredWhenSaasDisabled() throws IOException {
    var rxDir = createRxDir();
    createPackageFile(rxDir.resolve("var").resolve("widgets_generated"));
    var dao = mockDaoForDefinition(newDefinition());
    try (var server = mockStatic(PSServer.class)) {
      var service = createService(server, dao, rxDir, null);

      assertFalse(service.isWidgetDefinitionDeployed(DEFINITION_ID));
    }
  }

  private Path createRxDir() throws IOException {
    return Files.createDirectories(tempDir.resolve("rx"));
  }

  private void createPackageFile(Path directory) throws IOException {
    Files.createDirectories(directory);
    Files.writeString(directory.resolve(PACKAGE_FILE_NAME), "package");
  }

  private PSWidgetBuilderDefinition newDefinition() {
    var definition = new PSWidgetBuilderDefinition();
    definition.setWidgetBuilderDefinitionId(DEFINITION_ID);
    definition.setPrefix("perc");
    definition.setLabel("alabel");
    definition.setPublisherUrl("http://www.percussion.com");
    definition.setDescription("a description");
    definition.setVersion("1.0.0");
    definition.setWidgetHtml("<div>widget</div>");
    definition.setResponsive(true);
    return definition;
  }

  private IPSWidgetBuilderDefinitionDao mockDaoForDefinition(PSWidgetBuilderDefinition definition) {
    var dao = mock(IPSWidgetBuilderDefinitionDao.class);
    when(dao.find(DEFINITION_ID)).thenReturn(Optional.of(definition));
    return dao;
  }

  private PSWidgetBuilderService createService(
      MockedStatic<PSServer> server,
      IPSWidgetBuilderDefinitionDao dao,
      Path rxDir,
      Properties serverProps) {
    server.when(PSServer::getRxDir).thenReturn(rxDir.toFile());
    server.when(PSServer::getVersion).thenReturn("8.2.0");
    server.when(PSServer::getServerProps).thenReturn(serverProps);
    return new PSWidgetBuilderService(dao, mock(IPSNotificationService.class));
  }
}
