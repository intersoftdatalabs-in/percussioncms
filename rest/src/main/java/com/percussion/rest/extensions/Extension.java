/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

package com.percussion.rest.extensions;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import jakarta.xml.bind.annotation.XmlTransient;
import java.util.List;
import java.util.Map;

/** Represents an Extension in Percussion CMS. Sunny Sal: "Extension ka hero ban gaya tu!" */
@XmlRootElement(name = "Extension")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Represents an Extension")
public class Extension {

  @Schema(name = "handlerName", required = false, description = "The extension handler name")
  private String handlerName;

  @Schema(name = "context", required = false, description = "The extension context")
  private String context;

  @Schema(name = "extensionName", required = false, description = "The extension name")
  private String extensionName;

  @Schema(
      name = "category",
      required = false,
      description =
          "Functional category of the extension (optional, informational grouping). Set at"
              + " registration; identity is not renamed on update. Blank registers"
              + " uncategorized.")
  private String category;

  @Schema(
      name = "fqn",
      required = false,
      description = "The fully qualified name for the extension")
  private String fqn;

  @Schema(name = "version", description = "The version of the extension")
  private long version;

  @Schema(name = "deprecated", description = "When true, this extension has been deprecated.")
  private boolean deprecated;

  @Schema(
      name = "restoreRequestParamsOnError",
      description =
          "When true if an error occurs on processing the original request parameters will be"
              + " restored.")
  private boolean restoreRequestParamsOnError;

  /**
   * True only when {@link #setRestoreRequestParamsOnError(boolean)} ran. The field initializer is
   * {@code false}, so an omitted JSON property must not be treated as an explicit write (partial
   * extension PUT would otherwise reset the stored flag on every unrelated save, #9408).
   */
  private transient boolean restoreRequestParamsOnErrorSpecified;

  @Schema(
      name = "jexlExtension",
      description =
          "Read-only. When true, this extension is a JEXL extension: its supportedInterfaces"
              + " include com.percussion.extension.IPSJexlExpression. The server derives this"
              + " flag from supportedInterfaces and ignores it on write; add or remove that"
              + " interface in supportedInterfaces to change it.",
      readOnly = true)
  private boolean jexlExtension;

  @Schema(
      name = "suppliedResources",
      description = "A list of URLs pointing to resources supplied by the Extension")
  private List<String> suppliedResources;

  @Schema(
      name = "resourceLocations",
      description = "A list of URLs pointing to resource locations for the Extension")
  private List<String> resourceLocations;

  @Schema(
      name = "supportedInterfaces",
      description = "A list of Java interfaces supported by this Extension")
  private List<String> supportedInterfaces;

  @Schema(
      name = "runtimeParameters",
      description = "A list of ExtensionParameter objects required by the extension")
  private List<ExtensionParameter> runtimeParameters;

  @Schema(
      name = "initParameters",
      description =
          "A map of key-value pairs indicating the initParameters used to initialize the Extension")
  private Map<String, String> initParameters;

  @Schema(
      name = "requiredApplications",
      description =
          "A list of Extension names that this Extension depends on to function correctly")
  private List<String> requiredApplications;

  @Schema(
      name = "methods",
      description =
          "Method list for this extension. Admin POST/PUT of user extensions persist this"
              + " list. Null on PUT keeps the current methods; an empty list clears all methods."
              + " GET round-trips name, description, returnType, and parameters. Duplicate names"
              + " are 400.")
  private List<ExtensionMethod> methods;

  public Extension() {
    // Default constructor
  }

  public String getHandlerName() {
    return handlerName;
  }

  public void setHandlerName(String handlerName) {
    this.handlerName = handlerName;
  }

  public String getContext() {
    return context;
  }

  public void setContext(String context) {
    this.context = context;
  }

  public String getExtensionName() {
    return extensionName;
  }

  public void setExtensionName(String extensionName) {
    this.extensionName = extensionName;
  }

  public String getCategory() {
    return category;
  }

  public void setCategory(String category) {
    this.category = category;
  }

  public String getFqn() {
    return fqn;
  }

  public void setFqn(String fqn) {
    this.fqn = fqn;
  }

  public long getVersion() {
    return version;
  }

  public void setVersion(long version) {
    this.version = version;
  }

  public boolean isDeprecated() {
    return deprecated;
  }

  public void setDeprecated(boolean deprecated) {
    this.deprecated = deprecated;
  }

  public boolean isRestoreRequestParamsOnError() {
    return restoreRequestParamsOnError;
  }

  public void setRestoreRequestParamsOnError(boolean restoreRequestParamsOnError) {
    this.restoreRequestParamsOnError = restoreRequestParamsOnError;
    this.restoreRequestParamsOnErrorSpecified = true;
  }

  /**
   * Whether the client included {@code restoreRequestParamsOnError} (setter), not the Java default.
   */
  @JsonIgnore
  @XmlTransient
  public boolean isRestoreRequestParamsOnErrorSpecified() {
    return restoreRequestParamsOnErrorSpecified;
  }

  /** Read-only derived flag (#9806); see the {@code jexlExtension} schema. */
  public boolean isJexlExtension() {
    return jexlExtension;
  }

  /**
   * Retained for wire compatibility; {@code ExtensionAdaptor} ignores this
   * field on register/update because the server derives the flag from
   * {@code supportedInterfaces} ({@code IPSJexlExpression}).
   */
  public void setJexlExtension(boolean jexlExtension) {
    this.jexlExtension = jexlExtension;
  }

  public List<String> getSuppliedResources() {
    return suppliedResources;
  }

  public void setSuppliedResources(List<String> suppliedResources) {
    this.suppliedResources = suppliedResources;
  }

  public List<String> getResourceLocations() {
    return resourceLocations;
  }

  public void setResourceLocations(List<String> resourceLocations) {
    this.resourceLocations = resourceLocations;
  }

  public List<String> getSupportedInterfaces() {
    return supportedInterfaces;
  }

  public void setSupportedInterfaces(List<String> supportedInterfaces) {
    this.supportedInterfaces = supportedInterfaces;
  }

  public List<ExtensionParameter> getRuntimeParameters() {
    return runtimeParameters;
  }

  public void setRuntimeParameters(List<ExtensionParameter> runtimeParameters) {
    this.runtimeParameters = runtimeParameters;
  }

  public Map<String, String> getInitParameters() {
    return initParameters;
  }

  public void setInitParameters(Map<String, String> initParameters) {
    this.initParameters = initParameters;
  }

  public List<String> getRequiredApplications() {
    return requiredApplications;
  }

  public void setRequiredApplications(List<String> requiredApplications) {
    this.requiredApplications = requiredApplications;
  }

  public List<ExtensionMethod> getMethods() {
    return methods;
  }

  public void setMethods(List<ExtensionMethod> methods) {
    this.methods = methods;
  }
}
