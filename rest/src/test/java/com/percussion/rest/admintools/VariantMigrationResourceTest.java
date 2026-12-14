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
package com.percussion.rest.admintools;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
public class VariantMigrationResourceTest {

  private IVariantMigrationAdaptor adaptor;
  private VariantMigrationResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IVariantMigrationAdaptor.class);
    resource = new VariantMigrationResource(adaptor);
  }

  @Test
  public void listVariantsDelegates() {
    VariantSummary summary = new VariantSummary();
    summary.setName("Variant A");
    List<VariantSummary> variants = List.of(summary);
    when(adaptor.listVariants()).thenReturn(variants);
    assertSame(variants, resource.listVariants());
    verify(adaptor).listVariants();
  }

  @Test
  public void listVariantsForbiddenIs403() {
    when(adaptor.listVariants()).thenThrow(new SecurityException("denied"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listVariants());
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void convertDelegates() {
    List<VariantSelection> selections = List.of(new VariantSelection("Variant A", "Template A"));
    List<VariantSummary> converted = List.of(new VariantSummary());
    when(adaptor.convert(eq(selections))).thenReturn(converted);
    assertSame(converted, resource.convert(new VariantConversionRequest(selections)));
    verify(adaptor).convert(selections);
  }

  @Test
  public void convertNullBodyIs400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.convert(null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void convertForbiddenIs403() {
    List<VariantSelection> selections = List.of(new VariantSelection("Variant A", null));
    when(adaptor.convert(eq(selections))).thenThrow(new SecurityException("denied"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.convert(new VariantConversionRequest(selections)));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void convertIllegalArgumentIs400() {
    List<VariantSelection> selections = List.of(new VariantSelection("Unknown", null));
    when(adaptor.convert(eq(selections))).thenThrow(new IllegalArgumentException("Unknown variant"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.convert(new VariantConversionRequest(selections)));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void missingAdaptorIs503() {
    VariantMigrationResource bare = new VariantMigrationResource();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> bare.listVariants());
    assertEquals(503, ex.getResponse().getStatus());
  }
}
