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

// REFACTORED: CP-JAVA11

package com.percussion.sitemanage.service;

import com.fasterxml.jackson.annotation.JsonRootName;
import jakarta.xml.bind.annotation.XmlRootElement;
import net.sf.oval.constraint.NotBlank;
import net.sf.oval.constraint.NotNull;

/**
 * Request to provision blog base templates for one site (issue #8343, gaps G-02/G-03/G-04).
 *
 * <p>The server clones each source layout template onto the site and ensures the clone carries
 * the blog widget for its kind ({@code percBlogIndexPage} for the index/list template,
 * {@code percBlogPost} for the post template), so the result is blog-eligible for Home
 * Create Blog. Template names are optional; blank names fall back to
 * {@code BlogIndexBase} / {@code BlogPostBase} (unique-ified server-side).
 */
@XmlRootElement(name = "BlogBaseTemplates")
@JsonRootName("BlogBaseTemplates")
public class PSBlogBaseTemplatesRequest {

  @NotBlank @NotNull private String siteId;

  @NotBlank @NotNull private String indexSourceTemplateId;

  @NotBlank @NotNull private String postSourceTemplateId;

  private String indexTemplateName;

  private String postTemplateName;

  public String getSiteId() {
    return siteId;
  }

  public void setSiteId(String siteId) {
    this.siteId = siteId;
  }

  public String getIndexSourceTemplateId() {
    return indexSourceTemplateId;
  }

  public void setIndexSourceTemplateId(String indexSourceTemplateId) {
    this.indexSourceTemplateId = indexSourceTemplateId;
  }

  public String getPostSourceTemplateId() {
    return postSourceTemplateId;
  }

  public void setPostSourceTemplateId(String postSourceTemplateId) {
    this.postSourceTemplateId = postSourceTemplateId;
  }

  public String getIndexTemplateName() {
    return indexTemplateName;
  }

  public void setIndexTemplateName(String indexTemplateName) {
    this.indexTemplateName = indexTemplateName;
  }

  public String getPostTemplateName() {
    return postTemplateName;
  }

  public void setPostTemplateName(String postTemplateName) {
    this.postTemplateName = postTemplateName;
  }

  @Override
  public String toString() {
    return "BlogBaseTemplates{siteId="
        + siteId
        + ", indexSourceTemplateId="
        + indexSourceTemplateId
        + ", postSourceTemplateId="
        + postSourceTemplateId
        + '}';
  }
}
