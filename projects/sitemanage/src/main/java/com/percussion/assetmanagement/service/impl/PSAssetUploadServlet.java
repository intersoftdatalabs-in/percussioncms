/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
// REFACTORED: CP-JAVA11

package com.percussion.assetmanagement.service.impl;

import com.percussion.assetmanagement.data.PSAbstractAssetRequest.AssetType;
import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.security.SecureStringUtils;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.share.service.exception.PSExtractHTMLException;
import com.percussion.sitemanage.importer.theme.PSAssetCreator;
import jakarta.servlet.ServletException;
import jakarta.servlet.annotation.MultipartConfig;
import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.Part;
import java.io.IOException;
import java.io.InputStream;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.codehaus.jettison.json.JSONObject;

/**
 * Servlet responsible for uploading a file and creating an asset from it. It will check-in the
 * asset after creation.
 *
 * <p>Optional form parameter {@code conflictMode} controls what happens when the target folder
 * already has an item with the uploaded file name (#9918, parent #4530): {@code uniquify} (default,
 * legacy server-side rename), {@code skip} (HTTP 200 with {@code skipped}/{@code conflict}), {@code
 * overwrite} (replace the existing binary asset file), or {@code error} (HTTP 409 with {@code
 * conflict}).</p>
 */
@WebServlet("/assetUploadServlet")
@MultipartConfig
public class PSAssetUploadServlet extends HttpServlet {

  private static final long serialVersionUID = 1L;

  /** Optional upload form parameter selecting duplicate-name conflict handling. */
  public static final String CONFLICT_MODE_PARAM = "conflictMode";

  /** Existing asset content types that support binary overwrite. */
  private static final Set<String> OVERWRITABLE_TYPES =
      Set.of("percFileAsset", "percImageAsset");

  private static final Logger logger = LogManager.getLogger("PSAssetUploadServlet");

  /** Runtime collaborator — not part of servlet Java serialization. */
  private transient PSAssetCreator assetCreator = new PSAssetCreator();

  /** Servlet container constructor. */
  public PSAssetUploadServlet() {}

  /** Test constructor injecting the asset creator collaborator. */
  PSAssetUploadServlet(PSAssetCreator assetCreator) {
    this.assetCreator = assetCreator;
  }

  /** Utility method to get file name from HTTP header content-disposition. */
  private static String getFileName(Part part) {
    var contentDisp = part.getHeader("content-disposition");
    if (contentDisp == null) {
      return "";
    }
    logger.debug("content-disposition header={}", contentDisp);
    var tokens = contentDisp.split(";");
    for (var token : tokens) {
      if (token.trim().startsWith("filename")) {
        return token.substring(token.indexOf("=") + 2, token.length() - 1);
      }
    }
    return "";
  }

  /** Returns the multipart form field name from content-disposition, or {@code null}. */
  private static String getFormFieldName(Part part) {
    String contentDisp = part.getHeader("content-disposition");
    if (contentDisp == null) {
      return null;
    }
    for (String token : contentDisp.split(";")) {
      String trimmed = token.trim();
      if (trimmed.startsWith("name=")) {
        String value = trimmed.substring("name=".length()).trim();
        if (value.length() >= 2 && value.startsWith("\"") && value.endsWith("\"")) {
          value = value.substring(1, value.length() - 1);
        }
        return value;
      }
    }
    return null;
  }

  /**
   * Reads non-file multipart text fields. Jetty only exposes multipart form fields through the
   * parsed {@link Part}s (not {@link HttpServletRequest#getParameter(String)}), so the upload
   * parameters (folder, assetType, conflictMode, approveOnUpload) must be read from the parts.
   */
  private static Map<String, String> readFormFields(Collection<Part> parts) throws IOException {
    Map<String, String> fields = new HashMap<>();
    if (parts == null) {
      return fields;
    }
    for (Part part : parts) {
      String fieldName = getFormFieldName(part);
      if (StringUtils.isBlank(fieldName) || !StringUtils.isEmpty(getFileName(part))) {
        continue;
      }
      try (InputStream in = part.getInputStream()) {
        fields.put(fieldName, new String(in.readAllBytes(), StandardCharsets.UTF_8));
      }
    }
    return fields;
  }

  private static String formField(
      Map<String, String> formFields, HttpServletRequest request, String name) {
    if (formFields.containsKey(name)) {
      return formFields.get(name);
    }
    return request.getParameter(name);
  }

  // TODO: Remove me @SuppressFBWarnings("XSS_SERVLET")
  @Override
  protected void doPost(HttpServletRequest request, HttpServletResponse response)
      throws ServletException, IOException {
    Collection<Part> parts;
    Map<String, String> formFields;
    try {
      parts = request.getParts();
      formFields = readFormFields(parts);
    } catch (ServletException | IOException e) {
      logger.error("Failed to parse upload form", e);
      safeWriteErrorResponse(
          response,
          null,
          "Upload failed due to an unexpected server error.",
          HttpServletResponse.SC_INTERNAL_SERVER_ERROR);
      return;
    }
    var folderpath = formField(formFields, request, "folder");
    if (folderpath == null) folderpath = "/Assets/uploads/";
    var assetType = formField(formFields, request, "assetType");
    if (assetType == null) assetType = "file";
    var selector = formField(formFields, request, "cssSelector");
    var includeElement = formField(formFields, request, "includeElement");
    var includeOuterHtml = includeElement != null && includeElement.equals("outerhtml");
    var approve = formField(formFields, request, "approveOnUpload");
    var approveOnUpload = approve != null && approve.equalsIgnoreCase("true");

    PSAssetCreator.UploadConflictMode conflictMode =
        PSAssetCreator.UploadConflictMode.fromParam(
            formField(formFields, request, CONFLICT_MODE_PARAM));
    if (conflictMode == null) {
      safeWriteErrorResponse(
          response,
          null,
          "Unsupported conflictMode value.",
          HttpServletResponse.SC_BAD_REQUEST);
      return;
    }

    String fileName = null;
    try {
      PSAsset newAsset = null;
      boolean skipped = false;
      boolean overwritten = false;
      for (var part : parts) {
        fileName = SecureStringUtils.sanitizeFileName(getFileName(part));
        if (StringUtils.isEmpty(fileName)) {
          continue;
        }
        PSAsset existing =
            conflictMode == PSAssetCreator.UploadConflictMode.UNIQUIFY
                ? null
                : assetCreator.findExistingAsset(folderpath, fileName);
        if (existing != null && conflictMode == PSAssetCreator.UploadConflictMode.SKIP) {
          newAsset = existing;
          skipped = true;
          continue;
        }
        if (existing != null && conflictMode == PSAssetCreator.UploadConflictMode.ERROR) {
          writeConflictResponse(response, fileName, existing.getName());
          return;
        }
        if (existing != null && conflictMode == PSAssetCreator.UploadConflictMode.OVERWRITE) {
          if (!isOverwritableAsset(existing)) {
            writeConflictResponse(response, fileName, existing.getName());
            return;
          }
          // Derive the binary type from the EXISTING asset's stored type, never from the
          // incoming request classification (#9940 Codex [P2]): updateBinaryAsset picks the
          // fieldBase ("img" vs "item_file_attachment") from the request type, so an incoming
          // FILE classification for a percImageAsset (or vice versa) silently no-ops / writes
          // the wrong field. An existing asset's content type is immutable, so its stored
          // type is authoritative. A genuinely conflicting incoming classification — a
          // non-binary extracted type (html/richtext/simpletext), which cannot replace
          // binary contents — surfaces as an explicit 409 instead of a silent no-op.
          AssetType existingType = assetTypeForExistingAsset(existing);
          AssetType incomingType = PSAssetCreator.getAssetType(assetType);
          if (existingType == null
              || (incomingType != null
                  && incomingType != AssetType.FILE
                  && incomingType != AssetType.IMAGE)) {
            writeConflictResponse(response, fileName, existing.getName());
            return;
          }
          newAsset =
              assetCreator.overwriteAsset(
                  folderpath,
                  existing.getId(),
                  existingType,
                  part.getInputStream(),
                  fileName,
                  approveOnUpload);
          overwritten = true;
          continue;
        }
        newAsset =
            assetCreator.createAsset(
                folderpath,
                PSAssetCreator.getAssetType(assetType),
                part.getInputStream(),
                fileName,
                selector,
                includeOuterHtml,
                approveOnUpload);
      }
      if (newAsset != null) {
        writeSuccessResponse(response, newAsset.getName(), skipped, overwritten);
      } else {
        safeWriteErrorResponse(response, fileName, "No valid file was provided for upload.", 400);
      }
    } catch (PSExtractHTMLException caE) {
      handleExtractionError(caE, response, fileName);
    } catch (Exception e) {
      // Log full detail server-side; never return raw e.getMessage() (info disclosure).
      logger.error(PSExceptionUtils.getMessageForLog(e));
      logger.debug(PSExceptionUtils.getDebugMessageForLog(e));
      safeWriteErrorResponse(
          response,
          fileName,
          "Upload failed due to an unexpected server error.",
          HttpServletResponse.SC_INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * Maps an existing binary asset's stored content type to the binary {@link AssetType} its
   * overwrite must use, so {@code updateBinaryAsset} writes the field belonging to that asset's
   * own type.
   *
   * @param existing the loaded existing asset, may be {@code null}.
   * @return {@link AssetType#IMAGE} for {@code percImageAsset}, {@link AssetType#FILE} for {@code
   *     percFileAsset}, or {@code null} for any other/missing type.
   */
  static AssetType assetTypeForExistingAsset(PSAsset existing) {
    if (existing == null || existing.getType() == null) {
      return null;
    }
    if ("percImageAsset".equals(existing.getType())) {
      return AssetType.IMAGE;
    }
    if ("percFileAsset".equals(existing.getType())) {
      return AssetType.FILE;
    }
    return null;
  }

  private static boolean isOverwritableAsset(PSAsset asset) {
    return asset != null
        && asset.getType() != null
        && OVERWRITABLE_TYPES.contains(asset.getType());
  }

  /** Writes the upload success JSON (unchanged shape plus optional conflict flags). */
  private void writeSuccessResponse(
      HttpServletResponse response, String resultName, boolean skipped, boolean overwritten)
      throws IOException {
    var jsonObject = new JSONObject();
    try {
      jsonObject.put("result", resultName);
      if (skipped) {
        jsonObject.put("skipped", true);
        jsonObject.put("conflict", true);
      }
      if (overwritten) {
        jsonObject.put("overwritten", true);
      }
    } catch (org.codehaus.jettison.json.JSONException je) {
      logger.error("Failed to build upload success response", je);
      response.setStatus(HttpServletResponse.SC_INTERNAL_SERVER_ERROR);
      return;
    }
    response.setContentType("application/json");
    response.setCharacterEncoding("UTF-8");
    try (PrintWriter out = response.getWriter()) {
      out.print(jsonObject.toString());
      out.flush();
    }
  }

  /**
   * Writes an HTTP 409 conflict response naming the clashing item. The cached dialog maps {@code
   * conflict=true} to its localized duplicate-name message.
   */
  private void writeConflictResponse(
      HttpServletResponse response, String fileName, String existingName) {
    if (response.isCommitted()) {
      logger.warn("Response already committed; cannot write upload conflict");
      return;
    }
    response.setStatus(HttpServletResponse.SC_CONFLICT);
    response.setContentType("application/json");
    response.setCharacterEncoding("UTF-8");
    String clash = existingName != null && !existingName.isEmpty() ? existingName : fileName;
    try (PrintWriter w = response.getWriter()) {
      var err = new JSONObject();
      try {
        err.put("error", "An item named " + clash + " already exists in this folder.");
        err.put("conflict", true);
        if (fileName != null && !fileName.isEmpty()) {
          err.put("name", fileName);
        }
        if (existingName != null && !existingName.isEmpty()) {
          err.put("existingName", existingName);
        }
      } catch (org.codehaus.jettison.json.JSONException je) {
        w.print("{\"error\":\"Upload conflict.\",\"conflict\":true}");
        w.flush();
        return;
      }
      w.print(err.toString());
      w.flush();
    } catch (IOException e) {
      logger.error("Failed to write upload conflict response", e);
    }
  }

  /**
   * Best-effort error write: if the response is already committed or the write fails, only set
   * status 500 without attempting a second body write.
   */
  private void safeWriteErrorResponse(
      HttpServletResponse response, String fileName, String message, int statusCode) {
    try {
      writeErrorResponse(response, fileName, message, statusCode);
    } catch (IOException | IllegalStateException ex) {
      logger.error("Failed to write upload error response", ex);
      if (!response.isCommitted()) {
        response.setStatus(HttpServletResponse.SC_INTERNAL_SERVER_ERROR);
      }
    }
  }

  /** Writes a JSON error response for upload failures. */
  private void writeErrorResponse(
      HttpServletResponse response, String fileName, String message, int statusCode)
      throws IOException {
    if (response.isCommitted()) {
      logger.warn("Response already committed; cannot write upload error: {}", message);
      return;
    }
    response.setStatus(statusCode);
    response.setContentType("application/json");
    response.setCharacterEncoding("UTF-8");
    try (PrintWriter w = response.getWriter()) {
      var err = new JSONObject();
      try {
        err.put("error", message != null ? message : "Upload failed.");
        if (fileName != null && !fileName.isEmpty()) {
          err.put("name", fileName);
        }
      } catch (org.codehaus.jettison.json.JSONException je) {
        // Fallback plain text if JSON construction fails
        w.print("{\"error\":\"Upload failed.\"}");
        w.flush();
        return;
      }
      w.print(err.toString());
      w.flush();
    }
  }

  /**
   * Handles extraction errors. {@link PSExtractHTMLException} messages are curated product text
   * (e.g. empty/whitespace-only file) and are intentionally returned to the client.
   *
   * @param e the extraction error / exception, assumed not {@code null}.
   * @param response the HTTP response, assumed not {@code null}.
   * @param fileName the name of the file being uploaded (may be null).
   */
  private void handleExtractionError(
      PSExtractHTMLException e, HttpServletResponse response, String fileName) {
    logger.error(PSExceptionUtils.getMessageForLog(e));
    logger.debug(PSExceptionUtils.getDebugMessageForLog(e));
    String msg = e.getMessage();
    if (msg == null || msg.trim().isEmpty()) {
      msg = "Failed to extract content from the uploaded file.";
    }
    safeWriteErrorResponse(response, fileName, msg, HttpServletResponse.SC_BAD_REQUEST);
  }
}
