/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * TipTap table-properties editing for #5622 (slice #7450).
 *
 * <p>Third table-follow-on vertical: header {@code scope} assignment plus a
 * table-summary control in the table properties dialog, with axe gates
 * (extends the #7394 keyboard/a11y evidence and the #7448 caption dialog).
 * TinyMCE table dialogs expose header rows/columns and a summary; the
 * parity toolbar offered neither, so stored tables could ship a header row
 * of bare {@code <th>} cells and no accessible name.</p>
 *
 * <p>The properties ride on the table node, next to the #7448
 * {@code caption} attribute:</p>
 * <ul>
 *   <li>Header toggles convert the first row / first column between
 *       {@code td} and {@code th} (existing TipTap row model, one
 *       transaction), then stamp {@code scope}: first-row headers get
 *       {@code scope="col"}, first-column headers (below the first row) get
 *       {@code scope="row"}, the corner header (both on) gets
 *       {@code scope="col"} — the TinyMCE convention screen readers use to
 *       announce row/column position.</li>
 *   <li>The summary is a plain-text {@code summary} attribute that parses
 *       from {@code aria-label} (falling back to the legacy HTML
 *       {@code summary} attribute TinyMCE-era markup may carry) and
 *       serializes as {@code aria-label} — the announced accessible name.
 *       An empty summary removes it, mirroring the link/caption
 *       empty-removes contract.</li>
 * </ul>
 *
 * <p>Scope lives on {@code tableHeader} only: {@code td} never renders it
 * (invalid HTML), and converting a header back to a body cell drops it
 * naturally. Only direct-child rows/cells of the selected table are
 * touched, so nested tables keep their own headers and summaries.</p>
 */

import { type Editor } from "@tiptap/core";
import { TableHeader } from "@tiptap/extension-table";
import type { Node as PMNode, NodeType } from "@tiptap/pm/model";
import type { DOMOutputSpec } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { Mapping } from "@tiptap/pm/transform";
import type {
  Decoration,
  DecorationSource,
  EditorView,
  NodeView,
} from "@tiptap/pm/view";
import { TableMap } from "@tiptap/pm/tables";
import { CaptionableTable } from "./tiptapTableCaption";

/** Plain-text summary stored on the table node (TinyMCE-dialog parity). */
export const TABLE_SUMMARY_ATTR = "summary";

/** Header-cell scope values the properties dialog assigns. */
export const TABLE_SCOPE_COL = "col";
export const TABLE_SCOPE_ROW = "row";

/** Table-properties dialog values (one transaction per Apply). */
export interface TablePropertiesInput {
  /**
   * First row renders as header cells ({@code scope="col"}). {@code null}
   * leaves the row untouched, so a summary-only edit never destroys
   * pre-existing mixed headers the toggles cannot represent.
   */
  headerRow: boolean | null;
  /**
   * First column renders as header cells ({@code scope="row"}).
   * {@code null} leaves the column untouched.
   */
  headerColumn: boolean | null;
  /** Accessible name; empty removes it. */
  summary: string;
  /**
   * Opener-table document position captured when the properties dialog
   * opened (#7479). When a number, Apply resolves against that table
   * instead of the live selection, so moving the caret into another table
   * while the dialog is open cannot redirect the snapshot-delta Apply onto
   * the wrong table. The dialog keeps a raw capture current by mapping it
   * through every transaction while open and invalidates it when the
   * opener is deleted (#7490), so Apply never sees a shifted or
   * neighbor-aliased offset. Null/omitted keeps the live-selection
   * behavior for direct command callers.
   */
  tablePos?: number | null;
}

/** Live properties of the table enclosing the selection (always boolean). */
export interface TablePropertiesState {
  /** Every first-row cell is a header (corner row-scope lone header excluded). */
  headerRow: boolean;
  /** Every below-corner first-column cell is a header. */
  headerColumn: boolean;
  /** Accessible name. */
  summary: string;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tableProperties: {
      /**
       * Apply header-row/header-column/summary to the opener table (when
       * {@code tablePos} pins it, #7479) or the table enclosing the
       * selection in a single transaction (single undo step). Returns
       * false outside a table, on a stale pin, or when nothing changes.
       */
      applyTableProperties: (props: TablePropertiesInput) => ReturnType;
    };
  }
}

/**
 * Scoped header cell: the stock {@code tableHeader} schema plus a
 * {@code scope} attribute. Parses stored {@code scope} markup; renders the
 * attribute only for the two dialog values (anything else stays
 * unrendered, so hand markup never leaks junk onto the element).
 */
export const ScopedTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      scope: {
        default: null,
        parseHTML: (element) => element.getAttribute("scope"),
        renderHTML: (attributes) => {
          const scope = attributes.scope;
          return scope === TABLE_SCOPE_COL || scope === TABLE_SCOPE_ROW
            ? { scope }
            : {};
        },
      },
    };
  },
});

/** Table node position and node for the table enclosing the selection. */
function findTable(state: EditorState): { pos: number; node: PMNode } | null {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name === "table") {
      return { pos: $from.before(depth), node: $from.node(depth) };
    }
  }
  return null;
}

function readSummaryAttr(tableNode: PMNode): string {
  return String(tableNode.attrs[TABLE_SUMMARY_ATTR] ?? "");
}

/**
 * Read the {@code aria-label} accessible name, falling back to the legacy
 * HTML {@code summary} attribute TinyMCE-era markup may carry. Stored
 * output always normalizes to {@code aria-label}.
 */
function takeSummaryAttr(element: HTMLElement): string {
  const labelled = element.getAttribute("aria-label");
  if (labelled !== null && labelled.trim().length > 0) {
    return labelled;
  }
  return element.getAttribute("summary") ?? "";
}

/** Direct-child cell of the selected table (nested tables excluded). */
interface PositionedCell {
  pos: number;
  /** Logical grid rows/columns (span-aware): a multi-row/col cell owns its
   * top-left coordinate plus its covered rectangle, so rowspans never
   * misclassify the cells below. */
  rowIndex: number;
  cellIndex: number;
  bottom: number;
  right: number;
  node: PMNode;
}

/**
 * Collect the direct-child rows/cells of a table node with document
 * positions and span-aware logical coordinates. Only direct children are
 * walked (never cell content), so a nested table inside a cell is left
 * alone. Logical coordinates come from {@code TableMap}; when the map
 * cannot be built the physical order is used as a fallback.
 */
function collectDirectCells(
  tableNode: PMNode,
  tablePos: number,
): PositionedCell[] {
  let logicalOf: ((cellPos: number) => {
    top: number;
    left: number;
    bottom: number;
    right: number;
  }) | null = null;
  try {
    const map = TableMap.get(tableNode);
    // TableMap offsets run from the table content start (tablePos + 1),
    // matching $pos.pos - $pos.start(-1) at the call sites.
    const contentStart = tablePos + 1;
    logicalOf = (cellPos: number) => {
      const rect = map.findCell(cellPos - contentStart);
      return {
        top: rect.top,
        left: rect.left,
        bottom: rect.bottom,
        right: rect.right,
      };
    };
  } catch {
    logicalOf = null;
  }
  const cells: PositionedCell[] = [];
  let pos = tablePos + 1;
  tableNode.forEach((rowNode, _rowOffset, rowIndex) => {
    if (rowNode.type.name !== "tableRow") {
      pos += rowNode.nodeSize;
      return;
    }
    let cellPos = pos + 1;
    rowNode.forEach((cellNode, _cellOffset, cellIndex) => {
      if (
        cellNode.type.name === "tableCell" ||
        cellNode.type.name === "tableHeader"
      ) {
        const logical = logicalOf
          ? logicalOf(cellPos)
          : { top: rowIndex, left: cellIndex, bottom: rowIndex + 1, right: cellIndex + 1 };
        cells.push({
          pos: cellPos,
          rowIndex: logical.top,
          cellIndex: logical.left,
          bottom: logical.bottom,
          right: logical.right,
          node: cellNode,
        });
      }
      cellPos += cellNode.nodeSize;
    });
    pos += rowNode.nodeSize;
  });
  return cells;
}

/** Whether a cell node is a header cell. */
function isHeaderCell(cell: PositionedCell): boolean {
  return cell.node.type.name === "tableHeader";
}

/** Grid cell lookup by logical row/column (span-aware coverage). */
type GridCovering = (row: number, col: number) => PositionedCell | undefined;

/**
 * Whether every logical row-0 cell is a header. Corner-self coverage past
 * the corner (a colspan reaching into the row) is skipped — only
 * independently enabled cells past the corner vote. When nothing past the
 * corner is examined (single column or full-width colspan) the corner
 * alone decides: a column-claimed (row-scoped) corner is not a header row
 * (#7470).
 */
function rowReadsHeader(
  covering: GridCovering,
  width: number,
  corner: PositionedCell | undefined,
  cornerScope: string | null,
): boolean {
  if (width === 0) {
    return false;
  }
  let pastCorner = false;
  for (let col = 0; col < width; col += 1) {
    const cover = covering(0, col);
    if (
      col > 0 &&
      corner !== undefined &&
      cover !== undefined &&
      cover.pos === corner.pos
    ) {
      continue;
    }
    if (col > 0) {
      pastCorner = true;
    }
    if (cover === undefined || !isHeaderCell(cover)) {
      return false;
    }
  }
  if (!pastCorner) {
    return (
      corner !== undefined &&
      isHeaderCell(corner) &&
      cornerScope !== TABLE_SCOPE_ROW
    );
  }
  return true;
}

/**
 * Whether every logical column-0 cell below the corner is a header.
 * Corner-self coverage (a rowspan reaching down the column) is skipped —
 * only independently enabled cells below the corner vote. When nothing
 * below the corner is examined (full-height rowspan) the corner alone
 * decides: a row-claimed (column-scoped) corner is not an independently
 * enabled header column (#7470).
 */
function belowCornerReadsHeader(
  covering: GridCovering,
  height: number,
  corner: PositionedCell | undefined,
  cornerScope: string | null,
): boolean {
  let examined = false;
  for (let row = 1; row < height; row += 1) {
    const cover = covering(row, 0);
    if (
      corner !== undefined &&
      cover !== undefined &&
      cover.pos === corner.pos
    ) {
      continue;
    }
    examined = true;
    if (cover === undefined || !isHeaderCell(cover)) {
      return false;
    }
  }
  if (!examined) {
    return (
      corner !== undefined &&
      isHeaderCell(corner) &&
      cornerScope !== TABLE_SCOPE_COL
    );
  }
  return true;
}

/** Live header toggles of a collected table (prefill truth). */
function readLiveToggles(cells: PositionedCell[]): {
  headerRow: boolean;
  headerColumn: boolean;
} {
  let height = 0;
  let width = 0;
  for (const cell of cells) {
    height = Math.max(height, cell.bottom);
    width = Math.max(width, cell.right);
  }
  // Logical coverage (span-aware): a spanning corner covers cells of the
  // other axis, but that self-coverage never votes — only independently
  // enabled cells on the axis count. A fully spanned axis with no
  // independent cell falls back to the corner's own claim: a row-claimed
  // (column-scoped) corner is not an independently enabled header column,
  // and a column-claimed (row-scoped) corner is not an independently
  // enabled header row. Unscoped spanning corners keep the legacy
  // count-toward-the-toggle reading (#7470).
  const covering: GridCovering = (row, col) =>
    cells.find(
      (cell) =>
        row >= cell.rowIndex &&
        row < cell.bottom &&
        col >= cell.cellIndex &&
        col < cell.right,
    );
  const corner = covering(0, 0);
  const cornerScope = corner ? currentCellScope(corner) : null;
  // A lone corner with row scope is not a header row: the no-past-corner
  // tiebreak inside rowReadsHeader subsumes the old single-column
  // special case (a row-claimed corner alone never reads as a row).
  const headerRow = rowReadsHeader(covering, width, corner, cornerScope);
  // On multi-row tables the column reads every logical column-0 cell
  // (spans included, minus row-claimed corner coverage); on a single row
  // only a row-scoped corner counts, so row-only and column-only never
  // blur into each other in prefill.
  const headerColumn =
    height > 1
      ? belowCornerReadsHeader(covering, height, corner, cornerScope)
      : !headerRow &&
        corner !== undefined &&
        isHeaderCell(corner) &&
        cornerScope === TABLE_SCOPE_ROW;
  return { headerRow, headerColumn };
}

/** Whether a cell at (row, col) is managed by the header toggles. */
function isManagedCell(rowIndex: number, cellIndex: number): boolean {
  return rowIndex === 0 || cellIndex === 0;
}

/**
 * Wanted header state of a managed cell, or {@code null} when neither
 * toggle changed (leave the cell exactly as it is). The corner follows
 * an explicitly set toggle (either-on when both are set); when only one
 * changed, the unchanged side falls back to the live state so unchecking
 * one toggle never destroys the other's headers.
 */
function toggleFor(
  rowIndex: number,
  cellIndex: number,
  props: TablePropertiesInput,
  live: { headerRow: boolean; headerColumn: boolean },
): boolean | null {
  if (rowIndex === 0) {
    if (cellIndex > 0) {
      return props.headerRow;
    }
    const { headerRow, headerColumn } = props;
    if (headerRow !== null && headerColumn !== null) {
      return headerRow || headerColumn;
    }
    if (headerRow !== null) {
      return headerRow || live.headerColumn;
    }
    if (headerColumn !== null) {
      return headerColumn || live.headerRow;
    }
    return null;
  }
  return cellIndex === 0 ? props.headerColumn : null;
}

/** Whether an effective header axis claims the cell for scope refresh. */
function claimsAxis(
  rowIndex: number,
  cellIndex: number,
  headerRowEff: boolean,
  headerColEff: boolean,
): boolean {
  if (rowIndex === 0 && cellIndex === 0) {
    return headerRowEff || headerColEff;
  }
  if (rowIndex === 0) {
    return headerRowEff;
  }
  return headerColEff;
}

/**
 * Scope for a header at (row, col): the first row reads as columns, the
 * first column as rows; a corner owned by the column toggle alone reads
 * as a row. {@code headerRowEff} is the effective (explicit-or-live) row
 * toggle.
 */
function scopeFor(
  rowIndex: number,
  cellIndex: number,
  headerRowEff: boolean,
): string {
  if (rowIndex === 0 && (cellIndex > 0 || headerRowEff)) {
    return TABLE_SCOPE_COL;
  }
  return TABLE_SCOPE_ROW;
}

/**
 * Read the live properties of the table enclosing the selection.
 *
 * @param editor the mounted TipTap editor.
 * @returns the header toggles (every first-row cell a header / every
 *     first-column cell a header) plus the summary text, or {@code null}
 *     when the selection is not inside a table.
 */
export function getTablePropertiesState(
  editor: Editor,
): TablePropertiesState | null {
  const found = findTable(editor.state);
  if (!found) {
    return null;
  }
  const cells = collectDirectCells(found.node, found.pos);
  const { headerRow, headerColumn } = readLiveToggles(cells);
  return {
    headerRow,
    headerColumn,
    summary: readSummaryAttr(found.node),
  };
}

/**
 * Document position of the table enclosing the selection (#7479: the
 * properties dialog captures this at open alongside the toggle snapshot so
 * Apply can pin to the opener table). Null outside a table.
 */
export function getTablePos(editor: Editor): number | null {
  const found = findTable(editor.state);
  return found ? found.pos : null;
}

/**
 * Opener-table pin for the properties dialog (#7479): resolve the table at
 * the captured open position. Null when the position no longer holds a
 * table (deleted or replaced while the dialog was open) — the Apply then
 * refuses instead of wandering onto the live selection's table.
 */
function resolvePinnedTable(
  state: EditorState,
  tablePos: number,
): { pos: number; node: PMNode } | null {
  // Out-of-range pins (deleted table, shifted document) refuse: nodeAt
  // throws past the fragment end instead of returning null.
  if (
    !Number.isInteger(tablePos) ||
    tablePos < 0 ||
    tablePos > state.doc.content.size
  ) {
    return null;
  }
  let node: PMNode | null | undefined;
  try {
    node = state.doc.nodeAt(tablePos);
  } catch {
    return null;
  }
  if (!node || node.type.name !== "table") {
    return null;
  }
  return { pos: tablePos, node };
}

/**
 * Map an opener-table pin through one editor transaction mapping (#7490).
 *
 * <p>The dialog captures a raw document offset at open, but edits before
 * the opener table shift its position while the dialog stays open: mapping
 * keeps the pin on the opener so Apply still finds a table that exists.
 * Returns the mapped position, or null when the opener node is gone, so
 * the caller invalidates the pin and refuses the Apply instead of
 * accepting whatever neighboring table slid onto the old offset.</p>
 *
 * <p>Two anchors per step: the table start usually maps directly (inserts
 * before the opener, row inserts at its top). An attribute-only
 * replacement of the opener itself — {@code setNodeMarkup} with the same
 * type, the caption/summary path — reports the start as deleted even
 * though the table survives (ReplaceAroundStep consumes the node
 * boundary), while the first inner position maps through untouched. When
 * a step deletes only the start, the live inner mapping re-anchors the
 * pin instead of invalidating it; when a step deletes both, the opener
 * is gone.</p>
 *
 * <p>Steps map sequentially, re-anchoring per step: a multi-step
 * transaction (chained commands dispatch as one transaction) can delete
 * the start in one step and the inner anchor in another while the table
 * survives both — OR-ing deletion flags across the whole mapping would
 * falsely invalidate that pin. Callers still verify the final position
 * holds a table before writing.</p>
 *
 * @param tablePos the currently tracked pin (already mapped through all
 *     earlier transactions while the dialog was open).
 * @param mapping the just-dispatched transaction's mapping.
 */
export function mapPinnedTablePos(
  tablePos: number,
  mapping: Mapping,
): number | null {
  // Default association keeps an insert exactly at the pin on the opener
  // side (the mapped position stays the table start). Thread the pin
  // through the step maps in order, exactly as Mapping.mapResult does,
  // but rescue per offending step instead of combining deletion flags.
  let pin = tablePos;
  for (let i = mapping.from; i < mapping.to; i += 1) {
    const mapped = mapping.maps[i].mapResult(pin, 1);
    if (!mapped.deleted) {
      pin = mapped.pos;
      continue;
    }
    const rescue = mapping.maps[i].mapResult(pin + 1, 1);
    if (rescue.deleted) {
      return null;
    }
    pin = rescue.pos - 1;
  }
  return pin;
}

/**
 * Current dialog scope value of a cell (null when unset or unexpected).
 */
function currentCellScope(cell: PositionedCell): string | null {
  return cell.node.attrs.scope === TABLE_SCOPE_COL ||
    cell.node.attrs.scope === TABLE_SCOPE_ROW
    ? String(cell.node.attrs.scope)
    : null;
}

/**
 * Convert one managed cell toward the wanted header state, stamping the
 * dialog scope. Returns true when the transaction changed.
 */
function applyCellProperties(
  tx: Transaction,
  cell: PositionedCell,
  targetType: NodeType,
  wantScope: string | null,
): boolean {
  if (cell.node.type === targetType && currentCellScope(cell) === wantScope) {
    return false;
  }
  const attrs: Record<string, unknown> = { ...cell.node.attrs };
  if (wantScope === null) {
    delete attrs.scope;
  } else {
    attrs.scope = wantScope;
  }
  tx.setNodeMarkup(cell.pos, targetType, attrs);
  return true;
}

/** Per-cell inputs for one Apply step. */
interface CellApplyContext {
  headerType: NodeType;
  cellType: NodeType;
  props: TablePropertiesInput;
  live: { headerRow: boolean; headerColumn: boolean };
  headerRowEff: boolean;
  headerColEff: boolean;
}

/**
 * Apply one managed cell toward the wanted state. Untoggled rows/columns
 * keep their cell types exactly (a summary-only Apply must never destroy
 * mixed headers the toggles cannot show); an untouched header that still
 * lacks a scope (the parity insert ships bare headers) gets its
 * positional scope stamped only when an axis claims it — attribute-only,
 * no type change, explicit scopes never rewritten. Returns true when the
 * transaction changed.
 */
function applyCellToggle(
  tx: Transaction,
  cell: PositionedCell,
  ctx: CellApplyContext,
): boolean {
  const toggle = toggleFor(cell.rowIndex, cell.cellIndex, ctx.props, ctx.live);
  if (toggle === null) {
    if (
      cell.node.type === ctx.headerType &&
      currentCellScope(cell) === null &&
      claimsAxis(
        cell.rowIndex,
        cell.cellIndex,
        ctx.headerRowEff,
        ctx.headerColEff,
      )
    ) {
      return applyCellProperties(
        tx,
        cell,
        ctx.headerType,
        scopeFor(cell.rowIndex, cell.cellIndex, ctx.headerRowEff),
      );
    }
    return false;
  }
  const targetType = toggle ? ctx.headerType : ctx.cellType;
  const wantScope = toggle
    ? scopeFor(cell.rowIndex, cell.cellIndex, ctx.headerRowEff)
    : null;
  return applyCellProperties(tx, cell, targetType, wantScope);
}

/**
 * Apply header toggles + summary to the opener table in one transaction.
 * Without a {@code tablePos} pin the table enclosing the selection is used
 * (direct command callers); with a pin the captured opener table is used
 * even when the selection has since moved, and a stale pin (opener gone)
 * refuses instead of hitting another table. Header conversions keep
 * colspan/rowspan/alignment; only the type and the {@code scope} change.
 * Cells outside the first row/column are untouched.
 */
function applyProperties(
  state: EditorState,
  dispatch: ((tr: Transaction) => void) | undefined,
  props: TablePropertiesInput,
): boolean {
  const found =
    typeof props.tablePos === "number"
      ? resolvePinnedTable(state, props.tablePos)
      : findTable(state);
  if (!found) {
    return false;
  }
  const headerType = state.schema.nodes.tableHeader;
  const cellType = state.schema.nodes.tableCell;
  if (!headerType || !cellType) {
    return false;
  }
  const summary = props.summary.trim();
  const cells = collectDirectCells(found.node, found.pos);
  const live = readLiveToggles(cells);
  // Effective toggles for scope: an unchanged toggle keeps its live
  // meaning, so a column-only Apply stamps row scope on the corner.
  const ctx: CellApplyContext = {
    headerType,
    cellType,
    props,
    live,
    headerRowEff: props.headerRow ?? live.headerRow,
    headerColEff: props.headerColumn ?? live.headerColumn,
  };
  let tr: Transaction | null = null;
  let changed = false;
  for (const cell of cells) {
    if (!isManagedCell(cell.rowIndex, cell.cellIndex)) {
      continue;
    }
    tr ??= state.tr;
    changed = applyCellToggle(tr, cell, ctx) || changed;
  }
  if (readSummaryAttr(found.node) !== summary) {
    tr ??= state.tr;
    tr.setNodeMarkup(found.pos, undefined, {
      ...found.node.attrs,
      [TABLE_SUMMARY_ATTR]: summary,
    });
    changed = true;
  }
  if (!changed || tr === null) {
    return false;
  }
  if (dispatch) {
    dispatch(tr);
  }
  return true;
}

/**
 * Properties-aware table: the #7448 caption table plus the plain-text
 * {@code summary} attribute (accessible name) and the
 * {@code applyTableProperties} command. Parse reads
 * {@code aria-label} (legacy {@code summary} fallback); render emits the
 * summary as {@code aria-label} on the {@code <table>} element and never
 * as a table attribute.
 */
export const AccessibleTable = CaptionableTable.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      [TABLE_SUMMARY_ATTR]: {
        default: "",
        parseHTML: (element: HTMLElement) => takeSummaryAttr(element),
      },
    };
  },

  renderHTML({ node, HTMLAttributes }) {
    // The summary serializes as the accessible name, never as a table
    // attribute (same drop pattern as the caption attribute).
    const { [TABLE_SUMMARY_ATTR]: _dropped, ...tableAttributes } =
      HTMLAttributes as Record<string, unknown>;
    void _dropped;
    const rendered = this.parent?.({ node, HTMLAttributes: tableAttributes });
    const fallback: DOMOutputSpec = ["table", 0];
    const spec = rendered ?? fallback;
    const summary = readSummaryAttr(node);
    if (
      summary &&
      Array.isArray(spec) &&
      spec.length > 1 &&
      typeof spec[1] === "object" &&
      spec[1] !== null
    ) {
      (spec[1] as Record<string, unknown>)["aria-label"] = summary;
    }
    return spec;
  },

  addCommands() {
    return {
      ...this.parent?.(),
      applyTableProperties:
        (props: TablePropertiesInput) =>
        ({ state, dispatch }) => {
          return applyProperties(state, dispatch, props);
        },
    };
  },

  addNodeView() {
    const parentView = this.parent?.();
    if (!parentView) {
      return null;
    }
    return (props) => {
      const view = (
        parentView as unknown as (viewProps: typeof props) => TableViewLike
      )(props);
      syncSummaryName(view, props.node);
      const innerUpdate = view.update?.bind(view);
      view.update = (
        node: PMNode,
        decorations: readonly Decoration[],
        innerDecorations: DecorationSource,
      ): boolean => {
        const updated = innerUpdate
          ? innerUpdate(node, decorations, innerDecorations)
          : true;
        if (updated !== false) {
          syncSummaryName(view, node);
        }
        return updated;
      };
      return view;
    };
  },
});

/** Stock table view shape: the rendered {@code <table>} element. */
interface TableViewLike extends NodeView {
  table?: HTMLTableElement;
}

/**
 * Mirror the summary attribute onto the live {@code <table>} element (the
 * stock table view only renders static extension options, never node
 * attributes — same reason the caption needs its own view). View-only:
 * serialization goes through {@code renderHTML}, never this DOM.
 */
function syncSummaryName(view: TableViewLike, node: PMNode): void {
  const table = view.table;
  if (!table) {
    return;
  }
  const summary = readSummaryAttr(node);
  if (summary) {
    table.setAttribute("aria-label", summary);
  } else {
    table.removeAttribute("aria-label");
  }
}
