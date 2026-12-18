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
package com.percussion.publishingdesign.data;

import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.LinkedHashMap;
import java.util.Map;

/** JSON/XML view of a content list for the design façade. */
@XmlRootElement(name = "contentList")
public class PSContentListSummary {
  private String contentListId;
  private String name;
  private String description;

  /** modern | legacy | unknown */
  private String listType;

  private String generator;

  /** Registered template expander extension name. {@code null} leaves it stored; blank clears it. */
  private String expander;

  /**
   * Processing type on the wire: {@code Normal} or {@code Incremental} ({@code IPSContentList.Type}
   * labels; enum names also accepted on write). {@code null} leaves the stored type unchanged.
   */
  private String type;

  /**
   * Edition type on the wire: {@code Publish} or {@code Unpublish Then Publish} (the
   * {@code PSEditionType} display titles; enum names also accepted on write). {@code null} leaves
   * the stored type unchanged.
   */
  private String editionType;

  /**
   * Generator parameters. {@code null} leaves the stored map unchanged. A sent map (even empty)
   * replaces the stored map; blank names are rejected and blank values dropped.
   */
  private Map<String, String> generatorParams;

  /** Expander parameters, with the same omitted/replace semantics as {@code generatorParams}. */
  private Map<String, String> expanderParams;

  private String url;

  /**
   * Item filter uuid, or a filter name. {@code null} leaves the stored filter unchanged. Blank
   * clears it. A value that does not match an existing filter is rejected.
   */
  private String itemFilterId;

  /** Display name of the stored item filter. Ignored on write. */
  private String itemFilterName;

  /**
   * Edition association fields. Populated only when this summary describes a
   * content list as associated with an edition; ignored on content-list
   * create/update. {@code null} means the association does not set them.
   */
  private String deliveryContextId;

  private String assemblyContextId;
  private Integer sequence;

  public String getContentListId() {
    return contentListId;
  }

  public void setContentListId(String contentListId) {
    this.contentListId = contentListId;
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

  public String getListType() {
    return listType;
  }

  public void setListType(String listType) {
    this.listType = listType;
  }

  public String getGenerator() {
    return generator;
  }

  public void setGenerator(String generator) {
    this.generator = generator;
  }

  public String getExpander() {
    return expander;
  }

  public void setExpander(String expander) {
    this.expander = expander;
  }

  public String getType() {
    return type;
  }

  public void setType(String type) {
    this.type = type;
  }

  public String getEditionType() {
    return editionType;
  }

  public void setEditionType(String editionType) {
    this.editionType = editionType;
  }

  public Map<String, String> getGeneratorParams() {
    return generatorParams;
  }

  public void setGeneratorParams(Map<String, String> generatorParams) {
    this.generatorParams =
        generatorParams == null ? null : new LinkedHashMap<>(generatorParams);
  }

  public Map<String, String> getExpanderParams() {
    return expanderParams;
  }

  public void setExpanderParams(Map<String, String> expanderParams) {
    this.expanderParams =
        expanderParams == null ? null : new LinkedHashMap<>(expanderParams);
  }

  public String getUrl() {
    return url;
  }

  public void setUrl(String url) {
    this.url = url;
  }

  public String getItemFilterId() {
    return itemFilterId;
  }

  public void setItemFilterId(String itemFilterId) {
    this.itemFilterId = itemFilterId;
  }

  public String getItemFilterName() {
    return itemFilterName;
  }

  public void setItemFilterName(String itemFilterName) {
    this.itemFilterName = itemFilterName;
  }

  public String getDeliveryContextId() {
    return deliveryContextId;
  }

  public void setDeliveryContextId(String deliveryContextId) {
    this.deliveryContextId = deliveryContextId;
  }

  public String getAssemblyContextId() {
    return assemblyContextId;
  }

  public void setAssemblyContextId(String assemblyContextId) {
    this.assemblyContextId = assemblyContextId;
  }

  public Integer getSequence() {
    return sequence;
  }

  public void setSequence(Integer sequence) {
    this.sequence = sequence;
  }
}
