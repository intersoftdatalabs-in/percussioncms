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
package com.percussion.queue.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.sitemanage.data.PSSite;
import com.percussion.sitemanage.importer.PSLink;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9281): restored hermetic coverage for {@link PSSiteQueue} (previously a disabled
 * placeholder). Exercises the Spring-free constructor, link cache, catalog/import queue ordering
 * and max-import cap, and request-info guards.
 */
class PSSiteQueueTest {

  private PSSiteQueue queue(int maxImportCount) {
    var site = new PSSite();
    site.setName("Site1");
    var queue = new PSSiteQueue(site, "agent");
    queue.setMaxImportCount(maxImportCount);
    return queue;
  }

  @Test
  void constructor_rejectsNullSiteAndInvalidUserAgent() {
    assertThrows(NullPointerException.class, () -> new PSSiteQueue(null, "agent"));
    assertThrows(NullPointerException.class, () -> new PSSiteQueue(new PSSite(), null));
    assertThrows(IllegalArgumentException.class, () -> new PSSiteQueue(new PSSite(), ""));
  }

  @Test
  void settersAndGetters_roundTripSiteUserAgentAndMaxCount() {
    var queue = queue(-1);
    var replacement = new PSSite();
    replacement.setName("Site2");

    queue.setSite(replacement);
    queue.setUserAgent("other-agent");
    queue.setMaxImportCount(5);

    assertSame(replacement, queue.getSite());
    assertEquals("other-agent", queue.getUserAgent());
    assertEquals(5, queue.getMaxImportCount());
  }

  @Test
  void setUserAgent_rejectsNullAndEmpty() {
    var queue = queue(0);

    assertThrows(NullPointerException.class, () -> queue.setUserAgent(null));
    assertThrows(IllegalArgumentException.class, () -> queue.setUserAgent(""));
  }

  @Test
  void processedLinkCache_normalizesCaseAndReturnsStoredLink() {
    var queue = queue(0);
    var link = new PSLink();
    link.setPageName("page.html");

    queue.setProcessedLink("HTTP://Example.com/Page.html", link);

    assertTrue(queue.hasLinkBeenProcessed("http://example.com/page.html"));
    assertSame(link, queue.getProcessedLink("http://EXAMPLE.com/PAGE.html"));
    assertEquals(1, queue.sizeProcessedLinkCache());

    queue.clearProcessedLinkCache();

    assertFalse(queue.hasLinkBeenProcessed("http://example.com/page.html"));
    assertEquals(0, queue.sizeProcessedLinkCache());
  }

  @Test
  void catalogedIds_areSortedDedupedAndDequeuedInOrder() {
    var queue = queue(-1);

    queue.addCatalogedIds(List.of(3, 1, 2));
    queue.addCatalogedIds(List.of(2, 4));

    assertEquals(List.of(1, 2, 3, 4), queue.getCatalogedIds());
    assertEquals(1, queue.getNextId());
    assertEquals(List.of(1), queue.getImportingIds());
    assertEquals(List.of(2, 3, 4), queue.getCatalogedIds());
    assertEquals(2, queue.getNextId());
    assertEquals(3, queue.getNextId());
    assertEquals(List.of(4), queue.getCatalogedIds());
  }

  @Test
  void importedAndImportingIds_trackProgressAndRemoval() {
    var queue = queue(-1);
    queue.addCatalogedIds(List.of(10, 20));
    assertEquals(10, queue.getNextId());

    queue.addImportedId(10);
    queue.addImportedIds(List.of(30, 40));
    queue.removeImportedId(30);

    assertEquals(List.of(10, 40), queue.getImportedIds());
    assertTrue(queue.getImportingIds().isEmpty());
  }

  @Test
  void maxImportCount_limitsNextIdAndContainsPagesForImport() {
    var queue = queue(1);
    queue.addCatalogedIds(List.of(1, 2));

    assertTrue(queue.containsPagesForImport());
    assertEquals(1, queue.getNextId());
    assertFalse(queue.containsPagesForImport());
    assertNull(queue.getNextId());

    queue.setMaxImportCount(-1);
    assertTrue(queue.containsPagesForImport());
    assertEquals(2, queue.getNextId());
  }

  @Test
  void containsPagesForImport_requiresSiteAndCatalogedPages() {
    var queue = queue(0);
    assertFalse(queue.containsPagesForImport());

    queue.addCatalogedIds(List.of(1));
    queue.setMaxImportCount(5);
    assertTrue(queue.containsPagesForImport());

    queue.setSite(null);
    assertFalse(queue.containsPagesForImport());
  }

  @Test
  void requestInfoMap_isGuardedBeforeSet() {
    var queue = queue(0);

    assertThrows(IllegalStateException.class, queue::getRequestInfoMap);
  }
}
