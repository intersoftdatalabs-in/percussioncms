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
package com.percussion.webservices.systemdesign;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.services.system.IPSSystemService;
import com.percussion.services.system.data.PSSharedProperty;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for the SOAP shared-property exact-name resolution (#9507).
 *
 * <p>{@code IPSSystemService.findSharedPropertiesByName} supports SQL {@code %} wildcards (and a
 * blank name returns all rows). SOAP save/delete resolve an existing property's GUID/version from
 * the client-supplied literal name, so they must not adopt a wildcard sibling row such as {@code
 * axb} for the name {@code a_b}.
 */
public class SystemDesignSOAPImplSharedPropertyLookupTest {

  @Test
  public void exactNameWinsOverWildcardSibling() {
    IPSSystemService service = mock(IPSSystemService.class);
    PSSharedProperty wildcardMatch = new PSSharedProperty("axb", "wrong");
    PSSharedProperty exactMatch = new PSSharedProperty("a_b", "right");
    when(service.findSharedPropertiesByName("a_b"))
        .thenReturn(List.of(wildcardMatch, exactMatch));

    PSSharedProperty resolved =
        SystemDesignSOAPImpl.findExactSharedProperty(service, "a_b");

    assertEquals(exactMatch, resolved);
  }

  @Test
  public void wildcardOnlyResultsResolveToNull() {
    IPSSystemService service = mock(IPSSystemService.class);
    when(service.findSharedPropertiesByName("a_b"))
        .thenReturn(List.of(new PSSharedProperty("axb", "wrong")));

    assertNull(SystemDesignSOAPImpl.findExactSharedProperty(service, "a_b"));
  }

  @Test
  public void blankOrNullNameResolvesToNull() {
    IPSSystemService service = mock(IPSSystemService.class);

    assertNull(SystemDesignSOAPImpl.findExactSharedProperty(service, null));
    assertNull(SystemDesignSOAPImpl.findExactSharedProperty(service, ""));
  }
}
