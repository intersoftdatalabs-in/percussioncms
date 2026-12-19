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

package com.percussion.rest.displayformat;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.Guid;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriBuilder;
import jakarta.ws.rs.core.UriInfo;
import java.util.List;
import org.mockito.ArgumentCaptor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
public class DisplayFormatResourceTest {

  private IDisplayFormatAdaptor adaptor;
  private DisplayFormatResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IDisplayFormatAdaptor.class);
    resource = new DisplayFormatResource(adaptor);
  }

  @Test
  public void listDisplayFormatsDelegates() throws Exception {
    DisplayFormat f = new DisplayFormat();
    f.setName("Default");
    when(adaptor.findAllDisplayFormats()).thenReturn(List.of(f));

    List<DisplayFormat> out = resource.listDisplayFormats(null, null);
    assertEquals(1, out.size());
    assertEquals("Default", out.get(0).getName());
    assertInstanceOf(DisplayFormatList.class, out);
  }

  @Test
  public void listDisplayFormatsNullSafe() throws Exception {
    when(adaptor.findAllDisplayFormats()).thenReturn(null);
    List<DisplayFormat> out = resource.listDisplayFormats(null, null);
    assertTrue(out.isEmpty());
    assertInstanceOf(DisplayFormatList.class, out);
  }

  @Test
  public void listDisplayFormatsEmptyUsesWrappedListEnvelope() throws Exception {
    when(adaptor.findAllDisplayFormats()).thenReturn(List.of());
    List<DisplayFormat> out = resource.listDisplayFormats(null, null);
    assertTrue(out.isEmpty());
    assertInstanceOf(DisplayFormatList.class, out);
  }

  @Test
  public void listDisplayFormatsFiltersValidForFolder() throws Exception {
    DisplayFormat folderOk = new DisplayFormat();
    folderOk.setName("FolderList");
    folderOk.setValidForFolder(true);
    DisplayFormat notFolder = new DisplayFormat();
    notFolder.setName("SearchOnly");
    notFolder.setValidForFolder(false);
    notFolder.setValidForViewsAndSearches(true);
    when(adaptor.findAllDisplayFormats()).thenReturn(List.of(folderOk, notFolder));

    List<DisplayFormat> out = resource.listDisplayFormats(true, null);
    assertEquals(1, out.size());
    assertEquals("FolderList", out.get(0).getName());
  }

  @Test
  public void listDisplayFormatsFiltersValidForViewsAndSearches() throws Exception {
    DisplayFormat searchOk = new DisplayFormat();
    searchOk.setName("SearchFmt");
    searchOk.setValidForViewsAndSearches(true);
    DisplayFormat noSearch = new DisplayFormat();
    noSearch.setName("FolderOnly");
    noSearch.setValidForViewsAndSearches(false);
    noSearch.setValidForFolder(true);
    when(adaptor.findAllDisplayFormats()).thenReturn(List.of(searchOk, noSearch));

    List<DisplayFormat> out = resource.listDisplayFormats(null, true);
    assertEquals(1, out.size());
    assertEquals("SearchFmt", out.get(0).getName());
  }

  @Test
  public void listDisplayFormatsFiltersCombinedValidForFolderAndViews() throws Exception {
    DisplayFormat both = new DisplayFormat();
    both.setName("Both");
    both.setValidForFolder(true);
    both.setValidForViewsAndSearches(true);
    DisplayFormat folderOnly = new DisplayFormat();
    folderOnly.setName("FolderOnly");
    folderOnly.setValidForFolder(true);
    folderOnly.setValidForViewsAndSearches(false);
    DisplayFormat searchOnly = new DisplayFormat();
    searchOnly.setName("SearchOnly");
    searchOnly.setValidForFolder(false);
    searchOnly.setValidForViewsAndSearches(true);
    DisplayFormat neither = new DisplayFormat();
    neither.setName("Neither");
    neither.setValidForFolder(false);
    neither.setValidForViewsAndSearches(false);
    when(adaptor.findAllDisplayFormats())
        .thenReturn(List.of(both, folderOnly, searchOnly, neither));

    List<DisplayFormat> out = resource.listDisplayFormats(true, true);
    assertEquals(1, out.size());
    assertEquals("Both", out.get(0).getName());
  }

  @Test
  public void getDisplayFormatDelegates() {
    DisplayFormat f = new DisplayFormat();
    f.setName("Default");
    when(adaptor.findDisplayFormatByKey(eq("Default"))).thenReturn(f);

    assertEquals("Default", resource.getDisplayFormat("Default").getName());
    verify(adaptor).findDisplayFormatByKey("Default");
  }

  @Test
  public void getDisplayFormatNotFoundIsGeneric404() {
    when(adaptor.findDisplayFormatByKey(eq("missing"))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getDisplayFormat("missing"));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Display format not found", ex.getMessage());
  }

  @Test
  public void getDisplayFormatWrapsUnexpectedAs500() {
    IllegalStateException boom = new IllegalStateException("down");
    when(adaptor.findDisplayFormatByKey(eq("Default"))).thenThrow(boom);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getDisplayFormat("Default"));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void createDisplayFormatCopiesBodyClearsIdAndReturns201() {
    DisplayFormat body = new DisplayFormat();
    body.setName("MyFmt");
    body.setDisplayId(9);
    Guid clientGuid = new Guid("0-11-9");
    body.setGuid(clientGuid);
    body.setGuidString("0-11-9");
    DisplayFormat created = new DisplayFormat();
    created.setName("MyFmt");
    created.setDisplayId(99);
    when(adaptor.createDisplayFormat(any())).thenReturn(created);
    UriInfo uriInfo = mock(UriInfo.class);
    when(uriInfo.getAbsolutePathBuilder())
        .thenReturn(UriBuilder.fromUri("http://localhost/Rhythmyx/rest/displayformats"));
    resource.setUriInfo(uriInfo);

    Response r = resource.createDisplayFormat(body);

    assertEquals(201, r.getStatus());
    DisplayFormat out = (DisplayFormat) r.getEntity();
    assertEquals("MyFmt", out.getName());
    assertEquals(99, out.getDisplayId());
    assertEquals(9, body.getDisplayId());
    assertSame(clientGuid, body.getGuid());
    assertEquals("0-11-9", body.getGuidString());
    assertEquals(
        "http://localhost/Rhythmyx/rest/displayformats/MyFmt", r.getLocation().toString());
    ArgumentCaptor<DisplayFormat> cap = ArgumentCaptor.forClass(DisplayFormat.class);
    verify(adaptor).createDisplayFormat(cap.capture());
    DisplayFormat sent = cap.getValue();
    assertEquals("MyFmt", sent.getName());
    assertEquals(0, sent.getDisplayId());
    assertNull(sent.getGuid());
    assertNull(sent.getGuidString());
  }

  @Test
  public void createDisplayFormatBlankNameIs400() {
    when(adaptor.createDisplayFormat(any()))
        .thenThrow(new IllegalArgumentException("name is required"));
    DisplayFormat body = new DisplayFormat();
    body.setName("  ");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.createDisplayFormat(body));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void createDisplayFormatDuplicateIs409() {
    when(adaptor.createDisplayFormat(any()))
        .thenThrow(new WebApplicationException("Display format already exists: MyFmt", 409));
    DisplayFormat body = new DisplayFormat();
    body.setName("MyFmt");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.createDisplayFormat(body));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void createDisplayFormatNonAdminIs403() {
    when(adaptor.createDisplayFormat(any()))
        .thenThrow(new WebApplicationException("Admin role required", Response.Status.FORBIDDEN));
    DisplayFormat body = new DisplayFormat();
    body.setName("MyFmt");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.createDisplayFormat(body));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void updateDisplayFormatDelegates() {
    DisplayFormat existing = new DisplayFormat();
    existing.setName("MyFmt");
    when(adaptor.findDisplayFormatByKey(eq("MyFmt"))).thenReturn(existing);
    DisplayFormat body = new DisplayFormat();
    body.setLabel("Updated");
    body.setDescription("desc");
    DisplayFormat updated = new DisplayFormat();
    updated.setName("MyFmt");
    updated.setLabel("Updated");
    updated.setDescription("desc");
    when(adaptor.updateDisplayFormat(eq("MyFmt"), any())).thenReturn(updated);

    DisplayFormat out = resource.updateDisplayFormat("MyFmt", body);

    assertEquals("Updated", out.getLabel());
    assertEquals("desc", out.getDescription());
    verify(adaptor).updateDisplayFormat("MyFmt", body);
  }

  @Test
  public void updateDisplayFormatUnknownIs404() {
    when(adaptor.findDisplayFormatByKey(eq("missing"))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateDisplayFormat("missing", new DisplayFormat()));
    assertEquals(404, ex.getResponse().getStatus());
    verify(adaptor, never()).updateDisplayFormat(any(), any());
  }

  @Test
  public void updateDisplayFormatNullBodyIs400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.updateDisplayFormat("MyFmt", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void deleteDisplayFormatNoContent() {
    when(adaptor.deleteDisplayFormat(eq("MyFmt"))).thenReturn(true);

    Response r = resource.deleteDisplayFormat("MyFmt");

    assertEquals(204, r.getStatus());
    verify(adaptor).deleteDisplayFormat("MyFmt");
  }

  @Test
  public void deleteDisplayFormatEmptyIdsIs400() {
    when(adaptor.deleteDisplayFormat(eq("qa4091fmt")))
        .thenThrow(new IllegalArgumentException("ids cannot be null or empty"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.deleteDisplayFormat("qa4091fmt"));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void deleteDisplayFormatUnknownIs404() {
    when(adaptor.deleteDisplayFormat(eq("missing"))).thenReturn(false);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteDisplayFormat("missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void deleteDisplayFormatLockConflictIs409() {
    when(adaptor.deleteDisplayFormat(eq("MyFmt")))
        .thenThrow(
            new WebApplicationException(
                "Could not delete display format; design lock required or held by another user",
                409));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteDisplayFormat("MyFmt"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void deleteDisplayFormatNonAdminIs403() {
    when(adaptor.deleteDisplayFormat(eq("MyFmt")))
        .thenThrow(new WebApplicationException("Admin role required", Response.Status.FORBIDDEN));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteDisplayFormat("MyFmt"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void withoutInjectionFailsWithDiagnostic() {
    DisplayFormatResource bare = new DisplayFormatResource();
    WebApplicationException listEx =
        assertThrows(WebApplicationException.class, () -> bare.listDisplayFormats(null, null));
    assertEquals(500, listEx.getResponse().getStatus());
    assertInstanceOf(IllegalStateException.class, listEx.getCause());

    WebApplicationException getEx =
        assertThrows(WebApplicationException.class, () -> bare.getDisplayFormat("x"));
    assertEquals(500, getEx.getResponse().getStatus());
    assertInstanceOf(IllegalStateException.class, getEx.getCause());

    WebApplicationException createEx =
        assertThrows(
            WebApplicationException.class, () -> bare.createDisplayFormat(new DisplayFormat()));
    assertEquals(500, createEx.getResponse().getStatus());
  }

  @Test
  public void copyDisplayFormatDelegates() {
    DisplayFormat copied = new DisplayFormat();
    copied.setName("CopyFmt");
    when(adaptor.copyDisplayFormat(eq("MyFmt"), eq("CopyFmt"))).thenReturn(copied);
    DisplayFormatCopy body = new DisplayFormatCopy();
    body.setName("CopyFmt");

    DisplayFormat out = resource.copyDisplayFormat("MyFmt", body);

    assertEquals("CopyFmt", out.getName());
    verify(adaptor).copyDisplayFormat("MyFmt", "CopyFmt");
  }

  @Test
  public void copyDisplayFormatNullOrBlankNameIs400() {
    WebApplicationException nullEx =
        assertThrows(
            WebApplicationException.class, () -> resource.copyDisplayFormat("MyFmt", null));
    assertEquals(400, nullEx.getResponse().getStatus());
    DisplayFormatCopy blank = new DisplayFormatCopy();
    blank.setName("  ");
    WebApplicationException blankEx =
        assertThrows(
            WebApplicationException.class, () -> resource.copyDisplayFormat("MyFmt", blank));
    assertEquals(400, blankEx.getResponse().getStatus());
    verify(adaptor, never()).copyDisplayFormat(any(), any());
  }

  @Test
  public void copyDisplayFormatUnknownIs404() {
    when(adaptor.copyDisplayFormat(eq("missing"), eq("CopyFmt"))).thenReturn(null);
    DisplayFormatCopy body = new DisplayFormatCopy();
    body.setName("CopyFmt");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.copyDisplayFormat("missing", body));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void copyDisplayFormatMapsAdaptorFailures() {
    DisplayFormatCopy body = new DisplayFormatCopy();
    body.setName("Taken");
    when(adaptor.copyDisplayFormat(eq("MyFmt"), eq("Taken")))
        .thenThrow(new IllegalArgumentException("name is invalid"));
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class, () -> resource.copyDisplayFormat("MyFmt", body))
            .getResponse()
            .getStatus());

    when(adaptor.copyDisplayFormat(eq("MyFmt"), eq("Taken")))
        .thenThrow(new WebApplicationException("Display format already exists", 409));
    assertEquals(
        409,
        assertThrows(
                WebApplicationException.class, () -> resource.copyDisplayFormat("MyFmt", body))
            .getResponse()
            .getStatus());

    when(adaptor.copyDisplayFormat(eq("MyFmt"), eq("Taken")))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class, () -> resource.copyDisplayFormat("MyFmt", body))
            .getResponse()
            .getStatus());
  }

  @Test
  public void copyDisplayFormatWrapsUnexpectedAs500() {
    DisplayFormatCopy body = new DisplayFormatCopy();
    body.setName("CopyFmt");
    IllegalStateException boom = new IllegalStateException("down");
    when(adaptor.copyDisplayFormat(eq("MyFmt"), eq("CopyFmt"))).thenThrow(boom);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.copyDisplayFormat("MyFmt", body));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void renameDisplayFormatDelegates() {
    DisplayFormat renamed = new DisplayFormat();
    renamed.setName("Renamed");
    when(adaptor.renameDisplayFormat(eq("MyFmt"), eq("Renamed"))).thenReturn(renamed);
    DisplayFormatRename body = new DisplayFormatRename();
    body.setName("Renamed");

    DisplayFormat out = resource.renameDisplayFormat("MyFmt", body);

    assertEquals("Renamed", out.getName());
    verify(adaptor).renameDisplayFormat("MyFmt", "Renamed");
  }

  @Test
  public void renameDisplayFormatNullOrBlankNameIs400() {
    WebApplicationException nullEx =
        assertThrows(
            WebApplicationException.class, () -> resource.renameDisplayFormat("MyFmt", null));
    assertEquals(400, nullEx.getResponse().getStatus());
    DisplayFormatRename blank = new DisplayFormatRename();
    blank.setName("  ");
    WebApplicationException blankEx =
        assertThrows(
            WebApplicationException.class, () -> resource.renameDisplayFormat("MyFmt", blank));
    assertEquals(400, blankEx.getResponse().getStatus());
    verify(adaptor, never()).renameDisplayFormat(any(), any());
  }

  @Test
  public void renameDisplayFormatUnknownIs404() {
    when(adaptor.renameDisplayFormat(eq("missing"), eq("Renamed"))).thenReturn(null);
    DisplayFormatRename body = new DisplayFormatRename();
    body.setName("Renamed");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.renameDisplayFormat("missing", body));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void renameDisplayFormatMapsPackagedDuplicateAndLockFailures() {
    DisplayFormatRename body = new DisplayFormatRename();
    body.setName("Renamed");
    when(adaptor.renameDisplayFormat(eq("Default"), eq("Renamed")))
        .thenThrow(
            new WebApplicationException("Packaged/system display formats cannot be renamed", 403));
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class, () -> resource.renameDisplayFormat("Default", body))
            .getResponse()
            .getStatus());

    when(adaptor.renameDisplayFormat(eq("MyFmt"), eq("Renamed")))
        .thenThrow(new WebApplicationException("Display format already exists", 409));
    assertEquals(
        409,
        assertThrows(
                WebApplicationException.class, () -> resource.renameDisplayFormat("MyFmt", body))
            .getResponse()
            .getStatus());

    when(adaptor.renameDisplayFormat(eq("MyFmt"), eq("Renamed")))
        .thenThrow(
            new WebApplicationException("Could not rename display format; lock held", 409));
    assertEquals(
        409,
        assertThrows(
                WebApplicationException.class, () -> resource.renameDisplayFormat("MyFmt", body))
            .getResponse()
            .getStatus());
  }

  @Test
  public void copyAndRenameWithoutInjectionFailAs500() {
    DisplayFormatResource bare = new DisplayFormatResource();
    DisplayFormatCopy copy = new DisplayFormatCopy();
    copy.setName("CopyFmt");
    WebApplicationException copyEx =
        assertThrows(WebApplicationException.class, () -> bare.copyDisplayFormat("MyFmt", copy));
    assertEquals(500, copyEx.getResponse().getStatus());
    DisplayFormatRename rename = new DisplayFormatRename();
    rename.setName("Renamed");
    WebApplicationException renameEx =
        assertThrows(
            WebApplicationException.class, () -> bare.renameDisplayFormat("MyFmt", rename));
    assertEquals(500, renameEx.getResponse().getStatus());
  }

  @Test
  public void mapWriteFailurePreservesAdaptorWebApplicationException() {
    WebApplicationException lock =
        new WebApplicationException(
            "Could not update display format; design lock required or held by another user", 409);
    assertSame(lock, DisplayFormatResource.mapWriteFailure(lock));
  }

  @Test
  public void mapWriteFailureIllegalArgumentIs400() {
    WebApplicationException ex =
        DisplayFormatResource.mapWriteFailure(new IllegalArgumentException("name is required"));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void mapWriteFailureIllegalStateIs500EvenIfMessageContainsLock() {
    IllegalStateException ise = new IllegalStateException("Failed to map display format");
    WebApplicationException mapped = DisplayFormatResource.mapWriteFailure(ise);
    assertEquals(500, mapped.getResponse().getStatus());
    assertSame(ise, mapped.getCause());

    WebApplicationException lockText =
        DisplayFormatResource.mapWriteFailure(
            new IllegalStateException("object is not locked"));
    assertEquals(500, lockText.getResponse().getStatus());
  }
}
