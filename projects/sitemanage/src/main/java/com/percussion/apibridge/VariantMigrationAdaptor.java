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
package com.percussion.apibridge;

import static com.percussion.webservices.PSWebserviceUtils.getUserRoles;

import com.percussion.rest.admintools.IVariantMigrationAdaptor;
import com.percussion.rest.admintools.VariantSelection;
import com.percussion.rest.admintools.VariantSummary;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.ui.PSVariantMigrationBean;
import com.percussion.system.utils.PSSiteManageBean;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.springframework.context.annotation.Lazy;

/**
 * sitemanage apibridge for the Admin Variant Migration (ConvertVariant) tool (#8176).
 *
 * <p>AuthZ: Admin role only. Unauthorized callers surface as {@link SecurityException} (mapped to
 * HTTP 403 by {@code VariantMigrationResource}). Wraps the legacy {@link PSVariantMigrationBean}
 * page flow as two stateless operations: list and convert.
 */
@PSSiteManageBean
@Lazy
public class VariantMigrationAdaptor implements IVariantMigrationAdaptor {

  static final String ADMIN_REQUIRED = "Admin role required to run Variant Migration";
  static final String NO_SELECTION = "At least one variant must be selected";

  /** Loads and converts variant sets; overridden in unit tests. */
  interface VariantMigrationEngine {
    List<VariantSummary> list() throws PSAssemblyException;

    List<VariantSummary> convert(List<VariantSelection> selections) throws PSAssemblyException;
  }

  private final VariantMigrationEngine engine;
  private final Supplier<List<String>> userRolesSupplier;

  public VariantMigrationAdaptor() {
    this(new PSVariantMigrationEngine(), VariantMigrationAdaptor::defaultUserRoles);
  }

  /** Package-visible constructor for isolated unit tests. */
  VariantMigrationAdaptor(
      VariantMigrationEngine engine, Supplier<List<String>> userRolesSupplier) {
    this.engine = Objects.requireNonNull(engine, "engine");
    this.userRolesSupplier = Objects.requireNonNull(userRolesSupplier, "userRolesSupplier");
  }

  @Override
  public List<VariantSummary> listVariants() {
    requireAdmin();
    try {
      return engine.list();
    } catch (PSAssemblyException e) {
      throw new IllegalStateException("Failed to load variant sets", e);
    }
  }

  @Override
  public List<VariantSummary> convert(List<VariantSelection> selections) {
    requireAdmin();
    requireSelection(selections);
    try {
      return engine.convert(selections);
    } catch (PSAssemblyException e) {
      throw new IllegalStateException("Failed to convert variant sets", e);
    }
  }

  private void requireAdmin() {
    List<String> roles = userRolesSupplier.get();
    if (roles == null || !roles.contains("Admin")) {
      throw new SecurityException(ADMIN_REQUIRED);
    }
  }

  private static void requireSelection(List<VariantSelection> selections) {
    if (selections == null
        || selections.isEmpty()
        || selections.stream().allMatch(s -> s == null || StringUtils.isBlank(s.getName()))) {
      throw new IllegalArgumentException(NO_SELECTION);
    }
  }

  private static List<String> defaultUserRoles() {
    try {
      return getUserRoles();
    } catch (RuntimeException e) {
      return List.of();
    }
  }

  /** Production engine backed by {@link PSVariantMigrationBean}. */
  static final class PSVariantMigrationEngine implements VariantMigrationEngine {

    @Override
    public List<VariantSummary> list() throws PSAssemblyException {
      return toSummaries(new PSVariantMigrationBean().getVariants());
    }

    @Override
    public List<VariantSummary> convert(List<VariantSelection> selections)
        throws PSAssemblyException {
      PSVariantMigrationBean bean = new PSVariantMigrationBean();
      Map<String, PSVariantMigrationBean.Variant> byName = new LinkedHashMap<>();
      for (PSVariantMigrationBean.Variant variant : bean.getVariants()) {
        byName.put(variant.getName(), variant);
      }

      applySelections(byName, selections);
      bean.process();
      return toSummaries(bean.getProcessedvariants());
    }

    /** Validate each selection, mark the matching variant selected, and apply a custom name. */
    static void applySelections(
        Map<String, PSVariantMigrationBean.Variant> byName,
        List<VariantSelection> selections) {
      for (VariantSelection selection : selections) {
        if (selection == null || StringUtils.isBlank(selection.getName())) {
          throw new IllegalArgumentException(NO_SELECTION);
        }
        String name = selection.getName().trim();
        PSVariantMigrationBean.Variant variant = byName.get(name);
        if (variant == null) {
          throw new IllegalArgumentException("Unknown variant: " + name);
        }
        variant.setSelected(true);
        if (StringUtils.isNotBlank(selection.getNewTemplateName())) {
          // setNewtemplatename rejects blank names; a caller-supplied blank is ignored above.
          variant.setNewtemplatename(selection.getNewTemplateName().trim());
        }
      }
    }

    static List<VariantSummary> toSummaries(
        Collection<PSVariantMigrationBean.Variant> variants) {
      List<VariantSummary> out = new ArrayList<>();
      if (variants == null) {
        return out;
      }
      for (PSVariantMigrationBean.Variant variant : variants) {
        VariantSummary summary = new VariantSummary();
        summary.setName(variant.getName());
        summary.setResource(variant.getResource());
        summary.setStylesheet(variant.getStylesheet());
        summary.setContentTypes(sorted(variant.getContenttypes()));
        summary.setProcessed(Boolean.TRUE.equals(variant.getProcessed()));
        summary.setNewTemplateName(variant.getNewtemplatename());
        summary.setErrors(new ArrayList<>(variant.getErrors()));
        out.add(summary);
      }
      return out;
    }

    static List<Integer> sorted(Collection<Integer> values) {
      if (values == null) {
        return new ArrayList<>();
      }
      List<Integer> out = new ArrayList<>(values);
      out.sort(Comparator.naturalOrder());
      return out;
    }
  }
}
