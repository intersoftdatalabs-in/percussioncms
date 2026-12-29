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

import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.guidmgr.impl.PSGuidManager;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

import static org.mockito.Mockito.mockStatic;

/** Unit test for the {@link PSEditionContentList} object. */
public class PSEditionContentListTest {

  // PSEditionContentList derives GUIDs via PSGuidUtils -> PSGuidManagerLocator (Spring bean).
  // GUID construction itself is pure (PSGuidManager.makeGuid delegates to the PSGuid constructor),
  // so stub the locator with a real PSGuidManager to keep this XML round-trip test hermetic (#9324).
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
   * Test the xml serialization
   *
   * @throws Exception if there are any errors.
   */
  @Test
  public void testXml() throws Exception {
    PSEditionContentList ecl1 =
        new PSEditionContentList(
            new PSGuid("0-115-101"), new PSGuid("0-110-301"), new PSGuid("0-105-401"));
    ecl1.setAssemblyContextId(new PSGuid("0-100-501"));
    ecl1.setAuthtype(Integer.valueOf(1));
    ecl1.setDeliveryContextId(new PSGuid("0-100-601"));
    ecl1.setSequence(Integer.valueOf(2));

    String str = ecl1.toXML();
    PSEditionContentList ecl2 =
        new PSEditionContentList(
            new PSGuid("0-115-101"), new PSGuid("0-110-301"), new PSGuid("0-105-401"));
    assertTrue(!ecl1.equals(ecl2));
    ecl2.fromXML(str);

    assertTrue(ecl1.getAssemblyContextId().equals(ecl2.getAssemblyContextId()));
    assertTrue(ecl1.getAuthtype().equals(ecl2.getAuthtype()));
    assertTrue(ecl1.getContentListId().equals(ecl2.getContentListId()));
    assertTrue(ecl1.getDeliveryContextId().equals(ecl2.getDeliveryContextId()));
    PSEditionContentListPK ecl1Pk = ecl1.getEditionContentListPK();
    PSEditionContentListPK ecl2Pk = ecl2.getEditionContentListPK();
    assertTrue(ecl1Pk.getContentlistid() == ecl2Pk.getContentlistid());
    assertTrue(ecl1Pk.getEditionclistid() == ecl2Pk.getEditionclistid());
    assertTrue(ecl1Pk.getEditionid() == ecl2Pk.getEditionid());
    assertTrue(ecl1.getEditionId().equals(ecl2.getEditionId()));
    assertTrue(ecl1.getGUID().equals(ecl2.getGUID()));
    assertTrue(ecl1.getSequence().equals(ecl2.getSequence()));
  }
}
