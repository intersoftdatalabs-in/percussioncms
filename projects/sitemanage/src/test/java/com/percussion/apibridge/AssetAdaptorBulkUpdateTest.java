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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.redirect.service.IPSRedirectService;
import com.percussion.rest.Status;
import com.percussion.rest.errors.AssetNotFoundException;
import com.percussion.rest.errors.NotAuthorizedException;
import com.percussion.rest.errors.RestErrorCode;
import com.percussion.rest.errors.RestExceptionBase;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.widgets.image.services.ImageCacheManager;
import com.percussion.widgets.image.services.ImageResizeManager;
import jakarta.ws.rs.core.Response;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
class AssetAdaptorBulkUpdateTest {

  private static final URI BASE = URI.create("http://localhost/rest");
  private static final String IMAGE_ID = "1-101-100";
  private static final String FILE_ID = "1-101-200";

  private IPSAssetService assetService;
  private IPSWorkflowHelper workflowHelper;
  private IPSItemWorkflowService itemWorkflowService;
  private IPSUserService userService;
  private AssetAdaptor adaptor;

  @BeforeEach
  void setUp() throws Exception {
    IPSAssetDao assetDao = mock(IPSAssetDao.class);
    IPSWorkflowService workflowService = mock(IPSWorkflowService.class);
    workflowHelper = mock(IPSWorkflowHelper.class);
    assetService = mock(IPSAssetService.class);
    userService = mock(IPSUserService.class);
    itemWorkflowService = mock(IPSItemWorkflowService.class);
    IPSIdMapper idMapper = mock(IPSIdMapper.class);
    PSCurrentUser admin = new PSCurrentUser();
    admin.setName("admin1");
    when(userService.getCurrentUser()).thenReturn(admin);
    when(userService.isAdminUser("admin1")).thenReturn(true);
    adaptor =
        new AssetAdaptor(
            assetDao,
            workflowService,
            workflowHelper,
            assetService,
            userService,
            itemWorkflowService,
            idMapper,
            mock(ImageCacheManager.class),
            mock(ImageResizeManager.class),
            mock(IPSRedirectService.class),
            mock(IPSSiteDataService.class));
  }

  private static PSAsset asset(String id, String type, String alt, String title, String linkTitle) {
    PSAsset asset = new PSAsset();
    asset.setId(id);
    asset.setName("asset-" + id);
    asset.setType(type);
    asset.getFields().put("alttext", alt);
    asset.getFields().put("displaytitle", title);
    asset.getFields().put("resource_link_title", linkTitle);
    return asset;
  }

  private static InputStream csv(String content) {
    return new ByteArrayInputStream(content.getBytes(StandardCharsets.UTF_8));
  }

  @Test
  void bulkupdateImageAssets_updatesChangedFieldsAndChecksOutThenIn() throws Exception {
    PSAsset image = asset(IMAGE_ID, "percImageAsset", "old alt", "Old Title", "Old Link");
    when(assetService.load(IMAGE_ID)).thenReturn(image);
    when(workflowHelper.isCheckedOutToCurrentUser(IMAGE_ID)).thenReturn(false, true);
    String report =
        "GUID,ALT TEXT,TITLE,LINK TITLE,BULK ACTION\r\n"
            + IMAGE_ID
            + ",New alt,\"New, Title\",New Link,UPDATE\r\n";

    Status status = adaptor.bulkupdateImageAssets(BASE, csv(report));

    assertEquals(200, status.getStatusCode());
    assertEquals("Updated 1 asset(s); skipped 0 row(s)", status.getMessage());
    assertEquals("New alt", image.getFields().get("alttext"));
    assertEquals("New, Title", image.getFields().get("displaytitle"));
    assertEquals("New Link", image.getFields().get("resource_link_title"));
    verify(itemWorkflowService).forceCheckOut(IMAGE_ID);
    verify(assetService).save(image);
    verify(itemWorkflowService).checkIn(IMAGE_ID);
  }

  @Test
  void bulkupdateNonADACompliantImages_updatesAltTextWithoutForceCheckout() throws Exception {
    PSAsset image = asset(IMAGE_ID, "percImageAsset", "bad alt", "Title", "Link");
    when(assetService.load(IMAGE_ID)).thenReturn(image);
    when(workflowHelper.isCheckedOutToCurrentUser(IMAGE_ID)).thenReturn(true);
    String report =
        "GUID,ALT TEXT,TITLE,LINK TITLE,BULK ACTION\n"
            + IMAGE_ID
            + ",good alt,Title,Link,UPDATE\n";

    Status status = adaptor.bulkupdateNonADACompliantImages(BASE, csv(report));

    assertEquals("Updated 1 asset(s); skipped 0 row(s)", status.getMessage());
    assertEquals("good alt", image.getFields().get("alttext"));
    assertEquals("Title", image.getFields().get("displaytitle"));
    verify(itemWorkflowService, never()).forceCheckOut(anyString());
    verify(itemWorkflowService).checkIn(IMAGE_ID);
  }

  @Test
  void bulkupdateFileAssets_updatesFileReportColumnsAndKeepsLinkTitle() throws Exception {
    PSAsset file = asset(FILE_ID, "percFileAsset", "old alt", "Old File", "keep link");
    when(assetService.load(FILE_ID)).thenReturn(file);
    when(workflowHelper.isCheckedOutToCurrentUser(FILE_ID)).thenReturn(true);
    String report =
        "GUID,ALT TEXT,TITLE,BULK ACTION\r\n" + FILE_ID + ",File alt,File Title,UPDATE\r\n";

    Status status = adaptor.bulkupdateFileAssets(BASE, csv(report));

    assertEquals("Updated 1 asset(s); skipped 0 row(s)", status.getMessage());
    assertEquals("File alt", file.getFields().get("alttext"));
    assertEquals("File Title", file.getFields().get("displaytitle"));
    assertEquals("keep link", file.getFields().get("resource_link_title"));
    verify(assetService).save(file);
  }

  @Test
  void bulkupdateNonADACompliantFiles_updatesAlternateReportEndpoint() throws Exception {
    PSAsset file = asset(FILE_ID, "percFileAsset", "old alt", "Old File", "keep link");
    when(assetService.load(FILE_ID)).thenReturn(file);
    when(workflowHelper.isCheckedOutToCurrentUser(FILE_ID)).thenReturn(true);
    String report = "GUID,ALT TEXT,TITLE,BULK ACTION\r\n" + FILE_ID + ",Fixed alt,,UPDATE\r\n";

    Status status = adaptor.bulkupdateNonADACompliantFiles(BASE, csv(report));

    assertEquals("Updated 1 asset(s); skipped 0 row(s)", status.getMessage());
    assertEquals("Fixed alt", file.getFields().get("alttext"));
    verify(assetService).save(file);
  }

  @Test
  void bulkUpdate_skipsRowsMarkedSkipWithoutLoadingAsset() {
    String report =
        "GUID,ALT TEXT,TITLE,LINK TITLE,BULK ACTION\n" + IMAGE_ID + ",new alt,new title,new link,SKIP\n";

    Status status = adaptor.bulkupdateImageAssets(BASE, csv(report));

    assertEquals("Updated 0 asset(s); skipped 1 row(s)", status.getMessage());
    verifyNoInteractions(assetService);
  }

  @Test
  void bulkUpdate_unchangedValuesSkipCheckoutAndSave() throws Exception {
    PSAsset image = asset(IMAGE_ID, "percImageAsset", "same alt", "Same Title", "Same Link");
    when(assetService.load(IMAGE_ID)).thenReturn(image);
    String report =
        "GUID,ALT TEXT,TITLE,LINK TITLE,BULK ACTION\n"
            + IMAGE_ID
            + ",same alt,Same Title,Same Link,UPDATE\n";

    Status status = adaptor.bulkupdateImageAssets(BASE, csv(report));

    assertEquals("Updated 0 asset(s); skipped 1 row(s)", status.getMessage());
    verify(workflowHelper, never()).isCheckedOutToCurrentUser(anyString());
    verify(assetService, never()).save(any());
  }

  @Test
  void bulkUpdate_blankCsvFieldClearsStoredValue() throws Exception {
    PSAsset image = asset(IMAGE_ID, "percImageAsset", "old alt", "Title", "Link");
    when(assetService.load(IMAGE_ID)).thenReturn(image);
    when(workflowHelper.isCheckedOutToCurrentUser(IMAGE_ID)).thenReturn(true);
    String report = "GUID,ALT TEXT,TITLE,LINK TITLE,BULK ACTION\n" + IMAGE_ID + ",,,,UPDATE\n";

    Status status = adaptor.bulkupdateImageAssets(BASE, csv(report));

    assertEquals("Updated 1 asset(s); skipped 0 row(s)", status.getMessage());
    assertNull(image.getFields().get("alttext"));
    verify(assetService).save(image);
  }

  @Test
  void bulkUpdate_nonAdminIsForbidden() {
    when(userService.isAdminUser("admin1")).thenReturn(false);
    String report = "GUID,ALT TEXT,BULK ACTION\n" + IMAGE_ID + ",x,UPDATE\n";

    assertThrows(
        NotAuthorizedException.class, () -> adaptor.bulkupdateImageAssets(BASE, csv(report)));
    verifyNoInteractions(assetService);
  }

  @Test
  void bulkUpdate_malformedCsvIsBadRequest() {
    RestExceptionBase ex =
        assertThrows(
            RestExceptionBase.class,
            () -> adaptor.bulkupdateImageAssets(BASE, csv("ALT TEXT,TITLE\nx,y\n")));

    assertEquals(RestErrorCode.OTHER, ex.getErrorCode());
    assertEquals(Response.Status.BAD_REQUEST, ex.getStatus());
    assertTrue(ex.getMessage().contains("GUID"));
    verifyNoInteractions(assetService);
  }

  @Test
  void bulkUpdate_nullUploadIsBadRequest() {
    RestExceptionBase ex =
        assertThrows(
            RestExceptionBase.class, () -> adaptor.bulkupdateFileAssets(BASE, null));

    assertEquals(Response.Status.BAD_REQUEST, ex.getStatus());
    verifyNoInteractions(assetService);
  }

  @Test
  void bulkUpdate_wrongAssetTypeForReportIsBadRequest() throws Exception {
    PSAsset file = asset(FILE_ID, "percFileAsset", "alt", "title", "link");
    when(assetService.load(FILE_ID)).thenReturn(file);
    String report = "GUID,ALT TEXT,BULK ACTION\n" + FILE_ID + ",new alt,UPDATE\n";

    RestExceptionBase ex =
        assertThrows(
            RestExceptionBase.class, () -> adaptor.bulkupdateImageAssets(BASE, csv(report)));

    assertEquals(RestErrorCode.INVALID_ASSET_TYPE, ex.getErrorCode());
    assertEquals(Response.Status.BAD_REQUEST, ex.getStatus());
    assertTrue(ex.getMessage().contains("percImageAsset"));
    verify(assetService, never()).save(any());
  }

  @Test
  void bulkUpdate_missingAssetThrowsNotFound() throws Exception {
    when(assetService.load(IMAGE_ID)).thenReturn(null);
    String report = "GUID,ALT TEXT,BULK ACTION\n" + IMAGE_ID + ",new alt,UPDATE\n";

    AssetNotFoundException ex =
        assertThrows(
            AssetNotFoundException.class, () -> adaptor.bulkupdateImageAssets(BASE, csv(report)));

    assertEquals(Response.Status.NOT_FOUND, ex.getStatus());
    assertTrue(ex.getDetailMessage().contains(IMAGE_ID));
  }

  @Test
  void bulkUpdate_saveFailureIsStructuredServerError() throws Exception {
    PSAsset image = asset(IMAGE_ID, "percImageAsset", "old alt", "Title", "Link");
    when(assetService.load(IMAGE_ID)).thenReturn(image);
    when(workflowHelper.isCheckedOutToCurrentUser(IMAGE_ID)).thenReturn(true);
    doThrow(new PSDataServiceException("db down")).when(assetService).save(any());
    String report = "GUID,ALT TEXT,BULK ACTION\n" + IMAGE_ID + ",new alt,UPDATE\n";

    RestExceptionBase ex =
        assertThrows(
            RestExceptionBase.class, () -> adaptor.bulkupdateImageAssets(BASE, csv(report)));

    assertEquals(Response.Status.INTERNAL_SERVER_ERROR, ex.getStatus());
    assertTrue(ex.getMessage().contains("Unable to update asset"));
    verify(itemWorkflowService, never()).checkIn(anyString());
  }

  @Test
  void assetImport_alwaysThrowsUnsupportedOperationException() {
    UnsupportedOperationException ex =
        assertThrows(
            UnsupportedOperationException.class,
            () ->
                adaptor.assetImport(
                    BASE, "os-folder", "/Assets/import", false, false, false));

    assertTrue(ex.getMessage().contains("assetImport is not supported"));
  }

  @Test
  void previewAssetImport_returnsStructured501UnsupportedError() {
    RestExceptionBase ex =
        assertThrows(
            RestExceptionBase.class,
            () ->
                adaptor.previewAssetImport(
                    BASE, "os-folder", "/Assets/import", false, false, false));

    assertEquals(Response.Status.NOT_IMPLEMENTED.getStatusCode(), ex.getStatus().getStatusCode());
    assertEquals(RestErrorCode.OTHER, ex.getErrorCode());
    assertTrue(ex.getDetailMessage().contains("previewAssetImport is not supported"));
    assertTrue(ex.getDetailMessage().contains("POST /rest/assets/binary"));
  }
}
