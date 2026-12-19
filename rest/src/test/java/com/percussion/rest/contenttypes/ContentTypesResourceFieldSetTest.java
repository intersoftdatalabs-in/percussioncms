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

package com.percussion.rest.contenttypes;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.rest.JacksonContextResolver;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import java.net.URI;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Child field-set authoring endpoints on {@link ContentTypesResource} (CD-03, parent #1690):
 * create, update metadata, rename, and delete delegate to the adaptor and map failures.
 */
@Tag("UnitTest")
public class ContentTypesResourceFieldSetTest {

  private IContentTypesAdaptor adaptor;
  private ContentTypesResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IContentTypesAdaptor.class);
    resource = new ContentTypesResource(adaptor);
    UriInfo uriInfo = mock(UriInfo.class);
    when(uriInfo.getBaseUri()).thenReturn(URI.create("http://localhost/services/"));
    resource.setUriInfo(uriInfo);
  }

  @Test
  public void createChildFieldSetDelegatesAndReturnsDetail() {
    ContentTypeFieldSet body = new ContentTypeFieldSet();
    body.setName("kid");
    body.setLabel("Kids");
    body.setRepeatability("oneOrMore");
    ContentTypeDetail detail = detailWithFieldSet(body);
    when(adaptor.createChildFieldSet(any(), eq("percPage"), eq(body))).thenReturn(detail);

    ContentTypeDetail out = resource.createChildFieldSet("percPage", body);
    assertNotNull(out);
    assertEquals(1, out.getFieldSets().size());
    assertEquals("kid", out.getFieldSets().get(0).getName());
    assertEquals("Kids:", out.getFieldSets().get(0).getLabel());
    assertEquals("oneOrMore", out.getFieldSets().get(0).getRepeatability());
  }

  @Test
  public void createChildFieldSetNullBodyIs400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.createChildFieldSet("percPage", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void createChildFieldSetNotFoundIs404() {
    when(adaptor.createChildFieldSet(any(), eq("missing"), any())).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.createChildFieldSet("missing", new ContentTypeFieldSet()));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void createChildFieldSetDuplicateIs409() {
    ContentTypeFieldSet body = new ContentTypeFieldSet();
    body.setName("kid");
    when(adaptor.createChildFieldSet(any(), eq("percPage"), any()))
        .thenThrow(new WebApplicationException("Child field set name already in use: kid", 409));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.createChildFieldSet("percPage", body));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void createChildFieldSetLockConflictIs409() {
    when(adaptor.createChildFieldSet(any(), eq("percPage"), any()))
        .thenThrow(new ContentTypeDesignLockException("Design lock required"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.createChildFieldSet("percPage", new ContentTypeFieldSet()));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void createChildFieldSetInvalidInputIs400() {
    when(adaptor.createChildFieldSet(any(), eq("percPage"), any()))
        .thenThrow(new IllegalArgumentException("Invalid repeatability: sometimes"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.createChildFieldSet("percPage", new ContentTypeFieldSet()));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void updateChildFieldSetDelegates() {
    ContentTypeFieldSet body = new ContentTypeFieldSet();
    body.setErrorLabel("Kid error");
    body.setCount(3);
    ContentTypeDetail detail = detailWithFieldSet(body);
    when(adaptor.updateChildFieldSet(any(), eq("percPage"), eq("kid"), eq(body)))
        .thenReturn(detail);

    ContentTypeDetail out = resource.updateChildFieldSet("percPage", "kid", body);
    assertNotNull(out);
    assertEquals("Kid error", out.getFieldSets().get(0).getErrorLabel());
    assertEquals(3, out.getFieldSets().get(0).getCount());
  }

  @Test
  public void updateChildFieldSetNullBodyIs400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateChildFieldSet("percPage", "kid", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void updateChildFieldSetMissingTypeIs404() {
    when(adaptor.updateChildFieldSet(any(), eq("missing"), eq("kid"), any())).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateChildFieldSet("missing", "kid", new ContentTypeFieldSet()));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void updateChildFieldSetUnknownSetIs404() {
    when(adaptor.updateChildFieldSet(any(), eq("percPage"), eq("ghost"), any()))
        .thenThrow(new WebApplicationException("Unknown child field set: ghost", 404));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateChildFieldSet("percPage", "ghost", new ContentTypeFieldSet()));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void renameChildFieldSetDelegates() {
    ContentTypeFieldSet body = new ContentTypeFieldSet();
    body.setName("kid2");
    ContentTypeFieldSet renamed = new ContentTypeFieldSet();
    renamed.setName("kid2");
    when(adaptor.renameChildFieldSet(any(), eq("percPage"), eq("kid"), eq("kid2")))
        .thenReturn(detailWithFieldSet(renamed));

    ContentTypeDetail out = resource.renameChildFieldSet("percPage", "kid", body);
    assertNotNull(out);
    assertEquals("kid2", out.getFieldSets().get(0).getName());
  }

  @Test
  public void renameChildFieldSetBlankNameIs400() {
    ContentTypeFieldSet body = new ContentTypeFieldSet();
    body.setName("   ");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.renameChildFieldSet("percPage", "kid", body));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void renameChildFieldSetNullBodyIs400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.renameChildFieldSet("percPage", "kid", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void renameChildFieldSetMissingTypeIs404() {
    ContentTypeFieldSet body = new ContentTypeFieldSet();
    body.setName("kid2");
    when(adaptor.renameChildFieldSet(any(), eq("missing"), eq("kid"), eq("kid2")))
        .thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.renameChildFieldSet("missing", "kid", body));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void renameChildFieldSetCollisionIs409() {
    ContentTypeFieldSet body = new ContentTypeFieldSet();
    body.setName("taken");
    when(adaptor.renameChildFieldSet(any(), eq("percPage"), eq("kid"), eq("taken")))
        .thenThrow(new WebApplicationException("Child field set name already in use: taken", 409));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.renameChildFieldSet("percPage", "kid", body));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void deleteChildFieldSetReturns204() {
    when(adaptor.deleteChildFieldSet(any(), eq("percPage"), eq("kid"))).thenReturn(Boolean.TRUE);
    Response response = resource.deleteChildFieldSet("percPage", "kid");
    assertEquals(204, response.getStatus());
    assertTrue(response.getEntity() == null);
  }

  @Test
  public void deleteChildFieldSetMissingTypeIs404() {
    when(adaptor.deleteChildFieldSet(any(), eq("missing"), eq("kid"))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.deleteChildFieldSet("missing", "kid"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void deleteChildFieldSetUnknownSetIs404() {
    when(adaptor.deleteChildFieldSet(any(), eq("percPage"), eq("ghost")))
        .thenThrow(new WebApplicationException("Unknown child field set: ghost", 404));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.deleteChildFieldSet("percPage", "ghost"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void deleteChildFieldSetLockConflictIs409() {
    when(adaptor.deleteChildFieldSet(any(), eq("percPage"), eq("kid")))
        .thenThrow(new ContentTypeDesignLockException("Design lock required"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.deleteChildFieldSet("percPage", "kid"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void contentTypeFieldSetSerializesRoundTrip() throws Exception {
    ObjectMapper mapper = new JacksonContextResolver().getContext(ContentTypeFieldSet.class);
    String json =
        mapper.writeValueAsString(
            new ContentTypeFieldSet() {
              {
                setName("kid");
                setLabel("Kids:");
                setErrorLabel("Kids error");
                setRepeatability("count");
                setCount(2);
                setSequence(0);
                setInitialFieldName("rx_kid");
              }
            });
    assertTrue(json.contains("\"name\":\"kid\""), json);
    assertTrue(json.contains("\"label\":\"Kids:\""), json);
    assertTrue(json.contains("\"errorLabel\":\"Kids error\""), json);
    assertTrue(json.contains("\"repeatability\":\"count\""), json);
    assertTrue(json.contains("\"count\":2"), json);
    assertTrue(json.contains("\"sequence\":0"), json);
    assertTrue(json.contains("\"initialFieldName\":\"rx_kid\""), json);
  }

  @Test
  public void detailSerializesFieldSetsArray() throws Exception {
    ObjectMapper mapper = new JacksonContextResolver().getContext(ContentTypeDetail.class);
    ContentTypeFieldSet fs = new ContentTypeFieldSet();
    fs.setName("kid");
    fs.setLabel("Kids:");
    ContentTypeDetail detail = detailWithFieldSet(fs);
    String json = mapper.writeValueAsString(detail);
    assertTrue(json.contains("\"fieldSets\""), json);
    assertTrue(json.contains("\"name\":\"kid\""), json);
    assertTrue(json.contains("\"childFieldSets\""), json);
    assertTrue(
        json.contains("\"label\":\"Kids:\""), "field-set label missing from detail JSON: " + json);
    assertEquals("kid", detail.getFieldSets().get(0).getName());
  }

  @Test
  public void detailFieldSetsDefaultsToEmptyList() {
    ContentTypeDetail detail = new ContentTypeDetail();
    detail.setFieldSets(null);
    assertNotNull(detail.getFieldSets());
    assertTrue(detail.getFieldSets().isEmpty());
  }

  private static ContentTypeDetail detailWithFieldSet(ContentTypeFieldSet fs) {
    if (fs.getLabel() != null && !fs.getLabel().endsWith(":")) {
      fs.setLabel(fs.getLabel() + ":");
    }
    ContentTypeDetail detail = new ContentTypeDetail();
    detail.setName("percPage");
    detail.setFieldSets(List.of(fs));
    detail.setChildFieldSets(List.of(fs.getName() != null ? fs.getName() : "kid"));
    return detail;
  }
}
