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

package com.percussion.rest.folders;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/** Explorer item properties: name / display title plus full metadata (#4701, #8113). */
@XmlRootElement(name = "ItemProperties")
@JsonRootName("ItemProperties")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Item name, display title, and full metadata")
public class ItemProperties {

  private String itemPath;
  private String name;
  private String displayTitle;
  private String contentType;
  private String contentTypeLabel;
  private String workflow;
  private String state;
  private String checkoutUser;
  private String author;
  private String lastModifier;
  private String createdDate;
  private String lastModifiedDate;
  private String lastPublishedDate;
  private String scheduledPublishDate;
  private String scheduledUnpublishDate;
  private String size;
  private String summary;

  public ItemProperties() {
    // Default constructor
  }

  public ItemProperties(String itemPath, String name, String displayTitle) {
    this.itemPath = itemPath;
    this.name = name;
    this.displayTitle = displayTitle;
  }

  public ItemProperties(
      String itemPath,
      String name,
      String displayTitle,
      String contentType,
      String contentTypeLabel,
      String workflow,
      String state,
      String checkoutUser,
      String author,
      String lastModifier,
      String createdDate,
      String lastModifiedDate,
      String lastPublishedDate,
      String scheduledPublishDate,
      String scheduledUnpublishDate,
      String size,
      String summary) {
    this.itemPath = itemPath;
    this.name = name;
    this.displayTitle = displayTitle;
    this.contentType = contentType;
    this.contentTypeLabel = contentTypeLabel;
    this.workflow = workflow;
    this.state = state;
    this.checkoutUser = checkoutUser;
    this.author = author;
    this.lastModifier = lastModifier;
    this.createdDate = createdDate;
    this.lastModifiedDate = lastModifiedDate;
    this.lastPublishedDate = lastPublishedDate;
    this.scheduledPublishDate = scheduledPublishDate;
    this.scheduledUnpublishDate = scheduledUnpublishDate;
    this.size = size;
    this.summary = summary;
  }

  public String getItemPath() {
    return itemPath;
  }

  public void setItemPath(String itemPath) {
    this.itemPath = itemPath;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getDisplayTitle() {
    return displayTitle;
  }

  public void setDisplayTitle(String displayTitle) {
    this.displayTitle = displayTitle;
  }

  public String getContentType() {
    return contentType;
  }

  public void setContentType(String contentType) {
    this.contentType = contentType;
  }

  public String getContentTypeLabel() {
    return contentTypeLabel;
  }

  public void setContentTypeLabel(String contentTypeLabel) {
    this.contentTypeLabel = contentTypeLabel;
  }

  public String getWorkflow() {
    return workflow;
  }

  public void setWorkflow(String workflow) {
    this.workflow = workflow;
  }

  public String getState() {
    return state;
  }

  public void setState(String state) {
    this.state = state;
  }

  public String getCheckoutUser() {
    return checkoutUser;
  }

  public void setCheckoutUser(String checkoutUser) {
    this.checkoutUser = checkoutUser;
  }

  public String getAuthor() {
    return author;
  }

  public void setAuthor(String author) {
    this.author = author;
  }

  public String getLastModifier() {
    return lastModifier;
  }

  public void setLastModifier(String lastModifier) {
    this.lastModifier = lastModifier;
  }

  public String getCreatedDate() {
    return createdDate;
  }

  public void setCreatedDate(String createdDate) {
    this.createdDate = createdDate;
  }

  public String getLastModifiedDate() {
    return lastModifiedDate;
  }

  public void setLastModifiedDate(String lastModifiedDate) {
    this.lastModifiedDate = lastModifiedDate;
  }

  public String getLastPublishedDate() {
    return lastPublishedDate;
  }

  public void setLastPublishedDate(String lastPublishedDate) {
    this.lastPublishedDate = lastPublishedDate;
  }

  public String getScheduledPublishDate() {
    return scheduledPublishDate;
  }

  public void setScheduledPublishDate(String scheduledPublishDate) {
    this.scheduledPublishDate = scheduledPublishDate;
  }

  public String getScheduledUnpublishDate() {
    return scheduledUnpublishDate;
  }

  public void setScheduledUnpublishDate(String scheduledUnpublishDate) {
    this.scheduledUnpublishDate = scheduledUnpublishDate;
  }

  public String getSize() {
    return size;
  }

  public void setSize(String size) {
    this.size = size;
  }

  public String getSummary() {
    return summary;
  }

  public void setSummary(String summary) {
    this.summary = summary;
  }
}
