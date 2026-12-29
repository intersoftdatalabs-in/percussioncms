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
package com.percussion.services.system.data;

import static org.junit.jupiter.api.Assertions.*;

import com.percussion.services.system.IPSSystemService;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import com.percussion.webservices.PSErrorsException;
import com.percussion.webservices.system.IPSSystemDesignWs;
import com.percussion.webservices.system.PSSystemWsLocator;
import java.util.ArrayList;
import java.util.List;
import org.apache.commons.lang3.StringUtils;
import org.junit.jupiter.api.Test;

/** Unit tests for the {@link PSSharedProperty} class. */
public class PSSharedPropertyTest extends PSHermeticH2SpringTestSupport {
  /** Test all object contracts. */
  @Test
  public void testContracts() {
    PSSharedProperty property = new PSSharedProperty();

    String name = "name";
    String value = "value";

    try {
      property = new PSSharedProperty(null, value);
      fail("Should have thrown exception");
    } catch (IllegalArgumentException e) {
      // expected exception
      assertTrue(true);
    }

    try {
      property = new PSSharedProperty(" ", value);
      fail("Should have thrown exception");
    } catch (IllegalArgumentException e) {
      // expected exception
      assertTrue(true);
    }

    property = new PSSharedProperty(name, null);

    property = new PSSharedProperty(name, " ");

    property = new PSSharedProperty(name, value);

    try {
      property.setVersion(-1);
      fail("Should have thrown exception");
    } catch (IllegalArgumentException e) {
      // expected exception
      assertTrue(true);
    }

    property.setVersion(0);

    try {
      property.setVersion(1);
      fail("Should have thrown exception");
    } catch (IllegalStateException e) {
      // expected exception
      assertTrue(true);
    }
  }

  /**
   * Test all CRUD services.
   *
   * <p>Pilot restoration of the archived Batch-3 live-DB test (#9507 / #9451): runs against the
   * hermetic H2/Spring harness instead of a live CMS database. The archived copy under {@code
   * system/src/test/legacy-batch3-9324/} was removed for this pilot only.
   */
  @Test
  public void testCRUD() throws Exception {
    IPSSystemService service = bean(IPSSystemService.class);

    // find all properties (blank name returns every seeded and created row)
    List<PSSharedProperty> properties = service.findSharedPropertiesByName(null);
    int count = properties.size();

    // create and save property
    PSSharedProperty property = new PSSharedProperty("name", "value");
    service.saveSharedProperty(property);

    // find properties
    properties = service.findSharedPropertiesByName(null);
    assertNotNull(properties);
    assertEquals(count + 1, properties.size());

    // save the property
    property.setValue("new value");
    service.saveSharedProperty(property);
    // JPA merge leaves the detached caller copy's @Version stale; assert the persisted row.
    PSSharedProperty reloaded = service.loadSharedProperty(property.getGUID());
    assertEquals(property.getGUID(), reloaded.getGUID());
    assertEquals(property.getName(), reloaded.getName());
    assertEquals("new value", reloaded.getValue());

    // delete the property
    service.deleteSharedProperty(property.getGUID());
    properties = service.findSharedPropertiesByName(null);
    assertNotNull(properties);
    assertEquals(count, properties.size());
  }

  /**
   * Exact-name lookup treats the supplied name as a literal on every dialect (#9528 Erlang
   * BLOCK): SQL {@code LIKE} wildcards ({@code %}, {@code _}) and the T-SQL character class in a
   * bracketed name ({@code a[b]}) must not change which row resolves. H2 does not reproduce
   * T-SQL bracket semantics, so this pins the equality logic itself; the SQL Server regression
   * came from routing literal names through {@code LIKE} instead of {@code equal}.
   */
  @Test
  public void testExactNameLookupTreatsNameLiterally() {
    IPSSystemService service = bean(IPSSystemService.class);

    PSSharedProperty bracketed = new PSSharedProperty("a[b]", "brackets");
    PSSharedProperty plainSibling = new PSSharedProperty("ab", "plain");
    PSSharedProperty underscore = new PSSharedProperty("a_b", "underscore");
    PSSharedProperty wildcardSibling = new PSSharedProperty("axb", "wildcard-sibling");
    PSSharedProperty percent = new PSSharedProperty("a%b", "percent");
    List<PSSharedProperty> created =
        new ArrayList<>(List.of(bracketed, plainSibling, underscore, wildcardSibling, percent));

    try {
      for (PSSharedProperty property : created) {
        service.saveSharedProperty(property);
      }

      // "[b]" is a T-SQL LIKE character class: LIKE would match "ab", never the literal row.
      PSSharedProperty resolvedBracketed = service.findSharedPropertyByExactName("a[b]");
      assertNotNull(resolvedBracketed);
      assertEquals(bracketed.getGUID(), resolvedBracketed.getGUID());
      assertEquals("a[b]", resolvedBracketed.getName());

      // "_" is a single-character LIKE wildcard: it must resolve only the literal row.
      PSSharedProperty resolvedUnderscore = service.findSharedPropertyByExactName("a_b");
      assertNotNull(resolvedUnderscore);
      assertEquals(underscore.getGUID(), resolvedUnderscore.getGUID());

      // "%" is a multi-character LIKE wildcard: it must resolve only the literal row.
      PSSharedProperty resolvedPercent = service.findSharedPropertyByExactName("a%b");
      assertNotNull(resolvedPercent);
      assertEquals(percent.getGUID(), resolvedPercent.getGUID());

      assertNull(service.findSharedPropertyByExactName("a[c]"));
      assertNull(service.findSharedPropertyByExactName(null));
      assertNull(service.findSharedPropertyByExactName(""));
      assertNull(service.findSharedPropertyByExactName("no.such.property"));
    } finally {
      for (PSSharedProperty property : created) {
        if (property.getGUID() != null) {
          service.deleteSharedProperty(property.getGUID());
        }
      }
    }
  }

  /**
   * Create a new shared property for the supplied parameters and save it to the repository.
   *
   * @param name the property name, not <code>null</code> or empty.
   * @param value the property value, may be <code>null</code> or empty.
   * @param session the session used to create the property, not <code>null</code> or empty.
   * @param user the user used to create the property, not <code>null</code> or empty.
   * @return the new shared property, saved in the repository, never <code>null</code>.
   * @throws PSErrorsException if the property could not be created.
   */
  public static PSSharedProperty createProperty(
      String name, String value, String session, String user) throws PSErrorsException {
    if (StringUtils.isBlank(name))
      throw new IllegalArgumentException("name cannot be null or empty");

    if (StringUtils.isBlank(session))
      throw new IllegalArgumentException("session cannot be null or empty");

    if (StringUtils.isBlank(user))
      throw new IllegalArgumentException("user cannot be null or empty");

    IPSSystemDesignWs service = PSSystemWsLocator.getSystemDesignWebservice();

    List<PSSharedProperty> properties = new ArrayList<PSSharedProperty>();
    properties.add(new PSSharedProperty(name, value));
    service.saveSharedProperties(properties, true, session, user);

    return properties.get(0);
  }
}
