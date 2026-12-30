// REFACTORED: CP-JAVA11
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
package com.percussion.pagemanagement.data;

import java.io.IOException;
import java.io.Writer;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

/** Writes a region tree to a Writer as template code. */
public class PSRegionTreeWriter extends PSAbstractRegionNodeTreeVisitor {

  protected Writer writer;

  private final Map<String, String> regionCssClassOverrides;

  public PSRegionTreeWriter(Writer writer) {
    this(writer, Collections.emptyMap());
  }

  /**
   * @param writer template code sink, never {@code null}.
   * @param regionCssClassOverrides region id → CSS class tokens applied additively to that region's
   *     start tag (#9522); may be {@code null}.
   */
  public PSRegionTreeWriter(Writer writer, Map<String, String> regionCssClassOverrides) {
    super();
    this.writer = writer;
    this.regionCssClassOverrides =
        regionCssClassOverrides == null
            ? Collections.emptyMap()
            : Collections.unmodifiableMap(new HashMap<>(regionCssClassOverrides));
  }

  public void write(PSRegionNode node) throws PSRegionTreeWriterException {
    PSRegionTreeUtils.visitNodes(node, this);
  }

  @Override
  protected void visitEnd(PSRegionCode regionCode) {
    // Ignore
  }

  @Override
  protected void visitEnd(PSRegion region) {
    write(region.getEndTag());
  }

  @Override
  protected void visitStart(PSRegionCode regionCode) {
    write(regionCode.getTemplateCode());
  }

  @Override
  protected void visitStart(PSRegion region) {
    write(
        PSRegionTreeUtils.applyRegionCssClassOverride(
            region.getStartTag(),
            region.getRegionId(),
            regionCssClassOverrides.get(region.getRegionId())));
  }

  protected void write(String s) {
    if (s != null) {
      try {
        writer.write(s);
      } catch (IOException e) {
        throw new PSRegionTreeWriterException(e);
      }
    }
  }

  public static class PSRegionTreeWriterException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public PSRegionTreeWriterException(String message) {
      super(message);
    }

    public PSRegionTreeWriterException(String message, Throwable cause) {
      super(message, cause);
    }

    public PSRegionTreeWriterException(Throwable cause) {
      super(cause);
    }
  }
}
