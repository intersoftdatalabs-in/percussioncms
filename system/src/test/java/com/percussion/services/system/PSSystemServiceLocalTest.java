/*
 * Copyright 1999-2025 Percussion Software, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 *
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
package com.percussion.services.system;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.system.data.PSContentStatusHistory;
import com.percussion.services.system.data.PSUIComponent;
import com.percussion.services.system.data.PSUIComponentProperty;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Hermetic restoration of the archived Batch-3 live-DB test (#9451).
 *
 * <p>The original class resolved {@link IPSSystemService} through {@code
 * PSSystemServiceLocator} against a live CMS database. It now runs against the seeded H2/Spring
 * harness ({@link PSHermeticH2SpringTestSupport}), which provides the transactional {@code
 * sys_systemService} bean and deterministic FastForward fixtures (content 471 status history and
 * UI component {@code cmp_banner}). Assertions are carried over from the archived test with
 * additional coverage of the seeded row values.
 */
public class PSSystemServiceLocalTest extends PSHermeticH2SpringTestSupport {
  /**
   * Test loading content status history. The harness seeds two history rows for content id 471
   * (the fixed content id the original live test assumed).
   */
  @Test
  public void testLoadContentStatusHistory() {
    IPSSystemService svc = bean(IPSSystemService.class);

    List<PSContentStatusHistory> histList = svc.findContentStatusHistory(new PSLegacyGuid(471, 1));
    assertNotNull(histList);
    assertEquals(2, histList.size());
    PSContentStatusHistory first = histList.get(0);
    assertEquals(471, first.getContentId());
    assertEquals("Draft", first.getStateName());
    assertEquals("admin1", first.getActor());
    PSContentStatusHistory second = histList.get(1);
    assertEquals(471, second.getContentId());
    assertEquals("Review", second.getStateName());
  }

  /** Test the read-only UI component objects. The harness seeds {@code cmp_banner}. */
  @Test
  public void testLoadUIComponents() {
    IPSSystemService svc = bean(IPSSystemService.class);

    PSUIComponent c = svc.findComponentByName("cmp_banner");
    assertNotNull(c);
    assertNotNull(c.getProperties());
    assertTrue(c.getProperties().size() > 0);

    boolean found = false;
    for (PSUIComponentProperty prop : c.getProperties()) {
      if (prop.getName().equals("wfrole")) {
        found = true;
        break;
      }
    }

    assertTrue(found);
    assertNull(svc.findComponentByName("cmp_missing"));
  }
}
