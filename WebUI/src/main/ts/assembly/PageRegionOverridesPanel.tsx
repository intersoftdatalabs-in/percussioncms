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
 * Layout-mode page region overrides (spec 998 T014 / #8967, FR-008).
 *
 * <p>Renders the page regions from the author-authorized scoped override
 * read ({@code GET /pages/{id}/layout-style-overrides}, #9052).
 * Locked template regions are visibly protected: a Locked badge, the
 * read-only hint, plain widget rows, and no edit controls. Unlocked
 * regions expose add (widget catalog pick), move up/down, and remove
 * per editable widget; every mutation is applied through the guarded
 * pure helpers in {@code pageLayoutOverrides.ts} and only persists when
 * the author saves — the parent Page Template is never touched.</p>
 */

import React, { useState } from "react";
import type { LayoutWidgetOption } from "../api/design/types";
import type {
  PageRegionWire,
  PageWidgetWire,
  WidgetAssetUsageWire,
} from "../api/pages/pagesApi";
import {
  SHARED_ASSET_DRAG_MIME,
  parseSharedAssetDrag,
  type SharedAssetDragPayload,
} from "../contentBrowser/sharedAssetDrag";
import { message } from "../i18n/message";
import styles from "./AssemblyHost.module.css";
import { ASSEMBLY_MSG } from "./messages";
import {
  isPageRegionLocked,
  isPageWidgetLocked,
  widgetAssetScope,
} from "./pageLayoutOverrides";
import { assetBinaryUploadTarget } from "./assetBinaryUpload";

export interface PageRegionOverridesPanelProps {
  /** Working-copy regions, or {@code null} when overrides are unavailable. */
  regions: readonly PageRegionWire[] | null;
  /** Widget catalog choices for the add-widget pickers (unlocked regions). */
  widgetOptions: readonly LayoutWidgetOption[];
  saving: boolean;
  dirty: boolean;
  notice: string | null;
  noticeRole: "status" | "alert";
  onMove: (regionName: string, widgetIndex: number, direction: "up" | "down") => void;
  onRemove: (regionName: string, widgetIndex: number) => void;
  onAdd: (regionName: string, option: LayoutWidgetOption) => void;
  onSave: () => void;
  onDiscard: () => void;
  /**
   * Widget asset scope actions (spec 998 T019 / #8969). All optional:
   * badges always render from wire scope, but promote/detach/usage
   * controls appear only when the host wires the handlers (AssemblyHost
   * wires the author-authorized Pages REST operations).
   */
  onPromoteWidgetAsset?: (
    regionName: string,
    widgetIndex: number,
    widget: PageWidgetWire,
    target: { name: string; folderPath: string },
  ) => void;
  onDetachWidgetAsset?: (
    regionName: string,
    widgetIndex: number,
    widget: PageWidgetWire,
  ) => void;
  onLoadWidgetAssetUsage?: (
    regionName: string,
    widgetIndex: number,
    widget: PageWidgetWire,
  ) => Promise<WidgetAssetUsageWire>;
  /** Opens the host content-browser picker to place a shared asset in the region (T020). */
  onBrowseSharedAssets?: (regionName: string) => void;
  /** Accepts a shared-asset drag payload dropped on the region (T020). */
  onDropSharedAsset?: (regionName: string, payload: SharedAssetDragPayload) => void;
  /** Key of the widget row whose asset action is in flight ({@code region:index}), if any. */
  assetActionBusyKey?: string | null;
  /** Default shared folder offered in the promote form (CMS logical path). */
  defaultSharedFolder?: string;
  /**
   * Inline widget-asset binary/image upload (spec 998 FR-010 follow-up #9197).
   * Shown on editable widget rows whose asset exposes a binary field; a shared
   * asset warns before mutation and links to the existing detach workflow.
   */
  onUploadWidgetAssetBinary?: (
    regionName: string,
    widgetIndex: number,
    widget: PageWidgetWire,
    file: File,
  ) => void;
  /** Key of the widget row whose asset binary upload is in flight. */
  assetBinaryBusyKey?: string | null;
  /** Last inline upload/validation failure for one widget row. */
  assetBinaryError?: { key: string; message: string } | null;
  /** True when the page is checked out to another user (uploads disabled). */
  assetBinaryLocked?: boolean;
}

function widgetLabel(widget: PageWidgetWire): string {
  const primary = widget.name?.trim() || widget.type?.trim() || widget.id?.trim();
  return primary || message(ASSEMBLY_MSG.REGION_WIDGET);
}

function widgetAssetName(widget: PageWidgetWire): string {
  const asset = widget.asset;
  if (asset != null && typeof asset === "object" && !Array.isArray(asset)) {
    const record = asset as Record<string, unknown>;
    const name = String(record.name ?? record.Name ?? "").trim();
    if (name) {
      return name;
    }
  }
  return (widget.name ?? "").trim();
}

type UsageDrawerState = WidgetAssetUsageWire | "loading" | "error";

export function PageRegionOverridesPanel({
  regions,
  widgetOptions,
  saving,
  dirty,
  notice,
  noticeRole,
  onMove,
  onRemove,
  onAdd,
  onSave,
  onDiscard,
  onPromoteWidgetAsset,
  onDetachWidgetAsset,
  onLoadWidgetAssetUsage,
  onBrowseSharedAssets,
  onDropSharedAsset,
  assetActionBusyKey = null,
  defaultSharedFolder,
  onUploadWidgetAssetBinary,
  assetBinaryBusyKey = null,
  assetBinaryError = null,
  assetBinaryLocked = false,
}: PageRegionOverridesPanelProps): React.ReactElement {
  const [addSelection, setAddSelection] = useState<Record<string, string>>({});
  const [promoteKey, setPromoteKey] = useState<string | null>(null);
  const [promoteName, setPromoteName] = useState("");
  const [promoteFolder, setPromoteFolder] = useState("");
  const [usageByKey, setUsageByKey] = useState<Record<string, UsageDrawerState>>({});
  /** Picked binary waiting on the shared-asset confirmation warning (#9197). */
  const [pendingBinary, setPendingBinary] = useState<{
    key: string;
    file: File;
  } | null>(null);

  const handleBinaryPick = (
    event: React.ChangeEvent<HTMLInputElement>,
    regionName: string,
    widgetIndex: number,
    widget: PageWidgetWire,
  ): void => {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    // Clear the input so picking the same file again still fires change.
    input.value = "";
    if (file == null || onUploadWidgetAssetBinary == null) {
      return;
    }
    const key = `${regionName}:${widgetIndex}`;
    if (widgetAssetScope(widget) === "shared") {
      // Shared asset: never mutate before the warning confirms (or the author
      // detaches to a local copy through the existing workflow).
      setPendingBinary({ key, file });
      return;
    }
    setPendingBinary((prev) => (prev?.key === key ? null : prev));
    onUploadWidgetAssetBinary(regionName, widgetIndex, widget, file);
  };

  const confirmSharedBinary = (
    regionName: string,
    widgetIndex: number,
    widget: PageWidgetWire,
  ): void => {
    if (pendingBinary == null || onUploadWidgetAssetBinary == null) {
      return;
    }
    const file = pendingBinary.file;
    setPendingBinary(null);
    onUploadWidgetAssetBinary(regionName, widgetIndex, widget, file);
  };

  const openPromoteForm = (key: string, widget: PageWidgetWire): void => {
    setPromoteKey(key);
    setPromoteName(widgetAssetName(widget));
    setPromoteFolder(defaultSharedFolder?.trim() || "Assets/shared");
  };

  const loadUsage = (key: string, regionName: string, index: number, widget: PageWidgetWire): void => {
    if (onLoadWidgetAssetUsage == null) {
      return;
    }
    setUsageByKey((prev) => ({ ...prev, [key]: "loading" }));
    void onLoadWidgetAssetUsage(regionName, index, widget)
      .then((usage) => setUsageByKey((prev) => ({ ...prev, [key]: usage })))
      .catch(() => setUsageByKey((prev) => ({ ...prev, [key]: "error" })));
  };

  return (
    <section
      className={styles.overridePanel}
      data-testid="assembly-page-regions"
      aria-label={message(ASSEMBLY_MSG.PAGE_REGIONS_TITLE)}
    >
      <h3 className={styles.overrideTitle}>
        {message(ASSEMBLY_MSG.PAGE_REGIONS_TITLE)}
      </h3>
      {regions == null ? (
        <p className={styles.overrideNote} data-testid="assembly-page-regions-unavailable">
          {message(ASSEMBLY_MSG.PAGE_REGIONS_UNAVAILABLE)}
        </p>
      ) : regions.length === 0 ? (
        <p className={styles.overrideNote} data-testid="assembly-page-regions-empty">
          {message(ASSEMBLY_MSG.PAGE_REGIONS_EMPTY)}
        </p>
      ) : (
        <>
          {regions.map((region) => {
            const locked = isPageRegionLocked(region);
            const selectedOptionId = addSelection[region.name] ?? "";
            const selectedOption = widgetOptions.find(
              (option) => option.id === selectedOptionId,
            );
            return (
              <div
                key={region.name}
                className={styles.overrideRegion}
                data-testid={`assembly-region-${region.name}`}
                data-locked={locked ? "true" : "false"}
                data-shared-asset-drop={
                  !locked && onDropSharedAsset ? "true" : undefined
                }
                onDragOver={
                  !locked && onDropSharedAsset
                    ? (event) => {
                        const types = Array.from(event.dataTransfer.types ?? []).map(String);
                        if (types.includes(SHARED_ASSET_DRAG_MIME)) {
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "copy";
                        }
                      }
                    : undefined
                }
                onDrop={
                  !locked && onDropSharedAsset
                    ? (event) => {
                        event.preventDefault();
                        const payload = parseSharedAssetDrag(
                          event.dataTransfer.getData(SHARED_ASSET_DRAG_MIME),
                        );
                        if (payload != null) {
                          onDropSharedAsset(region.name, payload);
                        }
                      }
                    : undefined
                }
              >
                <div className={styles.overrideRegionHead}>
                  <strong>{region.name}</strong>
                  {locked ? (
                    <span
                      className={styles.overrideBadgeLocked}
                      data-testid={`assembly-region-${region.name}-locked`}
                    >
                      {message(ASSEMBLY_MSG.REGION_LOCKED)}
                    </span>
                  ) : (
                    <span
                      className={styles.overrideBadgeUnlocked}
                      data-testid={`assembly-region-${region.name}-unlocked`}
                    >
                      {message(ASSEMBLY_MSG.REGION_UNLOCKED)}
                    </span>
                  )}
                  {locked ? (
                    <span className={styles.overrideNote}>
                      {message(ASSEMBLY_MSG.REGION_LOCKED_HINT)}
                    </span>
                  ) : onDropSharedAsset ? (
                    <span
                      className={styles.overrideNote}
                      data-testid={`assembly-region-${region.name}-asset-drop-hint`}
                    >
                      {message(ASSEMBLY_MSG.ASSET_DROP_HINT)}
                    </span>
                  ) : null}
                </div>
                {region.widgets.length > 0 ? (
                  <ul className={styles.overrideWidgetList}>
                    {region.widgets.map((widget, index) => {
                      const label = widgetLabel(widget);
                      const editableWidget = !isPageWidgetLocked(region, widget);
                      const assetScope = widgetAssetScope(widget);
                      const assetKey = `${region.name}:${index}`;
                      const assetBusy = assetActionBusyKey === assetKey;
                      const usage = usageByKey[assetKey];
                      const binaryTarget = editableWidget
                        ? assetBinaryUploadTarget(widget)
                        : null;
                      const binaryBusy = assetBinaryBusyKey === assetKey;
                      const binaryDisabled =
                        saving ||
                        assetBusy ||
                        binaryBusy ||
                        assetBinaryLocked;
                      const binaryError =
                        assetBinaryError?.key === assetKey
                          ? assetBinaryError.message
                          : null;
                      const binaryActionKey =
                        binaryTarget?.kind === "image"
                          ? ASSEMBLY_MSG.ASSET_BINARY_IMAGE_ACTION
                          : ASSEMBLY_MSG.ASSET_BINARY_FILE_ACTION;
                      return (
                        <li
                          key={`${region.name}-${index}-${widget.id ?? widget.name ?? widget.type ?? ""}`}
                          className={styles.overrideWidgetRow}
                          data-testid={`assembly-region-widget-${region.name}-${index}`}
                        >
                          <span>{label}</span>
                          {assetScope != null ? (
                            <span
                              className={
                                assetScope === "shared"
                                  ? styles.overrideBadgeUnlocked
                                  : styles.overrideBadgeLocked
                              }
                              data-testid={`assembly-region-widget-asset-scope-${region.name}-${index}`}
                              data-scope={assetScope}
                            >
                              {message(
                                assetScope === "shared"
                                  ? ASSEMBLY_MSG.ASSET_SCOPE_SHARED
                                  : ASSEMBLY_MSG.ASSET_SCOPE_LOCAL,
                              )}
                            </span>
                          ) : null}
                          {editableWidget ? (
                            <>
                              <button
                                type="button"
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-move-up-${region.name}-${index}`}
                                aria-label={message(
                                  ASSEMBLY_MSG.REGION_WIDGET_MOVE_UP_LABEL,
                                  [label],
                                )}
                                disabled={saving || index === 0}
                                onClick={() => onMove(region.name, index, "up")}
                              >
                                {message(ASSEMBLY_MSG.SLOT_MOVE_UP)}
                              </button>
                              <button
                                type="button"
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-move-down-${region.name}-${index}`}
                                aria-label={message(
                                  ASSEMBLY_MSG.REGION_WIDGET_MOVE_DOWN_LABEL,
                                  [label],
                                )}
                                disabled={saving || index >= region.widgets.length - 1}
                                onClick={() => onMove(region.name, index, "down")}
                              >
                                {message(ASSEMBLY_MSG.SLOT_MOVE_DOWN)}
                              </button>
                              <button
                                type="button"
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-remove-${region.name}-${index}`}
                                aria-label={message(
                                  ASSEMBLY_MSG.REGION_WIDGET_REMOVE_LABEL,
                                  [label],
                                )}
                                disabled={saving}
                                onClick={() => onRemove(region.name, index)}
                              >
                                {message(ASSEMBLY_MSG.SLOT_REMOVE)}
                              </button>
                              {assetScope === "local" && onPromoteWidgetAsset ? (
                                <button
                                  type="button"
                                  className={styles.slotBtn}
                                  data-testid={`assembly-region-widget-asset-promote-${region.name}-${index}`}
                                  disabled={saving || assetBusy}
                                  onClick={() => openPromoteForm(assetKey, widget)}
                                >
                                  {message(ASSEMBLY_MSG.ASSET_PROMOTE)}
                                </button>
                              ) : null}
                              {assetScope === "shared" && onDetachWidgetAsset ? (
                                <button
                                  type="button"
                                  className={styles.slotBtn}
                                  data-testid={`assembly-region-widget-asset-detach-${region.name}-${index}`}
                                  disabled={saving || assetBusy}
                                  onClick={() =>
                                    onDetachWidgetAsset(region.name, index, widget)
                                  }
                                >
                                  {message(ASSEMBLY_MSG.ASSET_DETACH)}
                                </button>
                              ) : null}
                              {assetScope != null && onLoadWidgetAssetUsage ? (
                                <button
                                  type="button"
                                  className={styles.slotBtn}
                                  data-testid={`assembly-region-widget-asset-usage-${region.name}-${index}`}
                                  disabled={saving || assetBusy || usage === "loading"}
                                  aria-expanded={usage != null && usage !== "loading"}
                                  onClick={() => loadUsage(assetKey, region.name, index, widget)}
                                >
                                  {message(ASSEMBLY_MSG.ASSET_USAGE)}
                                </button>
                              ) : null}
                              {binaryTarget != null &&
                              onUploadWidgetAssetBinary != null ? (
                                <label
                                  className={styles.assetBinaryPick}
                                  data-testid={`assembly-region-widget-asset-binary-pick-${region.name}-${index}`}
                                >
                                  <span>{message(binaryActionKey)}</span>
                                  <input
                                    type="file"
                                    className={styles.assetBinaryInput}
                                    accept={
                                      binaryTarget.kind === "image"
                                        ? "image/*"
                                        : undefined
                                    }
                                    data-testid={`assembly-region-widget-asset-binary-${region.name}-${index}`}
                                    data-kind={binaryTarget.kind}
                                    aria-label={`${message(binaryActionKey)} — ${label}`}
                                    disabled={binaryDisabled}
                                    onChange={(event) =>
                                      handleBinaryPick(
                                        event,
                                        region.name,
                                        index,
                                        widget,
                                      )
                                    }
                                  />
                                </label>
                              ) : null}
                              {binaryTarget != null && binaryBusy ? (
                                <span
                                  role="status"
                                  data-testid={`assembly-region-widget-asset-binary-busy-${region.name}-${index}`}
                                >
                                  {message(ASSEMBLY_MSG.ASSET_BINARY_UPLOADING)}
                                </span>
                              ) : null}
                              {binaryTarget != null && assetBinaryLocked ? (
                                <span
                                  className={styles.overrideNote}
                                  data-testid={`assembly-region-widget-asset-binary-locked-${region.name}-${index}`}
                                >
                                  {message(ASSEMBLY_MSG.ASSET_BINARY_LOCKED)}
                                </span>
                              ) : null}
                              {binaryError != null ? (
                                <span
                                  className={styles.assetBinaryError}
                                  role="alert"
                                  data-testid={`assembly-region-widget-asset-binary-error-${region.name}-${index}`}
                                >
                                  {binaryError}
                                </span>
                              ) : null}
                              {binaryTarget != null &&
                              pendingBinary?.key === assetKey ? (
                                <span
                                  className={styles.assetBinaryWarning}
                                  role="alert"
                                  data-testid={`assembly-region-widget-asset-binary-shared-warning-${region.name}-${index}`}
                                >
                                  <span>
                                    {message(ASSEMBLY_MSG.ASSET_USAGE_SHARED_WARNING)}
                                  </span>
                                  <button
                                    type="button"
                                    className={styles.slotBtn}
                                    data-testid={`assembly-region-widget-asset-binary-shared-confirm-${region.name}-${index}`}
                                    disabled={binaryDisabled}
                                    onClick={() =>
                                      confirmSharedBinary(region.name, index, widget)
                                    }
                                  >
                                    {message(ASSEMBLY_MSG.ASSET_BINARY_SHARED_CONFIRM)}
                                  </button>
                                  {onDetachWidgetAsset ? (
                                    <button
                                      type="button"
                                      className={styles.slotBtn}
                                      data-testid={`assembly-region-widget-asset-binary-shared-detach-${region.name}-${index}`}
                                      disabled={binaryDisabled}
                                      onClick={() => {
                                        setPendingBinary(null);
                                        onDetachWidgetAsset(region.name, index, widget);
                                      }}
                                    >
                                      {message(ASSEMBLY_MSG.ASSET_DETACH)}
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    className={styles.slotBtn}
                                    data-testid={`assembly-region-widget-asset-binary-shared-cancel-${region.name}-${index}`}
                                    disabled={binaryDisabled}
                                    onClick={() => setPendingBinary(null)}
                                  >
                                    {message(ASSEMBLY_MSG.SLOT_CANCEL)}
                                  </button>
                                </span>
                              ) : null}
                            </>
                          ) : null}
                          {promoteKey === assetKey && editableWidget ? (
                            <span
                              className={styles.overrideAddRow}
                              data-testid={`assembly-region-widget-asset-promote-form-${region.name}-${index}`}
                            >
                              <label
                                htmlFor={`assembly-region-widget-asset-promote-name-${region.name}-${index}`}
                              >
                                {message(ASSEMBLY_MSG.ASSET_PROMOTE_NAME_LABEL)}
                              </label>
                              <input
                                id={`assembly-region-widget-asset-promote-name-${region.name}-${index}`}
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-asset-promote-name-${region.name}-${index}`}
                                value={promoteName}
                                disabled={saving || assetBusy}
                                onChange={(event) => setPromoteName(event.target.value)}
                              />
                              <label
                                htmlFor={`assembly-region-widget-asset-promote-folder-${region.name}-${index}`}
                              >
                                {message(ASSEMBLY_MSG.ASSET_PROMOTE_FOLDER_LABEL)}
                              </label>
                              <input
                                id={`assembly-region-widget-asset-promote-folder-${region.name}-${index}`}
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-asset-promote-folder-${region.name}-${index}`}
                                value={promoteFolder}
                                disabled={saving || assetBusy}
                                onChange={(event) => setPromoteFolder(event.target.value)}
                              />
                              <button
                                type="button"
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-asset-promote-confirm-${region.name}-${index}`}
                                disabled={
                                  saving || assetBusy || !promoteName.trim() || !promoteFolder.trim()
                                }
                                onClick={() => {
                                  onPromoteWidgetAsset?.(region.name, index, widget, {
                                    name: promoteName.trim(),
                                    folderPath: promoteFolder.trim(),
                                  });
                                  setPromoteKey(null);
                                }}
                              >
                                {message(ASSEMBLY_MSG.ASSET_PROMOTE_CONFIRM)}
                              </button>
                              <button
                                type="button"
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-asset-promote-cancel-${region.name}-${index}`}
                                disabled={saving || assetBusy}
                                onClick={() => setPromoteKey(null)}
                              >
                                {message(ASSEMBLY_MSG.SLOT_CANCEL)}
                              </button>
                            </span>
                          ) : null}
                          {usage != null ? (
                            <span
                              className={styles.assetUsageDrawer}
                              data-testid={`assembly-region-widget-asset-usage-panel-${region.name}-${index}`}
                              role="region"
                              aria-label={message(ASSEMBLY_MSG.ASSET_USAGE)}
                            >
                              {usage === "loading" ? (
                                <span role="status">{message(ASSEMBLY_MSG.ASSET_USAGE_LOADING)}</span>
                              ) : usage === "error" ? (
                                <span role="alert">{message(ASSEMBLY_MSG.ASSET_USAGE_FAILED)}</span>
                              ) : (
                                <>
                                  <span>
                                    {usage.referencingPages.length > 0
                                      ? `${message(ASSEMBLY_MSG.ASSET_USAGE_PAGES)}: ${usage.referencingPages.join(", ")}`
                                      : message(ASSEMBLY_MSG.ASSET_USAGE_NONE)}
                                  </span>
                                  {usage.referencingTemplates.length > 0 ? (
                                    <span>
                                      {`${message(ASSEMBLY_MSG.ASSET_USAGE_TEMPLATES)}: ${usage.referencingTemplates.join(", ")}`}
                                    </span>
                                  ) : null}
                                  {assetScope === "shared" &&
                                  (usage.usageCount ??
                                    usage.referencingPages.length +
                                      usage.referencingTemplates.length) >
                                    1 ? (
                                    <span role="alert">
                                      {message(ASSEMBLY_MSG.ASSET_USAGE_SHARED_WARNING)}
                                    </span>
                                  ) : null}
                                </>
                              )}
                            </span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
                {!locked ? (
                  <div className={styles.overrideAddRow}>
                    <label htmlFor={`assembly-region-add-type-${region.name}`}>
                      {message(ASSEMBLY_MSG.REGION_WIDGET_TYPE_LABEL)}
                    </label>
                    <select
                      id={`assembly-region-add-type-${region.name}`}
                      data-testid={`assembly-region-add-type-${region.name}`}
                      value={selectedOptionId}
                      disabled={saving || widgetOptions.length === 0}
                      onChange={(event) =>
                        setAddSelection((prev) => ({
                          ...prev,
                          [region.name]: event.target.value,
                        }))
                      }
                    >
                      <option value="">{message(ASSEMBLY_MSG.REGION_WIDGET)}</option>
                      {widgetOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label?.trim() || option.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className={styles.slotBtn}
                      data-testid={`assembly-region-add-${region.name}`}
                      disabled={saving || selectedOption == null}
                      onClick={() => {
                        if (selectedOption != null) {
                          onAdd(region.name, selectedOption);
                        }
                      }}
                    >
                      {message(ASSEMBLY_MSG.REGION_WIDGET_ADD)}
                    </button>
                    {onBrowseSharedAssets ? (
                      <button
                        type="button"
                        className={styles.slotBtn}
                        data-testid={`assembly-region-browse-shared-${region.name}`}
                        disabled={saving}
                        onClick={() => onBrowseSharedAssets(region.name)}
                      >
                        {message(ASSEMBLY_MSG.ASSET_BROWSE_BUTTON)}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
          <div className={styles.overrideActions}>
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="assembly-layout-override-save"
              disabled={saving || !dirty}
              onClick={onSave}
            >
              {message(ASSEMBLY_MSG.LAYOUT_OVERRIDE_SAVE)}
            </button>
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="assembly-layout-override-discard"
              disabled={saving || !dirty}
              onClick={onDiscard}
            >
              {message(ASSEMBLY_MSG.SLOT_CANCEL)}
            </button>
            {notice ? (
              <span role={noticeRole} data-testid="assembly-layout-override-notice">
                {notice}
              </span>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
