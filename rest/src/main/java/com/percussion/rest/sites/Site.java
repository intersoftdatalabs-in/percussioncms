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

package com.percussion.rest.sites;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import com.percussion.rest.Guid;
import com.percussion.rest.contenttypes.NamedObjectRef;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import jakarta.xml.bind.annotation.XmlTransient;
import java.util.List;

/**
 * Represents a Site in Percussion CMS. Sunny Sal: "Site ka hero, URL ka zero!"
 *
 * <p>Wire getters return plain types (not {@code Optional}) so Jackson/CXF JSON always emits {@code
 * name}, {@code description}, {@code baseUrl}, and {@code guid} when set. Optional-returning
 * getters historically dropped those fields (or serialized Optional beans) under WRAP_ROOT_VALUE
 * when the mapper did not unwrap {@code Optional}, leaving Developer Sites with a 200 list payload
 * and zero named rows (#3198). Matches {@link com.percussion.rest.contenttypes.ContentType} getter
 * style (issue #1693).
 */
@XmlRootElement(name = "Site")
@JsonRootName("Site")
@JsonInclude(JsonInclude.Include.NON_NULL)
// Removed in #6667; accepted + ignored for old clients (older scripts and
// saved payloads may still send it). The production mapper enables
// FAIL_ON_UNKNOWN_PROPERTIES, so without this POST /sites and
// PUT /sites/{nameOrId} would reject those bodies. Plain ignore (not
// allowSetters): no accessor remains, and allowSetters still fails unknown
// properties under FAIL_ON_UNKNOWN_PROPERTIES.
@JsonIgnoreProperties("overrideSystemFoundation")
@Schema(name = "Site")
public class Site {

  private String name;
  private String description;
  private String baseUrl;
  private String defaultFileExtention;
  private boolean isCanonical = true;

  /**
   * True only when {@link #setCanonical(boolean)} ran. The field initializer is {@code true},
   * so an omitted JSON property must not be treated as an explicit write (partial site PUT
   * would otherwise reset the stored flag, #9851).
   */
  private transient boolean canonicalSpecified;

  private boolean overrideSystemJQuery = false;

  /**
   * True only when {@link #setOverrideSystemJQuery(boolean)} ran. The field initializer is {@code
   * false}, so an omitted JSON property must not be treated as an explicit write (partial site
   * PUT would otherwise reset the stored flag on every unrelated save, #9407).
   */
  private transient boolean overrideSystemJQuerySpecified;

  private boolean overrideSystemJQueryUI = false;

  /** True only when {@link #setOverrideSystemJQueryUI(boolean)} ran; see {@link
   * #overrideSystemJQuerySpecified}. */
  private transient boolean overrideSystemJQueryUISpecified;

  private String siteAdditionalHeadContent;
  private String siteBeforeBodyCloseContent;
  private String siteAfterBodyOpenContent;

  /** Determines canonical URL's protocol ("http" or "https"). */
  private String siteProtocol = "https";

  /**
   * True only when {@link #setSiteProtocol(String)} ran. The field initializer is {@code https},
   * so an omitted JSON property must not be treated as an explicit protocol write (partial site
   * PUT would otherwise reset the stored protocol to https, #9407).
   */
  private transient boolean siteProtocolSpecified;

  /**
   * Determines the site's default document (like "index.html") used when rendering canonical tags.
   */
  private String defaultDocument = "index.html";

  /**
   * True only when {@link #setDefaultDocument(String)} ran; see {@link #siteProtocolSpecified}.
   */
  private transient boolean defaultDocumentSpecified;

  /**
   * True only when {@link #setDefaultFileExtention(String)} ran. An explicit blank value clears
   * the stored extension; an omitted property leaves it unchanged (#9407).
   */
  private transient boolean defaultFileExtentionSpecified;

  private String canonicalDist = "pages";

  /**
   * True only when {@link #setCanonicalDist(String)} ran. The field initializer is {@code pages},
   * so an omitted JSON property must not be treated as an explicit write (partial site PUT).
   */
  private transient boolean canonicalDistSpecified;

  private boolean canonicalReplace = true;

  /**
   * True only when {@link #setCanonicalReplace(boolean)} ran. The field initializer is {@code
   * true}, so an omitted JSON property must not be treated as an explicit write (partial site
   * PUT).
   */
  private transient boolean canonicalReplaceSpecified;

  private boolean pageBasedSite = false;

  /**
   * True only when {@link #setPageBasedSite(boolean)} ran. The field initializer is {@code false},
   * so an omitted JSON property must not be treated as an explicit write (partial site PUT).
   */
  private transient boolean pageBasedSiteSpecified;

  private Guid guid;

  /**
   * Virtual Site property bag ({@code virtual.*}). Present when loaded with detail; may be {@code
   * null} on summary list payloads.
   */
  @Schema(
      description =
          "Virtual Site properties (virtual.sourceKind, virtual.rootPath, virtual.configFile,"
              + " virtual.siteKey). Null when not loaded.")
  private VirtualSiteProperties virtual;

  /**
   * Traditional sites only. {@code true} includes a CMS NavTree; {@code false} creates the site
   * folder without managed navigation. {@code null} on Virtual Sites (they do not use this flag).
   */
  @Schema(
      description =
          "Traditional sites only: whether CMS managed navigation is included. Null for Virtual"
              + " Sites. Absent/true is the default for repository sites.")
  private Boolean managedNavigation;

  /**
   * Workflow associated with the site folder ({@code sys_workflowid}). On update, a non-blank name
   * must already exist; an unknown name is rejected and is not saved.
   */
  @Schema(
      description =
          "Workflow name associated with the site folder. On update, must name an existing"
              + " workflow. Omit to leave the association unchanged.")
  private String workflowName;

  /**
   * Templates associated with this site for publishing usage (name + guid). GET always returns a
   * list (empty when none). PUT: non-null list fully replaces (empty clears); omit preserves.
   * Unknown template id/name is 404.
   */
  @Schema(
      description =
          "Templates associated with this site for publishing usage (name + guid). GET always"
              + " lists them. PUT: present list replaces (empty clears); omit leaves associations"
              + " unchanged. Unknown template id/name is 404.")
  @JsonInclude(JsonInclude.Include.ALWAYS)
  private List<NamedObjectRef> associatedTemplates;

  /**
   * Set when {@code associatedTemplates} could not be loaded (empty list may be incomplete).
   * The Developer UI disables association editing while this is present. Null when loaded.
   */
  @Schema(
      description =
          "Set when associatedTemplates could not be loaded; the list may be incomplete and"
              + " association editing is disabled. Null when loaded.")
  @JsonInclude(JsonInclude.Include.NON_NULL)
  private String associatedTemplatesGap;

  public Site() {
    // Default constructor
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getDescription() {
    return description;
  }

  public void setDescription(String description) {
    this.description = description;
  }

  public String getBaseUrl() {
    return baseUrl;
  }

  public void setBaseUrl(String baseUrl) {
    this.baseUrl = baseUrl;
  }

  public String getDefaultFileExtention() {
    return defaultFileExtention;
  }

  public void setDefaultFileExtention(String defaultFileExtention) {
    this.defaultFileExtention = defaultFileExtention;
    this.defaultFileExtentionSpecified = true;
  }

  /** Whether the client included {@code defaultFileExtention} (setter), not the Java default. */
  @JsonIgnore
  @XmlTransient
  public boolean isDefaultFileExtentionSpecified() {
    return defaultFileExtentionSpecified;
  }

  public boolean isCanonical() {
    return isCanonical;
  }

  /** Wire property is {@code canonical}; {@code isCanonical} is accepted as an alias (#9851). */
  @JsonAlias("isCanonical")
  public void setCanonical(boolean canonical) {
    isCanonical = canonical;
    this.canonicalSpecified = true;
  }

  /** Whether the client included {@code canonical} (setter), not the Java default. */
  @JsonIgnore
  @XmlTransient
  public boolean isCanonicalSpecified() {
    return canonicalSpecified;
  }

  public boolean isOverrideSystemJQuery() {
    return overrideSystemJQuery;
  }

  public void setOverrideSystemJQuery(boolean overrideSystemJQuery) {
    this.overrideSystemJQuery = overrideSystemJQuery;
    this.overrideSystemJQuerySpecified = true;
  }

  /** Whether the client included {@code overrideSystemJQuery} (setter), not the Java default. */
  @JsonIgnore
  @XmlTransient
  public boolean isOverrideSystemJQuerySpecified() {
    return overrideSystemJQuerySpecified;
  }

  public boolean isOverrideSystemJQueryUI() {
    return overrideSystemJQueryUI;
  }

  public void setOverrideSystemJQueryUI(boolean overrideSystemJQueryUI) {
    this.overrideSystemJQueryUI = overrideSystemJQueryUI;
    this.overrideSystemJQueryUISpecified = true;
  }

  /** Whether the client included {@code overrideSystemJQueryUI} (setter), not the Java default. */
  @JsonIgnore
  @XmlTransient
  public boolean isOverrideSystemJQueryUISpecified() {
    return overrideSystemJQueryUISpecified;
  }

  public String getSiteAdditionalHeadContent() {
    return siteAdditionalHeadContent;
  }

  public void setSiteAdditionalHeadContent(String siteAdditionalHeadContent) {
    this.siteAdditionalHeadContent = siteAdditionalHeadContent;
  }

  public String getSiteBeforeBodyCloseContent() {
    return siteBeforeBodyCloseContent;
  }

  public void setSiteBeforeBodyCloseContent(String siteBeforeBodyCloseContent) {
    this.siteBeforeBodyCloseContent = siteBeforeBodyCloseContent;
  }

  public String getSiteAfterBodyOpenContent() {
    return siteAfterBodyOpenContent;
  }

  public void setSiteAfterBodyOpenContent(String siteAfterBodyOpenContent) {
    this.siteAfterBodyOpenContent = siteAfterBodyOpenContent;
  }

  public String getSiteProtocol() {
    return siteProtocol;
  }

  public void setSiteProtocol(String siteProtocol) {
    this.siteProtocol = siteProtocol;
    this.siteProtocolSpecified = true;
  }

  /** Whether the client included {@code siteProtocol} (setter), not the Java default. */
  @JsonIgnore
  @XmlTransient
  public boolean isSiteProtocolSpecified() {
    return siteProtocolSpecified;
  }

  public String getDefaultDocument() {
    return defaultDocument;
  }

  public void setDefaultDocument(String defaultDocument) {
    this.defaultDocument = defaultDocument;
    this.defaultDocumentSpecified = true;
  }

  /** Whether the client included {@code defaultDocument} (setter), not the Java default. */
  @JsonIgnore
  @XmlTransient
  public boolean isDefaultDocumentSpecified() {
    return defaultDocumentSpecified;
  }

  /**
   * CMS folder path for this site (for example {@code //Sites/Name}). On update, a present value
   * replaces the stored path. It does not create or move the folder. Blank and unsafe paths are
   * rejected. Omit the property to leave the stored path unchanged.
   */
  @Schema(
      description =
          "CMS folder path for the site. Omit on update to leave unchanged. Blank or unsafe paths"
              + " are rejected. Does not move folder items.")
  private String folderRoot;

  public String getFolderRoot() {
    return folderRoot;
  }

  public void setFolderRoot(String folderRoot) {
    this.folderRoot = folderRoot;
  }

  public String getCanonicalDist() {
    return canonicalDist;
  }

  public void setCanonicalDist(String canonicalDist) {
    this.canonicalDist = canonicalDist;
    this.canonicalDistSpecified = true;
  }

  /** Whether the client included {@code canonicalDist} (setter), not the Java default. */
  @JsonIgnore
  @XmlTransient
  public boolean isCanonicalDistSpecified() {
    return canonicalDistSpecified;
  }

  public boolean isCanonicalReplace() {
    return canonicalReplace;
  }

  public void setCanonicalReplace(boolean canonicalReplace) {
    this.canonicalReplace = canonicalReplace;
    this.canonicalReplaceSpecified = true;
  }

  /** Whether the client included {@code canonicalReplace} (setter), not the Java default. */
  @JsonIgnore
  @XmlTransient
  public boolean isCanonicalReplaceSpecified() {
    return canonicalReplaceSpecified;
  }

  public boolean isPageBasedSite() {
    return pageBasedSite;
  }

  public void setPageBasedSite(boolean pageBasedSite) {
    this.pageBasedSite = pageBasedSite;
    this.pageBasedSiteSpecified = true;
  }

  /** Whether the client included {@code pageBasedSite} (setter), not the Java default. */
  @JsonIgnore
  @XmlTransient
  public boolean isPageBasedSiteSpecified() {
    return pageBasedSiteSpecified;
  }

  public Guid getGuid() {
    return guid;
  }

  public void setGuid(Guid guid) {
    this.guid = guid;
  }

  public VirtualSiteProperties getVirtual() {
    return virtual;
  }

  public void setVirtual(VirtualSiteProperties virtual) {
    this.virtual = virtual;
  }

  public Boolean getManagedNavigation() {
    return managedNavigation;
  }

  public void setManagedNavigation(Boolean managedNavigation) {
    this.managedNavigation = managedNavigation;
  }

  public String getWorkflowName() {
    return workflowName;
  }

  public void setWorkflowName(String workflowName) {
    this.workflowName = workflowName;
  }

  public List<NamedObjectRef> getAssociatedTemplates() {
    return associatedTemplates;
  }

  public void setAssociatedTemplates(List<NamedObjectRef> associatedTemplates) {
    this.associatedTemplates = associatedTemplates;
  }

  public String getAssociatedTemplatesGap() {
    return associatedTemplatesGap;
  }

  public void setAssociatedTemplatesGap(String associatedTemplatesGap) {
    this.associatedTemplatesGap = associatedTemplatesGap;
  }
}
