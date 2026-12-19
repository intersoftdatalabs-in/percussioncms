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

package com.percussion.rest.contenttypes;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Complex child field-set definition on a content type (Developer module).
 *
 * <p>Child field sets are backed by a {@code PSFieldSet} of type {@code complexChild} plus a
 * container display mapping in the parent mapper. {@code label} and {@code errorLabel} live on
 * that container mapping's {@code PSUISet}; {@code repeatability} / {@code count} live on the
 * {@code PSFieldSet}; {@code sequence} is the zero-based order among the parent mapper's child
 * field-set container mappings.
 *
 * <p>Create with {@code POST /services/contenttypes/{idOrName}/fieldSets}; update display
 * metadata with {@code PUT .../fieldSets/{fieldSetName}}; rename with {@code PUT
 * .../fieldSets/{fieldSetName}/name}; delete with {@code DELETE .../fieldSets/{fieldSetName}}.
 * All mutations require a held design-session lock. Create, update, and rename return the updated
 * content-type detail (lock still held); delete returns {@code 204 No Content} (lock still held).
 */
@XmlRootElement(name = "ContentTypeFieldSet")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Complex child field-set definition with display metadata")
public class ContentTypeFieldSet {

  @Schema(
      required = true,
      description =
          "Child field-set name (letter, then letters/digits/underscore; unique on the type"
              + " case-insensitively). Required on create and rename.")
  private String name;

  @Schema(
      description =
          "Container display label on the parent mapper. Blank is 400 on update. Stored with a"
              + " trailing colon (workbench convention).")
  private String label;

  @Schema(
      description =
          "Container validation error label on the parent mapper. Blank clears (falls back to"
              + " the label).")
  private String errorLabel;

  @Schema(
      description =
          "Repeatability: zeroOrMore | oneOrMore | count. Omitted leaves it unchanged; count"
              + " implies repeatability count.",
      allowableValues = {"zeroOrMore", "oneOrMore", "count"})
  private String repeatability;

  @Schema(
      description =
          "Row count (> 0) when repeatability is count. Omitted leaves it unchanged when"
              + " repeatability already count.")
  private Integer count;

  @Schema(
      description =
          "Zero-based order among the parent mapper's child field-set container mappings."
              + " Omitted leaves the order unchanged.")
  private Integer sequence;

  @Schema(
      description =
          "Optional name for the initial persistable local field seeded when the child set is"
              + " created (a complex child set must contain at least one mapped field to render)."
              + " Omitted defaults to rx_<setName> (uniquified on collision).")
  private String initialFieldName;

  public ContentTypeFieldSet() {}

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

  public String getErrorLabel() {
    return errorLabel;
  }

  public void setErrorLabel(String errorLabel) {
    this.errorLabel = errorLabel;
  }

  public String getRepeatability() {
    return repeatability;
  }

  public void setRepeatability(String repeatability) {
    this.repeatability = repeatability;
  }

  public Integer getCount() {
    return count;
  }

  public void setCount(Integer count) {
    this.count = count;
  }

  public Integer getSequence() {
    return sequence;
  }

  public void setSequence(Integer sequence) {
    this.sequence = sequence;
  }

  public String getInitialFieldName() {
    return initialFieldName;
  }

  public void setInitialFieldName(String initialFieldName) {
    this.initialFieldName = initialFieldName;
  }
}
