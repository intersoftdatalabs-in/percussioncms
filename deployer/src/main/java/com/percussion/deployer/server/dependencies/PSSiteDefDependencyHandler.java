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

package com.percussion.deployer.server.dependencies;

import com.percussion.deployer.client.IPSDeployConstants;
import com.percussion.deployer.client.PSDeploymentManager;
import com.percussion.deployer.objectstore.PSDependency;
import com.percussion.deployer.objectstore.PSDependencyFile;
import com.percussion.deployer.objectstore.PSIdMap;
import com.percussion.deployer.objectstore.PSIdMapping;
import com.percussion.deployer.server.PSArchiveHandler;
import com.percussion.deployer.server.PSDependencyDef;
import com.percussion.deployer.server.PSDependencyMap;
import com.percussion.deployer.server.PSImportCtx;
import com.percussion.deployer.services.IPSDeployService;
import com.percussion.deployer.services.PSDeployServiceException;
import com.percussion.deployer.services.PSDeployServiceLocator;
import com.percussion.error.PSDeployException;
import com.percussion.security.PSSecurityToken;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.PSAssemblyServiceLocator;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.guidmgr.PSGuidUtils;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.publisher.IPSEdition;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.publisher.PSPublisherServiceLocator;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.sitemgr.PSSiteManagerLocator;
import com.percussion.services.sitemgr.data.PSSite;
import com.percussion.services.sitemgr.data.PSSiteProperty;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.types.PSPair;
import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.SAXException;
import com.intsof.percussioncms.auditlog.codes.DeploymentErrorCodes;

/** Class to handle packaging and deploying a site definition. */
public class PSSiteDefDependencyHandler extends PSDataObjectDependencyHandler {

  /**
   * Construct a dependency handler.
   *
   * @param def The def for the type supported by this handler. May not be <code>null</code> and
   *     must be of the type supported by this class. See {@link #getType()} for more info.
   * @param dependencyMap The full dependency map. May not be <code>null</code>.
   * @throws IllegalArgumentException if any param is invalid.
   */
  public PSSiteDefDependencyHandler(PSDependencyDef def, PSDependencyMap dependencyMap) {
    super(def, dependencyMap);
  }

  /**
   * ID Map context ids since PSSite does not give an opportunity to id map contexts during
   * deserialization and tries to load a non-existent Context
   *
   * @param siteStr never <code>null</code> the serialized output of site
   * @return a serialized site string with fixed context ids
   * @throws PSDeployException if xml parsing fails
   */
  private String fixContextsInXmlSite(PSImportCtx ctx, String siteStr) throws PSDeployException {
    Document doc = null;

    try (ByteArrayInputStream bis =
        new ByteArrayInputStream(siteStr.getBytes(StandardCharsets.UTF_8))) {
      String xmlElemName = "context-id";
      doc = PSXmlDocumentBuilder.createXmlDocument(bis, false);
      if (doc == null) return siteStr;
      Element root = doc.getDocumentElement();
      if (root == null) return siteStr;
      NodeList nl = root.getElementsByTagName(xmlElemName);
      if (nl == null) return siteStr;
      int nlSize = nl.getLength();

      for (int j = 0; j < nlSize; j++) {
        Element el = (Element) nl.item(j);
        if (el.getFirstChild() != null) {
          String ctxId = el.getFirstChild().getNodeValue();
          ctxId = String.valueOf((new PSGuid(ctxId)).longValue());
          // avoid commons-lang dependency
          if (ctxId != null && !ctxId.isBlank()) {
            PSIdMapping ctxMap =
                getIdMapping(ctx, ctxId, PSContextDefDependencyHandler.DEPENDENCY_TYPE);
            if (ctxMap != null && ctxMap.getTargetId() != null && !ctxMap.getTargetId().isBlank()) {
              String tgtId = (new PSGuid(PSTypeEnum.CONTEXT, ctxMap.getTargetId()).toString());
              el.getFirstChild().setNodeValue(tgtId);
            }
          }
        }
      }
    } catch (SAXException | IOException e) {
      throw new PSDeployException(
          DeploymentErrorCodes.UNEXPECTED_ERROR,
          e,
          "could not parse serialized Site data, due to :" + e.getMessage());
    }
    return PSXmlDocumentBuilder.toString(doc);
  }

  /**
   * Helper method to 1. find and load all the **NEW** Sites: List<IPSSite> 2. generate a map
   * m_namedSites
   */
  private void init() {
    if (m_namedSites != null) m_namedSites.clear();
    else m_namedSites = new HashMap<>();

    if (m_guidSites != null) m_guidSites.clear();
    else m_guidSites = new HashMap<>();

    List<IPSSite> sites = getSiteManager().findAllSites();

    Iterator<IPSSite> it = sites.iterator();
    while (it.hasNext()) {
      IPSSite s = it.next();

      m_namedSites.put(s.getName(), s);
      m_guidSites.put(s.getGUID(), s);
    }
  }

  /**
   * Utility method to find the Site by a given dependency id(as a string).
   *
   * @param depId the id, may not be <code>null</code> or empty.
   * @return <code>null</code> if Site is not found.
   * @throws PSDeployException
   */
  private IPSSite findSiteByDependencyID(String depId) throws PSDeployException {
    if (depId == null || depId.trim().length() == 0)
      throw new IllegalArgumentException("dependency ID may not be null or empty");

    if (Integer.parseInt(depId) <= 0) return null;

    init();

    PSGuid guid =
        new PSGuid(
            PSTypeEnum.SITE,
            PSDependencyUtils.getGuidValFromString(depId, m_def.getObjectTypeName()));
    return m_guidSites.get(guid);
  }

  // see base class
  @Override
  public boolean doesDependencyExist(PSSecurityToken tok, String id) throws PSDeployException {
    if (tok == null) throw new IllegalArgumentException("tok may not be null");

    if (id == null || id.isBlank())
      throw new IllegalArgumentException("id may not be null or empty");

    if (!PSGuid.isValid(PSTypeEnum.SITE, id)) return false;

    IPSSite site = findSiteByDependencyID(id);
    return (site != null) ? true : false;
  }

  /**
   * Returns a mixed list of templates and legacy templates aka VARIANTS
   *
   * @param tok the security token, assumed not <code>null</code>.
   * @param site the actual site loaded, assumed not <code>null</code>.
   * @return child template/variant dependencies as a list, never <code>null</code> may be empty.
   * @throws PSDeployException
   */
  private List<PSDependency> getTemplateDependencies(PSSecurityToken tok, IPSSite site)
      throws PSDeployException, PSNotFoundException {

    List<PSDependency> deps = new ArrayList<>();

    PSDependencyHandler tHandler =
        getDependencyHandler(PSTemplateDefDependencyHandler.DEPENDENCY_TYPE);
    PSDependencyHandler vHandler =
        getDependencyHandler(PSVariantDefDependencyHandler.DEPENDENCY_TYPE);

    for (IPSGuid templateGuid : getAssociatedTemplateGuids(site)) {
      String depId = String.valueOf(templateGuid.longValue());
      // Template and variant handlers each return null for the other kind, so trying the
      // template handler first matches the previous isVariant() branch without loading the
      // lazy PSSite.templates collection.
      PSDependency child = tHandler.getDependency(tok, depId);
      if (child == null) {
        child = vHandler.getDependency(tok, depId);
      }

      if (child != null) {
        deps.add(child);
      }
    }
    return deps;
  }

  /**
   * Returns the template GUIDs associated with the supplied site from the site service's
   * materialized association map instead of the detached lazy {@code PSSite.templates} collection
   * (#8596).
   *
   * @param site the site, may be <code>null</code>.
   * @return the associated template GUIDs, never <code>null</code>, may be empty.
   * @throws PSDeployException if the site service association lookup fails.
   */
  private List<IPSGuid> getAssociatedTemplateGuids(IPSSite site) throws PSDeployException {
    if (site == null || site.getGUID() == null) {
      return Collections.emptyList();
    }
    Map<PSPair<IPSGuid, String>, Collection<IPSGuid>> associations;
    try {
      associations = getSiteManager().findSiteTemplatesAssociations();
    } catch (RuntimeException e) {
      throw new PSDeployException(
          DeploymentErrorCodes.UNEXPECTED_ERROR,
          e,
          "Could not load template associations for site " + site.getName());
    }
    if (associations == null || associations.isEmpty()) {
      return Collections.emptyList();
    }
    List<IPSGuid> templateGuids = new ArrayList<>();
    IPSGuid siteGuid = site.getGUID();
    for (Map.Entry<PSPair<IPSGuid, String>, Collection<IPSGuid>> entry :
        associations.entrySet()) {
      if (entry == null || entry.getKey() == null || entry.getValue() == null) {
        continue;
      }
      IPSGuid associatedSiteGuid = entry.getKey().getFirst();
      if (associatedSiteGuid == null
          || associatedSiteGuid.longValue() != siteGuid.longValue()) {
        continue;
      }
      for (IPSGuid templateGuid : entry.getValue()) {
        if (templateGuid != null && !templateGuids.contains(templateGuid)) {
          templateGuids.add(templateGuid);
        }
      }
    }
    return templateGuids;
  }

  /**
   * Loads the templates associated with the supplied site through the assembly service so callers
   * can serialize or install the site without touching the detached lazy {@code PSSite.templates}
   * collection (#8596).
   *
   * @param site the site, may be <code>null</code>.
   * @return the loaded templates, never <code>null</code>, may be empty.
   * @throws PSDeployException if the template lookup fails.
   */
  private Set<IPSAssemblyTemplate> loadAssociatedTemplates(IPSSite site) throws PSDeployException {
    List<IPSGuid> templateGuids = getAssociatedTemplateGuids(site);
    if (templateGuids.isEmpty()) {
      return new HashSet<>();
    }
    IPSAssemblyService assemblyService;
    try {
      assemblyService = getAssemblyService();
    } catch (RuntimeException e) {
      throw new PSDeployException(
          DeploymentErrorCodes.UNEXPECTED_ERROR,
          e,
          "Could not load assembly service for site " + site.getName());
    }
    Set<IPSAssemblyTemplate> templates = new HashSet<>();
    for (IPSGuid templateGuid : templateGuids) {
      try {
        IPSAssemblyTemplate template = assemblyService.loadUnmodifiableTemplate(templateGuid);
        if (template != null) {
          templates.add(template);
        }
      } catch (PSAssemblyException e) {
        log.warn(
            "Skipping associated template {} for site {}: {}",
            templateGuid,
            site.getName(),
            e.getLocalizedMessage());
      }
    }
    return templates;
  }

  /**
   * Iterate through site properties and get context dependencies if any
   *
   * @param tok the security token, assumed not <code>null</code>.
   * @param site the actual site loaded, assumed not <code>null</code>.
   * @return child context deps dependencies as a list, never <code>null</code> may be empty.
   * @throws PSDeployException
   */
  private Set<PSDependency> getContextDependencies(PSSecurityToken tok, IPSSite site)
      throws PSDeployException, PSNotFoundException {
    Set<PSDependency> deps = new HashSet<>();
    PSDependencyHandler ctxHandler =
        getDependencyHandler(PSContextDefDependencyHandler.DEPENDENCY_TYPE);
    Set<PSSiteProperty> props = ((PSSite) site).getProperties();

    for (PSSiteProperty p : props) {
      IPSGuid ctxId = p.getContextId();
      PSDependency ctxDep = ctxHandler.getDependency(tok, String.valueOf(ctxId.longValue()));
      if (ctxDep != null) {
        if (ctxDep.getDependencyType() == PSDependency.TYPE_SHARED) {
          ctxDep.setIsAssociation(false);
        }
        deps.add(ctxDep);
      }
    }
    return deps;
  }

  /**
   * Retrieves the edition child dependencies for a given site.
   *
   * @param tok the security token, assumed not <code>null</code>.
   * @param site the actual site loaded, assumed not <code>null</code>.
   * @return child edition dependencies as a list, never <code>null</code>, may be empty.
   * @throws PSDeployException
   */
  private List<PSDependency> getEditionDependencies(PSSecurityToken tok, IPSSite site)
      throws PSDeployException, PSNotFoundException {
    List<PSDependency> deps = new ArrayList<>();
    PSDependencyHandler edtnHandler =
        getDependencyHandler(PSEditionDefDependencyHandler.DEPENDENCY_TYPE);

    List<IPSEdition> editions = getPublisherService().findAllEditionsBySite(site.getGUID());
    for (IPSEdition edition : editions) {
      IPSGuid edtnId = edition.getGUID();
      PSDependency edtnDep = edtnHandler.getDependency(tok, String.valueOf(edtnId.longValue()));
      if (edtnDep != null) {
        if (edtnDep.getDependencyType() == PSDependency.TYPE_SHARED) {
          edtnDep.setIsAssociation(false);
        }
        deps.add(edtnDep);
      }
    }

    return deps;
  }

  // see base class
  @Override
  public Iterator<PSDependency> getChildDependencies(PSSecurityToken tok, PSDependency dep)
      throws PSDeployException, PSNotFoundException {
    if (tok == null) throw new IllegalArgumentException("tok may not be null");

    if (dep == null) throw new IllegalArgumentException("dep may not be null");

    if (!dep.getObjectType().equals(DEPENDENCY_TYPE))
      throw new IllegalArgumentException("dep wrong type");

    String siteId = dep.getDependencyId();

    IPSSite s = findSiteByDependencyID(siteId);

    // get edition def child dependencies
    List<PSDependency> childDeps = getEditionDependencies(tok, s);

    List<PSDependency> tvDeps = getTemplateDependencies(tok, s);
    childDeps.addAll(tvDeps);

    Set<PSDependency> ctxDeps = getContextDependencies(tok, s);
    childDeps.addAll(ctxDeps);

    // Acl deps
    addAclDependency(tok, PSTypeEnum.SITE, dep, childDeps);

    return childDeps.iterator();
  }

  // see base class
  @Override
  public Iterator<PSDependency> getDependencies(PSSecurityToken tok) {
    if (tok == null) {
      throw new IllegalArgumentException("tok may not be null");
    }

    init();
    List<PSDependency> deps = new ArrayList<>();
    for (IPSSite site : m_namedSites.values()) {
      PSDependency dep =
          createDeployableElement(
              m_def, String.valueOf(site.getGUID().longValue()), site.getName());
      if (dep.getDependencyId().equals(IPSDeployConstants.PREVIEW_SITE_ID)) {
        dep.setDependencyType(PSDependency.TYPE_SYSTEM);
      }
      deps.add(dep);
    }
    return deps.iterator();
  }

  // see base class
  @Override
  public PSDependency getDependency(PSSecurityToken tok, String id) throws PSDeployException {
    if (tok == null) throw new IllegalArgumentException("tok may not be null");

    if (id == null || id.trim().length() == 0)
      throw new IllegalArgumentException("id may not be null or empty");

    PSDependency dep = null;
    IPSSite site = findSiteByDependencyID(id);
    if (site != null) {
      if (id.equals(IPSDeployConstants.PREVIEW_SITE_ID)) {
        dep =
            createDependency(
                m_def, String.valueOf(site.getGUID().longValue()), getPreviewSiteName());
        dep.setDependencyType(PSDependency.TYPE_SYSTEM);
      } else
        dep = createDependency(m_def, String.valueOf(site.getGUID().longValue()), site.getName());
    }
    return dep;
  }

  /**
   * Provides the list of child dependency types this class can discover. The child types supported
   * by this handler are:
   *
   * <ol>
   *   <li>ContextVariableDef
   *   <li>EditionDef
   *   <li>PublisherDef
   *   <li>VariantDef
   * </ol>
   *
   * @return An iterator over zero or more types as <code>String</code> objects, never <code>null
   *     </code>, does not contain <code>null</code> or empty entries.
   */
  @Override
  public Iterator<String> getChildTypes() {
    return ms_childTypes.iterator();
  }

  // see base class
  @Override
  public String getType() {
    return DEPENDENCY_TYPE;
  }

  // see base class
  @Override
  public void reserveNewId(PSDependency dep, PSIdMap idMap) throws PSDeployException {
    if (dep == null) throw new IllegalArgumentException("dep may not be null");

    if (!dep.getObjectType().equals(DEPENDENCY_TYPE))
      throw new IllegalArgumentException("dep wrong type");

    if (idMap == null) throw new IllegalArgumentException("idMap may not be null");

    PSDependencyUtils.reserveNewId(dep, idMap, getType());
  }

  /**
   * Creates a dependency file from a given dependency data object.
   *
   * @param site the site that needs to be serialized to a file, never <code>null</code>
   * @return The dependency file object, it will never be <code>null</code>.
   * @throws IllegalArgumentException if any param is invalid.
   * @throws PSDeployException if any other error occurs.
   */
  private PSDependencyFile getDepFileFromSite(IPSSite site) throws PSDeployException {
    if (site == null) throw new IllegalArgumentException("depData may not be null");
    String str;
    try {
      PSSite psSite = (PSSite) site;
      // PSSite.templates is a lazy collection and the site is detached here, so hydrate the
      // associated templates from the site service DTO before XML serialization (#8596).
      psSite.setAssociatedTemplates(loadAssociatedTemplates(psSite));
      str = psSite.toXML();
    } catch (PSDeployException e) {
      throw new PSDeployException(
          DeploymentErrorCodes.UNEXPECTED_ERROR,
          e,
          "Unable to generate a dependency file for Site:" + site.getName());
    } catch (Exception e) {
      throw new PSDeployException(
          DeploymentErrorCodes.UNEXPECTED_ERROR,
          "Unable to generate a dependency file for Site:" + site.getName());
    }

    return new PSDependencyFile(
        PSDependencyFile.TYPE_SERVICEGENERATED_XML,
        createXmlFile(IPSDeployConstants.XML_HDR_STR + str));
  }

  // see base class
  @Override
  public Iterator<PSDependencyFile> getDependencyFiles(PSSecurityToken tok, PSDependency dep)
      throws PSDeployException {
    if (tok == null || dep == null || !dep.getObjectType().equals(DEPENDENCY_TYPE)) {
      throw new IllegalArgumentException("Invalid arguments provided.");
    }

    var site = findSiteByDependencyID(dep.getDependencyId());
    if (site == null) {
      throw new PSDeployException(
          DeploymentErrorCodes.DEP_OBJECT_NOT_FOUND,
          new Object[] {dep.getDependencyId(), dep.getObjectTypeName(), dep.getDisplayName()});
    }

    return List.of(getDepFileFromSite(site)).iterator();
  }

  /**
   * Given the serialized data for a Site, create such PSSite. Also the associated templates are
   * transformed
   *
   * @param tok the security token, assumed not <code>null</code>.
   * @param archive the ArchiveHandler to use to retrieve the files from the archive, may not be
   *     <code>null</code>
   * @param depFile the PSDependencyFile that was retrieved from the archive may not be <code>null
   *     </code>
   * @param site the existing site that will be updated by the contents of the depFile, null if
   *     there is no existing site to update in which case a new site is created, may or may not be
   *     <code>null</code>, if <code>null</code>, create a new site, else use an existing site
   * @param ctx the import context never <code>null</code>
   * @return the deserialized site may not be <code>null</code>
   * @throws PSDeployException if there is a problem reading the file content
   */
  public IPSSite generateSiteFromFile(
      PSSecurityToken tok,
      PSArchiveHandler archive,
      PSDependencyFile depFile,
      IPSSite site,
      PSImportCtx ctx)
      throws PSDeployException {
    if (tok == null) throw new IllegalArgumentException("tok may not be null");
    if (archive == null) throw new IllegalArgumentException("archive may not be null");
    if (ctx == null) throw new IllegalArgumentException("context may not be null");
    if (depFile == null) throw new IllegalArgumentException("depFile may not be null");

    String tmpStr = PSDependencyUtils.getFileContentAsString(archive, depFile);
    tmpStr = fixContextsInXmlSite(ctx, tmpStr);
    try {
      // template id helper methods removed; assume no templates for mapping
      Set<IPSGuid> tmpGuids = Collections.emptySet();
      // Transform the templates of this site.
      // Templates not found on the target system will be dropped.
      Set<IPSGuid> newGuids = new HashSet<>();
      for (IPSGuid g : tmpGuids) {
        PSIdMapping tmpMap = getTemplateOrVariantMapping(tok, ctx, String.valueOf(g.getUUID()));
        if (tmpMap != null) {
          IPSGuid newTmp = new PSGuid(PSTypeEnum.TEMPLATE, tmpMap.getTargetId());
          newGuids.add(newTmp);
        }
      }

      // no serialized modification since we skipped extraction
      // tmpStr remains unchanged
    } catch (Exception e) {
      throw new PSDeployException(
          DeploymentErrorCodes.UNEXPECTED_ERROR,
          "Error occurred while generating site:" + e.getLocalizedMessage());
    }
    // deserialize on the mapped template idss
    return deserializeDataFile(site, tmpStr);
  }

  /**
   * Deserializes the supplied XML representation of a site, optionally into an existing site
   * object.
   *
   * @param s the Site itself, may be <code>null</code>, if so create a new site using SiteManager
   *     else deserialize on the passed in Object
   * @param tmpStr the serialized form of Site representation, never <code>null</code>
   * @return the site as an Object
   * @throws PSDeployException if the XML cannot be deserialized.
   */
  public IPSSite deserializeDataFile(IPSSite s, String tmpStr) throws PSDeployException {
    IPSSite site = null;
    if (s == null) site = getSiteManager().createSite();
    else site = s;

    try {
      ((PSSite) site).fromXML(tmpStr);
    } catch (Exception e) {
      throw new PSDeployException(
          DeploymentErrorCodes.UNEXPECTED_ERROR, "Could not deserialize site");
    }
    return site;
  }

  /**
   * Return an iterator for dependency files in the archive
   *
   * @param archive The archive handler to retrieve the dependency files from, may not be <code>null
   *     </code>.
   * @param dep The dependency object, may not be <code>null</code>.
   * @return An iterator one or more <code>PSDependencyFile</code> objects. It will never be <code>
   *     null</code> or empty.
   * @throws IllegalArgumentException if any param is invalid.
   * @throws PSDeployException if there is no dependency file in the archive for the specified
   *     dependency object, or any other error occurs.
   */
  protected Iterator<PSDependencyFile> getSiteDependecyFilesFromArchive(
      PSArchiveHandler archive, PSDependency dep) throws PSDeployException {
    if (archive == null) throw new IllegalArgumentException("archive may not be null");
    if (dep == null) throw new IllegalArgumentException("dep may not be null");

    Iterator<PSDependencyFile> files = archive.getFiles(dep);

    if (!files.hasNext()) {
      Object[] args = {
        PSDependencyFile.TYPE_ENUM[PSDependencyFile.TYPE_SERVICEGENERATED_XML],
        dep.getObjectType(),
        dep.getDependencyId(),
        dep.getDisplayName()
      };
      throw new PSDeployException(DeploymentErrorCodes.MISSING_DEPENDENCY_FILE, args);
    }
    return files;
  }

  // see base class
  @Override
  public void installDependencyFiles(
      PSSecurityToken tok, PSArchiveHandler archive, PSDependency dep, PSImportCtx ctx)
      throws PSDeployException {
    Iterator<PSDependencyFile> files = getSiteDependecyFilesFromArchive(archive, dep);
    PSDependencyFile depFile = files.next();

    IPSSite site = null;
    PSIdMapping siteMapping = getIdMapping(ctx, dep);
    if (siteMapping != null) site = findSiteByDependencyID(siteMapping.getTargetId());
    else site = findSiteByDependencyID(dep.getDependencyId());

    boolean isNew = (site == null) ? true : false;
    Integer ver = null;
    if (!isNew) {
      try {
        site = getSiteManager().loadSite(site.getGUID());
      } catch (PSNotFoundException e) {
        throw new PSDeployException(
            DeploymentErrorCodes.UNEXPECTED_ERROR,
            "Site Not Found: " + site.toString() + e.getLocalizedMessage());
      }
      ver = ((PSSite) site).getVersion();
      ((PSSite) site).setVersion(null);
      // keep the slots out of SITE, they are not needed for template
      // associations anyways. The site is detached here and PSSite.templates
      // is lazy, so load the templates through the service DTO first (#8596).
      ((PSSite) site).setAssociatedTemplates(loadAssociatedTemplates(site));
      Iterator<IPSAssemblyTemplate> tmpIt = site.getAssociatedTemplates().iterator();
      while (tmpIt.hasNext()) {
        IPSAssemblyTemplate t = tmpIt.next();
        t.setSlots(new HashSet<>());
      }
    }
    IPSDeployService depSvc = PSDeployServiceLocator.getDeployService();
    try {
      depSvc.deserializeAndSaveSite(tok, archive, dep, depFile, ctx, this, site, ver);
    } catch (PSDeployServiceException e) {
      throw new PSDeployException(
          DeploymentErrorCodes.UNEXPECTED_ERROR,
          "error occurred while installing site: " + e.getLocalizedMessage());
    }

    // add transaction log
    addTransactionLogEntryByGuidType(dep, ctx, PSTypeEnum.SITE, isNew);
  }

  /**
   * TROLL thru the object and restore the versions of child-lings ;).
   *
   * @param s the site
   * @param ver the version of Site
   * @throws PSDeployException if the site cannot be saved.
   */
  public void saveDeserializedObject(IPSSite s, Integer ver) throws PSDeployException {
    // nullify and set it to the passed version of the site, can be null
    ((PSSite) s).setVersion(null);
    ((PSSite) s).setVersion(ver);
    try {
      getSiteManager().saveSite(s);
    } catch (Exception e1) {
      throw new PSDeployException(
          DeploymentErrorCodes.UNEXPECTED_ERROR,
          "Could not save or update the site:" + s.getName() + "\n" + e1.getLocalizedMessage());
    }
  }

  /**
   * Helper method to provide the correct mapping based on two attempts: first try it as template if
   * it does not exist, then try again as variant definition. If there is no mapping, then <code>
   * null</code> is returned.
   *
   * @param tok the security token, assumed not <code>null</code>.
   * @param ctx the import context never <code>null</code>
   * @param tmpId the template id never <code>null</code>
   * @return the mapping if it exists else <code>null</code>
   * @throws PSDeployException (other than DeploymentErrorCodes.MISSING_ID_MAPPING, which is handled
   *     by a <code>null</code> return.)
   */
  private PSIdMapping getTemplateOrVariantMapping(
      PSSecurityToken tok, PSImportCtx ctx, String tmpId) throws PSDeployException {
    PSIdMapping m = null;
    try {
      m = getIdMappingOfAssoc(tok, ctx, tmpId, PSTemplateDefDependencyHandler.DEPENDENCY_TYPE);
      if (m == null) {
        m = getIdMappingOfAssoc(tok, ctx, tmpId, PSVariantDefDependencyHandler.DEPENDENCY_TYPE);
      }
    } catch (PSDeployException dex) {
      if (dex.getErrorCode() == DeploymentErrorCodes.MISSING_ID_MAPPING.numericCode()) {
        // try a variant . . .
        m = getIdMapping(ctx, tmpId, PSVariantDefDependencyHandler.DEPENDENCY_TYPE);
      }
    }
    return m;
  }

  /**
   * Helper method to calculate the new template ids on the target
   *
   * @param tok PSSecurity Token may not be <code>null</code>
   * @param dep the dependency for which the transformation has to happen
   * @param ctx ImportContext may not be <code>null</code>
   * @param site TemplateSlot in which idtypes are to be transformed
   * @throws PSDeployException if the transformation fails.
   */
  public void transformSiteData(
      PSSecurityToken tok, PSDependency dep, PSImportCtx ctx, IPSSite site)
      throws PSDeployException {
    if (tok == null) throw new IllegalArgumentException("tok may not be null");

    if (dep == null) throw new IllegalArgumentException("dep may not be null");

    if (site == null) throw new IllegalArgumentException("Site may not be null");

    PSSite s = (PSSite) site;

    // Transform the Site Id
    PSIdMapping siteMapping = getIdMapping(ctx, dep);
    if (siteMapping != null && siteMapping.getTargetId() != null) {
      Long i = Long.parseLong(siteMapping.getTargetId());
      PSGuid guid = new PSGuid(PSTypeEnum.SITE, i.longValue());
      s.setGUID(guid);

      // Also, transform the Site Id that lives on each site property
      // (This may seem redundant, but it avoids a cache coherency
      //  issue during re-installation of Site packages)
      Set<PSSiteProperty> props = s.getProperties();
      for (PSSiteProperty p : props) {
        ((PSSite) p.getSite()).setGUID(guid);
      }
    }

    // transform the contextid in all the site properties
    Set<PSSiteProperty> props = s.getProperties();
    for (PSSiteProperty p : props) {
      try {
        PSIdMapping pMap =
            getIdMapping(
                ctx,
                String.valueOf(p.getContextId()),
                PSContextDefDependencyHandler.DEPENDENCY_TYPE);
        if (pMap != null) {
          IPSGuid ctxId = PSGuidUtils.makeGuid(pMap.getTargetId(), PSTypeEnum.CONTEXT);
          p.setContextId(ctxId);
        }
      } catch (PSDeployException dex) {
        // dont transform
      }
    }
  }

  // see base class
  @Override
  public boolean shouldDeferInstallation() {
    return true;
  }

  /**
   * Gets the name of the preview site
   *
   * @return The name, never <code>null</code> or empty.
   */
  public static String getPreviewSiteName() {
    return PSDeploymentManager.getBundle().getString("previewSite");
  }

  /** Constant for this handler's supported type */
  static final String DEPENDENCY_TYPE = "SiteDef";

  /** Get the site manager, lazily resolved from the Spring service locator. */
  private IPSSiteManager getSiteManager() {
    if (m_siteMgr == null) {
      m_siteMgr = PSSiteManagerLocator.getSiteManager();
    }
    return m_siteMgr;
  }

  /** Get the publisher service, lazily resolved from the Spring service locator. */
  private IPSPublisherService getPublisherService() {
    if (m_pubSvc == null) {
      m_pubSvc = PSPublisherServiceLocator.getPublisherService();
    }
    return m_pubSvc;
  }

  /** Get the assembly service, lazily resolved from the Spring service locator. */
  private IPSAssemblyService getAssemblyService() {
    if (m_assemblySvc == null) {
      m_assemblySvc = PSAssemblyServiceLocator.getAssemblyService();
    }
    return m_assemblySvc;
  }

  /** Package-private test seam: inject the site manager without a Spring context. */
  void setSiteManagerForTest(IPSSiteManager siteMgr) {
    m_siteMgr = siteMgr;
  }

  /** Package-private test seam: inject the publisher service without a Spring context. */
  void setPublisherServiceForTest(IPSPublisherService pubSvc) {
    m_pubSvc = pubSvc;
  }

  /** Package-private test seam: inject the assembly service without a Spring context. */
  void setAssemblyServiceForTest(IPSAssemblyService assemblySvc) {
    m_assemblySvc = assemblySvc;
  }

  /** Logger for this handler. */
  private static final Logger log = LogManager.getLogger(PSSiteDefDependencyHandler.class);

  /** List of child types supported by this handler, it will never be <code>null</code> or empty. */
  private static List<String> ms_childTypes = new ArrayList<>();

  /** Get the site manager, lazily resolved from the Spring locator. */
  private IPSSiteManager m_siteMgr = null;

  /** List of sites stored using their names */
  private HashMap<String, IPSSite> m_namedSites = null;

  /** List of sites stored using their guids */
  private HashMap<IPSGuid, IPSSite> m_guidSites = null;

  /** Get the publisher service, lazily resolved from the Spring locator. */
  private IPSPublisherService m_pubSvc = null;

  /** Get the assembly service, lazily resolved from the Spring locator. */
  private IPSAssemblyService m_assemblySvc = null;

  static {
    ms_childTypes.add(PSEditionDefDependencyHandler.DEPENDENCY_TYPE);
    ms_childTypes.add(PSContextDefDependencyHandler.DEPENDENCY_TYPE);
    ms_childTypes.add(PSVariantDefDependencyHandler.DEPENDENCY_TYPE);
    ms_childTypes.add(PSTemplateDefDependencyHandler.DEPENDENCY_TYPE);
    ms_childTypes.add(PSAclDefDependencyHandler.DEPENDENCY_TYPE);
  }
}
