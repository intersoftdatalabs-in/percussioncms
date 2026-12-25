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
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.UriBuilder;
import jakarta.ws.rs.core.UriInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Spec 998 Phase 4 / #8969 (T018, gaps G1/G2/G6): resource-level contract for promoting a page
 * widget local asset to shared, detaching a shared asset to local, and reading widget asset
 * usage/impact.
 */
@ExtendWith(MockitoExtension.class)
class PagesWidgetAssetsTest {

  private static final String PAGE_ID = "42";
  private static final String WIDGET_ID = "100";

  @Mock private IPageAdaptor adaptor;

  @Mock private UriInfo uriInfo;

  @InjectMocks private PagesResource resource;

  @BeforeEach
  void setUp() {
    lenient()
        .when(uriInfo.getBaseUri())
        .thenReturn(UriBuilder.fromUri("http://localhost/rest").build());
  }

  private WidgetAssetPromoteRequest validPromoteRequest() {
    WidgetAssetPromoteRequest request = new WidgetAssetPromoteRequest();
    request.setWidgetType("heroDef");
    request.setName("shared-hero");
    request.setFolderPath("Assets/SiteA/shared");
    return request;
  }

  @Test
  void promotePageWidgetAsset_delegatesToAdaptor() throws Exception {
    WidgetAssetPromoteRequest request = validPromoteRequest();
    WidgetAssetScopeChange expected = new WidgetAssetScopeChange();
    expected.setAssetId("1-101-99");
    expected.setScope(WidgetAssetScopeChange.SCOPE_SHARED);
    when(adaptor.promotePageWidgetAsset(any(), eq(PAGE_ID), eq(WIDGET_ID), eq(request)))
        .thenReturn(expected);

    WidgetAssetScopeChange result =
        resource.promotePageWidgetAsset(PAGE_ID, WIDGET_ID, request);

    assertSame(expected, result);
    verify(adaptor)
        .promotePageWidgetAsset(uriInfo.getBaseUri(), PAGE_ID, WIDGET_ID, request);
  }

  @Test
  void promotePageWidgetAsset_rejectsBlankFields() throws Exception {
    WidgetAssetPromoteRequest request = validPromoteRequest();
    request.setName(" ");

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.promotePageWidgetAsset(PAGE_ID, WIDGET_ID, request));

    assertEquals(400, ex.getResponse().getStatus());
    verify(adaptor, never()).promotePageWidgetAsset(any(), any(), any(), any());
  }

  @Test
  void promotePageWidgetAsset_rejectsNullPayload() throws Exception {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.promotePageWidgetAsset(PAGE_ID, WIDGET_ID, null));

    assertEquals(400, ex.getResponse().getStatus());
    verify(adaptor, never()).promotePageWidgetAsset(any(), any(), any(), any());
  }

  @Test
  void promotePageWidgetAsset_wrapsBackendException() throws Exception {
    WidgetAssetPromoteRequest request = validPromoteRequest();
    when(adaptor.promotePageWidgetAsset(any(), eq(PAGE_ID), eq(WIDGET_ID), eq(request)))
        .thenThrow(new BackendException("promote failed", new Exception("cause")));

    assertThrows(
        WebApplicationException.class,
        () -> resource.promotePageWidgetAsset(PAGE_ID, WIDGET_ID, request));
  }

  @Test
  void detachPageWidgetAsset_delegatesToAdaptor() throws Exception {
    WidgetAssetDetachRequest request = new WidgetAssetDetachRequest();
    request.setWidgetType("heroDef");
    WidgetAssetScopeChange expected = new WidgetAssetScopeChange();
    expected.setAssetId("1-101-100");
    expected.setScope(WidgetAssetScopeChange.SCOPE_LOCAL);
    when(adaptor.detachPageWidgetAsset(any(), eq(PAGE_ID), eq(WIDGET_ID), eq("heroDef")))
        .thenReturn(expected);

    WidgetAssetScopeChange result =
        resource.detachPageWidgetAsset(PAGE_ID, WIDGET_ID, request);

    assertSame(expected, result);
    verify(adaptor).detachPageWidgetAsset(uriInfo.getBaseUri(), PAGE_ID, WIDGET_ID, "heroDef");
  }

  @Test
  void detachPageWidgetAsset_rejectsBlankWidgetType() throws Exception {
    WidgetAssetDetachRequest request = new WidgetAssetDetachRequest();

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.detachPageWidgetAsset(PAGE_ID, WIDGET_ID, request));

    assertEquals(400, ex.getResponse().getStatus());
    verify(adaptor, never()).detachPageWidgetAsset(any(), any(), any(), any());
  }

  @Test
  void detachPageWidgetAsset_wrapsBackendException() throws Exception {
    WidgetAssetDetachRequest request = new WidgetAssetDetachRequest();
    request.setWidgetType("heroDef");
    when(adaptor.detachPageWidgetAsset(any(), eq(PAGE_ID), eq(WIDGET_ID), eq("heroDef")))
        .thenThrow(new BackendException("detach failed", new Exception("cause")));

    assertThrows(
        WebApplicationException.class,
        () -> resource.detachPageWidgetAsset(PAGE_ID, WIDGET_ID, request));
  }

  @Test
  void getPageWidgetAssetUsage_delegatesToAdaptor() throws Exception {
    WidgetAssetUsage expected = new WidgetAssetUsage();
    expected.setAssetId("1-101-55");
    expected.setUsageCount(2);
    when(adaptor.getPageWidgetAssetUsage(any(), eq(PAGE_ID), eq(WIDGET_ID)))
        .thenReturn(expected);

    WidgetAssetUsage result = resource.getPageWidgetAssetUsage(PAGE_ID, WIDGET_ID);

    assertSame(expected, result);
    verify(adaptor).getPageWidgetAssetUsage(uriInfo.getBaseUri(), PAGE_ID, WIDGET_ID);
  }

  @Test
  void getPageWidgetAssetUsage_wrapsBackendException() throws Exception {
    when(adaptor.getPageWidgetAssetUsage(any(), eq(PAGE_ID), eq(WIDGET_ID)))
        .thenThrow(new BackendException("usage failed", new Exception("cause")));

    assertThrows(
        WebApplicationException.class,
        () -> resource.getPageWidgetAssetUsage(PAGE_ID, WIDGET_ID));
  }
}
