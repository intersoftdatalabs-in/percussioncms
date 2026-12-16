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
package com.percussion.rx.publisher.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mockStatic;

import com.percussion.server.PSServer;
import java.io.File;
import java.nio.file.Path;
import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Cross-platform archive-location resolution for publishing logs (issue #8330).
 *
 * <p>Every assertion is built with {@link Path} so it holds on Windows, Linux, and macOS.
 */
class PSRxPublisherServiceArchiveLocationTest {

  private static final Path RX_ROOT =
      Path.of(System.getProperty("java.io.tmpdir"), "rxroot");

  @Test
  void relativeLocationResolvesAgainstRxRoot() {
    Path resolved =
        PSRxPublisherService.resolveArchivePath(
            RX_ROOT.toFile(), "AppServer/server/rx/deploy/publogs.war");

    assertEquals(
        RX_ROOT.resolve("AppServer/server/rx/deploy/publogs.war").normalize(), resolved);
    assertTrue(resolved.isAbsolute());
  }

  @Test
  void absoluteLocationIsKeptAsIs() {
    Path absolute = RX_ROOT.resolve("custom/archive").toAbsolutePath();

    assertEquals(
        absolute.normalize(),
        PSRxPublisherService.resolveArchivePath(RX_ROOT.toFile(), absolute.toString()));
  }

  @Test
  void trailingSeparatorAndDotSegmentsAreNormalized() {
    Path resolved =
        PSRxPublisherService.resolveArchivePath(RX_ROOT.toFile(), "logs/./archive/");

    assertEquals(RX_ROOT.resolve("logs/archive").normalize(), resolved);
    assertFalse(resolved.toString().endsWith(File.separator));
  }

  @Test
  void relativeRxRootIsMadeAbsolute() {
    File relativeRoot = new File("relative-rx-root");

    Path resolved = PSRxPublisherService.resolveArchivePath(relativeRoot, "logs");

    assertTrue(resolved.isAbsolute());
    assertEquals(
        relativeRoot.toPath().toAbsolutePath().resolve("logs").normalize(), resolved);
  }

  @Test
  void platformSeparatorLocationResolves() {
    String loc = "logs" + File.separator + "archive";

    assertEquals(
        RX_ROOT.resolve("logs").resolve("archive").normalize(),
        PSRxPublisherService.resolveArchivePath(RX_ROOT.toFile(), loc));
  }

  @Test
  void defaultLocationResolvesUnderRxRoot() {
    assertEquals(
        RX_ROOT.resolve(PSRxPublisherService.DEFAULT_ARCHIVE_LOC).normalize(),
        PSRxPublisherService.resolveArchivePath(
            RX_ROOT.toFile(), PSRxPublisherService.DEFAULT_ARCHIVE_LOC));
  }

  @Test
  void getArchiveLocationUsesServerPropertyAndCaches() {
    Properties props = new Properties();
    props.setProperty("pubLogArchiveLocation", "custom/archive");
    PSRxPublisherService service = new PSRxPublisherService();

    try (MockedStatic<PSServer> server = mockStatic(PSServer.class)) {
      server.when(PSServer::getServerProps).thenReturn(props);
      server.when(PSServer::getRxDir).thenReturn(RX_ROOT.toFile());

      String expected = RX_ROOT.resolve("custom/archive").normalize().toString();
      assertEquals(expected, service.getArchiveLocation());
      // Cached: changing the property afterwards must not change the result.
      props.setProperty("pubLogArchiveLocation", "other");
      assertEquals(expected, service.getArchiveLocation());
    }
  }

  @Test
  void getArchiveLocationFallsBackToDefault() {
    PSRxPublisherService service = new PSRxPublisherService();

    try (MockedStatic<PSServer> server = mockStatic(PSServer.class)) {
      server.when(PSServer::getServerProps).thenReturn(new Properties());
      server.when(PSServer::getRxDir).thenReturn(RX_ROOT.toFile());

      assertEquals(
          RX_ROOT.resolve(PSRxPublisherService.DEFAULT_ARCHIVE_LOC).normalize().toString(),
          service.getArchiveLocation());
    }
  }
}
