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

import com.percussion.webservices.PSErrorsException;
import com.percussion.webservices.system.IPSSystemDesignWs;
import com.percussion.webservices.system.PSSystemWsLocator;
import java.util.ArrayList;
import java.util.List;
import org.apache.commons.lang3.StringUtils;
import org.junit.jupiter.api.Test;

/** Unit tests for the {@link PSSharedProperty} class. */
public class PSSharedPropertyTest {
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

  // testCRUD (live system-service DB CRUD) was archived verbatim to
  // system/src/test/legacy-batch3-9324/com/percussion/services/system/data/PSSharedPropertyTest.java
  // in #9324; live-DB integration coverage is tracked by #9451. The pure
  // contract checks above remain hermetic and run in the standalone build.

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
