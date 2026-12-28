/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

package com.percussion.rest.searches;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.percussion.rest.DesignGap;
import com.percussion.rest.Guid;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

@XmlRootElement(name = "SearchDef")
@Schema(description = "CX search definition (UI-06)")
public class SearchDef {

  private Guid guid;
  private int id;
  private String name;
  private String label;
  private String description;
  private String type;
  private String displayFormatId;
  private String url;

  /**
   * Content Explorer placement ({@code PSSearch.ParentCategory}): 1 My Content (default), 2
   * Community Content, 3 All Content, 4 Other Content. Optional on create/save — {@code 0} or
   * omitted leaves the stored/default category unchanged; any other value outside 1–4 is 400.
   */
  private int parentCategory;

  /**
   * Maximum rows this search returns ({@code PSSearch.getMaximumResultSize()}). {@code 0} or
   * omitted leaves the stored value unchanged; {@code -1} means unlimited; a positive value bounds
   * results. Any other negative value is 400.
   */
  private int maximumResultSize;

  private boolean userSearch;
  private boolean customSearch;
  private boolean standardSearch;

  /**
   * Whether end users may customize this search's fields. Omitted on PUT keeps the stored flag;
   * present {@code true}/{@code false} persists the value.
   */
  private boolean userCustomizable;

  /** Presence marker for {@link #userCustomizable} (set by the Jackson setter). */
  private boolean userCustomizableSet;

  /**
   * Case-sensitive matching flag ({@code PSSearch.isCaseSensitive()}). Omitted on PUT keeps the
   * stored flag; present {@code true}/{@code false} persists the value.
   */
  private boolean caseSensitive;

  /** Presence marker for {@link #caseSensitive} (set by the Jackson setter). */
  private boolean caseSensitiveSet;

  /**
   * Search engine type, {@code internal} or {@code external} ({@link
   * com.percussion.cms.objectstore.PSSearch#PROP_SEARCH_ENGINE_TYPE}). Null on PUT leaves the stored
   * value unchanged.
   */
  private String searchEngineType;

  /**
   * External full-text search flag derived on GET from {@link #searchEngineType} and the search
   * kind ({@link com.percussion.cms.objectstore.PSSearch#useExternalSearch()}). Custom searches and
   * views are never external. Writable on POST/PUT: omitted leaves the stored engine type
   * unchanged; {@code true} selects the external engine and {@code false} selects the internal
   * engine unless an explicit non-null {@link #searchEngineType} is supplied in the same body.
   */
  private boolean useExternalSearch;

  /** Presence marker for {@link #useExternalSearch} (set by the Jackson setter). */
  private boolean useExternalSearchSet;

  /**
   * Search mode, {@code simple} or {@code advanced} ({@link
   * com.percussion.cms.objectstore.PSSearch#PROP_SEARCH_MODE}). Null on PUT leaves it unchanged.
   */
  private String searchMode;

  /**
   * Full-text query text ({@link com.percussion.cms.objectstore.PSSearch#PROP_FULLTEXTQUERY}). Null
   * on PUT leaves it unchanged; empty clears it.
   */
  private String fullTextQuery;

  /**
   * Query type (legacy Convera; {@link com.percussion.cms.objectstore.PSSearch#PROP_QUERYTYPE}).
   * Null on PUT leaves it unchanged.
   */
  private String queryType;

  /**
   * Expansion level ({@link com.percussion.cms.objectstore.PSSearch#PROP_EXPANSIONLEVEL}). Null on
   * PUT leaves it unchanged.
   */
  private String expansionLevel;

  /**
   * "Filter with" body text ({@link com.percussion.cms.objectstore.PSSearch#PROP_BODYFILTER}). Null
   * on PUT leaves it unchanged; empty clears it.
   */
  private String bodyFilter;

  /**
   * Folder-scope root path or folder id ({@link
   * com.percussion.cms.objectstore.PSSearch#PROP_FOLDER_PATH}). Null on PUT leaves it unchanged;
   * empty clears the folder scope.
   */
  private String folderPath;

  /**
   * Include sub-folders under {@link #folderPath} ({@link
   * com.percussion.cms.objectstore.PSSearch#PROP_FOLDER_PATH_RECURSE}). Null on PUT leaves it
   * unchanged.
   */
  private Boolean includeSubFolders;

  /**
   * Field criteria. {@code null} on PUT leaves existing criteria unchanged. Empty list clears all
   * criteria. Unknown field name is 400. Packaged/system searches reject field mutation with 409.
   */
  @Schema(
      description =
          "Field criteria (fieldName, operator, fieldValue, position). Omit on PUT to leave"
              + " existing criteria unchanged. Empty array clears criteria. Unknown field is 400.")
  private List<SearchFieldSummary> fields;

  private List<DesignGap> designGaps = new ArrayList<>();

  public Guid getGuid() {
    return guid;
  }

  public void setGuid(Guid guid) {
    this.guid = guid;
  }

  public int getId() {
    return id;
  }

  public void setId(int id) {
    this.id = id;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getLabel() {
    return label;
  }

  public void setLabel(String label) {
    this.label = label;
  }

  public String getDescription() {
    return description;
  }

  public void setDescription(String description) {
    this.description = description;
  }

  public String getType() {
    return type;
  }

  public void setType(String type) {
    this.type = type;
  }

  public String getDisplayFormatId() {
    return displayFormatId;
  }

  public void setDisplayFormatId(String displayFormatId) {
    this.displayFormatId = displayFormatId;
  }

  public String getUrl() {
    return url;
  }

  public void setUrl(String url) {
    this.url = url;
  }

  public int getParentCategory() {
    return parentCategory;
  }

  public void setParentCategory(int parentCategory) {
    this.parentCategory = parentCategory;
  }

  public int getMaximumResultSize() {
    return maximumResultSize;
  }

  public void setMaximumResultSize(int maximumResultSize) {
    this.maximumResultSize = maximumResultSize;
  }

  public boolean isUserSearch() {
    return userSearch;
  }

  public void setUserSearch(boolean userSearch) {
    this.userSearch = userSearch;
  }

  public boolean isCustomSearch() {
    return customSearch;
  }

  public void setCustomSearch(boolean customSearch) {
    this.customSearch = customSearch;
  }

  public boolean isStandardSearch() {
    return standardSearch;
  }

  public void setStandardSearch(boolean standardSearch) {
    this.standardSearch = standardSearch;
  }

  public boolean isUserCustomizable() {
    return userCustomizable;
  }

  public void setUserCustomizable(boolean userCustomizable) {
    this.userCustomizable = userCustomizable;
    this.userCustomizableSet = true;
  }

  /** True when the request body supplied {@code userCustomizable} (partial-update guard). */
  @JsonIgnore
  public boolean hasUserCustomizable() {
    return userCustomizableSet;
  }

  public boolean isCaseSensitive() {
    return caseSensitive;
  }

  public void setCaseSensitive(boolean caseSensitive) {
    this.caseSensitive = caseSensitive;
    this.caseSensitiveSet = true;
  }

  /** True when the request body supplied {@code caseSensitive} (partial-update guard). */
  @JsonIgnore
  public boolean hasCaseSensitive() {
    return caseSensitiveSet;
  }

  public String getSearchEngineType() {
    return searchEngineType;
  }

  public void setSearchEngineType(String searchEngineType) {
    this.searchEngineType = searchEngineType;
  }

  public boolean isUseExternalSearch() {
    return useExternalSearch;
  }

  public void setUseExternalSearch(boolean useExternalSearch) {
    this.useExternalSearch = useExternalSearch;
    this.useExternalSearchSet = true;
  }

  /** True when the request body supplied {@code useExternalSearch} (partial-update guard). */
  @JsonIgnore
  public boolean hasUseExternalSearch() {
    return useExternalSearchSet;
  }

  public String getSearchMode() {
    return searchMode;
  }

  public void setSearchMode(String searchMode) {
    this.searchMode = searchMode;
  }

  public String getFullTextQuery() {
    return fullTextQuery;
  }

  public void setFullTextQuery(String fullTextQuery) {
    this.fullTextQuery = fullTextQuery;
  }

  public String getQueryType() {
    return queryType;
  }

  public void setQueryType(String queryType) {
    this.queryType = queryType;
  }

  public String getExpansionLevel() {
    return expansionLevel;
  }

  public void setExpansionLevel(String expansionLevel) {
    this.expansionLevel = expansionLevel;
  }

  public String getBodyFilter() {
    return bodyFilter;
  }

  public void setBodyFilter(String bodyFilter) {
    this.bodyFilter = bodyFilter;
  }

  public String getFolderPath() {
    return folderPath;
  }

  public void setFolderPath(String folderPath) {
    this.folderPath = folderPath;
  }

  public Boolean getIncludeSubFolders() {
    return includeSubFolders;
  }

  public void setIncludeSubFolders(Boolean includeSubFolders) {
    this.includeSubFolders = includeSubFolders;
  }

  public List<SearchFieldSummary> getFields() {
    return fields;
  }

  public void setFields(List<SearchFieldSummary> fields) {
    this.fields = fields;
  }

  /**
   * Catalog-level capability notes. Present on detail; omitted on list rows when null/empty
   * (REST-GAPS-02 payload dedup).
   */
  @JsonInclude(JsonInclude.Include.NON_EMPTY)
  @Schema(
      description =
          "Honest design gaps for this surface. Present on detail GET; typically omitted on"
              + " list rows to avoid repeating the same catalog-level array")
  public List<DesignGap> getDesignGaps() {
    return designGaps;
  }

  public void setDesignGaps(List<DesignGap> designGaps) {
    this.designGaps = designGaps;
  }
}
