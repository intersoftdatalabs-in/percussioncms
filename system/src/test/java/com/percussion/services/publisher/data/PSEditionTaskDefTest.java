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

package com.percussion.services.publisher.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.guidmgr.impl.PSGuidManager;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

import static org.mockito.Mockito.mockStatic;

/** Unit test for the {@link PSEditionTaskDef} object. */
public class PSEditionTaskDefTest {

  // PSEditionTaskDef derives GUIDs via PSGuidUtils -> PSGuidManagerLocator (Spring bean).
  // GUID construction itself is pure (PSGuidManager.makeGuid delegates to the PSGuid constructor),
  // so stub the locator with a real PSGuidManager to keep the XML round-trip test hermetic (#9324).
  private static MockedStatic<PSGuidManagerLocator> guidLocatorMock;

  @BeforeAll
  static void mockGuidManagerLocator() {
    guidLocatorMock = mockStatic(PSGuidManagerLocator.class);
    guidLocatorMock.when(PSGuidManagerLocator::getGuidMgr).thenReturn(new PSGuidManager());
  }

  @AfterAll
  static void closeGuidManagerLocatorMock() {
    guidLocatorMock.close();
  }

  /**
   * Test equals and hashcode
   *
   * @throws Exception if the test fails.
   */
  @Test
  public void testEquals() throws Exception {
    // testing with PSEditionTaskDef(IPSGuid, IPSGuid), no parameters
    PSEditionTaskDef task1 = new PSEditionTaskDef(new PSGuid("0-115-101"), new PSGuid("0-110-301"));
    PSEditionTaskDef task2 = new PSEditionTaskDef(new PSGuid("0-115-101"), new PSGuid("0-110-301"));
    assertEquals(task1, task2);
    assertEquals(task1.hashCode(), task2.hashCode());

    PSEditionTaskDef task3 = new PSEditionTaskDef(new PSGuid("0-115-102"), new PSGuid("0-110-301"));
    assertTrue(!task1.equals(task3));

    // testing with extension name
    task1.setExtensionName("Java/global/percussion/system/sys_editionCommandTask");
    task2.setExtensionName("Java/global/percussion/system/sys_editionCommandTask");
    assertEquals(task1, task2);
    assertEquals(task1.hashCode(), task2.hashCode());

    // testing with one parameter
    task1.setParam("name", "value");
    task2.setParam("name", "value");
    assertEquals(task1, task2);
    assertEquals(task1.hashCode(), task2.hashCode());

    // testing with multiple parameters
    task1.setParam("name2", "value2");
    task2.setParam("name2", "value2");
    assertEquals(task1, task2);
    assertEquals(task1.hashCode(), task2.hashCode());

    task2.setParam("name2", "value3");
    assertTrue(!task1.equals(task2));
  }

  /**
   * Test the xml serialization
   *
   * @throws Exception if there are any errors.
   */
  @Test
  public void testXml() throws Exception {
    // testing with no parameters
    PSEditionTaskDef task1 = new PSEditionTaskDef(new PSGuid("0-115-101"), new PSGuid("0-110-301"));
    task1.setContinueOnFailure(false);
    task1.setExtensionName("Java/global/percussion/system/sys_editionCommandTask");
    task1.setSequence(1);
    task1.setVersion(Integer.valueOf(0));

    String str = task1.toXML();
    PSEditionTaskDef task2 = new PSEditionTaskDef(new PSGuid("0-115-101"), new PSGuid("0-110-301"));
    assertTrue(!task1.equals(task2));
    task2.fromXML(str);
    assertTrue(task1.equals(task2));

    // testing with multiple parameters
    task1.setParam("command", "echo Hello");
    task1.setParam("command2", "echo GoodBye");
    task2 = new PSEditionTaskDef(new PSGuid("0-115-101"), new PSGuid("0-110-301"));
    assertTrue(!task1.equals(task2));
    str = task1.toXML();
    task2.fromXML(str);
    assertTrue(task1.equals(task2));
  }
}
