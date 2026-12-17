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

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonRootName;
import jakarta.xml.bind.annotation.XmlRootElement;
import jakarta.xml.bind.annotation.XmlSeeAlso;
import java.util.ArrayList;
import java.util.Collection;

/**
 * List wrapper for {@link PSBlogTemplateEligibility}. {@link JsonFormat.Shape#ARRAY} keeps Jackson
 * from treating this {@code ArrayList} subclass as a bean ({@code {"empty":false}}) or wrapping a
 * raw list as {@code {"ArrayList":[...]}} under {@code JacksonContextResolver} WRAP_ROOT_VALUE —
 * same contract as {@code PSTemplateSummaryList} (#3529).
 */
@XmlRootElement(name = "BlogTemplateEligibility")
@JsonRootName("BlogTemplateEligibility")
@JsonFormat(shape = JsonFormat.Shape.ARRAY)
@XmlSeeAlso(PSBlogTemplateEligibility.class)
public class PSBlogTemplateEligibilityList extends ArrayList<PSBlogTemplateEligibility> {
  private static final long serialVersionUID = 1L;

  public PSBlogTemplateEligibilityList() {
    super();
  }

  public PSBlogTemplateEligibilityList(Collection<? extends PSBlogTemplateEligibility> c) {
    super(c);
  }
}
