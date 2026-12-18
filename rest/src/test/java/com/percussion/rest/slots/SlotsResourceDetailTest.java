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

package com.percussion.rest.slots;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.ObjectLockSummary;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import java.net.URI;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
public class SlotsResourceDetailTest {

  private ISlotsAdaptor adaptor;
  private SlotsResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(ISlotsAdaptor.class);
    resource = new SlotsResource(adaptor);
    UriInfo uriInfo = mock(UriInfo.class);
    when(uriInfo.getBaseUri()).thenReturn(URI.create("http://localhost/services/"));
    resource.setUriInfo(uriInfo);
  }

  @Test
  public void listSlotsSuccess() {
    SlotSummary s = new SlotSummary();
    s.setName("rffList");
    s.setLabel("List");
    when(adaptor.listSlots(any())).thenReturn(List.of(s));
    List<SlotSummary> out = resource.listSlots();
    assertEquals(1, out.size());
    assertEquals("rffList", out.get(0).getName());
    assertEquals("List", out.get(0).getLabel());
  }

  @Test
  public void listSlotsEmpty() {
    when(adaptor.listSlots(any())).thenReturn(List.of());
    assertTrue(resource.listSlots().isEmpty());
  }

  @Test
  public void listSlotsWrapsUnexpectedFailures() {
    RuntimeException cause = new IllegalStateException("Failed to list slots");
    when(adaptor.listSlots(any())).thenThrow(cause);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listSlots());
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(cause, ex.getCause());
  }

  @Test
  public void missingAdaptorReturnsServiceUnavailableOnList() {
    SlotsResource bare = newSlotsResourceWithoutAdaptor();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> bare.listSlots());
    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  public void missingAdaptorReturnsServiceUnavailableOnGet() {
    // getSlot must rethrow WebApplicationException from requireAdaptor (not re-wrap as 500)
    SlotsResource bare = newSlotsResourceWithoutAdaptor();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> bare.getSlot("any"));
    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  public void missingAdaptorReturnsServiceUnavailableOnUpdate() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> newSlotsResourceWithoutAdaptor().updateSlot("any", new SlotDetail()));
    assertEquals(503, ex.getResponse().getStatus());
  }

  private static SlotsResource newSlotsResourceWithoutAdaptor() {
    SlotsResource bare = new SlotsResource();
    UriInfo uriInfo = mock(UriInfo.class);
    when(uriInfo.getBaseUri()).thenReturn(URI.create("http://localhost/services/"));
    bare.setUriInfo(uriInfo);
    return bare;
  }

  @Test
  public void getSlotReturnsDetailByName() {
    SlotDetail d = new SlotDetail();
    d.setName("target");
    when(adaptor.getSlot(any(), eq("target"))).thenReturn(d);
    assertEquals("target", resource.getSlot("target").getName());
  }

  @Test
  public void getSlotPassesThroughDesignGaps() {
    SlotDetail d = new SlotDetail();
    d.setName("target");
    d.setDesignGaps(List.of());
    when(adaptor.getSlot(any(), eq("target"))).thenReturn(d);

    SlotDetail out = resource.getSlot("target");
    assertNotNull(out);
    assertTrue(out.getDesignGaps() == null || out.getDesignGaps().isEmpty());
  }

  @Test
  public void getSlotReturnsAssociationNames() {
    SlotDetail d = new SlotDetail();
    d.setName("target");
    SlotAssociationSummary a = new SlotAssociationSummary();
    com.percussion.rest.Guid ct = new com.percussion.rest.Guid();
    ct.setStringValue("0-2-301");
    com.percussion.rest.Guid tpl = new com.percussion.rest.Guid();
    tpl.setStringValue("0-10-1");
    a.setContentTypeGuid(ct);
    a.setTemplateGuid(tpl);
    a.setContentTypeName("percPage");
    a.setTemplateName("perc.page");
    d.setAssociations(List.of(a));
    when(adaptor.getSlot(any(), eq("target"))).thenReturn(d);

    SlotDetail out = resource.getSlot("target");
    assertEquals(1, out.getAssociations().size());
    assertEquals("percPage", out.getAssociations().get(0).getContentTypeName());
    assertEquals("perc.page", out.getAssociations().get(0).getTemplateName());
  }

  @Test
  public void getSlotReturnsDetailByNumericId() {
    SlotDetail d = new SlotDetail();
    d.setName("numeric");
    when(adaptor.getSlot(any(), eq("42"))).thenReturn(d);
    assertEquals("numeric", resource.getSlot("42").getName());
  }

  @Test
  public void getSlotReturnsDetailByGuidShape() {
    SlotDetail d = new SlotDetail();
    d.setName("by-guid");
    when(adaptor.getSlot(any(), eq("0-5-42"))).thenReturn(d);
    assertEquals("by-guid", resource.getSlot("0-5-42").getName());
  }

  @Test
  public void getSlotNotFound() {
    when(adaptor.getSlot(any(), eq("missing"))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getSlot("missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void getSlotBlankTreatedAsNotFound() {
    when(adaptor.getSlot(any(), isNull())).thenReturn(null);
    when(adaptor.getSlot(any(), eq("   "))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getSlot("   "));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void getSlotWrapsUnexpectedFailures() {
    RuntimeException cause = new IllegalStateException("Failed to load slot");
    when(adaptor.getSlot(any(), eq("boom"))).thenThrow(cause);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getSlot("boom"));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(cause, ex.getCause());
  }

  @Test
  public void updateSlotSuccess() {
    SlotDetail body = new SlotDetail();
    body.setLabel("New Label");
    SlotDetail updated = new SlotDetail();
    updated.setName("target");
    updated.setLabel("New Label");
    when(adaptor.updateSlot(any(), eq("target"), any())).thenReturn(updated);
    assertEquals("New Label", resource.updateSlot("target", body).getLabel());
  }

  @Test
  public void updateSlotNotFound() {
    when(adaptor.updateSlot(any(), eq("missing"), any())).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.updateSlot("missing", new SlotDetail()));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void updateSlotBadRequest() {
    when(adaptor.updateSlot(any(), eq("target"), any()))
        .thenThrow(new IllegalArgumentException("body is required"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.updateSlot("target", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void updateSlotWithAssociations() {
    SlotDetail body = new SlotDetail();
    body.setLabel("Target");
    SlotAssociationSummary a = new SlotAssociationSummary();
    com.percussion.rest.Guid ct = new com.percussion.rest.Guid();
    ct.setStringValue("0-2-301");
    com.percussion.rest.Guid tpl = new com.percussion.rest.Guid();
    tpl.setStringValue("0-10-1");
    a.setContentTypeGuid(ct);
    a.setTemplateGuid(tpl);
    body.setAssociations(java.util.List.of(a));
    SlotDetail updated = new SlotDetail();
    updated.setName("target");
    updated.setAssociations(java.util.List.of(a));
    when(adaptor.updateSlot(any(), eq("target"), any())).thenReturn(updated);
    SlotDetail result = resource.updateSlot("target", body);
    assertEquals(1, result.getAssociations().size());
    assertEquals(
        "0-2-301",
        result.getAssociations().get(0).getContentTypeGuid().getStringValue());
  }

  @Test
  public void updateSlotWithAssociationNames() {
    SlotDetail body = new SlotDetail();
    SlotAssociationSummary a = new SlotAssociationSummary();
    a.setContentTypeName("percPage");
    a.setTemplateName("perc.page");
    body.setAssociations(java.util.List.of(a));
    SlotDetail updated = new SlotDetail();
    updated.setName("target");
    SlotAssociationSummary round = new SlotAssociationSummary();
    round.setContentTypeName("percPage");
    round.setTemplateName("perc.page");
    updated.setAssociations(java.util.List.of(round));
    when(adaptor.updateSlot(any(), eq("target"), any())).thenReturn(updated);
    SlotDetail result = resource.updateSlot("target", body);
    assertEquals("percPage", result.getAssociations().get(0).getContentTypeName());
    assertEquals("perc.page", result.getAssociations().get(0).getTemplateName());
  }

  @Test
  public void getSlotReturnsLayoutAndStyles() {
    SlotDetail d = new SlotDetail();
    d.setName("styled");
    d.setSlotLayout(java.util.Map.of("schemaVersion", 1, "orientation", "horizontal"));
    d.setSlotStyles(java.util.Map.of("schemaVersion", 1, "rootclass", "my-root"));
    when(adaptor.getSlot(any(), eq("styled"))).thenReturn(d);
    SlotDetail out = resource.getSlot("styled");
    assertEquals("horizontal", out.getSlotLayout().get("orientation"));
    assertEquals("my-root", out.getSlotStyles().get("rootclass"));
  }

  @Test
  public void updateSlotWithLayoutAndStyles() {
    SlotDetail body = new SlotDetail();
    body.setSlotLayout(java.util.Map.of("orientation", "vertical", "columns", "3"));
    body.setSlotStyles(java.util.Map.of("rootclass", "updated-root"));
    SlotDetail updated = new SlotDetail();
    updated.setName("target");
    updated.setSlotLayout(body.getSlotLayout());
    updated.setSlotStyles(body.getSlotStyles());
    when(adaptor.updateSlot(any(), eq("target"), any())).thenReturn(updated);
    SlotDetail result = resource.updateSlot("target", body);
    assertEquals("vertical", result.getSlotLayout().get("orientation"));
    assertEquals("updated-root", result.getSlotStyles().get("rootclass"));
  }

  @Test
  public void missingAdaptorReturnsServiceUnavailableOnCreate() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> newSlotsResourceWithoutAdaptor().createSlot(new SlotDetail()));
    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  public void missingAdaptorReturnsServiceUnavailableOnDelete() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> newSlotsResourceWithoutAdaptor().deleteSlot("any"));
    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  public void createSlotSuccess() {
    SlotDetail body = new SlotDetail();
    body.setName("mySlot");
    SlotDetail created = new SlotDetail();
    created.setName("mySlot");
    created.setLabel("My Slot");
    created.setSlotType("REGULAR");
    when(adaptor.createSlot(any(), any())).thenReturn(created);
    SlotDetail out = resource.createSlot(body);
    assertEquals("mySlot", out.getName());
    assertEquals("My Slot", out.getLabel());
    assertEquals("REGULAR", out.getSlotType());
  }

  @Test
  public void createSlotBadRequest() {
    when(adaptor.createSlot(any(), any()))
        .thenThrow(new IllegalArgumentException("name is required"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.createSlot(null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void createSlotDuplicateIs409() {
    SlotDetail body = new SlotDetail();
    body.setName("rffList");
    when(adaptor.createSlot(any(), any()))
        .thenThrow(new WebApplicationException("Slot already exists: rffList", 409));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.createSlot(body));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void createSlotForbiddenWhenNotAdmin() {
    SlotDetail body = new SlotDetail();
    body.setName("mySlot");
    when(adaptor.createSlot(any(), any()))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.createSlot(body));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void createSlotWrapsFailures() {
    when(adaptor.createSlot(any(), any())).thenThrow(new IllegalStateException("fail"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.createSlot(new SlotDetail()));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void deleteSlotSuccess() {
    when(adaptor.deleteSlot(any(), eq("mySlot"))).thenReturn(true);
    Response out = resource.deleteSlot("mySlot");
    assertEquals(204, out.getStatus());
    verify(adaptor).deleteSlot(any(), eq("mySlot"));
  }

  @Test
  public void deleteSlotNotFound() {
    when(adaptor.deleteSlot(any(), eq("missing"))).thenReturn(false);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteSlot("missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void deleteSlotSystemSlotIs409() {
    when(adaptor.deleteSlot(any(), eq("sys_inline_link")))
        .thenThrow(new WebApplicationException("System slots cannot be deleted", 409));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteSlot("sys_inline_link"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void deleteSlotForbiddenWhenNotAdmin() {
    when(adaptor.deleteSlot(any(), eq("mySlot")))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteSlot("mySlot"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void deleteSlotBadRequest() {
    when(adaptor.deleteSlot(any(), eq("  ")))
        .thenThrow(new IllegalArgumentException("idOrName is required"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteSlot("  "));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void deleteSlotWrapsFailures() {
    when(adaptor.deleteSlot(any(), eq("boom"))).thenThrow(new IllegalStateException("fail"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteSlot("boom"));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void updateSlotFinderWriteSuccess() {
    SlotDetail body = new SlotDetail();
    body.setFinderName("Java/global/percussion/slotcontentfinder/sys_RelationshipContentFinder");
    body.setRelationshipName("Active Assembly");
    body.setFinderArguments(java.util.Map.of("template", "rffSnTitle"));
    SlotDetail updated = new SlotDetail();
    updated.setName("target");
    updated.setFinderName(body.getFinderName());
    updated.setRelationshipName(body.getRelationshipName());
    updated.setFinderArguments(body.getFinderArguments());
    when(adaptor.updateSlot(any(), eq("target"), any())).thenReturn(updated);
    SlotDetail out = resource.updateSlot("target", body);
    assertEquals(body.getFinderName(), out.getFinderName());
    assertEquals("Active Assembly", out.getRelationshipName());
    assertEquals("rffSnTitle", out.getFinderArguments().get("template"));
  }

  @Test
  public void updateSlotInvalidFinderIs400() {
    when(adaptor.updateSlot(any(), eq("target"), any()))
        .thenThrow(new IllegalArgumentException("Invalid finder extension: nope"));
    SlotDetail body = new SlotDetail();
    body.setFinderName("nope");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.updateSlot("target", body));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void updateSlotFinderWriteForbiddenWhenNotAdmin() {
    when(adaptor.updateSlot(any(), eq("target"), any()))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    SlotDetail body = new SlotDetail();
    body.setFinderName("Java/global/percussion/slotcontentfinder/sys_RelationshipContentFinder");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.updateSlot("target", body));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void updateSlotFinderWriteUnlockedIs409() {
    when(adaptor.updateSlot(any(), eq("target"), any()))
        .thenThrow(new WebApplicationException("design lock required", 409));
    SlotDetail body = new SlotDetail();
    body.setFinderName("Java/global/percussion/slotcontentfinder/sys_RelationshipContentFinder");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.updateSlot("target", body));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void missingAdaptorReturnsServiceUnavailableOnLock() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> newSlotsResourceWithoutAdaptor().lockSlot("any"));
    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  public void missingAdaptorReturnsServiceUnavailableOnUnlock() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> newSlotsResourceWithoutAdaptor().unlockSlot("any"));
    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  public void lockSlotSuccess() {
    ObjectLockSummary summary = new ObjectLockSummary();
    summary.setLocker("Admin");
    summary.setSession("test-session");
    summary.setRemainingTime(30);
    when(adaptor.lockSlot(any(), eq("target"))).thenReturn(summary);
    ObjectLockSummary out = resource.lockSlot("target");
    assertEquals("Admin", out.getLocker());
    assertEquals(30, out.getRemainingTime());
    // #8008 slice 2: server stamps the acquisition instant on the lock response.
    assertNotNull(out.getLockAcquiredTime());
    assertFalse(out.getLockAcquiredTime().isBlank());
    // Reserved for future server population; clients track saves locally.
    assertNull(out.getLastSaveTime());
  }

  @Test
  public void lockSlotPreservesAdaptorStampedAcquiredTime() {
    ObjectLockSummary summary = new ObjectLockSummary();
    summary.setLocker("Admin");
    summary.setRemainingTime(30);
    summary.setLockAcquiredTime("2026-12-10T04:00:00Z");
    when(adaptor.lockSlot(any(), eq("target"))).thenReturn(summary);
    ObjectLockSummary out = resource.lockSlot("target");
    assertEquals("2026-12-10T04:00:00Z", out.getLockAcquiredTime());
  }

  @Test
  public void lockSlotNotFound() {
    when(adaptor.lockSlot(any(), eq("missing"))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.lockSlot("missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void lockSlotConflict() {
    when(adaptor.lockSlot(any(), eq("target")))
        .thenThrow(new WebApplicationException("locked by editor2", 409));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.lockSlot("target"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void unlockSlotSuccess() {
    when(adaptor.unlockSlot(any(), eq("target"))).thenReturn(Boolean.TRUE);
    Response out = resource.unlockSlot("target");
    assertEquals(204, out.getStatus());
    verify(adaptor).unlockSlot(any(), eq("target"));
  }

  @Test
  public void unlockSlotNotFound() {
    when(adaptor.unlockSlot(any(), eq("missing"))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.unlockSlot("missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void copySlotSuccess() {
    SlotCopyRequest body = new SlotCopyRequest();
    body.setName("targetCopy");
    SlotDetail created = new SlotDetail();
    created.setName("targetCopy");
    when(adaptor.copySlot(any(), eq("target"), eq("targetCopy"))).thenReturn(created);

    SlotDetail out = resource.copySlot("target", body);
    assertEquals("targetCopy", out.getName());
    verify(adaptor).copySlot(any(), eq("target"), eq("targetCopy"));
  }

  @Test
  public void copySlotNotFound() {
    SlotCopyRequest body = new SlotCopyRequest();
    body.setName("targetCopy");
    when(adaptor.copySlot(any(), eq("missing"), any())).thenReturn(null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.copySlot("missing", body));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void copySlotInvalidNameIs400() {
    SlotCopyRequest body = new SlotCopyRequest();
    body.setName("has space");
    when(adaptor.copySlot(any(), eq("target"), eq("has space")))
        .thenThrow(new IllegalArgumentException("name cannot contain whitespace"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.copySlot("target", body));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void copySlotDuplicateIs409() {
    SlotCopyRequest body = new SlotCopyRequest();
    body.setName("taken");
    when(adaptor.copySlot(any(), eq("target"), eq("taken")))
        .thenThrow(new WebApplicationException("Slot already exists: taken", 409));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.copySlot("target", body));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void copySlotNullBodyIs400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.copySlot("target", null));
    assertEquals(400, ex.getResponse().getStatus());
  }
}
