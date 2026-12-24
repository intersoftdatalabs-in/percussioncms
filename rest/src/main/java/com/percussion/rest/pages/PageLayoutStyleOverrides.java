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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.rest.pages;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;

/**
 * Author-authorized page-level layout and style override payload (Spec 998 G3 / #9030).
 *
 * <p>Only the page region overrides ({@link #getBody()}) and the page head content ({@link
 * #getHead()}, stored in {@code Page.code.head}) are carried by this scoped contract. Every other
 * page field (name, folder, template, metadata, SEO, calendar, workflow) is loaded from the
 * current page document server-side on save and is never modified by this operation.
 *
 * <p>On save, a {@code null} {@code body} leaves the page regions unchanged and a {@code null}
 * {@code head} leaves the head content unchanged. An empty string {@code head} clears the
 * additional head content. Cross-platform note: the {@code body}/{@code head} wire values are
 * JSON/XML payload fields, not filesystem paths.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
@XmlRootElement(name = "PageLayoutStyleOverrides")
@Schema(
    name = "PageLayoutStyleOverrides",
    description =
        "Author-authorized page-level layout (body regions) and style (head) override payload.")
public class PageLayoutStyleOverrides {

  @Schema(name = "id", description = "Id of the page the overrides belong to.")
  private String id;

  @Schema(name = "name", description = "Name of the page.")
  private String name;

  @Schema(name = "siteName", description = "Name of the site the page belongs to.")
  private String siteName;

  @Schema(name = "folderPath", description = "Path from the site to the page.")
  private String folderPath;

  @Schema(name = "templateName", description = "Name of the template for the page.")
  private String templateName;

  @Schema(
      name = "body",
      description =
          "Page-level region overrides (same Region shape as Page.body). Null leaves regions"
              + " unchanged on save.")
  private List<Region> body;

  @Schema(
      name = "head",
      description =
          "Page-level head content (same value as Page.code.head; carries the page CSS override"
              + " block). Null leaves head content unchanged; empty string clears it.")
  private String head;

  public String getId() {
    return id;
  }

  public void setId(String id) {
    this.id = id;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getSiteName() {
    return siteName;
  }

  public void setSiteName(String siteName) {
    this.siteName = siteName;
  }

  public String getFolderPath() {
    return folderPath;
  }

  public void setFolderPath(String folderPath) {
    this.folderPath = folderPath;
  }

  public String getTemplateName() {
    return templateName;
  }

  public void setTemplateName(String templateName) {
    this.templateName = templateName;
  }

  public List<Region> getBody() {
    return body;
  }

  public void setBody(List<Region> body) {
    this.body = body;
  }

  public String getHead() {
    return head;
  }

  public void setHead(String head) {
    this.head = head;
  }

  @Override
  public String toString() {
    return "PageLayoutStyleOverrides [id="
        + id
        + ", name="
        + name
        + ", siteName="
        + siteName
        + ", folderPath="
        + folderPath
        + ", templateName="
        + templateName
        + ", head="
        + head
        + ", body="
        + body
        + "]";
  }
}
