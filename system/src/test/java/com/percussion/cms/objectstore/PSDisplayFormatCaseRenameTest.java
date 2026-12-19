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

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

/**
 * Display format rename (#8548, parent #1690): a case-only internal name change must persist and
 * mark the component dirty, matching {@link PSSearch#setInternalName(String)}.
 */
public class PSDisplayFormatCaseRenameTest {

  @Test
  public void setInternalName_allowsCaseOnlyChange() throws Exception {
    PSDisplayFormat format = new PSDisplayFormat();
    format.setInternalName("MyFmt");
    assertEquals("MyFmt", format.getInternalName());

    format.setInternalName("myfmt");
    assertEquals("myfmt", format.getInternalName());
    assertEquals("myfmt", format.getName());
  }
}
