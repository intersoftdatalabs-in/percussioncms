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
package com.percussion.assetmanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.data.PSAbstractAssetRequest.AssetType;
import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.sitemanage.importer.theme.PSAssetCreator;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.Part;
import java.io.ByteArrayInputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Duplicate-name conflict handling for {@code PSAssetUploadServlet} (#9918, parent #4530).
 *
 * <p>Covers the additive {@code conflictMode} form contract ({@code uniquify} default, {@code
 * skip}, {@code overwrite}, {@code error}) so the Content Explorer upload dialog can report
 * duplicate names instead of silently renaming them.</p>
 */
@ExtendWith(MockitoExtension.class)
class PSAssetUploadServletConflictTest {

  private static final String FOLDER = "/Assets/uploads/";
  private static final String FILE_NAME = "dup.txt";

  private StringWriter body;
  private HttpServletResponse response;
  private HttpServletRequest request;
  private PSAssetCreator creator;
  private Part part;

  @BeforeEach
  void setUp() throws Exception {
    body = new StringWriter();
    response = mock(HttpServletResponse.class);
    when(response.getWriter()).thenReturn(new PrintWriter(body));
    request = mock(HttpServletRequest.class);
    creator = mock(PSAssetCreator.class);
    part = mock(Part.class);
    lenient()
        .when(part.getHeader("content-disposition"))
        .thenReturn("form-data; name=\"file\"; filename=\"" + FILE_NAME + "\"");
    lenient()
        .when(part.getInputStream())
        .thenAnswer(
            inv ->
                new ByteArrayInputStream(
                    "payload".getBytes(StandardCharsets.UTF_8)));
    lenient().when(request.getParts()).thenReturn(List.of(part));
    lenient().when(request.getParameter("folder")).thenReturn(FOLDER);
    lenient().when(request.getParameter("assetType")).thenReturn("file");
  }

  private static PSAsset asset(String id, String name, String type) {
    PSAsset asset = new PSAsset();
    asset.setId(id);
    asset.setName(name);
    asset.setType(type);
    return asset;
  }

  private void post(String conflictMode) throws Exception {
    lenient()
        .when(request.getParameter(PSAssetUploadServlet.CONFLICT_MODE_PARAM))
        .thenReturn(conflictMode);
    new PSAssetUploadServlet(creator).doPost(request, response);
  }

  private static Part textPart(String name, String value) throws Exception {
    Part textPart = mock(Part.class);
    lenient()
        .when(textPart.getHeader("content-disposition"))
        .thenReturn("form-data; name=\"" + name + "\"");
    lenient()
        .when(textPart.getInputStream())
        .thenAnswer(
            inv -> new ByteArrayInputStream(value.getBytes(StandardCharsets.UTF_8)));
    return textPart;
  }

  @Test
  void missingConflictMode_keepsLegacyUniquifyBehavior() throws Exception {
    when(creator.createAsset(
            eq(FOLDER), eq(AssetType.FILE), any(), eq(FILE_NAME), any(), anyBoolean(), anyBoolean()))
        .thenReturn(asset("1", FILE_NAME, "percFileAsset"));

    post(null);

    verify(creator, never()).findExistingAsset(anyString(), anyString());
    verify(creator)
        .createAsset(
            eq(FOLDER), eq(AssetType.FILE), any(), eq(FILE_NAME), any(), anyBoolean(), anyBoolean());
    assertTrue(body.toString().contains("\"result\":\"" + FILE_NAME + "\""));
    verify(response, never()).setStatus(HttpServletResponse.SC_CONFLICT);
  }

  @Test
  void errorModeExistingItem_returns409ConflictWithoutCreating() throws Exception {
    when(creator.findExistingAsset(FOLDER, FILE_NAME))
        .thenReturn(asset("1", FILE_NAME, "percFileAsset"));

    post("error");

    verify(response).setStatus(HttpServletResponse.SC_CONFLICT);
    verify(creator, never())
        .createAsset(
            anyString(), any(), any(), anyString(), any(), anyBoolean(), anyBoolean());
    verify(creator, never())
        .overwriteAsset(
            anyString(), anyString(), any(), any(), anyString(), anyBoolean());
    String json = body.toString();
    assertTrue(json.contains("\"conflict\":true"), json);
    assertTrue(json.contains("\"existingName\":\"" + FILE_NAME + "\""), json);
    assertTrue(json.contains("\"error\":\"An item named " + FILE_NAME), json);
  }

  @Test
  void skipModeExistingItem_reportsSkippedAndDoesNotCreate() throws Exception {
    when(creator.findExistingAsset(FOLDER, FILE_NAME))
        .thenReturn(asset("1", FILE_NAME, "percFileAsset"));

    post("skip");

    verify(creator, never())
        .createAsset(
            anyString(), any(), any(), anyString(), any(), anyBoolean(), anyBoolean());
    verify(response, never()).setStatus(HttpServletResponse.SC_CONFLICT);
    String json = body.toString();
    assertTrue(json.contains("\"skipped\":true"), json);
    assertTrue(json.contains("\"conflict\":true"), json);
    assertTrue(json.contains("\"result\":\"" + FILE_NAME + "\""), json);
  }

  @Test
  void skipModeNoExistingItem_createsAsset() throws Exception {
    when(creator.findExistingAsset(FOLDER, FILE_NAME)).thenReturn(null);
    when(creator.createAsset(
            eq(FOLDER), eq(AssetType.FILE), any(), eq(FILE_NAME), any(), anyBoolean(), anyBoolean()))
        .thenReturn(asset("2", FILE_NAME, "percFileAsset"));

    post("skip");

    verify(creator)
        .createAsset(
            eq(FOLDER), eq(AssetType.FILE), any(), eq(FILE_NAME), any(), anyBoolean(), anyBoolean());
    assertFalse(body.toString().contains("\"skipped\":true"));
    assertTrue(body.toString().contains("\"result\":\"" + FILE_NAME + "\""));
  }

  @Test
  void overwriteModeExistingBinaryAsset_updatesInPlace() throws Exception {
    when(creator.findExistingAsset(FOLDER, FILE_NAME))
        .thenReturn(asset("1", FILE_NAME, "percFileAsset"));
    when(creator.overwriteAsset(
            eq(FOLDER), eq("1"), eq(AssetType.FILE), any(), eq(FILE_NAME), eq(false)))
        .thenReturn(asset("1", FILE_NAME, "percFileAsset"));

    post("overwrite");

    verify(creator)
        .overwriteAsset(
            eq(FOLDER), eq("1"), eq(AssetType.FILE), any(), eq(FILE_NAME), eq(false));
    verify(creator, never())
        .createAsset(
            anyString(), any(), any(), anyString(), any(), anyBoolean(), anyBoolean());
    verify(response, never()).setStatus(HttpServletResponse.SC_CONFLICT);
    assertTrue(body.toString().contains("\"overwritten\":true"));
  }

  @Test
  void overwriteModeMismatchedIncomingType_derivesTypeFromExistingImageAsset() throws Exception {
    // Incoming classification is "file" (setup) but the existing asset is an image:
    // the overwrite must use IMAGE so updateBinaryAsset writes the "img" fieldBase,
    // not "item_file_attachment" (which would silently no-op) — #9940 Codex [P2].
    when(creator.findExistingAsset(FOLDER, FILE_NAME))
        .thenReturn(asset("1", FILE_NAME, "percImageAsset"));
    when(creator.overwriteAsset(
            eq(FOLDER), eq("1"), eq(AssetType.IMAGE), any(), eq(FILE_NAME), eq(false)))
        .thenReturn(asset("1", FILE_NAME, "percImageAsset"));

    post("overwrite");

    verify(creator)
        .overwriteAsset(eq(FOLDER), eq("1"), eq(AssetType.IMAGE), any(), eq(FILE_NAME), eq(false));
    verify(response, never()).setStatus(HttpServletResponse.SC_CONFLICT);
    assertTrue(body.toString().contains("\"overwritten\":true"));
  }

  @Test
  void overwriteModeMismatchedIncomingImage_derivesTypeFromExistingFileAsset() throws Exception {
    lenient().when(request.getParameter("assetType")).thenReturn("image");
    when(creator.findExistingAsset(FOLDER, FILE_NAME))
        .thenReturn(asset("1", FILE_NAME, "percFileAsset"));
    when(creator.overwriteAsset(
            eq(FOLDER), eq("1"), eq(AssetType.FILE), any(), eq(FILE_NAME), eq(false)))
        .thenReturn(asset("1", FILE_NAME, "percFileAsset"));

    post("overwrite");

    verify(creator)
        .overwriteAsset(eq(FOLDER), eq("1"), eq(AssetType.FILE), any(), eq(FILE_NAME), eq(false));
    assertTrue(body.toString().contains("\"overwritten\":true"));
  }

  @Test
  void overwriteModeNonBinaryIncomingType_returns409Explicitly() throws Exception {
    // A non-binary extracted classification (html) cannot replace binary contents:
    // surface an explicit conflict instead of a silent no-op or a downstream 500.
    lenient().when(request.getParameter("assetType")).thenReturn("html");
    when(creator.findExistingAsset(FOLDER, FILE_NAME))
        .thenReturn(asset("1", FILE_NAME, "percFileAsset"));

    post("overwrite");

    verify(response).setStatus(HttpServletResponse.SC_CONFLICT);
    verify(creator, never())
        .overwriteAsset(anyString(), anyString(), any(), any(), anyString(), anyBoolean());
    verify(creator, never())
        .createAsset(anyString(), any(), any(), anyString(), any(), anyBoolean(), anyBoolean());
    assertTrue(body.toString().contains("\"conflict\":true"));
  }

  @Test
  void overwriteModeExistingNonBinaryItem_returns409Conflict() throws Exception {
    when(creator.findExistingAsset(FOLDER, FILE_NAME))
        .thenReturn(asset("9", FILE_NAME, "percPage"));

    post("overwrite");

    verify(response).setStatus(HttpServletResponse.SC_CONFLICT);
    verify(creator, never())
        .overwriteAsset(
            anyString(), anyString(), any(), any(), anyString(), anyBoolean());
    verify(creator, never())
        .createAsset(
            anyString(), any(), any(), anyString(), any(), anyBoolean(), anyBoolean());
    assertTrue(body.toString().contains("\"conflict\":true"));
  }

  @Test
  void unsupportedConflictMode_returns400WithoutTouchingCreator() throws Exception {
    post("bogus");

    verify(response).setStatus(HttpServletResponse.SC_BAD_REQUEST);
    verify(creator, never()).findExistingAsset(anyString(), anyString());
    verify(creator, never())
        .createAsset(
            anyString(), any(), any(), anyString(), any(), anyBoolean(), anyBoolean());
  }

  @Test
  void readsFolderAndConflictModeFromMultipartTextParts() throws Exception {
    Part folderPart = textPart("folder", "/Assets/custom/");
    Part modePart = textPart("conflictMode", "skip");
    lenient().when(request.getParts()).thenReturn(List.of(part, folderPart, modePart));
    lenient().when(request.getParameter("folder")).thenReturn("/Assets/uploads/");
    lenient()
        .when(request.getParameter(PSAssetUploadServlet.CONFLICT_MODE_PARAM))
        .thenReturn(null);
    when(creator.findExistingAsset("/Assets/custom/", FILE_NAME))
        .thenReturn(asset("1", FILE_NAME, "percFileAsset"));

    new PSAssetUploadServlet(creator).doPost(request, response);

    verify(creator).findExistingAsset("/Assets/custom/", FILE_NAME);
    verify(creator, never())
        .createAsset(
            anyString(), any(), any(), anyString(), any(), anyBoolean(), anyBoolean());
    assertTrue(body.toString().contains("\"skipped\":true"));
  }
}
