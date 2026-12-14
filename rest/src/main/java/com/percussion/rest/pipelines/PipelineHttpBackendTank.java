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
 * Minimum native IR write for Slice C: persist HTTP backend tank adapter type + loopback/local
 * fixture URL on one resource.
 *
 * <p>Slice C part 2 (parent #1690) adds operator-configured request {@code httpHeaders} / {@code
 * httpParams} plus a dotted {@code responsePath} records selector. Credential-bearing and
 * hop-by-hop headers are rejected fail-closed at persist time; the response path must satisfy
 * the dotted-JSON allow-list.
 */
@XmlRootElement(name = "PipelineHttpBackendTank")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Native pipeline HTTP backend tank (loopback / local fixture URL only)")
public class PipelineHttpBackendTank {

  /** Adapter type: HTTP (or REST). */
  private String adapterType;

  /** Loopback or bundled local fixture URL. */
  private String url;

  /**
   * HTTP method. {@code GET} (default) serves QUERY resources; {@code POST}, {@code PUT}, {@code
   * PATCH}, or {@code DELETE} serve UPDATE resources through the HTTP mutation path.
   */
  private String httpMethod;

  /** Operator-configured request headers (credential and hop-by-hop names rejected). */
  private java.util.Map<String, String> httpHeaders;

  /** Operator-configured query parameters, appended URL-encoded at execute time. */
  private java.util.Map<String, String> httpParams;

  /**
   * Dotted JSON response path selecting the records node (e.g. {@code $.data.items}); blank
   * keeps the whole-document heuristic.
   */
  private String responsePath;

  public String getAdapterType() {
    return adapterType;
  }

  public void setAdapterType(String adapterType) {
    this.adapterType = adapterType;
  }

  public String getUrl() {
    return url;
  }

  public void setUrl(String url) {
    this.url = url;
  }

  public String getHttpMethod() {
    return httpMethod;
  }

  public void setHttpMethod(String httpMethod) {
    this.httpMethod = httpMethod;
  }

  public java.util.Map<String, String> getHttpHeaders() {
    return httpHeaders;
  }

  public void setHttpHeaders(java.util.Map<String, String> httpHeaders) {
    this.httpHeaders = httpHeaders;
  }

  public java.util.Map<String, String> getHttpParams() {
    return httpParams;
  }

  public void setHttpParams(java.util.Map<String, String> httpParams) {
    this.httpParams = httpParams;
  }

  public String getResponsePath() {
    return responsePath;
  }

  public void setResponsePath(String responsePath) {
    this.responsePath = responsePath;
  }
}
