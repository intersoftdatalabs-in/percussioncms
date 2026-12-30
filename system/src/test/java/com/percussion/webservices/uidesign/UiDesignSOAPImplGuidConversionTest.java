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
package com.percussion.webservices.uidesign;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSDesignGuid;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.faults.PSContractViolationFault;
import com.percussion.webservices.ui.IPSUiDesignWs;
import com.percussion.webservices.ui.PSUiWsLocator;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;

/**
 * Hermetic coverage for the restored design-GUID conversions in {@link UiDesignSOAPImpl}
 * (issue #9515): {@code getChildren} and {@code pathsToIds} must emit complete GUID values, and
 * {@code idsToPaths} must parse complete design GUID values preserving the embedded type.
 */
@Tag("UnitTest")
class UiDesignSOAPImplGuidConversionTest {

  private static final PSDesignGuid WORDS =
      new PSDesignGuid(PSTypeEnum.HIERARCHY_NODE, 1001L);
  private static final PSDesignGuid NOUNS =
      new PSDesignGuid(PSTypeEnum.HIERARCHY_NODE, 1002L);
  private static final PSDesignGuid VERBS =
      new PSDesignGuid(PSTypeEnum.HIERARCHY_NODE, 1003L);

  private static UiDesignSOAPImpl authenticatedImpl() {
    return new UiDesignSOAPImpl() {
      @Override
      protected String authenticate() {
        return "test-session";
      }
    };
  }

  @Test
  void getChildrenReturnsCompleteHierarchyNodeGuidValues() throws Exception {
    IPSUiDesignWs service = mock(IPSUiDesignWs.class);
    when(service.getChildren(any())).thenReturn(List.of(WORDS, NOUNS));
    GetChildrenRequest request = new GetChildrenRequest();
    request.setId(VERBS.getValue());

    try (MockedStatic<PSUiWsLocator> locator = mockStatic(PSUiWsLocator.class)) {
      locator.when(PSUiWsLocator::getUiDesignWebservice).thenReturn(service);

      long[] children = authenticatedImpl().getChildren(request);

      assertArrayEquals(new long[] {WORDS.getValue(), NOUNS.getValue()}, children);
      assertNotEquals(WORDS.longValue(), children[0]);
      verify(service).getChildren(new PSDesignGuid(VERBS.getValue()));
    }
  }

  @Test
  void idsToPathsParsesCompleteDesignGuidsPreservingEmbeddedType() throws Exception {
    IPSUiDesignWs service = mock(IPSUiDesignWs.class);
    when(service.idsToPaths(anyList())).thenReturn(List.of("/Words/Nouns"));

    try (MockedStatic<PSUiWsLocator> locator = mockStatic(PSUiWsLocator.class)) {
      locator.when(PSUiWsLocator::getUiDesignWebservice).thenReturn(service);

      String[] paths =
          authenticatedImpl().idsToPaths(new long[] {WORDS.getValue(), NOUNS.getValue()});

      assertArrayEquals(new String[] {"/Words/Nouns"}, paths);
      ArgumentCaptor<List<IPSGuid>> captor = ArgumentCaptor.forClass(List.class);
      verify(service).idsToPaths(captor.capture());
      List<IPSGuid> supplied = captor.getValue();
      assertEquals(2, supplied.size());
      assertTrue(supplied.stream().allMatch(PSDesignGuid.class::isInstance));
      assertEquals(PSTypeEnum.HIERARCHY_NODE.getOrdinal(), supplied.get(0).getType());
      assertEquals(WORDS.getValue(), new PSDesignGuid(supplied.get(0)).getValue());
      assertEquals(NOUNS.getValue(), new PSDesignGuid(supplied.get(1)).getValue());
    }
  }

  @Test
  void idsToPathsRejectsUuidOnlyIdAsContractViolation() {
    IPSUiDesignWs service = mock(IPSUiDesignWs.class);

    try (MockedStatic<PSUiWsLocator> locator = mockStatic(PSUiWsLocator.class)) {
      locator.when(PSUiWsLocator::getUiDesignWebservice).thenReturn(service);

      assertThrows(
          PSContractViolationFault.class, () -> authenticatedImpl().idsToPaths(new long[] {1001L}));
      verifyNoInteractions(service);
    }
  }

  @Test
  void pathsToIdsReturnsCompleteHierarchyNodeGuidValues() throws Exception {
    IPSUiDesignWs service = mock(IPSUiDesignWs.class);
    when(service.pathsToIds(anyList())).thenReturn(List.of(List.of(WORDS, NOUNS)));

    try (MockedStatic<PSUiWsLocator> locator = mockStatic(PSUiWsLocator.class)) {
      locator.when(PSUiWsLocator::getUiDesignWebservice).thenReturn(service);

      long[][] ids = authenticatedImpl().pathsToIds(new String[] {"/Words/Nouns"});

      assertEquals(1, ids.length);
      assertArrayEquals(new long[] {WORDS.getValue(), NOUNS.getValue()}, ids[0]);
    }
  }
}
