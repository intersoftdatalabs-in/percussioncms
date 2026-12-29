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
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.services.system.IPSSystemService;
import com.percussion.services.system.data.PSSharedProperty;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for the SOAP shared-property exact-name resolution (#9507).
 *
 * <p>{@code IPSSystemService.findSharedPropertiesByName} supports SQL {@code %} wildcards (and a
 * blank name returns all rows), so SOAP save/delete must resolve an existing property's
 * GUID/version through the equality-based {@code findSharedPropertyByExactName} lookup instead.
 * Passing a literal name through the wildcard search would let {@code a_b} adopt the {@code axb}
 * row, and on SQL Server a bracketed name such as {@code a[b]} would never self-match because
 * T-SQL {@code LIKE} treats {@code [b]} as a character class.
 */
public class SystemDesignSOAPImplSharedPropertyLookupTest {

  @Test
  public void exactLookupReturnsExactNameMatch() {
    IPSSystemService service = mock(IPSSystemService.class);
    PSSharedProperty exactMatch = new PSSharedProperty("a_b", "right");
    when(service.findSharedPropertyByExactName("a_b")).thenReturn(exactMatch);

    PSSharedProperty resolved = SystemDesignSOAPImpl.findExactSharedProperty(service, "a_b");

    assertEquals(exactMatch, resolved);
    // The wildcard search must not be consulted for a literal mutation name.
    verify(service, never()).findSharedPropertiesByName(anyString());
  }

  @Test
  public void noExactMatchResolvesToNull() {
    IPSSystemService service = mock(IPSSystemService.class);
    // Even if the wildcard search would return the "axb" sibling for pattern "a_b", the
    // equality lookup correctly reports that no literal "a_b" row exists.
    when(service.findSharedPropertyByExactName("a_b")).thenReturn(null);

    assertNull(SystemDesignSOAPImpl.findExactSharedProperty(service, "a_b"));
    verify(service, never()).findSharedPropertiesByName(anyString());
  }

  @Test
  public void bracketedLiteralNameUsesExactLookup() {
    IPSSystemService service = mock(IPSSystemService.class);
    PSSharedProperty bracketed = new PSSharedProperty("a[b]", "brackets");
    when(service.findSharedPropertyByExactName("a[b]")).thenReturn(bracketed);

    PSSharedProperty resolved = SystemDesignSOAPImpl.findExactSharedProperty(service, "a[b]");

    assertEquals(bracketed, resolved);
    verify(service, never()).findSharedPropertiesByName(anyString());
  }

  @Test
  public void blankOrNullNameResolvesToNull() {
    IPSSystemService service = mock(IPSSystemService.class);

    assertNull(SystemDesignSOAPImpl.findExactSharedProperty(service, null));
    assertNull(SystemDesignSOAPImpl.findExactSharedProperty(service, ""));
    verifyNoInteractions(service);
  }
}
