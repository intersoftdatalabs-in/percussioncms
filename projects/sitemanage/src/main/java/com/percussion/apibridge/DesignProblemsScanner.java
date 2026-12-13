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

import com.percussion.rest.problems.DesignProblem;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.apache.commons.lang3.StringUtils;

/**
 * Pure design-validation helpers for Developer Problems (Workbench §12.4).
 *
 * <p>All methods are static and side-effect free so {@link ProblemsAdaptorTest}
 * can exercise every rule without a CMS database. Live catalog loads stay in
 * {@link ProblemsAdaptor}; this class only validates supplied values and
 * applies severity/domain filters.
 */
final class DesignProblemsScanner {

  static final String SEVERITY_ERROR = "ERROR";
  static final String SEVERITY_WARNING = "WARNING";
  static final Set<String> SEVERITIES = Set.of(SEVERITY_ERROR, SEVERITY_WARNING);

  private DesignProblemsScanner() {}

  static DesignProblem problem(
      String id,
      String severity,
      String code,
      String message,
      String objectType,
      String objectId,
      String objectName,
      String location,
      String navigateSection) {
    DesignProblem row = new DesignProblem();
    row.setId(id);
    row.setSeverity(severity);
    row.setCode(code);
    row.setMessage(message);
    row.setObjectType(objectType);
    row.setObjectId(objectId);
    row.setObjectName(objectName);
    row.setLocation(location);
    row.setNavigateSection(navigateSection);
    return row;
  }

  /** Catalog-safe problem id ({@code [A-Za-z][A-Za-z0-9_-]{0,63}}, always index-qualified). */
  static String safeProblemId(String prefix, String name, int index) {
    String p = prefix == null ? "prob" : prefix;
    String suffix = "-" + (index + 1);
    String slug = "";
    if (StringUtils.isNotBlank(name)) {
      slug =
          name.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_-]+", "-");
      slug = slug.replaceAll("^-+|-+$", "");
    }
    String base;
    if (slug.isEmpty()) {
      base = p + suffix;
    } else {
      int maxSlug = 64 - p.length() - suffix.length() - 1;
      if (maxSlug < 1) {
        base = p + suffix;
      } else {
        if (slug.length() > maxSlug) {
          slug = slug.substring(0, maxSlug);
          slug = slug.replaceAll("-+$", "");
        }
        base = slug.isEmpty() ? p + suffix : p + "-" + slug + suffix;
      }
    }
    if (base.length() > 64) {
      base = base.substring(0, 64);
    }
    if (!base.matches("[A-Za-z][A-Za-z0-9_-]{0,63}")) {
      base = "prob-" + Math.abs(base.hashCode() % 100000);
    }
    return base;
  }

  /** Catalog name token carried as {@code objectId}, or {@code null} when unidentifiable. */
  static String objectIdOrNull(String name) {
    return StringUtils.isBlank(name) ? null : name.trim();
  }

  static List<DesignProblem> validateTemplate(
      String name,
      String label,
      String assembler,
      List<String> bindingVars,
      List<String> bindingExprs,
      List<String> slotNames) {
    List<DesignProblem> out = new ArrayList<>();
    String display = StringUtils.defaultIfBlank(name, "(unnamed-template)");
    String objectId = objectIdOrNull(name);
    int n = 0;
    if (StringUtils.isBlank(name)) {
      out.add(
          problem(
              safeProblemId("tmpl-missing-name", display, n++),
              SEVERITY_ERROR,
              "MISSING_NAME",
              "Template is missing a required name.",
              "templates",
              null,
              display,
              "name",
              "templates"));
    }
    if (StringUtils.isBlank(label)) {
      out.add(
          problem(
              safeProblemId("tmpl-missing-label", name, n++),
              SEVERITY_WARNING,
              "MISSING_LABEL",
              "Template '" + display + "' is missing a display label.",
              "templates",
              objectId,
              display,
              "label",
              "templates"));
    }
    if (StringUtils.isBlank(assembler)) {
      out.add(
          problem(
              safeProblemId("tmpl-missing-assembler", name, n++),
              SEVERITY_ERROR,
              "MISSING_ASSEMBLER",
              "Template '" + display + "' has no assembler.",
              "templates",
              objectId,
              display,
              "assembler",
              "templates"));
    }
    n = addBindingProblems(out, display, objectId, name, bindingVars, bindingExprs, n);
    n = addSlotRefProblems(out, display, objectId, name, slotNames, n);
    return out;
  }

  private static int addBindingProblems(
      List<DesignProblem> out,
      String display,
      String objectId,
      String name,
      List<String> bindingVars,
      List<String> bindingExprs,
      int n) {
    if (bindingVars == null) {
      return n;
    }
    for (int i = 0; i < bindingVars.size(); i++) {
      String var = bindingVars.get(i);
      String expr =
          bindingExprs != null && i < bindingExprs.size() ? bindingExprs.get(i) : null;
      if (StringUtils.isBlank(var)) {
        out.add(
            problem(
                safeProblemId("tmpl-invalid-binding", name, n++),
                SEVERITY_ERROR,
                "INVALID_BINDING",
                "Template '" + display + "' has a binding with a blank variable name.",
                "templates",
                objectId,
                display,
                "bindings[" + i + "].variable",
                "templates"));
      } else if (StringUtils.isBlank(expr)) {
        out.add(
            problem(
                safeProblemId("tmpl-empty-binding", name, n++),
                SEVERITY_WARNING,
                "EMPTY_BINDING_EXPR",
                "Template '" + display + "' binding '" + var.trim() + "' has an empty expression.",
                "templates",
                objectId,
                display,
                "bindings[" + i + "].expression",
                "templates"));
      }
    }
    return n;
  }

  private static int addSlotRefProblems(
      List<DesignProblem> out,
      String display,
      String objectId,
      String name,
      List<String> slotNames,
      int n) {
    if (slotNames == null) {
      return n;
    }
    for (int i = 0; i < slotNames.size(); i++) {
      if (StringUtils.isBlank(slotNames.get(i))) {
        out.add(
            problem(
                safeProblemId("tmpl-broken-slot", name, n++),
                SEVERITY_WARNING,
                "BROKEN_SLOT_REF",
                "Template '" + display + "' references an unnamed slot.",
                "templates",
                objectId,
                display,
                "slots[" + i + "]",
                "templates"));
      }
    }
    return n;
  }

  static List<DesignProblem> validateSlot(String name, String label, String finderName) {
    List<DesignProblem> out = new ArrayList<>();
    String display = StringUtils.defaultIfBlank(name, "(unnamed-slot)");
    String objectId = objectIdOrNull(name);
    int n = 0;
    if (StringUtils.isBlank(name)) {
      out.add(
          problem(
              safeProblemId("slot-missing-name", display, n++),
              SEVERITY_ERROR,
              "MISSING_NAME",
              "Slot is missing a required name.",
              "slots",
              null,
              display,
              "name",
              "slots"));
    }
    if (StringUtils.isBlank(label)) {
      out.add(
          problem(
              safeProblemId("slot-missing-label", name, n++),
              SEVERITY_WARNING,
              "MISSING_LABEL",
              "Slot '" + display + "' is missing a display label.",
              "slots",
              objectId,
              display,
              "label",
              "slots"));
    }
    if (StringUtils.isBlank(finderName)) {
      out.add(
          problem(
              safeProblemId("slot-missing-finder", name, n++),
              SEVERITY_WARNING,
              "MISSING_FINDER",
              "Slot '" + display + "' has no content finder.",
              "slots",
              objectId,
              display,
              "finder",
              "slots"));
    }
    return out;
  }

  static List<DesignProblem> validateContentType(String name, String label) {
    List<DesignProblem> out = new ArrayList<>();
    String display = StringUtils.defaultIfBlank(name, "(unnamed-content-type)");
    String objectId = objectIdOrNull(name);
    int n = 0;
    if (StringUtils.isBlank(name)) {
      out.add(
          problem(
              safeProblemId("ctype-missing-name", display, n++),
              SEVERITY_ERROR,
              "MISSING_NAME",
              "Content type is missing a required name.",
              "content-types",
              null,
              display,
              "name",
              "content-types"));
    }
    if (StringUtils.isBlank(label)) {
      out.add(
          problem(
              safeProblemId("ctype-missing-label", name, n++),
              SEVERITY_WARNING,
              "MISSING_LABEL",
              "Content type '" + display + "' is missing a display label.",
              "content-types",
              objectId,
              display,
              "label",
              "content-types"));
    }
    return out;
  }

  static List<DesignProblem> validateWorkflow(String name, int stateCount) {
    List<DesignProblem> out = new ArrayList<>();
    String display = StringUtils.defaultIfBlank(name, "(unnamed-workflow)");
    String objectId = objectIdOrNull(name);
    if (StringUtils.isBlank(name)) {
      out.add(
          problem(
              safeProblemId("wf-missing-name", display, 0),
              SEVERITY_ERROR,
              "MISSING_NAME",
              "Workflow is missing a required name.",
              "workflows",
              null,
              display,
              "name",
              "workflows"));
    }
    if (stateCount <= 0) {
      out.add(
          problem(
              safeProblemId("wf-no-states", name, 1),
              SEVERITY_ERROR,
              "NO_STATES",
              "Workflow '" + display + "' has no states.",
              "workflows",
              objectId,
              display,
              "states",
              "workflows"));
    }
    return out;
  }

  static List<DesignProblem> validateExtension(String fqn, String handler) {
    List<DesignProblem> out = new ArrayList<>();
    String display = StringUtils.defaultIfBlank(fqn, "(unnamed-extension)");
    String objectId = objectIdOrNull(fqn);
    if (StringUtils.isBlank(fqn)) {
      out.add(
          problem(
              safeProblemId("ext-missing-fqn", display, 0),
              SEVERITY_ERROR,
              "MISSING_FQN",
              "Extension is missing a required fully-qualified name.",
              "extensions",
              null,
              display,
              "fqn",
              "extensions"));
    }
    if (StringUtils.isBlank(handler)) {
      out.add(
          problem(
              safeProblemId("ext-missing-handler", fqn, 1),
              SEVERITY_WARNING,
              "MISSING_HANDLER",
              "Extension '" + display + "' has no handler.",
              "extensions",
              objectId,
              display,
              "handler",
              "extensions"));
    }
    return out;
  }

  static List<DesignProblem> validateActionMenu(String name, String label) {
    List<DesignProblem> out = new ArrayList<>();
    String display = StringUtils.defaultIfBlank(name, "(unnamed-action-menu)");
    String objectId = objectIdOrNull(name);
    if (StringUtils.isBlank(name)) {
      out.add(
          problem(
              safeProblemId("am-missing-name", display, 0),
              SEVERITY_ERROR,
              "MISSING_NAME",
              "Action menu is missing a required name.",
              "action-menus",
              null,
              display,
              "name",
              "action-menus"));
    }
    if (StringUtils.isBlank(label)) {
      out.add(
          problem(
              safeProblemId("am-missing-label", name, 1),
              SEVERITY_WARNING,
              "MISSING_LABEL",
              "Action menu '" + display + "' is missing a display label.",
              "action-menus",
              objectId,
              display,
              "label",
              "action-menus"));
    }
    return out;
  }

  /**
   * Validates a pipeline application.
   *
   * @param datasetCount real dataset count; negative means the catalog detail
   *     was unavailable, in which case {@code NO_DATASETS} is skipped (unknown,
   *     not empty) while the name check still applies
   */
  static List<DesignProblem> validatePipeline(String name, int datasetCount) {
    List<DesignProblem> out = new ArrayList<>();
    String display = StringUtils.defaultIfBlank(name, "(unnamed-pipeline)");
    String objectId = objectIdOrNull(name);
    if (StringUtils.isBlank(name)) {
      out.add(
          problem(
              safeProblemId("pipe-missing-name", display, 0),
              SEVERITY_ERROR,
              "MISSING_NAME",
              "Pipeline application is missing a required name.",
              "pipelines",
              null,
              display,
              "name",
              "pipelines"));
    }
    if (datasetCount == 0) {
      out.add(
          problem(
              safeProblemId("pipe-no-datasets", name, 1),
              SEVERITY_WARNING,
              "NO_DATASETS",
              "Pipeline '" + display + "' has no datasets.",
              "pipelines",
              objectId,
              display,
              "datasets",
              "pipelines"));
    }
    return out;
  }

  static String normalizeSeverity(String severity) {
    if (severity == null) {
      return null;
    }
    String trimmed = severity.trim();
    if (trimmed.isEmpty()) {
      return null;
    }
    return trimmed.toUpperCase(Locale.ROOT);
  }

  static String normalizeDomain(String domain) {
    if (domain == null) {
      return null;
    }
    String trimmed = domain.trim().toLowerCase(Locale.ROOT);
    return trimmed.isEmpty() ? null : trimmed;
  }

  static List<DesignProblem> filter(List<DesignProblem> problems, String severity, String domain) {
    String sev = normalizeSeverity(severity);
    if (sev != null && !SEVERITIES.contains(sev)) {
      throw new IllegalArgumentException("Invalid severity");
    }
    String dom = normalizeDomain(domain);
    if (problems == null || problems.isEmpty()) {
      return List.of();
    }
    List<DesignProblem> out = new ArrayList<>();
    for (DesignProblem row : problems) {
      if (row == null) {
        continue;
      }
      if (sev != null && !sev.equalsIgnoreCase(StringUtils.defaultString(row.getSeverity()))) {
        continue;
      }
      if (dom != null && !dom.equalsIgnoreCase(StringUtils.defaultString(row.getObjectType()))) {
        continue;
      }
      out.add(row);
    }
    return out;
  }
}
