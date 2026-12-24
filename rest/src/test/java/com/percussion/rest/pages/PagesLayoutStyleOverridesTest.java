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

package com.percussion.rest.pages;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.errors.BackendException;
import com.percussion.rest.errors.LocationMismatchException;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.UriBuilder;
import jakarta.ws.rs.core.UriInfo;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class PagesLayoutStyleOverridesTest {

  @Mock private IPageAdaptor adaptor;

  @Mock private UriInfo uriInfo;

  @InjectMocks private PagesResource resource;

  @BeforeEach
  void setUp() {
    lenient()
        .when(uriInfo.getBaseUri())
        .thenReturn(UriBuilder.fromUri("http://localhost/rest").build());
  }

  @Test
  void getPageLayoutStyleOverrides_delegatesToAdaptor() throws Exception {
    PageLayoutStyleOverrides expected = new PageLayoutStyleOverrides();
    expected.setId("42");
    expected.setHead("<style>.a{}</style>");
    expected.setBody(List.of(new Region()));
    when(adaptor.getPageLayoutStyleOverrides(any(), eq("42"))).thenReturn(expected);

    PageLayoutStyleOverrides result = resource.getPageLayoutStyleOverrides("42");

    assertSame(expected, result);
    verify(adaptor).getPageLayoutStyleOverrides(uriInfo.getBaseUri(), "42");
  }

  @Test
  void getPageLayoutStyleOverrides_wrapsBackendException() throws Exception {
    when(adaptor.getPageLayoutStyleOverrides(any(), eq("42")))
        .thenThrow(new BackendException("backend down", new Exception("cause")));

    assertThrows(
        WebApplicationException.class, () -> resource.getPageLayoutStyleOverrides("42"));
  }

  @Test
  void updatePageLayoutStyleOverrides_delegatesToAdaptor() throws Exception {
    PageLayoutStyleOverrides request = new PageLayoutStyleOverrides();
    request.setId("42");
    request.setHead("<style>.a{}</style>");
    PageLayoutStyleOverrides saved = new PageLayoutStyleOverrides();
    saved.setId("42");
    saved.setHead("<style>.a{}</style>");
    when(adaptor.updatePageLayoutStyleOverrides(any(), eq("42"), eq(request))).thenReturn(saved);

    PageLayoutStyleOverrides result = resource.updatePageLayoutStyleOverrides("42", request);

    assertSame(saved, result);
    verify(adaptor).updatePageLayoutStyleOverrides(uriInfo.getBaseUri(), "42", request);
  }

  @Test
  void updatePageLayoutStyleOverrides_allowsBodyWithoutId() throws Exception {
    PageLayoutStyleOverrides request = new PageLayoutStyleOverrides();
    request.setHead("<style>.a{}</style>");
    when(adaptor.updatePageLayoutStyleOverrides(any(), eq("42"), eq(request))).thenReturn(request);

    assertSame(request, resource.updatePageLayoutStyleOverrides("42", request));
  }

  @Test
  void updatePageLayoutStyleOverrides_rejectsNullPayload() throws Exception {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updatePageLayoutStyleOverrides("42", null));

    assertEquals(400, ex.getResponse().getStatus());
    verify(adaptor, never()).updatePageLayoutStyleOverrides(any(), any(), any());
  }

  @Test
  void updatePageLayoutStyleOverrides_rejectsEmptyPayload() throws Exception {
    PageLayoutStyleOverrides empty = new PageLayoutStyleOverrides();

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updatePageLayoutStyleOverrides("42", empty));

    assertEquals(400, ex.getResponse().getStatus());
    verify(adaptor, never()).updatePageLayoutStyleOverrides(any(), any(), any());
  }

  @Test
  void updatePageLayoutStyleOverrides_rejectsMismatchedBodyId() throws Exception {
    PageLayoutStyleOverrides request = new PageLayoutStyleOverrides();
    request.setId("99");
    request.setHead("<style>.a{}</style>");

    LocationMismatchException ex =
        assertThrows(
            LocationMismatchException.class,
            () -> resource.updatePageLayoutStyleOverrides("42", request));

    assertEquals(409, ex.getStatus().getStatusCode());
    verify(adaptor, never()).updatePageLayoutStyleOverrides(any(), any(), any());
  }

  @Test
  void updatePageLayoutStyleOverrides_wrapsBackendException() throws Exception {
    PageLayoutStyleOverrides request = new PageLayoutStyleOverrides();
    request.setHead("<style>.a{}</style>");
    when(adaptor.updatePageLayoutStyleOverrides(any(), eq("42"), eq(request)))
        .thenThrow(new BackendException("save failed", new Exception("cause")));

    assertThrows(
        WebApplicationException.class,
        () -> resource.updatePageLayoutStyleOverrides("42", request));
  }
}
