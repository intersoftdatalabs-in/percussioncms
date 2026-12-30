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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.webservices.content;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSCoreItem;
import com.percussion.cms.objectstore.PSItemChildEntry;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.content.data.PSAutoTranslation;
import com.percussion.services.content.data.PSItemStatus;
import com.percussion.services.guidmgr.data.PSDesignGuid;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.guid.IPSGuid;
import jakarta.xml.bind.JAXBElement;
import java.util.List;
import javax.xml.namespace.QName;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;

/**
 * Hermetic regression coverage for issue #9594: {@link ContentSOAPImpl} operations whose JAXB
 * request types expose {@code List} getters must convert those lists and reach the content
 * service, instead of failing in {@code PSArrayToListConverter} with "value must be of type
 * array".
 *
 * <p>Unlike {@link ContentSOAPImplGuidConversionTest} (issue #9515), these tests use the real
 * {@code convert(...)} path — only {@code authenticate()} is stubbed — and pass empty request
 * lists so no database-backed element conversion is required; element-wise conversion is covered
 * by {@code PSArrayToListConverterTest}.
 */
@Tag("UnitTest")
class ContentSOAPImplListConversionTest {

  private static ContentSOAPImpl authenticatedImpl() {
    return new ContentSOAPImpl() {
      @Override
      protected String authenticate() {
        return "test-session";
      }
    };
  }

  @Test
  void saveItemsWithEmptyItemListReachesService() throws Exception {
    IPSContentWs service = mock(IPSContentWs.class);
    when(service.saveItems(anyList(), anyBoolean(), anyBoolean()))
        .thenReturn(List.of(new PSGuid(PSTypeEnum.ITEM, 1001L)));

    try (MockedStatic<PSContentWsLocator> locator = mockStatic(PSContentWsLocator.class)) {
      locator.when(PSContentWsLocator::getContentWebservice).thenReturn(service);

      SaveItemsResponse response = authenticatedImpl().saveItems(new SaveItemsRequest());

      assertNotNull(response);
      assertEquals(
          List.of(new PSDesignGuid(PSTypeEnum.ITEM, 1001L).getValue()),
          response.getIds().getId());
      @SuppressWarnings("unchecked")
      ArgumentCaptor<List<PSCoreItem>> itemsCaptor = ArgumentCaptor.forClass(List.class);
      verify(service).saveItems(itemsCaptor.capture(), eq(false), eq(false));
      assertNotNull(itemsCaptor.getValue());
      assertTrue(itemsCaptor.getValue().isEmpty());
    }
  }

  @Test
  void releaseFromEditWithEmptyStatusListReachesService() throws Exception {
    IPSContentWs service = mock(IPSContentWs.class);
    var request = new ReleaseFromEditRequest();
    request.setCheckInOnly(true);

    try (MockedStatic<PSContentWsLocator> locator = mockStatic(PSContentWsLocator.class)) {
      locator.when(PSContentWsLocator::getContentWebservice).thenReturn(service);

      authenticatedImpl().releaseFromEdit(request);

      @SuppressWarnings("unchecked")
      ArgumentCaptor<List<PSItemStatus>> statusCaptor = ArgumentCaptor.forClass(List.class);
      verify(service).releaseFromEdit(statusCaptor.capture(), eq(true));
      assertNotNull(statusCaptor.getValue());
      assertTrue(statusCaptor.getValue().isEmpty());
    }
  }

  @Test
  void saveChildEntriesWithEmptyEntryListReachesService() throws Exception {
    IPSContentWs service = mock(IPSContentWs.class);
    var request = new SaveChildEntriesRequest();
    request.setId(301L);
    request.setName("Slots");

    try (MockedStatic<PSContentWsLocator> locator = mockStatic(PSContentWsLocator.class)) {
      locator.when(PSContentWsLocator::getContentWebservice).thenReturn(service);

      authenticatedImpl().saveChildEntries(request);

      @SuppressWarnings("unchecked")
      ArgumentCaptor<List<PSItemChildEntry>> entriesCaptor = ArgumentCaptor.forClass(List.class);
      verify(service).saveChildEntries(any(IPSGuid.class), eq("Slots"), entriesCaptor.capture());
      assertNotNull(entriesCaptor.getValue());
      assertTrue(entriesCaptor.getValue().isEmpty());
    }
  }

  @Test
  void newTranslationsWithAutoTranslationsReachesService() throws Exception {
    IPSContentWs service = mock(IPSContentWs.class);
    when(service.newTranslations(anyList(), anyList(), anyString(), anyBoolean()))
        .thenReturn(List.of());

    var request = new NewTranslationsRequest();
    request.setType("Translation");
    var autoTranslations = new NewTranslationsRequest.AutoTranslations();
    request.setAutoTranslations(
        new JAXBElement<>(
            new QName("autoTranslations"), NewTranslationsRequest.AutoTranslations.class,
            autoTranslations));

    try (MockedStatic<PSContentWsLocator> locator = mockStatic(PSContentWsLocator.class)) {
      locator.when(PSContentWsLocator::getContentWebservice).thenReturn(service);

      NewTranslationsResponse response = authenticatedImpl().newTranslations(request);

      assertNotNull(response);
      assertTrue(response.getPSItem().isEmpty());
      @SuppressWarnings("unchecked")
      ArgumentCaptor<List<PSAutoTranslation>> translationsCaptor = ArgumentCaptor.forClass(List.class);
      verify(service)
          .newTranslations(anyList(), translationsCaptor.capture(), eq("Translation"), eq(false));
      assertNotNull(translationsCaptor.getValue());
      assertTrue(translationsCaptor.getValue().isEmpty());
    }
  }
}
