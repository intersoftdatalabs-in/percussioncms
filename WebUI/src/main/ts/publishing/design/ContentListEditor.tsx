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

import React, { useEffect, useState } from "react";
import { listItemFilters } from "../../api/developer/itemFiltersApi";
import {
  createContentList,
  deleteContentList,
  listContentListPickerExtensionNames,
  updateContentList,
  type ContentListSummary,
} from "../../api/publishing/designApi";
import { isSessionRedirectError } from "../../api/client";
import { message, MSG } from "../../i18n/message";
import {
  itemFilterChoices,
  NO_ITEM_FILTER_LABEL,
  storedFilterToken,
  storedItemFilterLabel,
  type ItemFilterChoice,
} from "../contentListItemFilter";
import {
  mapContentListDeleteError,
  mapContentListSaveError,
} from "../contentListSaveErrors";
import { useDirtyForm } from "../dirtyFormContext";
import { usePublishingDialogs } from "../publishingDialogs";
import {
  buttonStyle,
  errorStyle,
  formRowStyle,
  primaryButtonStyle,
  toolbarStyle,
} from "../publishing.styles";
import { isLegacyContentList } from "./designLegacyTypes";

/** Processing types offered by the selector; a stored legacy value is added per-row. */
export const CONTENT_LIST_TYPE_OPTIONS = ["Normal", "Incremental"] as const;

/** Edition types offered by the selector; a stored legacy value is added per-row. */
export const CONTENT_LIST_EDITION_TYPE_OPTIONS = [
  "Publish",
  "Unpublish Then Publish",
] as const;

export const CONTENT_LIST_TYPE_FORM_DEFAULT = "Normal";
export const CONTENT_LIST_EDITION_TYPE_FORM_DEFAULT = "Publish";

interface ParamRow {
  key: string;
  value: string;
}

/** Normalize a stored processing type to a selector value (labels or enum names). */
export function normalizeContentListType(value: string | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) {
    return CONTENT_LIST_TYPE_FORM_DEFAULT;
  }
  const lower = trimmed.toLowerCase();
  if (lower === "normal") {
    return "Normal";
  }
  if (lower === "incremental") {
    return "Incremental";
  }
  return trimmed;
}

/** Normalize a stored edition type to a selector value (display titles or enum names). */
export function normalizeContentListEditionType(
  value: string | undefined,
): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) {
    return CONTENT_LIST_EDITION_TYPE_FORM_DEFAULT;
  }
  const lower = trimmed.toLowerCase();
  if (lower === "publish" || lower === "automatic") {
    return "Publish";
  }
  if (
    lower === "unpublish" ||
    lower === "unpublish then publish" ||
    lower === "normal"
  ) {
    return "Unpublish Then Publish";
  }
  return trimmed;
}

/** Editable rows for a stored parameter map; always at least one blank row. */
export function paramRowsFromMap(
  params: Record<string, string> | undefined,
): ParamRow[] {
  const rows = Object.entries(params ?? {}).map(([key, value]) => ({
    key,
    value: String(value),
  }));
  return rows.length > 0 ? rows : [{ key: "", value: "" }];
}

/** Parameter record for the wire: trimmed keys, blank-key rows dropped. */
export function paramsRecordFromRows(rows: ParamRow[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of rows) {
    const key = row.key.trim();
    if (key) {
      out[key] = row.value;
    }
  }
  return out;
}

export interface ContentListEditorProps {
  contentList: ContentListSummary | null;
  /**
   * Called after a successful save or a confirmed delete. `info.deleted` is
   * true only for the delete path so the opener can pick a focus fallback
   * (the invoking row is gone) — see DesignSection #6748.
   */
  onSaved: (info?: { deleted?: boolean }) => void;
  onCancel: () => void;
}

export function ContentListEditor({
  contentList,
  onSaved,
  onCancel,
}: ContentListEditorProps): React.ReactElement {
  const [name, setName] = useState(contentList?.name ?? "");
  const [description, setDescription] = useState(contentList?.description ?? "");
  const [generator, setGenerator] = useState(contentList?.generator ?? "");
  const [expander, setExpander] = useState(contentList?.expander ?? "");
  const [processingType, setProcessingType] = useState(
    normalizeContentListType(contentList?.type),
  );
  const [editionType, setEditionType] = useState(
    normalizeContentListEditionType(contentList?.editionType),
  );
  const [generatorParams, setGeneratorParams] = useState<ParamRow[]>(
    paramRowsFromMap(contentList?.generatorParams),
  );
  const [expanderParams, setExpanderParams] = useState<ParamRow[]>(
    paramRowsFromMap(contentList?.expanderParams),
  );
  const [generatorNames, setGeneratorNames] = useState<string[]>([]);
  const [expanderNames, setExpanderNames] = useState<string[]>([]);
  const [url, setUrl] = useState(contentList?.url ?? "");
  const [listType, setListType] = useState(contentList?.listType ?? "modern");
  const [itemFilterId, setItemFilterId] = useState(storedFilterToken(contentList));
  const [filterChoices, setFilterChoices] = useState<ItemFilterChoice[]>([]);
  const [filtersReady, setFiltersReady] = useState(false);
  const [filtersNote, setFiltersNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { setDirty, confirmIfDirty } = useDirtyForm();
  const dialogs = usePublishingDialogs("publish-content-list-confirm");

  useEffect(() => {
    setName(contentList?.name ?? "");
    setDescription(contentList?.description ?? "");
    setGenerator(contentList?.generator ?? "");
    setExpander(contentList?.expander ?? "");
    setProcessingType(normalizeContentListType(contentList?.type));
    setEditionType(normalizeContentListEditionType(contentList?.editionType));
    setGeneratorParams(paramRowsFromMap(contentList?.generatorParams));
    setExpanderParams(paramRowsFromMap(contentList?.expanderParams));
    setUrl(contentList?.url ?? "");
    setListType(contentList?.listType ?? "modern");
    setItemFilterId(storedFilterToken(contentList));
    setDirty(false);
  }, [contentList, setDirty]);

  const legacy = isLegacyContentList(listType);

  useEffect(() => {
    if (legacy) {
      return;
    }
    let cancelled = false;
    setFiltersReady(false);
    listItemFilters()
      .then((rows) => {
        if (cancelled) {
          return;
        }
        setFilterChoices(itemFilterChoices(rows));
        setFiltersNote(null);
        setFiltersReady(true);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setFilterChoices([]);
        setFiltersNote("Item filters could not be loaded");
        setFiltersReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, [legacy]);

  // Registered generator/expander suggestions for the pickers. A failed load
  // leaves empty suggestions; free text stays allowed so a stored name the
  // catalog does not offer can still be kept or entered.
  useEffect(() => {
    if (legacy) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const pickers = await listContentListPickerExtensionNames();
        if (!cancelled) {
          setGeneratorNames(pickers.generators);
          setExpanderNames(pickers.expanders);
        }
      } catch {
        if (!cancelled) {
          setGeneratorNames([]);
          setExpanderNames([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [legacy]);

  function updateParamRow(
    setter: React.Dispatch<React.SetStateAction<ParamRow[]>>,
    index: number,
    field: "key" | "value",
    value: string,
  ): void {
    setter((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    );
    setDirty(true);
  }

  function renderParamEditor(
    heading: string,
    rows: ParamRow[],
    setter: React.Dispatch<React.SetStateAction<ParamRow[]>>,
    testIdPrefix: string,
  ): React.ReactElement {
    return (
      <div style={{ marginTop: 8 }}>
        <div style={formRowStyle}>
          <span>{heading}</span>
        </div>
        {rows.map((row, index) => (
          <div style={formRowStyle} key={index}>
            <label htmlFor={`${testIdPrefix}-key-${index}`}>
              {message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.PARAM_NAME)}
            </label>
            <input
              id={`${testIdPrefix}-key-${index}`}
              data-testid={`${testIdPrefix}-key-${index}`}
              value={row.key}
              onChange={(e) => updateParamRow(setter, index, "key", e.target.value)}
              onKeyDown={handleKeyDown}
            />
            <label htmlFor={`${testIdPrefix}-value-${index}`}>
              {message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.PARAM_VALUE)}
            </label>
            <input
              id={`${testIdPrefix}-value-${index}`}
              data-testid={`${testIdPrefix}-value-${index}`}
              value={row.value}
              onChange={(e) =>
                updateParamRow(setter, index, "value", e.target.value)
              }
              onKeyDown={handleKeyDown}
            />
            <button
              type="button"
              data-testid={`${testIdPrefix}-remove-${index}`}
              style={buttonStyle}
              aria-label={message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.REMOVE_PARAM)}
              onClick={() => {
                setter((prev) =>
                  prev.length > 1
                    ? prev.filter((_, i) => i !== index)
                    : [{ key: "", value: "" }],
                );
                setDirty(true);
              }}
            >
              {message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.REMOVE_PARAM)}
            </button>
          </div>
        ))}
        <div style={toolbarStyle}>
          <button
            type="button"
            data-testid={`${testIdPrefix}-add`}
            style={buttonStyle}
            onClick={() => {
              setter((prev) => [...prev, { key: "", value: "" }]);
              setDirty(true);
            }}
          >
            {message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.ADD_PARAM)}
          </button>
        </div>
      </div>
    );
  }

  async function handleSave(): Promise<void> {
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const editing = Boolean(contentList?.contentListId);
      // Rename must not change list type, even if the disabled select is altered.
      const effectiveListType = editing
        ? (contentList?.listType ?? listType)
        : listType;
      const effectiveLegacy = isLegacyContentList(effectiveListType);
      const body: ContentListSummary = {
        name: name.trim(),
        description,
        generator: effectiveLegacy ? undefined : generator,
        expander: effectiveLegacy ? undefined : expander,
        type: processingType,
        editionType,
        generatorParams: effectiveLegacy
          ? undefined
          : paramsRecordFromRows(generatorParams),
        expanderParams: effectiveLegacy
          ? undefined
          : paramsRecordFromRows(expanderParams),
        url: effectiveLegacy ? url : undefined,
        listType: effectiveListType,
      };
      // Omit until the catalog is loaded so a failed lookup cannot clear the filter.
      if (!effectiveLegacy && filtersReady) {
        body.itemFilterId = itemFilterId;
      }
      if (contentList?.contentListId) {
        await updateContentList(contentList.contentListId, body);
      } else {
        await createContentList(body);
      }
      setDirty(false);
      onSaved();
    } catch (e) {
      // Mid-session expiry already navigates to React Login (client.ts);
      // keep the dirty model so the operator can retry after re-login.
      if (isSessionRedirectError(e)) {
        return;
      }
      setError(mapContentListSaveError(e));
    } finally {
      setSaving(false);
    }
  }

  async function handleCancel(): Promise<void> {
    if (!(await confirmIfDirty())) {
      return;
    }
    setDirty(false);
    onCancel();
  }

  function handleKeyDown(
    e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
  ): void {
    if (e.key === "Escape") {
      handleCancel();
    }
  }

  async function handleDelete(): Promise<void> {
    if (!contentList?.contentListId) {
      return;
    }
    if (!(await dialogs.confirm(message(MSG.PUBLISH_CONFIRM_DELETE_DESIGN)))) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await deleteContentList(contentList.contentListId);
      setDirty(false);
      onSaved({ deleted: true });
    } catch (e) {
      if (isSessionRedirectError(e)) {
        return;
      }
      setError(mapContentListDeleteError(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div data-testid="contentlist-editor">
      {dialogs.element}
      <h3>
        {contentList?.contentListId
          ? message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.EDIT_CONTENT_LIST)
          : message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.CREATE_CONTENT_LIST)}
      </h3>
      <div style={formRowStyle}>
        <label htmlFor="cl-name">* {message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.NAME)}</label>
        <input
          id="cl-name"
          value={name}
          autoFocus
          onChange={(e) => {
            setName(e.target.value);
            setDirty(true);
          }}
          onKeyDown={handleKeyDown}
        />
      </div>
      <div style={formRowStyle}>
        <label htmlFor="cl-desc">{message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.DESCRIPTION)}</label>
        <input
          id="cl-desc"
          value={description}
          onChange={(e) => {
            setDescription(e.target.value);
            setDirty(true);
          }}
        />
      </div>
      <div style={formRowStyle}>
        <label htmlFor="cl-type">{message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.TYPE)}</label>
        <select
          id="cl-type"
          value={listType}
          onChange={(e) => {
            setListType(e.target.value);
            setDirty(true);
          }}
          disabled={Boolean(contentList?.contentListId)}
          title={
            contentList?.contentListId
              ? message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.TYPE_IMMUTABLE)
              : undefined
          }
        >
          <option value="modern">{message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.TYPE_MODERN)}</option>
          <option value="legacy">{message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.TYPE_LEGACY)}</option>
        </select>
      </div>
      <div style={formRowStyle}>
        <label htmlFor="cl-processing-type">
          {message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.PROCESSING_TYPE)}
        </label>
        <select
          id="cl-processing-type"
          data-testid="contentlist-processing-type"
          value={processingType}
          onChange={(e) => {
            setProcessingType(e.target.value);
            setDirty(true);
          }}
          onKeyDown={handleKeyDown}
        >
          {(CONTENT_LIST_TYPE_OPTIONS as readonly string[]).includes(
            processingType,
          )
            ? CONTENT_LIST_TYPE_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {value === "Normal"
                    ? message(
                        MSG.PUBLISH.DESIGN.CONTENT_LISTS.PROCESSING_TYPE_NORMAL,
                      )
                    : message(
                        MSG.PUBLISH.DESIGN.CONTENT_LISTS
                          .PROCESSING_TYPE_INCREMENTAL,
                      )}
                </option>
              ))
            : [processingType, ...CONTENT_LIST_TYPE_OPTIONS].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
        </select>
      </div>
      <div style={formRowStyle}>
        <label htmlFor="cl-edition-type">
          {message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.EDITION_TYPE)}
        </label>
        <select
          id="cl-edition-type"
          data-testid="contentlist-edition-type"
          value={editionType}
          onChange={(e) => {
            setEditionType(e.target.value);
            setDirty(true);
          }}
          onKeyDown={handleKeyDown}
        >
          {(CONTENT_LIST_EDITION_TYPE_OPTIONS as readonly string[]).includes(
            editionType,
          )
            ? CONTENT_LIST_EDITION_TYPE_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {value === "Publish"
                    ? message(
                        MSG.PUBLISH.DESIGN.CONTENT_LISTS.EDITION_TYPE_PUBLISH,
                      )
                    : message(
                        MSG.PUBLISH.DESIGN.CONTENT_LISTS.EDITION_TYPE_UNPUBLISH,
                      )}
                </option>
              ))
            : [editionType, ...CONTENT_LIST_EDITION_TYPE_OPTIONS].map(
                (value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ),
              )}
        </select>
      </div>
      {legacy ? (
        <div style={formRowStyle}>
          <label htmlFor="cl-url">{message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.LEGACY_URL_RESOURCE)}</label>
          <input
            id="cl-url"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setDirty(true);
            }}
          />
        </div>
      ) : (
        <>
          <div style={formRowStyle}>
            <label htmlFor="cl-gen">
              {message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.GENERATOR)}
            </label>
            <input
              id="cl-gen"
              data-testid="contentlist-generator"
              value={generator}
              list="contentlist-generators"
              onChange={(e) => {
                setGenerator(e.target.value);
                setDirty(true);
              }}
              onKeyDown={handleKeyDown}
            />
            <datalist id="contentlist-generators">
              {generatorNames.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>
          <div style={formRowStyle}>
            <label htmlFor="cl-expander">
              {message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.EXPANDER)}
            </label>
            <input
              id="cl-expander"
              data-testid="contentlist-expander"
              value={expander}
              list="contentlist-expanders"
              onChange={(e) => {
                setExpander(e.target.value);
                setDirty(true);
              }}
              onKeyDown={handleKeyDown}
            />
            <datalist id="contentlist-expanders">
              {expanderNames.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>
          {renderParamEditor(
            message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.GENERATOR_PARAMS),
            generatorParams,
            setGeneratorParams,
            "contentlist-generator-param",
          )}
          {renderParamEditor(
            message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.EXPANDER_PARAMS),
            expanderParams,
            setExpanderParams,
            "contentlist-expander-param",
          )}
        </>
      )}
      {!legacy && (
        <div style={formRowStyle}>
          <label htmlFor="cl-item-filter">{message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.ITEM_FILTER)}</label>
          <select
            id="cl-item-filter"
            data-testid="contentlist-item-filter"
            value={selectFilterValue(itemFilterId, filterChoices, contentList)}
            disabled={saving || !filtersReady}
            onChange={(e) => {
              setItemFilterId(e.target.value);
              setDirty(true);
            }}
            onKeyDown={handleKeyDown}
          >
            <option value="">{NO_ITEM_FILTER_LABEL}</option>
            {filterOptions(itemFilterId, filterChoices, contentList).map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.name}
              </option>
            ))}
          </select>
          <p data-testid="contentlist-stored-item-filter">
            {message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.SAVED_ITEM_FILTER)}: {storedItemFilterLabel(contentList)}
          </p>
          {filtersNote && <p data-testid="contentlist-item-filter-note">{filtersNote}</p>}
        </div>
      )}
      {error && (
        <p style={errorStyle} role="alert">
          {error}
        </p>
      )}
      <div style={toolbarStyle}>
        <button
          type="button"
          style={primaryButtonStyle}
          data-testid="contentlist-save"
          disabled={saving}
          onClick={() => void handleSave()}
        >
          {message(MSG.PUBLISH_SAVE)}
        </button>
        <button type="button" style={buttonStyle} onClick={handleCancel}>
          {message(MSG.PUBLISH_BACK)}
        </button>
        {contentList?.contentListId && (
          <button
            type="button"
            data-testid="contentlist-delete"
            style={buttonStyle}
            disabled={saving}
            onClick={() => void handleDelete()}
          >
            {message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.DELETE)}
          </button>
        )}
      </div>
    </div>
  );
}

function filterOptions(
  selectedId: string,
  choices: ItemFilterChoice[],
  contentList: ContentListSummary | null,
): ItemFilterChoice[] {
  if (!selectedId || choices.some((choice) => choice.id === selectedId)) {
    return choices;
  }
  const name = contentList?.itemFilterName?.trim() || selectedId;
  return [...choices, { id: selectedId, name }];
}

function selectFilterValue(
  selectedId: string,
  choices: ItemFilterChoice[],
  contentList: ContentListSummary | null,
): string {
  if (!selectedId) {
    return "";
  }
  return filterOptions(selectedId, choices, contentList).some(
    (choice) => choice.id === selectedId,
  )
    ? selectedId
    : "";
}
