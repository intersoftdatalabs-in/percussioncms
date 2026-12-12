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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import tools.jackson.databind.ObjectMapper;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.UriInfo;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URI;
import java.util.List;
import org.apache.cxf.jaxrs.ext.multipart.Attachment;
import org.apache.cxf.jaxrs.ext.multipart.ContentDisposition;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class ContentTypesResourceIconUploadTest {

  @Mock private IContentTypesAdaptor adaptor;
  @Mock private UriInfo uriInfo;
  private ContentTypesResource resource;

  @BeforeEach
  void setUp() {
    resource = new ContentTypesResource(adaptor);
    resource.setUriInfo(uriInfo);
  }

  @Test
  void uploadIcon_returnsUpdatedIcon() throws Exception {
    when(uriInfo.getBaseUri()).thenReturn(URI.create("http://localhost/Rhythmyx/rest/"));
    Attachment att = mock(Attachment.class);
    when(att.getContentDisposition())
        .thenReturn(new ContentDisposition("form-data; name=\"file\"; filename=\"custom.png\""));
    when(att.getObject(InputStream.class))
        .thenReturn(new ByteArrayInputStream(new byte[] {(byte) 0x89, 0x50, 0x4E, 0x47}));
    when(adaptor.uploadContentTypeIcon(any(), eq("percPage"), eq("custom.png"), any()))
        .thenReturn(new ContentTypeIcon(ContentTypeIcon.SOURCE_SPECIFIED, "custom.png"));

    ContentTypeIcon out = resource.uploadContentTypeIcon("percPage", List.of(att));

    assertEquals(ContentTypeIcon.SOURCE_SPECIFIED, out.getSource());
    assertEquals("custom.png", out.getValue());
    verify(adaptor).uploadContentTypeIcon(any(), eq("percPage"), eq("custom.png"), any());
  }

  @Test
  void uploadIcon_missingAttachment_throws400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.uploadContentTypeIcon("percPage", List.of()));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  void uploadIcon_missingFilename_throws400() {
    Attachment att = mock(Attachment.class);
    when(att.getContentDisposition()).thenReturn(new ContentDisposition("form-data; name=\"file\""));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.uploadContentTypeIcon("percPage", List.of(att)));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  void uploadIcon_lockConflict_throws409() throws Exception {
    when(uriInfo.getBaseUri()).thenReturn(URI.create("http://localhost/Rhythmyx/rest/"));
    Attachment att = mock(Attachment.class);
    when(att.getContentDisposition())
        .thenReturn(new ContentDisposition("form-data; name=\"file\"; filename=\"custom.png\""));
    when(att.getObject(InputStream.class)).thenReturn(new ByteArrayInputStream(new byte[] {1, 2}));
    when(adaptor.uploadContentTypeIcon(any(), eq("percPage"), eq("custom.png"), any()))
        .thenThrow(new ContentTypeDesignLockException("Lock required"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.uploadContentTypeIcon("percPage", List.of(att)));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  void contentTypeField_cd05PropertiesRoundTripJson() throws Exception {
    ContentTypeField field = new ContentTypeField();
    field.setName("summary");
    field.setStorageSize("255");
    field.setDefaultValue("Untitled");
    field.setMimeTypeMode("fromSelection");
    field.setMimeTypeValue("text/plain");
    field.setMnemonic("S");
    field.setErrorLabel("Summary is invalid");
    field.setShowInSummary(true);
    field.setShowInPreview(false);
    field.setShowClearBinary(true);
    field.setIncludeInMultiFieldQuery(true);

    ObjectMapper mapper = new ObjectMapper();
    String json = mapper.writeValueAsString(field);
    ContentTypeField read = mapper.readValue(json, ContentTypeField.class);

    assertEquals("summary", read.getName());
    assertEquals("255", read.getStorageSize());
    assertEquals("Untitled", read.getDefaultValue());
    assertEquals("fromSelection", read.getMimeTypeMode());
    assertEquals("text/plain", read.getMimeTypeValue());
    assertEquals("S", read.getMnemonic());
    assertEquals("Summary is invalid", read.getErrorLabel());
    assertTrue(read.getShowInSummary());
    assertEquals(Boolean.FALSE, read.getShowInPreview());
    assertTrue(read.getShowClearBinary());
    assertTrue(read.getIncludeInMultiFieldQuery());
  }
}
