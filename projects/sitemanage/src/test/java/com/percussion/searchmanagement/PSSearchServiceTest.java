/*
 * Copyright 1999-2023 Percussion Software, Inc.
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
package com.percussion.searchmanagement;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.itemmanagement.service.IPSItemService;
import com.percussion.searchmanagement.data.PSSearchCriteria;
import com.percussion.searchmanagement.error.PSSearchServiceException;
import com.percussion.searchmanagement.service.IPSSearchService;
import com.percussion.searchmanagement.service.impl.PSSearchRestService;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.useritems.data.PSUserItem;
import com.percussion.share.data.PSPagedItemList;
import com.percussion.share.data.PSPagedItemPropertiesList;
import com.percussion.share.service.exception.PSParametersValidationException;
import com.percussion.webservices.PSWebserviceUtils;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.apache.lucene.queryparser.classic.ParseException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Adjudication (#9326): replaced the disabled live-CMS REST integration test with hermetic
 * behavioral coverage of the production {@link PSSearchRestService} search endpoints (empty
 * criteria short-circuit, backend delegation, MyPages user-item scoping, Lucene parse-error
 * mapping and NUL-query 400 refusal).
 */
class PSSearchServiceTest {

  private IPSSearchService searchService;
  private IPSItemService itemService;
  private IPSSystemService systemService;
  private PSSearchRestService restService;

  @BeforeEach
  void setUp() throws Exception {
    searchService = mock(IPSSearchService.class);
    itemService = mock(IPSItemService.class);
    systemService = mock(IPSSystemService.class);
    restService = new PSSearchRestService(searchService, itemService, systemService);
  }

  @Test
  void searchEmptyCriteriaShortCircuitsWithoutBackendCall() throws Exception {
    var criteria = new PSSearchCriteria();
    when(searchService.validateSearchCriteria(criteria)).thenReturn(new PSSearchCriteria());

    PSPagedItemList result = restService.search(criteria);

    assertNotNull(result);
    assertNotNull(result.getChildrenInPage());
    assertTrue(result.getChildrenInPage().isEmpty());
    verify(searchService, never()).search(any(PSSearchCriteria.class));
  }

  @Test
  void searchDelegatesValidatedCriteriaToBackend() throws Exception {
    var criteria = new PSSearchCriteria();
    criteria.setQuery("hello");
    var validated = new PSSearchCriteria();
    validated.setQuery("hello");
    when(searchService.validateSearchCriteria(criteria)).thenReturn(validated);
    PSPagedItemList expected = new PSPagedItemList();
    when(searchService.search(validated)).thenReturn(expected);

    assertSame(expected, restService.search(criteria));
    verify(searchService).search(validated);
  }

  @Test
  void searchForMyPagesScopesSearchToCurrentUserItems() throws Exception {
    var criteria = new PSSearchCriteria();
    criteria.setQuery("hello");
    criteria.setSearchType("MyPages");
    var validated = new PSSearchCriteria();
    validated.setQuery("hello");
    validated.setSearchType("MyPages");
    when(searchService.validateSearchCriteria(criteria)).thenReturn(validated);

    var itemOne = new PSUserItem();
    itemOne.setItemId(11);
    var itemTwo = new PSUserItem();
    itemTwo.setItemId(22);
    var expected = new PSPagedItemList();
    try (MockedStatic<PSWebserviceUtils> webservice = mockStatic(PSWebserviceUtils.class)) {
      webservice.when(PSWebserviceUtils::getUserName).thenReturn("alex");
      when(itemService.getUserItems("alex")).thenReturn(List.of(itemOne, itemTwo));
      when(searchService.search(validated, List.of(11, 22))).thenReturn(expected);

      assertSame(expected, restService.search(criteria));

      verify(searchService).search(validated, List.of(11, 22));
    }
  }

  @Test
  void searchTranslatesLuceneParseExceptionCauseToParametersValidation() throws Exception {
    var criteria = new PSSearchCriteria();
    criteria.setQuery("(*bad");
    var validated = new PSSearchCriteria();
    validated.setQuery("(*bad");
    when(searchService.validateSearchCriteria(criteria)).thenReturn(validated);
    when(searchService.search(validated))
        .thenThrow(new PSSearchServiceException("invalid query", new ParseException("bad query")));

    WebApplicationException exception =
        assertThrows(WebApplicationException.class, () -> restService.search(criteria));

    assertInstanceOf(PSParametersValidationException.class, exception.getCause());
  }

  @Test
  void searchPropagatesNonParseServiceException() throws Exception {
    var criteria = new PSSearchCriteria();
    criteria.setQuery("hello");
    var validated = new PSSearchCriteria();
    validated.setQuery("hello");
    when(searchService.validateSearchCriteria(criteria)).thenReturn(validated);
    when(searchService.search(validated)).thenThrow(new PSSearchServiceException("backend down"));

    PSSearchServiceException exception =
        assertThrows(PSSearchServiceException.class, () -> restService.search(criteria));

    assertEquals("backend down", exception.getMessage());
  }

  @Test
  void searchRefusesNulQueryWithBadRequest() throws Exception {
    var criteria = new PSSearchCriteria();
    criteria.setQuery("abc\0def");

    WebApplicationException exception =
        assertThrows(WebApplicationException.class, () -> restService.search(criteria));

    assertEquals(400, exception.getResponse().getStatus());
  }

  @Test
  void extendedSearchDelegatesValidatedCriteriaToBackend() throws Exception {
    var criteria = new PSSearchCriteria();
    criteria.setQuery("hello");
    var validated = new PSSearchCriteria();
    validated.setQuery("hello");
    when(searchService.validateSearchCriteria(criteria)).thenReturn(validated);
    var expected = new PSPagedItemPropertiesList();
    when(searchService.getExtendedSearchResults(validated)).thenReturn(expected);

    assertSame(expected, restService.extendedSearch(criteria));
    verify(searchService).getExtendedSearchResults(validated);
    verify(searchService, never()).search(any(PSSearchCriteria.class), anyList());
  }
}
