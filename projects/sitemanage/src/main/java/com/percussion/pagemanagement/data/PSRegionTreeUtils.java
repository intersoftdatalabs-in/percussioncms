// REFACTORED: CP-JAVA11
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
package com.percussion.pagemanagement.data;

import static com.percussion.pagemanagement.data.PSRegionTreeUtils.getWidgetRegions;
import static org.apache.commons.lang3.Validate.*;
import static org.springframework.util.CollectionUtils.isEmpty;

import java.io.StringWriter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.Stack;
import java.util.regex.Pattern;
import net.htmlparser.jericho.Attribute;
import net.htmlparser.jericho.Source;
import net.htmlparser.jericho.StartTag;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.text.StringEscapeUtils;

/**
 * Utilities for {@link PSRegionNode} trees.
 *
 * @author adamgent
 */
public class PSRegionTreeUtils {

  /**
   * Allowlist for a submitted CSS class token. Submitted {@code cssClass} values are written into
   * region start tags that end up in template source evaluated by Velocity, so a token must never
   * be able to act as a Velocity directive ({@code #set(...)}), reference ({@code $foo}), or break
   * out of the {@code class} attribute. Tokens using only letters, digits, {@code -} and {@code _}
   * — the characters used by every legitimate class in the existing tests and fixtures (e.g.
   * {@code perc-region}, {@code hspan_8}, {@code landing}) — cannot do any of those things; every
   * other token is dropped.
   */
  private static final Pattern SAFE_CSS_CLASS_TOKEN = Pattern.compile("[A-Za-z0-9_-]+");

  private static boolean isSafeCssClassToken(String token) {
    return token != null && SAFE_CSS_CLASS_TOKEN.matcher(token).matches();
  }

  /**
   * Will visit the nodes defined by the order of the iterator.
   *
   * @param it order of the nodes, never {@code null}.
   * @param visitor never {@code null}.
   */
  public static void visitNodes(Iterator<PSRegionNode> it, IPSRegionNodeVisitor visitor) {
    notNull(it);
    notNull(visitor);
    while (it.hasNext()) {
      var node = it.next();
      node.accept(visitor);
    }
  }

  /**
   * Will visit the region nodes in natural order of the {@link PSRegionNode} tree. The order is
   * preorder, depth first search traversal. See: <a
   * href="http://en.wikipedia.org/wiki/Tree_traversal">Tree traversal</a>
   *
   * @param rootNode the root node
   * @param visitor the visitor
   */
  public static void visitNodes(PSRegionNode rootNode, IPSRegionNodeTreeVisitor visitor) {
    notNull(rootNode);
    notNull(visitor);
    var it = new PSRegionNodeWrapperIterator(rootNode);
    while (it.hasNext()) {
      var nw = it.next();
      if (nw.type == PSRegionNodeWrapper.Type.START) {
        nw.node.accept(visitor.getStartRegionNodeVisitor());
      } else if (nw.type == PSRegionNodeWrapper.Type.END) {
        nw.node.accept(visitor.getEndRegionNodeVisitor());
      } else {
        isTrue(false);
      }
    }
  }

  public static Map<String, PSRegion> regionMap(PSRegionNode rootNode) {
    var regions = iterateRegions(rootNode);
    var map = new HashMap<String, PSRegion>();
    while (regions.hasNext()) {
      var r = regions.next();
      map.put(r.getRegionId(), r);
    }
    return map;
  }

  public static Iterator<PSRegion> iterateRegions(PSRegionNode rootNode) {
    var it = new PSRegionNodeWrapperIterator(rootNode);
    var regions = new ArrayList<PSRegion>();
    while (it.hasNext()) {
      var nw = it.next();
      if (nw.node instanceof PSRegion && nw.type == PSRegionNodeWrapper.Type.START) {
        regions.add((PSRegion) nw.node);
      }
    }
    return regions.iterator();
  }

  public static List<? extends PSRegionNode> getChildren(PSRegionNode node) {
    if (node instanceof PSAbstractRegion) {
      var r = (PSAbstractRegion) node;
      if (r.getChildren() != null && !r.getChildren().isEmpty()) {
        return r.getChildren();
      }
    }
    return new ArrayList<>();
  }

  @SuppressWarnings("unchecked")
  public static <T extends PSAbstractRegion> List<T> getChildRegions(PSRegionNode node) {
    var regions = new ArrayList<T>();
    var children = getChildren(node);
    for (var child : children) {
      if (child instanceof PSAbstractRegion) {
        regions.add((T) child);
      }
    }
    return regions;
  }

  public static boolean isLeaf(PSRegionNode node) {
    if (node instanceof PSAbstractRegion) {
      var nodes = ((PSAbstractRegion) node).getChildren();
      if (nodes != null && !nodes.isEmpty()) {
        return false;
      }
    }
    return true;
  }

  protected static class PSRegionNodeWrapper {
    protected enum Type {
      START,
      END
    }

    protected PSRegionNode node;
    protected Type type;

    public PSRegionNodeWrapper(PSRegionNode node, Type type) {
      super();
      this.node = node;
      this.type = type;
    }
  }

  /**
   * Converts a region Abstract Syntax Tree back into template code.
   *
   * @param rootNode never {@code null}.
   * @return never {@code null}.
   */
  public static String treeToString(PSAbstractRegion rootNode) {
    return treeToString(rootNode, Collections.emptyMap());
  }

  /**
   * Converts a region AST back into template code, applying additive CSS-class overrides (#9522)
   * to matching region start tags without mutating the tree.
   *
   * @param rootNode never {@code null}.
   * @param regionCssClassOverrides region id → space-delimited CSS class tokens to merge into that
   *     region's start-tag {@code class} attribute; blank/absent entries leave the region
   *     byte-identical, and tokens that are not plain class names are dropped. May be {@code
   *     null}.
   * @return never {@code null}.
   */
  public static String treeToString(
      PSAbstractRegion rootNode, Map<String, String> regionCssClassOverrides) {
    var sw = new StringWriter();
    var tw = new PSRegionTreeWriter(sw, regionCssClassOverrides);
    tw.write(rootNode);
    return sw.toString();
  }

  /**
   * Merges CSS class tokens into the opening-tag {@code class} attribute of a region start tag
   * (#9522). Existing classes are preserved; override tokens are appended once (deduplicated),
   * HTML-escaped for attribute safety, and never injected into a non-region inner docker tag.
   * Submitted tokens that are not plain CSS class names (letters, digits, {@code -}, {@code _}
   * only) are dropped, so a submitted value can never inject Velocity syntax into the template
   * source this output feeds. Returns the original string unchanged when no tokens are added.
   *
   * @param startTag the region start tag, may be {@code null}/blank.
   * @param regionId the region id used to select the region's own opening tag, may be {@code
   *     null}.
   * @param cssClass the override class string, may be {@code null}/blank.
   * @return the rewritten start tag or the original string.
   */
  public static String applyRegionCssClassOverride(
      String startTag, String regionId, String cssClass) {
    if (StringUtils.isBlank(startTag) || StringUtils.isBlank(cssClass)) {
      return startTag;
    }
    StartTag target = findRegionStartTag(new Source(startTag), regionId);
    if (target == null) {
      return startTag;
    }
    Attribute classAttr = target.getAttributes().get("class");
    List<String> additions =
        newClassTokens(
            cssClass, classAttr != null && classAttr.hasValue() ? classAttr.getValue() : null);
    if (additions.isEmpty()) {
      return startTag;
    }
    String escapedAdditions = formatEscapedClassTokens(additions);
    return classAttr == null
        ? insertClassAttribute(startTag, target, escapedAdditions)
        : replaceClassAttribute(startTag, classAttr, escapedAdditions);
  }

  private static StartTag findRegionStartTag(Source source, String regionId) {
    if (regionId != null) {
      for (StartTag tag : source.getAllStartTags()) {
        if (regionId.equals(tag.getAttributeValue("id"))) {
          return tag;
        }
      }
    }
    return source.getFirstStartTag();
  }

  private static List<String> newClassTokens(String cssClass, String existingClassValue) {
    Set<String> existingTokens = new LinkedHashSet<>();
    if (StringUtils.isNotBlank(existingClassValue)) {
      Collections.addAll(existingTokens, existingClassValue.trim().split("\\s+"));
    }
    List<String> additions = new ArrayList<>();
    for (String token : cssClass.trim().split("\\s+")) {
      // Drop unsafe tokens here, at the layer every caller funnels through, so submitted values
      // never reach template (Velocity-evaluated) source — see SAFE_CSS_CLASS_TOKEN.
      if (isSafeCssClassToken(token) && existingTokens.add(token)) {
        additions.add(token);
      }
    }
    return additions;
  }

  private static String formatEscapedClassTokens(List<String> tokens) {
    var escaped = new StringBuilder();
    for (String token : tokens) {
      // Defense in depth: never format a token that could not have passed newClassTokens.
      if (!isSafeCssClassToken(token)) {
        continue;
      }
      if (escaped.length() > 0) {
        escaped.append(' ');
      }
      escaped.append(escapeClassValue(token));
    }
    return escaped.toString();
  }

  private static String escapeClassValue(String value) {
    return StringEscapeUtils.escapeHtml4(value).replace("'", "&#39;");
  }

  private static String replaceClassAttribute(
      String startTag, Attribute classAttr, String escapedAdditions) {
    if (!classAttr.hasValue()) {
      return startTag.substring(0, classAttr.getBegin())
          + "class=\""
          + escapedAdditions
          + "\""
          + startTag.substring(classAttr.getEnd());
    }
    var valueSegment = classAttr.getValueSegment();
    boolean quoted =
        valueSegment.getBegin() > classAttr.getBegin()
            && (startTag.charAt(valueSegment.getBegin() - 1) == '"'
                || startTag.charAt(valueSegment.getBegin() - 1) == '\'');
    if (!quoted) {
      String existing = escapeClassValue(StringUtils.defaultString(classAttr.getValue())).trim();
      String merged = existing.isEmpty() ? escapedAdditions : existing + " " + escapedAdditions;
      return startTag.substring(0, classAttr.getBegin())
          + "class=\""
          + merged
          + "\""
          + startTag.substring(classAttr.getEnd());
    }
    String rawValue = valueSegment.toString();
    boolean needsSeparator =
        !rawValue.isEmpty() && !Character.isWhitespace(rawValue.charAt(rawValue.length() - 1));
    return startTag.substring(0, valueSegment.getBegin())
        + rawValue
        + (needsSeparator ? " " : "")
        + escapedAdditions
        + startTag.substring(valueSegment.getEnd());
  }

  private static String insertClassAttribute(
      String startTag, StartTag target, String escapedAdditions) {
    int close = target.getEnd();
    if (close <= 0 || close > startTag.length() || startTag.charAt(close - 1) != '>') {
      return startTag;
    }
    int insertAt = close - 1;
    if (insertAt > target.getBegin() && startTag.charAt(insertAt - 1) == '/') {
      insertAt--;
    }
    return startTag.substring(0, insertAt)
        + " class=\""
        + escapedAdditions
        + "\""
        + startTag.substring(insertAt);
  }

  /**
   * Retrieves a {@link Set} containing the leaf regions of the template. A leaf region is a region
   * that does not contain other regions.
   *
   * @param regionTree {@link PSRegionTree} object, cannot be {@code null}.
   * @return {@link Set}&lt;{@link PSRegion}&gt; never {@code null}.
   */
  public static Set<PSRegion> getWidgetRegions(PSRegionTree regionTree) {
    notNull(regionTree);

    if (regionTree.getRootRegion() == null) {
      return new HashSet<>();
    }

    var leafRegions = new HashSet<PSRegion>();
    var nodes = getChildRegions(regionTree.getRootRegion());
    for (var region : nodes) {
      getWidgetRegionsFromChilds(leafRegions, region);
    }
    return leafRegions;
  }

  /**
   * Recursively iterates over the nodes and gets the leaf regions.
   *
   * @param leafRegions {@link Set}<{@link PSRegion}> to save the leaf nodes. Must not be {@code
   *     null}.
   * @param node {@link PSRegion} representing the current node.
   */
  private static void getWidgetRegionsFromChilds(Set<PSRegion> leafRegions, PSAbstractRegion node) {
    if (!(node instanceof PSRegion region)) {
      return; // Only process PSRegion instances
    }
    if (isWidgetRegion(region)) {
      leafRegions.add(region);
      return;
    }
    var nodes = getChildRegions(region);
    for (var child : nodes) {
      getWidgetRegionsFromChilds(leafRegions, child);
    }
  }

  /**
   * Gets the leaf regions of the template and returns those that don't have widgets in them.
   *
   * @param regionTree the region tree
   * @return {@link Set}&lt;{@link PSRegion}&gt; never {@code null}.
   */
  public static Set<PSRegion> getEmptyWidgetRegions(PSRegionTree regionTree) {
    notNull(regionTree);

    var emptyLeafs = new HashSet<PSRegion>();
    var leafs = getWidgetRegions(regionTree);
    var notEmptyRegions = regionTree.getRegionWidgetsMap().keySet();

    for (var region : leafs) {
      if (!notEmptyRegions.contains(region.getRegionId())) {
        emptyLeafs.add(region);
      }
    }
    return emptyLeafs;
  }

  /**
   * A {@link PSRegion} is a leaf if:
   *
   * <ul>
   *   <li>its children collection is empty
   *   <li>its children collection is not empty, but the children are instances of {@link
   *       PSRegionCode}
   * </ul>
   *
   * @param region {@link PSRegion} object, must not be {@code null}
   * @return {@code true} if the region is a leaf, {@code false} otherwise.
   */
  private static boolean isWidgetRegion(PSRegion region) {
    if (isEmpty(region.getChildren())) {
      return true;
    }
    if (region.getChildren().size() == 1 && region.getChildren().get(0) instanceof PSRegionCode) {
      return true;
    }
    return false;
  }

  protected static class PSRegionNodeWrapperIterator implements Iterator<PSRegionNodeWrapper> {
    private final Stack<PSRegionNodeWrapper> nodeStack = new Stack<>();

    public PSRegionNodeWrapperIterator(PSRegionNode rootNode) {
      super();
      nodeStack.push(new PSRegionNodeWrapper(rootNode, PSRegionNodeWrapper.Type.START));
    }

    @Override
    public boolean hasNext() {
      return !nodeStack.isEmpty();
    }

    @Override
    public PSRegionNodeWrapper next() {
      var nodeWrapper = nodeStack.pop();
      var node = nodeWrapper.node;
      if (nodeWrapper.type == PSRegionNodeWrapper.Type.START) {
        nodeStack.push(new PSRegionNodeWrapper(nodeWrapper.node, PSRegionNodeWrapper.Type.END));
        if (node instanceof PSAbstractRegion) {
          var r = (PSAbstractRegion) node;
          if (r.getChildren() != null && !r.getChildren().isEmpty()) {
            var children = new ArrayList<>(r.getChildren());
            Collections.reverse(children);
            for (var child : children) {
              nodeStack.push(new PSRegionNodeWrapper(child, PSRegionNodeWrapper.Type.START));
            }
          }
        }
      }
      return nodeWrapper;
    }

    @Override
    public void remove() {
      throw new UnsupportedOperationException("remove is not yet supported");
    }
  }
}
