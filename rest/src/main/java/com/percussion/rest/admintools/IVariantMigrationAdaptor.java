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

import java.util.List;

/**
 * Adaptor contract for the Admin Variant Migration (ConvertVariant) tool (#8176).
 *
 * <p>Variant Migration converts legacy XSL variants into shared templates through the React Admin
 * &rarr; System Tools surface. Implementations must enforce Admin-only authorization, expose the
 * migratable variant sets, and apply a selected conversion.
 *
 * <p>Unauthorized callers must surface as {@link SecurityException} (HTTP 403). Invalid selections
 * must surface as {@link IllegalArgumentException} (HTTP 400).
 */
public interface IVariantMigrationAdaptor {

  /**
   * List the migratable variant sets.
   *
   * @return the variant summaries, never {@code null}
   * @throws SecurityException when the caller is not an administrator
   */
  List<VariantSummary> listVariants();

  /**
   * Convert the selected variant sets into shared templates.
   *
   * @param selections the variant sets to convert; required
   * @return the converted variants with final names and per-variant errors, never {@code null}
   * @throws SecurityException when the caller is not an administrator
   * @throws IllegalArgumentException when the selection is empty or names an unknown variant
   */
  List<VariantSummary> convert(List<VariantSelection> selections);
}
