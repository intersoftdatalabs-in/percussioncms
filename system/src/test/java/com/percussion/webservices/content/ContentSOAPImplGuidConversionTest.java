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
package com.percussion.webservices.content;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSDesignGuid;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.guid.IPSGuid;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Hermetic coverage for the restored complete-GUID SOAP response conversion in {@link
 * ContentSOAPImpl#saveItems(SaveItemsRequest)} (issue #9515). A host-0 item GUID must be emitted
 * with its embedded type preserved, not as a stripped UUID-only long.
 */
@Tag("UnitTest")
class ContentSOAPImplGuidConversionTest {

  private static ContentSOAPImpl authenticatedImpl() {
    return new ContentSOAPImpl() {
      @Override
      protected String authenticate() {
        return "test-session";
      }

      @Override
      @SuppressWarnings("unchecked")
      protected <T> T convert(Class<T> type, Object source) {
        if (type == List.class && source instanceof List<?>) {
          // Isolate the GUID response conversion under test from the unrelated
          // JAXB request list conversion path.
          return (T) source;
        }
        return super.convert(type, source);
      }
    };
  }

  @Test
  void saveItemsResponseReturnsCompleteGuidValues() throws Exception {
    IPSGuid hostZeroItem = new PSGuid(PSTypeEnum.ITEM, 1001L);
    IPSGuid designItem = new PSDesignGuid(PSTypeEnum.ITEM, 1002L);
    long expectedDesignValue = new PSDesignGuid(designItem).getValue();
    long expectedHostZeroValue = new PSDesignGuid(PSTypeEnum.ITEM, 1001L).getValue();
    assertEquals(1001L, hostZeroItem.longValue());
    assertNotEquals(hostZeroItem.longValue(), expectedHostZeroValue);

    IPSContentWs service = mock(IPSContentWs.class);
    when(service.saveItems(anyList(), anyBoolean(), anyBoolean()))
        .thenReturn(List.of(hostZeroItem, designItem));

    try (MockedStatic<PSContentWsLocator> locator = mockStatic(PSContentWsLocator.class)) {
      locator.when(PSContentWsLocator::getContentWebservice).thenReturn(service);

      SaveItemsResponse response = authenticatedImpl().saveItems(new SaveItemsRequest());

      assertEquals(
          List.of(expectedHostZeroValue, expectedDesignValue), response.getIds().getId());
      assertNotEquals(hostZeroItem.longValue(), response.getIds().getId().get(0));
    }
  }
}
