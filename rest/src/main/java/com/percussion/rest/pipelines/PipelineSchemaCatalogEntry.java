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

/**
 * One available schema definition in the server schema catalog (parent #1690, PDT-05): a
 * DTD/XSD/JSON/XML schema file the operator can associate with a pipeline resource Page Data Tank
 * via {@code PUT /{app}/resources/{resource}/pageTank}.
 *
 * <p>Entries come from two origins: files inside the application's own file tree ({@code APP}) and
 * server-wide schema definitions under the server {@code DTD} directory ({@code SERVER}). {@code
 * schemaSource} is the ready-to-save {@code file} URL form; {@code path} is the portable,
 * slash-separated catalog path shown in pickers.
 */
@XmlRootElement(name = "PipelineSchemaCatalogEntry")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Available schema definition (DTD/XSD/JSON/XML) in the server schema catalog")
public class PipelineSchemaCatalogEntry {

  /** Origin token: schema file inside the application's file tree. */
  public static final String ORIGIN_APP = "APP";

  /** Origin token: server-wide schema definition under the server DTD directory. */
  public static final String ORIGIN_SERVER = "SERVER";

  /** Kind token for {@code .dtd} schema definitions. */
  public static final String KIND_DTD = "DTD";

  /** Kind token for {@code .xsd} schema definitions. */
  public static final String KIND_XSD = "XSD";

  /** Kind token for {@code .json} schema definitions. */
  public static final String KIND_JSON = "JSON";

  /** Kind token for {@code .xml} schema definitions. */
  public static final String KIND_XML = "XML";

  /** Catalog path ({@code /}-separated logical form), e.g. {@code schemas/orders.json}. */
  @Schema(description = "Catalog path in slash-separated logical form")
  private String path;

  /** File name (last path segment), e.g. {@code orders.json}. */
  @Schema(description = "Schema file name")
  private String name;

  /** Schema kind token: DTD, XSD, JSON, or XML. */
  @Schema(description = "Schema kind: DTD, XSD, JSON, or XML")
  private String kind;

  /** Catalog origin token: APP or SERVER. */
  @Schema(description = "Catalog origin: APP or SERVER")
  private String origin;

  /** Ready-to-save {@code file} URL for the Page Data Tank {@code schemaSource} field. */
  @Schema(description = "Ready-to-save file URL for the page tank schemaSource")
  private String schemaSource;

  public String getPath() {
    return path;
  }

  public void setPath(String path) {
    this.path = path;
  }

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

  public String getOrigin() {
    return origin;
  }

  public void setOrigin(String origin) {
    this.origin = origin;
  }

  public String getSchemaSource() {
    return schemaSource;
  }

  public void setSchemaSource(String schemaSource) {
    this.schemaSource = schemaSource;
  }
}
