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

/**
 * Blog eligibility for one user template (issue #8343): {@code blogList} when the template
 * contains the Blog List widget ({@code percBlogIndexPage}), {@code blogPost} when it contains
 * the Blog Post widget ({@code percBlogPost}) — the same {@code PSTemplate#hasWidget} contract
 * Home Create Blog applies per site.
 */
@XmlRootElement(name = "BlogTemplateEligibility")
@JsonRootName("BlogTemplateEligibility")
public class PSBlogTemplateEligibility {

  private String templateName;
  private boolean blogList;
  private boolean blogPost;

  public PSBlogTemplateEligibility() {}

  public PSBlogTemplateEligibility(String templateName, boolean blogList, boolean blogPost) {
    this.templateName = templateName;
    this.blogList = blogList;
    this.blogPost = blogPost;
  }

  public String getTemplateName() {
    return templateName;
  }

  public void setTemplateName(String templateName) {
    this.templateName = templateName;
  }

  public boolean isBlogList() {
    return blogList;
  }

  public void setBlogList(boolean blogList) {
    this.blogList = blogList;
  }

  public boolean isBlogPost() {
    return blogPost;
  }

  public void setBlogPost(boolean blogPost) {
    this.blogPost = blogPost;
  }

  @Override
  public String toString() {
    return "BlogTemplateEligibility{templateName="
        + templateName
        + ", blogList="
        + blogList
        + ", blogPost="
        + blogPost
        + '}';
  }
}
