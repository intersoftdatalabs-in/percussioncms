// REFACTORED: CP-JAVA11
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
package com.percussion.rx.services.deployer;

import com.percussion.deployer.client.IPSDeployConstants;
import com.percussion.deployer.server.IPSPackageInstaller;
import com.percussion.deployer.server.PSLocalDeployerClient;
import com.percussion.design.objectstore.PSAclEntry;
import com.percussion.rx.config.IPSConfigService;
import com.percussion.rx.config.PSConfigServiceLocator;
import com.percussion.rx.config.data.PSConfigStatus.ConfigStatus;
import com.percussion.rx.services.deployer.PSPkgUiResponse.PSPkgUiResponseType;
import com.percussion.server.PSRequest;
import com.percussion.server.PSServer;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.pkginfo.IPSPkgInfoService;
import com.percussion.services.pkginfo.PSPkgInfoServiceLocator;
import com.percussion.services.pkginfo.data.PSPkgElement;
import com.percussion.services.pkginfo.data.PSPkgInfo;
import com.percussion.services.pkginfo.data.PSPkgInfo.PackageAction;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.StreamingOutput;
import java.io.File;
import java.io.InputStream;
import java.nio.file.Files;
import java.util.*;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import org.apache.commons.lang3.StringUtils;
import org.apache.cxf.jaxrs.ext.multipart.Attachment;
import org.apache.cxf.jaxrs.ext.multipart.ContentDisposition;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.stereotype.Service;

/**
 * Business layer package service that calls to the lower level CRUD package service allowing
 * exposure to clients via REST.
 *
 * @author erikserating
 */
@Service(value = "packageService")
public class PSPackageService {

  /** Default constructor. */
  public PSPackageService() {}

  /**
   * REST endpoint: gets all packages available on the server.
   *
   * @return the packages available on the server, never <code>null</code>.
   */
  @GET
  @Path("/packages")
  @Produces({MediaType.APPLICATION_XML, MediaType.APPLICATION_JSON})
  public PSPackages getAllPackages() {
    var packages = new PSPackages();
    var pInfos = getPkgService().findAllPkgInfos();
    for (var pinfo : pInfos) {
      if (pinfo.isCreated()) continue;
      var pkg = new PSPackage();
      pkg.setName(pinfo.getPackageDescriptorName());
      pkg.setDesc(pinfo.getPackageDescription());
      pkg.setPublisher(pinfo.getPublisherName());
      pkg.setVersion(pinfo.getPackageVersion());
      if (!pinfo.isCreated()) pkg.setInstalldate(pinfo.getLastActionDate());
      pkg.setInstaller(pinfo.getLastActionByUser());
      pkg.setPackageStatus(getInstalledStatus(pinfo));
      pkg.setConfigStatus(getConfiguredStatus(pinfo));
      pkg.setCategory(pinfo.isSystem() ? SYSTEM : USER);
      boolean isPkgLocked = !pinfo.isEditable();
      pkg.setLockStatus(isPkgLocked ? PACKAGE_LOCKED : PACKAGE_UNLOCKED);
      packages.add(pkg);
    }
    return packages;
  }

  /**
   * REST endpoint: reapplies visibility settings to the supplied packages.
   *
   * @param packageNames comma separated list of package names to reapply visibility to, may not be
   *     blank.
   * @return the UI response indicating success or failure, never <code>null</code>.
   */
  @GET
  @Path("/reapplyVisibility")
  @Produces({MediaType.APPLICATION_XML, MediaType.APPLICATION_JSON})
  public PSPkgUiResponse reapplyVisibility(@QueryParam("packageNames") String packageNames) {
    if (StringUtils.isBlank(packageNames)) {
      return new PSPkgUiResponse(
          PSPkgUiResponseType.FAILURE,
          "Skipping the reapplying of visibility settings as packageNames parameter value is"
              + " empty");
    }
    try {
      return PSPackageServiceHelper.applyPackageVisibility(packageNames);
    } catch (Exception e) {
      return new PSPkgUiResponse(PSPkgUiResponseType.FAILURE, e.getLocalizedMessage());
    }
  }

  /**
   * REST endpoint: reapplies configuration settings to the supplied packages.
   *
   * @param packageNames comma separated list of package names to reapply configuration to, may not
   *     be blank.
   * @return the UI response indicating success or failure, never <code>null</code>.
   */
  @GET
  @Path("/reapplyConfigs")
  @Produces({MediaType.APPLICATION_XML, MediaType.APPLICATION_JSON})
  public PSPkgUiResponse reapplyConfiguration(@QueryParam("packageNames") String packageNames) {
    if (StringUtils.isBlank(packageNames)) {
      return new PSPkgUiResponse(
          PSPkgUiResponseType.FAILURE,
          "Skipping the reapplying of configuration settings as packageNames parameter value is"
              + " empty");
    }
    try {
      return PSPackageServiceHelper.applyConfiguartion(packageNames);
    } catch (Exception e) {
      return new PSPkgUiResponse(PSPkgUiResponseType.FAILURE, e.getLocalizedMessage());
    }
  }

  /**
   * REST endpoint: returns the communities associated with each package.
   *
   * @return the package / community associations, never <code>null</code>.
   */
  @GET
  @Path("/packageCommunities")
  @Produces({MediaType.APPLICATION_XML, MediaType.APPLICATION_JSON})
  public PSPackageCommunities getPackageCommunities() {
    var pkgComms = new PSPackageCommunities();
    var pkgInfomap = PSPackageServiceHelper.getPkgGuidNameMap();
    var commsMap = getPkgCommsMap(pkgInfomap);
    for (var guid : pkgInfomap.keySet()) {
      var pkgComm = new PSPackageCommunity(pkgInfomap.get(guid), commsMap.get(guid));
      pkgComms.add(pkgComm);
    }
    return pkgComms;
  }

  /**
   * Gets the package / communities association.
   *
   * @param pkgInfomap the package ID/name map, assumed not null.
   * @return the map that maps the package ID to its associated communities. The associated
   *     communities is a comma delimited string of community names.
   */
  private Map<IPSGuid, String> getPkgCommsMap(Map<IPSGuid, String> pkgInfomap) {
    var srv = PSConfigServiceLocator.getConfigService();
    var result = new HashMap<IPSGuid, String>();
    for (var pkg : pkgInfomap.entrySet()) {
      var names = srv.loadCommunityVisibility(pkg.getValue());
      result.put(pkg.getKey(), PSPackageServiceHelper.getStringFromList(names));
    }
    return result;
  }

  /**
   * REST endpoint: returns the packages associated with each community.
   *
   * @return the community / package associations, never <code>null</code>.
   */
  @GET
  @Path("/communityPackages")
  @Produces({MediaType.APPLICATION_XML, MediaType.APPLICATION_JSON})
  public PSCommunityPackages getCommunityPackages() {
    return PSPackageServiceHelper.getCommunityPackages();
  }

  /**
   * REST endpoint: updates the communities associated with a package.
   *
   * @param packageName the package name, may not be blank.
   * @param selectedComms comma separated list of community names to associate with the package.
   * @return the UI response indicating success or failure, never <code>null</code>.
   */
  @POST
  @Path("/updatePackageCommunities")
  @Consumes("application/x-www-form-urlencoded")
  @Produces({MediaType.APPLICATION_XML, MediaType.APPLICATION_JSON})
  public PSPkgUiResponse postUpdatePackageCommunities(
      @QueryParam("packageName") String packageName,
      @QueryParam("selectedComms") String selectedComms) {
    var response = new PSPkgUiResponse(PSPkgUiResponseType.SUCCESS, "");
    try {
      var commList = getListFromString(selectedComms);
      updatePkgComms(packageName, commList, true);
    } catch (Exception e) {
      response.setType(PSPkgUiResponseType.FAILURE);
      response.setMessage(e.getLocalizedMessage());
    }
    return response;
  }

  /**
   * REST endpoint: updates the packages associated with a community.
   *
   * @param communityName the community name, may not be blank.
   * @param selectedPkgs comma separated list of package names to associate with the community.
   * @return the UI response indicating success or failure, never <code>null</code>.
   */
  @POST
  @Path("/updateCommunityPackages")
  @Consumes("application/x-www-form-urlencoded")
  @Produces({MediaType.APPLICATION_XML, MediaType.APPLICATION_JSON})
  public PSPkgUiResponse postUpdateCommunityPackages(
      @QueryParam("communityName") String communityName,
      @QueryParam("selectedPkgs") String selectedPkgs) {
    var response = new PSPkgUiResponse(PSPkgUiResponseType.SUCCESS, "");
    try {
      updateComPkgs(communityName, selectedPkgs);
    } catch (Exception e) {
      response.setType(PSPkgUiResponseType.FAILURE);
      response.setMessage(e.getLocalizedMessage());
    }
    return response;
  }

  /**
   * REST endpoint: uninstalls the supplied packages.
   *
   * @param packageNames the package name to uninstall, may not be <code>null</code>.
   * @return the uninstall messages, never <code>null</code>.
   * @throws PSNotFoundException if a referenced package cannot be found.
   */
  @POST
  @Path("/uninstallPackage")
  @Consumes("application/x-www-form-urlencoded")
  @Produces({MediaType.APPLICATION_XML, MediaType.APPLICATION_JSON})
  public PSUninstallMessages postUninstallPackage(@QueryParam("packageName") String packageNames)
      throws PSNotFoundException {
    var msgs = new PSUninstallMessages();
    var pkgUninstall = new PSPackageUninstall();
    msgs.setMessages(pkgUninstall.uninstallPackages(packageNames));
    return msgs;
  }

  /**
   * REST endpoint: checks package dependencies before uninstall.
   *
   * @param packageName the package name, may not be <code>null</code>.
   * @return the uninstall messages, never <code>null</code>.
   * @throws PSNotFoundException if a referenced package cannot be found.
   */
  @POST
  @Path("/checkPackageDependencies")
  @Consumes("application/x-www-form-urlencoded")
  @Produces({MediaType.APPLICATION_XML, MediaType.APPLICATION_JSON})
  public PSUninstallMessages postCheckPackageDependencies(
      @QueryParam("packageName") String packageName) throws PSNotFoundException {
    var msgs = new PSUninstallMessages();
    var pkgUninstall = new PSPackageUninstall();
    msgs.setMessages(pkgUninstall.checkPackageDepedencies(packageName));
    return msgs;
  }

  /**
   * REST endpoint: returns the validation results for the supplied package.
   *
   * @param packageName the package name, may not be <code>null</code>.
   * @return the UI response containing the validation results, never <code>null</code>.
   */
  @GET
  @Path("/validationResults")
  @Produces({MediaType.APPLICATION_XML, MediaType.APPLICATION_JSON})
  public PSPkgUiResponse getValidationResults(@QueryParam("packageName") String packageName) {
    try {
      return PSPackageServiceHelper.getValidationResults(packageName);
    } catch (Exception e) {
      return new PSPkgUiResponse(PSPkgUiResponseType.FAILURE, e.getLocalizedMessage());
    }
  }

  /**
   * REST endpoint: returns the server user session timeout.
   *
   * @return the UI response containing the session timeout in seconds, never <code>null</code>.
   */
  @GET
  @Path("serverTimeout")
  @Produces({MediaType.APPLICATION_XML, MediaType.APPLICATION_JSON})
  public PSPkgUiResponse getServerTimeout() {
    int sto = PSServer.getServerConfiguration().getUserSessionTimeout();
    return new PSPkgUiResponse(PSPkgUiResponseType.SUCCESS, String.valueOf(sto));
  }

  /**
   * REST endpoint: converts an installed package to its source representation.
   *
   * @param packageName the package name to convert, may not be <code>null</code>.
   * @return the UI response indicating success or failure, never <code>null</code>.
   */
  @POST
  @Path("/convertPackage")
  @Consumes("application/x-www-form-urlencoded")
  @Produces({MediaType.APPLICATION_XML, MediaType.APPLICATION_JSON})
  public PSPkgUiResponse postConvertPackage(@QueryParam("packageName") String packageName) {
    try {
      var cs = new PSConvertToSource();
      var result = cs.convert(packageName);
      var type = result.getFirst() ? PSPkgUiResponseType.SUCCESS : PSPkgUiResponseType.FAILURE;
      var message = result.getSecond();
      return new PSPkgUiResponse(type, message);
    } catch (Exception e) {
      ms_logger.error("error converting package", e);
      return new PSPkgUiResponse(PSPkgUiResponseType.FAILURE, e.getLocalizedMessage());
    }
  }

  /**
   * REST endpoint: uploads and installs a {@code .ppkg} package archive (#8398). Invalid uploads
   * fail closed with an HTTP 400 and an operator-readable {@link PSPkgUiResponse} failure message.
   *
   * @param attachments multipart upload parts containing the {@code .ppkg} file, may be empty.
   * @return HTTP 200 with {@link PSPkgUiResponse} on success, 400 validation failure, 403 without
   *     Admin role, or 500 when installation fails.
   */
  @POST
  @Path("/installPackage")
  @Consumes(MediaType.MULTIPART_FORM_DATA)
  @Produces(MediaType.APPLICATION_JSON)
  public Response postInstallPackage(List<Attachment> attachments) {
    java.nio.file.Path tempFile = null;
    try {
      verifyAdmin();
      Attachment attachment = PSPackageUploadValidator.selectAttachment(attachments);
      ContentDisposition disposition = attachment.getContentDisposition();
      String filename =
          PSPackageUploadValidator.validateFilename(
              disposition == null ? null : disposition.getFilename());
      String packageName = PSPackageUploadValidator.packageNameFromArchiveFileName(filename);
      java.nio.file.Path tempDir = getPackageTempDir();
      Files.createDirectories(tempDir);
      tempFile = Files.createTempFile(tempDir, "ppkg-upload-", ".ppkg");
      try (InputStream in = attachment.getObject(InputStream.class)) {
        PSPackageUploadValidator.copyValidated(
            in, tempFile, PSPackageUploadValidator.MAX_PACKAGE_BYTES);
      }
      getPackageInstaller().installPackage(tempFile.toFile());
      return Response.ok(
              new PSPkgUiResponse(
                  PSPkgUiResponseType.SUCCESS,
                  "Installed package " + packageName + " from " + filename + "."),
              MediaType.APPLICATION_JSON_TYPE)
          .build();
    } catch (PSPackageUploadValidator.PSPackageValidationException e) {
      return failureResponse(Response.Status.BAD_REQUEST, e.getMessage());
    } catch (SecurityException e) {
      return failureResponse(
          Response.Status.FORBIDDEN, "Admin role is required to install packages.");
    } catch (Exception e) {
      ms_logger.error("Failed to install uploaded package", e);
      return failureResponse(
          Response.Status.INTERNAL_SERVER_ERROR,
          "Failed to install package: "
              + StringUtils.defaultString(e.getLocalizedMessage(), e.getClass().getSimpleName()));
    } finally {
      deleteTempFile(tempFile);
    }
  }

  /**
   * REST endpoint: lists the design-object elements recorded for an installed package (#8398).
   *
   * @param packageName the installed package descriptor name, may not be blank.
   * @return HTTP 200 with {@link PSPackageElements}, 400 when missing, 403 without Admin role, or
   *     404 when the package is unknown.
   */
  @GET
  @Path("/packageElements")
  @Produces(MediaType.APPLICATION_JSON)
  public Response getPackageElements(@QueryParam("packageName") String packageName) {
    try {
      verifyAdmin();
      if (StringUtils.isBlank(packageName)) {
        return failureResponse(Response.Status.BAD_REQUEST, "packageName is required.");
      }
      String name = packageName.trim();
      IPSPkgInfoService pkgService = getPkgService();
      PSPkgInfo info = pkgService.findPkgInfo(name);
      if (info == null) {
        return failureResponse(Response.Status.NOT_FOUND, "Package not found: " + name);
      }
      PSPackageElements elements =
          new PSPackageElements(StringUtils.defaultIfBlank(info.getPackageDescriptorName(), name));
      for (PSPkgElement element : pkgService.findPkgElements(info.getGuid())) {
        elements.add(toPackageElement(element));
      }
      return Response.ok(elements, MediaType.APPLICATION_JSON_TYPE).build();
    } catch (SecurityException e) {
      return failureResponse(
          Response.Status.FORBIDDEN, "Admin role is required to inspect packages.");
    } catch (Exception e) {
      ms_logger.error("Failed to list elements for package {}", packageName, e);
      return failureResponse(
          Response.Status.INTERNAL_SERVER_ERROR,
          "Failed to inspect package elements: "
              + StringUtils.defaultString(e.getLocalizedMessage(), e.getClass().getSimpleName()));
    }
  }

  /**
   * REST endpoint: exports an installed package as a downloadable {@code .ppkg} archive via {@link
   * com.percussion.deployer.server.PSExportJob} (#8398).
   *
   * @param packageName the installed package descriptor name, may not be blank.
   * @return HTTP 200 octet-stream with {@code Content-Disposition} attachment, 400 when missing,
   *     403 without Admin role, 404 when unknown, or 500 when the export fails.
   */
  @GET
  @Path("/exportPackage")
  @Produces(MediaType.APPLICATION_OCTET_STREAM)
  public Response getExportPackage(@QueryParam("packageName") String packageName) {
    try {
      verifyAdmin();
      if (StringUtils.isBlank(packageName)) {
        return failureResponse(Response.Status.BAD_REQUEST, "packageName is required.");
      }
      PSPackageExport.ExportResult result = getPackageExporter().export(packageName.trim());
      return archiveDownloadResponse(result);
    } catch (PSPackageExport.PSPackageNotFoundException e) {
      return failureResponse(Response.Status.NOT_FOUND, e.getMessage());
    } catch (IllegalArgumentException e) {
      return failureResponse(Response.Status.BAD_REQUEST, e.getMessage());
    } catch (PSPackageExport.PSPackageExportException e) {
      ms_logger.error("Failed to export package {}", packageName, e);
      return failureResponse(Response.Status.INTERNAL_SERVER_ERROR, e.getMessage());
    } catch (SecurityException e) {
      return failureResponse(
          Response.Status.FORBIDDEN, "Admin role is required to export packages.");
    } catch (Exception e) {
      ms_logger.error("Unexpected error exporting package {}", packageName, e);
      return failureResponse(
          Response.Status.INTERNAL_SERVER_ERROR,
          "Failed to export package: "
              + StringUtils.defaultString(e.getLocalizedMessage(), e.getClass().getSimpleName()));
    }
  }

  /**
   * REST endpoint: lists the deployable design-object types selectable in the Package Builder
   * (#8549).
   *
   * @return HTTP 200 with a JSON array of design-object types, 403 without Admin role, or 500 when
   *     the catalog lookup fails.
   */
  @GET
  @Path("/builderTypes")
  @Produces(MediaType.APPLICATION_JSON)
  public Response getBuilderTypes() {
    try {
      verifyAdmin();
      var types = getPackageBuilder().listTypes();
      return Response.ok(PSPackageBuilder.toJson(types), MediaType.APPLICATION_JSON_TYPE).build();
    } catch (SecurityException e) {
      return failureResponse(
          Response.Status.FORBIDDEN, "Admin role is required to build packages.");
    } catch (Exception e) {
      ms_logger.error("Failed to list package builder design object types", e);
      return failureResponse(
          Response.Status.INTERNAL_SERVER_ERROR,
          "Failed to list design object types: " + errorMessage(e));
    }
  }

  /**
   * REST endpoint: lists existing design objects of one deployable type for the Package Builder
   * (#8549).
   *
   * @param type the dependency object type, may not be blank.
   * @return HTTP 200 with a JSON array of design objects, 400 when missing, 403 without Admin
   *     role, 404 for an unknown type, or 500 when cataloging fails.
   */
  @GET
  @Path("/builderObjects")
  @Produces(MediaType.APPLICATION_JSON)
  public Response getBuilderObjects(@QueryParam("type") String type) {
    try {
      verifyAdmin();
      if (StringUtils.isBlank(type)) {
        return failureResponse(Response.Status.BAD_REQUEST, "Design object type is required.");
      }
      String trimmed = type.trim();
      var objects = getPackageBuilder().listObjects(currentRequest(), trimmed);
      return Response.ok(PSPackageBuilder.toJson(objects), MediaType.APPLICATION_JSON_TYPE).build();
    } catch (SecurityException e) {
      return failureResponse(
          Response.Status.FORBIDDEN, "Admin role is required to build packages.");
    } catch (PSPackageBuilder.PSPackageBuilderValidationException e) {
      return failureResponse(Response.Status.BAD_REQUEST, e.getMessage());
    } catch (PSPackageBuilder.PSPackageBuilderNotFoundException e) {
      return failureResponse(Response.Status.NOT_FOUND, e.getMessage());
    } catch (Exception e) {
      ms_logger.error("Failed to list package builder design objects for type {}", type, e);
      return failureResponse(
          Response.Status.INTERNAL_SERVER_ERROR,
          "Failed to list design objects: " + errorMessage(e));
    }
  }

  /**
   * REST endpoint: resolves the dependency tree for selected design objects without writing an
   * archive (#8549).
   *
   * @param body JSON request body {@code {"objects":[{"type":"..","id":".."}]}}, may not be blank.
   * @return HTTP 200 with {@link PSPackageBuilderDependencyPreview}, 400 for invalid selection,
   *     403 without Admin role, or 500 when dependency resolution fails.
   */
  @POST
  @Path("/resolveBuilderDependencies")
  @Consumes(MediaType.TEXT_PLAIN)
  @Produces(MediaType.APPLICATION_JSON)
  public Response postResolveBuilderDependencies(String body) {
    try {
      verifyAdmin();
      if (body != null && body.length() > PSPackageBuilder.MAX_REQUEST_CHARS) {
        return failureResponse(
            Response.Status.BAD_REQUEST, "Package builder request is too large.");
      }
      var selections = PSPackageBuilder.parseSelectionsRequest(body);
      var preview =
          getPackageBuilder().previewDependencies(currentRequest(), selections);
      return Response.ok(PSPackageBuilder.toJson(preview), MediaType.APPLICATION_JSON_TYPE).build();
    } catch (SecurityException e) {
      return failureResponse(
          Response.Status.FORBIDDEN, "Admin role is required to build packages.");
    } catch (PSPackageBuilder.PSPackageBuilderValidationException e) {
      return failureResponse(Response.Status.BAD_REQUEST, e.getMessage());
    } catch (Exception e) {
      ms_logger.error("Failed to resolve package builder dependencies", e);
      return failureResponse(
          Response.Status.INTERNAL_SERVER_ERROR,
          "Failed to resolve package dependencies: " + errorMessage(e));
    }
  }

  /**
   * REST endpoint: builds a new {@code .ppkg} package archive from selected design objects and
   * metadata (#8549). The archive is streamed as an {@code application/octet-stream} attachment.
   *
   * @param body JSON request body with package metadata and {@code objects}, may not be blank.
   * @return HTTP 200 octet-stream with {@code Content-Disposition}, 400 for invalid metadata or
   *     selection, 403 without Admin role, or 500 when the export job fails.
   */
  @POST
  @Path("/buildPackage")
  @Consumes(MediaType.TEXT_PLAIN)
  @Produces(MediaType.APPLICATION_OCTET_STREAM)
  public Response postBuildPackage(String body) {
    try {
      verifyAdmin();
      if (body != null && body.length() > PSPackageBuilder.MAX_REQUEST_CHARS) {
        return failureResponse(
            Response.Status.BAD_REQUEST, "Package build request is too large.");
      }
      var spec = PSPackageBuilder.parseBuildRequest(body);
      PSPackageExport.ExportResult result =
          getPackageBuilder().buildPackage(currentRequest(), spec);
      return archiveDownloadResponse(result);
    } catch (SecurityException e) {
      return failureResponse(
          Response.Status.FORBIDDEN, "Admin role is required to build packages.");
    } catch (PSPackageBuilder.PSPackageBuilderValidationException e) {
      return failureResponse(Response.Status.BAD_REQUEST, e.getMessage());
    } catch (PSPackageBuilder.PSPackageBuilderException e) {
      ms_logger.error("Failed to build package from design objects", e);
      return failureResponse(Response.Status.INTERNAL_SERVER_ERROR, e.getMessage());
    } catch (Exception e) {
      ms_logger.error("Unexpected error building package from design objects", e);
      return failureResponse(
          Response.Status.INTERNAL_SERVER_ERROR,
          "Failed to build package: " + errorMessage(e));
    }
  }

  /**
   * Updates the supplied packages and elements with the given community name. Loops through all
   * other package elements and removes the supplied community entry if exists.
   *
   * @param communityName name of the community must not be null.
   * @param selectedPkgs NAME_SEPARATOR separated list of package names.
   */
  private void updateComPkgs(String communityName, String selectedPkgs) {
    var commList = getListFromString(communityName);
    var pkgs = getListFromString(selectedPkgs);
    for (var pkg : pkgs) {
      if (StringUtils.isBlank(pkg)) continue;
      updatePkgComms(pkg, commList, false);
    }
    var pInfos = getPkgService().findAllPkgInfos();
    var objectGuids = new ArrayList<IPSGuid>();
    for (var info : pInfos) {
      if (pkgs.contains(info.getPackageDescriptorName())) continue;
      var pkgGuid = info.getGuid();
      objectGuids.add(pkgGuid);
      var pkgElems = getPkgService().findPkgElements(pkgGuid);
      for (var element : pkgElems) {
        objectGuids.add(element.getObjectGuid());
      }
    }
    var pkgVis = new PSPackageVisibility();
    pkgVis.clearCommunity(communityName, objectGuids);
  }

  /**
   * Applies the supplied communities on to the package and package elements.
   *
   * @param pkgName the name of an existing package.
   * @param commList a list of community names. If this is null, then apply all existing communities
   *     to the given package.
   * @param clearOtherEntries if true clears other community entries from the objects and applies
   *     the supplied communities. Otherwise leaves the current communities as is.
   */
  private void updatePkgComms(
      String pkgName, Collection<String> commList, boolean clearOtherEntries) {
    if (commList == null) throw new IllegalArgumentException("commList may not be null.");
    PSPackageServiceHelper.updatePkgCommunities(pkgName, commList, clearOtherEntries);
  }

  /**
   * Converts a comma delimited name list (as string) to a list of strings.
   *
   * @param commaList the comma delimited name list, assumed not blank.
   * @return the converted list, never null, may be empty.
   */
  private List<String> getListFromString(String commaList) {
    if (StringUtils.isBlank(commaList)) return Collections.emptyList();
    return Arrays.stream(commaList.split(NAME_SEPARATOR))
        .map(String::trim)
        .filter(s -> !s.isEmpty())
        .collect(Collectors.toList());
  }

  /**
   * Returns the configuration service.
   *
   * @return the service instance, never null.
   */
  private IPSConfigService getConfigService() {
    return PSConfigServiceLocator.getConfigService();
  }

  /**
   * Returns the package info service.
   *
   * @return the service, never null.
   */
  private IPSPkgInfoService getPkgService() {
    return pkgInfoServiceOverride != null
        ? pkgInfoServiceOverride
        : PSPkgInfoServiceLocator.getPkgInfoService();
  }

  /**
   * Converts a package element entity into its REST DTO.
   *
   * @param element the package element, may not be {@code null}.
   * @return the DTO, never {@code null}.
   */
  static PSPackageElement toPackageElement(PSPkgElement element) {
    if (element == null) {
      throw new IllegalArgumentException("element may not be null");
    }
    int type = element.getObjectType();
    PSTypeEnum typeEnum = PSTypeEnum.valueOf(type);
    String typeName = typeEnum == null ? "Unknown (" + type + ")" : typeEnum.getDisplayName();
    String objectGuid;
    try {
      objectGuid = element.getObjectGuid() == null ? null : element.getObjectGuid().toString();
    } catch (RuntimeException e) {
      objectGuid = element.getObjectUuid() + ":" + type;
    }
    return new PSPackageElement(objectGuid, type, typeName, element.getVersion());
  }

  /**
   * Builds a fail-closed JSON error response with the standard package UI response body.
   *
   * @param status the HTTP status.
   * @param message the operator-readable message.
   * @return the response, never {@code null}.
   */
  private static Response failureResponse(Response.Status status, String message) {
    return Response.status(status)
        .entity(new PSPkgUiResponse(PSPkgUiResponseType.FAILURE, message))
        .type(MediaType.APPLICATION_JSON_TYPE)
        .build();
  }

  /**
   * Streams a generated package archive and deletes the temp file after the response is written.
   *
   * @param result the export result, never {@code null}.
   * @return the octet-stream download response, never {@code null}.
   */
  private static Response archiveDownloadResponse(PSPackageExport.ExportResult result) {
    File archive = result.getArchiveFile();
    StreamingOutput stream =
        output -> {
          try (InputStream in = Files.newInputStream(archive.toPath())) {
            in.transferTo(output);
          } finally {
            deleteTempFile(archive.toPath());
          }
        };
    String disposition = "attachment; filename=" + '"' + result.getFilename() + '"';
    return Response.ok(stream, MediaType.APPLICATION_OCTET_STREAM_TYPE)
        .header("Content-Disposition", disposition)
        .header("Content-Length", archive.length())
        .build();
  }

  /**
   * Formats an exception message for fail-closed API error responses.
   *
   * @param e the exception, never {@code null}.
   * @return the operator-readable message, never {@code null}.
   */
  private static String errorMessage(Throwable e) {
    return StringUtils.defaultString(e.getLocalizedMessage(), e.getClass().getSimpleName());
  }

  /**
   * Returns the active CMS request when present, or {@code null} outside a request context.
   *
   * @return the active request or {@code null}.
   */
  private static PSRequest currentRequest() {
    return (PSRequest) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_PSREQUEST);
  }

  /**
   * Deletes a temp file if present, ignoring I/O failures.
   *
   * @param tempFile the file to delete, may be {@code null}.
   */
  private static void deleteTempFile(java.nio.file.Path tempFile) {
    if (tempFile == null) {
      return;
    }
    try {
      Files.deleteIfExists(tempFile);
    } catch (Exception e) {
      ms_logger.debug("Unable to delete temp package file {}", tempFile, e);
    }
  }

  /** Verifies the current request has server administration access. */
  private void verifyAdminAccess() {
    PSRequest request = (PSRequest) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_PSREQUEST);
    if (request == null) {
      throw new SecurityException("An authenticated Admin request is required.");
    }
    try {
      PSServer.checkAccessLevel(request, PSAclEntry.SACE_ADMINISTER_SERVER);
    } catch (Exception e) {
      throw new SecurityException("Admin role is required for package management operations.", e);
    }
  }

  /** Runs the configured admin verifier. */
  private void verifyAdmin() {
    if (adminVerifier != null) {
      adminVerifier.run();
    }
  }

  /**
   * Returns the package installer used for uploads.
   *
   * @return the installer, never {@code null}.
   */
  private IPSPackageInstaller getPackageInstaller() {
    if (packageInstaller == null) {
      packageInstaller = new PSLocalDeployerClient();
    }
    return packageInstaller;
  }

  /**
   * Returns the package exporter used for downloads.
   *
   * @return the exporter, never {@code null}.
   */
  private PSPackageExport getPackageExporter() {
    if (packageExporter == null) {
      packageExporter = new PSPackageExport();
    }
    return packageExporter;
  }

  /**
   * Returns the Package Builder used for authoring and dependency preview.
   *
   * @return the builder, never {@code null}.
   */
  private PSPackageBuilder getPackageBuilder() {
    if (packageBuilder == null) {
      packageBuilder = new PSPackageBuilder();
    }
    return packageBuilder;
  }

  /**
   * Resolves the temp directory used for uploaded archives.
   *
   * @return the temp directory, never {@code null}.
   */
  private java.nio.file.Path getPackageTempDir() {
    if (packageTempDirSupplier != null) {
      return packageTempDirSupplier.get();
    }
    return PSServer.getRxDir()
        .toPath()
        .resolve(IPSDeployConstants.DEPLOYMENT_ROOT)
        .resolve("server")
        .resolve("TempPackages");
  }

  // Package-private test seams (#8398).
  void setAdminVerifier(Runnable adminVerifier) {
    this.adminVerifier = adminVerifier;
  }

  void setPkgInfoServiceForTest(IPSPkgInfoService pkgInfoService) {
    this.pkgInfoServiceOverride = pkgInfoService;
  }

  void setPackageInstallerForTest(IPSPackageInstaller packageInstaller) {
    this.packageInstaller = packageInstaller;
  }

  void setPackageExporterForTest(PSPackageExport packageExporter) {
    this.packageExporter = packageExporter;
  }

  void setPackageTempDirSupplierForTest(Supplier<java.nio.file.Path> packageTempDirSupplier) {
    this.packageTempDirSupplier = packageTempDirSupplier;
  }

  void setPackageBuilderForTest(PSPackageBuilder packageBuilder) {
    this.packageBuilder = packageBuilder;
  }

  private Runnable adminVerifier = this::verifyAdminAccess;
  private IPSPkgInfoService pkgInfoServiceOverride;
  private IPSPackageInstaller packageInstaller;
  private PSPackageExport packageExporter;
  private PSPackageBuilder packageBuilder;
  private Supplier<java.nio.file.Path> packageTempDirSupplier;

  /**
   * Determines install status of the package.
   *
   * @param info assumed not null.
   * @return the status code.
   */
  private String getInstalledStatus(PSPkgInfo info) {
    if (info.getLastAction().equals(PackageAction.UNINSTALL)) return UNINSTALLED;
    if (info.isSuccessfullyInstalled()) return SUCCESS;
    return ERROR;
  }

  /**
   * Determines configured status of the package.
   *
   * @param info assumed not null.
   * @return the status code.
   */
  private String getConfiguredStatus(PSPkgInfo info) {
    if (info.isCreated()
        || !info.isSuccessfullyInstalled()
        || info.getLastAction().equals(PackageAction.UNINSTALL)) return NONE;

    var cfgService = PSConfigServiceLocator.getConfigService();
    var cfgs = cfgService.getConfigStatus(info.getPackageDescriptorName());
    if (cfgs.isEmpty() && info.isSuccessfullyInstalled()) return NONE;
    if (cfgs.get(0).getStatus() == ConfigStatus.SUCCESS) return SUCCESS;
    return ERROR;
  }

  // Constants for installed and configured status;
  static final String SUCCESS = "Success";
  static final String ERROR = "Error";
  static final String WARNING = "Warning";
  static final String NONE = "None";
  static final String INFO = "Info";
  static final String UNINSTALLED = "Uninstall";

  // Constants for package categories
  static final String SYSTEM = "System";
  static final String USER = "User";

  // Constants for package lock status
  static final String PACKAGE_LOCKED = "Locked";
  static final String PACKAGE_UNLOCKED = "Unlocked";

  /** Separator used for separating communities. */
  public static final String NAME_SEPARATOR = ",";

  /** The logger for this class. */
  private static final Logger ms_logger = LogManager.getLogger("PSPackageService");
}
