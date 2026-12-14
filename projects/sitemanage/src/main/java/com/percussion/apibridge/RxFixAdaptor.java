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

import com.percussion.rest.admintools.IRxFixAdaptor;
import com.percussion.rest.admintools.RxFixReport;
import com.percussion.rest.admintools.RxFixResult;
import com.percussion.rest.admintools.RxFixSummary;
import com.percussion.rxfix.PSFixResult;
import com.percussion.rxfix.PSRxFix;
import com.percussion.system.utils.PSSiteManageBean;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.springframework.context.annotation.Lazy;

/**
 * sitemanage apibridge for the Admin RxFix database fix-up tool (#8176).
 *
 * <p>AuthZ: Admin role only. Unauthorized callers surface as {@link SecurityException} (mapped to
 * HTTP 403 by {@code RxFixResource}). The legacy {@code PSRxFix} page flow (preview &rarr; confirm
 * &rarr; run) becomes three stateless operations: list, preview (dry run), and execute.
 */
@PSSiteManageBean
@Lazy
public class RxFixAdaptor implements IRxFixAdaptor {

  static final String ADMIN_REQUIRED = "Admin role required to run RxFix";
  static final String NO_SELECTION = "At least one RxFix must be selected";

  /** Runs the legacy RxFix modules; overridden in unit tests. */
  interface RxFixEngine {
    List<RxFixSummary> list();

    List<RxFixReport> run(List<String> fixes, boolean preview);
  }

  private final RxFixEngine engine;
  private final Supplier<List<String>> userRolesSupplier;

  public RxFixAdaptor() {
    this(new PSRxFixEngine(), RxFixAdaptor::defaultUserRoles);
  }

  /** Package-visible constructor for isolated unit tests. */
  RxFixAdaptor(RxFixEngine engine, Supplier<List<String>> userRolesSupplier) {
    this.engine = Objects.requireNonNull(engine, "engine");
    this.userRolesSupplier = Objects.requireNonNull(userRolesSupplier, "userRolesSupplier");
  }

  @Override
  public List<RxFixSummary> listFixes() {
    requireAdmin();
    return engine.list();
  }

  @Override
  public List<RxFixReport> preview(List<String> fixes) {
    requireAdmin();
    requireSelection(fixes);
    return engine.run(fixes, true);
  }

  @Override
  public List<RxFixReport> execute(List<String> fixes) {
    requireAdmin();
    requireSelection(fixes);
    return engine.run(fixes, false);
  }

  private void requireAdmin() {
    List<String> roles = userRolesSupplier.get();
    if (roles == null || !roles.contains("Admin")) {
      throw new SecurityException(ADMIN_REQUIRED);
    }
  }

  private static void requireSelection(List<String> fixes) {
    if (fixes == null || fixes.stream().allMatch(StringUtils::isBlank)) {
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

  /** Production engine backed by {@link PSRxFix}. */
  static final class PSRxFixEngine implements RxFixEngine {

    @Override
    public List<RxFixSummary> list() {
      return toSummaries(new PSRxFix().getEntries());
    }

    @Override
    public List<RxFixReport> run(List<String> fixes, boolean preview) {
      Set<String> requested = normalizeRequested(fixes);
      PSRxFix fixer = new PSRxFix();
      applySelection(fixer.getEntries(), requested);

      fixer.doFix(preview);

      List<RxFixReport> reports = new ArrayList<>();
      for (PSRxFix.Entry entry : fixer.getRunentries()) {
        reports.add(new RxFixReport(entry.getFixname(), toResults(entry.getResults())));
      }
      return reports;
    }

    /** Trim, drop blanks, and de-duplicate requested fix names; reject an empty selection. */
    static Set<String> normalizeRequested(List<String> fixes) {
      Set<String> requested = new LinkedHashSet<>();
      if (fixes != null) {
        for (String fix : fixes) {
          if (StringUtils.isNotBlank(fix)) {
            requested.add(fix.trim());
          }
        }
      }
      if (requested.isEmpty()) {
        throw new IllegalArgumentException(NO_SELECTION);
      }
      return requested;
    }

    /** Mark the requested entries in scope and reject any unknown fix name. */
    static void applySelection(List<PSRxFix.Entry> entries, Set<String> requested) {
      Set<String> matched = new LinkedHashSet<>();
      for (PSRxFix.Entry entry : entries) {
        boolean selected = requested.contains(entry.getFixname());
        entry.setDofix(selected);
        if (selected) {
          matched.add(entry.getFixname());
        }
      }
      for (String fix : requested) {
        if (!matched.contains(fix)) {
          throw new IllegalArgumentException("Unknown RxFix: " + fix);
        }
      }
    }

    static List<RxFixSummary> toSummaries(List<PSRxFix.Entry> entries) {
      List<RxFixSummary> out = new ArrayList<>();
      if (entries == null) {
        return out;
      }
      for (PSRxFix.Entry entry : entries) {
        out.add(new RxFixSummary(entry.getFixname()));
      }
      return out;
    }

    static List<RxFixResult> toResults(List<PSFixResult> results) {
      List<RxFixResult> out = new ArrayList<>();
      if (results == null) {
        return out;
      }
      for (PSFixResult result : results) {
        out.add(
            new RxFixResult(
                result.getStatus() == null ? null : result.getStatus().name(),
                result.getId(),
                result.getMessage()));
      }
      return out;
    }
  }
}
