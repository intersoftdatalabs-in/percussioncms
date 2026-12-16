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
package com.percussion.cms.objectstore;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.xml.PSXmlDocumentBuilder;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;

/**
 * Explicit usage-flag persistence on {@link PSDisplayFormat} (#8347, parent #1690). Omitted
 * override properties keep the historical column-derived behavior.
 */
public class PSDisplayFormatUsageFlagsTest {

  @Test
  public void explicitUsageFlagsOverrideDerivedFlagsAndRoundTripXml() throws Exception {
    PSDisplayFormat format = new PSDisplayFormat();
    assertTrue(format.isValidForFolder());
    assertTrue(format.isValidForViewsAndSearches());
    assertFalse(format.isValidForRelatedContent());

    format.setValidForFolder(false);
    format.setValidForViewsAndSearches(false);
    format.setValidForRelatedContent(true);
    assertFalse(format.isValidForFolder());
    assertFalse(format.isValidForViewsAndSearches());
    assertTrue(format.isValidForRelatedContent());

    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    PSDisplayFormat copy = new PSDisplayFormat(format.toXml(doc));
    assertFalse(copy.isValidForFolder());
    assertFalse(copy.isValidForViewsAndSearches());
    assertTrue(copy.isValidForRelatedContent());
  }

  @Test
  public void absentOverridesKeepDerivedFolderFlagFromCategorizedColumn() throws Exception {
    PSDisplayFormat format = new PSDisplayFormat();
    PSKey colKey = PSDisplayColumn.createKey("sys_title", format.getDisplayId(), false);
    PSDisplayColumn col = new PSDisplayColumn(colKey);
    col.setDisplayName("Title");
    col.setGroupingType(PSDisplayColumn.GROUPING_CATEGORY);
    PSDFColumns cols = new PSDFColumns();
    cols.add(col);
    format.setColumnList(cols);
    assertFalse(format.isValidForFolder());

    format.setValidForFolder(true);
    assertTrue(format.isValidForFolder());
    format.removeProperty(PSDisplayFormat.PROP_FOLDER);
    assertFalse(format.isValidForFolder());
  }
}
