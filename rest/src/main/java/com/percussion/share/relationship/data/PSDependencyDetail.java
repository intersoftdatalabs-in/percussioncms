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
package com.percussion.share.relationship.data;

import com.fasterxml.jackson.annotation.JsonRootName;
import com.percussion.share.data.PSAbstractDataObject;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * One dependent item inside a single dependency dimension for the modern Content Explorer's
 * DependencyViewer drill-down (#8114, parent #4530).
 *
 * <p>Carries the operator-facing identity the summary counts cannot: the item title, its folder
 * path (used by Reveal in Explorer), its content type, and its workflow state. Rows are resolved
 * server-side from {@code IPSFolderHelper} so the viewer does not need one lookup per dependent.
 * Fields are empty strings (never {@code null}) when the source item exposes no value.
 */
@XmlRootElement(name = "PSDependencyDetail")
@JsonRootName("PSDependencyDetail")
public class PSDependencyDetail extends PSAbstractDataObject {

  private static final long serialVersionUID = 1L;

  /** Dependency dimension this row belongs to (outgoing / incoming / aa / taxonomy / local). */
  private String dimension = "";

  /** CMS content id of the dependent item. Zero when the row is a path (taxonomy node). */
  private int contentId;

  /** Display title (item name / summary fallback). */
  private String title = "";

  /**
   * Full finder path of the dependent item (taxonomy rows: the node path itself). Reveal in
   * Explorer navigates to the parent folder of this path.
   */
  private String path = "";

  /** Content type label (page / asset / folder / site path). */
  private String type = "";

  /** Workflow state name. Empty when the item exposes none. */
  private String state = "";

  public PSDependencyDetail() {
    super();
  }

  public PSDependencyDetail(
      String dimension, int contentId, String title, String path, String type, String state) {
    this.dimension = dimension == null ? "" : dimension;
    this.contentId = contentId;
    this.title = title == null ? "" : title;
    this.path = path == null ? "" : path;
    this.type = type == null ? "" : type;
    this.state = state == null ? "" : state;
  }

  public String getDimension() {
    return dimension;
  }

  public void setDimension(String dimension) {
    this.dimension = dimension == null ? "" : dimension;
  }

  public int getContentId() {
    return contentId;
  }

  public void setContentId(int contentId) {
    this.contentId = contentId;
  }

  public String getTitle() {
    return title;
  }

  public void setTitle(String title) {
    this.title = title == null ? "" : title;
  }

  public String getPath() {
    return path;
  }

  public void setPath(String path) {
    this.path = path == null ? "" : path;
  }

  public String getType() {
    return type;
  }

  public void setType(String type) {
    this.type = type == null ? "" : type;
  }

  public String getState() {
    return state;
  }

  public void setState(String state) {
    this.state = state == null ? "" : state;
  }
}
