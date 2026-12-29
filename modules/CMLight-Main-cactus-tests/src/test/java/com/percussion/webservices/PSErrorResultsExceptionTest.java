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
package com.percussion.webservices;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.services.assembly.data.PSTemplateSlot;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.guid.IPSGuid;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Unit tests for the {@link PSErrorResultsException} class.
 *
 * <p>Adjudicated under #9372 (parent #4530, batch 3). The original test resolved GUIDs through
 * {@code PSGuidManagerLocator.getGuidMgr()}, whose single {@code PSGuidManager} bean talks to a
 * live Hibernate session. The restored test stubs the locator with a mocked manager returning
 * fixed slot GUIDs, keeping the original contract assertions unchanged.
 */
public class PSErrorResultsExceptionTest {
  /** Test all contracts. */
  @Test
  public void testContracts() throws Exception {
    IPSGuidManager manager = mock(IPSGuidManager.class);
    when(manager.createGuid(any(PSTypeEnum.class)))
        .thenReturn(
            new PSGuid(PSTypeEnum.SLOT, 1),
            new PSGuid(PSTypeEnum.SLOT, 2),
            new PSGuid(PSTypeEnum.SLOT, 3));

    IPSGuid guid_1;
    IPSGuid guid_2;
    IPSGuid guid_3;
    try (MockedStatic<PSGuidManagerLocator> guidLocator = mockStatic(PSGuidManagerLocator.class)) {
      guidLocator.when(PSGuidManagerLocator::getGuidMgr).thenReturn(manager);
      guid_1 = PSGuidManagerLocator.getGuidMgr().createGuid(PSTypeEnum.SLOT);
      guid_2 = PSGuidManagerLocator.getGuidMgr().createGuid(PSTypeEnum.SLOT);
      guid_3 = PSGuidManagerLocator.getGuidMgr().createGuid(PSTypeEnum.SLOT);
    }

    PSTemplateSlot result_1 = new PSTemplateSlot();
    result_1.setName("slot");
    PSErrorException error_1 = new PSErrorException(1, "message", "stack");
    PSLockErrorException error_2 = new PSLockErrorException(2, "message", "stack");
    error_2.setLocker("locker");
    error_2.setRemainingTime(10000);

    PSErrorResultsException exception = new PSErrorResultsException();
    assertTrue(exception.getIds() != null && exception.getIds().isEmpty());
    assertTrue(exception.getResults() != null && exception.getResults().isEmpty());
    assertTrue(exception.getErrors() != null && exception.getErrors().isEmpty());

    assertThrows(IllegalArgumentException.class, () -> exception.addError(null, error_1));
    assertThrows(IllegalArgumentException.class, () -> exception.addError(guid_1, null));
    assertThrows(IllegalArgumentException.class, () -> exception.addResult(null, result_1));
    assertThrows(IllegalArgumentException.class, () -> exception.addResult(guid_1, null));
    assertThrows(IllegalArgumentException.class, () -> exception.removeResult(null));
    // Removing a result that is not present is a documented no-op.
    exception.removeResult(guid_1);
    assertTrue(exception.getResults().isEmpty());

    exception.addError(guid_1, error_1);
    exception.addError(guid_2, error_2);
    exception.addResult(guid_3, result_1);
    assertTrue(exception.getIds() != null && exception.getIds().size() == 3);
    assertTrue(exception.getResults() != null && exception.getResults().size() == 1);
    assertTrue(exception.getErrors() != null && exception.getErrors().size() == 2);

    PSErrorResultsException exception2 = new PSErrorResultsException();
    exception2.addError(guid_1, error_1);
    exception2.addError(guid_2, error_2);
    exception2.addResult(guid_3, result_1);

    assertTrue(exception.equals(exception2));

    exception2.removeResult(guid_3);
    exception2.removeResult(guid_2);

    assertFalse(exception.equals(exception2));
  }
}
