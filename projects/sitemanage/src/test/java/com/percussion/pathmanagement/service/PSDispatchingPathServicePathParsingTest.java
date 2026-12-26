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
package com.percussion.pathmanagement.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

import com.percussion.pathmanagement.service.impl.PSDispatchingPathService.IPSPathMatcher.PathMatch;
import com.percussion.pathmanagement.service.impl.PSDispatchingPathService.PathMatcher;
import com.percussion.pathmanagement.service.impl.PSDispatchingPathService.PathNormalizer;
import com.percussion.ui.service.IPSListViewHelper;
import com.percussion.ui.service.IPSUiService;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for {@link PathNormalizer} and {@link PathMatcher} path parsing. Restored
 * (#9201): the previous version of this file was a disabled placeholder with no assertions.
 * End-to-end dispatch through {@code PSDispatchingPathService} is covered by {@link
 * PSDispatchingPathServiceTest}.
 */
class PSDispatchingPathServicePathParsingTest {

  private final PathNormalizer normalizer = new PathNormalizer();

  @Test
  void normalizeRejectsNullPath() {
    assertThrows(NullPointerException.class, () -> normalizer.normalizePath(null));
  }

  @Test
  void normalizeAddsLeadingAndTrailingSlashes() {
    assertEquals("/Sites/", normalizer.normalizePath("Sites"));
    assertEquals("/Sites/", normalizer.normalizePath("/Sites"));
    assertEquals("/Sites/", normalizer.normalizePath("Sites/"));
    assertEquals("/Sites/Team/", normalizer.normalizePath("Sites/Team"));
  }

  @Test
  void normalizeCollapsesDoubleLeadingSlashAndTrims() {
    assertEquals("/Sites/", normalizer.normalizePath("//Sites"));
    assertEquals("/Sites/x/", normalizer.normalizePath("  /Sites/x  "));
    assertEquals("/", normalizer.normalizePath("/"));
  }

  private PathMatcher matcher(Map<String, IPSPathService> registry) {
    return new PathMatcher(
        normalizer, registry, mock(IPSUiService.class), mock(IPSListViewHelper.class));
  }

  @Test
  void longestRegisteredPrefixWins() throws Exception {
    var registry = new LinkedHashMap<String, IPSPathService>();
    registry.put("/", mock(IPSPathService.class));
    registry.put("/Design/", mock(IPSPathService.class));
    var assets = mock(IPSPathService.class);
    registry.put("/Design/Assets/", assets);

    var match = matcher(registry).matchPath("/Design/Assets/lib.css");

    assertEquals("/Design/Assets/", match.pathPrefix);
    assertSame(assets, match.pathService);
    assertEquals("/lib.css/", match.relativePath);
    assertEquals("/Design/Assets/lib.css/", match.fullPath);
  }

  @Test
  void rootPrefixMatchesAnyPath() throws Exception {
    var root = mock(IPSPathService.class);
    var match = matcher(Map.of("/", root)).matchPath("/Sites/x");

    assertEquals("/", match.pathPrefix);
    assertSame(root, match.pathService);
    assertEquals("/Sites/x/", match.relativePath);
  }

  @Test
  void designPathsAreUrlDecoded() throws Exception {
    var design = mock(IPSPathService.class);
    var match = matcher(Map.of("/Design/", design)).matchPath("/Design/Web%20Resources/a.css");

    assertEquals("/Design/", match.pathPrefix);
    assertEquals("/Web Resources/a.css/", match.relativePath);
  }

  @Test
  void unmatchedPathThrowsNotFound() {
    var matcher = matcher(Map.of("/Design/", mock(IPSPathService.class)));
    assertThrows(IPSPathService.PSPathNotFoundServiceException.class, () -> matcher.matchPath("/Other/x"));
  }

  @Test
  void registrySupportsRegistrationAndLookup() {
    var sites = mock(IPSPathService.class);
    var matcher = matcher(new LinkedHashMap<>(Map.of("/", mock(IPSPathService.class))));

    matcher.registerPathService("/Sites/", sites);

    assertSame(sites, matcher.getPathService("/Sites/"));
    assertTrue(matcher.getPaths().contains("/Sites/"));
    assertTrue(matcher.getPaths().contains("/"));
    assertThrows(NullPointerException.class, () -> matcher.registerPathService(null, sites));
    assertThrows(NullPointerException.class, () -> matcher.registerPathService("/x/", null));
  }

  @Test
  void pathMatchToFullPathRejoinsPrefix() {
    var match =
        new PathMatch(
            "/Sites/", "/x/", "/Sites/x/", mock(), mock(IPSUiService.class), mock());
    assertEquals("/Sites/a/b", match.toFullPath("a/b"));
    assertEquals("/Sites/a", match.toFullPath("/a"));
    assertEquals("/Sites/", match.toFullPath("/"));
    assertThrows(NullPointerException.class, () -> match.toFullPath(null));
  }

  @Test
  void pathMatchKeepsFields() {
    var pathService = mock(IPSPathService.class);
    var match = new PathMatch("/Design/", "/a.css/", "/Design/a.css/", pathService, mock(), mock());
    assertNotNull(match);
    assertSame(pathService, match.pathService);
  }
}
