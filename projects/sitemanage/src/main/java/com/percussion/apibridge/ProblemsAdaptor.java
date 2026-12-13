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

import com.percussion.design.objectstore.server.PSApplicationSummary;
import com.percussion.design.objectstore.server.PSServerXmlObjectStore;
import com.percussion.extensions.IPSExtensionService;
import com.percussion.rest.problems.DesignProblem;
import com.percussion.rest.problems.IProblemsAdaptor;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.IPSTemplateSlot;
import com.percussion.services.assembly.PSAssemblyServiceLocator;
import com.percussion.services.assembly.data.PSTemplateBinding;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.services.workflow.PSWorkflowServiceLocator;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.webservices.content.PSContentWsLocator;
import com.percussion.webservices.ui.PSUiWsLocator;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;

/**
 * Developer Problems (Workbench §12.4) — live server-side design validation.
 *
 * <p>Inspects live CMS design objects (templates, slots, content types,
 * workflows, extensions, action menus, pipelines) and returns real validation
 * findings. No synthetic fixture rows: an empty live scan returns an empty
 * list. Every catalog load is best-effort (per-catalog try/catch) so one
 * unavailable backend never fails the whole rescan.
 */
@PSSiteManageBean
@Lazy
public class ProblemsAdaptor implements IProblemsAdaptor {

  private static final Logger log = LogManager.getLogger(ProblemsAdaptor.class);

  static final String ADMIN_REQUIRED = "Admin role required to list Problems";
  static final String INVALID_FIXTURE = "Invalid fixture";
  static final String UNKNOWN_FIXTURE = "Unknown fixture";
  static final String INVALID_SEVERITY = "Invalid severity";
  static final String INVALID_DOMAIN = "Invalid domain";

  /** Legacy query/catalog token for the default live session list. */
  public static final String INVALID_SESSION_FIXTURE = "invalid-session";

  private static final Pattern SAFE_FIXTURE = Pattern.compile("[A-Za-z][A-Za-z0-9_-]{0,63}");

  private static final Set<String> NAVIGATE_SECTIONS =
      Set.of(
          "content-types",
          "templates",
          "slots",
          "keywords",
          "locales",
          "shared-fields",
          "system-def",
          "item-filters",
          "display-formats",
          "action-menus",
          "searches",
          "views",
          "extensions",
          "relationship-types",
          "workflows",
          "server-configs",
          "application-files",
          "file-explorer",
          "database-explorer",
          "problems",
          "object-sorter",
          "ce-controls",
          "sites",
          "communities",
          "roles",
          "api-keys",
          "community-visibility",
          "pipelines",
          "preferences");

  private final BooleanSupplier adminChecker;
  private final Supplier<List<DesignProblem>> liveScanner;

  /** Injected by Spring in production; unused when {@link #adminChecker} is overridden in tests. */
  @Autowired(required = false)
  private IPSUserService userService;

  /** Optional Spring bean; null-safe — extension checks are skipped when absent. */
  @Autowired(required = false)
  private IPSExtensionService extensionService;

  public ProblemsAdaptor() {
    this(null, null);
  }

  /** Package-visible for tests. */
  ProblemsAdaptor(BooleanSupplier adminChecker) {
    this(adminChecker, null);
  }

  /** Package-visible for tests that stub the live scan. */
  ProblemsAdaptor(BooleanSupplier adminChecker, Supplier<List<DesignProblem>> liveScanner) {
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
    this.liveScanner = liveScanner != null ? liveScanner : this::scanLiveDesignObjects;
  }

  @Override
  public List<DesignProblem> listProblems(String fixture, String severity, String domain) {
    requireAdmin();
    validateFixtureToken(fixture);
    String sev = DesignProblemsScanner.normalizeSeverity(severity);
    if (sev != null && !DesignProblemsScanner.SEVERITIES.contains(sev)) {
      throw new IllegalArgumentException(INVALID_SEVERITY);
    }
    String dom = DesignProblemsScanner.normalizeDomain(domain);
    if (dom != null && !isNavigateSection(dom) && !isKnownDomainAlias(dom)) {
      throw new IllegalArgumentException(INVALID_DOMAIN);
    }
    String effectiveDomain = mapDomainAlias(dom);
    List<DesignProblem> live;
    try {
      live = liveScanner.get();
    } catch (RuntimeException e) {
      log.error("Problems live scan failed unexpectedly", e);
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
    if (live == null) {
      return List.of();
    }
    return DesignProblemsScanner.filter(live, sev, effectiveDomain);
  }

  private void validateFixtureToken(String fixture) {
    String token = normalizeFixture(fixture);
    if (token == null) {
      return;
    }
    if (!isSafeFixture(token)) {
      throw new IllegalArgumentException(INVALID_FIXTURE);
    }
    if (!INVALID_SESSION_FIXTURE.equals(token)) {
      throw new IllegalArgumentException(UNKNOWN_FIXTURE);
    }
  }

  /** Live scan across design catalogs; best-effort per catalog. */
  List<DesignProblem> scanLiveDesignObjects() {
    List<DesignProblem> out = new ArrayList<>();
    scanTemplates(out);
    scanSlots(out);
    scanContentTypes(out);
    scanWorkflows(out);
    scanExtensions(out);
    scanActionMenus(out);
    scanPipelines(out);
    out.sort(
        (a, b) -> {
          int sa = "ERROR".equalsIgnoreCase(a.getSeverity()) ? 0 : 1;
          int sb = "ERROR".equalsIgnoreCase(b.getSeverity()) ? 0 : 1;
          if (sa != sb) {
            return Integer.compare(sa, sb);
          }
          return StringUtils.defaultString(a.getMessage())
              .compareToIgnoreCase(StringUtils.defaultString(b.getMessage()));
        });
    return out;
  }

  private void scanTemplates(List<DesignProblem> out) {
    IPSAssemblyService asm;
    try {
      asm = PSAssemblyServiceLocator.getAssemblyService();
    } catch (Exception e) {
      log.debug("Templates catalog unavailable for Problems scan: {}", e.getMessage());
      return;
    }
    if (asm == null) {
      return;
    }
    List<IPSAssemblyTemplate> templates;
    try {
      templates = asm.findTemplates(null, null, null, null, null, null, null);
    } catch (Exception e) {
      log.debug("Templates catalog unavailable for Problems scan: {}", e.getMessage());
      return;
    }
    if (templates == null) {
      return;
    }
    for (IPSAssemblyTemplate t : templates) {
      try {
        validateOneTemplate(t, out);
      } catch (Exception e) {
        log.debug("Template validation skipped for one entry: {}", e.getMessage());
      }
    }
  }

  private static void validateOneTemplate(IPSAssemblyTemplate t, List<DesignProblem> out) {
    if (t == null) {
      return;
    }
    List<PSTemplateBinding> bindings = safeBindings(t);
    out.addAll(
        DesignProblemsScanner.validateTemplate(
            t.getName(),
            t.getLabel(),
            t.getAssembler(),
            bindingVariables(bindings),
            bindingExpressions(bindings),
            templateSlotNames(t)));
  }

  /** Single best-effort {@code getBindings()} pass shared by variable + expression extraction. */
  private static List<PSTemplateBinding> safeBindings(IPSAssemblyTemplate t) {
    try {
      List<PSTemplateBinding> bindings = t.getBindings();
      return bindings != null ? bindings : List.of();
    } catch (Exception e) {
      log.debug("Template bindings unavailable for {}: {}", t.getName(), e.getMessage());
      return List.of();
    }
  }

  private static List<String> bindingVariables(List<PSTemplateBinding> bindings) {
    List<String> vars = new ArrayList<>();
    for (PSTemplateBinding b : bindings) {
      vars.add(b == null ? null : b.getVariable());
    }
    return vars;
  }

  private static List<String> bindingExpressions(List<PSTemplateBinding> bindings) {
    List<String> exprs = new ArrayList<>();
    for (PSTemplateBinding b : bindings) {
      exprs.add(b == null ? null : b.getExpression());
    }
    return exprs;
  }

  private static List<String> templateSlotNames(IPSAssemblyTemplate t) {
    List<String> slotNames = new ArrayList<>();
    try {
      if (t.getSlots() != null) {
        for (IPSTemplateSlot s : t.getSlots()) {
          slotNames.add(s == null ? null : s.getName());
        }
      }
    } catch (Exception e) {
      log.debug("Template slots unavailable for {}: {}", t.getName(), e.getMessage());
    }
    return slotNames;
  }

  private void scanSlots(List<DesignProblem> out) {
    try {
      IPSAssemblyService asm = PSAssemblyServiceLocator.getAssemblyService();
      if (asm == null) {
        return;
      }
      List<IPSTemplateSlot> slots = asm.findSlotsByName(null);
      if (slots == null) {
        return;
      }
      for (IPSTemplateSlot s : slots) {
        try {
          if (s == null) {
            continue;
          }
          out.addAll(DesignProblemsScanner.validateSlot(s.getName(), s.getLabel(), s.getFinderName()));
        } catch (Exception e) {
          log.debug("Slot validation skipped for one entry: {}", e.getMessage());
        }
      }
    } catch (Exception e) {
      log.debug("Slots catalog unavailable for Problems scan: {}", e.getMessage());
    }
  }

  private void scanContentTypes(List<DesignProblem> out) {
    try {
      var design = PSContentWsLocator.getContentDesignWebservice();
      if (design == null) {
        return;
      }
      List<IPSCatalogSummary> types = design.findContentTypes(null);
      if (types == null) {
        return;
      }
      for (IPSCatalogSummary sum : types) {
        try {
          if (sum == null) {
            continue;
          }
          out.addAll(DesignProblemsScanner.validateContentType(sum.getName(), sum.getLabel()));
        } catch (Exception e) {
          log.debug("Content-type validation skipped for one entry: {}", e.getMessage());
        }
      }
    } catch (Exception e) {
      log.debug("Content-types catalog unavailable for Problems scan: {}", e.getMessage());
    }
  }

  private void scanWorkflows(List<DesignProblem> out) {
    try {
      IPSWorkflowService workflows = PSWorkflowServiceLocator.getWorkflowService();
      if (workflows == null) {
        return;
      }
      List<PSWorkflow> list = workflows.findWorkflowsByName(null);
      if (list == null) {
        return;
      }
      for (PSWorkflow wf : list) {
        try {
          if (wf == null) {
            continue;
          }
          int states = wf.getStates() == null ? 0 : wf.getStates().size();
          out.addAll(DesignProblemsScanner.validateWorkflow(wf.getName(), states));
        } catch (Exception e) {
          log.debug("Workflow validation skipped for one entry: {}", e.getMessage());
        }
      }
    } catch (Exception e) {
      log.debug("Workflows catalog unavailable for Problems scan: {}", e.getMessage());
    }
  }

  private void scanExtensions(List<DesignProblem> out) {
    try {
      IPSExtensionService svc = extensionService;
      if (svc == null) {
        return;
      }
      var it = svc.getExtensionNames(null, null, null, null);
      if (it == null) {
        return;
      }
      while (it.hasNext()) {
        try {
          var ref = it.next();
          if (ref == null) {
            continue;
          }
          out.addAll(DesignProblemsScanner.validateExtension(ref.getFQN(), ref.getHandlerName()));
        } catch (Exception e) {
          log.debug("Extension validation skipped for one entry: {}", e.getMessage());
        }
      }
    } catch (Exception e) {
      log.debug("Extensions catalog unavailable for Problems scan: {}", e.getMessage());
    }
  }

  private void scanActionMenus(List<DesignProblem> out) {
    try {
      var design = PSUiWsLocator.getUiDesignWebservice();
      if (design == null) {
        return;
      }
      List<IPSCatalogSummary> menus = design.findActions(null, null, null);
      if (menus == null) {
        return;
      }
      for (IPSCatalogSummary sum : menus) {
        try {
          if (sum == null) {
            continue;
          }
          out.addAll(DesignProblemsScanner.validateActionMenu(sum.getName(), sum.getLabel()));
        } catch (Exception e) {
          log.debug("Action-menu validation skipped for one entry: {}", e.getMessage());
        }
      }
    } catch (Exception e) {
      log.debug("Action-menus catalog unavailable for Problems scan: {}", e.getMessage());
    }
  }

  private void scanPipelines(List<DesignProblem> out) {
    try {
      com.percussion.security.PSSecurityToken tok = currentPipelineToken();
      PSApplicationSummary[] apps =
          PSServerXmlObjectStore.getInstance().getApplicationSummaryObjects(tok, false);
      if (apps == null) {
        return;
      }
      for (PSApplicationSummary app : apps) {
        try {
          if (app == null) {
            continue;
          }
          out.addAll(
              DesignProblemsScanner.validatePipeline(
                  app.getName(), datasetCountFor(app.getName(), tok)));
        } catch (Exception e) {
          log.debug("Pipeline validation skipped for one entry: {}", e.getMessage());
        }
      }
    } catch (Exception e) {
      log.debug("Pipelines catalog unavailable for Problems scan: {}", e.getMessage());
    }
  }

  /**
   * Real dataset count for a pipeline application, loaded best-effort from the
   * full application object. Returns {@code -1} when the catalog detail is
   * unavailable (unknown — {@code NO_DATASETS} is skipped, not assumed).
   */
  private int datasetCountFor(
      String appName, com.percussion.security.PSSecurityToken tok) {
    try {
      com.percussion.design.objectstore.PSApplication app =
          PSServerXmlObjectStore.getInstance().getApplicationObject(appName, tok);
      if (app == null || app.getDataSets() == null) {
        return -1;
      }
      return app.getDataSets().size();
    } catch (Exception e) {
      log.debug("Pipeline datasets unavailable for {}: {}", appName, e.getMessage());
      return -1;
    }
  }

  private static com.percussion.security.PSSecurityToken currentPipelineToken() {
    try {
      com.percussion.server.PSRequest req =
          com.percussion.servlets.PSSecurityFilter.getCurrentRequest();
      return req == null ? null : req.getSecurityToken();
    } catch (Exception e) {
      return null;
    }
  }

  static String normalizeFixture(String fixture) {
    if (fixture == null) {
      return null;
    }
    String trimmed = fixture.trim();
    return trimmed.isEmpty() ? null : trimmed.toLowerCase(Locale.ROOT);
  }

  static boolean isSafeFixture(String fixture) {
    return fixture != null && SAFE_FIXTURE.matcher(fixture).matches();
  }

  static boolean isNavigateSection(String section) {
    return section != null && NAVIGATE_SECTIONS.contains(section);
  }

  /** Legacy/alternate spellings accepted for the domain filter. */
  static boolean isKnownDomainAlias(String domain) {
    return "contenttypes".equals(domain)
        || "contenttype".equals(domain)
        || "actionmenus".equals(domain)
        || "actionmenu".equals(domain)
        || "action-menus".equals(domain);
  }

  static String mapDomainAlias(String domain) {
    if (domain == null) {
      return null;
    }
    if ("contenttypes".equals(domain) || "contenttype".equals(domain)) {
      return "content-types";
    }
    if ("actionmenus".equals(domain) || "actionmenu".equals(domain)) {
      return "action-menus";
    }
    return domain;
  }

  private void requireAdmin() {
    boolean allowed;
    try {
      allowed = adminChecker.getAsBoolean();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.error("Admin check failed unexpectedly", e);
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
    if (!allowed) {
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    }
  }

  boolean isCurrentUserAdmin() {
    if (userService == null) {
      return false;
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      if (current == null || StringUtils.isBlank(current.getName())) {
        return false;
      }
      return userService.isAdminUser(current.getName());
    } catch (PSDataServiceException e) {
      log.debug("Unable to resolve current user for Admin check: {}", e.getMessage());
      return false;
    }
  }
}
