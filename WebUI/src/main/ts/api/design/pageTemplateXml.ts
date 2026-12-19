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

import type {
  LayoutPropertyRow,
  LayoutRegion,
  LayoutRegionAttribute,
  LayoutRegionChild,
  LayoutRegionWidgets,
  LayoutThemeOption,
  LayoutWidgetItem,
  PageTemplateLayout,
} from "./types";

/**
 * XML codec for the internal CM1 page-template REST contract
 * ({@code /services/pagemanagement/template}).
 *
 * <p>Parses the server's {@code <Template>} document into a typed layout and
 * serializes edits back by updating only the editable elements of the
 * original document, preserving every unrelated template field for a
 * lossless save.</p>
 *
 * <p>All DOM construction uses {@code createElement} / {@code textContent};
 * no HTML parsing or innerHTML writes are involved.</p>
 */

export function directChildren(parent: Element, tagName: string): Element[] {
  const out: Element[] = [];
  const nodes = parent.children;
  for (let i = 0; i < nodes.length; i += 1) {
    const el = nodes[i];
    if (el && (el.tagName === tagName || el.localName === tagName)) {
      out.push(el);
    }
  }
  return out;
}

function firstDirectChild(
  parent: Element | null | undefined,
  tagName: string,
): Element | null {
  if (!parent) return null;
  return directChildren(parent, tagName)[0] ?? null;
}

export function directChildText(
  parent: Element | null | undefined,
  tagName: string,
): string {
  const el = firstDirectChild(parent, tagName);
  return el?.textContent ?? "";
}

export function parseXmlDocument(xml: string, errorLabel: string): Document {
  const trimmed = (xml ?? "").trim();
  if (!trimmed) {
    throw new Error(`${errorLabel}: empty XML response`);
  }
  if (typeof DOMParser === "undefined") {
    throw new Error(`${errorLabel}: XML parser is not available`);
  }
  const doc = new DOMParser().parseFromString(trimmed, "application/xml"); // codeql[js/xss-through-dom]
  const parserErrors = doc.getElementsByTagName("parsererror");
  if (
    !doc.documentElement ||
    parserErrors.length > 0 ||
    doc.documentElement.tagName === "parsererror"
  ) {
    throw new Error(`${errorLabel}: invalid XML response`);
  }
  return doc;
}

function parsePropertyRows(parent: Element | null): LayoutPropertyRow[] {
  if (!parent) return [];
  const rows: LayoutPropertyRow[] = [];
  for (const prop of directChildren(parent, "property")) {
    rows.push({
      name: directChildText(prop, "name"),
      valueJson: directChildText(prop, "value"),
    });
  }
  return rows;
}

function parseWidgetItem(el: Element): LayoutWidgetItem {
  return {
    id: directChildText(el, "id"),
    definitionId: directChildText(el, "definitionId"),
    name: directChildText(el, "name"),
    description: directChildText(el, "description"),
    properties: parsePropertyRows(firstDirectChild(el, "properties")),
    cssProperties: parsePropertyRows(firstDirectChild(el, "cssProperties")),
  };
}

function parseRegionWidgets(el: Element): LayoutRegionWidgets {
  const widgetsEl = firstDirectChild(el, "widgetItems");
  const widgets = widgetsEl
    ? directChildren(widgetsEl, "widgetItem").map(parseWidgetItem)
    : [];
  return {
    regionId: directChildText(el, "regionId").trim(),
    widgets,
  };
}

function parseRegionAttributes(el: Element): LayoutRegionAttribute[] {
  const attrsEl = firstDirectChild(el, "attributes");
  if (!attrsEl) return [];
  return directChildren(attrsEl, "attribute").map((attr) => ({
    name: directChildText(attr, "name"),
    value: directChildText(attr, "value"),
  }));
}

function parseRegionChild(child: Element): LayoutRegionChild | null {
  const tag = child.tagName === child.localName ? child.tagName : child.localName;
  if (tag === "region") {
    return { kind: "region", region: parseRegionElement(child) };
  }
  if (tag === "code") {
    return {
      kind: "code",
      templateCode: directChildText(child, "templateCode"),
    };
  }
  return null;
}

function parseRegionChildren(el: Element): LayoutRegionChild[] {
  const childrenEl = firstDirectChild(el, "children");
  if (!childrenEl) return [];
  const children: LayoutRegionChild[] = [];
  for (let i = 0; i < childrenEl.children.length; i += 1) {
    const child = childrenEl.children[i];
    const parsed = child ? parseRegionChild(child) : null;
    if (parsed) children.push(parsed);
  }
  return children;
}

function parseRegionElement(el: Element): LayoutRegion {
  return {
    kind: "region",
    regionId: directChildText(el, "regionId").trim(),
    startTag: directChildText(el, "startTag"),
    endTag: directChildText(el, "endTag"),
    cssClass: directChildText(el, "cssClass"),
    attributes: parseRegionAttributes(el),
    children: parseRegionChildren(el),
  };
}

/** Parse a {@code GET /pagemanagement/template/{id}} XML response. */
export function parsePageTemplateXml(xml: string): PageTemplateLayout {
  const doc = parseXmlDocument(xml, "Page template");
  const root = doc.documentElement;
  if (root.tagName !== "Template" && root.localName !== "Template") {
    throw new Error(
      `Page template XML root must be <Template>, got <${root.tagName}>`,
    );
  }
  const regionTree = firstDirectChild(root, "regionTree");
  const rootRegionEl = firstDirectChild(regionTree, "rootRegion");
  const rootRegion: LayoutRegion = rootRegionEl
    ? parseRegionElement(rootRegionEl)
    : {
        kind: "region",
        regionId: "percRoot",
        startTag: "",
        endTag: "",
        cssClass: "",
        attributes: [],
        children: [],
      };
  const assocEl = firstDirectChild(regionTree, "regionWidgetAssociations");
  const regionWidgets = assocEl
    ? directChildren(assocEl, "regionWidget").map(parseRegionWidgets)
    : [];
  return {
    id: directChildText(root, "id").trim(),
    name: directChildText(root, "name").trim(),
    label: directChildText(root, "label"),
    description: directChildText(root, "description"),
    theme: directChildText(root, "theme").trim(),
    cssOverride: directChildText(root, "cssOverride"),
    cssRegion: directChildText(root, "cssRegion"),
    bodyMarkup: directChildText(root, "bodyMarkup"),
    htmlHeader: directChildText(root, "htmlHeader"),
    readOnly: directChildText(root, "readOnly").trim().toLowerCase() === "true",
    rootRegion,
    regionWidgets,
    sourceXml: xml,
  };
}

/** Parse {@code GET /pagemanagement/theme/summary/all} XML into theme options. */
export function parseThemeSummaryXml(xml: string): LayoutThemeOption[] {
  const doc = parseXmlDocument(xml, "Theme summary");
  const byName = new Map<string, LayoutThemeOption>();
  const nodes = doc.getElementsByTagName("ThemeSummary");
  for (let i = 0; i < nodes.length; i += 1) {
    const el = nodes[i];
    if (!el) continue;
    const name = directChildText(el, "name").trim();
    if (!name || byName.has(name)) continue;
    const cssFilePath = directChildText(el, "cssFilePath").trim();
    const thumbUrl = directChildText(el, "thumbUrl").trim();
    byName.set(name, {
      name,
      cssFilePath: cssFilePath || undefined,
      thumbUrl: thumbUrl || undefined,
    });
  }
  return Array.from(byName.values());
}

// ---- DOM mutation / serialization ----

function setDirectChildText(
  doc: Document,
  parent: Element,
  tagName: string,
  value: string,
): void {
  const existing = directChildren(parent, tagName);
  let el = existing[0];
  if (!el) {
    el = doc.createElement(tagName);
    parent.appendChild(el);
  }
  el.textContent = value;
  for (let i = 1; i < existing.length; i += 1) {
    parent.removeChild(existing[i]);
  }
}

function upsertDirectChild(
  doc: Document,
  parent: Element,
  tagName: string,
  builder: () => Element,
): void {
  const existing = directChildren(parent, tagName);
  const fresh = builder();
  if (existing[0]) {
    parent.replaceChild(fresh, existing[0]);
    for (let i = 1; i < existing.length; i += 1) {
      parent.removeChild(existing[i]);
    }
  } else {
    parent.appendChild(fresh);
  }
}

function buildPropertyRows(
  doc: Document,
  wrapperName: string,
  rows: LayoutPropertyRow[],
): Element {
  const wrapper = doc.createElement(wrapperName);
  for (const row of rows) {
    const prop = doc.createElement("property");
    const nameEl = doc.createElement("name");
    nameEl.textContent = row.name;
    prop.appendChild(nameEl);
    const valueEl = doc.createElement("value");
    valueEl.textContent = row.valueJson;
    prop.appendChild(valueEl);
    wrapper.appendChild(prop);
  }
  return wrapper;
}

function buildRegion(
  doc: Document,
  region: LayoutRegion,
  tagName = "region",
): Element {
  const el = doc.createElement(tagName);
  const regionIdEl = doc.createElement("regionId");
  regionIdEl.textContent = region.regionId;
  el.appendChild(regionIdEl);
  if (region.startTag) {
    const startTagEl = doc.createElement("startTag");
    startTagEl.textContent = region.startTag;
    el.appendChild(startTagEl);
  }
  if (region.attributes.length > 0) {
    const attrsEl = doc.createElement("attributes");
    for (const attr of region.attributes) {
      const attrEl = doc.createElement("attribute");
      const nameEl = doc.createElement("name");
      nameEl.textContent = attr.name;
      attrEl.appendChild(nameEl);
      const valueEl = doc.createElement("value");
      valueEl.textContent = attr.value;
      attrEl.appendChild(valueEl);
      attrsEl.appendChild(attrEl);
    }
    el.appendChild(attrsEl);
  }
  const childrenEl = doc.createElement("children");
  for (const child of region.children) {
    if (child.kind === "region") {
      childrenEl.appendChild(buildRegion(doc, child.region));
    } else {
      const codeEl = doc.createElement("code");
      const templateCodeEl = doc.createElement("templateCode");
      templateCodeEl.textContent = child.templateCode;
      codeEl.appendChild(templateCodeEl);
      childrenEl.appendChild(codeEl);
    }
  }
  el.appendChild(childrenEl);
  if (region.cssClass) {
    const cssClassEl = doc.createElement("cssClass");
    cssClassEl.textContent = region.cssClass;
    el.appendChild(cssClassEl);
  }
  if (region.endTag) {
    const endTagEl = doc.createElement("endTag");
    endTagEl.textContent = region.endTag;
    el.appendChild(endTagEl);
  }
  return el;
}

function buildWidgetItem(doc: Document, widget: LayoutWidgetItem): Element {
  const el = doc.createElement("widgetItem");
  // JAXB field order on PSWidgetItem matches the server's own XML export
  // (cssProperties, definitionId, description, id, name, properties).
  el.appendChild(
    buildPropertyRows(doc, "cssProperties", widget.cssProperties),
  );
  const definitionIdEl = doc.createElement("definitionId");
  definitionIdEl.textContent = widget.definitionId;
  el.appendChild(definitionIdEl);
  const descriptionEl = doc.createElement("description");
  descriptionEl.textContent = widget.description;
  el.appendChild(descriptionEl);
  const idEl = doc.createElement("id");
  idEl.textContent = widget.id;
  el.appendChild(idEl);
  const nameEl = doc.createElement("name");
  nameEl.textContent = widget.name;
  el.appendChild(nameEl);
  el.appendChild(buildPropertyRows(doc, "properties", widget.properties));
  return el;
}

function buildRegionWidgetAssociations(
  doc: Document,
  regionWidgets: LayoutRegionWidgets[],
): Element {
  const wrapper = doc.createElement("regionWidgetAssociations");
  for (const association of regionWidgets) {
    if (!association.widgets || association.widgets.length === 0) continue;
    const regionWidgetEl = doc.createElement("regionWidget");
    const regionIdEl = doc.createElement("regionId");
    regionIdEl.textContent = association.regionId;
    regionWidgetEl.appendChild(regionIdEl);
    const widgetItemsEl = doc.createElement("widgetItems");
    for (const widget of association.widgets) {
      widgetItemsEl.appendChild(buildWidgetItem(doc, widget));
    }
    regionWidgetEl.appendChild(widgetItemsEl);
    wrapper.appendChild(regionWidgetEl);
  }
  return wrapper;
}

/**
 * Serialize the edited layout back to a {@code <Template>} XML document.
 * Starts from {@link PageTemplateLayout.sourceXml} and replaces only the
 * editable layout elements, so metadata/code fields not modeled here are
 * preserved verbatim.
 */
export function serializePageTemplateXml(layout: PageTemplateLayout): string {
  const doc = parseXmlDocument(layout.sourceXml, "Page template save");
  const root = doc.documentElement;
  if (layout.id && layout.id.trim()) {
    // GET /pagemanagement/template/{id} omits the template id element from
    // the JAXB XML; the save endpoint needs it to resolve the existing
    // template, so inject the id known from the list/route selection.
    setDirectChildText(doc, root, "id", layout.id.trim());
  }
  setDirectChildText(doc, root, "label", layout.label);
  setDirectChildText(doc, root, "description", layout.description);
  setDirectChildText(doc, root, "theme", layout.theme);
  setDirectChildText(doc, root, "cssOverride", layout.cssOverride);
  setDirectChildText(doc, root, "cssRegion", layout.cssRegion);

  let regionTree = firstDirectChild(root, "regionTree");
  if (!regionTree) {
    regionTree = doc.createElement("regionTree");
    root.appendChild(regionTree);
  }
  upsertDirectChild(doc, regionTree, "regionWidgetAssociations", () =>
    buildRegionWidgetAssociations(doc, layout.regionWidgets),
  );
  upsertDirectChild(doc, regionTree, "rootRegion", () =>
    buildRegion(doc, layout.rootRegion, "rootRegion"),
  );
  return new XMLSerializer().serializeToString(doc);
}
