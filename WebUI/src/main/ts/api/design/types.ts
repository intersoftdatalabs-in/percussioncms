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

/**
 * Typed CM1 page-template layout models for the Design SPA
 * (Phase D4 / G-10, issue #8395).
 *
 * <p>Wire load/save uses the existing internal
 * {@code /services/pagemanagement/template} REST service in XML form (the
 * same contract the retired classic Design layout editor used): a
 * {@code <Template>} document carrying the region tree, region/widget
 * associations, theme, and CSS override. {@link PageTemplateLayout}
 * models the editable layout while {@code sourceXml} preserves every
 * other template field for a lossless round-trip.</p>
 */

/** CM1 page-template summary row ({@code GET /pagemanagement/template/summary/all}). */
export interface PageTemplateSummary {
  id: string;
  name: string;
  label?: string;
  description?: string;
  readOnly: boolean;
}

/** One widget property (user or CSS) as stored by the JAXB map adapter. */
export interface LayoutPropertyRow {
  name: string;
  /**
   * JSON-encoded property value. The server stores each map value as a JSON
   * document via {@code PSWidgetPropertyJaxbAdapter}.
   */
  valueJson: string;
}

/** One widget instance inside a region association. */
export interface LayoutWidgetItem {
  /**
   * Widget id; new widgets get a client-generated positive numeric id matching
   * the server PSWidgetItem pattern (existing ids are preserved on save).
   */
  id: string;
  definitionId: string;
  name: string;
  description: string;
  properties: LayoutPropertyRow[];
  cssProperties: LayoutPropertyRow[];
}

/** Widget items associated with one region. */
export interface LayoutRegionWidgets {
  regionId: string;
  widgets: LayoutWidgetItem[];
}

export interface LayoutRegionAttribute {
  name: string;
  value: string;
}

export type LayoutRegionChild =
  | { kind: "region"; region: LayoutRegion }
  | { kind: "code"; templateCode: string };

/** Region node in the template region tree. */
export interface LayoutRegion {
  kind: "region";
  regionId: string;
  startTag: string;
  endTag: string;
  cssClass: string;
  attributes: LayoutRegionAttribute[];
  children: LayoutRegionChild[];
}

/** Editable CM1 page-template layout loaded from {@code <Template>} XML. */
export interface PageTemplateLayout {
  id: string;
  name: string;
  label: string;
  description: string;
  theme: string;
  cssOverride: string;
  cssRegion: string;
  bodyMarkup: string;
  htmlHeader: string;
  readOnly: boolean;
  rootRegion: LayoutRegion;
  regionWidgets: LayoutRegionWidgets[];
  /** Original wire XML, used as the base for lossless save round-trips. */
  sourceXml: string;
}

/**
 * One doc-type choice carried by {@link PageTemplateHtmlMetadata}
 * ({@code HtmlMetadata.docType.options[]}): {@code option} is the stable
 * kind ({@code xhtml} / {@code html5} / {@code custom}) and {@code value}
 * is the doc-type text stored for that kind.
 */
export interface PageTemplateDocTypeOption {
  option: string;
  value: string;
}

/**
 * Editable HTML metadata for one CM1 page template (issue #8540):
 * {@code GET /pagemanagement/template/loadTemplateMetadata/{id}} /
 * {@code POST /pagemanagement/template/saveTemplateMetadata}, the same
 * {@code PSHtmlMetadata} contract the retired classic metadata dialog
 * used. {@code docType.selected} is the stored doc-type value for the
 * chosen kind.
 */
export interface PageTemplateHtmlMetadata {
  id: string;
  additionalHeadContent: string;
  afterBodyStartContent: string;
  beforeBodyCloseContent: string;
  protectedRegion: string;
  protectedRegionText: string;
  description: string;
  docType: {
    selected: string;
    options: PageTemplateDocTypeOption[];
  };
}

/** Site row for template assignment pickers (id is the sitemanage site id). */
export interface PageTemplateSiteOption {
  id: string;
  name: string;
}

/** Theme summary option ({@code GET /pagemanagement/theme/summary/all}). */
export interface LayoutThemeOption {
  name: string;
  cssFilePath?: string;
  thumbUrl?: string;
}

/** Widget definition summary option ({@code GET /pagemanagement/widget}). */
export interface LayoutWidgetOption {
  id: string;
  name: string;
  label?: string;
  description?: string;
  type?: string;
}

/** Flattened region row for the editor UI (root region not included). */
export interface FlatRegionRow {
  /** Index path from the root region's children (e.g. [0, 2]). */
  path: number[];
  depth: number;
  region: LayoutRegion;
  /** Parent region, or null when the region is a direct child of the root. */
  parent: LayoutRegion | null;
}

/** Validation issue scoped to a region and/or widget. */
export interface LayoutValidationIssue {
  path: number[];
  widgetIndex?: number;
  /** {@code region} or {@code widget}. */
  scope: "root" | "region" | "widget";
  message: string;
}

export interface LayoutValidationResult {
  ok: boolean;
  message: string;
  issues: LayoutValidationIssue[];
}
