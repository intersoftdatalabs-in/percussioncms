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
package com.percussion.sitemanage.importer.theme;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.data.PSAbstractAssetRequest.AssetType;
import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.IPSItemSummary;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Upload conflict helpers added to {@code PSAssetCreator} for issue #9918 (parent #4530):
 * duplicate-name lookup path normalization, in-place binary overwrite, and conflict-mode parsing.
 */
class PSAssetCreatorUploadTest {

  private PSAssetCreator creator;
  private IPSFolderHelper folderHelper;
  private IPSAssetService assetService;
  private IPSItemWorkflowService workflowService;

  @BeforeEach
  void setUp() {
    creator = new PSAssetCreator();
    folderHelper = mock(IPSFolderHelper.class);
    assetService = mock(IPSAssetService.class);
    workflowService = mock(IPSItemWorkflowService.class);
    creator.setFolderHelper(folderHelper);
    creator.setAssetService(assetService);
    creator.setItemWorkflowService(workflowService);
  }

  private static PSAsset asset(String id, String name, String type) {
    PSAsset asset = new PSAsset();
    asset.setId(id);
    asset.setName(name);
    asset.setType(type);
    return asset;
  }

  @Test
  void conflictModeParsesSupportedValuesAndRejectsUnknown() {
    assertEquals(
        PSAssetCreator.UploadConflictMode.UNIQUIFY,
        PSAssetCreator.UploadConflictMode.fromParam(null));
    assertEquals(
        PSAssetCreator.UploadConflictMode.UNIQUIFY,
        PSAssetCreator.UploadConflictMode.fromParam("  "));
    assertEquals(
        PSAssetCreator.UploadConflictMode.UNIQUIFY,
        PSAssetCreator.UploadConflictMode.fromParam("uniquify"));
    assertEquals(
        PSAssetCreator.UploadConflictMode.SKIP,
        PSAssetCreator.UploadConflictMode.fromParam(" SKIP "));
    assertEquals(
        PSAssetCreator.UploadConflictMode.OVERWRITE,
        PSAssetCreator.UploadConflictMode.fromParam("Overwrite"));
    assertEquals(
        PSAssetCreator.UploadConflictMode.ERROR,
        PSAssetCreator.UploadConflictMode.fromParam("error"));
    assertNull(PSAssetCreator.UploadConflictMode.fromParam("replace"));
  }

  @Test
  void findExistingAssetNormalizesFinderFolderAndReturnsLoadedAsset() throws Exception {
    IPSItemSummary summary = mock(IPSItemSummary.class);
    PSAsset existing = asset("1", "dup.txt", "percFileAsset");
    when(folderHelper.findItem("//Folders/$System$/Assets/uploads/dup.txt"))
        .thenReturn(summary);
    when(summary.getId()).thenReturn("1");
    when(assetService.load("1", true)).thenReturn(existing);

    PSAsset found = creator.findExistingAsset("/Assets/uploads/", "dup.txt");

    assertSame(existing, found);
    verify(folderHelper).findItem("//Folders/$System$/Assets/uploads/dup.txt");
  }

  @Test
  void findExistingAssetWithoutTrailingSlashUsesSamePath() throws Exception {
    when(folderHelper.findItem("//Folders/$System$/Assets/uploads/dup.txt"))
        .thenReturn(null);

    assertNull(creator.findExistingAsset("/Assets/uploads", "dup.txt"));
    verify(assetService, never()).load(any(), anyBoolean());
  }

  @Test
  void stripTrailingSlashesMatchesFormerRegexSemanticsWithoutRegex() {
    // No trailing slash: unchanged.
    assertEquals("/Assets/uploads", PSAssetCreator.stripTrailingSlashes("/Assets/uploads"));
    // Single trailing slash.
    assertEquals("/Assets/uploads", PSAssetCreator.stripTrailingSlashes("/Assets/uploads/"));
    // Multiple trailing slashes.
    assertEquals("/Assets/uploads", PSAssetCreator.stripTrailingSlashes("/Assets/uploads///"));
    // Root "/" strips to "" (findExistingAsset maps that back to "/").
    assertEquals("", PSAssetCreator.stripTrailingSlashes("/"));
    // All-slashes string strips to "".
    assertEquals("", PSAssetCreator.stripTrailingSlashes("////"));
    // Empty and null stay empty (never null).
    assertEquals("", PSAssetCreator.stripTrailingSlashes(""));
    assertEquals("", PSAssetCreator.stripTrailingSlashes(null));
    // Interior/leading slashes are untouched.
    assertEquals("//Folders/$System$/Assets/uploads", PSAssetCreator.stripTrailingSlashes("//Folders/$System$/Assets/uploads/"));
  }

  @Test
  void findExistingAssetMultipleTrailingSlashesUsesSamePath() throws Exception {
    when(folderHelper.findItem("//Folders/$System$/Assets/uploads/dup.txt")).thenReturn(null);

    assertNull(creator.findExistingAsset("/Assets/uploads///", "dup.txt"));
    verify(folderHelper).findItem("//Folders/$System$/Assets/uploads/dup.txt");
  }

  @Test
  void findExistingAssetBlankNameReturnsNullWithoutLookup() throws Exception {
    assertNull(creator.findExistingAsset("/Assets/uploads/", "  "));
  }

  @Test
  void findExistingAssetWrapsLookupFailure() throws Exception {
    when(folderHelper.findItem(any()))
        .thenThrow(new IllegalStateException("boom"));

    assertThrows(
        IPSAssetService.PSAssetServiceException.class,
        () -> creator.findExistingAsset("/Assets/uploads/", "dup.txt"));
  }

  @Test
  void overwriteAssetUpdatesInPlaceAndChecksInWithoutApproval() throws Exception {
    PSAsset updated = asset("1", "dup.txt", "percFileAsset");
    when(assetService.updateAsset(eq("1"), any(), eq(true))).thenReturn(updated);
    InputStream in = mock(InputStream.class);

    PSAsset result =
        creator.overwriteAsset(
            "/Assets/uploads/", "1", AssetType.FILE, in, "dup.txt", false);

    assertSame(updated, result);
    verify(assetService).updateAsset(eq("1"), any(), eq(true));
    verify(workflowService).checkIn("1");
    verify(workflowService, never())
        .transition(any(), eq(IPSItemWorkflowService.TRANSITION_TRIGGER_APPROVE));
    verify(in).close();
  }

  @Test
  void overwriteAssetAppliesApprovalWhenRequested() throws Exception {
    PSAsset updated = asset("1", "dup.txt", "percFileAsset");
    when(assetService.updateAsset(eq("1"), any(), eq(true))).thenReturn(updated);

    creator.overwriteAsset(
        "/Assets/uploads/",
        "1",
        AssetType.FILE,
        new ByteArrayInputStream("payload".getBytes()),
        "dup.txt",
        true);

    verify(workflowService)
        .transition("1", IPSItemWorkflowService.TRANSITION_TRIGGER_APPROVE);
    verify(workflowService).checkIn("1");
    assertTrue(updated.getType().equals("percFileAsset"));
  }
}
