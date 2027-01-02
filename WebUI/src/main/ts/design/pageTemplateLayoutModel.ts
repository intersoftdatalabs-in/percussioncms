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
  FlatRegionRow,
  LayoutPropertyRow,
  LayoutRegion,
  LayoutRegionChild,
  LayoutValidationIssue,
  LayoutValidationResult,
  LayoutWidgetItem,
  PageTemplateLayout,
} from "../api/design/types";

/**
 * Pure edit/validation helpers for the Design SPA CM1 page-template layout
 * editor (issue #8395, Phase D4 / G-10).
 */

export function clonePropertyRows(
  rows: readonly LayoutPropertyRow[] | undefined,
): LayoutPropertyRow[] {
  return (rows || []).map((row) => ({
    name: row.name ?? "",
    valueJson: row.valueJson ?? "",
  }));
}

export function cloneWidgetItem(widget: LayoutWidgetItem): LayoutWidgetItem {
  return {
    id: widget.id ?? "",
    definitionId: widget.definitionId ?? "",
    name: widget.name ?? "",
    description: widget.description ?? "",
    properties: clonePropertyRows(widget.properties),
    cssProperties: clonePropertyRows(widget.cssProperties),
  };
}

export function cloneRegion(region: LayoutRegion): LayoutRegion {
  return {
    kind: "region",
    regionId: region.regionId ?? "",
    startTag: region.startTag ?? "",
    endTag: region.endTag ?? "",
    cssClass: region.cssClass ?? "",
    attributes: (region.attributes || []).map((attr) => ({
      name: attr.name ?? "",
      value: attr.value ?? "",
    })),
    children: (region.children || []).map((child): LayoutRegionChild =>
      child.kind === "region"
        ? { kind: "region", region: cloneRegion(child.region) }
        : { kind: "code", templateCode: child.templateCode ?? "" },
    ),
  };
}

export function cloneLayout(layout: PageTemplateLayout): PageTemplateLayout {
  return {
    id: layout.id,
    name: layout.name,
    label: layout.label ?? "",
    description: layout.description ?? "",
    theme: layout.theme ?? "",
    cssOverride: layout.cssOverride ?? "",
    cssRegion: layout.cssRegion ?? "",
    bodyMarkup: layout.bodyMarkup ?? "",
    htmlHeader: layout.htmlHeader ?? "",
    readOnly: layout.readOnly === true,
    rootRegion: cloneRegion(layout.rootRegion),
    regionWidgets: (layout.regionWidgets || []).map((assoc) => ({
      regionId: assoc.regionId ?? "",
      widgets: (assoc.widgets || []).map(cloneWidgetItem),
    })),
    sourceXml: layout.sourceXml ?? "",
  };
}

/** Stable fingerprint of the editable layout (ignores raw source XML/readOnly). */
export function layoutSnapshot(layout: PageTemplateLayout): string {
  return JSON.stringify({
    id: layout.id,
    name: layout.name,
    label: layout.label,
    description: layout.description,
    theme: layout.theme,
    cssOverride: layout.cssOverride,
    cssRegion: layout.cssRegion,
    bodyMarkup: layout.bodyMarkup,
    htmlHeader: layout.htmlHeader,
    rootRegion: layout.rootRegion,
    regionWidgets: layout.regionWidgets,
  });
}

export function layoutsEqual(
  a: PageTemplateLayout,
  b: PageTemplateLayout,
): boolean {
  return layoutSnapshot(a) === layoutSnapshot(b);
}

/** Flatten descendants of the root region in document depth-first order. */
/**
 * Region ids whose theme region CSS rules can be persisted by the server:
 * the outermost region (the first top-level region) and its descendants.
 * The backend merge keys every rule by the first top-level region id
 * (`PSRegionCSSFileService.matchRegionNames`), so regions under a second
 * top-level region would produce ineffective selectors (#9801).
 */
export function regionCssSupportedRegionIds(
  rows: readonly FlatRegionRow[],
): string[] {
  if (rows.length === 0) return [];
  const outerPath = rows[0].path;
  return rows
    .filter((row) =>
      outerPath.every((segment, index) => row.path[index] === segment),
    )
    .map((row) => row.region.regionId);
}

export function flattenRegions(root: LayoutRegion): FlatRegionRow[] {
  const rows: FlatRegionRow[] = [];
  const walk = (
    parent: LayoutRegion,
    parentRegion: LayoutRegion | null,
    path: number[],
    depth: number,
  ): void => {
    for (let i = 0; i < parent.children.length; i += 1) {
      const child = parent.children[i];
      if (!child || child.kind !== "region") continue;
      const childPath = [...path, i];
      rows.push({
        path: childPath,
        depth,
        region: child.region,
        parent: parentRegion,
      });
      walk(child.region, child.region, childPath, depth + 1);
    }
  };
  walk(root, null, [], 0);
  return rows;
}

function replaceRegionAtPath(
  root: LayoutRegion,
  path: readonly number[],
  updater: (region: LayoutRegion) => LayoutRegion,
): LayoutRegion {
  if (path.length === 0) {
    return updater(root);
  }
  const [head, ...rest] = path;
  const child = root.children[head];
  if (!child || child.kind !== "region") {
    return root;
  }
  const nextRegion = replaceRegionAtPath(child.region, rest, updater);
  if (nextRegion === child.region) {
    return root;
  }
  const nextChildren = root.children.slice();
  nextChildren[head] = { kind: "region", region: nextRegion };
  return { ...root, children: nextChildren };
}

function removeChildAtPath(
  root: LayoutRegion,
  parentPath: readonly number[],
  index: number,
): LayoutRegion {
  if (parentPath.length === 0) {
    return {
      ...root,
      children: root.children.filter((_child, i) => i !== index),
    };
  }
  const [head, ...rest] = parentPath;
  const child = root.children[head];
  if (!child || child.kind !== "region") {
    return root;
  }
  const nextRegion = removeChildAtPath(child.region, rest, index);
  if (nextRegion === child.region) {
    return root;
  }
  const nextChildren = root.children.slice();
  nextChildren[head] = { kind: "region", region: nextRegion };
  return { ...root, children: nextChildren };
}

function collectRegionIds(region: LayoutRegion, out: string[]): void {
  for (const child of region.children) {
    if (child.kind === "region") {
      out.push(child.region.regionId);
      collectRegionIds(child.region, out);
    }
  }
}

function collectRegionIdsBeneath(region: LayoutRegion, out: Set<string>): void {
  out.add(region.regionId);
  for (const child of region.children) {
    if (child.kind === "region") {
      collectRegionIdsBeneath(child.region, out);
    }
  }
}

/** Next unused {@code regionN} id (region1, region2, ...). */
export function nextRegionId(root: LayoutRegion): string {
  const ids: string[] = [];
  collectRegionIds(root, ids);
  const taken = new Set(ids.map((id) => id.trim().toLowerCase()));
  let n = 1;
  while (taken.has(`region${n}`)) {
    n += 1;
  }
  return `region${n}`;
}

/**
 * Region column spans (#9245): a region's width in the legacy 12-column
 * grid is carried by an {@code hspan_1}..{@code hspan_12} class token on the
 * region's own opening div in its {@code startTag} (created regions start
 * at {@code hspan_12}; parser-produced regions may carry no token at all,
 * which renders full width in block layout). Choosing the token-less
 * "Full width (no span)" state additionally enforces an inline
 * {@code width:100%} (#9290), because inside a horizontal split
 * {@code .perc-horizontal > .perc-region { float: left }} would otherwise
 * shrink an auto-width floated region to its contents instead of the full
 * width the controls report (12). Resize helpers below rewrite only that
 * token (plus the inline-width cleanup/enforcement above) — every sibling
 * class, other style declaration, and attribute on the tag survives — and
 * clamp to {@code [1, 12]} so drag/keyboard input can never persist an
 * invalid span. Resizes are ordinary immutable layout edits, so they flow
 * through {@link LayoutHistory} undo/redo and the XML serializer unchanged.
 */
export const MIN_REGION_COLUMN_SPAN = 1;
export const MAX_REGION_COLUMN_SPAN = 12;

const REGION_COLUMN_SPAN_TOKEN_RE = /^hspan_(\d+)$/;
const REGION_COLUMN_SPAN_TOKEN_IN_VALUE_RE = /(^|\s)hspan_\d+(?=\s|$)/;

/** Clamp {@code span} to a whole column count in {@code [1, 12]}. */
export function clampRegionColumnSpan(span: number): number {
  if (!Number.isFinite(span)) return MAX_REGION_COLUMN_SPAN;
  return Math.min(
    MAX_REGION_COLUMN_SPAN,
    Math.max(MIN_REGION_COLUMN_SPAN, Math.round(span)),
  );
}

/**
 * The first {@code <div ...>} tag slice of a startTag, or {@code null}. The
 * closing {@code >} is located outside quoted attribute values, so a
 * {@code >} inside e.g. {@code title="a > b"} does not truncate the tag.
 */
function firstDivTag(
  startTag: string,
): { readonly start: number; readonly end: number; readonly tag: string } | null {
  const start = startTag.search(/<div\b/i);
  if (start < 0) return null;
  let quote: string | null = null;
  for (let i = start + 4; i < startTag.length; i += 1) {
    const ch = startTag[i];
    if (quote !== null) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ">") {
      return { start, end: i, tag: startTag.slice(start, i + 1) };
    }
  }
  return null;
}

/** Raw value span scanned for one attribute, plus where the scan resumes. */
interface ScannedAttributeValue {
  readonly valueStart: number;
  readonly valueEnd: number;
  readonly quoted: boolean;
  readonly nextIndex: number;
}

/** Advance {@code i} past any whitespace in {@code tag}. */
function skipTagWhitespace(tag: string, i: number): number {
  let next = i;
  while (next < tag.length && /\s/.test(tag[next])) next += 1;
  return next;
}

/** Scan a quoted attribute value whose opening quote sits before {@code valueStart}. */
function scanQuotedAttributeValue(
  tag: string,
  quote: string,
  valueStart: number,
): Pick<ScannedAttributeValue, "valueEnd" | "nextIndex"> {
  let valueEnd = valueStart;
  while (valueEnd < tag.length && tag[valueEnd] !== quote) valueEnd += 1;
  return { valueEnd, nextIndex: valueEnd + 1 };
}

/** Scan an unquoted attribute value starting at {@code valueStart}. */
function scanUnquotedAttributeValue(
  tag: string,
  valueStart: number,
): Pick<ScannedAttributeValue, "valueEnd" | "nextIndex"> {
  let valueEnd = valueStart;
  while (valueEnd < tag.length && !/[\s>]/.test(tag[valueEnd])) valueEnd += 1;
  return { valueEnd, nextIndex: valueEnd };
}

/**
 * Scan the {@code =value} tail of one attribute starting just after its
 * name (whitespace already skipped). A valueless attribute (no {@code =})
 * reports {@code valueStart: -1} and resumes at {@code afterName} so the
 * caller's loop re-reads the next attribute name from there.
 */
function readAttributeValue(
  tag: string,
  afterName: number,
): ScannedAttributeValue {
  if (tag[afterName] !== "=") {
    return { valueStart: -1, valueEnd: -1, quoted: false, nextIndex: afterName };
  }
  const valueIndex = skipTagWhitespace(tag, afterName + 1);
  const quote = tag[valueIndex];
  if (quote === '"' || quote === "'") {
    const valueStart = valueIndex + 1;
    const scanned = scanQuotedAttributeValue(tag, quote, valueStart);
    return { valueStart, ...scanned, quoted: true };
  }
  const scanned = scanUnquotedAttributeValue(tag, valueIndex);
  return { valueStart: valueIndex, ...scanned, quoted: false };
}

/**
 * The named attribute's value span within one tag, found by scanning
 * complete attribute names outside quoted values — so a {@code data-class}
 * attribute (for {@code class}), or a {@code class=}-looking string inside
 * another attribute's quoted value, never matches. {@code valueStart}/
 * {@code valueEnd} delimit the raw value inside its quotes, letting callers
 * rewrite just the value while preserving the tag's other attributes
 * byte-for-byte.
 */
function attributeValue(
  tag: string,
  attributeName: string,
): {
  readonly value: string;
  readonly valueStart: number;
  readonly valueEnd: number;
  readonly quoted: boolean;
} | null {
  let i = tag.search(/\s/);
  if (i < 0) return null;
  while (i < tag.length) {
    i = skipTagWhitespace(tag, i);
    if (i >= tag.length || tag[i] === ">") return null;
    if (tag[i] === "/") {
      i += 1;
      continue;
    }
    const nameStart = i;
    while (i < tag.length && !/[\s=/>]/.test(tag[i])) i += 1;
    const name = tag.slice(nameStart, i).toLowerCase();
    const scanned = readAttributeValue(tag, skipTagWhitespace(tag, i));
    i = scanned.nextIndex;
    if (name === attributeName && scanned.valueStart >= 0) {
      return {
        value: tag.slice(scanned.valueStart, scanned.valueEnd),
        valueStart: scanned.valueStart,
        valueEnd: scanned.valueEnd,
        quoted: scanned.quoted,
      };
    }
  }
  return null;
}

/** The tag's {@code class} attribute value span, or {@code null}. */
function classAttribute(tag: string) {
  return attributeValue(tag, "class");
}

/**
 * Rewrite an attribute value in place. An originally unquoted value is
 * wrapped in double quotes when the new value needs it (whitespace between
 * tokens, or empty), so an appended span token stays INSIDE the class
 * attribute instead of becoming a separate attribute.
 */
function withAttributeValue(
  tag: string,
  attr: {
    readonly valueStart: number;
    readonly valueEnd: number;
    readonly quoted: boolean;
  },
  nextValue: string,
): string {
  const needsQuotes =
    !attr.quoted && (nextValue === "" || /\s/.test(nextValue));
  const replacement = needsQuotes ? `"${nextValue}"` : nextValue;
  return tag.slice(0, attr.valueStart) + replacement + tag.slice(attr.valueEnd);
}

/**
 * Remove any inline {@code width:} declaration from a tag's {@code style}
 * attribute, preserving every other declaration (including
 * {@code min-width}/{@code max-width}). Legacy regions persisted by the old
 * editor carry px widths inline, which would override the theme's
 * {@code hspan_N} width and silently defeat a span resize; dropping the
 * declaration lets the span class govern, as the user just requested.
 */
function withoutInlineWidth(tag: string): string {
  const style = attributeValue(tag, "style");
  if (!style) return tag;
  const declarations = style.value.split(";");
  const kept = declarations.filter((decl) => !/^\s*width\s*:/i.test(decl));
  if (kept.length === declarations.length) return tag;
  let nextValue = kept.join(";");
  if (
    nextValue !== "" &&
    style.value.trimEnd().endsWith(";") &&
    !nextValue.endsWith(";")
  ) {
    nextValue += ";";
  }
  return withAttributeValue(tag, style, nextValue);
}

/**
 * True when a tag's {@code style} attribute carries an inline {@code width:}
 * declaration ({@code min-width}/{@code max-width} do not count). Such a
 * declaration overrides the theme's {@code hspan_N} width when the page
 * renders, so a resize must treat its presence as "effective width does not
 * yet match the reported span" (#9290).
 */
function hasInlineWidthDeclaration(tag: string): boolean {
  const style = attributeValue(tag, "style");
  if (!style) return false;
  return style.value
    .split(";")
    .some((decl) => /^\s*width\s*:/i.test(decl));
}

/**
 * True when the region's own first div carries an inline {@code width:}
 * declaration (see {@link hasInlineWidthDeclaration}). Callers use this to
 * avoid treating a same-span resize as a no-op while a legacy inline width
 * still overrides the span class (#9290).
 */
export function hasInlineWidth(region: LayoutRegion): boolean {
  const div = firstDivTag(region.startTag ?? "");
  return div ? hasInlineWidthDeclaration(div.tag) : false;
}

/**
 * True when a tag's inline width already enforces full width: exactly one
 * {@code width:} declaration and it is {@code width:100%}.
 */
function hasFullInlineWidthDeclaration(tag: string): boolean {
  const style = attributeValue(tag, "style");
  if (!style) return false;
  const widths = style.value
    .split(";")
    .filter((decl) => /^\s*width\s*:/i.test(decl));
  return (
    widths.length === 1 && /^\s*width\s*:\s*100%\s*$/i.test(widths[0] ?? "")
  );
}

/**
 * True when the region's own first div already enforces full width with an
 * inline {@code width:100%} (the state {@link withoutRegionColumnSpan}
 * writes for the "Full width (no span)" choice, #9290).
 */
export function hasFullInlineWidth(region: LayoutRegion): boolean {
  const div = firstDivTag(region.startTag ?? "");
  return div ? hasFullInlineWidthDeclaration(div.tag) : false;
}

/**
 * Set a tag's inline {@code width:} to {@code 100%}, preserving every other
 * style declaration (and a trailing {@code ;} when present). An existing
 * width declaration is replaced in place (further width declarations are
 * dropped); a style attribute without one gains the declaration; a tag
 * without a style attribute gains one. Tags already enforcing
 * {@code width:100%} are returned byte-for-byte unchanged.
 */
function withFullInlineWidth(tag: string): string {
  if (tag.endsWith(">") && hasFullInlineWidthDeclaration(tag)) return tag;
  const style = attributeValue(tag, "style");
  if (!style) {
    const insertAt = tag.endsWith("/>") ? tag.length - 2 : tag.length - 1;
    return (
      tag.slice(0, insertAt) + ' style="width:100%"' + tag.slice(insertAt)
    );
  }
  const declarations = style.value.split(";");
  let replaced = false;
  const nextDecls: string[] = [];
  for (const decl of declarations) {
    if (!/^\s*width\s*:/i.test(decl)) {
      nextDecls.push(decl);
    } else if (!replaced) {
      replaced = true;
      nextDecls.push(decl.replace(/width\s*:[^;]*/i, "width:100%"));
    }
    // Further width declarations are dropped: one width governs.
  }
  if (!replaced) {
    const last = nextDecls[nextDecls.length - 1];
    if (last !== undefined && last.trim() === "") {
      nextDecls.splice(nextDecls.length - 1, 0, "width:100%");
    } else {
      nextDecls.push("width:100%");
    }
  }
  return withAttributeValue(tag, style, nextDecls.join(";"));
}

/**
 * The region's current valid {@code hspan_N} column span, or {@code null}
 * when its startTag carries no valid token (absent, or out of range such as
 * {@code hspan_0}/{@code hspan_16} in legacy markup) — controls report those
 * as full width (12), and the explicit token-less choice enforces that with
 * an inline {@code width:100%} (see {@link withoutRegionColumnSpan}). Only
 * whitespace-delimited tokens of
 * the FIRST div's {@code class} attribute count as span tokens: an
 * {@code hspan_N}-looking string in another attribute (e.g. an id) or as
 * part of a hyphenated custom class is not a span.
 */
export function regionColumnSpan(region: LayoutRegion): number | null {
  const div = firstDivTag(region.startTag ?? "");
  if (!div) return null;
  const cls = classAttribute(div.tag);
  if (!cls) return null;
  for (const token of cls.value.split(/\s+/)) {
    const match = REGION_COLUMN_SPAN_TOKEN_RE.exec(token);
    if (!match) continue;
    const value = Number.parseInt(match[1] ?? "", 10);
    if (
      !Number.isInteger(value) ||
      value < MIN_REGION_COLUMN_SPAN ||
      value > MAX_REGION_COLUMN_SPAN
    ) {
      return null;
    }
    return value;
  }
  return null;
}

/**
 * Return {@code region} with its column-span token set to the clamped
 * {@code span}: the existing whitespace-delimited {@code hspan_N} token in
 * the FIRST div's class attribute is replaced in place; otherwise the
 * token is appended to that class attribute, or injected as a new
 * {@code class} attribute when the tag has none (the region's own tag — a
 * created region's startTag also carries its inner docker div, which must
 * stay span-free). Any inline {@code width:} declaration is removed (see
 * {@link withoutInlineWidth}); all other attributes are never rewritten.
 * Regions whose startTag contains no div are returned unchanged (same
 * reference).
 */
export function withRegionColumnSpan(
  region: LayoutRegion,
  span: number,
): LayoutRegion {
  const token = `hspan_${clampRegionColumnSpan(span)}`;
  const startTag = region.startTag ?? "";
  const div = firstDivTag(startTag);
  if (!div) return region;
  const cls = classAttribute(div.tag);
  if (!cls) {
    const orientedTag = withoutInlineWidth(
      div.tag.replace(/<div/i, `<div class="${token}"`),
    );
    return {
      ...region,
      startTag:
        startTag.slice(0, div.start) + orientedTag + startTag.slice(div.end + 1),
    };
  }
  const nextValue = REGION_COLUMN_SPAN_TOKEN_IN_VALUE_RE.test(cls.value)
    ? cls.value.replace(
        REGION_COLUMN_SPAN_TOKEN_IN_VALUE_RE,
        (_match, prefix: string) => `${prefix}${token}`,
      )
    : cls.value.trimEnd()
      ? `${cls.value.trimEnd()} ${token}`
      : token;
  const orientedTag = withoutInlineWidth(
    withAttributeValue(div.tag, cls, nextValue),
  );
  return {
    ...region,
    startTag:
      startTag.slice(0, div.start) + orientedTag + startTag.slice(div.end + 1),
  };
}

/**
 * Return {@code region} in the token-less full-width state: the span class
 * token is removed (every other class token preserved) AND an inline
 * {@code width:100%} declaration is set (replacing any legacy inline width,
 * preserving every other declaration) — so "full width" never reports 12
 * columns while the rendered page is pinned narrower, and a floated region
 * inside a horizontal split cannot shrink-to-fit its contents (#9290).
 * Regions already token-less with {@code width:100%} are returned unchanged
 * (same reference).
 */
export function withoutRegionColumnSpan(region: LayoutRegion): LayoutRegion {
  const startTag = region.startTag ?? "";
  const div = firstDivTag(startTag);
  if (!div) return region;
  const cls = classAttribute(div.tag);
  let orientedTag = div.tag;
  if (cls) {
    const tokens = cls.value.split(/\s+/).filter((token) => token !== "");
    const kept = tokens.filter(
      (token) => !REGION_COLUMN_SPAN_TOKEN_RE.test(token),
    );
    if (kept.length !== tokens.length) {
      orientedTag = withAttributeValue(div.tag, cls, kept.join(" "));
    }
  }
  orientedTag = withFullInlineWidth(orientedTag);
  if (orientedTag === div.tag) return region;
  return {
    ...region,
    startTag:
      startTag.slice(0, div.start) + orientedTag + startTag.slice(div.end + 1),
  };
}

/**
 * Resize the region at {@code path} to {@code span} columns (clamped to
 * 1–12). The root region cannot be resized. A resize is a no-op returning
 * the same layout reference (so history records nothing) only when BOTH the
 * span token and the effective width already match the target: a same-span
 * region carrying a legacy inline {@code width:} override is NOT a no-op —
 * the resize strips that override so the span class governs rendering
 * (#9290). A token-less region already enforcing full width with
 * {@code width:100%} is likewise a no-op for a 12-column resize.
 */
export function resizeRegion(
  layout: PageTemplateLayout,
  path: readonly number[],
  span: number,
): PageTemplateLayout {
  if (path.length === 0) return layout;
  const target = clampRegionColumnSpan(span);
  const rootRegion = replaceRegionAtPath(layout.rootRegion, path, (region) => {
    if (regionColumnSpan(region) === target && !hasInlineWidth(region)) {
      return region;
    }
    if (
      regionColumnSpan(region) === null &&
      target === MAX_REGION_COLUMN_SPAN &&
      hasFullInlineWidth(region)
    ) {
      return region;
    }
    return withRegionColumnSpan(region, target);
  });
  if (rootRegion === layout.rootRegion) return layout;
  return { ...layout, rootRegion };
}

/**
 * Remove the region at {@code path}'s column-span token, returning it to
 * the token-less full-width state enforced with inline {@code width:100%}
 * (see {@link withoutRegionColumnSpan}). The root region and regions already
 * in that state are no-ops returning the same layout reference.
 */
export function removeRegionColumnSpan(
  layout: PageTemplateLayout,
  path: readonly number[],
): PageTemplateLayout {
  if (path.length === 0) return layout;
  const rootRegion = replaceRegionAtPath(layout.rootRegion, path, (region) =>
    withoutRegionColumnSpan(region),
  );
  if (rootRegion === layout.rootRegion) return layout;
  return { ...layout, rootRegion };
}

/**
 * Column span for a resize-handle drag: {@code deltaPx} moved from a region
 * box whose rendered width at drag start was {@code boxWidthPx} at
 * {@code startSpan} columns. The box already occupies only its span's
 * fraction of the parent, so one column measures
 * {@code boxWidthPx / startSpan} pixels — deriving the increment from the
 * full parent width instead would over-fast-track narrow regions. When no
 * layout width is measurable (e.g. jsdom), fall back to one column per
 * 24px so drags stay deterministic without a layout engine. Always clamped.
 */
export function columnSpanForResizeDrag(
  startSpan: number,
  deltaPx: number,
  boxWidthPx: number,
): number {
  const base = clampRegionColumnSpan(startSpan);
  const delta = Number.isFinite(deltaPx) ? deltaPx : 0;
  if (!Number.isFinite(boxWidthPx) || boxWidthPx <= 0) {
    return clampRegionColumnSpan(base + Math.round(delta / 24));
  }
  const columnPx = boxWidthPx / base;
  return clampRegionColumnSpan(base + Math.round(delta / columnPx));
}

export function createDefaultRegion(regionId: string): LayoutRegion {
  const id = regionId.trim();
  return {
    kind: "region",
    regionId: id,
    startTag: `<div class="perc-region perc-region-leaf perc-vertical hspan_${MAX_REGION_COLUMN_SPAN} " noAutoResize="false" id="${id}"> <div class=" perc-vertical "> `,
    endTag: " </div></div> ",
    cssClass: "",
    attributes: [],
    children: [
      {
        kind: "code",
        templateCode: `#region("${id}","","","","")`,
      },
    ],
  };
}

/**
 * Add a generated child region under the region identified by {@code parentPath}.
 * The root region itself is not a valid parent path here.
 */
export function addChildRegion(
  layout: PageTemplateLayout,
  parentPath: readonly number[],
  direction: RegionSplitDirection = "vertical",
): PageTemplateLayout {
  if (parentPath.length === 0) {
    return layout;
  }
  const newRegion = createSplitRegion(
    nextRegionId(layout.rootRegion),
    "vertical",
  );
  const rootRegion = replaceRegionAtPath(
    layout.rootRegion,
    parentPath,
    (region) => {
      // A horizontal inside-drop arranges the parent's children side by
      // side, which is the parent docker's class (see splitRegion); a plain
      // vertical add-child leaves the parent orientation untouched. For
      // parsed templates the docker is a code child, so orient the region
      // (code child first, startTag fallback) rather than only its startTag.
      const oriented =
        direction === "horizontal"
          ? withDockerOrientationRegion(region, direction)
          : region;
      // Insert before the target's docker-close code child (when it has
      // one) so the new region renders INSIDE the docker in saved markup;
      // a plain append would land after `</div>` for parser-produced
      // templates (#8998 round 3).
      return withInsertedInsideRegionChild(oriented, {
        kind: "region",
        region: newRegion,
      } as LayoutRegionChild);
    },
  );
  return { ...layout, rootRegion };
}

/** Update a region's CSS class. */
export function updateRegionCssClass(
  layout: PageTemplateLayout,
  path: readonly number[],
  cssClass: string,
): PageTemplateLayout {
  const rootRegion = replaceRegionAtPath(layout.rootRegion, path, (region) => ({
    ...region,
    cssClass,
  }));
  if (rootRegion === layout.rootRegion) return layout;
  return { ...layout, rootRegion };
}

/**
 * Escape a literal region id for safe interpolation into a {@link RegExp}.
 * Region ids may contain {@code .} and {@code -} (see {@code REGION_ID_RE}).
 */
function escapeRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The region's own opening tag slice: the FIRST start tag in its startTag
 * (parser-produced regions store only their own tag there; created regions
 * append an inner docker div after it). Any element name qualifies — the
 * server accepts every tag carrying the region class as a region
 * ({@code PSRegionParser.isRegionStart}), so a {@code <section>} region's
 * id lives on its section tag, not on a div. The closing {@code >} is
 * located outside quoted attribute values, mirroring {@link firstDivTag}.
 */
function firstStartTag(
  startTag: string,
): { readonly start: number; readonly end: number; readonly tag: string } | null {
  const match = /<[A-Za-z][A-Za-z0-9:-]*/.exec(startTag);
  if (!match) return null;
  const start = match.index;
  let quote: string | null = null;
  for (let i = start + match[0].length; i < startTag.length; i += 1) {
    const ch = startTag[i];
    if (quote !== null) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ">") {
      return { start, end: i, tag: startTag.slice(start, i + 1) };
    }
  }
  return null;
}

/**
 * Decode HTML entities in a raw attribute value in a single left-to-right
 * pass, so {@code &amp;#101;} decodes to the literal {@code &#101;} and is
 * never re-decoded to {@code e}. Handles the named references
 * {@code &amp;}/{@code &lt;}/{@code &gt;}/{@code &quot;}/{@code &apos;} and
 * numeric decimal/hex character references ({@code &#101;}/{@code &#x65;}).
 * Out-of-range code points are left as written.
 */
function decodeHtmlEntities(raw: string): string {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
  };
  return raw.replace(
    /&(#(?:[xX][0-9A-Fa-f]+|\d+)|amp|lt|gt|quot|apos);/g,
    (match: string, body: string) => {
      const namedValue = named[body];
      if (namedValue !== undefined) return namedValue;
      const codePoint =
        body[1] === "x" || body[1] === "X"
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      if (
        !Number.isFinite(codePoint) ||
        codePoint < 0 ||
        codePoint > 0x10ffff
      ) {
        return match;
      }
      try {
        return String.fromCodePoint(codePoint);
      } catch {
        return match;
      }
    },
  );
}

/**
 * Rewrite the id carried by a region's own opening tag when it equals
 * {@code oldId}. The server derives a region's id from that {@code id}
 * attribute when it re-parses template markup ({@code PSRegionParser}),
 * and created regions embed it there ({@link createDefaultRegion}), so a
 * rename that only changed the {@code regionId} element would silently
 * revert on the next parse. The raw attribute slice is HTML-entity-decoded
 * before comparing ({@code id="cont&#101;nt"} is region {@code content} to
 * the parser), while the replacement writes {@code newId} raw into the
 * original value span — its {@code [A-Za-z0-9._-]} charset is markup-safe.
 * An absent or different decoded id value is left untouched — the tag is
 * not this region's identity carrier then, and inventing attributes would
 * corrupt hand-written markup.
 */
function withRegionStartTagId(
  region: LayoutRegion,
  oldId: string,
  newId: string,
): string {
  const startTag = region.startTag ?? "";
  const openingTag = firstStartTag(startTag);
  if (!openingTag) return startTag;
  const idAttr = attributeValue(openingTag.tag, "id");
  if (!idAttr || decodeHtmlEntities(idAttr.value) !== oldId) return startTag;
  const nextTag = withAttributeValue(openingTag.tag, idAttr, newId);
  return (
    startTag.slice(0, openingTag.start) +
    nextTag +
    startTag.slice(openingTag.end + 1)
  );
}

/**
 * Rewrite direct code children of {@code region} whose {@code #region(...)}
 * macro names {@code oldId} as its first argument. Created regions carry
 * their placeholder as a direct code child
 * ({@code #region("region1","","","","")}), so this keeps the velocity
 * hole naming the new id. Only the first-argument string literal is
 * rewritten (either quote style, any surrounding whitespace); descendant
 * regions keep their own placeholders untouched.
 */
function withRegionMacroReferences(
  region: LayoutRegion,
  oldId: string,
  newId: string,
): LayoutRegionChild[] {
  const pattern = new RegExp(
    `#region\\((\\s*)(["'])${escapeRegExpLiteral(oldId)}\\2`,
    "g",
  );
  let touched = false;
  const children = region.children.map((child) => {
    if (child.kind !== "code") return child;
    const nextCode = child.templateCode.replace(
      pattern,
      (_match, space: string, quote: string) =>
        `#region(${space}${quote}${newId}${quote}`,
    );
    if (nextCode === child.templateCode) return child;
    touched = true;
    return { kind: "code", templateCode: nextCode } as LayoutRegionChild;
  });
  return touched ? children : region.children;
}

/** The region at {@code oldId} with every id reference rewritten to {@code newId}. */
function renamedRegion(
  region: LayoutRegion,
  oldId: string,
  newId: string,
): LayoutRegion {
  return {
    ...region,
    regionId: newId,
    startTag: withRegionStartTagId(region, oldId, newId),
    // A legacy {@code id} attribute duplicating the region id is the same
    // reference; every other attribute survives verbatim.
    attributes: region.attributes.map((attr) =>
      attr.name.trim().toLowerCase() === "id" && attr.value.trim() === oldId
        ? { ...attr, value: newId }
        : attr,
    ),
    children: withRegionMacroReferences(region, oldId, newId),
  };
}

/** Machine-readable reason a region rename is blocked (#9570). */
export type RegionRenameIssueCode =
  | "required"
  | "invalid"
  | "duplicate"
  | "not_found";

/**
 * Structured validation outcome for renaming region {@code oldId} to
 * {@code newId}, or {@code null} when the rename may proceed. Uses the same
 * identifier rules as {@link validatePageTemplateLayout} (trimmed,
 * non-empty, starts with a letter, then letters/digits/{@code .}/{@code _}/
 * {@code -}) plus collision rejection: the trimmed new id must not match
 * any other region id in the tree (including the root region) —
 * case-insensitively, matching validation's duplicate rule. Renaming to
 * the region's own current id (after trimming) is a no-op, not an issue.
 * UI layers map the code to a localized message; {@link regionRenameIssue}
 * renders the unsuffixed English sentence for model-level callers/tests.
 */
export function regionRenameIssueCode(
  layout: PageTemplateLayout,
  oldId: string,
  newId: string,
): RegionRenameIssueCode | null {
  const from = (oldId ?? "").trim();
  const to = (newId ?? "").trim();
  if (!to) return "required";
  if (!REGION_ID_RE.test(to)) return "invalid";
  if (to === from) return null;
  const knownIds = [
    layout.rootRegion.regionId,
    ...flattenRegions(layout.rootRegion).map((row) => row.region.regionId),
  ];
  if (!knownIds.some((id) => id.trim() === from)) return "not_found";
  if (
    knownIds.some(
      (id) => id.trim() !== from && id.trim().toLowerCase() === to.toLowerCase(),
    )
  ) {
    return "duplicate";
  }
  return null;
}

/** English sentence for a {@link RegionRenameIssueCode}, or {@code null}. */
export function regionRenameIssue(
  layout: PageTemplateLayout,
  oldId: string,
  newId: string,
): string | null {
  const code = regionRenameIssueCode(layout, oldId, newId);
  if (!code) return null;
  const from = (oldId ?? "").trim();
  const to = (newId ?? "").trim();
  switch (code) {
    case "required":
      return "Region id is required.";
    case "invalid":
      return `Region id '${to}' must start with a letter and use only letters, digits, '.', '_' or '-'.`;
    case "duplicate":
      return `Duplicate region id '${to}'.`;
    case "not_found":
      return `Region '${from}' was not found.`;
  }
}

/**
 * Atomically rename the region identified by {@code oldId} to the trimmed
 * {@code newId} (#9570): the region's own id, its start-tag {@code id}
 * attribute and direct {@code #region(...)} placeholders, any legacy
 * {@code id} attribute, and every widget association keyed by the old id
 * are rewritten in one immutable layout edit, so nested regions, widgets,
 * CSS classes, and tree position are preserved exactly. Invalid, colliding,
 * unknown, or no-op renames return the same layout reference (so history
 * records nothing) — use {@link regionRenameIssue} to surface the reason.
 * Callers holding region-id-keyed UI state (tree/canvas selection) remap
 * it with {@link renameRegionInSelection} in the same commit.
 */
export function renameRegion(
  layout: PageTemplateLayout,
  oldId: string,
  newId: string,
): PageTemplateLayout {
  if (regionRenameIssue(layout, oldId, newId)) return layout;
  const from = oldId.trim();
  const to = newId.trim();
  if (from === to) return layout;
  const path = findRegionPathById(layout.rootRegion, from);
  if (path === null) return layout;
  const rootRegion = replaceRegionAtPath(layout.rootRegion, path, (region) =>
    renamedRegion(region, from, to),
  );
  if (rootRegion === layout.rootRegion) return layout;
  return {
    ...layout,
    rootRegion,
    regionWidgets: layout.regionWidgets.map((assoc) =>
      assoc.regionId === from ? { ...assoc, regionId: to } : assoc,
    ),
  };
}

/**
 * True when the region at {@code path} can be removed while leaving at least
 * one descendant region in the tree. Removing a subtree that contains the only
 * outer region would wipe the whole layout, so it is refused.
 */
export function canRemoveRegion(
  layout: PageTemplateLayout,
  path: readonly number[],
): boolean {
  if (path.length === 0) return false;
  const flat = flattenRegions(layout.rootRegion);
  const targetRow = flat.find((row) => samePath(row.path, path));
  if (!targetRow) return false;
  const removedIds = new Set<string>();
  collectRegionIdsBeneath(targetRow.region, removedIds);
  return flat.some((row) => !removedIds.has(row.region.regionId));
}

/**
 * Remove the region at {@code path} (and its descendant regions) along with
 * any widget associations for removed regions. Refuses to remove the last
 * remaining descendant region (including a sole outer region with children);
 * root itself cannot be removed.
 */
export function removeRegion(
  layout: PageTemplateLayout,
  path: readonly number[],
): PageTemplateLayout {
  if (!canRemoveRegion(layout, path)) return layout;
  const target = flattenRegions(layout.rootRegion).find((row) =>
    samePath(row.path, path),
  );
  if (!target) return layout;
  const removedIds = new Set<string>();
  collectRegionIdsBeneath(target.region, removedIds);
  const parentPath = path.slice(0, -1);
  const index = path[path.length - 1];
  const rootRegion = removeChildAtPath(layout.rootRegion, parentPath, index);
  return {
    ...layout,
    rootRegion,
    regionWidgets: layout.regionWidgets.filter(
      (assoc) => !removedIds.has(assoc.regionId),
    ),
  };
}

export function samePath(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function regionPathKey(path: readonly number[]): string {
  return path.join(".");
}

function updateWidgetsForRegion(
  layout: PageTemplateLayout,
  regionId: string,
  updater: (widgets: LayoutWidgetItem[]) => LayoutWidgetItem[],
): PageTemplateLayout {
  const existing = layout.regionWidgets.find(
    (assoc) => assoc.regionId === regionId,
  );
  const current = existing ? existing.widgets : [];
  const nextWidgets = updater(current.map(cloneWidgetItem));
  const others = layout.regionWidgets.filter(
    (assoc) => assoc.regionId !== regionId,
  );
  return {
    ...layout,
    regionWidgets:
      nextWidgets.length > 0
        ? [...others, { regionId, widgets: nextWidgets }]
        : others,
  };
}

export function widgetsForRegion(
  layout: PageTemplateLayout,
  regionId: string,
): LayoutWidgetItem[] {
  return layout.regionWidgets.find((assoc) => assoc.regionId === regionId)
    ?.widgets ?? [];
}

export function generateWidgetId(layout: PageTemplateLayout): string {
  const taken = new Set<string>();
  for (const assoc of layout.regionWidgets) {
    for (const widget of assoc.widgets) {
      if (widget.id && widget.id.trim()) taken.add(widget.id.trim());
    }
  }
  let candidate = "";
  do {
    // Positive numeric string matching server PSWidgetItem @MatchPattern
    // (legacy Design used Math.floor(Math.random() * 1e9)).
    candidate = String(
      Math.floor(Math.random() * 900_000_000) + 100_000_000,
    );
  } while (taken.has(candidate));
  return candidate;
}

export function addWidget(
  layout: PageTemplateLayout,
  regionId: string,
  definitionId: string,
): PageTemplateLayout {
  const widget: LayoutWidgetItem = {
    id: generateWidgetId(layout),
    definitionId: definitionId.trim(),
    name: "",
    description: "",
    properties: [],
    cssProperties: [],
  };
  return updateWidgetsForRegion(layout, regionId, (widgets) => [
    ...widgets,
    widget,
  ]);
}

export function removeWidget(
  layout: PageTemplateLayout,
  regionId: string,
  index: number,
): PageTemplateLayout {
  return updateWidgetsForRegion(layout, regionId, (widgets) =>
    widgets.filter((_widget, i) => i !== index),
  );
}

export function moveWidget(
  layout: PageTemplateLayout,
  regionId: string,
  index: number,
  delta: -1 | 1,
): PageTemplateLayout {
  return updateWidgetsForRegion(layout, regionId, (widgets) => {
    const target = index + delta;
    if (
      index < 0 ||
      index >= widgets.length ||
      target < 0 ||
      target >= widgets.length
    ) {
      return widgets;
    }
    const next = widgets.slice();
    const [moved] = next.splice(index, 1);
    if (moved) next.splice(target, 0, moved);
    return next;
  });
}

export function updateWidget(
  layout: PageTemplateLayout,
  regionId: string,
  index: number,
  updater: (widget: LayoutWidgetItem) => LayoutWidgetItem,
): PageTemplateLayout {
  return updateWidgetsForRegion(layout, regionId, (widgets) => {
    if (index < 0 || index >= widgets.length) return widgets;
    const next = widgets.slice();
    const current = next[index];
    if (!current) return widgets;
    next[index] = updater(current);
    return next;
  });
}

export type WidgetPropertyListName = "properties" | "cssProperties";

export function addWidgetProperty(
  layout: PageTemplateLayout,
  regionId: string,
  widgetIndex: number,
  list: WidgetPropertyListName,
): PageTemplateLayout {
  return updateWidget(layout, regionId, widgetIndex, (widget) => ({
    ...widget,
    [list]: [...widget[list], { name: "", valueJson: '""' }],
  }));
}

export function updateWidgetProperty(
  layout: PageTemplateLayout,
  regionId: string,
  widgetIndex: number,
  list: WidgetPropertyListName,
  propIndex: number,
  patch: Partial<LayoutPropertyRow>,
): PageTemplateLayout {
  return updateWidget(layout, regionId, widgetIndex, (widget) => ({
    ...widget,
    [list]: widget[list].map((row, i) =>
      i === propIndex ? { ...row, ...patch } : row,
    ),
  }));
}

export function removeWidgetProperty(
  layout: PageTemplateLayout,
  regionId: string,
  widgetIndex: number,
  list: WidgetPropertyListName,
  propIndex: number,
): PageTemplateLayout {
  return updateWidget(layout, regionId, widgetIndex, (widget) => ({
    ...widget,
    [list]: widget[list].filter((_row, i) => i !== propIndex),
  }));
}

const REGION_ID_RE = /^[A-Za-z][A-Za-z0-9_.-]*$/;

function regionIdIssue(rawId: string, seenIds: Set<string>): string | null {
  const id = (rawId || "").trim();
  if (!id) return "Region id is required.";
  if (!REGION_ID_RE.test(id)) {
    return `Region id '${id}' must start with a letter and use only letters, digits, '.', '_' or '-'.`;
  }
  if (seenIds.has(id.toLowerCase())) {
    return `Duplicate region id '${id}'.`;
  }
  seenIds.add(id.toLowerCase());
  return null;
}

function collectRegionIssues(
  layout: PageTemplateLayout,
  issues: LayoutValidationIssue[],
): Map<string, number[]> {
  const flat = flattenRegions(layout.rootRegion);
  if (flat.length === 0) {
    issues.push({
      path: [],
      scope: "root",
      message: "At least one region is required.",
    });
  }
  const rootChildRegions = layout.rootRegion.children.filter(
    (child) => child.kind === "region",
  ).length;
  if (rootChildRegions > 1) {
    issues.push({
      path: [],
      scope: "root",
      message: "Root region may contain at most one outer region.",
    });
  }
  const seenIds = new Set<string>();
  const regionPathById = new Map<string, number[]>();
  for (const row of flat) {
    if (!regionPathById.has(row.region.regionId)) {
      regionPathById.set(row.region.regionId, row.path);
    }
    const message = regionIdIssue(row.region.regionId, seenIds);
    if (message) {
      issues.push({ path: row.path, scope: "region", message });
    }
  }
  return regionPathById;
}

function isValidJson(raw: string): boolean {
  try {
    JSON.parse(raw);
    return true;
  } catch {
    return false;
  }
}

function propertyIssue(
  prop: LayoutPropertyRow,
  label: string,
  names: Set<string>,
): string | null {
  const propName = (prop.name || "").trim();
  if (!propName) {
    return `${label} property name is required.`;
  }
  if (names.has(propName)) {
    return `Duplicate ${label} property '${propName}'.`;
  }
  names.add(propName);
  if (!isValidJson(prop.valueJson)) {
    return `${label} property '${propName}' value must be valid JSON.`;
  }
  return null;
}

function validatePropertyList(
  rows: readonly LayoutPropertyRow[],
  label: string,
  path: number[],
  widgetIndex: number,
  issues: LayoutValidationIssue[],
): void {
  const names = new Set<string>();
  for (const prop of rows) {
    const message = propertyIssue(prop, label, names);
    if (message) {
      issues.push({ path, widgetIndex, scope: "widget", message });
    }
  }
}

function widgetDefinitionIssue(
  definitionId: string,
  knownWidgetIds?: ReadonlySet<string>,
): string | null {
  if (!definitionId) return "Widget definition is required.";
  if (
    knownWidgetIds &&
    knownWidgetIds.size > 0 &&
    !knownWidgetIds.has(definitionId)
  ) {
    return `Unknown widget definition '${definitionId}'.`;
  }
  return null;
}

function widgetNameIssue(
  name: string,
  nameCounts: ReadonlyMap<string, number>,
): string | null {
  if (!name) return null;
  if ((nameCounts.get(name) ?? 0) > 1) {
    return `Widget name '${name}' is already in use.`;
  }
  return null;
}

function validateOneWidget(
  widget: LayoutWidgetItem,
  path: number[],
  widgetIndex: number,
  knownWidgetIds: ReadonlySet<string> | undefined,
  nameCounts: ReadonlyMap<string, number>,
  issues: LayoutValidationIssue[],
): void {
  const definitionMessage = widgetDefinitionIssue(
    (widget.definitionId || "").trim(),
    knownWidgetIds,
  );
  if (definitionMessage) {
    issues.push({
      path,
      widgetIndex,
      scope: "widget",
      message: definitionMessage,
    });
  }
  const nameMessage = widgetNameIssue(
    (widget.name || "").trim(),
    nameCounts,
  );
  if (nameMessage) {
    issues.push({ path, widgetIndex, scope: "widget", message: nameMessage });
  }
  validatePropertyList(widget.properties, "Widget", path, widgetIndex, issues);
  validatePropertyList(
    widget.cssProperties,
    "CSS",
    path,
    widgetIndex,
    issues,
  );
}

function validateWidgetAssociations(
  layout: PageTemplateLayout,
  regionPathById: Map<string, number[]>,
  knownWidgetIds: ReadonlySet<string> | undefined,
  issues: LayoutValidationIssue[],
): void {
  // Count names first so every widget sharing a duplicate name is flagged
  // (both the edited widget and its namesake), not only later occurrences.
  const nameCounts = new Map<string, number>();
  for (const assoc of layout.regionWidgets) {
    for (const widget of assoc.widgets) {
      const name = (widget.name || "").trim();
      if (name) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
    }
  }
  for (const assoc of layout.regionWidgets) {
    const path = regionPathById.get(assoc.regionId) ?? [];
    if (!regionPathById.has(assoc.regionId)) {
      issues.push({
        path,
        scope: "region",
        message: `Widget associations reference unknown region '${assoc.regionId}'.`,
      });
    }
    assoc.widgets.forEach((widget, widgetIndex) =>
      validateOneWidget(
        widget,
        path,
        widgetIndex,
        knownWidgetIds,
        nameCounts,
        issues,
      ),
    );
  }
}

/**
 * Validate the editable layout before save:
 * area/region tree shape (non-empty valid unique ids, at most one outer
 * region under the root), widget definition ids (when catalog is known),
 * unique non-blank widget names (server rejects duplicates), and valid JSON
 * widget property values.
 */
export function validatePageTemplateLayout(
  layout: PageTemplateLayout,
  knownWidgetIds?: ReadonlySet<string>,
): LayoutValidationResult {
  const issues: LayoutValidationIssue[] = [];
  const regionPathById = collectRegionIssues(layout, issues);
  validateWidgetAssociations(layout, regionPathById, knownWidgetIds, issues);
  const ok = issues.length === 0;
  return {
    ok,
    message: ok
      ? ""
      : Array.from(new Set(issues.map((issue) => issue.message))).join(" "),
    issues,
  };
}

export function issuesForRegionPath(
  issues: readonly LayoutValidationIssue[],
  path: readonly number[],
): string[] {
  return issues
    .filter(
      (issue) =>
        issue.scope === "region" &&
        issue.widgetIndex == null &&
        samePath(issue.path, path),
    )
    .map((issue) => issue.message);
}

export function issuesForWidget(
  issues: readonly LayoutValidationIssue[],
  path: readonly number[],
  widgetIndex: number,
): string[] {
  return issues
    .filter(
      (issue) =>
        issue.scope === "widget" &&
        issue.widgetIndex === widgetIndex &&
        samePath(issue.path, path),
    )
    .map((issue) => issue.message);
}

/**
 * Visual-canvas selection + undo/redo history + dirty checks (Spec 998
 * T005–T006 / #8963). Pure immutable helpers over {@link PageTemplateLayout}:
 * every model updater already returns new objects without mutating its input,
 * so history entries can safely hold layout references.
 */

/** True when {@code layout} differs from the last loaded/saved baseline. */
export function isLayoutDirty(
  layout: PageTemplateLayout | null | undefined,
  baseline: PageTemplateLayout | null | undefined,
): boolean {
  if (!layout || !baseline) return false;
  return !layoutsEqual(layout, baseline);
}

export interface LayoutHistory {
  readonly past: readonly PageTemplateLayout[];
  readonly present: PageTemplateLayout;
  readonly future: readonly PageTemplateLayout[];
}

/** Maximum retained undo steps; oldest entries are dropped beyond this cap. */
export const MAX_LAYOUT_HISTORY = 100;

export function createLayoutHistory(
  initial: PageTemplateLayout,
): LayoutHistory {
  return { past: [], present: initial, future: [] };
}

export function canUndoLayoutHistory(history: LayoutHistory): boolean {
  return history.past.length > 0;
}

export function canRedoLayoutHistory(history: LayoutHistory): boolean {
  return history.future.length > 0;
}

/**
 * Record {@code next} as the new present. No-op edits (snapshot-equal to the
 * current present) return the same history reference so callers can skip
 * re-renders; a fresh edit always clears the redo future.
 */
export function pushLayoutHistory(
  history: LayoutHistory,
  next: PageTemplateLayout,
  maxPast: number = MAX_LAYOUT_HISTORY,
): LayoutHistory {
  if (layoutsEqual(history.present, next)) {
    return history;
  }
  const past = [...history.past, history.present];
  while (past.length > maxPast) {
    past.shift();
  }
  return { past, present: next, future: [] };
}

/**
 * Drop references to a deleted theme from every history snapshot
 * ({@code past}, {@code present}, {@code future}). Deleting a theme is an
 * installation-wide, irreversible catalog change, so undo/redo must not
 * restore a layout snapshot naming the deleted theme (#9822). Returns the
 * same history reference when no snapshot references the theme.
 */
export function clearThemeFromLayoutHistory(
  history: LayoutHistory,
  themeName: string,
): LayoutHistory {
  const clear = (layout: PageTemplateLayout): PageTemplateLayout =>
    layout.theme === themeName ? { ...layout, theme: "" } : layout;
  const present = clear(history.present);
  const past = history.past.map(clear);
  const future = history.future.map(clear);
  const changed =
    present !== history.present ||
    past.some((item, index) => item !== history.past[index]) ||
    future.some((item, index) => item !== history.future[index]);
  return changed ? { past, present, future } : history;
}

export function undoLayoutHistory(history: LayoutHistory): LayoutHistory {
  const previous = history.past[history.past.length - 1];
  if (!previous) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoLayoutHistory(history: LayoutHistory): LayoutHistory {
  const next = history.future[0];
  if (!next) return history;
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}

/**
 * Identity of a region or widget targeted from the visual canvas or tree.
 * Widget selections carry the widget's stable {@code id} when known so the
 * selection follows the widget across reorder/remove instead of silently
 * transferring to whichever widget lands at the same array index.
 */
export type LayoutCanvasSelection =
  | { readonly kind: "region"; readonly regionId: string }
  | {
      readonly kind: "widget";
      readonly regionId: string;
      readonly widgetIndex: number;
      readonly widgetId?: string;
    };

export function regionCanvasSelection(
  regionId: string,
): LayoutCanvasSelection {
  return { kind: "region", regionId };
}

export function widgetCanvasSelection(
  regionId: string,
  widgetIndex: number,
  widgetId?: string,
): LayoutCanvasSelection {
  return widgetId
    ? { kind: "widget", regionId, widgetIndex, widgetId }
    : { kind: "widget", regionId, widgetIndex };
}

/**
 * Remap a canvas selection after {@link renameRegion}: a selection on the
 * renamed region follows it to {@code newId} (widget selections keep their
 * widget index/id); any other selection — or {@code null} — is returned
 * unchanged so the active selection survives a rename atomically (#9570).
 */
export function renameRegionInSelection(
  selection: LayoutCanvasSelection | null,
  oldId: string,
  newId: string,
): LayoutCanvasSelection | null {
  if (!selection || selection.regionId !== oldId) return selection;
  return { ...selection, regionId: newId };
}

export function canvasSelectionsEqual(
  a: LayoutCanvasSelection | null | undefined,
  b: LayoutCanvasSelection | null | undefined,
): boolean {
  if (a == null || b == null) return a == null && b == null;
  if (a.kind !== b.kind || a.regionId !== b.regionId) return false;
  if (a.kind === "widget" && b.kind === "widget") {
    if (a.widgetId !== undefined || b.widgetId !== undefined) {
      return a.widgetId === b.widgetId;
    }
    return a.widgetIndex === b.widgetIndex;
  }
  return a.kind === "region" && b.kind === "region";
}

/**
 * Path of the region with {@code regionId} ({@code []} for the root region
 * itself), or {@code null} when no region carries that id.
 */
export function findRegionPathById(
  root: LayoutRegion,
  regionId: string,
): number[] | null {
  if (!regionId) return null;
  if (root.regionId === regionId) return [];
  const row = flattenRegions(root).find(
    (candidate) => candidate.region.regionId === regionId,
  );
  return row ? [...row.path] : null;
}

export interface ResolvedCanvasSelection {
  readonly path: number[];
  readonly widgetIndex?: number;
}

/**
 * Resolve a canvas selection against a concrete layout. Returns {@code null}
 * when the region (or widget index) no longer exists — e.g. after undo or
 * region removal — so views can drop stale highlights.
 */
export function resolveCanvasSelection(
  layout: PageTemplateLayout,
  selection: LayoutCanvasSelection,
): ResolvedCanvasSelection | null {
  const path = findRegionPathById(layout.rootRegion, selection.regionId);
  if (!path) return null;
  if (selection.kind === "region") {
    return { path };
  }
  const widgets = widgetsForRegion(layout, selection.regionId);
  if (selection.widgetId !== undefined) {
    const foundIndex = widgets.findIndex(
      (widget) => widget.id === selection.widgetId,
    );
    return foundIndex >= 0 ? { path, widgetIndex: foundIndex } : null;
  }
  if (
    selection.widgetIndex < 0 ||
    selection.widgetIndex >= widgets.length
  ) {
    return null;
  }
  return { path, widgetIndex: selection.widgetIndex };
}

/* -------------------------------------------------------------------------- */
/* Drag-and-drop region & widget mutations (Spec 998 T007/T008, #8964)        */
/* -------------------------------------------------------------------------- */

/** Split orientation for generated sibling/child regions. */
export type RegionSplitDirection = "horizontal" | "vertical";

/** Drop position relative to a target region on the layout canvas. */
export type RegionDropPosition = "before" | "after" | "inside";

function regionAtPath(
  root: LayoutRegion,
  path: readonly number[],
): LayoutRegion | null {
  let current: LayoutRegion = root;
  for (const index of path) {
    const child = current.children[index];
    if (!child || child.kind !== "region") return null;
    current = child.region;
  }
  return current;
}

/** True when {@code candidate} is {@code ancestor} itself or one of its descendants. */
function isPathWithin(
  ancestor: readonly number[],
  candidate: readonly number[],
): boolean {
  if (candidate.length < ancestor.length) return false;
  return samePath(candidate.slice(0, ancestor.length), ancestor);
}

function updateChildrenAtPath(
  root: LayoutRegion,
  parentPath: readonly number[],
  updater: (children: LayoutRegionChild[]) => LayoutRegionChild[],
): LayoutRegion {
  if (parentPath.length === 0) {
    return { ...root, children: updater(root.children.slice()) };
  }
  const [head, ...rest] = parentPath;
  const child = root.children[head];
  if (!child || child.kind !== "region") return root;
  const nextRegion = updateChildrenAtPath(child.region, rest, updater);
  if (nextRegion === child.region) return root;
  const nextChildren = root.children.slice();
  nextChildren[head] = { kind: "region", region: nextRegion };
  return { ...root, children: nextChildren };
}

/**
 * Rewrite {@code path} after the child at {@code parentPath/removedIndex} was
 * removed from the tree. Only sibling indexes at or below the removal parent
 * shift; unrelated branches keep their original path.
 */
function shiftPathAfterRemoval(
  path: readonly number[],
  parentPath: readonly number[],
  removedIndex: number,
): number[] {
  if (path.length <= parentPath.length) return path.slice();
  if (!samePath(path.slice(0, parentPath.length), parentPath)) {
    return path.slice();
  }
  const branchIndex = path[parentPath.length];
  if (branchIndex === undefined || branchIndex <= removedIndex) {
    return path.slice();
  }
  const shifted = path.slice();
  shifted[parentPath.length] = branchIndex - 1;
  return shifted;
}

function siblingRegionIndices(
  children: readonly LayoutRegionChild[],
): number[] {
  const indices: number[] = [];
  children.forEach((child, index) => {
    if (child.kind === "region") indices.push(index);
  });
  return indices;
}

/**
 * Rewrite the orientation token in a region startTag. The
 * {@code perc-horizontal}/{@code perc-vertical} class on a region's docker
 * div governs how ITS child regions lay out
 * ({@code .perc-horizontal > .perc-region { float: left }} in
 * {@code perc_template_layout.css}), so orientation must be applied to the
 * parent of the regions being arranged — never to a newly inserted sibling,
 * whose own docker only governs its own children.
 *
 * <p>For parser-produced templates the startTag holds ONLY the region's own
 * tag ({@code PSRegionParser} stores {@code elem.getStartTag()} alone) and
 * the docker div is the parent's first code child — e.g. container children
 * {@code [<div class="perc-vertical">, header, middle, footer, </div>]} (see
 * {@code Region.html}). {@link withDockerOrientationRegion} therefore orients
 * that code-child docker first and only falls back to this startTag rewrite
 * for regions whose markup carries the docker inside the startTag string
 * (created regions) or has no docker code child at all.
 */
function withDockerOrientation(
  startTag: string,
  direction: RegionSplitDirection,
): string {
  const from = direction === "horizontal" ? "perc-vertical" : "perc-horizontal";
  const to = direction === "horizontal" ? "perc-horizontal" : "perc-vertical";
  if (startTag.includes(from) || startTag.includes(to)) {
    return startTag.split(from).join(to);
  }
  // Parsed templates may carry a bare startTag (e.g. `<div id="container">`)
  // with no orientation token. The docker is the LAST div opened in the
  // startTag (child regions render inside it), so inject the token there;
  // without this a side-by-side split would silently stay stacked.
  const lastDiv = startTag.lastIndexOf("<div");
  if (lastDiv < 0) return startTag;
  const tagEnd = startTag.indexOf(">", lastDiv);
  if (tagEnd < 0) return startTag;
  const tag = startTag.slice(lastDiv, tagEnd + 1);
  const classMatch = /\bclass="([^"]*)"/.exec(tag);
  const orientedTag = classMatch
    ? tag.replace(classMatch[0], `class="${to} ${classMatch[1]}"`)
    : tag.replace(/<div/, `<div class="${to}"`);
  return startTag.slice(0, lastDiv) + orientedTag + startTag.slice(tagEnd + 1);
}

/**
 * Rewrite the orientation token of the first docker div in a code child's
 * template code. Returns {@code null} when the code contains no div carrying
 * a {@code perc-vertical}/{@code perc-horizontal} token (i.e. it is not a
 * docker), so callers can keep looking / fall back.
 */
function orientDockerMarkup(
  markup: string,
  direction: RegionSplitDirection,
): string | null {
  const from =
    direction === "horizontal" ? "perc-vertical" : "perc-horizontal";
  const to =
    direction === "horizontal" ? "perc-horizontal" : "perc-vertical";
  const divPattern = /<div\b[^>]*>/g;
  let match: RegExpExecArray | null;
  while ((match = divPattern.exec(markup)) !== null) {
    const tag = match[0];
    if (tag.includes(from) || tag.includes(to)) {
      const oriented = tag.split(from).join(to);
      return (
        markup.slice(0, match.index) +
        oriented +
        markup.slice(match.index + tag.length)
      );
    }
  }
  return null;
}

/**
 * Orient the SHARED PARENT region returned by a split/inside-drop. The real
 * docker for parser-produced templates is the parent's first code child
 * containing a docker div (see {@link withDockerOrientation}), so rewrite it
 * there and leave the region's own startTag untouched; only when no code
 * child carries a docker fall back to rewriting the parent startTag.
 */
function withDockerOrientationRegion(
  region: LayoutRegion,
  direction: RegionSplitDirection,
): LayoutRegion {
  for (let i = 0; i < region.children.length; i += 1) {
    const child = region.children[i];
    if (!child || child.kind !== "code") continue;
    const oriented = orientDockerMarkup(child.templateCode, direction);
    if (oriented === null) continue;
    if (oriented === child.templateCode) {
      // Docker already carries the requested orientation; do not fall
      // through to the startTag rewrite.
      return region;
    }
    const children = region.children.slice();
    children[i] = { kind: "code", templateCode: oriented };
    return { ...region, children };
  }
  return {
    ...region,
    startTag: withDockerOrientation(region.startTag, direction),
  };
}

/** Div-balance state carried across the code children scanned for a docker close. */
interface DockerCloseScan {
  depth: number;
  dockerDepth: number;
}

/** Index of a docker's balancing close tag within its code child. */
interface DockerCloseLocation {
  childIndex: number;
  closeStart: number;
}

function isDockerOrientationTag(tag: string): boolean {
  return tag.includes("perc-vertical") || tag.includes("perc-horizontal");
}

/**
 * Scan one code child's markup for the balancing close of the first docker
 * div, carrying {@code state} across code children. Returns the index of the
 * matching {@code </div>} in {@code markup}, or -1 when the close is in a
 * later child. Self-closing divs and non-region wrapper divs inside the
 * docker are counted so the balance stays exact; nested region subtrees are
 * separate children and carry their own tags.
 */
function dockerCloseIndexInMarkup(
  markup: string,
  state: DockerCloseScan,
): number {
  const divPattern = /<div\b[^>]*>|<\/div\s*>/g;
  let match: RegExpExecArray | null;
  while ((match = divPattern.exec(markup)) !== null) {
    const tag = match[0];
    if (tag.startsWith("</")) {
      if (state.dockerDepth < 0) continue;
      state.depth -= 1;
      if (state.depth === state.dockerDepth) return match.index;
      continue;
    }
    if (tag.endsWith("/>")) continue;
    if (state.dockerDepth < 0 && isDockerOrientationTag(tag)) {
      state.dockerDepth = state.depth;
    }
    state.depth += 1;
  }
  return -1;
}

/** Locate the balancing close of the first docker div code child. */
function findDockerClose(
  children: readonly LayoutRegionChild[],
): DockerCloseLocation | null {
  const state: DockerCloseScan = { depth: 0, dockerDepth: -1 };
  for (let i = 0; i < children.length; i += 1) {
    const current = children[i];
    if (!current || current.kind !== "code") continue;
    const closeStart = dockerCloseIndexInMarkup(current.templateCode, state);
    if (closeStart >= 0) return { childIndex: i, closeStart };
  }
  return null;
}

/**
 * Split the close's code child at {@code close.closeStart} and insert
 * {@code child} before the docker close, keeping any lead markup in its own
 * code child.
 */
function insertChildBeforeDockerClose(
  region: LayoutRegion,
  close: DockerCloseLocation,
  child: LayoutRegionChild,
): LayoutRegion {
  const closeChild = region.children[close.childIndex];
  if (!closeChild || closeChild.kind !== "code") {
    return { ...region, children: [...region.children, child] };
  }
  const beforeClose = closeChild.templateCode.slice(0, close.closeStart);
  const fromClose = closeChild.templateCode.slice(close.closeStart);
  const children: LayoutRegionChild[] = [
    ...region.children.slice(0, close.childIndex),
    ...(beforeClose
      ? [{ kind: "code", templateCode: beforeClose } as LayoutRegionChild]
      : []),
    child,
    { kind: "code", templateCode: fromClose } as LayoutRegionChild,
    ...region.children.slice(close.childIndex + 1),
  ];
  return { ...region, children };
}

/**
 * Insert {@code child} as the last child INSIDE {@code region}'s layout
 * docker and return the region. Parser-produced regions carry the docker as
 * code children — an opening docker div first, then region/code children,
 * then a trailing docker-close code child ({@code </div>}) — and both the
 * server writer ({@code PSRegionTreeWriter}) and the TS serializer
 * ({@code pageTemplateXml}) render children in order, so a plain append
 * lands the new region AFTER the docker close, i.e. outside the docker in
 * saved markup (nesting into a horizontal parent then never lays the child
 * side by side). Insert immediately before the docker's matching close
 * instead, splitting that close's code node when it shares the node with
 * preceding markup (an empty/coalesced docker, or trailing in-docker markup
 * before the close). Div balance is counted across code children only —
 * nested region subtrees carry their own start/end tags — so a non-region
 * wrapper div inside the docker does not steal the insertion point.
 * Regions with no docker code child (created regions carry their docker in
 * {@code startTag}/{@code endTag}, which render around every child) keep
 * the plain append.
 */
function withInsertedInsideRegionChild(
  region: LayoutRegion,
  child: LayoutRegionChild,
): LayoutRegion {
  // Locate the balancing close of the first docker div code child.
  const close = findDockerClose(region.children);
  if (!close) {
    // No docker code child (or no balanced close): children render inside
    // the region's own start/end tags, so appending is inside.
    return { ...region, children: [...region.children, child] };
  }
  return insertChildBeforeDockerClose(region, close, child);
}

/**
 * Build a default region for a split/child insert. The {@code horizontal}
 * orientation swaps the region's own docker class to {@code perc-horizontal}
 * (its children side by side); {@code vertical} keeps the stacked default
 * markup. Sibling arrangement is expressed on the shared parent instead —
 * see {@link withDockerOrientation} / {@link splitRegion}.
 */
export function createSplitRegion(
  regionId: string,
  direction: RegionSplitDirection,
): LayoutRegion {
  const region = createDefaultRegion(regionId);
  if (direction !== "horizontal") return region;
  return {
    ...region,
    startTag: region.startTag
      .replace("perc-vertical hspan_12", "perc-horizontal hspan_12")
      .replace('class=" perc-vertical "', 'class=" perc-horizontal "'),
  };
}

/** True when the region at {@code path} can be split into a generated sibling. */
export function canSplitRegion(
  layout: PageTemplateLayout,
  path: readonly number[],
): boolean {
  // Splitting an outer region under the root would create a second outer
  // region, which {@link validatePageTemplateLayout} rejects.
  if (path.length <= 1) return false;
  return regionAtPath(layout.rootRegion, path) !== null;
}

/**
 * Split the region at {@code path} by inserting a generated region next to it
 * under the same parent. Defaults to a side-by-side ({@code horizontal})
 * sibling inserted after the target.
 */
export function splitRegion(
  layout: PageTemplateLayout,
  path: readonly number[],
  direction: RegionSplitDirection = "horizontal",
  position: "before" | "after" = "after",
): PageTemplateLayout {
  if (!canSplitRegion(layout, path)) return layout;
  // The new sibling keeps the stacked default docker; the split direction
  // orients the SHARED PARENT, because `.perc-horizontal > .perc-region`
  // floats the parent's children side by side. Relabelling only the new
  // sibling left the saved template stacked for a "side by side" split.
  const sibling = createSplitRegion(
    nextRegionId(layout.rootRegion),
    "vertical",
  );
  const parentPath = path.slice(0, -1);
  const index = path[path.length - 1];
  if (index === undefined) return layout;
  const withSibling = updateChildrenAtPath(
    layout.rootRegion,
    parentPath,
    (children) => {
      const next = children.slice();
      next.splice(position === "before" ? index : index + 1, 0, {
        kind: "region",
        region: sibling,
      } as LayoutRegionChild);
      return next;
    },
  );
  const rootRegion = replaceRegionAtPath(withSibling, parentPath, (parent) =>
    withDockerOrientationRegion(parent, direction),
  );
  return { ...layout, rootRegion };
}

/** True when the region at {@code path} can move one sibling slot in {@code delta} direction. */
export function canReorderRegion(
  layout: PageTemplateLayout,
  path: readonly number[],
  delta: -1 | 1,
): boolean {
  if (path.length === 0) return false;
  const parentPath = path.slice(0, -1);
  const parent =
    parentPath.length === 0
      ? layout.rootRegion
      : regionAtPath(layout.rootRegion, parentPath);
  if (!parent) return false;
  const index = path[path.length - 1];
  if (index === undefined) return false;
  const target = parent.children[index];
  if (!target || target.kind !== "region") return false;
  const siblings = siblingRegionIndices(parent.children);
  const position = siblings.indexOf(index);
  if (position < 0) return false;
  const nextPosition = position + delta;
  return nextPosition >= 0 && nextPosition < siblings.length;
}

/**
 * Reorder the region at {@code path} among its sibling regions (swapping
 * positions with the adjacent region child in {@code delta} direction).
 * Non-region children keep their slots.
 */
export function reorderRegion(
  layout: PageTemplateLayout,
  path: readonly number[],
  delta: -1 | 1,
): PageTemplateLayout {
  if (!canReorderRegion(layout, path, delta)) return layout;
  const parentPath = path.slice(0, -1);
  const index = path[path.length - 1];
  if (index === undefined) return layout;
  const rootRegion = updateChildrenAtPath(
    layout.rootRegion,
    parentPath,
    (children) => {
      const siblings = siblingRegionIndices(children);
      const position = siblings.indexOf(index);
      const other = siblings[position + delta];
      if (other === undefined) return children;
      const next = children.slice();
      const first = next[index];
      const second = next[other];
      if (!first || !second) return children;
      next[index] = second;
      next[other] = first;
      return next;
    },
  );
  if (rootRegion === layout.rootRegion) return layout;
  return { ...layout, rootRegion };
}

/**
 * Path of the nearest previous sibling region under the same parent, or null
 * when the region is the first region child. Used for the keyboard "nest"
 * equivalent (nest into the previous sibling).
 */
export function previousSiblingRegionPath(
  layout: PageTemplateLayout,
  path: readonly number[],
): number[] | null {
  if (path.length === 0) return null;
  const parentPath = path.slice(0, -1);
  const parent =
    parentPath.length === 0
      ? layout.rootRegion
      : regionAtPath(layout.rootRegion, parentPath);
  if (!parent) return null;
  const index = path[path.length - 1];
  if (index === undefined) return null;
  for (let i = index - 1; i >= 0; i -= 1) {
    if (parent.children[i]?.kind === "region") {
      return [...parentPath, i];
    }
  }
  return null;
}

/**
 * True when the region at {@code fromPath} can be dropped on {@code toPath}.
 * {@code before}/{@code after} insert it as a sibling of the target;
 * {@code inside} nests it as the target's last child. Drops into the source's
 * own subtree, root-level sibling creation, and no-op drops are refused.
 */
export function canDropRegion(
  layout: PageTemplateLayout,
  fromPath: readonly number[],
  toPath: readonly number[],
  position: RegionDropPosition,
): boolean {
  if (fromPath.length === 0 || toPath.length === 0) return false;
  if (samePath(fromPath, toPath)) return false;
  if (isPathWithin(fromPath, toPath)) return false;
  const source = regionAtPath(layout.rootRegion, fromPath);
  const target = regionAtPath(layout.rootRegion, toPath);
  if (!source || !target) return false;
  const fromParent = fromPath.slice(0, -1);
  if (position === "inside") {
    // Already a direct child of the target: no-op.
    return !samePath(fromParent, toPath);
  }
  // Root may hold at most one outer region; refuse to add a second one.
  if (toPath.length <= 1) return false;
  if (samePath(fromParent, toPath.slice(0, -1))) {
    const fromIndex = fromPath[fromPath.length - 1];
    const toIndex = toPath[toPath.length - 1];
    if (fromIndex === undefined || toIndex === undefined) return false;
    if (position === "before" && fromIndex === toIndex - 1) return false;
    if (position === "after" && fromIndex === toIndex + 1) return false;
  }
  return true;
}

/**
 * Move the region subtree at {@code fromPath} relative to {@code toPath}:
 * {@code before}/{@code after} become its siblings, {@code inside} becomes its
 * last inside-docker child (before any trailing docker-close code child).
 * Region widget associations are keyed by region id and therefore travel
 * with the moved subtree.
 */
export function moveRegion(
  layout: PageTemplateLayout,
  fromPath: readonly number[],
  toPath: readonly number[],
  position: RegionDropPosition,
): PageTemplateLayout {
  if (!canDropRegion(layout, fromPath, toPath, position)) return layout;
  const source = regionAtPath(layout.rootRegion, fromPath);
  const fromIndex = fromPath[fromPath.length - 1];
  if (!source || fromIndex === undefined) return layout;
  const fromParent = fromPath.slice(0, -1);
  let rootRegion = removeChildAtPath(layout.rootRegion, fromParent, fromIndex);
  const targetPath = shiftPathAfterRemoval(toPath, fromParent, fromIndex);
  if (position === "inside") {
    // Insert before the target's docker-close code child (when present) so
    // the nested region renders INSIDE the docker in saved markup; a plain
    // append landed after `</div>` for parser-produced templates (#8998
    // round 3). nestRegion delegates here.
    const next = replaceRegionAtPath(rootRegion, targetPath, (region) =>
      withInsertedInsideRegionChild(region, {
        kind: "region",
        region: source,
      } as LayoutRegionChild),
    );
    if (next === rootRegion) return layout;
    rootRegion = next;
  } else {
    const parentPath = targetPath.slice(0, -1);
    const targetIndex = targetPath[targetPath.length - 1];
    if (targetIndex === undefined) return layout;
    const insertAt = position === "before" ? targetIndex : targetIndex + 1;
    const next = updateChildrenAtPath(rootRegion, parentPath, (children) => {
      const copy = children.slice();
      copy.splice(insertAt, 0, {
        kind: "region",
        region: source,
      } as LayoutRegionChild);
      return copy;
    });
    if (next === rootRegion) return layout;
    rootRegion = next;
  }
  return { ...layout, rootRegion };
}

/** True when the region at {@code fromPath} can be nested inside {@code targetPath}. */
export function canNestRegion(
  layout: PageTemplateLayout,
  fromPath: readonly number[],
  targetPath: readonly number[],
): boolean {
  return canDropRegion(layout, fromPath, targetPath, "inside");
}

/** Nest the region at {@code fromPath} as the last child of {@code targetPath}. */
export function nestRegion(
  layout: PageTemplateLayout,
  fromPath: readonly number[],
  targetPath: readonly number[],
): PageTemplateLayout {
  return moveRegion(layout, fromPath, targetPath, "inside");
}

/**
 * True when the region at {@code path} can be outdented into its grandparent
 * region (immediately after its parent). Refused for regions whose grandparent
 * would be the root (that would add a second outer region).
 */
export function canOutdentRegion(
  layout: PageTemplateLayout,
  path: readonly number[],
): boolean {
  if (path.length < 3) return false;
  return (
    regionAtPath(layout.rootRegion, path) !== null &&
    regionAtPath(layout.rootRegion, path.slice(0, -1)) !== null
  );
}

/** Move the region at {@code path} one level up, inserted after its parent. */
export function outdentRegion(
  layout: PageTemplateLayout,
  path: readonly number[],
): PageTemplateLayout {
  if (!canOutdentRegion(layout, path)) return layout;
  const parentPath = path.slice(0, -1);
  const grandparentPath = path.slice(0, -2);
  const source = regionAtPath(layout.rootRegion, path);
  const parentIndex = parentPath[parentPath.length - 1];
  const fromIndex = path[path.length - 1];
  if (!source || parentIndex === undefined || fromIndex === undefined) {
    return layout;
  }
  const withoutSource = removeChildAtPath(
    layout.rootRegion,
    parentPath,
    fromIndex,
  );
  const rootRegion = updateChildrenAtPath(
    withoutSource,
    grandparentPath,
    (children) => {
      const copy = children.slice();
      copy.splice(parentIndex + 1, 0, {
        kind: "region",
        region: source,
      } as LayoutRegionChild);
      return copy;
    },
  );
  return { ...layout, rootRegion };
}

/** True when a region id exists anywhere in the region tree. */
export function hasRegionId(
  layout: PageTemplateLayout,
  regionId: string,
): boolean {
  return flattenRegions(layout.rootRegion).some(
    (row) => row.region.regionId === regionId,
  );
}

/**
 * Move a widget between regions (or reorder within the same region) by index.
 * Moving to another region appends at the end unless {@code toIndex} is given
 * and drops an association that becomes empty.
 */
export function moveWidgetToRegion(
  layout: PageTemplateLayout,
  fromRegionId: string,
  fromIndex: number,
  toRegionId: string,
  toIndex?: number,
): PageTemplateLayout {
  const widget = widgetsForRegion(layout, fromRegionId)[fromIndex];
  if (!widget) return layout;
  if (!hasRegionId(layout, toRegionId)) return layout;
  if (fromRegionId === toRegionId) {
    if (toIndex === undefined || toIndex === fromIndex) return layout;
    return updateWidgetsForRegion(layout, fromRegionId, (widgets) => {
      const insertAt = Math.max(0, Math.min(toIndex, widgets.length - 1));
      if (insertAt === fromIndex) return widgets;
      const next = widgets.slice();
      const [moved] = next.splice(fromIndex, 1);
      if (!moved) return widgets;
      next.splice(insertAt, 0, moved);
      return next;
    });
  }
  const withoutSource = updateWidgetsForRegion(
    layout,
    fromRegionId,
    (widgets) => widgets.filter((_item, i) => i !== fromIndex),
  );
  return updateWidgetsForRegion(withoutSource, toRegionId, (widgets) => {
    const insertAt = Math.max(0, Math.min(toIndex ?? widgets.length, widgets.length));
    const next = widgets.slice();
    next.splice(insertAt, 0, cloneWidgetItem(widget));
    return next;
  });
}

/**
 * Build a deep copy of {@code source} ready to insert into {@code layout}
 * (#9370 duplicate, #9489 copy/paste): definition, description, and
 * property/cssProperty rows are cloned, the copy receives a fresh unique
 * widget id, and a non-blank source name is uniquified against every name
 * already present in the layout (the server rejects duplicate widget names
 * anywhere in the template).
 */
function prepareWidgetCopy(
  layout: PageTemplateLayout,
  source: LayoutWidgetItem,
): LayoutWidgetItem {
  const copy = cloneWidgetItem(source);
  copy.id = generateWidgetId(layout);
  const baseName = (copy.name ?? "").trim();
  if (baseName) {
    const taken = new Set<string>();
    for (const assoc of layout.regionWidgets) {
      for (const widget of assoc.widgets) {
        const name = (widget.name ?? "").trim();
        if (name) taken.add(name);
      }
    }
    if (taken.has(baseName)) {
      let suffix = 2;
      while (taken.has(`${baseName} ${suffix}`)) {
        suffix += 1;
      }
      copy.name = `${baseName} ${suffix}`;
    }
  }
  return copy;
}

/**
 * Duplicate a widget inside its region (#9370), inserted immediately
 * after the source. The copy clones definition, name, description, and
 * property/cssProperty rows (deep-copied), receives a fresh unique
 * widget id, and gets a layout-unique name when the source name is
 * non-blank. Unknown regions and bad indices return the layout unchanged.
 */
export function duplicateWidget(
  layout: PageTemplateLayout,
  regionId: string,
  index: number,
): PageTemplateLayout {
  const source = widgetsForRegion(layout, regionId)[index];
  if (!source || !hasRegionId(layout, regionId)) return layout;
  const copy = prepareWidgetCopy(layout, source);
  return updateWidgetsForRegion(layout, regionId, (widgets) => {
    const next = widgets.slice();
    next.splice(index + 1, 0, cloneWidgetItem(copy));
    return next;
  });
}

/**
 * Internal widget clipboard snapshot (#9489). {@code widget} is a deep
 * clone captured at copy time, so later edits or removal of the source
 * widget never mutate the clipboard; {@code sourceRegionId} remembers
 * where the widget was copied from so a paste with no (or a stale)
 * requested target can fall back to the source region.
 */
export interface WidgetClipboard {
  readonly widget: LayoutWidgetItem;
  readonly sourceRegionId: string;
}

/**
 * Copy the widget at {@code regionId}/{@code index} onto the internal
 * clipboard (#9489), or {@code null} for unknown regions/bad indices.
 */
export function copyWidgetToClipboard(
  layout: PageTemplateLayout,
  regionId: string,
  index: number,
): WidgetClipboard | null {
  const source = widgetsForRegion(layout, regionId)[index];
  if (!source || !hasRegionId(layout, regionId)) return null;
  return { widget: cloneWidgetItem(source), sourceRegionId: regionId };
}

/**
 * Resolve the region a paste should land in (#9489): the requested target
 * when it still exists in the layout, else the clipboard's source region
 * when that still exists, else {@code null} (paste is a no-op).
 */
export function resolveWidgetPasteRegionId(
  layout: PageTemplateLayout,
  clipboard: WidgetClipboard | null | undefined,
  requestedRegionId?: string | null,
): string | null {
  if (!clipboard) return null;
  if (requestedRegionId && hasRegionId(layout, requestedRegionId)) {
    return requestedRegionId;
  }
  if (
    clipboard.sourceRegionId &&
    hasRegionId(layout, clipboard.sourceRegionId)
  ) {
    return clipboard.sourceRegionId;
  }
  return null;
}

/**
 * Paste the clipboard widget into {@code targetRegionId} (#9489), falling
 * back to the clipboard's source region when the requested target is
 * missing/unknown (see {@link resolveWidgetPasteRegionId}). Every paste
 * prepares a fresh copy — new unique widget id and a layout-unique name —
 * with the copied definition, properties, and CSS properties intact, so
 * repeated pastes never collide. {@code insertIndex} (clamped to the
 * target region's widget list) overrides the default append-at-end
 * position. A null clipboard or unresolvable target returns the layout
 * unchanged. The result is an ordinary immutable layout edit, so it
 * flows through {@link LayoutHistory} undo/redo like every other edit.
 */
export function pasteWidgetFromClipboard(
  layout: PageTemplateLayout,
  clipboard: WidgetClipboard | null | undefined,
  targetRegionId?: string | null,
  insertIndex?: number,
): PageTemplateLayout {
  const regionId = resolveWidgetPasteRegionId(
    layout,
    clipboard,
    targetRegionId,
  );
  if (!regionId || !clipboard) return layout;
  const copy = prepareWidgetCopy(layout, clipboard.widget);
  return updateWidgetsForRegion(layout, regionId, (widgets) => {
    const next = widgets.slice();
    const at =
      insertIndex === undefined
        ? next.length
        : Math.max(0, Math.min(Math.trunc(insertIndex), next.length));
    next.splice(at, 0, cloneWidgetItem(copy));
    return next;
  });
}

/** Layout-editor keyboard actions behind Ctrl/Cmd chords (#9489). */
export type LayoutWidgetShortcutAction =
  | "duplicate"
  | "copy"
  | "paste"
  | "undo"
  | "redo";

/** Structural view of a keyboard event (#9489); a real {@code KeyboardEvent} satisfies it. */
export interface LayoutShortcutKeyboardEvent {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
}

/**
 * Structural view of a DOM event target for editable-field detection
 * (#9489). A real {@code HTMLElement} satisfies it; tests can pass plain
 * objects with {@code tagName}/{@code isContentEditable}/{@code closest}.
 */
export interface EditableKeyboardTargetLike {
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
  readonly closest?: (selector: string) => unknown;
}

/**
 * True when {@code target} is (or sits inside) a text-entry surface —
 * {@code <input>}, {@code <textarea>}, {@code <select>}, or any
 * {@code contentEditable} element — so layout shortcuts must never
 * intercept typing there (#9489). The {@code closest} probe also catches
 * descendants of a contentEditable host, whose own {@code isContentEditable}
 * is true but whose tag is a plain inline element.
 */
export function isEditableKeyboardTarget(
  target: EditableKeyboardTargetLike | null | undefined,
): boolean {
  if (!target) return false;
  if (target.isContentEditable === true) return true;
  const tag = (target.tagName ?? "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (typeof target.closest === "function") {
    try {
      return Boolean(
        target.closest(
          'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]',
        ),
      );
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Classify a keyboard event as a layout-editor shortcut (#9489): requires
 * Ctrl or Cmd, never fires with Alt held, and never fires from an editable
 * target (see {@link isEditableKeyboardTarget}) — native text undo/copy/
 * paste and browser chords (e.g. Alt+D in the address bar) keep working in
 * fields. {@code Ctrl/Cmd+D} duplicates, {@code Ctrl/Cmd+C} copies, and
 * {@code Ctrl/Cmd+V} pastes the selected/clipboard widget;
 * {@code Ctrl/Cmd+Z} undoes, {@code Ctrl/Cmd+Shift+Z} and
 * {@code Ctrl/Cmd+Y} redo. Shift blocks {@code d}/{@code c}/{@code v}/
 * {@code y} classification so browser chords such as
 * {@code Ctrl/Cmd+Shift+D} (bookmark all tabs) and
 * {@code Ctrl/Cmd+Shift+C} are never hijacked; Shift is retained only for
 * the {@code Ctrl/Cmd+Shift+Z} redo chord. Returns {@code null} for
 * anything else. Callers
 * must still only {@code preventDefault} when the action is currently
 * doable (a widget is selected / the clipboard resolves to a region), so
 * bare browser copy/bookmark chords are never hijacked with nothing to act
 * on.
 */
export function layoutWidgetShortcutAction(
  event: LayoutShortcutKeyboardEvent,
  target?: EditableKeyboardTargetLike | null,
): LayoutWidgetShortcutAction | null {
  if (!event.ctrlKey && !event.metaKey) return null;
  if (event.altKey) return null;
  if (isEditableKeyboardTarget(target)) return null;
  const key = (event.key ?? "").toLowerCase();
  // Shift-modified d/c/v/y chords are browser/OS chords — never hijack
  // them (e.g. Ctrl+Shift+D bookmark-all-tabs). Only Shift+Z (redo) keeps
  // its Shift modifier.
  if (key === "d") return event.shiftKey ? null : "duplicate";
  if (key === "c") return event.shiftKey ? null : "copy";
  if (key === "v") return event.shiftKey ? null : "paste";
  if (key === "z") return event.shiftKey ? "redo" : "undo";
  if (key === "y") return event.shiftKey ? null : "redo";
  return null;
}


/** Wire location of a widget resolved by its (client-generated) id. */
export interface WidgetLocation {
  regionId: string;
  widgetIndex: number;
  widget: LayoutWidgetItem;
}

/** Find a widget anywhere in the layout's region associations by id. */
export function locateWidget(
  layout: PageTemplateLayout,
  widgetId: string,
): WidgetLocation | null {
  if (!widgetId) return null;
  for (const assoc of layout.regionWidgets) {
    const widgetIndex = assoc.widgets.findIndex(
      (widget) => widget.id === widgetId,
    );
    if (widgetIndex >= 0) {
      const widget = assoc.widgets[widgetIndex];
      if (widget) {
        return { regionId: assoc.regionId, widgetIndex, widget };
      }
    }
  }
  return null;
}
