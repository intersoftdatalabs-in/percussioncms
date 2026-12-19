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

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatApiError, isSessionRedirectError } from "../../api/client";
import {
  buildPackageArchive,
  downloadPackageArchive,
  fetchBuilderObjectTypes,
  fetchBuilderObjects,
  resolveBuilderDependencies,
  type PackageBuilderBuildSpec,
  type PackageBuilderDependencyPreview,
  type PackageBuilderObject,
  type PackageBuilderObjectType,
  type PackageBuilderSelection,
} from "../../api/packages";
import { message } from "../../i18n/message";
import { ADMIN_MSG } from "../messages";
import styles from "./PackagesSection.module.css";

interface BuilderFeedback {
  kind: "success" | "error";
  text: string;
}

const OBJECT_SEPARATOR = "\u0000";

function selectionKey(objectType: string, objectId: string): string {
  return `${objectType}${OBJECT_SEPARATOR}${objectId}`;
}

function toSelection(object: PackageBuilderObject): PackageBuilderSelection {
  return { type: object.objectType, id: object.objectId };
}

function formatBuilderMessage(
  template: string,
  ...args: (string | number)[]
): string {
  let out = template;
  for (let i = 0; i < args.length; i += 1) {
    out = out.replace(`{${i}}`, String(args[i]));
  }
  return out;
}

/**
 * Package Builder (#8549): author a new .ppkg archive from selected CMS design
 * objects with a dependency preview and archive download.
 */
export const PackageBuilderView: React.FC = () => {
  const [types, setTypes] = useState<PackageBuilderObjectType[]>([]);
  const [typesLoading, setTypesLoading] = useState<boolean>(true);
  const [typesError, setTypesError] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<string>("");

  const [objects, setObjects] = useState<PackageBuilderObject[]>([]);
  const [objectsLoading, setObjectsLoading] = useState<boolean>(false);
  const [objectsError, setObjectsError] = useState<string | null>(null);
  const [objectFilter, setObjectFilter] = useState<string>("");

  const [selected, setSelected] = useState<PackageBuilderObject[]>([]);
  const [name, setName] = useState<string>("");
  const [publisher, setPublisher] = useState<string>("");
  const [version, setVersion] = useState<string>("1.0.0");
  const [description, setDescription] = useState<string>("");

  const [preview, setPreview] =
    useState<PackageBuilderDependencyPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState<boolean>(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [building, setBuilding] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<BuilderFeedback | null>(null);

  const mountedRef = useRef<boolean>(true);
  const objectsRequestIdRef = useRef<number>(0);
  const previewRequestIdRef = useRef<number>(0);

  const loadTypes = useCallback(async () => {
    setTypesLoading(true);
    setTypesError(null);
    try {
      const loaded = await fetchBuilderObjectTypes();
      if (!mountedRef.current) {
        return;
      }
      setTypes(loaded);
      setSelectedType((prev) => {
        if (prev && loaded.some((t) => t.objectType === prev)) {
          return prev;
        }
        return loaded.length > 0 ? loaded[0].objectType : "";
      });
    } catch (err) {
      if (isSessionRedirectError(err) || !mountedRef.current) {
        return;
      }
      setTypesError(
        formatApiError(err, message(ADMIN_MSG.PKG_BUILDER_TYPES_ERROR)),
      );
    } finally {
      if (mountedRef.current) {
        setTypesLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadTypes();
    return () => {
      mountedRef.current = false;
    };
  }, [loadTypes]);

  useEffect(() => {
    if (!selectedType) {
      setObjects([]);
      return;
    }
    const reqId = objectsRequestIdRef.current + 1;
    objectsRequestIdRef.current = reqId;
    setObjectsLoading(true);
    setObjectsError(null);
    setObjectFilter("");
    void fetchBuilderObjects(selectedType)
      .then((shown) => {
        if (!mountedRef.current || objectsRequestIdRef.current !== reqId) {
          return;
        }
        setObjects(shown);
      })
      .catch((err) => {
        if (
          isSessionRedirectError(err) ||
          !mountedRef.current ||
          objectsRequestIdRef.current !== reqId
        ) {
          return;
        }
        setObjects([]);
        setObjectsError(
          formatApiError(err, message(ADMIN_MSG.PKG_BUILDER_OBJECTS_ERROR)),
        );
      })
      .finally(() => {
        if (mountedRef.current && objectsRequestIdRef.current === reqId) {
          setObjectsLoading(false);
        }
      });
  }, [selectedType]);

  useEffect(() => {
    return () => {
      objectsRequestIdRef.current += 1;
      previewRequestIdRef.current += 1;
    };
  }, []);

  const selectedKeys = useMemo(
    () => new Set(selected.map((o) => selectionKey(o.objectType, o.objectId))),
    [selected],
  );

  const filteredObjects = useMemo(() => {
    const q = objectFilter.trim().toLowerCase();
    if (!q) {
      return objects;
    }
    return objects.filter(
      (obj) =>
        obj.displayName.toLowerCase().includes(q) ||
        obj.objectId.toLowerCase().includes(q),
    );
  }, [objects, objectFilter]);

  const clearPreview = useCallback(() => {
    previewRequestIdRef.current += 1;
    setPreview(null);
    setPreviewError(null);
    setPreviewLoading(false);
  }, []);

  const toggleObject = (obj: PackageBuilderObject) => {
    const key = selectionKey(obj.objectType, obj.objectId);
    setSelected((prev) =>
      prev.some((p) => selectionKey(p.objectType, p.objectId) === key)
        ? prev.filter((p) => selectionKey(p.objectType, p.objectId) !== key)
        : [...prev, obj],
    );
    clearPreview();
    setFeedback(null);
  };

  const removeSelected = (obj: PackageBuilderObject) => {
    const key = selectionKey(obj.objectType, obj.objectId);
    setSelected((prev) =>
      prev.filter((p) => selectionKey(p.objectType, p.objectId) !== key),
    );
    clearPreview();
    setFeedback(null);
  };

  const handlePreview = async () => {
    if (selected.length === 0) {
      setPreviewError(message(ADMIN_MSG.PKG_BUILDER_SELECTION_REQUIRED));
      return;
    }
    const reqId = previewRequestIdRef.current + 1;
    previewRequestIdRef.current = reqId;
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const result = await resolveBuilderDependencies(selected.map(toSelection));
      if (!mountedRef.current || previewRequestIdRef.current !== reqId) {
        return;
      }
      setPreview(result);
    } catch (err) {
      if (
        isSessionRedirectError(err) ||
        !mountedRef.current ||
        previewRequestIdRef.current !== reqId
      ) {
        return;
      }
      setPreview(null);
      setPreviewError(
        formatApiError(err, message(ADMIN_MSG.PKG_BUILDER_PREVIEW_FAILED)),
      );
    } finally {
      if (mountedRef.current && previewRequestIdRef.current === reqId) {
        setPreviewLoading(false);
      }
    }
  };

  const handleBuild = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFeedback({
        kind: "error",
        text: message(ADMIN_MSG.PKG_BUILDER_NAME_REQUIRED),
      });
      return;
    }
    if (selected.length === 0) {
      setFeedback({
        kind: "error",
        text: message(ADMIN_MSG.PKG_BUILDER_SELECTION_REQUIRED),
      });
      return;
    }
    setBuilding(true);
    setFeedback(null);
    try {
      const spec: PackageBuilderBuildSpec = {
        name: trimmedName,
        publisher: publisher.trim(),
        version: version.trim(),
        description: description.trim(),
        objects: selected.map(toSelection),
      };
      const downloaded = await buildPackageArchive(spec);
      if (!mountedRef.current) {
        return;
      }
      downloadPackageArchive(downloaded.bytes, downloaded.filename);
      setFeedback({
        kind: "success",
        text: formatBuilderMessage(
          message(ADMIN_MSG.PKG_BUILDER_BUILD_OK),
          downloaded.filename,
        ),
      });
    } catch (err) {
      if (isSessionRedirectError(err) || !mountedRef.current) {
        return;
      }
      setFeedback({
        kind: "error",
        text: formatApiError(err, message(ADMIN_MSG.PKG_BUILDER_BUILD_FAILED)),
      });
    } finally {
      if (mountedRef.current) {
        setBuilding(false);
      }
    }
  };

  const canBuild = name.trim().length > 0 && selected.length > 0 && !building;
  const canPreview = selected.length > 0 && !previewLoading && !building;

  return (
    <section
      className={styles.builderView}
      data-testid="perc-package-builder"
      aria-labelledby="package-builder-heading"
    >
      <div className={styles.header}>
        <h3 id="package-builder-heading">
          {message(ADMIN_MSG.PKG_SUBTAB_BUILDER)}
        </h3>
        <p className={styles.description}>
          {message(ADMIN_MSG.PKG_BUILDER_DESCRIPTION)}
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`${styles.banner} ${
            feedback.kind === "error"
              ? styles.bannerError
              : styles.bannerSuccess
          }`}
          data-testid="builder-feedback"
        >
          <span className={styles.bannerText}>{feedback.text}</span>
          <button
            type="button"
            className={styles.btn}
            onClick={() => setFeedback(null)}
            data-testid="builder-feedback-dismiss"
          >
            {message(ADMIN_MSG.PKG_DISMISS)}
          </button>
        </div>
      )}

      <fieldset className={styles.builderCard}>
        <legend>{message(ADMIN_MSG.PKG_BUILDER_METADATA_HEADING)}</legend>
        <div className={styles.builderGrid}>
          <div className={styles.fieldGroup}>
            <label htmlFor="builder-name-input">
              {message(ADMIN_MSG.PKG_BUILDER_NAME)}
            </label>
            <input
              id="builder-name-input"
              className={styles.filterInput}
              type="text"
              value={name}
              placeholder={message(ADMIN_MSG.PKG_BUILDER_NAME_PLACEHOLDER)}
              onChange={(e) => setName(e.target.value)}
              disabled={building}
              data-testid="builder-name-input"
            />
          </div>
          <div className={styles.fieldGroup}>
            <label htmlFor="builder-publisher-input">
              {message(ADMIN_MSG.PKG_BUILDER_PUBLISHER)}
            </label>
            <input
              id="builder-publisher-input"
              className={styles.filterInput}
              type="text"
              value={publisher}
              placeholder={message(ADMIN_MSG.PKG_BUILDER_PUBLISHER_PLACEHOLDER)}
              onChange={(e) => setPublisher(e.target.value)}
              disabled={building}
              data-testid="builder-publisher-input"
            />
          </div>
          <div className={styles.fieldGroup}>
            <label htmlFor="builder-version-input">
              {message(ADMIN_MSG.PKG_BUILDER_VERSION)}
            </label>
            <input
              id="builder-version-input"
              className={styles.filterInput}
              type="text"
              value={version}
              placeholder={message(ADMIN_MSG.PKG_BUILDER_VERSION_PLACEHOLDER)}
              onChange={(e) => setVersion(e.target.value)}
              disabled={building}
              data-testid="builder-version-input"
            />
          </div>
          <div className={`${styles.fieldGroup} ${styles.fieldGroupWide}`}>
            <label htmlFor="builder-description-input">
              {message(ADMIN_MSG.PKG_BUILDER_DESCRIPTION_LABEL)}
            </label>
            <textarea
              id="builder-description-input"
              className={styles.builderTextarea}
              value={description}
              rows={2}
              placeholder={message(
                ADMIN_MSG.PKG_BUILDER_DESCRIPTION_PLACEHOLDER,
              )}
              onChange={(e) => setDescription(e.target.value)}
              disabled={building}
              data-testid="builder-description-input"
            />
          </div>
        </div>
      </fieldset>

      <div className={styles.builderColumns}>
        <fieldset className={styles.builderCard}>
          <legend>{message(ADMIN_MSG.PKG_BUILDER_OBJECTS_HEADING)}</legend>
          <div className={styles.fieldGroup}>
            <label htmlFor="builder-type-select">
              {message(ADMIN_MSG.PKG_BUILDER_OBJECT_TYPE_LABEL)}
            </label>
            <select
              id="builder-type-select"
              className={styles.categorySelect}
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              disabled={typesLoading || types.length === 0 || building}
              data-testid="builder-type-select"
            >
              {typesLoading && (
                <option value="">
                  {message(ADMIN_MSG.PKG_BUILDER_TYPES_LOADING)}
                </option>
              )}
              {!typesLoading && types.length === 0 && (
                <option value="">
                  {message(ADMIN_MSG.PKG_BUILDER_OBJECT_TYPE_PLACEHOLDER)}
                </option>
              )}
              {types.map((type) => (
                <option key={type.objectType} value={type.objectType}>
                  {type.objectTypeName || type.objectType}
                </option>
              ))}
            </select>
          </div>
          {typesError && (
            <div
              role="alert"
              className={`${styles.banner} ${styles.bannerError}`}
              data-testid="builder-types-error"
            >
              {typesError}
            </div>
          )}
          <div className={styles.fieldGroup}>
            <label htmlFor="builder-object-filter">
              {message(ADMIN_MSG.PKG_BUILDER_OBJECT_FILTER_LABEL)}
            </label>
            <input
              id="builder-object-filter"
              className={styles.filterInput}
              type="search"
              value={objectFilter}
              placeholder={message(
                ADMIN_MSG.PKG_BUILDER_OBJECT_FILTER_PLACEHOLDER,
              )}
              onChange={(e) => setObjectFilter(e.target.value)}
              disabled={objectsLoading || building}
              data-testid="builder-object-filter"
            />
          </div>
          {objectsLoading && (
            <p role="status" data-testid="builder-objects-loading">
              {message(ADMIN_MSG.PKG_BUILDER_OBJECTS_LOADING)}
            </p>
          )}
          {!objectsLoading && objectsError && (
            <div
              role="alert"
              className={`${styles.banner} ${styles.bannerError}`}
              data-testid="builder-objects-error"
            >
              {objectsError}
            </div>
          )}
          {!objectsLoading && !objectsError && filteredObjects.length === 0 && (
            <p data-testid="builder-objects-empty">
              {message(ADMIN_MSG.PKG_BUILDER_OBJECTS_EMPTY)}
            </p>
          )}
          {!objectsLoading && !objectsError && filteredObjects.length > 0 && (
            <ul className={styles.objectList} data-testid="builder-object-list">
              {filteredObjects.map((obj) => {
                const key = selectionKey(obj.objectType, obj.objectId);
                const checked = selectedKeys.has(key);
                return (
                  <li key={key} className={styles.objectRow}>
                    <label>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleObject(obj)}
                        disabled={building}
                        aria-label={formatBuilderMessage(
                          message(ADMIN_MSG.PKG_BUILDER_SELECT_OBJECT),
                          obj.displayName,
                        )}
                        data-testid={`builder-object-checkbox-${obj.objectId}`}
                      />
                      <span>{obj.displayName}</span>
                      <span className={styles.objectId}>{obj.objectId}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </fieldset>

        <fieldset className={styles.builderCard}>
          <legend>
            {formatBuilderMessage(
              message(ADMIN_MSG.PKG_BUILDER_SELECTED_HEADING),
              selected.length,
            )}
          </legend>
          {selected.length === 0 ? (
            <p data-testid="builder-selected-empty">
              {message(ADMIN_MSG.PKG_BUILDER_SELECTED_EMPTY)}
            </p>
          ) : (
            <ul
              className={styles.selectedList}
              data-testid="builder-selected-list"
            >
              {selected.map((obj) => {
                const key = selectionKey(obj.objectType, obj.objectId);
                return (
                  <li
                    key={key}
                    className={styles.selectedItem}
                    data-testid={`builder-selected-${obj.objectType}-${obj.objectId}`}
                  >
                    <span className={styles.selectedText}>
                      <span>{obj.displayName}</span>
                      <span className={styles.objectId}>
                        {obj.objectTypeName} · {obj.objectId}
                      </span>
                    </span>
                    <button
                      type="button"
                      className={styles.btn}
                      disabled={building}
                      onClick={() => removeSelected(obj)}
                      aria-label={formatBuilderMessage(
                        message(ADMIN_MSG.PKG_BUILDER_REMOVE_SELECTED),
                        obj.displayName,
                      )}
                      data-testid={`builder-remove-${obj.objectType}-${obj.objectId}`}
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.btn}
              disabled={!canPreview}
              onClick={() => void handlePreview()}
              data-testid="builder-preview-btn"
            >
              {previewLoading
                ? message(ADMIN_MSG.PKG_BUILDER_PREVIEWING)
                : message(ADMIN_MSG.PKG_BUILDER_PREVIEW)}
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              disabled={!canBuild || previewLoading}
              onClick={() => void handleBuild()}
              data-testid="builder-build-btn"
            >
              {building
                ? message(ADMIN_MSG.PKG_BUILDER_BUILDING)
                : message(ADMIN_MSG.PKG_BUILDER_BUILD)}
            </button>
          </div>
        </fieldset>
      </div>

      <section
        className={styles.builderCard}
        aria-labelledby="builder-preview-heading"
        data-testid="builder-preview-panel"
      >
        <h3 id="builder-preview-heading">
          {message(ADMIN_MSG.PKG_BUILDER_PREVIEW_HEADING)}
        </h3>
        {previewLoading && (
          <p role="status" data-testid="builder-preview-loading">
            {message(ADMIN_MSG.PKG_BUILDER_PREVIEWING)}
          </p>
        )}
        {!previewLoading && previewError && (
          <div
            role="alert"
            className={`${styles.banner} ${styles.bannerError}`}
            data-testid="builder-preview-error"
          >
            {previewError}
          </div>
        )}
        {!previewLoading && !preview && !previewError && (
          <p data-testid="builder-preview-empty">
            {message(ADMIN_MSG.PKG_BUILDER_PREVIEW_EMPTY)}
          </p>
        )}
        {!previewLoading && preview && (
          <>
            <p data-testid="builder-preview-summary">
              {formatBuilderMessage(
                message(ADMIN_MSG.PKG_BUILDER_PREVIEW_SUMMARY),
                preview.resolved.length,
              )}
            </p>
            {preview.missing.length > 0 && (
              <div
                role="alert"
                className={`${styles.banner} ${styles.bannerError}`}
                data-testid="builder-preview-missing"
              >
                {formatBuilderMessage(
                  message(ADMIN_MSG.PKG_BUILDER_PREVIEW_MISSING),
                  preview.missing.map((m) => m.objectId).join(", "),
                )}
              </div>
            )}
            {preview.warnings.length > 0 && (
              <ul
                className={styles.warningsList}
                data-testid="builder-preview-warnings"
              >
                {preview.warnings.map((warning, idx) => (
                  <li key={`${warning}-${idx}`}>{warning}</li>
                ))}
              </ul>
            )}
            {preview.resolved.length > 0 && (
              <div className={styles.tableWrap}>
                <table
                  className={styles.table}
                  data-testid="builder-preview-table"
                >
                  <thead>
                    <tr>
                      <th scope="col">
                        {message(ADMIN_MSG.PKG_BUILDER_PREVIEW_COL_TYPE)}
                      </th>
                      <th scope="col">
                        {message(ADMIN_MSG.PKG_BUILDER_PREVIEW_COL_NAME)}
                      </th>
                      <th scope="col">
                        {message(ADMIN_MSG.PKG_BUILDER_PREVIEW_COL_DEPENDENCY)}
                      </th>
                      <th scope="col">
                        {message(ADMIN_MSG.PKG_BUILDER_PREVIEW_COL_INCLUDED)}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.resolved.map((dep) => (
                      <tr
                        key={selectionKey(dep.objectType, dep.dependencyId)}
                        data-testid={`builder-preview-row-${dep.objectType}-${dep.dependencyId}`}
                      >
                        <td>{dep.objectTypeName || dep.objectType}</td>
                        <td>
                          {dep.displayName}
                          <span className={styles.objectId}>
                            {dep.dependencyId}
                          </span>
                        </td>
                        <td>{dep.dependencyType}</td>
                        <td>
                          <span
                            className={
                              dep.included
                                ? `${styles.badge} ${styles.badgeSuccess}`
                                : `${styles.badge} ${styles.badgeNeutral}`
                            }
                          >
                            {dep.included
                              ? message(ADMIN_MSG.PKG_BUILDER_PREVIEW_INCLUDED_YES)
                              : message(ADMIN_MSG.PKG_BUILDER_PREVIEW_INCLUDED_NO)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>
    </section>
  );
};
