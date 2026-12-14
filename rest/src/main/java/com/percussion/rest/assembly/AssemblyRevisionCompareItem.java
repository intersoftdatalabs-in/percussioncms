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

package com.percussion.rest.assembly;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/** One snippet placed in an assembly slot for one side of a revision compare. */
@XmlRootElement(name = "AssemblyRevisionCompareItem")
@Schema(description = "A snippet in a slot for one revision of an assembly compare")
public class AssemblyRevisionCompareItem {

  private int contentId;
  private String name;
  private int templateId;
  private int sortRank;

  public AssemblyRevisionCompareItem() {}

  public AssemblyRevisionCompareItem(int contentId, String name, int templateId, int sortRank) {
    this.contentId = contentId;
    this.name = name;
    this.templateId = templateId;
    this.sortRank = sortRank;
  }

  public int getContentId() {
    return contentId;
  }

  public void setContentId(int contentId) {
    this.contentId = contentId;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public int getTemplateId() {
    return templateId;
  }

  public void setTemplateId(int templateId) {
    this.templateId = templateId;
  }

  public int getSortRank() {
    return sortRank;
  }

  public void setSortRank(int sortRank) {
    this.sortRank = sortRank;
  }
}
