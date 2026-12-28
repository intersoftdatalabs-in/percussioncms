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

package com.percussion.extension;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.design.objectstore.PSExtensionParamDef;
import java.net.URI;
import java.net.URL;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.Properties;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Explicit REST supplied-resource preservation on install/update (#9408): a definition pinned via
 * {@link PSExtensionDef#setSuppliedResourcesExplicit(Iterator)} keeps that list, while the classic
 * package/XML path still derives supplied resources from resource locations.
 */
@Tag("UnitTest")
class PSExtensionHandlerSuppliedResourcesTest {

  @Test
  void explicitSuppliedResourcesAreNotReDerived() throws Exception {
    URL explicit = URI.create("https://example.com/supplied.js").toURL();
    PSExtensionDef def = newDef();
    def.setSuppliedResourcesExplicit(List.of(explicit).iterator());

    PSExtensionHandler.applySuppliedResources(
        def,
        it -> {
          throw new AssertionError("cataloger must not run for explicit supplied resources");
        });

    assertTrue(def.isSuppliedResourcesExplicit());
    assertEquals(List.of(explicit), collect(def.getSuppliedResources()));
  }

  @Test
  void unpinnedSuppliedResourcesStillDeriveFromResourceLocations() throws Exception {
    URL derived = URI.create("https://example.com/derived.html").toURL();
    PSExtensionDef def = newDef();
    assertFalse(def.isSuppliedResourcesExplicit());
    assertNull(def.getSuppliedResources());

    PSExtensionHandler.applySuppliedResources(
        def, it -> List.of(derived).iterator());

    assertEquals(List.of(derived), collect(def.getSuppliedResources()));
  }

  @Test
  void packageDefWithEmptySuppliedResourcesStillDerives() throws Exception {
    // Classic XML/package defs pass an empty list; they are not pinned, so derivation applies.
    URL derived = URI.create("https://example.com/derived.html").toURL();
    PSExtensionDef def =
        new PSExtensionDef(
            new PSExtensionRef("Java", "user/", "pkg_ext"),
            List.of("com.percussion.extension.IPSUdfProcessor").iterator(),
            Collections.emptyIterator(),
            new Properties(),
            Collections.emptyIterator(),
            Collections.<URL>emptyIterator(),
            false,
            false);
    assertFalse(def.isSuppliedResourcesExplicit());

    PSExtensionHandler.applySuppliedResources(
        def, it -> List.of(derived).iterator());

    assertEquals(List.of(derived), collect(def.getSuppliedResources()));
  }

  private static PSExtensionDef newDef() {
    return new PSExtensionDef(
        new PSExtensionRef("Java", "user/", "my_ext"),
        List.of("com.percussion.extension.IPSUdfProcessor").iterator(),
        Collections.emptyIterator(),
        new Properties(),
        Collections.<PSExtensionParamDef>emptyIterator(),
        null,
        false,
        false);
  }

  private static List<URL> collect(Iterator<URL> it) {
    List<URL> out = new ArrayList<>();
    while (it.hasNext()) {
      out.add(it.next());
    }
    return out;
  }
}
