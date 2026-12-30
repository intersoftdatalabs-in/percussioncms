/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
package com.percussion.pagemanagement.assembler;

import static org.apache.commons.lang3.StringUtils.isBlank;
import static org.apache.commons.lang3.Validate.notEmpty;
import static org.apache.commons.lang3.Validate.notNull;

import com.percussion.pagemanagement.assembler.PSAbstractAssemblyContext.EditType;
import com.percussion.pagemanagement.assembler.PSAbstractAssemblyContext.RootRenderType;
import com.percussion.pagemanagement.assembler.PSRegionResult.PSRegionResultType;
import com.percussion.pagemanagement.assembler.impl.PSAssemblyItemBridge.TemplateAndPage;
import com.percussion.pagemanagement.assembler.impl.PSProxyAssemblyTemplate;
import com.percussion.pagemanagement.assembler.impl.PSSerialRegionsAssembler;
import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.data.PSAbstractRegion;
import com.percussion.pagemanagement.data.PSRegionTreeUtils;
import com.percussion.pagemanagement.data.PSWidgetDefinition;
import com.percussion.pagemanagement.data.PSWidgetItem;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.assembly.IPSAssemblyItem;
import com.percussion.services.assembly.IPSAssemblyResult;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.assembly.data.PSTemplateBinding;
import com.percussion.services.filter.PSFilterException;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.IPSHtmlParameters;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.webservices.PSWebserviceUtils;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.apache.commons.io.IOUtils;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.util.StopWatch;

/**
 * Creates the context to be bound to velocity for page or template assembly.
 *
 * @author adamgent
 */
@PSSiteManageBean
public class PSPageAssemblyContextFactory {
  /**
   * The value of this assembly item parameter controls the {@link
   * PSAbstractAssemblyContext#isEditMode()} property. If the assembly item has this property
   * (accessed via {@link IPSAssemblyItem#getParameterValue(String, String)} with a value of "true",
   * then the flag is set on the widget context, otherwise it is not.
   */
  public static final String ASSEMBLY_PARAM_EDITMODE = "EditMode";

  /**
   * The value of this assembly item parameter controls the {@link
   * PSAbstractAssemblyContext#getEditType()} property. If the assembly item has this property
   * (accessed via {@link IPSAssemblyItem#getParameterValue(String, String)} with a value of "true",
   * then the flag is set on the widget context, otherwise it is not.
   */
  public static final String ASSEMBLY_PARAM_EDITTYPE = "EditType";

  public static final String ASSEMBLY_PARAM_SCRIPTSOFF = "ScriptsOff";

  private final IPSTemplateDao templateDao;

  private final IPSWidgetService widgetService;

  private final IPSAssemblyService assemblyService;

  private final IPSRenderLinkContextFactory renderLinkContextFactory;

  private IPSRegionsAssembler widgetRegionsAssembler = new PSSerialRegionsAssembler();
  private IPSRegionsAssembler overridedRegionsAssembler = new PSSerialRegionsAssembler();

  private final IPSRegionAssembler widgetRegionAssembler = new PSWidgetRegionAssembler();

  private final IPSRegionAssembler overridedRegionAssembler = new PSOverridedRegionAssembler();

  /** Logger */
  private static final Logger log = LogManager.getLogger(PSPageAssemblyContextFactory.class);

  @Autowired
  public PSPageAssemblyContextFactory(
      IPSAssemblyService assemblyService,
      IPSTemplateDao templateDao,
      IPSWidgetService widgetService,
      IPSRenderLinkContextFactory renderLinkContextFactory) {
    super();
    this.assemblyService = assemblyService;
    this.templateDao = templateDao;
    this.widgetService = widgetService;
    this.renderLinkContextFactory = renderLinkContextFactory;
  }

  /**
   * The velocity context has the page context bound to it:
   *
   * <p><code>$perc</code>
   *
   * <p>The Region results are bound:
   *
   * <p><code>$perc.regions['region_name']</code> = list of strings : rendering of sub regions or
   * widgets.
   *
   * <p>The list of strings allows templates to loop through regions or widgets with out knowing if
   * they are a sub region or a widget
   *
   * <pre>
   * &lt;div id="MyRegion" class="perc_region"&gt;
   * #foreach( $sub in $perc.regions.get('MyRegion')
   * &lt;span&gt;
   * $sub
   * &lt;/span&gt;
   * #end
   * &lt;/div&gt;
   * </pre>
   *
   * <p>Its up to the template designer to put the correct html for regions. It should be noted that
   * a template designer can only control the immediate looping of template region contents and not
   * user defined page regions.
   *
   * @param assemblyItem never <code>null</code>.
   * @param templateAndPage never <code>null</code>.
   * @param isHtml <code>true</code> if the rendered result is in HTML; otherwise the rendered
   *     result is in XML.
   * @return the context to be bound for assembling the page.
   * @throws PSFilterException
   */
  public PSPageAssemblyContext createContext(
      IPSAssemblyItem assemblyItem, TemplateAndPage templateAndPage, boolean isHtml)
      throws PSFilterException, PSDataServiceException {

    final var sw = new StopWatch("#createContext");
    /*
     * Immediately clone the assembly item for thread safety while
     * we are still single threaded.
     */
    final var clonedAssemblyItem = (IPSAssemblyItem) assemblyItem.clone();

    final var page = templateAndPage.getPage();
    final var template = templateAndPage.getTemplate();

    notNull(clonedAssemblyItem, "assemblyItem");
    notNull(page, "page");
    notNull(template, "template");

    /*
     * TODO: This should go in the assembly item bridge.
     */
    if (clonedAssemblyItem.getUserName() == null && PSWebserviceUtils.getUserName() != null) {
      clonedAssemblyItem.setUserName(PSWebserviceUtils.getUserName());
    }

    sw.start("mergeTree");
    /*
     * First we create our top level assembly context.
     */
    final var context = new PSPageAssemblyContext();

    context.setPage(page);
    context.setTemplate(template);
    context.setEditMode(
        assemblyItem.getParameterValue(ASSEMBLY_PARAM_EDITMODE, "false").equals("true"));
    context.setScriptsOff(
        assemblyItem.getParameterValue(ASSEMBLY_PARAM_SCRIPTSOFF, "false").equals("true"));
    final var linkContext = renderLinkContextFactory.create(clonedAssemblyItem, page);
    context.setLinkContext(linkContext);
    context.setPreviewMode(assemblyItem.getDeliveryContext() == 0);
    if (templateAndPage.getItemType() == TemplateAndPage.ItemType.PAGE)
      context.setRootRenderType(RootRenderType.PAGE);
    else if (templateAndPage.getItemType() == TemplateAndPage.ItemType.TEMPLATE)
      context.setRootRenderType(RootRenderType.TEMPLATE);
    else {
      log.warn(
          "Encountered unexpected item type: {} when assembling page template {}",
          templateAndPage.getItemType(),
          template.getSourceTemplateName());
    }
    final var editType =
        assemblyItem.getParameterValue(ASSEMBLY_PARAM_EDITTYPE, EditType.PAGE.name());
    if (editType.equals(EditType.TEMPLATE.name())) {
      context.setEditType(EditType.TEMPLATE);
    } else {
      context.setEditType(EditType.PAGE);
    }

    /*
     * Now we merge the page region branches into the templates regions
     * tree.
     */

    final var templateRegionTree = template.getRegionTree();

    final var pageRegionBranches = page.getRegionBranches();
    final var tree = new PSMergedRegionTree(widgetService, templateRegionTree, pageRegionBranches);
    final var cssClassOverrides = pageRegionCssClassOverrides(tree);

    final Map<String, List<PSRegionResult>> regions = new ConcurrentHashMap<>();
    context.setRegions(regions);

    /*
     * We now load all the widget instances for the Merged Regions.
     */
    final var widgetRegions = tree.getWidgetRegions();

    sw.stop();
    sw.start("assembleWidgetRegions");

    /*
     * We save the results of those regions to be bound to the pages
     * velocity context.
     */
    try {
      getWidgetRegionsAssembler()
          .assembleRegions(widgetRegionAssembler, clonedAssemblyItem, context, widgetRegions);
    } catch (PSAssemblyException e) {
      log.error(
          "Unexpected error assembling widget regions. Url: {} Error: {}",
          clonedAssemblyItem.getAssemblyUrl(),
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));

    } finally {
      sw.stop();
    }

    /*
     * Assemble page region overrides that contain regions.
     * We do it after we assemble widgets because the page
     * regions might contain widgets.
     */
    sw.start("assembleRegionOverrides");
    final var pageRegions = tree.getOverriddenRegions();

    /*
     * We should be able to use "widgetRegionAssembler" to render the page regions as well as template regions
     */
    if (isHtml) {
      try {
        getOverridedRegionsAssembler()
            .assembleRegions(overridedRegionAssembler, clonedAssemblyItem, context, pageRegions);
      } catch (PSAssemblyException e) {
        log.error(
            "Unexpected error assembling overridden html regions. Url: {} Error: {}",
            clonedAssemblyItem.getAssemblyUrl(),
            PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      }
    } else {
      try {
        getOverridedRegionsAssembler()
            .assembleRegions(widgetRegionAssembler, clonedAssemblyItem, context, pageRegions);
      } catch (PSAssemblyException e) {
        log.error(
            "Unexpected error assembling overriden non html regions. Url: {} Error: {}",
            clonedAssemblyItem.getAssemblyUrl(),
            PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      }
    }

    sw.stop();

    /*
     * Set our custom template to the assembly item.
     */
    sw.start("regionToTree");
    final var html =
        PSRegionTreeUtils.treeToString(templateRegionTree.getRootRegion(), cssClassOverrides);

    final var at = getAssemblyTemplate(template.getSourceTemplateName(), html);
    /*
     * Set our template back to the original assembly item.
     */
    assemblyItem.setTemplate(at);

    /*
     * Run velocity assembler with our bindings (super.assembleSingle).
     */
    sw.stop();

    log.debug(sw.prettyPrint());
    return context;
  }

  /**
   * Page-level region CSS-class overrides (#9522): page-branch {@code cssClass} tokens for
   * regions the merged tree assigns to the page (unlocked regions only). Template-owned/locked
   * regions are excluded so their start tag — and assembled markup — stays byte-identical.
   */
  static Map<String, String> pageRegionCssClassOverrides(PSAbstractMergedRegionTree tree) {
    if (tree == null || tree.getMergedRegionMap() == null) {
      return Collections.emptyMap();
    }
    Map<String, String> overrides = new LinkedHashMap<>();
    for (PSMergedRegion merged : tree.getMergedRegionMap().values()) {
      if (merged == null
          || merged.getOwner() != PSMergedRegion.PSMergedRegionOwner.PAGE) {
        continue;
      }
      PSAbstractRegion region = merged.getOriginalRegion();
      if (region == null
          || StringUtils.isBlank(region.getRegionId())
          || StringUtils.isBlank(region.getCssClass())) {
        continue;
      }
      overrides.put(region.getRegionId(), region.getCssClass().trim());
    }
    return overrides;
  }

  private static Map<String, String> pageRegionCssClassOverrides(PSMergedRegion merged) {
    if (merged == null
        || merged.getOwner() != PSMergedRegion.PSMergedRegionOwner.PAGE
        || merged.getOriginalRegion() == null) {
      return Collections.emptyMap();
    }
    Map<String, String> overrides = new LinkedHashMap<>();
    collectRegionCssClassOverrides(merged.getOriginalRegion(), overrides);
    return overrides.isEmpty() ? Collections.emptyMap() : overrides;
  }

  private static void collectRegionCssClassOverrides(
      PSAbstractRegion region, Map<String, String> overrides) {
    if (region == null) {
      return;
    }
    if (StringUtils.isNotBlank(region.getRegionId())
        && StringUtils.isNotBlank(region.getCssClass())) {
      overrides.put(region.getRegionId(), region.getCssClass().trim());
    }
    if (region.getChildren() == null) {
      return;
    }
    for (var child : region.getChildren()) {
      if (child instanceof PSAbstractRegion childRegion) {
        collectRegionCssClassOverrides(childRegion, overrides);
      }
    }
  }

  protected class PSOverridedRegionAssembler implements IPSRegionAssembler {

    @Override
    public List<PSRegionResult> assembleRegion(
        IPSAssemblyItem assemblyItem, PSPageAssemblyContext context, PSMergedRegion mr)
        throws IPSTemplateService.PSTemplateException, PSAssemblyException {
      return assembleRegionOverride(assemblyItem, context, mr);
    }
  }

  protected class PSWidgetRegionAssembler implements IPSRegionAssembler {

    @Override
    public List<PSRegionResult> assembleRegion(
        IPSAssemblyItem assemblyItem, PSPageAssemblyContext context, PSMergedRegion mr)
        throws IPSTemplateService.PSTemplateException {
      return assembleWidgetRegion(assemblyItem, context, mr);
    }
  }

  /**
   * Assemblys a page region override.
   *
   * @param assemblyItem never <code>null</code>.
   * @param context context must already be setup, never <code>null</code>.
   * @param mr never <code>null</code>.
   * @return never <code>null</code>.
   */
  @SuppressWarnings("deprecation")
  protected List<PSRegionResult> assembleRegionOverride(
      IPSAssemblyItem assemblyItem, PSPageAssemblyContext context, PSMergedRegion mr)
      throws IPSTemplateService.PSTemplateException, PSAssemblyException {
    notNull(assemblyItem, "assemblyItem");
    notNull(mr, "mr");
    if (log.isDebugEnabled()) {
      log.debug("Assembling Region: {}", mr.getRegionId());
    }

    IPSAssemblyItem clonedItem = (IPSAssemblyItem) assemblyItem.clone();
    String templateCode =
        PSRegionTreeUtils.treeToString(
            mr.getOriginalRegion(), pageRegionCssClassOverrides(mr));
    IPSAssemblyTemplate at =
        getAssemblyTemplate(context.getTemplate().getSourceTemplateName(), templateCode);
    at.setAssembler("Java/global/percussion/assembly/velocityAssembler");
    clonedItem.setTemplate(at);
    clonedItem.getBindings().put("$perc", context);

    try {
      List<IPSAssemblyResult> aItems =
          assemblyService.assemble(Collections.singletonList(clonedItem));
      List<String> rs = assembleResultsToString(aItems);
      notEmpty(rs);
      PSRegionResult result = new PSRegionResult();
      result.setResult(rs.get(0));
      result.setType(PSRegionResultType.SUBREGION);
      return Collections.singletonList(result);
    } catch (Exception e) {
      log.error(
          "Failed to assemble regionId: {} Error: {}",
          mr.getRegionId(),
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      // use general error code since specific constant was removed during refactor
      throw new PSAssemblyException(PSAssemblyException.UNEXPECTED_ASSEMBLY_ERROR, e);
    } finally {
      log.debug("Finished assembling region");
    }
  }

  /**
   * @param assemblyItem never <code>null</code>.
   * @param context never <code>null</code>.
   * @param mr never <code>null</code>.
   * @return never <code>null</code>.
   */
  protected List<PSRegionResult> assembleWidgetRegion(
      IPSAssemblyItem assemblyItem, PSPageAssemblyContext context, PSMergedRegion mr)
      throws IPSTemplateService.PSTemplateException {

    /*
     * Using the merged region tree we then assemble each of the regions.
     */
    /*
     * Right now we only assembly widget regions. More on that later.
     */
    PSWidgetAssemblyContext wac = new PSWidgetAssemblyContext();
    wac.setPage(context.getPage());
    wac.setRegion(mr.getOriginalRegion());
    wac.setTemplate(context.getTemplate());
    wac.setLinkContext(context.getLinkContext());
    wac.setEditMode(context.isEditMode());
    wac.setPreviewMode(context.isPreviewMode());
    wac.setRootRenderType(context.getRootRenderType());

    List<PSRegionResult> regionResults =
        assembleWidgets(assemblyItem, wac, mr.getWidgetInstances());
    mr.setResults(regionResults);

    return regionResults;
  }

  @SuppressWarnings("deprecation")
  protected List<String> assembleResultsToString(List<IPSAssemblyResult> assemblyResults)
      throws PSAssemblyException {
    notNull(assemblyResults, "assemblyResults");
    List<String> results = new ArrayList<>();
    for (IPSAssemblyResult ar : assemblyResults) {
      try {
        String result = IOUtils.toString(ar.getResultStream(), StandardCharsets.UTF_8);
        results.add(result);
      } catch (IOException e) {
        throw new PSAssemblyException(PSAssemblyException.UNEXPECTED_ASSEMBLY_ERROR, e);
      }
    }
    return results;
  }

  protected List<PSRegionResult> assembleWidgets(
      IPSAssemblyItem assemblyItem,
      PSWidgetAssemblyContext widgetContext,
      List<PSWidgetInstance> wis)
      throws IPSTemplateService.PSTemplateException {
    /*
     * The leaf regions are assembled by calling the assembly service
     * #assemble on each of the widgets in the region with their respective
     * template code which comes from the widget definition. This is done
     * by:
     *
     * The widget template code is turned into IPSAssemblyTemplate. We add
     * new bindings to the template from the widget item and we add the
     * widget instance to the bindings: $widget.item $widget.definition
     * $widget.assets
     *
     * The pages IPSAssemblyItem is cloned for the widget to use. We set the
     * template on the assembly item to our new template.
     *
     * We then call assemble(clonedAssemblyItem).
     *
     */
    List<PSRegionResult> regionResults = new ArrayList<>();
    for (PSWidgetInstance wi : wis) {
      PSWidgetAssemblyContext clonedContext = copyWidgetAssemblyContext(widgetContext);
      clonedContext.setWidget(wi);
      IPSAssemblyItem clonedItem = (IPSAssemblyItem) assemblyItem.clone();

      IPSAssemblyTemplate at = getWidgetTemplate(wi);
      clonedItem.setTemplate(at);

      clonedItem.getBindings().put("$perc", clonedContext);
      PSRegionResult regionResult = assemblyWidget(clonedItem, wi);
      regionResults.add(regionResult);
    }

    return regionResults;
  }

  private PSRegionResult assemblyWidget(IPSAssemblyItem assemblyItem, PSWidgetInstance wis) {
    List<IPSAssemblyItem> widgetAssemblyItems = new ArrayList<>();
    widgetAssemblyItems.add(assemblyItem);
    PSRegionResult regionResult = new PSRegionResult();
    regionResult.setType(PSRegionResultType.WIDGET);
    regionResult.setWidget(wis);
    try {
      List<IPSAssemblyResult> results = assemblyService.assemble(widgetAssemblyItems);
      List<String> renderResults = assembleResultsToString(results);
      regionResult.setResult(renderResults.get(0));
    } catch (Exception e) {
      log.error(
          "While running the widget there was a major error: {} ",
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      String publish = assemblyItem.getParameterValue(IPSHtmlParameters.SYS_PUBLISH, null);
      boolean publishFlag = "publish".equals(publish);
      regionResult.setErrorCause(e, publishFlag);
    }
    return regionResult;
  }

  protected PSWidgetAssemblyContext copyWidgetAssemblyContext(PSWidgetAssemblyContext context) {
    return context.clone();
  }

  private IPSAssemblyTemplate getAssemblyTemplate(String templateName, String templateCode)
      throws IPSTemplateService.PSTemplateException {
    notEmpty(templateName, "templateName");
    notEmpty(templateCode, "templateCode");
    if (log.isDebugEnabled()) {
      log.debug(
          "Creating assembly template with templateName:{} and templateCode:{}",
          templateName,
          templateCode);
    }
    IPSAssemblyTemplate baseTpl = getProxyAssemblyTemplate(templateName);
    baseTpl.setTemplate(templateCode);
    return baseTpl;
  }

  /**
   * Gets a widget template for a given widget ID. The returned widget template is an in memory
   * template object, which is based on the "master" template of the widget.
   *
   * @param widgetInstance never <code>null</code>.
   * @return the widget template, never <code>null</code>.
   */
  public IPSAssemblyTemplate getWidgetTemplate(PSWidgetInstance widgetInstance)
      throws IPSTemplateService.PSTemplateException {

    IPSAssemblyTemplate widgetBaseTmpl = getProxyAssemblyTemplate(widgetService.getBaseTemplate());

    return createTemplate(widgetInstance.getItem(), widgetInstance.getDefinition(), widgetBaseTmpl);
  }

  protected IPSAssemblyTemplate getProxyAssemblyTemplate(String name)
      throws IPSTemplateService.PSTemplateException {
    PSAssemblyTemplate template = templateDao.loadBaseTemplateByName(name);
    return new PSProxyAssemblyTemplate(template);
  }

  /**
   * Creates the assembly template by cloning the widgets master template. Sets the bindings on the
   * template.
   *
   * @param widgetItem The instance item of the widget assumed not <code>null</code>.
   * @param widget The instance of the widget definition assumed not <code>null</code>.
   * @param widgetBaseTmpl The widgets base template assumed not <code>null</code>.
   * @return The assembly template, never <code>null</code>.
   */
  private IPSAssemblyTemplate createTemplate(
      PSWidgetItem widgetItem, PSWidgetDefinition widget, IPSAssemblyTemplate widgetBaseTmpl) {
    notNull(widgetItem, "widgetItem");
    notNull(widget, "widget");
    notNull(widgetBaseTmpl, "widgetBaseTmpl");

    if (StringUtils.isBlank(widgetBaseTmpl.getLabel())) {
      widgetBaseTmpl.setLabel(widgetBaseTmpl.getName());
    }
    IPSAssemblyTemplate tmpl = (IPSAssemblyTemplate) widgetBaseTmpl.clone();

    String templateContent = widget.getContent().map(wc -> wc.getValue()).orElse("");

    if (isBlank(templateContent)) {
      log.error("Widget definition does not have template code. WidgetId: {} ", widget.getId());
    }

    String templateCode = widget.getCode().map(wc -> wc.getValue()).orElse(";");

    log.debug("Template Code: {} ", templateCode);

    tmpl.setName(widget.getId());
    tmpl.setBindings(createJexlScriptBindings(templateCode));
    tmpl.setTemplate(templateContent);
    return tmpl;
  }

  /*
   * Total hack
   */
  private List<PSTemplateBinding> createJexlScriptBindings(String script) {
    LinkedHashMap<String, String> map = new LinkedHashMap<>();
    map.put("$_script", createJexlScript(script));
    return createBindings(map, 0);
  }

  /*
   * Total hack
   */
  private String createJexlScript(String script) {
    return "if ( 1 == 1 ) {" + script + "} else { ; }";
  }

  /**
   * Creates template bindings for the specified variable-expression pairs.
   *
   * @param bindings map of binding variables to expressions.
   * @param startingOrder for the bindings. A starting order < 1 will be adjusted to 1.
   * @return list of template binding objects, never <code>null</code>, may be empty. These objects
   *     will not have valid id values and therefore should not be persisted to the database in
   *     their current state.
   */
  private List<PSTemplateBinding> createBindings(
      LinkedHashMap<String, String> bindings, int startingOrder) {
    if (startingOrder < 1) {
      startingOrder = 1;
    }

    List<PSTemplateBinding> tempBindings = new ArrayList<>();

    for (Map.Entry<String, String> entry : bindings.entrySet()) {
      if (StringUtils.isBlank(entry.getKey())) {
        throw new IllegalArgumentException("the key of the bindings map must not be blank.");
      }
      PSTemplateBinding tempBinding = new PSTemplateBinding();
      tempBinding.setExecutionOrder(startingOrder++);
      tempBinding.setExpression(entry.getValue());
      tempBinding.setVariable(entry.getKey());
      tempBindings.add(tempBinding);
    }

    return tempBindings;
  }

  public IPSRegionsAssembler getWidgetRegionsAssembler() {
    return widgetRegionsAssembler;
  }

  @Autowired
  public void setWidgetRegionsAssembler(IPSRegionsAssembler widgetRegionsAssembler) {
    this.widgetRegionsAssembler = widgetRegionsAssembler;
  }

  public IPSRegionsAssembler getOverridedRegionsAssembler() {
    return overridedRegionsAssembler;
  }

  public void setOverridedRegionsAssembler(IPSRegionsAssembler overridedRegionsAssembler) {
    this.overridedRegionsAssembler = overridedRegionsAssembler;
  }
}
