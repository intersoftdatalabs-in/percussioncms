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

package com.percussion.rest.pipelines;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * One entry in the pipeline function catalog (SEL-07, FN-01, FN-02; parent #1690).
 *
 * <p>Kinds:
 *
 * <ul>
 *   <li>{@link #KIND_SQL_FUNCTION} — allow-listed SQL function usable in a selector predicate
 *       left operand ({@code leftKind=FUNCTION}). {@code minArgs}/{@code maxArgs} count the
 *       literal arguments after the required leading column.
 *   <li>{@link #KIND_TRANSFORM} — built-in mapper transform (FN-01). {@code minArgs}/{@code
 *       maxArgs} count transform arguments.
 *   <li>{@link #KIND_UDF} — registered custom mapper UDF (FN-02), either extension-backed
 *       ({@code extensionName} carries the extension FQN) or registered in code.
 * </ul>
 */
@XmlRootElement(name = "PipelineFunctionDescriptor")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "One allow-listed SQL function, mapper transform, or registered custom UDF")
public class PipelineFunctionDescriptor {

  /** Allow-listed SQL function for selector predicate left operands (SEL-07, FN-01). */
  public static final String KIND_SQL_FUNCTION = "SQL_FUNCTION";

  /** Built-in mapper transform (FN-01). */
  public static final String KIND_TRANSFORM = "TRANSFORM";

  /** Registered custom mapper UDF (FN-02). */
  public static final String KIND_UDF = "UDF";

  /** Function name as authored in the expression/transform (lower case for transforms/UDFs). */
  @Schema(description = "Catalog name")
  private String name;

  /** SQL_FUNCTION, TRANSFORM, or UDF. */
  @Schema(description = "Catalog kind: SQL_FUNCTION, TRANSFORM, or UDF")
  private String kind;

  /** Grouping label for the picker (String, Numeric, Date, Null handling, Transform, UDF). */
  @Schema(description = "Catalog category")
  private String category;

  /** Human-readable description shown by pickers and documentation. */
  @Schema(description = "Description")
  private String description;

  /** Minimum argument count (SQL functions: literals after the leading column). */
  @Schema(description = "Minimum argument count")
  private Integer minArgs;

  /** Maximum argument count (SQL functions: literals after the leading column). */
  @Schema(description = "Maximum argument count")
  private Integer maxArgs;

  /** Extension FQN for extension-backed UDF entries; null for built-ins. */
  @Schema(description = "Backing extension FQN for extension-backed UDFs")
  private String extensionName;

  /** Adapter types that execute this entry ({@code SQL}, {@code HTTP}). */
  @Schema(description = "Adapters that execute this function (SQL, HTTP)")
  private List<String> adapters = new ArrayList<>();

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getKind() {
    return kind;
  }

  public void setKind(String kind) {
    this.kind = kind;
  }

  public String getCategory() {
    return category;
  }

  public void setCategory(String category) {
    this.category = category;
  }

  public String getDescription() {
    return description;
  }

  public void setDescription(String description) {
    this.description = description;
  }

  public Integer getMinArgs() {
    return minArgs;
  }

  public void setMinArgs(Integer minArgs) {
    this.minArgs = minArgs;
  }

  public Integer getMaxArgs() {
    return maxArgs;
  }

  public void setMaxArgs(Integer maxArgs) {
    this.maxArgs = maxArgs;
  }

  public String getExtensionName() {
    return extensionName;
  }

  public void setExtensionName(String extensionName) {
    this.extensionName = extensionName;
  }

  public List<String> getAdapters() {
    return adapters;
  }

  public void setAdapters(List<String> adapters) {
    this.adapters = adapters != null ? new ArrayList<>(adapters) : new ArrayList<>();
  }
}
