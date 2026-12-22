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
package com.percussion.pagemanagement.dao.impl;

import static com.percussion.sitemanage.service.IPSSiteSectionMetaDataService.SECTION_SYSTEM_FOLDER_NAME;
import static com.percussion.sitemanage.service.IPSSiteSectionMetaDataService.TEMPLATES;
import static java.util.Arrays.asList;
import static org.apache.commons.lang3.StringUtils.isNotBlank;
import static org.apache.commons.lang3.StringUtils.isNumeric;
import static org.apache.commons.lang3.Validate.isTrue;
import static org.apache.commons.lang3.Validate.notNull;

import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.dao.IPSWidgetItemIdGenerator;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSTemplate.PSTemplateTypeEnum;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.parser.PSTemplateRegionParser;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.IPSTemplateService.PSTemplateException;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.security.SecureStringUtils;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.server.PSServer;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.IPSTemplateBinding;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.content.data.PSItemSummary;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.notification.IPSNotificationService;
import com.percussion.services.notification.PSNotificationEvent;
import com.percussion.services.notification.PSNotificationEvent.EventType;
import com.percussion.services.notification.PSNotificationServiceLocator;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.dao.PSSerializerUtils;
import com.percussion.share.dao.impl.PSContentItem;
import com.percussion.share.data.IPSContentItem;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.theme.data.PSThemeSummary;
import com.percussion.theme.service.IPSThemeService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.service.impl.PSSiteConfigUtils;
import com.percussion.webservices.assembly.IPSAssemblyDesignWs;
import com.percussion.webservices.content.IPSContentWs;
import jakarta.annotation.PostConstruct;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.context.ApplicationContextAware;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Low level CRUD of templates.
 *
 * <p>Templates with {@link PSTemplate#isReadOnly()} <code>true</code> cannot be saved.
 *
 * @author adamgent
 */
@Component("templateDao")
@Lazy
@Transactional(noRollbackFor = Exception.class)
public class PSTemplateDao implements IPSTemplateDao, ApplicationContextAware {

  private IPSContentItemDao contentItemDao;

  private IPSIdMapper idMapper;

  private IPSAssemblyService assemblyService;

  private IPSAssemblyDesignWs assemblyDesignWs;

  private IPSWidgetItemIdGenerator widgetItemIdGenerator;

  private IPSSiteManager siteMgr;

  private IPSContentWs contentWs;

  private IPSFolderHelper folderHelper;

  private IPSThemeService themeService;

  private IPSGuidManager guidMgr;

  public static final String TPL_CONTENT_TYPE = IPSTemplateService.TPL_CONTENT_TYPE;
  public static final String PAGE_ASSEMBLER = "Java/global/percussion/assembly/pageAssembler";
  private static final String SERVLET_ROOT = "/Rhythmyx/";
  private static final String TPL_IMAGES_DIR = "rx_resources/images/TemplateImages";
  private static final String ANY_SITE = "AnySite";

  @Autowired
  public PSTemplateDao(
      IPSAssemblyDesignWs assemblyDesignWs,
      IPSAssemblyService assemblyService,
      IPSContentItemDao contentItemDao,
      IPSIdMapper idMapper,
      IPSWidgetItemIdGenerator widgetItemIdGenerator,
      IPSSiteManager siteMgr,
      IPSContentWs contentWs,
      IPSFolderHelper folderHelper,
      IPSGuidManager guidMgr) {
    super();
    this.assemblyDesignWs = assemblyDesignWs;
    this.assemblyService = assemblyService;
    this.contentItemDao = contentItemDao;
    this.idMapper = idMapper;
    this.widgetItemIdGenerator = widgetItemIdGenerator;
    this.siteMgr = siteMgr;
    this.contentWs = contentWs;
    this.folderHelper = folderHelper;
    this.guidMgr = guidMgr;

    m_imgFileExts.add(".gif");
    m_imgFileExts.add(".jpeg");
    m_imgFileExts.add(".jpg");
    m_imgFileExts.add(".png");
  }

  // preserved for backward compatibility with older callers
  public void delete(String id) throws PSDataServiceException {
    // make sure it exists so callers see the same behavior as before
    var template = find(id);
    if (template == null) {
      throw new PSDataServiceException("Template not found: " + id);
    }
    contentItemDao.remove(id);
    var notifyEvent = new PSNotificationEvent(EventType.TEMPLATE_CHANGED, id);
    var srv = PSNotificationServiceLocator.getNotificationService();
    srv.notifyEvent(notifyEvent);
  }

  @Override
  public void remove(String id) throws PSDataServiceException {
    delete(id);
  }

  @Override
  public void remove(PSTemplate template) throws PSDataServiceException {
    if (template == null) {
      throw new IllegalArgumentException("template may not be null");
    }
    delete(template.getId());
  }

  @Override
  public PSTemplate find(String id) throws PSDataServiceException {
    notNull(id, "id");

    var assemblyTemplateGuid = getAssemblyTemplateGuid(id);
    if (assemblyTemplateGuid != null) {
      log.debug("Finding assembly template for id: {}", id);
      var t = new PSTemplate();
      try {
        loadTemplateFromBaseTemplate(assemblyTemplateGuid, t);
        populateRegionTreeFromMarkup(t);
      } catch (Exception e) {
        // Never convert nested RuntimeException to checked after the DAO TX is
        // already rollback-only — Home Create Page then surfaces
        // UnexpectedRollbackException (#3728). Stub is enough for page save.
        log.warn(
            "Assembly template {} metadata incomplete; using stub for page save. Error: {}",
            id,
            PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      }
      ensureAssemblyTemplateStub(assemblyTemplateGuid, t);
      return t;
    }

    var contentItem = contentItemDao.find(id);
    if (contentItem == null) {
      return null;
    }

    if (!isTemplateType(contentItem)) {
      log.debug("Item is not of template type");
      return null;
    }

    isTrue(isNotBlank(contentItem.getId()), "contentItem#getId() is blank");
    var template = new PSTemplate();
    var f = contentItem.getFields();

    template.setId(contentItem.getId());
    template.setName((String) f.get("sys_title"));
    template.setDescription((String) f.get("description"));
    template.setLabel((String) f.get("label"));
    template.setHtmlHeader((String) f.get("htmlHeader"));
    template.setCssRegion((String) f.get("cssRegion"));
    template.setCssOverride((String) f.get("cssOverride"));
    template.setTheme((String) f.get("theme"));
    template.setSourceTemplateName((String) f.get("srcTemplate"));
    template.setType((String) f.get("type"));

    var version = (String) f.get("content_migration_version");
    if (isNumeric(version)) {
      template.setContentMigrationVersion(version);
    }

    PSHtmlMetadataUtils.fromMap(template, f);

    var customDocType = (String) f.get("doc_type");
    var metaDocType = PSMetadataDocTypeUtils.convertDocTypeValueToObject(customDocType);
    template.setDocType(metaDocType);

    var bodyMarkup = (String) f.get("bodyMarkup");
    template.setBodyMarkup(bodyMarkup);

    var data = (String) f.get("data");
    if (isNotBlank(data)) {
      if (log.isTraceEnabled()) {
        log.trace("Unmarshaling Region tree: {}", data);
      }
      var tree = PSSerializerUtils.unmarshal(data, PSRegionTree.class);
      widgetItemIdGenerator.generateIds(tree);
      template.setRegionTree(tree);
    }

    return template;
  }

  /**
   * Validate that the content item is of the right type.
   *
   * @param contentItem
   */
  private void validateType(IPSContentItem contentItem) throws LoadException {
    notNull(contentItem, "contentItem");
    if (!isTemplateType(contentItem)) {
      throw new LoadException(
          "Id: "
              + contentItem.getId()
              + " is of type: "
              + contentItem.getType()
              + " should be of type: "
              + TPL_CONTENT_TYPE);
    }
  }

  private boolean isTemplateType(IPSContentItem contentItem) {
    return TPL_CONTENT_TYPE.equals(contentItem.getType());
  }

  @Override
  public List<PSTemplate> findAll() throws PSDataServiceException {
    var ids = contentItemDao.findAllItemIdsByType(TPL_CONTENT_TYPE);
    var results = new ArrayList<PSTemplate>();
    for (var id : ids) {
      var guid = new PSLegacyGuid(id, -1);
      var sid = idMapper.getString(guid);
      results.add(find(sid));
    }
    return results;
  }

  @Override
  public List<PSTemplateSummary> findAllSummaries()
      throws com.percussion.share.dao.IPSGenericDao.LoadException, PSTemplateException {
    var templateSummaries = new ArrayList<PSTemplateSummary>();
    templateSummaries.addAll(findBaseTemplates("all"));
    templateSummaries.addAll(findAllUserTemplateSummariesByType(PSTemplateTypeEnum.NORMAL));
    templateSummaries.sort(tempSumComp);
    return templateSummaries;
  }

  @Override
  public List<PSTemplateSummary> findAllSummaries(String siteName)
      throws com.percussion.share.dao.IPSGenericDao.LoadException, PSTemplateException {
    var templateSummaries = new ArrayList<PSTemplateSummary>();
    templateSummaries.addAll(findBaseTemplates("all"));
    if (!("unknown".equals(siteName))) {
      templateSummaries.addAll(
          findAllUserTemplateSummariesByType(PSTemplateTypeEnum.NORMAL, siteName));
    }
    templateSummaries.sort(tempSumComp);
    return templateSummaries;
  }

  @Override
  public PSTemplate save(PSTemplate template) throws PSDataServiceException {
    return save(template, null);
  }

  @Override
  public PSTemplate save(PSTemplate template, String siteId) throws PSDataServiceException {
    if (log.isDebugEnabled()) {
      log.debug("Saving template: {}", template);
    }
    notNull(template, "template");

    var id = template.getId();
    PSContentItem contentItem;

    if (template.isReadOnly()) {
      throw new SaveException("Cannot save readonly template: " + template);
    }
    if (id == null) {
      contentItem = new PSContentItem();
      contentItem.setType(TPL_CONTENT_TYPE);
    } else {
      contentItem = contentItemDao.find(id);
      if (contentItem == null) {
        throw new SaveException(
            "Cannot save template with id: " + id + " Template does not exist anymore");
      }
    }
    validateType(contentItem);

    if (siteId != null) {
      var site = siteMgr.findSite(siteId);
      var folderPath = getSiteTemplateFolderPath(site);
      contentItem.setFolderPaths(asList(folderPath));
    }

    var templateName = template.getName();
    templateName =
        processTemplateNameForSpecialCharacters(
            templateName, firstFolderPath(contentItem.getFolderPaths()));
    template.setName(templateName);

    var f = contentItem.getFields();
    f.put("sys_title", template.getName());
    f.put("description", template.getDescription());
    f.put("label", template.getLabel());
    f.put("htmlHeader", template.getHtmlHeader());
    f.put("cssRegion", template.getCssRegion());
    f.put("cssOverride", template.getCssOverride());
    f.put("theme", template.getTheme());
    f.put("srcTemplate", template.getSourceTemplateName());
    f.put("bodyMarkup", template.getBodyMarkup());
    var docTypeValue = PSMetadataDocTypeUtils.getDocType(template.getDocType());
    f.put("doc_type", docTypeValue);
    f.put("type", template.getType());
    f.put("content_migration_version", template.getContentMigrationVersion());

    PSHtmlMetadataUtils.toMap(template, f);

    var tree = template.getRegionTree();
    if (tree != null) {
      widgetItemIdGenerator.generateIds(tree);
      var data = PSSerializerUtils.marshal(tree);
      f.put("data", data);
    }

    contentItem = contentItemDao.save(contentItem);
    template.setId(contentItem.getId());
    var notifyEvent = new PSNotificationEvent(EventType.TEMPLATE_CHANGED, contentItem.getId());
    var srv = PSNotificationServiceLocator.getNotificationService();
    srv.notifyEvent(notifyEvent);
    // Same as PSAbstractContentItemDao#save: never re-find after save. Nested @Transactional
    // loadBodies NPE marks the outer tx rollback-only even when caught (see site create).
    return template;
  }

  private String processTemplateNameForSpecialCharacters(String templateName, String path) {

    if (StringUtils.containsAny(templateName, SecureStringUtils.INVALID_ITEM_NAME_CHARACTERS)) {
      for (int i = 0; i < SecureStringUtils.INVALID_ITEM_NAME_CHARACTERS.length(); i++) {
        // Replace any invalid characters present.
        templateName =
            StringUtils.replace(
                templateName,
                String.valueOf(SecureStringUtils.INVALID_ITEM_NAME_CHARACTERS.charAt(i)),
                "-");
      }
      if (templateName.substring(templateName.length() - 1).equalsIgnoreCase("-")) {
        // the base name for copied template
        templateName = templateName.substring(0, templateName.length() - 1);
      }
      // Unique name using the base name in template folder for given site path.
      // Site-less creates (path null, issue #8540) skip the folder unique-name
      // pass: there is no template folder to uniquify against.
      if (path != null) {
        try {
          templateName = folderHelper.getUniqueNameInFolder(path, templateName, "", 2, false);
        } catch (IPSPathService.PSPathNotFoundServiceException e) {
          log.error(PSExceptionUtils.getMessageForLog(e));
          log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        }
      }
    }
    return templateName;
  }

  /**
   * Creates a template summary from the specified read only template summary. This is for read only
   * template, not for read/write template.
   *
   * @param sum the read only template summary of the template, assumed not <code>null</code>.
   * @param imagePath the image path that is absolute path to the root of the main serlvet, assumed
   *     not <code>null</code>.
   */
  private void createReadOnlyTemplateSummary(
      PSTemplateSummary tsum, IPSCatalogSummary sum, String imagePath) {
    tsum.setId(idMapper.getString(sum.getGUID()));
    tsum.setName(sum.getName());
    tsum.setLabel(sum.getLabel());
    tsum.setDescription(sum.getDescription());
    tsum.setImageThumbPath(imagePath);
    tsum.setReadOnly(true);
  }

  /*
   * //see base interface method for details
   */
  public PSTemplate createTemplate(String name, String srcId) throws PSDataServiceException {
    try {
      return createTemplateFromSrc(srcId, name);
    } catch (CloneNotSupportedException e) {
      throw new PSDataServiceException(e);
    }
  }

  /**
   * Creates a core item from a system (read only) template.
   *
   * @param srcId the ID of the system template, assumed not <code>null</code> .
   * @param name the name of the new item, assumed not <code>null</code>.
   * @return the core item, never <code>null</code>.
   */
  private PSTemplate createTemplateFromSrc(String srcId, String name)
      throws PSDataServiceException, CloneNotSupportedException {
    PSTemplate template;
    var templateGuid = getAssemblyTemplateGuid(srcId);
    if (templateGuid != null) {
      template = new PSTemplate();
      loadTemplateFromBaseTemplate(templateGuid, template);
      var imagePath = firstThumbPath(getThumbImgPath(asList(template.getName())));
      template.setName(name);
      template.setImageThumbPath(imagePath);
      template.setReadOnly(false);
      template.setId(null);
      template.setDocType(PSMetadataDocTypeUtils.getDefaultDocType());
      template.setType(PSTemplateTypeEnum.NORMAL.getLabel());
    } else {
      template = createTemplateFromUserTemplate(srcId, name);
    }

    template.setContentMigrationVersion("0");

    return template;
  }

  private IPSGuid getAssemblyTemplateGuid(String templateId) {
    var templateGuid = idMapper.getGuid(templateId);
    if (templateGuid.getType() == PSTypeEnum.TEMPLATE.getOrdinal()) {
      return templateGuid;
    }
    return null;
  }

  /**
   * Creates a core item from a system template.
   *
   * @param srcId the ID of the system template, assumed not <code>null</code> .
   * @param templateName the name of the created template item, assumed not blank.
   */
  private void loadTemplateFromBaseTemplate(IPSGuid srcId, PSTemplate templateName)
      throws PSTemplateException {

    try {
      IPSAssemblyTemplate srcTpl = loadBaseTemplateById(srcId);
      var imagePath = firstThumbPath(getThumbImgPath(asList(srcTpl.getName())));
      var sum = firstCatalogSummary(findAssemblyTemplate(srcTpl.getName()));
      if (sum != null) {
        createReadOnlyTemplateSummary(templateName, sum, imagePath);
      } else {
        // Snippet / database assemblers (perc.pageDatabase) are not PAGE_ASSEMBLER.
        templateName.setId(idMapper.getString(srcId));
        templateName.setName(srcTpl.getName());
        templateName.setLabel(srcTpl.getLabel());
        templateName.setDescription(srcTpl.getDescription());
        templateName.setImageThumbPath(imagePath);
        templateName.setReadOnly(true);
      }
      templateName.setSourceTemplateName(srcTpl.getName());
      var srcContent = srcTpl.getTemplate();
      if (StringUtils.isNotBlank(srcContent)) {
        templateName.setBodyMarkup(srcContent);
      }
      var cssRegion = getCssRegionBinding(srcTpl);
      if (StringUtils.isNotBlank(cssRegion)) {
        templateName.setCssRegion(cssRegion);
      }
      applyDefaultTheme(templateName);
    } catch (Exception e) {
      log.warn(
          "Failed to copy system template {}; using stub. Error: {}",
          srcId,
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      ensureAssemblyTemplateStub(srcId, templateName);
    }
  }

  /**
   * Base (assembly) templates are read-only design objects; their markup is carried in {@code
   * bodyMarkup} and has no persisted region-tree field. Pages may reference a base template
   * directly (e.g. Architecture Create Section falling back to the read-only library when a site
   * has no site templates), so page assembly needs the same parsed region tree that saved user
   * templates receive in {@code PSTemplateService}. Never throws; leaves the template usable when
   * the markup has no parseable regions.
   */
  private static void populateRegionTreeFromMarkup(PSTemplate template) {
    if (template == null || !isNotBlank(template.getBodyMarkup())) {
      return;
    }
    var existingTree = template.getRegionTree();
    if (existingTree != null && existingTree.getRootRegion() != null) {
      return;
    }
    try {
      var parser = new PSTemplateRegionParser(new HashMap<>());
      var parsed = parser.parse(template.getBodyMarkup());
      if (parsed.getRootNode() == null) {
        return;
      }
      var tree = existingTree == null ? new PSRegionTree() : existingTree;
      tree.setRootRegion(parsed.getRootNode());
      template.setRegionTree(tree);
    } catch (RuntimeException e) {
      log.warn(
          "Could not build region tree from base template markup for {}: {}",
          template.getName(),
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }
  }

  /**
   * First folder path, or {@code null} when the item has none. Site-less saves (create/clone
   * without a site, issue #8540) carry no folder paths — dereferencing {@code get(0)} NPE'd the
   * {@code PSTemplateRestService#createTemplate} endpoint.
   */
  static String firstFolderPath(List<String> folderPaths) {
    if (folderPaths == null || folderPaths.isEmpty()) {
      return null;
    }
    return folderPaths.get(0);
  }

  /**
   * First non-blank thumbnail path. Assembly/snippet templates such as {@code perc.pageDatabase}
   * may have no CM1 thumb — empty list must not fail page create (#3728).
   */
  static String firstThumbPath(List<String> thumbs) {
    if (thumbs == null) {
      return "";
    }
    for (String t : thumbs) {
      if (t != null && !t.isBlank()) {
        return t;
      }
    }
    return "";
  }

  /**
   * First catalog row, or {@code null} when the assembly catalog has no thumb/name match
   * (FastForward snippet templates).
   */
  static IPSCatalogSummary firstCatalogSummary(List<IPSCatalogSummary> sums) {
    if (sums == null || sums.isEmpty()) {
      return null;
    }
    return sums.get(0);
  }

  private void applyDefaultTheme(PSTemplate templateName) {
    try {
      List<PSThemeSummary> themes = themeService.findAll();
      if (themes != null && !themes.isEmpty() && themes.get(0) != null) {
        templateName.setTheme(themes.get(0).getName());
      }
    } catch (Exception e) {
      log.debug(
          "Theme lookup skipped for assembly template copy. Error: {}",
          PSExceptionUtils.getMessageForLog(e));
    }
  }

  private void ensureAssemblyTemplateStub(IPSGuid srcId, PSTemplate template) {
    if (template == null || srcId == null) {
      return;
    }
    if (StringUtils.isBlank(template.getId())) {
      template.setId(idMapper.getString(srcId));
    }
    template.setReadOnly(true);
    if (StringUtils.isBlank(template.getContentMigrationVersion())
        || !isNumeric(template.getContentMigrationVersion())) {
      template.setContentMigrationVersion("0");
    }
  }

  /**
   * Gets the expression of the {@link #CSS_REGION_VARIABLE} binding variable from the given base
   * template.
   *
   * @param srcTemplate the base template, assumed not <code>null</code>.
   * @return the binding expression, may be blank if not defined.
   */
  private String getCssRegionBinding(IPSAssemblyTemplate srcTemplate) {
    if (srcTemplate == null || srcTemplate.getBindings() == null) {
      return null;
    }
    for (IPSTemplateBinding binding : srcTemplate.getBindings()) {
      if (binding != null && CSS_REGION_VARIABLE.equalsIgnoreCase(binding.getVariable())) {
        return binding.getExpression();
      }
    }
    return null;
  }

  /**
   * Creates a core item from an user template.
   *
   * @param srcId the ID of the uesr template, assumed not <code>null</code>.
   * @param name the name of the created template item, assumed not blank.
   * @return the created core item, never <code>null</code>.
   */
  private PSTemplate createTemplateFromUserTemplate(String srcId, String name)
      throws PSDataServiceException, CloneNotSupportedException {
    PSTemplate srcTpl = find(srcId);
    PSTemplate copy = new PSTemplate(srcTpl);
    copy.setId(null);
    copy.setName(name);
    return copy;
  }

  /*
   * //see base class method for details
   */
  public IPSAssemblyTemplate loadBaseTemplateById(IPSGuid id) throws PSTemplateException {
    if (id == null) {
      throw new IllegalArgumentException("id may not be null.");
    }

    try {
      return assemblyService.loadUnmodifiableTemplate(id);
    } catch (PSAssemblyException e) {
      throw new PSTemplateException("Failed to find Template with ID = " + id.toString(), e);
    }
  }

  /*
   * //see base class method for details
   */
  public PSAssemblyTemplate loadBaseTemplateByName(String name) throws PSTemplateException {
    try {
      PSAssemblyTemplate tpl = assemblyService.findTemplateByName(name);
      if (tpl == null) {
        throw new PSTemplateException("Failed to find Template with name = " + name);
      }
      return tpl;
    } catch (PSAssemblyException e) {
      throw new PSTemplateException("Failed to find Template with name = " + name, e);
    }
  }

  public List<IPSCatalogSummary> findBaseAssemblyTemplates(String type) {

    List<IPSCatalogSummary> templates = new ArrayList<>();
    if (type.equalsIgnoreCase("base")) {
      templates.addAll(
          assemblyDesignWs.findAssemblyTemplates(
              "perc.base.*", null, null, null, null, null, PAGE_ASSEMBLER));
    } else if (type.equalsIgnoreCase("resp")) {
      templates.addAll(
          assemblyDesignWs.findAssemblyTemplates(
              "perc.resp.*", null, null, null, null, null, PAGE_ASSEMBLER));
    } else if (type.equalsIgnoreCase("all")) {
      templates.addAll(
          assemblyDesignWs.findAssemblyTemplates(
              "perc.base.*", null, null, null, null, null, PAGE_ASSEMBLER));
      templates.addAll(
          assemblyDesignWs.findAssemblyTemplates(
              "perc.resp.*", null, null, null, null, null, PAGE_ASSEMBLER));
    }
    return templates;
  }

  public List<IPSCatalogSummary> findAssemblyTemplate(String name) {
    return assemblyDesignWs.findAssemblyTemplates(
        name, null, null, null, null, null, PAGE_ASSEMBLER);
  }

  /**
   * Gets the image paths for the specified image names.
   *
   * @param names the image names, assumed not empty.
   * @return image paths, which is the absolute path to the main servlet of the server (without
   *     protocol//host:port).
   */
  private List<String> getThumbImgPath(List<String> names) {
    List<String> imgs = new ArrayList<>();
    if (names == null || names.isEmpty()) {
      return imgs;
    }
    try {
      List<String> thumbs = assemblyDesignWs.getTemplateThumbImages(names, ANY_SITE);
      if (thumbs == null) {
        return imgs;
      }
      for (String path : thumbs) {
        if (path != null) {
          imgs.add(SERVLET_ROOT + path);
        }
      }
    } catch (RuntimeException e) {
      log.debug(
          "Template thumb lookup failed. Error: {}", PSExceptionUtils.getMessageForLog(e));
    }
    return imgs;
  }

  /*
   * //see base interface method for details
   */
  public List<PSTemplateSummary> findBaseTemplates(String type) {
    List<IPSCatalogSummary> templates = findBaseAssemblyTemplates(type);
    if (templates.isEmpty()) {
      return Collections.emptyList();
    }

    List<String> names = new ArrayList<>();
    for (IPSCatalogSummary summary : templates) {
      names.add(summary.getName());
    }
    List<String> imgs = getThumbImgPath(names);

    List<PSTemplateSummary> results = new ArrayList<>();
    for (int i = 0; i < templates.size(); i++) {
      PSTemplateSummary result = new PSTemplateSummary();
      createReadOnlyTemplateSummary(result, templates.get(i), imgs.get(i));
      results.add(result);
    }

    Collections.sort(results, tempSumComp);

    return results;
  }

  /*
   * //see base interface method for details
   */
  public List<PSTemplateSummary> findAllUserTemplates() throws PSTemplateException {
    List<PSTemplateSummary> results = new ArrayList<>();
    List<IPSSite> allSites = siteMgr.findAllSites();
    for (IPSSite site : allSites) {
      String path = getSiteTemplateFolderPath(site);
      List<PSItemSummary> items = contentWs.findFolderChildren(path, false);
      for (PSItemSummary item : items) {
        String id = idMapper.getString(item.getGUID());
        PSTemplateSummary template = loadUserTemplateSummary(id, site.getName());
        if (template != null) {
          results.add(template);
        }
      }
    }
    return results;
  }

  public List<PSTemplateSummary> findAllUserTemplates(String siteName) throws PSTemplateException {
    List<PSTemplateSummary> results = new ArrayList<>();

    IPSSite site = siteMgr.findSite(siteName);
    String path = getSiteTemplateFolderPath(site);
    List<PSItemSummary> items = contentWs.findFolderChildren(path, false);
    for (PSItemSummary item : items) {
      String id = idMapper.getString(item.getGUID());
      PSTemplateSummary template = loadUserTemplateSummary(id, site.getName());
      if (template != null) {
        results.add(template);
      }
    }
    return results;
  }

  /*
   * (non-Javadoc)
   *
   * @see com.percussion.pagemanagement.dao.IPSTemplateDao#
   * findAllUserTemplateSummariesByType
   * (com.percussion.pagemanagement.data.PSTemplate.PSTemplateTypeEnum)
   */
  public List<PSTemplateSummary> findAllUserTemplateSummariesByType(PSTemplateTypeEnum type)
      throws PSTemplateException {
    List<PSTemplateSummary> templateSummaries = findAllUserTemplates();
    List<PSTemplateSummary> results = new ArrayList<>();
    for (PSTemplateSummary item : templateSummaries) {
      try {
        PSTemplate template = find(item.getId());
        if (type == null || type.equals(PSTemplateTypeEnum.NORMAL)) {
          if (template.getType() == null
              || PSTemplateTypeEnum.NORMAL.equals(PSTemplateTypeEnum.getEnum(template.getType()))) {
            results.add(item);
          }
        } else if (type.equals(PSTemplateTypeEnum.getEnum(template.getType()))) {
          results.add(item);
        }
      } catch (PSDataServiceException e) {
        log.error(PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        // Allow loop to continue so that one bad item doesn't prevent all from being processed.
      }
    }

    return results;
  }

  public List<PSTemplateSummary> findAllUserTemplateSummariesByType(
      PSTemplateTypeEnum type, String siteName) throws PSTemplateException {
    List<PSTemplateSummary> templateSummaries = findAllUserTemplates(siteName);
    List<PSTemplateSummary> results = new ArrayList<>();
    for (PSTemplateSummary item : templateSummaries) {
      try {
        PSTemplate template = find(item.getId());
        if (type == null || type.equals(PSTemplateTypeEnum.NORMAL)) {
          if (template.getType() == null
              || PSTemplateTypeEnum.NORMAL.equals(PSTemplateTypeEnum.getEnum(template.getType()))) {
            results.add(item);
          }
        } else if (type.equals(PSTemplateTypeEnum.getEnum(template.getType()))) {
          results.add(item);
        }
      } catch (PSDataServiceException e) {
        log.error(PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        // Allow processing to continue.
      }
    }

    return results;
  }

  /*
   * (non-Javadoc)
   *
   * @see
   * com.percussion.pagemanagement.dao.IPSTemplateDao#findUserTemplatesByType
   * (com.percussion.pagemanagement.data.PSTemplate.PSTemplateTypeEnum)
   */
  public List<PSTemplate> findUserTemplatesByType(PSTemplateTypeEnum type)
      throws PSTemplateException {
    List<PSTemplateSummary> templateSummaries = findAllUserTemplates();
    List<PSTemplate> results = new ArrayList<>();
    for (PSTemplateSummary item : templateSummaries) {
      try {
        PSTemplate template = find(item.getId());
        if (type == null || type.equals(PSTemplateTypeEnum.NORMAL)) {
          if (template.getType() == null
              || PSTemplateTypeEnum.NORMAL.equals(PSTemplateTypeEnum.getEnum(template.getType()))) {
            results.add(template);
          }
        } else if (type.equals(PSTemplateTypeEnum.getEnum(template.getType()))) {
          results.add(template);
        }
      } catch (PSDataServiceException e) {
        log.error(PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        // Continue
      }
    }

    return results;
  }

  /**
   * Gets the folder path that is used to store all templates for the specified site.
   *
   * @param site the site in question, assumed not <code>null</code>.
   * @return the folder path, not blank.
   */
  private String getSiteTemplateFolderPath(IPSSite site) {
    return folderHelper.concatPath(site.getFolderRoot(), SECTION_SYSTEM_FOLDER_NAME, TEMPLATES);
  }

  /*
   * This method does not make sense any more because the same template can be
   * used for different site. This is only used by unit test for now and
   * should be removed along with related unit test.
   */
  public PSTemplate findUserTemplateByName_UsedByUnitTestOnly(String name)
      throws PSDataServiceException {
    for (PSTemplateSummary template : findAllUserTemplates()) {
      if (template.getName().equalsIgnoreCase(name)) {
        return find(template.getId());
      }
    }

    return null;
  }

  public IPSGuid findUserTemplateIdByName(String templateName, String siteName) {
    IPSSite site = siteMgr.findSite(siteName);
    String path = getSiteTemplateFolderPath(site);
    path = folderHelper.concatPath(path, templateName);
    return contentWs.getIdByPath(path);
  }

  public List<PSTemplateSummary> loadUserTemplateSummaries(List<String> ids, String siteName)
      throws PSTemplateException {
    notNull(ids);

    List<PSTemplateSummary> results = new ArrayList<>();
    for (String id : ids) {
      PSTemplateSummary summary = loadUserTemplateSummary(id, siteName);
      if (summary != null) {
        results.add(summary);
      }
    }
    Collections.sort(results, tempSumComp);
    return results;
  }

  /**
   * Loads the specified template.
   *
   * @param id the ID of the template, assumed not blank.
   * @return the specified template, never <code>null</code>.
   */
  private PSTemplateSummary loadUserTemplateSummary(String id, String siteName)
      throws PSTemplateException {
    try {
      PSTemplateSummary summary = find(id);
      if (summary != null) {
        String imgPath = getTemplateThumbPath(summary, siteName);

        summary.setImageThumbPath(imgPath);
      }
      return summary;
    } catch (PSDataServiceException e) {
      throw new PSTemplateException(e.getMessage(), e);
    }
  }

  /** see base interface method for details */
  public String getTemplateThumbPath(PSTemplateSummary summary, String siteName) {
    String imgPath = null;
    if (summary != null) {

      String sumName = summary.getName();
      if (StringUtils.isNotBlank(siteName)) {
        imgPath = getImgPath(joinTemplateImageLogicalPath(TPL_IMAGES_DIR, siteName, sumName));

        if (imgPath == null) {
          imgPath =
              getImgPath(
                  joinTemplateImageLogicalPath(
                      TPL_IMAGES_DIR, siteName, summary.getId() + "-template"));
        }

        if (imgPath == null) {
          imgPath = getImgPath(joinTemplateImageLogicalPath(TPL_IMAGES_DIR, ANY_SITE, sumName));
          PSNotificationEvent notifyEvent =
              new PSNotificationEvent(EventType.TEMPLATE_CHANGED, summary.getId());
          IPSNotificationService srv = PSNotificationServiceLocator.getNotificationService();
          srv.notifyEvent(notifyEvent);
        }
      }

      if (imgPath == null && summary.getSourceTemplateName() != null) {
        List<String> imgs =
            getThumbImgPath(Collections.singletonList(summary.getSourceTemplateName()));
        imgPath = imgs.get(0);
        PSNotificationEvent notifyEvent =
            new PSNotificationEvent(EventType.TEMPLATE_CHANGED, summary.getId());
        IPSNotificationService srv = PSNotificationServiceLocator.getNotificationService();
        srv.notifyEvent(notifyEvent);
      }
    }

    return imgPath;
  }

  /**
   * Joins segments of a servlet-root-relative template-image <em>logical</em> path (issue #8555).
   * The joined path is returned to clients as {@code /Rhythmyx/...} URL text (see {@link
   * #getImgPath}), so segments are always separated by {@code /} on every OS. This is deliberately
   * not an OS filesystem join; {@link #resolveTemplateImageFile} converts the logical path for
   * disk probes. Null and empty segments are skipped.
   */
  static String joinTemplateImageLogicalPath(String... segments) {
    StringBuilder sb = new StringBuilder();
    for (String segment : segments) {
      if (segment == null || segment.isEmpty()) {
        continue;
      }
      if (sb.length() > 0) {
        // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8555,
        // same as #6325/#5898/#5910/#5927/#8445) — '/' joins the servlet-root-relative
        // template-image logical path returned to clients, not an OS filesystem path.
        sb.append('/');
      }
      sb.append(segment);
    }
    return sb.toString();
  }

  /**
   * Resolves a servlet-root-relative template-image logical path under the CMS root directory for
   * a filesystem existence probe. The logical path uses {@code /} on every OS; each segment is
   * resolved with NIO {@link Path} so the probe is portable (Windows accepts both separators,
   * Unix only {@code /}).
   */
  static Path resolveTemplateImageFile(Path rootDirectory, String logicalPath) {
    Path resolved = rootDirectory;
    for (String segment : logicalPath.split("/")) {
      if (!segment.isEmpty()) {
        resolved = resolved.resolve(segment);
      }
    }
    return resolved;
  }

  /**
   * Generates the absolute path for the template icon image based on image extension sorted
   * alphabetically.
   *
   * @param path - the path of the template icon image.
   * @return absolute path of template icon image
   */
  private String getImgPath(String path) {
    for (String ext : m_imgFileExts) {
      Path imgFile =
          resolveTemplateImageFile(Path.of(PSSiteConfigUtils.getRootDirectory()), path + ext);
      if (Files.exists(imgFile)) {
        return SERVLET_ROOT + path + ext;
      }
    }

    return null;
  }

  /**
   * Used for sorting of {@link PSTemplateSummary} objects. Sorts alphabetically by name
   * (case-sensitive).
   *
   * @author peterfrontiero
   */
  public static class PSTemplateSummaryComparator implements Comparator<PSTemplateSummary> {
    public int compare(PSTemplateSummary ts1, PSTemplateSummary ts2) {
      return ts1.getName().compareTo(ts2.getName());
    }
  }

  /**
   * Used for generating a template to export
   *
   * @author leonardohildt
   */
  public PSTemplate generateTemplateToExport(String id, String name) throws PSTemplateException {
    notNull(id, "id");
    PSTemplate template;
    // Set the server version
    String serverVersion = PSServer.getVersionString();
    // Strip out the build details
    int indexBuild = serverVersion.indexOf("Build", 0);
    if (indexBuild > 0) {
      serverVersion = serverVersion.substring(0, indexBuild - 1);
    }
    try {
      template = find(id);
    } catch (PSDataServiceException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new PSTemplateException(e.getMessage(), e);
    }
    template.setId(null);
    // Clean up the name if contains any extension
    int indexFilter = name.indexOf(".xml", 0);
    if (indexFilter > 0) {
      name = name.substring(0, indexFilter);
    }
    template.setName(name);
    template.setServerVersion(serverVersion.trim());
    PSRegionTree tree = template.getRegionTree();
    if (tree != null) {
      widgetItemIdGenerator.deleteIds(tree);
      template.setRegionTree(tree);
    }
    return template;
  }

  /**
   * Used for generating a template from a source file
   *
   * @author leonardohildt
   */
  public PSTemplate generateTemplateFromSource(PSTemplate template, String siteId)
      throws PSTemplateException, IPSPathService.PSPathNotFoundServiceException {
    if (log.isDebugEnabled()) {
      log.debug("Saving template: {}", template);
    }
    notNull(template, "template");

    IPSGuid siteGuid = guidMgr.makeGuid(siteId, PSTypeEnum.SITE);
    IPSSite site = siteMgr.findSite(siteGuid);

    this.lastValueUsed = 0;
    String templateName = generateTemplateName(template.getName(), site);
    template.setName(templateName);
    // Do not considerate the server version
    template.setServerVersion(null);
    // Set a valid theme
    setTheme(template);

    try {
      return save(template, site.getName());
    } catch (PSDataServiceException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new PSTemplateException(e.getMessage(), e);
    }
  }

  private String generateTemplateName(String name, IPSSite site)
      throws PSTemplateException, IPSPathService.PSPathNotFoundServiceException {
    String suggestedName = name;
    String appendSuffix = "";
    if (lastValueUsed == 0) {
      suggestedName = name;
    } else {
      appendSuffix = "(" + this.lastValueUsed + ")";
      int indexFilter = suggestedName.indexOf("(", 0);
      if (indexFilter > 0) {
        suggestedName = suggestedName.substring(0, indexFilter);
      }
    }
    this.lastValueUsed++;
    String templateName = suggestedName + appendSuffix;
    // Get the list of template for the given site
    List<PSTemplateSummary> results = new ArrayList<>();

    String path = getSiteTemplateFolderPath(site);
    List<PSItemSummary> items = contentWs.findFolderChildren(path, false);
    for (PSItemSummary item : items) {
      String id = idMapper.getString(item.getGUID());
      PSTemplateSummary template = loadUserTemplateSummary(id, site.getName());
      if (template != null) {
        results.add(template);
      }
    }
    // Validate the name against the names of the templates already exist in
    // the site
    for (PSTemplateSummary comparedTemplate : results) {
      if (comparedTemplate.getName().equals(templateName)) {
        return this.generateTemplateName(templateName, site);
      }
    }

    templateName = processTemplateNameForSpecialCharacters(templateName, path);

    return templateName;
  }

  private void setTheme(PSTemplate object) throws PSTemplateException {
    try {
      // set theme
      List<PSThemeSummary> themes = themeService.findAll();
      if (!themes.isEmpty()) {
        if (object.getTheme() == null) {
          object.setTheme(themes.get(0).getName());
        } else {
          boolean existTheme = false;
          for (PSThemeSummary theme : themes) {
            if (theme.getName().equals(object.getTheme())) {
              existTheme = true;
              break;
            }
          }
          if (!existTheme) {
            object.setTheme(themes.get(0).getName());
          }
        }
      }
    } catch (PSDataServiceException e) {
      throw new PSTemplateException(e.getMessage(), e);
    }
  }

  public IPSThemeService getThemeService() {
    return themeService;
  }

  public void setThemeService(IPSThemeService themeService) {
    this.themeService = themeService;
  }

  /** Used for sorting template summaries. Never <code>null</code>. */
  private PSTemplateSummaryComparator tempSumComp = new PSTemplateSummaryComparator();

  /** The binding variable name that contains the CSS used by the regions. */
  private static final String CSS_REGION_VARIABLE = "$perc_cssRegion";

  /** Used for generating the suffix for the template name Never <code>null</code>. */
  private int lastValueUsed;

  /** Used for crawling through all available image extensions. */
  private Set<String> m_imgFileExts = new TreeSet<>();

  private ApplicationContext applicationContext;

  /** The log instance to use for this class, never <code>null</code>. */
  private static final Logger log = LogManager.getLogger(PSTemplateDao.class);

  // TODO Remove loop,  theme service constructor adds templateService, that adds templateDao, this
  // class

  @PostConstruct
  public void postConstruct() {
    setThemeService(applicationContext.getBean(IPSThemeService.class));
  }

  @Override
  public void setApplicationContext(ApplicationContext applicationContext) {
    this.applicationContext = applicationContext;
  }
}
