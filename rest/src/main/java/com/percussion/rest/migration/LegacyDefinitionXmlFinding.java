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
package com.percussion.rest.migration;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Wire DTO for one legacy definition-XML file named by the detector (parent #2626).
 *
 * <p>{@code path} is a server-local absolute path string (portable form is not guaranteed across
 * operating systems by design — operators read it on the host that served the response).
 */
@XmlRootElement(name = "LegacyDefinitionXmlFinding")
@JsonRootName("LegacyDefinitionXmlFinding")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "One legacy Widget/Page/Gadget definition XML file still on disk")
public class LegacyDefinitionXmlFinding {

  private String kind;
  private String path;
  private boolean malformed;

  public LegacyDefinitionXmlFinding() {}

  public LegacyDefinitionXmlFinding(String kind, String path, boolean malformed) {
    this.kind = kind;
    this.path = path;
    this.malformed = malformed;
  }

  @Schema(description = "Definition kind: WIDGET, PAGE, GADGET, or UNKNOWN (malformed files)")
  public String getKind() {
    return kind;
  }

  public void setKind(String kind) {
    this.kind = kind;
  }

  @Schema(description = "Server-local absolute path of the .xml file")
  public String getPath() {
    return path;
  }

  public void setPath(String path) {
    this.path = path;
  }

  @Schema(description = "True when the file did not parse (recorded, never thrown)")
  public boolean isMalformed() {
    return malformed;
  }

  public void setMalformed(boolean malformed) {
    this.malformed = malformed;
  }
}
