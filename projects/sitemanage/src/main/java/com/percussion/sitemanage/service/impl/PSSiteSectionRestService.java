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

package com.percussion.sitemanage.service.impl;

import static com.percussion.share.web.service.PSRestServicePathConstants.DELETE_PATH;
import static com.percussion.share.web.service.PSRestServicePathConstants.ID_PATH_PARAM;
import static com.percussion.share.web.service.PSRestServicePathConstants.LOAD_PATH;
import static org.apache.commons.lang3.Validate.notNull;

import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.share.data.PSNoContent;
import com.percussion.share.service.IPSDataService;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSParameterValidationUtils;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.sitemanage.data.PSCreateExternalLinkSection;
import com.percussion.sitemanage.data.PSCreateSectionFromFolderRequest;
import com.percussion.sitemanage.data.PSCreateSiteSection;
import com.percussion.sitemanage.data.PSMoveSiteSection;
import com.percussion.sitemanage.data.PSReplaceLandingPage;
import com.percussion.sitemanage.data.PSSectionNode;
import com.percussion.sitemanage.data.PSSiteBlogPosts;
import com.percussion.sitemanage.data.PSSiteBlogProperties;
import com.percussion.sitemanage.data.PSSiteBlogPropertiesList;
import com.percussion.sitemanage.data.PSSiteSection;
import com.percussion.sitemanage.data.PSSiteSectionList;
import com.percussion.sitemanage.data.PSSectionLandingTemplate;
import com.percussion.sitemanage.data.PSSiteSectionProperties;
import com.percussion.sitemanage.data.PSUpdateSectionLink;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.nio.charset.StandardCharsets;
import java.text.MessageFormat;
import java.util.List;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * The actual implementation of the CRUD service for site sections.
 *
 * @author YuBingChen
 */

// REFACTORED: CP-JAVA11
@Path("/section")
@Component("siteSectionRestService")
@Lazy
public class PSSiteSectionRestService {
  private static final Logger log = LogManager.getLogger(PSSiteSectionRestService.class);

  /** The base SiteSectionService */
  private final PSSiteSectionService siteSectionService;

  @Autowired
  public PSSiteSectionRestService(PSSiteSectionService siteSectionService) {
    notNull(siteSectionService);
    this.siteSectionService = siteSectionService;
  }

  @POST
  @Path("/create")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSiteSection create(PSCreateSiteSection req) throws PSDataServiceException {
    try {
      return siteSectionService.create(req);
    } catch (PSDataServiceException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @POST
  @Path("/createExternalLinkSection")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSiteSection createExternalLinkSection(PSCreateExternalLinkSection req)
      throws IPSSiteSectionService.PSSiteSectionException,
          PSValidationException,
          IPSPathService.PSPathNotFoundServiceException {
    try {
      return siteSectionService.createExternalLinkSection(req);
    } catch (IPSSiteSectionService.PSSiteSectionException
        | PSValidationException
        | IPSPathService.PSPathNotFoundServiceException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @GET
  @Path("/createSectionLink/{targetSectionGuid}/{parentSectionGuid}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSiteSection createSectionLink(
      @PathParam("targetSectionGuid") String targetSectionGuid,
      @PathParam("parentSectionGuid") String parentSectionGuid)
      throws IPSSiteSectionService.PSSiteSectionException {
    try {
      return siteSectionService.createSectionLink(targetSectionGuid, parentSectionGuid);
    } catch (IPSSiteSectionService.PSSiteSectionException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @POST
  @Path("/createSectionFromFolder")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSiteSection createSectionFromFolder(PSCreateSectionFromFolderRequest req)
      throws PSDataServiceException {
    try {
      return siteSectionService.createSectionFromFolder(req);
    } catch (PSDataServiceException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @GET
  @Path("/deleteSectionLink/{sectionGuid}/{parentSectionGuid}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSNoContent deleteSectionLink(
      @PathParam("sectionGuid") String sectionGuid,
      @PathParam("parentSectionGuid") String parentSectionGuid) {
    notNull(sectionGuid);
    notNull(parentSectionGuid);
    return siteSectionService.deleteSectionLink(sectionGuid, parentSectionGuid);
  }

  @POST
  @Path("/updateExternalLink/{sectionGuid}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSiteSection updateExternalLink(
      @PathParam("sectionGuid") String sectionGuid, PSCreateExternalLinkSection req)
      throws IPSSiteSectionService.PSSiteSectionException, PSValidationException {
    try {
      return siteSectionService.updateExternalLink(sectionGuid, req);
    } catch (IPSSiteSectionService.PSSiteSectionException | PSValidationException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @POST
  @Path("/updateSectionLink")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSiteSection updateSectionLink(PSUpdateSectionLink req)
      throws IPSSiteSectionService.PSSiteSectionException {
    try {
      return siteSectionService.updateSectionLink(req);
    } catch (IPSSiteSectionService.PSSiteSectionException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @GET
  @Path("/blogs/{siteName}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  // TODO: Remove me @SuppressFBWarnings("NP_NULL_ON_SOME_PATH")
  public List<PSSiteBlogProperties> getBlogsForSite(@PathParam("siteName") String siteName)
      throws PSValidationException {
    try {
      return new PSSiteBlogPropertiesList(siteSectionService.getBlogsForSite(siteName));
    } catch (PSValidationException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @GET
  @Path("/allBlogs")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSSiteBlogProperties> getAllBlogs() throws PSDataServiceException {
    try {
      return new PSSiteBlogPropertiesList(siteSectionService.getAllBlogs());
    } catch (PSDataServiceException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @GET
  @Path("/blogPosts/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSiteBlogPosts getBlogPosts(@PathParam("id") String id)
      throws IPSSiteSectionService.PSSiteSectionException, PSValidationException {
    try {
      return siteSectionService.getBlogPosts(id);
    } catch (PSValidationException | IPSSiteSectionService.PSSiteSectionException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @POST
  @Path("/updateBlog")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSiteBlogProperties updateBlog(PSSiteBlogProperties req)
      throws PSValidationException, PSDataServiceException {
    if (req == null) {
      throw new WebApplicationException("blog properties are required", 400);
    }
    try {
      return siteSectionService.updateBlog(req);
    } catch (IllegalArgumentException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (PSDataServiceException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @GET
  @Path("/landingTemplate/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSectionLandingTemplate loadLandingTemplate(@PathParam("id") String id) {
    try {
      return siteSectionService.loadSectionLandingTemplate(id);
    } catch (PSSiteSectionService.PSSectionLandingTemplateStatus e) {
      throw new WebApplicationException(e.getMessage(), e.httpStatus());
    }
  }

  @POST
  @Path("/landingTemplate")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSectionLandingTemplate changeLandingTemplate(PSSectionLandingTemplate request) {
    try {
      if (request == null) {
        throw new WebApplicationException("template is required", 400);
      }
      return siteSectionService.changeSectionLandingTemplate(
          request.getSectionId(), request.getTemplateId());
    } catch (PSSiteSectionService.PSSectionLandingTemplateStatus e) {
      throw new WebApplicationException(e.getMessage(), e.httpStatus());
    }
  }

  @GET
  @Path("/properties/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSiteSectionProperties getSectionProperties(@PathParam("id") String id)
      throws IPSSiteSectionService.PSSiteSectionException {
    try {
      return siteSectionService.getSectionProperties(id);
    } catch (IPSSiteSectionService.PSSiteSectionException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @POST
  @Path("/update")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSiteSection update(PSSiteSectionProperties req) throws PSDataServiceException {
    try {
      return siteSectionService.update(req);
    } catch (PSDataServiceException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @GET
  @Path("/tree/{siteName}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSectionNode loadTree(@PathParam("siteName") String siteName)
      throws IPSSiteSectionService.PSSiteSectionException, PSNotFoundException {
    try {
      PSSectionNode tree = siteSectionService.loadTree(siteName);
      if (tree == null) {
        return PSSectionNode.emptyTree(siteName, null);
      }
      if (tree.getChildNodes() == null) {
        tree.setChildNodes(java.util.Collections.emptyList());
      }
      return tree;
    } catch (IPSSiteSectionService.PSSiteSectionException e) {
      if (PSSiteSectionService.isMissingNavTreeMessage(e.getMessage())) {
        log.info("Site '{}' has no navigation tree; returning empty section tree", siteName);
        return PSSectionNode.emptyTree(siteName, null);
      }
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    } catch (PSNotFoundException e) {
      // Unknown site is an expected client outcome (404), consistent with
      // GET /services/sites/{name} — not a 500. Log at debug; the runtime
      // exception mapper honors the client WebApplicationException status
      // instead of mapping the rethrown runtime exception to 500 at ERROR.
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(
          "Site not found: " + siteName, Response.Status.NOT_FOUND);
    }
  }

  @GET
  @Path("/root/{siteName}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSiteSection loadRoot(@PathParam("siteName") String siteName)
      throws IPSSiteSectionService.PSSiteSectionException,
          PSNotFoundException,
          PSValidationException {
    try {
      return siteSectionService.loadRoot(siteName);
    } catch (PSNotFoundException pne) {
      // Unknown site is an expected client outcome, not a server failure (#8863):
      // keep the existing 400 validation semantics and log at debug only, mirroring
      // loadTree above. The parameters-validation mapper also logs at debug, so an
      // ERROR line here would falsely signal a server fault for a missing site.
      Object[] args = {siteName};
      String invalidMessage =
          new String(
              MessageFormat.format("The site with name: {0} does not exist", args)
                  .getBytes(StandardCharsets.UTF_8));
      log.debug(PSExceptionUtils.getDebugMessageForLog(pne));
      PSParameterValidationUtils.validateParameters("loadSite")
          .reject(siteName, invalidMessage)
          .throwIfInvalid();
    } catch (IPSSiteSectionService.PSSiteSectionException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
    return null;
  }

  @GET
  @Path(LOAD_PATH)
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSiteSection load(@PathParam(value = "id") String id)
      throws IPSSiteSectionService.PSSiteSectionException {
    try {
      return siteSectionService.load(id);
    } catch (IPSSiteSectionService.PSSiteSectionException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @DELETE
  @Path(DELETE_PATH)
  public void delete(@PathParam(ID_PATH_PARAM) String id)
      throws IPSDataService.DataServiceSaveException, PSValidationException {
    try {
      siteSectionService.delete(id);
    } catch (PSValidationException | IPSDataService.DataServiceSaveException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @DELETE
  @Path("/convertToFolder/{id}")
  public void convertToFolder(@PathParam("id") String id) throws PSValidationException {
    try {
      siteSectionService.convertToFolder(id);
    } catch (PSValidationException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @POST
  @Path("/childSections")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSSiteSection> loadChildSections(PSSiteSection section) {
    return new PSSiteSectionList(siteSectionService.loadChildSections(section));
  }

  @POST
  @Path("/replaceLandingPage")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSReplaceLandingPage replaceLandingPage(PSReplaceLandingPage request)
      throws PSDataServiceException {
    try {
      return siteSectionService.replaceLandingPage(request);
    } catch (PSDataServiceException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }

  @POST
  @Path("/move")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSSiteSection move(PSMoveSiteSection req)
      throws IPSSiteSectionService.PSSiteSectionException, PSValidationException {
    try {
      return siteSectionService.move(req);
    } catch (PSValidationException | IPSSiteSectionService.PSSiteSectionException e) {
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw e;
    }
  }
}
