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

package com.percussion.apibridge;

import static org.apache.commons.lang3.Validate.notEmpty;

import com.google.common.collect.ImmutableList;
import com.google.common.collect.ImmutableMap;
import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.assetmanagement.data.PSBinaryAssetRequest;
import com.percussion.assetmanagement.data.PSFileAssetReportLine;
import com.percussion.assetmanagement.data.PSImageAssetReportLine;
import com.percussion.assetmanagement.data.PSReportFailedToRunException;
import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pathmanagement.data.PSMoveFolderItem;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.pathmanagement.service.impl.PSPathUtils;
import com.percussion.redirect.service.IPSRedirectService;
import com.percussion.rest.Status;
import com.percussion.rest.assets.Asset;
import com.percussion.rest.assets.AssetField;
import com.percussion.rest.assets.BinaryFile;
import com.percussion.rest.assets.IAssetAdaptor;
import com.percussion.rest.assets.ImageInfo;
import com.percussion.rest.errors.AssetNotFoundException;
import com.percussion.rest.errors.BackendException;
import com.percussion.rest.errors.FolderNotFoundException;
import com.percussion.rest.errors.RestErrorCode;
import com.percussion.rest.errors.RestExceptionBase;
import com.percussion.rest.pages.WorkflowInfo;
import com.percussion.security.SecureStringUtils;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.guidmgr.PSGuidUtils;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.share.dao.PSDateUtils;
import com.percussion.share.dao.PSFolderPathUtils;
import com.percussion.share.data.IPSItemSummary.Category;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.sitemanage.importer.theme.PSAssetCreator;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.service.IPSUserService;
import com.percussion.util.PSPurgableTempFile;
import com.percussion.utils.tools.PSCopyStream;
import com.percussion.widgets.image.services.ImageCacheManager;
import com.percussion.widgets.image.services.ImageResizeManager;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.StreamingOutput;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UnsupportedEncodingException;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.apache.commons.codec.binary.Base64;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Validate;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Lazy;

@PSSiteManageBean
@Lazy
public class AssetAdaptor extends SiteManageAdaptorBase implements IAssetAdaptor {

  /** Logger for this service. */
  public static final Logger log = LogManager.getLogger(AssetAdaptor.class);

  @Autowired private final IPSAssetDao assetDao;

  @Autowired private final IPSWorkflowService workflowService;

  @Autowired private final IPSWorkflowHelper workflowHelper;

  @Autowired
  @Qualifier("pathService")
  private IPSPathService pathService;

  public static final String IMAGE_THUMB_PREFIX = "thumb_";

  /**
   * Maximum accepted bulk-update CSV upload size: 16 MiB. The edited report is buffered in memory
   * to parse it, so the read is bounded at this many bytes; larger uploads are rejected with HTTP
   * 413 without buffering the whole stream.
   */
  static final int MAX_BULK_UPDATE_CSV_BYTES = 16 * 1024 * 1024;

  private enum WorkflowStates {
    APPROVE,
    ARCHIVE,
    REVIEW
  }

  private final IPSAssetService assetService;
  private final IPSIdMapper idMapper;
  private IPSRedirectService redirectService;
  private IPSSiteDataService siteDataService;

  @Autowired
  public AssetAdaptor(
      IPSAssetDao assetDao,
      @Qualifier(value = "sys_workflowService") IPSWorkflowService workflowService,
      IPSWorkflowHelper workflowHelper,
      IPSAssetService assetService,
      IPSUserService userService,
      IPSItemWorkflowService itemWorkflowService,
      IPSIdMapper idMapper,
      ImageCacheManager imgCacheManager,
      ImageResizeManager imgResizeManager,
      IPSRedirectService redirectService,
      IPSSiteDataService siteDataService) {
    super(userService, itemWorkflowService);
    this.assetDao = assetDao;
    this.workflowService = workflowService;
    this.workflowHelper = workflowHelper;
    this.assetService = assetService;
    this.idMapper = idMapper;
    this.redirectService = redirectService;
    this.siteDataService = siteDataService;
  }

  @Override
  public Asset getSharedAssetByPath(URI baseURI, String path) {
    var folder = StringUtils.substringBeforeLast(path, "/");
    var filename = StringUtils.substringAfterLast(path, "/");
    if (filename.startsWith(IMAGE_THUMB_PREFIX)) {
      filename = StringUtils.substringAfter(filename, IMAGE_THUMB_PREFIX);
    }
    try {
      // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8758, same as
      // #8582/#5978/#6145) — CMS logical repository path, not an OS filesystem path; folder and
      // filename were split from a CMS path on '/', and IPSPathService.find expects that form.
      var item = pathService.find(folder + "/" + filename);
      return this.psAssetToAsset(baseURI, this.assetDao.find(item.getId()));
    } catch (IPSPathService.PSPathServiceException | PSDataServiceException e) {
      throw new AssetNotFoundException();
    }
  }

  @Override
  public Collection<Asset> getSharedAssets(URI baseURI, String path, String type)
      throws PSDataServiceException, BackendException {
    checkAPIPermission();
    if (StringUtils.isBlank(path) && StringUtils.isBlank(type)) {
      // the incoming arguments must not be null or empty; IllegalArgumentException
      // has always been the runtime counterpart used elsewhere in the codebase.
      throw new IllegalArgumentException(StringUtils.isBlank(path) ? "path" : "type");
    }
    try {
      path = URLDecoder.decode(path, "UTF-8");
    } catch (UnsupportedEncodingException e) {
      log.error(e.getMessage(), e);
    }
    var filteredAssets = new ArrayList<Asset>();
    if (StringUtils.isNotBlank(type)) {
      var internalAssets = assetDao.findByType(type);
      boolean filterByPath = StringUtils.isNotBlank(path);
      for (var asset : internalAssets) {
        if (filterByPath) {
          if (!StringUtils.endsWith(asset.getFolderPaths().get(0), path)) {
            continue;
          }
        }
        filteredAssets.add(this.psAssetToAsset(baseURI, asset));
      }
    } else {
      try {
        var item = pathService.find(path);
        var asset = this.assetService.load(item.getId());
        filteredAssets.add(this.psAssetToAsset(baseURI, asset));
      } catch (IPSPathService.PSPathServiceException | PSDataServiceException e) {
        throw new AssetNotFoundException();
      }
    }
    return filteredAssets;
  }

  @Override
  public Asset getSharedAsset(URI baseURI, String id)
      throws BackendException, PSDataServiceException {
    checkAPIPermission();
    notEmpty(id);
    var asset = this.assetDao.find(id);
    if (asset == null) {
      throw new AssetNotFoundException();
    }
    return this.psAssetToAsset(baseURI, asset);
  }

  @Override
  public Status deleteSharedAsset(String id) throws BackendException, PSDataServiceException {
    checkAPIPermission();
    notEmpty(id);
    var asset = this.assetDao.find(id);
    if (asset == null) {
      throw new AssetNotFoundException();
    }
    try {
      this.assetService.delete(id);
    } catch (PSNotFoundException e) {
      throw new AssetNotFoundException(e);
    }
    return new Status(200, "Deleted");
  }

  @Override
  public Status deleteSharedAssetByPath(String path) throws BackendException {
    checkAPIPermission();
    notEmpty(path);
    try {
      var item = pathService.find(path);
      this.assetService.delete(item.getId());
    } catch (PSDataServiceException
        | IPSPathService.PSPathServiceException
        | PSNotFoundException e) {
      throw new AssetNotFoundException();
    }
    return new Status(200, "Deleted");
  }

  @Override
  public Asset createOrUpdateSharedAsset(URI baseURI, String path, Asset asset)
      throws BackendException {
    try {
      var item = pathService.find(path);
      return this.updateSharedAsset(baseURI, item.getId(), asset);
    } catch (IPSPathService.PSPathServiceException | PSDataServiceException e) {
      // Not found, create new asset
      return this.createSharedAsset(baseURI, path, asset);
    }
  }

  @Override
  public Asset updateSharedAsset(URI baseURI, String id, Asset asset) throws BackendException {
    try {
      var oldPSAsset = this.assetService.load(id);
      var workflowInfo = this.getWorkflowInfo(oldPSAsset);
      String endState = resolveUpdateEndState(workflowInfo, asset);
      transitionApprovedToQuickEdit(id, workflowInfo);
      ensureCheckedOutForUpdate(id, workflowInfo);
      applyUpdateFields(oldPSAsset, asset);
      moveAssetToRequestedFolder(oldPSAsset, asset);
      this.assetDao.save(oldPSAsset);
      workflowInfo.setState(this.setWorkflowState(id, endState, new ArrayList<>()));
      if (this.itemWorkflowService.isCheckedOutToCurrentUser(id)) {
        this.itemWorkflowService.checkIn(id);
      }
      return this.getSharedAsset(baseURI, id);
    } catch (IPSItemWorkflowService.PSItemWorkflowServiceException
        | IPSPathService.PSPathServiceException
        | PSDataServiceException e) {
      throw new BackendException(e);
    }
  }

  // WorkflowInfo getters are already plain (#3423); Asset.getWorkflow() is nullable (#3418)
  private static String resolveUpdateEndState(WorkflowInfo workflowInfo, Asset asset) {
    String endState = workflowInfo.getState();
    if (asset.getWorkflow() != null) {
      String state = asset.getWorkflow().getState();
      if (StringUtils.isNotBlank(state)) {
        endState = state;
      }
    }
    return endState;
  }

  private void transitionApprovedToQuickEdit(String id, WorkflowInfo workflowInfo) {
    if (this.workflowHelper.isItemInApproveState(idMapper.getContentId(id))) {
      workflowInfo.setState(
          this.setWorkflowState(id, DefaultWorkflowStates.QUICK_EDIT, new ArrayList<>()));
    }
  }

  private void ensureCheckedOutForUpdate(String id, WorkflowInfo workflowInfo)
      throws IPSItemWorkflowService.PSItemWorkflowServiceException, PSDataServiceException {
    if (!this.workflowHelper.isCheckedOutToCurrentUser(id)) {
      var userInfo = this.itemWorkflowService.forceCheckOut(id);
      workflowInfo.setCheckedOut(true);
      workflowInfo.setCheckedOutUser(userInfo.getCurrentUser());
    }
  }

  private static void applyUpdateFields(PSAsset oldPSAsset, Asset asset) {
    oldPSAsset.getFields().put(lastModifiedDateFieldName, new Date());
    String assetName = asset.getName();
    if (StringUtils.isNotBlank(assetName) && !assetName.equals(oldPSAsset.getName())) {
      oldPSAsset.setName(assetName);
    }
    for (var field : asset.getFields()) {
      oldPSAsset.getFields().put(field.getName(), field.getValue());
    }
  }

  private void moveAssetToRequestedFolder(PSAsset oldPSAsset, Asset asset)
      throws IPSPathService.PSPathServiceException,
          PSDataServiceException,
          IPSItemWorkflowService.PSItemWorkflowServiceException {
    String assetFolder = asset.getFolderPath();
    if (StringUtils.isBlank(assetFolder)) {
      return;
    }
    if (assetFolder.endsWith("/") && assetFolder.length() > 1) {
      assetFolder = assetFolder.substring(0, assetFolder.length() - 1);
      asset.setFolderPath(assetFolder);
    }
    var currentPath = PSPathUtils.getFinderPath(oldPSAsset.getFolderPaths().get(0));
    // Strip only the trailing slash (#8807): the previous substring(1, len-1) also
    // dropped the leading character and threw StringIndexOutOfBoundsException for a
    // length-1 (root) finder path such as "/".
    if (currentPath.endsWith("/") && currentPath.length() > 1) {
      currentPath = currentPath.substring(0, currentPath.length() - 1);
    }
    if (currentPath.startsWith("//")) {
      currentPath = currentPath.substring(1);
    }
    if (assetFolder.startsWith("//")) {
      assetFolder = assetFolder.substring(1);
      asset.setFolderPath(assetFolder);
    }
    if (!assetFolder.startsWith("/")) {
      // Normalize once, in the local used for the equality/move checks below as
      // well as in the DTO (#8807) — previously only the DTO was updated, so a
      // folder equal to the current one still moved and the move target lacked
      // the leading slash.
      assetFolder = "/" + assetFolder;
      asset.setFolderPath(assetFolder);
    }
    if (!currentPath.startsWith("/")) {
      currentPath = "/" + currentPath;
    }
    if (assetFolder.equalsIgnoreCase(currentPath)) {
      return;
    }
    this.pathService.addFolder(assetFolder + "/");
    var request = new PSMoveFolderItem();
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8758, same as
    // #8582/#5978/#6145) — CMS logical repository path, not an OS filesystem path;
    // PSMoveFolderItem.itemPath is consumed by IPSPathService.moveItem in finder form.
    request.setItemPath(currentPath + "/" + oldPSAsset.getName());
    request.setTargetFolderPath(assetFolder + "/");
    this.pathService.moveItem(request);
    oldPSAsset.setFolderPaths(Arrays.asList("//" + PSPathUtils.getFolderPath(assetFolder)));
  }

  @Override
  public Asset createSharedAsset(URI baseURI, String path, Asset asset) throws BackendException {
    var newAsset = new PSAsset();
    newAsset.setCategory(Category.ASSET);
    String assetName = asset.getName();
    String assetType = asset.getType();
    notBlank(assetName);
    notBlank(assetType);
    newAsset.setName(assetName);
    newAsset.getFields().put(titleFieldName, assetName);
    newAsset.setType(assetType);
    applyDefaultWorkflowId(newAsset);
    applyBinaryAssetPlaceholder(newAsset, asset);
    try {
      copyAssetFields(newAsset, asset);
      path = resolveCreateFolderPath(asset, path);
      newAsset.setFolderPaths(
          Arrays.asList(PSPathUtils.getFolderPath("/" + asset.getFolderPath())));
      this.assetService.validate(newAsset);
      newAsset = this.assetDao.save(newAsset);
      newAsset = applyImageThumbnailDimensions(newAsset, asset);
      if (this.itemWorkflowService.isCheckedOutToCurrentUser(newAsset.getId())) {
        this.itemWorkflowService.checkIn(newAsset.getId());
      }
      return this.psAssetToAsset(baseURI, newAsset);
    } catch (IPSItemWorkflowService.PSItemWorkflowServiceException | PSDataServiceException e) {
      throw new BackendException(e);
    }
  }

  private void applyDefaultWorkflowId(PSAsset newAsset) {
    var defaultWorkflowId = this.workflowService.getDefaultWorkflowId();
    if (defaultWorkflowId != null) {
      newAsset
          .getFields()
          .put(workflowIdFieldName, String.valueOf(defaultWorkflowId.getUUID()));
    }
  }

  private void applyBinaryAssetPlaceholder(PSAsset newAsset, Asset asset) {
    if (!assetBinaryTypes.contains(asset.getType())) {
      return;
    }
    String assetName = asset.getName();
    ensureDisplayTitleField(asset, assetName);
    try {
      var fieldname = this.getFileFieldByType(asset.getType());
      var tmpFile = new PSPurgableTempFile("api", null, null, assetName, "image/gif", null);
      try (var fos = new FileOutputStream(tmpFile)) {
        fos.write(PIXEL_BYTES);
        fos.flush();
      }
      newAsset.getFields().put(fieldname, tmpFile);
      asset.getFields().add(new AssetField("filename", assetName));
      asset.getFields().add(new AssetField(fieldname + "_type", "image/gif"));
      asset.getFields().add(new AssetField(fieldname + "_filename", assetName));
    } catch (IOException e) {
      throw new RestExceptionBase(
          RestErrorCode.OTHER,
          "Couldn't Open Temp File",
          null,
          Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  private static void ensureDisplayTitleField(Asset asset, String assetName) {
    boolean found =
        asset.getFields().stream()
            .map(AssetField::getName)
            .anyMatch(n -> n != null && n.equalsIgnoreCase("displaytitle"));
    if (!found) {
      asset.getFields().add(new AssetField("displaytitle", assetName));
    }
  }

  private static void copyAssetFields(PSAsset newAsset, Asset asset) {
    if (asset.getFields() == null) {
      return;
    }
    for (var field : asset.getFields()) {
      newAsset.getFields().put(field.getName(), field.getValue());
    }
  }

  private static String resolveCreateFolderPath(Asset asset, String path) {
    String folderPath = asset.getFolderPath();
    if (folderPath != null
        && StringUtils.isNotBlank(folderPath)
        && folderPath.startsWith(PSPathUtils.ASSETS_FINDER_ROOT)) {
      return folderPath;
    }
    return path;
  }

  private PSAsset applyImageThumbnailDimensions(PSAsset newAsset, Asset asset)
      throws PSDataServiceException {
    if (!newAsset.getType().equals("percImageAsset")) {
      return newAsset;
    }
    ImageInfo thumb = asset.getThumbnail();
    if (thumb == null || thumb.getWidth() == 0 || thumb.getHeight() == 0) {
      return newAsset;
    }
    newAsset.getFields().put("img2_width", thumb.getWidth());
    newAsset.getFields().put("img2_height", thumb.getHeight());
    return this.assetDao.save(newAsset);
  }

  @Override
  public Asset uploadBinary(
      URI baseURI,
      String path,
      String assetTypeStr,
      InputStream inputStream,
      String uploadFilename,
      String fileMimeType,
      boolean forceCheckOut)
      throws BackendException {
    checkAPIPermission();
    PSPathItem item = null;
    PSAsset resource = null;
    try {
      item = pathService.find("/" + path);
    } catch (IPSPathService.PSPathServiceException | PSDataServiceException e) {
      // Expected: not found
    }
    var folder = StringUtils.substringBeforeLast(path, "/");
    var filename = StringUtils.substringAfterLast(path, "/");
    if (PSFolderPathUtils.testHasInvalidChars(filename)) {
      throw new IllegalArgumentException(
          "cannot upload binary the following chars "
              + SecureStringUtils.INVALID_ITEM_NAME_CHARACTERS);
    }
    if (StringUtils.isEmpty(assetTypeStr)) {
      if (fileMimeType.startsWith("image")) {
        assetTypeStr = "image";
      } else {
        assetTypeStr = "file";
      }
    }
    try {
      var assetType = PSAssetCreator.getAssetType(assetTypeStr);
      var ar =
          new PSBinaryAssetRequest("/" + folder, assetType, filename, fileMimeType, inputStream);
      if (item != null) {
        resource = assetService.updateAsset(item.getId(), ar, forceCheckOut);
      } else {
        resource = assetService.createAsset(ar);
      }
      if (this.itemWorkflowService.isCheckedOutToCurrentUser(resource.getId())) {
        this.itemWorkflowService.checkIn(resource.getId());
      }
      return this.psAssetToAsset(baseURI, resource);
    } catch (IPSAssetService.PSAssetServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | PSValidationException e) {
      throw new BackendException(e);
    }
  }

  @Override
  public StreamingOutput getBinary(String path) throws BackendException {
    checkAPIPermission();
    notEmpty(path);
    var folder = StringUtils.substringBeforeLast(path, "/");
    var filename = StringUtils.substringAfterLast(path, "/");
    boolean thumbRequest = false;
    if (filename.startsWith(IMAGE_THUMB_PREFIX)) {
      thumbRequest = true;
      filename = StringUtils.substringAfter(filename, IMAGE_THUMB_PREFIX);
    }
    PSPathItem item;
    try {
      // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8758, same as
      // #8582/#5978/#6145) — CMS logical repository path, not an OS filesystem path; folder and
      // filename were split from a CMS path on '/', and IPSPathService.find expects that form.
      item = pathService.find(folder + "/" + filename);
    } catch (IPSPathService.PSPathServiceException | PSDataServiceException e) {
      throw new AssetNotFoundException();
    }
    PSAsset asset;
    try {
      asset = this.assetDao.find(item.getId());
      if (asset == null) {
        throw new AssetNotFoundException();
      }
    } catch (PSDataServiceException e) {
      throw new AssetNotFoundException(e);
    }
    StreamingOutput out = null;
    var fieldname = this.getFileFieldByType(asset.getType());
    if (asset.getType().equals("percImageAsset") && thumbRequest) {
      fieldname = "img2";
    }
    var ptf = (PSPurgableTempFile) asset.getFields().get(fieldname);
    try (var fis = new FileInputStream(ptf)) {
      out = new PSStreamingOutput(fis);
    } catch (Exception e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }
    return out;
  }

  /** Returns the field name for the given asset type. */
  private String getFileFieldByType(String assetType) {
    if (assetType.equals("percFileAsset")) {
      return "item_file_attachment";
    }
    if (assetType.equals("percImageAsset")) {
      return "img";
    }
    return null;
  }

  private static void notBlank(String string) {
    Validate.notNull(string);
    Validate.notEmpty(string.trim());
  }

  private Asset psAssetToAsset(URI baseURI, PSAsset from) throws PSValidationException {
    var to = new Asset();
    to.setId(from.getId());
    to.setName(from.getName());
    to.setType(from.getType());
    to.setWorkflow(getWorkflowInfo(from));
    to.setLastModifiedDate(
        PSDateUtils.parseSystemDateString(
            (String) from.getFields().get(lastModifiedDateFieldName)));
    to.setCreatedDate(
        PSDateUtils.parseSystemDateString((String) from.getFields().get(createdDateFieldName)));
    to.setFolderPath(
        StringUtils.substring(PSPathUtils.getFinderPath(from.getFolderPaths().get(0)), 1));
    if (from.getType().equals("percImageAsset")) {
      applyImageInfo(to, from);
    } else if (from.getType().equals("percFileAsset")) {
      applyFileInfo(to, from);
    }
    copyGenericAssetFields(to, from);
    return to;
  }

  private static void applyImageInfo(Asset to, PSAsset from) {
    var fields = from.getFields();
    var image = new ImageInfo();
    if (fields.get("img_filename") != null) {
      image.setFilename(fields.get("img_filename").toString());
    }
    image.setExtension(fields.get("img_ext").toString());
    image.setType(fields.get("img_type").toString());
    image.setWidth(Integer.parseInt(fields.get("img_width").toString()));
    image.setHeight(Integer.parseInt(fields.get("img_height").toString()));
    image.setSize(Long.parseLong(fields.get("img_size").toString()));
    to.setImage(image);

    var thumb = new ImageInfo();
    thumb.setFilename(fields.get("thumbprefix").toString() + fields.get("filename").toString());
    thumb.setExtension(fields.get("img2_ext").toString());
    thumb.setType(fields.get("img2_type").toString());
    thumb.setWidth(Integer.parseInt(fields.get("img2_width").toString()));
    thumb.setHeight(Integer.parseInt(fields.get("img2_height").toString()));
    thumb.setSize(Long.parseLong(fields.get("img2_size").toString()));
    to.setThumbnail(thumb);
  }

  private static void applyFileInfo(Asset to, PSAsset from) {
    var fields = from.getFields();
    var file = new BinaryFile();
    if (fields.get("item_file_attachment_filename") != null) {
      file.setFilename(fields.get("item_file_attachment_filename").toString());
    }
    if (fields.get("item_file_attachment_size") != null) {
      file.setSize(Long.parseLong(fields.get("item_file_attachment_size").toString()));
    }
    if (fields.get("item_file_attachment_type") != null) {
      file.setType(fields.get("item_file_attachment_type").toString());
    }
    if (fields.get("item_file_attachment_ext") != null) {
      file.setExtension(fields.get("item_file_attachment_ext").toString());
    }
    to.setFile(file);
  }

  private static void copyGenericAssetFields(Asset to, PSAsset from) {
    for (var kvp : from.getFields().entrySet()) {
      var fieldname = kvp.getKey();
      if (isGenericAssetField(fieldname)) {
        to.getFields().add(toAssetField(fieldname, kvp.getValue()));
      }
    }
  }

  private static AssetField toAssetField(String fieldname, Object value) {
    if (value == null) {
      return new AssetField(fieldname, null);
    }
    if (value instanceof List) {
      throw new RuntimeException(
          "Multi-valued asset fields not currently supported in API, field =" + fieldname);
    }
    if (value instanceof PSPurgableTempFile) {
      throw new RuntimeException("Found unknown binary field " + fieldname + " in asset");
    }
    if (value instanceof String) {
      return new AssetField(fieldname, value.toString());
    }
    throw new RuntimeException(
        "Found unknown field type " + value.getClass().getName() + " field=" + fieldname);
  }

  private static boolean isGenericAssetField(String fieldname) {
    return !fieldname.startsWith("jcr:")
        && !fieldname.startsWith("sys_")
        && !fieldname.startsWith("img_")
        && !fieldname.startsWith("img2_")
        && !fieldname.startsWith("item_file_attachment_")
        && !localHandledFields.contains(fieldname);
  }

  /** Retrieves the workflow info object for a given PSAsset. */
  private WorkflowInfo getWorkflowInfo(PSAsset from) throws PSValidationException {
    var summ = this.workflowHelper.getComponentSummary(from.getId());
    var wf =
        this.workflowService.loadWorkflow(
            PSGuidUtils.makeGuid(
                Long.parseLong((String) from.getFields().get(workflowIdFieldName)),
                PSTypeEnum.WORKFLOW));
    var wfi = new WorkflowInfo();
    wfi.setName(wf.getName());
    wfi.setState(
        wf.findState(
                PSGuidUtils.makeGuid(
                    Long.parseLong((String) from.getFields().get(workflowStatusFieldName)),
                    PSTypeEnum.WORKFLOW_STATE))
            .getName());
    wfi.setCheckedOut(Boolean.parseBoolean((String) from.getFields().get(jcrCheckedOutFieldName)));
    wfi.setCheckedOutUser(summ.getCheckoutUserName());
    return wfi;
  }

  private static final String PIXEL_B64 =
      "R0lGODlhAQABAPAAAAAAAAAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";
  private static final byte[] PIXEL_BYTES = Base64.decodeBase64(PIXEL_B64.getBytes());
  private static final String jcrCheckedOutFieldName = "jcr:isCheckedOut";
  private static final String lastModifiedDateFieldName = "sys_contentlastmodifieddate";
  private static final String workflowIdFieldName = "sys_workflowid";
  private static final String workflowStatusFieldName = "sys_contentstateid";
  private static final String createdDateFieldName = "sys_contentcreateddate";
  private static final String titleFieldName = "sys_title";
  private static final String contentTypeFieldName = "sys_contenttypeid";
  private static final ImmutableList<String> localHandledFields;
  private static final ImmutableMap<String, ImmutableList<String>> assetRequiredFields;
  public static final String ASSET_TYPE_FILE = "percFileAsset";
  public static final String ASSET_TYPE_IMAGE = "percImageAsset";
  private static final ImmutableList<String> assetBinaryTypes;

  static {
    localHandledFields =
        ImmutableList.<String>builder()
            .add("usage")
            .add("thumbprefix")
            .add("revision")
            .add("img")
            .add("img2")
            .add("item_file_attachment")
            .build();
    assetRequiredFields =
        ImmutableMap.<String, ImmutableList<String>>builder()
            .put("percRichTextAsset", ImmutableList.<String>builder().add("text").build())
            .build();
    assetBinaryTypes =
        ImmutableList.<String>builder().add(ASSET_TYPE_FILE).add(ASSET_TYPE_IMAGE).build();
  }

  @Override
  public Asset renameSharedAsset(
      URI baseUri, String site, String folder, String name, String newName)
      throws BackendException {

    checkAPIPermission();

    UrlParts url = new UrlParts(site, folder, name);
    String pathServicePath = url.getUrl();

    try {
      pathService.find(pathServicePath);

    } catch (IPSPathService.PSPathServiceException | PSDataServiceException e) {
      throw new FolderNotFoundException();
    }

    try {
      Asset a = getSharedAssetByPath(baseUri, pathServicePath);
      PSAsset update = this.assetService.load(a.getId());
      // Check it out
      if (!workflowHelper.isCheckedOutToCurrentUser(update.getId())) {
        itemWorkflowService.forceCheckOut(update.getId());
      }

      update.setName(newName);

      Map<String, Object> fields = update.getFields();
      fields.put("sys_title", newName);
      // Some content types auto-populate title with the filename value so make sure that those
      // match.
      fields.put("filename", newName);
      update.setFields(fields);

      update = this.assetService.save(update);

      // Check it in
      if (workflowHelper.isCheckedOutToCurrentUser(update.getId())) {
        itemWorkflowService.checkIn(update.getId());
      }

      Asset ret = this.psAssetToAsset(baseUri, update);

      return ret;
    } catch (PSDataServiceException | IPSItemWorkflowService.PSItemWorkflowServiceException e) {
      throw new BackendException(e);
    }
  }

  @Override
  public List<String> nonADACompliantImagesReport(URI baseUri) throws BackendException {

    checkAPIPermission();

    List<String> ret = new ArrayList<String>();
    List<PSImageAssetReportLine> images;

    try {
      images = assetService.findNonCompliantImageAssets();

      for (PSImageAssetReportLine row : images) {
        String csvData = row.toCSVRow();

        if (ret.size() == 0) ret.add(row.getHeaderRow());

        if (csvData != null) ret.add(row.toCSVRow());
      }
    } catch (PSReportFailedToRunException e) {
      log.error("An error occurred while running the nonCompliantImagesReport", e);
    }

    return ret;
  }

  @Override
  public List<String> nonADACompliantFilesReport(URI baseUri) throws BackendException {
    checkAPIPermission();

    List<String> ret = new ArrayList<String>();
    List<PSFileAssetReportLine> files;

    try {
      files = assetService.findNonCompliantFileAssets();

      for (PSFileAssetReportLine row : files) {
        if (ret.size() == 0) ret.add(row.getHeaderRow());
        String csvData = row.toCSVRow();
        if (csvData != null) ret.add(row.toCSVRow());
      }
    } catch (PSReportFailedToRunException e) {
      log.error("An error occurred while running the Non Compliant Files Report", e);
    }

    return ret;
  }

  @Override
  public List<String> allImagesReport(URI baseUri) throws BackendException {
    checkAPIPermission();

    List<String> ret = new ArrayList<String>();
    List<PSImageAssetReportLine> images;

    try {
      images = assetService.findAllImageAssets();

      for (PSImageAssetReportLine row : images) {
        if (ret.size() == 0) ret.add(row.getHeaderRow());

        String csvData = row.toCSVRow();

        if (csvData != null) ret.add(row.toCSVRow());
      }
    } catch (PSReportFailedToRunException e) {
      log.error("An error occurred while running the All Images Report", e);
    }

    return ret;
  }

  @Override
  public List<String> allFilesReport(URI baseUri) throws BackendException {
    checkAPIPermission();

    List<String> ret = new ArrayList<String>();
    List<PSFileAssetReportLine> files;

    try {
      files = assetService.findAllFileAssets();

      for (PSFileAssetReportLine row : files) {
        String csvData = row.toCSVRow();

        if (ret.isEmpty()) ret.add(row.getHeaderRow());

        if (csvData != null) ret.add(row.toCSVRow());
      }
    } catch (PSReportFailedToRunException e) {
      log.error("An error occurred while running the All Files Report", e);
    }

    return ret;
  }

  @Override
  public Status bulkupdateNonADACompliantImages(URI baseUri, InputStream inputStream) {
    return bulkUpdateAssets(inputStream, ASSET_TYPE_IMAGE);
  }

  @Override
  public Status bulkupdateNonADACompliantFiles(URI baseUri, InputStream inputStream) {
    return bulkUpdateAssets(inputStream, ASSET_TYPE_FILE);
  }

  @Override
  public Status bulkupdateImageAssets(URI baseUri, InputStream inputStream) {
    return bulkUpdateAssets(inputStream, ASSET_TYPE_IMAGE);
  }

  @Override
  public Status bulkupdateFileAssets(URI baseUri, InputStream inputStream) {
    return bulkUpdateAssets(inputStream, ASSET_TYPE_FILE);
  }

  /**
   * Applies the edited CSV report rows to existing assets. Only the report columns that map to
   * editable metadata ({@code ALT TEXT}, {@code TITLE}, {@code LINK TITLE}) are applied; a blank
   * {@code BULK ACTION} or {@code UPDATE} row is processed, {@code SKIP}/{@code IGNORE}/{@code
   * NOOP} rows are ignored. Rows whose values already match the stored asset are not checked out or
   * saved. Uploads are capped at {@link #MAX_BULK_UPDATE_CSV_BYTES} bytes (HTTP 413 beyond that);
   * when applying a row fails after this call forced a checkout, that checkout is released on a
   * best-effort basis so the asset is not left locked to the bulk-update caller.
   */
  private Status bulkUpdateAssets(InputStream inputStream, String expectedAssetType) {
    requireAdminForBulkUpdate();
    if (inputStream == null) {
      throw badRequest("A CSV file upload is required", null);
    }
    String content;
    try {
      content = new String(readBulkUpdateCsvBytes(inputStream), StandardCharsets.UTF_8);
    } catch (IOException e) {
      throw serverError("Unable to read the uploaded CSV report", e);
    }
    List<AssetBulkUpdateCsv.Row> rows;
    try {
      rows = AssetBulkUpdateCsv.parse(content);
    } catch (IllegalArgumentException e) {
      throw badRequest(e.getMessage(), e);
    }
    int updated = 0;
    int skipped = 0;
    for (var row : rows) {
      if (shouldSkipBulkRow(row.action()) || !applyBulkUpdateRow(row, expectedAssetType)) {
        skipped++;
      } else {
        updated++;
      }
    }
    return new Status(200, "Updated " + updated + " asset(s); skipped " + skipped + " row(s)");
  }

  /**
   * Reads the uploaded CSV with a hard size cap instead of buffering the whole stream: reads at
   * most {@code MAX_BULK_UPDATE_CSV_BYTES + 1} bytes and rejects anything larger with HTTP 413.
   * The extra byte is how an exactly-at-cap upload is told apart from an over-cap one.
   */
  static byte[] readBulkUpdateCsvBytes(InputStream inputStream) throws IOException {
    byte[] bytes = inputStream.readNBytes(MAX_BULK_UPDATE_CSV_BYTES + 1);
    if (bytes.length > MAX_BULK_UPDATE_CSV_BYTES) {
      throw new RestExceptionBase(
          RestErrorCode.OTHER,
          "CSV upload exceeds the maximum size of " + MAX_BULK_UPDATE_CSV_BYTES + " bytes",
          null,
          null,
          Response.Status.REQUEST_ENTITY_TOO_LARGE,
          null);
    }
    return bytes;
  }

  private void requireAdminForBulkUpdate() {
    try {
      checkAPIPermission();
    } catch (BackendException e) {
      throw serverError("Unable to verify administrator permission", e);
    }
  }

  private static boolean shouldSkipBulkRow(String action) {
    return action != null
        && !action.isBlank()
        && !AssetBulkUpdateCsv.ACTION_UPDATE.equalsIgnoreCase(action);
  }

  private boolean applyBulkUpdateRow(AssetBulkUpdateCsv.Row row, String expectedAssetType) {
    PSAsset asset;
    try {
      asset = assetService.load(row.guid());
    } catch (PSDataServiceException e) {
      throw serverError("Unable to load asset " + row.guid() + ": " + e.getMessage(), e);
    }
    if (asset == null) {
      throw new AssetNotFoundException("Asset not found: " + row.guid());
    }
    if (!expectedAssetType.equals(asset.getType())) {
      throw new RestExceptionBase(
          RestErrorCode.INVALID_ASSET_TYPE,
          "Row "
              + row.recordNumber()
              + ": asset "
              + row.guid()
              + " is "
              + asset.getType()
              + ", expected "
              + expectedAssetType,
          null,
          null,
          Response.Status.BAD_REQUEST,
          null);
    }
    Map<String, Object> fields = asset.getFields();
    Map<String, Object> updates = new LinkedHashMap<>();
    addBulkUpdateIfChanged(updates, fields, "alttext", row.altText());
    addBulkUpdateIfChanged(updates, fields, "displaytitle", row.title());
    addBulkUpdateIfChanged(updates, fields, "resource_link_title", row.linkTitle());
    if (updates.isEmpty()) {
      return false;
    }
    String id = StringUtils.defaultIfBlank(asset.getId(), row.guid());
    boolean checkedOutByThisCall = false;
    try {
      if (!workflowHelper.isCheckedOutToCurrentUser(id)) {
        itemWorkflowService.forceCheckOut(id);
        checkedOutByThisCall = true;
      }
      fields.putAll(updates);
      assetService.save(asset);
      if (workflowHelper.isCheckedOutToCurrentUser(id)) {
        itemWorkflowService.checkIn(id);
      }
      return true;
    } catch (PSDataServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException e) {
      // Only release a checkout this call forced: an asset that was already checked out to the
      // current user before the row ran keeps that pre-existing lock (the caller may still be
      // editing it). A cleanup failure must never mask the original update failure.
      if (checkedOutByThisCall) {
        bestEffortCheckInAfterFailure(id, e);
      }
      throw serverError("Unable to update asset " + row.guid() + ": " + e.getMessage(), e);
    }
  }

  /**
   * Best-effort release of a checkout forced by {@link #applyBulkUpdateRow} when the update
   * failed. Failures are logged and suppressed onto {@code failure} so the original error is
   * the one reported to the caller.
   */
  private void bestEffortCheckInAfterFailure(String id, Throwable failure) {
    try {
      itemWorkflowService.checkIn(id);
    } catch (Exception cleanupFailure) {
      log.warn(
          "Failed to release forced checkout for asset " + id + " after bulk update failure",
          cleanupFailure);
      if (cleanupFailure != failure) {
        failure.addSuppressed(cleanupFailure);
      }
    }
  }

  private static void addBulkUpdateIfChanged(
      Map<String, Object> updates, Map<String, Object> fields, String fieldName, String csvValue) {
    if (csvValue == null) {
      return;
    }
    Object current = fields.get(fieldName);
    String currentValue = current == null ? "" : String.valueOf(current);
    if (currentValue.equals(csvValue)) {
      return;
    }
    updates.put(fieldName, csvValue.isEmpty() ? null : csvValue);
  }

  private static RestExceptionBase badRequest(String message, Throwable cause) {
    return new RestExceptionBase(
        RestErrorCode.OTHER, message, null, null, Response.Status.BAD_REQUEST, cause);
  }

  private static RestExceptionBase serverError(String message, Throwable cause) {
    return new RestExceptionBase(
        RestErrorCode.OTHER,
        message,
        null,
        null,
        Response.Status.INTERNAL_SERVER_ERROR,
        cause);
  }

  private int recursivelyWorkflowAllAssets(WorkflowStates state, int counter, String path)
      throws PSDataServiceException,
          IPSPathService.PSPathServiceException,
          PSNotFoundException,
          IPSItemWorkflowService.PSItemWorkflowServiceException {
    int ctr = counter;

    PSPathItem pi = pathService.find(path);
    if (pi == null) {
      return ctr;
    }
    Set<String> workflowList = new HashSet<String>();
    List<PSPathItem> children = pathService.findChildren(path);
    for (PSPathItem child : children) {
      ctr = workflowChildAsset(state, ctr, path, child, workflowList);
    }
    transitionWorkflowAssets(state, workflowList);

    return ctr;
  }

  private int workflowChildAsset(
      WorkflowStates state, int ctr, String path, PSPathItem child, Set<String> workflowList)
      throws PSDataServiceException,
          IPSPathService.PSPathServiceException,
          PSNotFoundException,
          IPSItemWorkflowService.PSItemWorkflowServiceException {
    if (child.isFolder()) {
      // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8758, same
      // as #8582/#5978/#6145) — CMS logical repository path, not an OS filesystem path;
      // the joined path is fed back to IPSPathService.find/findChildren in finder form.
      // The recursive call starts from ctr and returns the running total, so re-adding ctr
      // here double-counted every asset visited before this folder (issue #8803).
      return recursivelyWorkflowAllAssets(state, ctr, path + "/" + child.getName());
    }
    if (workflowHelper.isAsset(child.getId()) && !workflowHelper.isArchived(child.getId())) {
      this.itemWorkflowService.checkIn(child.getId());
      workflowList.add(child.getId());
      return ctr + 1;
    }
    return ctr;
  }

  private void transitionWorkflowAssets(WorkflowStates state, Set<String> workflowList)
      throws PSDataServiceException {
    if (state.equals(WorkflowStates.APPROVE)) {
      workflowHelper.transitionToPending(workflowList);
    } else if (state.equals(WorkflowStates.ARCHIVE)) {
      workflowHelper.transitionToArchive(workflowList);
    } else if (state.equals(WorkflowStates.REVIEW)) {
      workflowHelper.transitionToReview(workflowList);
    }
  }

  @Override
  public int approveAllAssets(URI baseUri, String folderPath) throws BackendException {
    int counter = 0;

    if (folderPath == null) folderPath = "";

    folderPath = StringUtils.substringBeforeLast(folderPath, "/");
    String path = folderPath;
    try {
      counter = recursivelyWorkflowAllAssets(WorkflowStates.APPROVE, 0, path);
      return counter;
    } catch (PSDataServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | PSNotFoundException
        | IPSPathService.PSPathServiceException e) {
      throw new BackendException(e);
    }
  }

  /**
   * Legacy bulk import preview retained only for {@link IAssetAdaptor} compatibility. Like {@link
   * #assetImport} the CMS REST contract has no server-side OS-folder asset import, so this returns
   * an explicit structured {@code 501 Not Implemented} error instead of silently emitting an empty
   * CSV. Upload binaries through {@code POST /rest/assets/binary}.
   */
  @Override
  public List<String> previewAssetImport(
      URI baseUri,
      String osFolder,
      String assetFolder,
      boolean replace,
      boolean onlyIfDifferent,
      boolean autoApprove)
      throws BackendException {
    checkAPIPermission();
    throw new RestExceptionBase(
        RestErrorCode.OTHER,
        "Asset import preview is not supported",
        "previewAssetImport is not supported: the CMS REST contract has no server-side OS-folder"
            + " asset import; upload binaries with POST /rest/assets/binary",
        null,
        Response.Status.NOT_IMPLEMENTED);
  }

  /**
   * Legacy bulk import entry point retained only for {@link IAssetAdaptor} compatibility. No REST
   * resource exposes this method and the CMS contract does not support importing assets from an
   * arbitrary server OS folder, so this always fails explicitly instead of silently returning.
   *
   * @throws UnsupportedOperationException always; upload binaries through
   *     {@code POST /rest/assets/binary} instead
   */
  @Override
  public void assetImport(
      URI baseUri,
      String osFolder,
      String assetFolder,
      boolean replace,
      boolean onlyIfDifferent,
      boolean autoApprove) {
    throw new UnsupportedOperationException(
        "assetImport is not supported: the CMS REST contract has no server-side OS-folder asset"
            + " import; upload binaries with POST /rest/assets/binary");
  }

  @Override
  public int archiveAllAsets(URI baseUri, String folder) throws BackendException {
    int counter = 0;

    if (folder == null) folder = "";

    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8758, same as
    // #8582/#5978/#6145) — CMS logical repository folder path, not an OS filesystem path; the
    // trailing slash is trimmed before the IPSPathService lookup (no filesystem join).
    if (folder.endsWith("/")) {
      folder = StringUtils.substringBeforeLast(folder, "/");
    }

    String path = folder;

    try {
      counter = recursivelyWorkflowAllAssets(WorkflowStates.ARCHIVE, 0, path);
      return counter;
    } catch (PSDataServiceException
        | IPSPathService.PSPathServiceException
        | PSNotFoundException
        | IPSItemWorkflowService.PSItemWorkflowServiceException e) {
      throw new BackendException(e);
    }
  }

  @Override
  public int submitForReviewAllAsets(URI baseUri, String folder) throws BackendException {
    int counter = 0;

    if (folder == null) folder = "";

    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8758, same as
    // #8582/#5978/#6145) — CMS logical repository folder path, not an OS filesystem path; the
    // trailing slash is trimmed before the IPSPathService lookup (no filesystem join).
    // Twin of archiveAllAsets above; same adjudication.
    if (folder.endsWith("/")) {
      folder = StringUtils.substringBeforeLast(folder, "/");
    }

    String path = folder;

    try {
      counter = recursivelyWorkflowAllAssets(WorkflowStates.REVIEW, 0, path);
      return counter;
    } catch (PSDataServiceException
        | IPSPathService.PSPathServiceException
        | PSNotFoundException
        | IPSItemWorkflowService.PSItemWorkflowServiceException e) {
      throw new BackendException(e);
    }
  }

  public void setPathService(IPSPathService pathService) {
    this.pathService = pathService;
  }
}

class PSStreamingOutput implements StreamingOutput {
  private final FileInputStream fis;

  public PSStreamingOutput(FileInputStream fis) {
    this.fis = fis;
  }

  @Override
  public void write(OutputStream output) throws IOException, WebApplicationException {
    PSCopyStream.copyStream(fis, output);
  }
}
