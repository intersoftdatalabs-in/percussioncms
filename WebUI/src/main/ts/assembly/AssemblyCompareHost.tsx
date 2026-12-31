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
 * React Assembly Compare view (spec 996 FR-008 / T012).
 *
 * <p>Compares two revisions of an assembled page: editable field values, slot
 * contents (added / removed / moved snippet ids), and the assembler render of
 * each revision side by side. Server: {@code GET
 * /services/assembly/revision-compare}. Replaces the legacy
 * {@code cm/app/compare.jsp} htmldiff window.</p>
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import {
  fetchAssemblyRevisionCompare,
  type AssemblyCompareField,
  type AssemblyCompareItem,
  type AssemblyCompareSlot,
  type AssemblyRevisionCompare,
} from "../api/contentExplorer/assemblyCompareApi";
import { withCmsContextPrefix } from "../api/paths";
import {
  currentRevisionId,
  fetchItemRevisions,
  type ItemRevisionsSummary,
} from "../api/contentExplorer/itemRevisionsApi";
import type { MenuAction } from "../api/contentExplorer/types";
import { SimpleCatalogTable } from "../components/CatalogTable";
import { message } from "../i18n/message";
import {
  loadAssemblyTemplates,
  templateOptionsFromMenus,
  type AssemblyTemplateOption,
} from "./AssemblyHost";
import { parsePositiveInt } from "./assemblyHostUrl";
import { DESIGN_MSG } from "../design/messages";
import {
  VIEWPORT_PRESETS,
  VIEWPORT_PRESET_IDS,
  resolveViewportPreset,
  type ViewportPresetId,
} from "../visualCanvas/viewportPresets";
import { diffInlineTokens, type InlineDiffSegment } from "./inlineTokenDiff";
import styles from "./AssemblyCompareHost.module.css";
import { ASSEMBLY_MSG } from "./messages";

type CompareTab = "fields" | "slots" | "rendered";
type FieldValueMode = "diff" | "raw";

export interface AssemblyCompareHostProps {
  loadCompare?: typeof fetchAssemblyRevisionCompare;
  loadTemplates?: (contentId: number) => Promise<MenuAction[]>;
  loadRevisions?: (contentId: number) => Promise<ItemRevisionsSummary>;
  onClose?: () => void;
  /**
   * Embedded in the page visual editor chrome (spec 998 T016): explicit ids
   * win over the URL query and the host keeps the page editor's document
   * title. {@code onClose} closes the embedded panel instead of a window.
   */
  embedded?: boolean;
  contentId?: number | null;
  templateId?: number | null;
}

function defaultLoadRevisions(contentId: number): Promise<ItemRevisionsSummary> {
  return fetchItemRevisions(String(contentId));
}

function defaultClose(): void {
  if (typeof window !== "undefined") {
    window.close();
  }
}

/**
 * Resolve a server preview URL to something an iframe may load in this app.
 * Relative paths are prefixed with the CMS context; absolute URLs are only
 * accepted when they stay on this origin (no foreign iframe target).
 */
export function resolveComparePreviewHref(previewUrl: string): string | null {
  const trimmed = previewUrl.trim();
  // Protocol-relative URLs bypass a naive same-origin check: reject them.
  if (!trimmed || trimmed.startsWith("//")) {
    return null;
  }
  const href = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : withCmsContextPrefix(trimmed.startsWith("/") ? trimmed : `/${trimmed}`);
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : null;
  try {
    const url = new URL(href, origin ?? "http://localhost");
    if (origin != null && url.origin !== origin) {
      return null;
    }
    // Exact assembler render path; a query/fragment mention is not enough.
    if (!url.pathname.toLowerCase().endsWith("/assembler/render")) {
      return null;
    }
  } catch {
    return null;
  }
  return href;
}

/** Revision ids newest-first from the summary, deduplicated. */
export function revisionIds(summary: ItemRevisionsSummary): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const rev of summary.revisions) {
    if (rev.revId > 0 && !seen.has(rev.revId)) {
      seen.add(rev.revId);
      out.push(rev.revId);
    }
  }
  out.sort((a, b) => b - a);
  return out;
}

/**
 * Default left/right revision pair: the requested ids when both exist,
 * otherwise the current revision on the right and the next older one on the
 * left.
 */
export function defaultRevisionPair(
  summary: ItemRevisionsSummary,
  requestedRev1: number | null,
  requestedRev2: number | null,
): { rev1: number | null; rev2: number | null } {
  const ids = revisionIds(summary);
  if (ids.length < 2) {
    return { rev1: null, rev2: null };
  }
  const current = currentRevisionId(summary);
  let right: number | null =
    requestedRev2 != null && ids.includes(requestedRev2)
      ? requestedRev2
      : ids.includes(current)
        ? current
        : ids[0] ?? null;
  const older = ids.filter((id) => right == null || id < right);
  let left =
    requestedRev1 != null && ids.includes(requestedRev1)
      ? requestedRev1
      : older.length > 0
        ? older[0]
        : (ids.find((id) => id !== right) ?? null);
  // A legacy link can supply only the first revision (often the current one);
  // never compare a revision with itself.
  if (right != null && left === right) {
    right = ids.find((id) => id !== left) ?? null;
  }
  if (left == null || right == null || left === right) {
    return { rev1: null, rev2: null };
  }
  return { rev1: left, rev2: right };
}

/** Published revision id from the summary, or {@code null} when unknown/never published. */
export function publishedRevisionId(
  summary: ItemRevisionsSummary | null,
): number | null {
  if (summary == null) {
    return null;
  }
  const published = summary.publishedRevision ?? 0;
  if (published <= 0) {
    return null;
  }
  return revisionIds(summary).includes(published) ? published : null;
}

export interface RevisionBadges {
  draft: boolean;
  published: boolean;
}

/** Draft / Published badge flags for a revision id in the summary. */
export function revisionBadges(
  summary: ItemRevisionsSummary | null,
  revId: number | null,
): RevisionBadges {
  if (summary == null || revId == null) {
    return { draft: false, published: false };
  }
  const published = publishedRevisionId(summary);
  return {
    draft: revId === currentRevisionId(summary),
    published: published != null && revId === published,
  };
}

export interface DraftPublishedPreset {
  enabled: boolean;
  /** Left (published) revision when enabled. */
  rev1: number | null;
  /** Right (draft/current) revision when enabled. */
  rev2: number | null;
  /** Inline explanation key when the preset is disabled. */
  reasonKey: string | null;
}

/**
 * One-click draft vs. published compare preset. Published is on the left (rev1,
 * base) and the current draft on the right (rev2, head) to match the base-then-head
 * default pair. Disabled with an inline reason when the item has fewer than two
 * revisions, was never published, the published revision is not in the revision
 * history, or draft and published are the same revision.
 */
export function draftPublishedPreset(
  summary: ItemRevisionsSummary | null,
): DraftPublishedPreset {
  if (summary == null) {
    return { enabled: false, rev1: null, rev2: null, reasonKey: null };
  }
  const ids = revisionIds(summary);
  if (ids.length < 2) {
    return {
      enabled: false,
      rev1: null,
      rev2: null,
      reasonKey: ASSEMBLY_MSG.COMPARE_NEEDS_TWO_REVISIONS,
    };
  }
  const reportedPublished = summary.publishedRevision ?? 0;
  if (reportedPublished <= 0) {
    return {
      enabled: false,
      rev1: null,
      rev2: null,
      reasonKey: ASSEMBLY_MSG.COMPARE_PRESET_NEVER_PUBLISHED,
    };
  }
  const published = publishedRevisionId(summary);
  if (published == null) {
    return {
      enabled: false,
      rev1: null,
      rev2: null,
      reasonKey: ASSEMBLY_MSG.COMPARE_PRESET_PUBLISHED_UNAVAILABLE,
    };
  }
  const current = currentRevisionId(summary);
  const draft = ids.includes(current) ? current : ids[0];
  if (draft === published) {
    return {
      enabled: false,
      rev1: null,
      rev2: null,
      reasonKey: ASSEMBLY_MSG.COMPARE_PRESET_SAME_REVISION,
    };
  }
  return { enabled: true, rev1: published, rev2: draft, reasonKey: null };
}

function compareErrorText(err: unknown): string {
  const detail = err instanceof Error ? err.message.trim() : "";
  const base = message(ASSEMBLY_MSG.COMPARE_FAILED);
  return detail ? `${base} ${detail}` : base;
}

function itemLabel(items: AssemblyCompareItem[], contentId: number): string {
  const found = items.find((item) => item.contentId === contentId);
  return found?.name?.trim() || `#${contentId}`;
}

function fieldCellValue(value: string): string {
  return value === "" ? "—" : value;
}

interface RevisionBadgeListProps {
  summary: ItemRevisionsSummary | null;
  revId: number | null;
  testId: string;
}

function RevisionBadgeList({
  summary,
  revId,
  testId,
}: RevisionBadgeListProps): React.ReactElement | null {
  const badges = revisionBadges(summary, revId);
  if (!badges.draft && !badges.published) {
    return null;
  }
  return (
    <span className={styles.badges} data-testid={testId}>
      {badges.draft ? (
        <span
          className={`${styles.badge} ${styles.badgeDraft}`}
          data-badge="draft"
          data-testid={`${testId}-draft`}
        >
          {message(ASSEMBLY_MSG.COMPARE_BADGE_DRAFT)}
        </span>
      ) : null}
      {badges.published ? (
        <span
          className={`${styles.badge} ${styles.badgePublished}`}
          data-badge="published"
          data-testid={`${testId}-published`}
        >
          {message(ASSEMBLY_MSG.COMPARE_BADGE_PUBLISHED)}
        </span>
      ) : null}
    </span>
  );
}

const VIEWPORT_LABEL_KEYS: Record<ViewportPresetId, string> = {
  desktop: DESIGN_MSG.LAYOUT_VIEWPORT_DESKTOP,
  tablet: DESIGN_MSG.LAYOUT_VIEWPORT_TABLET,
  mobile: DESIGN_MSG.LAYOUT_VIEWPORT_MOBILE,
  custom: DESIGN_MSG.LAYOUT_VIEWPORT_CUSTOM,
};

/**
 * Render one side of a changed field value. Segments are emitted as React
 * text nodes inside {@code del}/{@code ins}/{@code span} elements — never via
 * {@code dangerouslySetInnerHTML} — so field values containing HTML or script
 * markup stay inert text (#9710).
 */
function FieldValueCell({
  value,
  segments,
  mode,
  side,
  testId,
}: {
  value: string;
  segments: readonly InlineDiffSegment[] | null;
  mode: FieldValueMode;
  side: "left" | "right";
  testId: string;
}): React.ReactElement {
  if (value === "") {
    return (
      <span data-testid={testId} data-diff-mode={mode}>
        {fieldCellValue(value)}
      </span>
    );
  }
  if (segments == null) {
    return (
      <span data-testid={testId} data-diff-mode="raw">
        {value}
      </span>
    );
  }
  return (
    <span data-testid={testId} data-diff-mode="diff">
      {segments.map((segment, index) => {
        if (segment.kind === "removed") {
          return (
            <del
              key={`${side}-${index}`}
              className={styles.tokenRemoved}
              data-diff="removed"
            >
              {segment.text}
            </del>
          );
        }
        if (segment.kind === "added") {
          return (
            <ins
              key={`${side}-${index}`}
              className={styles.tokenAdded}
              data-diff="added"
            >
              {segment.text}
            </ins>
          );
        }
        return <React.Fragment key={`${side}-${index}`}>{segment.text}</React.Fragment>;
      })}
    </span>
  );
}

interface SlotListProps {
  side: "left" | "right";
  items: AssemblyCompareItem[];
  flagged: Set<number>;
  flagLabel: string;
  testId: string;
}

function SlotList({
  side,
  items,
  flagged,
  flagLabel,
  testId,
}: SlotListProps): React.ReactElement {
  return (
    <div className={styles.slotColumn} data-testid={testId} data-side={side}>
      {items.length === 0 ? (
        <span className={styles.emptyCell}>—</span>
      ) : (
        <ol className={styles.slotItems}>
          {items.map((item, index) => {
            const flaggedItem = flagged.has(item.contentId);
            return (
              <li
                key={`${side}-${index}-${item.contentId}`}
                data-testid={`${testId}-item-${item.contentId}`}
                data-flagged={flaggedItem ? "true" : "false"}
                className={flaggedItem ? styles.flaggedItem : undefined}
                title={flaggedItem ? `${item.name} (${flagLabel})` : item.name}
              >
                <span className={styles.itemName}>{item.name}</span>
                <span className={styles.itemId}>{item.contentId}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

interface SlotGroupProps {
  slot: AssemblyCompareSlot;
  rev1: number;
  rev2: number;
  revisionsSummary: ItemRevisionsSummary | null;
}

function SlotGroup({
  slot,
  rev1,
  rev2,
  revisionsSummary,
}: SlotGroupProps): React.ReactElement {
  const added = new Set(slot.added);
  const removed = new Set(slot.removed);
  const summary = [
    slot.added.length > 0
      ? `${message(ASSEMBLY_MSG.COMPARE_SLOT_ADDED)} ${slot.added
          .map((id) => itemLabel(slot.rightItems, id))
          .join(", ")}`
      : null,
    slot.removed.length > 0
      ? `${message(ASSEMBLY_MSG.COMPARE_SLOT_REMOVED)} ${slot.removed
          .map((id) => itemLabel(slot.leftItems, id))
          .join(", ")}`
      : null,
    slot.moved.length > 0
      ? `${message(ASSEMBLY_MSG.COMPARE_SLOT_MOVED)} ${slot.moved
          .map((id) => itemLabel(slot.rightItems, id))
          .join(", ")}`
      : null,
    slot.retemplated.length > 0
      ? `${message(ASSEMBLY_MSG.COMPARE_SLOT_RETEMPLATED)} ${slot.retemplated
          .map((id) => itemLabel(slot.rightItems, id))
          .join(", ")}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <section
      className={styles.slotGroup}
      data-testid={`assembly-compare-slot-${slot.slotId}`}
      data-changed={slot.changed ? "true" : "false"}
    >
      <header className={styles.slotHeader}>
        <strong>{slot.label || slot.name}</strong>
        <span className={styles.slotStatus}>
          {slot.changed
            ? (summary || message(ASSEMBLY_MSG.COMPARE_CHANGED))
            : message(ASSEMBLY_MSG.COMPARE_SLOT_UNCHANGED)}
        </span>
      </header>
      <div className={styles.slotColumns}>
        <div>
          <div className={styles.slotColumnLabel}>
            <span>{`${message(ASSEMBLY_MSG.COMPARE_REV1)} ${rev1}`}</span>
            <RevisionBadgeList
              summary={revisionsSummary}
              revId={rev1}
              testId={`assembly-compare-slot-${slot.slotId}-rev1-badge`}
            />
          </div>
          <SlotList
            side="left"
            items={slot.leftItems}
            flagged={removed}
            flagLabel={message(ASSEMBLY_MSG.COMPARE_SLOT_REMOVED)}
            testId={`assembly-compare-slot-${slot.slotId}-left`}
          />
        </div>
        <div>
          <div className={styles.slotColumnLabel}>
            <span>{`${message(ASSEMBLY_MSG.COMPARE_REV2)} ${rev2}`}</span>
            <RevisionBadgeList
              summary={revisionsSummary}
              revId={rev2}
              testId={`assembly-compare-slot-${slot.slotId}-rev2-badge`}
            />
          </div>
          <SlotList
            side="right"
            items={slot.rightItems}
            flagged={added}
            flagLabel={message(ASSEMBLY_MSG.COMPARE_SLOT_ADDED)}
            testId={`assembly-compare-slot-${slot.slotId}-right`}
          />
        </div>
      </div>
    </section>
  );
}

function CompareFrame({
  href,
  title,
  testId,
  width,
  height,
  viewportId,
}: {
  href: string | null;
  title: string;
  testId: string;
  width: number;
  height: number | undefined;
  viewportId: ViewportPresetId;
}): React.ReactElement {
  if (href == null) {
    return (
      <div className={styles.frameMissing} data-testid={`${testId}-missing`}>
        {message(ASSEMBLY_MSG.COMPARE_FAILED)}
      </div>
    );
  }
  return (
    <div
      className={styles.frameScroll}
      data-testid={`${testId}-scroll`}
      data-viewport={viewportId}
      data-viewport-width={String(width)}
    >
      <iframe
        className={styles.previewFrame}
        data-testid={testId}
        data-viewport={viewportId}
        data-viewport-width={String(width)}
        data-viewport-height={height != null ? String(height) : ""}
        style={{
          width: `${width}px`,
          maxWidth: "none",
          ...(height != null ? { height: `${height}px` } : {}),
        }}
        title={title}
        src={href}
      />
    </div>
  );
}

export function AssemblyCompareHost({
  loadCompare = fetchAssemblyRevisionCompare,
  loadTemplates = loadAssemblyTemplates,
  loadRevisions = defaultLoadRevisions,
  onClose = defaultClose,
  embedded = false,
  contentId: contentIdProp,
  templateId: templateIdProp,
}: AssemblyCompareHostProps = {}): React.ReactElement {
  const [params] = useSearchParams();
  const urlContentId = parsePositiveInt(params.get("contentId"));
  const urlTemplateId = parsePositiveInt(params.get("templateId"));
  const contentId = contentIdProp !== undefined ? contentIdProp : urlContentId;
  const requestedTemplateId =
    templateIdProp !== undefined ? templateIdProp : urlTemplateId;
  const requestedRev1 = parsePositiveInt(params.get("rev1"));
  const requestedRev2 = parsePositiveInt(params.get("rev2"));

  const [templates, setTemplates] = useState<AssemblyTemplateOption[]>([]);
  const [templateId, setTemplateId] = useState<number | null>(null);
  const [revisions, setRevisions] = useState<ItemRevisionsSummary | null>(null);
  const [rev1, setRev1] = useState<number | null>(null);
  const [rev2, setRev2] = useState<number | null>(null);
  const [compare, setCompare] = useState<AssemblyRevisionCompare | null>(null);
  const [tab, setTab] = useState<CompareTab>("fields");
  const [changedOnly, setChangedOnly] = useState(false);
  const [valueMode, setValueMode] = useState<FieldValueMode>("diff");
  /**
   * Rendered-tab responsive viewport (#9710): preset widths from the shared
   * {@code visualCanvas/viewportPresets} catalog (Desktop by default) size
   * both compare iframes identically. An invalid custom width keeps the last
   * valid frame width and surfaces the cataloged invalid-width notice.
   */
  const [viewportId, setViewportId] = useState<ViewportPresetId>("desktop");
  const [customWidth, setCustomWidth] = useState("");
  const [loading, setLoading] = useState<boolean>(contentId != null);
  const [errorKey, setErrorKey] = useState<string | null>(
    contentId == null ? ASSEMBLY_MSG.MISSING_ITEM : null,
  );
  const [compareError, setCompareError] = useState<string | null>(null);

  useEffect(() => {
    if (!embedded) {
      document.title = message(ASSEMBLY_MSG.COMPARE_TITLE);
    }
  }, [embedded]);

  useEffect(() => {
    if (contentId == null) {
      setLoading(false);
      setErrorKey(ASSEMBLY_MSG.MISSING_ITEM);
      return;
    }
    let cancelled = false;
    setErrorKey(null);
    void (async () => {
      try {
        const menus = await loadTemplates(contentId);
        if (cancelled) {
          return;
        }
        const options = templateOptionsFromMenus(menus);
        setTemplates(options);
        if (requestedTemplateId != null && options.length > 0) {
          const found = options.some((o) => o.id === requestedTemplateId);
          if (!found) {
            setTemplateId(null);
            setErrorKey(ASSEMBLY_MSG.TEMPLATE_MISMATCH);
            setLoading(false);
            return;
          }
          setTemplateId(requestedTemplateId);
          return;
        }
        setTemplateId(options[0]?.id ?? null);
        if (options.length === 0) {
          setErrorKey(ASSEMBLY_MSG.NO_TEMPLATE);
          setLoading(false);
        }
      } catch {
        if (cancelled) {
          return;
        }
        setTemplates([]);
        setTemplateId(null);
        setErrorKey(ASSEMBLY_MSG.NO_TEMPLATE);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contentId, requestedTemplateId, loadTemplates]);

  useEffect(() => {
    if (contentId == null) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const summary = await loadRevisions(contentId);
        if (cancelled) {
          return;
        }
        setRevisions(summary);
        const pair = defaultRevisionPair(summary, requestedRev1, requestedRev2);
        setRev1(pair.rev1);
        setRev2(pair.rev2);
        if (revisionIds(summary).length < 2) {
          setErrorKey(ASSEMBLY_MSG.COMPARE_NEEDS_TWO_REVISIONS);
          setLoading(false);
        }
      } catch {
        if (cancelled) {
          return;
        }
        setRevisions(null);
        setErrorKey(ASSEMBLY_MSG.COMPARE_FAILED);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contentId, requestedRev1, requestedRev2, loadRevisions]);

  useEffect(() => {
    if (
      contentId == null ||
      templateId == null ||
      rev1 == null ||
      rev2 == null
    ) {
      // A cleared picker must not leave the previous diff on screen.
      setCompare(null);
      setCompareError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setCompare(null);
    setCompareError(null);
    void (async () => {
      try {
        const payload = await loadCompare(contentId, templateId, rev1, rev2);
        if (cancelled) {
          return;
        }
        setCompare(payload);
        setLoading(false);
      } catch (err: unknown) {
        if (cancelled) {
          return;
        }
        setCompare(null);
        setCompareError(compareErrorText(err));
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contentId, templateId, rev1, rev2, loadCompare]);

  const revisionOptions = useMemo(
    () => (revisions == null ? [] : revisionIds(revisions)),
    [revisions],
  );
  const preset = useMemo(() => draftPublishedPreset(revisions), [revisions]);

  const onSwap = useCallback(() => {
    setRev1(rev2);
    setRev2(rev1);
  }, [rev1, rev2]);

  const onCompareDraftPublished = useCallback(() => {
    if (!preset.enabled || preset.rev1 == null || preset.rev2 == null) {
      return;
    }
    setRev1(preset.rev1);
    setRev2(preset.rev2);
    setErrorKey((current) => (templateId == null ? current : null));
  }, [preset, templateId]);

  const visibleFields = useMemo(() => {
    const rows = compare?.fields ?? [];
    return changedOnly ? rows.filter((row) => row.changed) : rows;
  }, [compare, changedOnly]);

  const resolvedViewport = useMemo(
    () => resolveViewportPreset(viewportId, customWidth),
    [viewportId, customWidth],
  );
  // The ref only advances on a valid resolution, mirroring AssemblyHost.
  const lastValidWidthRef = useRef<number>(VIEWPORT_PRESETS.desktop.width);
  useEffect(() => {
    if (resolvedViewport != null) {
      lastValidWidthRef.current = resolvedViewport.width;
    }
  }, [resolvedViewport]);
  const frameWidth = resolvedViewport?.width ?? lastValidWidthRef.current;
  const frameHeight = resolvedViewport?.height;
  const viewportInvalid = viewportId === "custom" && resolvedViewport == null;

  const leftHref = resolveComparePreviewHref(compare?.leftPreviewUrl ?? "");
  const rightHref = resolveComparePreviewHref(compare?.rightPreviewUrl ?? "");

  if (contentId == null) {
    return (
      <div className={styles.root} data-testid="assembly-compare">
        <div className={styles.error} data-testid="assembly-compare-error" role="alert">
          {message(ASSEMBLY_MSG.MISSING_ITEM)}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.root} data-testid="assembly-compare">
      <header className={styles.bar}>
        <span className={styles.title}>
          {message(ASSEMBLY_MSG.COMPARE_TITLE)}
        </span>
        <span className={styles.contentId} data-testid="assembly-compare-content-id">
          {contentId}
        </span>
        <label className={styles.field}>
          <span>{message(ASSEMBLY_MSG.TEMPLATE_LABEL)}</span>
          <select
            data-testid="assembly-compare-template"
            value={templateId ?? ""}
            onChange={(e) => {
              const next = parsePositiveInt(e.target.value);
              setTemplateId(next);
              setErrorKey((current) =>
                current === ASSEMBLY_MSG.TEMPLATE_MISMATCH ||
                current === ASSEMBLY_MSG.NO_TEMPLATE
                  ? null
                  : current,
              );
            }}
          >
            <option value="">—</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span>{message(ASSEMBLY_MSG.COMPARE_REV1)}</span>
          <select
            data-testid="assembly-compare-rev1"
            value={rev1 ?? ""}
            onChange={(e) => {
              setRev1(parsePositiveInt(e.target.value));
              setErrorKey((current) => (templateId == null ? current : null));
            }}
          >
            <option value="">—</option>
            {revisionOptions.map((id) => (
              <option key={`rev1-${id}`} value={id}>
                {id}
              </option>
            ))}
          </select>
          <RevisionBadgeList
            summary={revisions}
            revId={rev1}
            testId="assembly-compare-rev1-badge"
          />
        </label>
        <label className={styles.field}>
          <span>{message(ASSEMBLY_MSG.COMPARE_REV2)}</span>
          <select
            data-testid="assembly-compare-rev2"
            value={rev2 ?? ""}
            onChange={(e) => {
              setRev2(parsePositiveInt(e.target.value));
              setErrorKey((current) => (templateId == null ? current : null));
            }}
          >
            <option value="">—</option>
            {revisionOptions.map((id) => (
              <option key={`rev2-${id}`} value={id}>
                {id}
              </option>
            ))}
          </select>
          <RevisionBadgeList
            summary={revisions}
            revId={rev2}
            testId="assembly-compare-rev2-badge"
          />
        </label>
        <button
          type="button"
          className={styles.button}
          data-testid="assembly-compare-preset-draft-published"
          disabled={!preset.enabled}
          aria-describedby={
            preset.reasonKey != null ? "assembly-compare-preset-reason" : undefined
          }
          onClick={onCompareDraftPublished}
        >
          {message(ASSEMBLY_MSG.COMPARE_PRESET)}
        </button>
        {preset.reasonKey != null ? (
          <span
            id="assembly-compare-preset-reason"
            className={styles.presetReason}
            data-testid="assembly-compare-preset-reason"
          >
            {message(preset.reasonKey)}
          </span>
        ) : null}
        <button
          type="button"
          className={styles.button}
          data-testid="assembly-compare-swap"
          onClick={onSwap}
        >
          {message(ASSEMBLY_MSG.COMPARE_SWAP)}
        </button>
        <div className={styles.tabs} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "fields"}
            data-testid="assembly-compare-tab-fields"
            className={tab === "fields" ? styles.tabActive : styles.tab}
            onClick={() => setTab("fields")}
          >
            {message(ASSEMBLY_MSG.COMPARE_TAB_FIELDS)}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "slots"}
            data-testid="assembly-compare-tab-slots"
            className={tab === "slots" ? styles.tabActive : styles.tab}
            onClick={() => setTab("slots")}
          >
            {message(ASSEMBLY_MSG.COMPARE_TAB_SLOTS)}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "rendered"}
            data-testid="assembly-compare-tab-rendered"
            className={tab === "rendered" ? styles.tabActive : styles.tab}
            onClick={() => setTab("rendered")}
          >
            {message(ASSEMBLY_MSG.COMPARE_TAB_RENDERED)}
          </button>
        </div>
        <button
          type="button"
          className={styles.button}
          data-testid="assembly-compare-close"
          onClick={onClose}
        >
          {message(ASSEMBLY_MSG.COMPARE_CLOSE)}
        </button>
      </header>

      {errorKey != null ? (
        <div className={styles.error} data-testid="assembly-compare-error" role="alert">
          {message(errorKey)}
        </div>
      ) : null}
      {compareError != null ? (
        <div className={styles.error} data-testid="assembly-compare-compare-error" role="alert">
          {compareError}
        </div>
      ) : null}
      {loading ? (
        <div className={styles.status} data-testid="assembly-compare-loading" role="status">
          {message(ASSEMBLY_MSG.COMPARE_LOADING)}
        </div>
      ) : null}

      {compare != null && tab === "fields" ? (
        <section
          className={styles.panel}
          data-testid="assembly-compare-fields"
          data-value-mode={valueMode}
        >
          <div className={styles.fieldsToolbar}>
            <label className={styles.checkbox}>
              <input
                type="checkbox"
                data-testid="assembly-compare-changed-only"
                checked={changedOnly}
                onChange={(e) => setChangedOnly(e.target.checked)}
              />
              <span>{message(ASSEMBLY_MSG.COMPARE_CHANGED_ONLY)}</span>
            </label>
            <div
              className={styles.valueMode}
              role="radiogroup"
              aria-label={message(ASSEMBLY_MSG.COMPARE_VALUE_MODE)}
              data-testid="assembly-compare-value-mode"
            >
              <button
                type="button"
                role="radio"
                aria-checked={valueMode === "diff"}
                className={styles.valueModeBtn}
                data-testid="assembly-compare-value-mode-diff"
                onClick={() => setValueMode("diff")}
              >
                {message(ASSEMBLY_MSG.COMPARE_VALUE_DIFF)}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={valueMode === "raw"}
                className={styles.valueModeBtn}
                data-testid="assembly-compare-value-mode-raw"
                onClick={() => setValueMode("raw")}
              >
                {message(ASSEMBLY_MSG.COMPARE_VALUE_RAW)}
              </button>
            </div>
          </div>
          {visibleFields.length === 0 ? (
            <div className={styles.status} data-testid="assembly-compare-fields-empty">
              {changedOnly
                ? message(ASSEMBLY_MSG.COMPARE_NO_CHANGES)
                : message(ASSEMBLY_MSG.COMPARE_NO_FIELDS)}
            </div>
          ) : (
            <SimpleCatalogTable
              tableTestId="assembly-compare-fields-table"
              tableClassName={styles.table}
              wrapInScrollContainer={false}
              rowTestId="assembly-compare-field"
              columns={[
                { label: message(ASSEMBLY_MSG.FIELDS), scope: "col" },
                {
                  label: (
                    <span className={styles.paneHeader}>
                      <span>{`${message(ASSEMBLY_MSG.COMPARE_REV1)} ${compare.rev1}`}</span>
                      <RevisionBadgeList
                        summary={revisions}
                        revId={compare.rev1}
                        testId="assembly-compare-field-rev1-badge"
                      />
                    </span>
                  ),
                  scope: "col",
                },
                {
                  label: (
                    <span className={styles.paneHeader}>
                      <span>{`${message(ASSEMBLY_MSG.COMPARE_REV2)} ${compare.rev2}`}</span>
                      <RevisionBadgeList
                        summary={revisions}
                        revId={compare.rev2}
                        testId="assembly-compare-field-rev2-badge"
                      />
                    </span>
                  ),
                  scope: "col",
                },
                { label: " ", scope: "col" },
              ]}
              rows={visibleFields.map((row) => {
                const inlineDiff =
                  row.changed && valueMode === "diff"
                    ? diffInlineTokens(row.leftValue, row.rightValue)
                    : null;
                return {
                  key: row.name,
                  testId: `assembly-compare-field-${row.name}`,
                  dataAttrs: {
                    "data-changed": row.changed ? "true" : "false",
                  },
                  className: row.changed ? styles.changedRow : undefined,
                  cells: [
                    {
                      content: row.label || row.name,
                      header: true,
                      scope: "row",
                      title: row.name,
                    },
                    {
                      content: (
                        <FieldValueCell
                          value={row.leftValue}
                          segments={inlineDiff?.left ?? null}
                          mode={inlineDiff != null ? "diff" : "raw"}
                          side="left"
                          testId={`assembly-compare-field-${row.name}-left`}
                        />
                      ),
                      title: `${message(ASSEMBLY_MSG.COMPARE_REV1)} ${compare.rev1}`,
                    },
                    {
                      content: (
                        <FieldValueCell
                          value={row.rightValue}
                          segments={inlineDiff?.right ?? null}
                          mode={inlineDiff != null ? "diff" : "raw"}
                          side="right"
                          testId={`assembly-compare-field-${row.name}-right`}
                        />
                      ),
                      title: `${message(ASSEMBLY_MSG.COMPARE_REV2)} ${compare.rev2}`,
                    },
                    {
                      content: row.changed
                        ? message(ASSEMBLY_MSG.COMPARE_CHANGED)
                        : message(ASSEMBLY_MSG.COMPARE_SAME),
                      className: styles.statusCell,
                    },
                  ],
                };
              })}
            />
          )}
        </section>
      ) : null}

      {compare != null && tab === "slots" ? (
        <section className={styles.panel} data-testid="assembly-compare-slots">
          {compare.slots.length === 0 ? (
            <div className={styles.status} data-testid="assembly-compare-slots-empty">
              {message(ASSEMBLY_MSG.COMPARE_NO_SLOTS)}
            </div>
          ) : (
            compare.slots.map((slot) => (
              <SlotGroup
                key={slot.slotId}
                slot={slot}
                rev1={compare.rev1}
                rev2={compare.rev2}
                revisionsSummary={revisions}
              />
            ))
          )}
        </section>
      ) : null}

      {compare != null && tab === "rendered" ? (
        <section className={styles.rendered} data-testid="assembly-compare-rendered">
          <div
            className={styles.viewportBar}
            data-testid="assembly-compare-viewport-bar"
            role="radiogroup"
            aria-label={message(DESIGN_MSG.LAYOUT_VIEWPORT)}
          >
            <span className={styles.viewportLabel}>
              {message(DESIGN_MSG.LAYOUT_VIEWPORT)}
            </span>
            {VIEWPORT_PRESET_IDS.map((presetId) => {
              const selected = viewportId === presetId;
              return (
                <button
                  key={presetId}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={styles.viewportBtn}
                  data-testid={`assembly-compare-viewport-${presetId}`}
                  data-viewport-id={presetId}
                  onClick={() => setViewportId(presetId)}
                >
                  {message(VIEWPORT_LABEL_KEYS[presetId])}
                </button>
              );
            })}
            {viewportId === "custom" ? (
              <span className={styles.viewportCustom}>
                <label htmlFor="assembly-compare-viewport-custom-width">
                  {message(DESIGN_MSG.LAYOUT_VIEWPORT_CUSTOM_WIDTH)}
                </label>
                <input
                  id="assembly-compare-viewport-custom-width"
                  className={styles.viewportCustomInput}
                  data-testid="assembly-compare-viewport-custom-width"
                  aria-label={message(DESIGN_MSG.LAYOUT_VIEWPORT_CUSTOM_WIDTH)}
                  inputMode="numeric"
                  value={customWidth}
                  onChange={(event) => setCustomWidth(event.target.value)}
                />
              </span>
            ) : null}
            {viewportInvalid ? (
              <span
                role="alert"
                className={styles.viewportInvalid}
                data-testid="assembly-compare-viewport-invalid"
              >
                {message(DESIGN_MSG.LAYOUT_VIEWPORT_CUSTOM_WIDTH_INVALID)}
              </span>
            ) : null}
          </div>
          <div
            className={styles.renderedFrames}
            data-testid="assembly-compare-rendered-frames"
            data-viewport={viewportId}
            data-viewport-width={String(frameWidth)}
          >
            <div className={styles.frameColumn}>
              <div className={styles.slotColumnLabel}>
                <span>{`${message(ASSEMBLY_MSG.COMPARE_REV1)} ${compare.rev1}`}</span>
                <RevisionBadgeList
                  summary={revisions}
                  revId={compare.rev1}
                  testId="assembly-compare-frame-rev1-badge"
                />
              </div>
              <CompareFrame
                href={leftHref}
                title={message(ASSEMBLY_MSG.COMPARE_FRAME_LEFT)}
                testId="assembly-compare-frame-left"
                width={frameWidth}
                height={frameHeight}
                viewportId={viewportId}
              />
            </div>
            <div className={styles.frameColumn}>
              <div className={styles.slotColumnLabel}>
                <span>{`${message(ASSEMBLY_MSG.COMPARE_REV2)} ${compare.rev2}`}</span>
                <RevisionBadgeList
                  summary={revisions}
                  revId={compare.rev2}
                  testId="assembly-compare-frame-rev2-badge"
                />
              </div>
              <CompareFrame
                href={rightHref}
                title={message(ASSEMBLY_MSG.COMPARE_FRAME_RIGHT)}
                testId="assembly-compare-frame-right"
                width={frameWidth}
                height={frameHeight}
                viewportId={viewportId}
              />
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
