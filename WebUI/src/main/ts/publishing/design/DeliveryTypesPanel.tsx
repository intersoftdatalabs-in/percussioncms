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
import {
  listDeliveryTypes,
  type DeliveryTypeSummary,
} from "../../api/publishing/designApi";
import { message, MSG } from "../../i18n/message";
import { deliveryTypeAssemblyLabel } from "../deliveryTypeAssembly";
import { useDirtyForm } from "../dirtyFormContext";
import { usePublishingDialogs } from "../publishingDialogs";
import {
  buttonStyle,
  emptyStyle,
  errorStyle,
  formRowStyle,
  listItemStyle,
  listStyle,
  primaryButtonStyle,
  toolbarStyle,
} from "../publishing.styles";
import {
  closeDeliveryTypeMode,
  copyDeliveryTypeAction,
  deleteDeliveryTypeAction,
  openCopyDeliveryTypeMode,
  openCreateDeliveryTypeMode,
  openDescribeDeliveryTypeMode,
  openEditDeliveryTypeMode,
  openRenameDeliveryTypeMode,
  openSetAssemblyDeliveryTypeMode,
  openSetBeanDeliveryTypeMode,
  renameDeliveryTypeAction,
  saveDeliveryTypeAction,
  saveDeliveryTypeAssemblyAction,
  saveDeliveryTypeBeanAction,
  saveDeliveryTypeDescriptionAction,
  type DeliveryTypePanelSetters,
} from "./deliveryTypePanelActions";

interface DeliveryTypeInfoLineData {
  label: string;
  testId: string;
  value: string | undefined;
}

function DeliveryTypeFormError({
  error,
}: {
  error: string | null;
}): React.ReactElement | null {
  if (!error) {
    return null;
  }
  return (
    <p style={errorStyle} role="alert">
      {error}
    </p>
  );
}

function DeliveryTypeInfoLine({
  label,
  testId,
  value,
}: DeliveryTypeInfoLineData): React.ReactElement {
  return (
    <p>
      {label}:{" "}
      <span data-testid={testId}>{value ?? ""}</span>
    </p>
  );
}

interface DeliveryTypeFormToolbarProps {
  submitTestId: string;
  submitLabel: string;
  cancelTestId?: string;
  cancelLabel: string;
  saving: boolean;
  disableCancel: boolean;
  onSubmit: () => void;
  onCancel: () => void;
}

function DeliveryTypeFormToolbar({
  submitTestId,
  submitLabel,
  cancelTestId,
  cancelLabel,
  saving,
  disableCancel,
  onSubmit,
  onCancel,
}: DeliveryTypeFormToolbarProps): React.ReactElement {
  return (
    <div style={toolbarStyle}>
      <button
        type="button"
        style={primaryButtonStyle}
        data-testid={submitTestId}
        disabled={saving}
        onClick={onSubmit}
      >
        {submitLabel}
      </button>
      <button
        type="button"
        style={buttonStyle}
        data-testid={cancelTestId}
        disabled={disableCancel ? saving : undefined}
        onClick={onCancel}
      >
        {cancelLabel}
      </button>
    </div>
  );
}

interface DeliveryTypeTextFieldFormProps {
  testId: string;
  heading: string;
  infoLines: DeliveryTypeInfoLineData[];
  sourceName?: string;
  sourceId?: string | number;
  inputId: string;
  inputLabel: string;
  value: string;
  submitTestId: string;
  submitLabel: string;
  cancelTestId: string;
  error: string | null;
  saving: boolean;
  onValueChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

function DeliveryTypeTextFieldForm({
  testId,
  heading,
  infoLines,
  sourceName,
  sourceId,
  inputId,
  inputLabel,
  value,
  submitTestId,
  submitLabel,
  cancelTestId,
  error,
  saving,
  onValueChange,
  onSubmit,
  onCancel,
}: DeliveryTypeTextFieldFormProps): React.ReactElement {
  return (
    <div data-testid={testId}>
      <h3>{heading}</h3>
      {sourceId !== undefined && (
        <p>{message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.SOURCE)}: {sourceName ?? sourceId}</p>
      )}
      {infoLines.map((line) => (
        <DeliveryTypeInfoLine key={line.testId} {...line} />
      ))}
      <div style={formRowStyle}>
        <label htmlFor={inputId}>{inputLabel}</label>
        <input
          id={inputId}
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
        />
      </div>
      <DeliveryTypeFormError error={error} />
      <DeliveryTypeFormToolbar
        submitTestId={submitTestId}
        submitLabel={submitLabel}
        cancelTestId={cancelTestId}
        cancelLabel={message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.CANCEL)}
        saving={saving}
        disableCancel={true}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    </div>
  );
}

interface DeliveryTypeAssemblyFormProps {
  item: DeliveryTypeSummary;
  assemblyFlag: boolean;
  error: string | null;
  saving: boolean;
  onFlagChange: (checked: boolean) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

function DeliveryTypeAssemblyForm({
  item,
  assemblyFlag,
  error,
  saving,
  onFlagChange,
  onSubmit,
  onCancel,
}: DeliveryTypeAssemblyFormProps): React.ReactElement {
  return (
    <div data-testid="delivery-type-assembly-form">
      <h3>{message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.UNPUBLISH_ASSEMBLY_HEADING)}</h3>
      <DeliveryTypeInfoLine
        label={message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.NAME)}
        testId="delivery-type-assembly-form-name"
        value={item.name}
      />
      <DeliveryTypeInfoLine
        label={message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.BEAN_NAME)}
        testId="delivery-type-assembly-form-bean"
        value={item.beanName}
      />
      <DeliveryTypeInfoLine
        label={message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.DESCRIPTION)}
        testId="delivery-type-assembly-form-description"
        value={item.description}
      />
      <div style={formRowStyle}>
        <label htmlFor="delivery-type-assembly-flag">
          <input
            id="delivery-type-assembly-flag"
            type="checkbox"
            data-testid="delivery-type-assembly-flag"
            checked={assemblyFlag}
            onChange={(e) => onFlagChange(e.target.checked)}
          />{" "}
          {message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.UNPUBLISHING_REQUIRES_ASSEMBLY)}
        </label>
      </div>
      <DeliveryTypeFormError error={error} />
      <DeliveryTypeFormToolbar
        submitTestId="delivery-type-assembly-submit"
        submitLabel={message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.SAVE_ASSEMBLY)}
        cancelTestId="delivery-type-assembly-cancel"
        cancelLabel={message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.CANCEL)}
        saving={saving}
        disableCancel={true}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    </div>
  );
}

interface DeliveryTypeEditorFormProps {
  editingItem: DeliveryTypeSummary | null;
  name: string;
  beanName: string;
  description: string;
  error: string | null;
  saving: boolean;
  onNameChange: (value: string) => void;
  onBeanNameChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

function DeliveryTypeEditorForm({
  editingItem,
  name,
  beanName,
  description,
  error,
  saving,
  onNameChange,
  onBeanNameChange,
  onDescriptionChange,
  onSubmit,
  onCancel,
}: DeliveryTypeEditorFormProps): React.ReactElement {
  return (
    <div data-testid="delivery-type-editor">
      <h3>
        {editingItem
          ? message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.EDIT_DELIVERY_TYPE)
          : message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.ADD_DELIVERY_TYPE)}
      </h3>
      <div style={formRowStyle}>
        <label htmlFor="dt-name">* {message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.NAME)}</label>
        <input
          id="dt-name"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
        />
      </div>
      <div style={formRowStyle}>
        <label htmlFor="dt-bean">* {message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.BEAN_NAME)}</label>
        <input
          id="dt-bean"
          value={beanName}
          onChange={(e) => onBeanNameChange(e.target.value)}
        />
      </div>
      <div style={formRowStyle}>
        <label htmlFor="dt-desc">{message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.DESCRIPTION)}</label>
        <input
          id="dt-desc"
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
        />
      </div>
      <DeliveryTypeFormError error={error} />
      <DeliveryTypeFormToolbar
        submitTestId="delivery-type-save"
        submitLabel={message(MSG.PUBLISH_SAVE)}
        cancelLabel={message(MSG.PUBLISH_BACK)}
        saving={saving}
        disableCancel={false}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />
    </div>
  );
}

interface DeliveryTypeListProps {
  dialogsElement: React.ReactNode;
  items: DeliveryTypeSummary[];
  loading: boolean;
  error: string | null;
  saving: boolean;
  onAdd: () => void;
  onRefresh: () => void;
  onEdit: (item: DeliveryTypeSummary) => void;
  onRename: (item: DeliveryTypeSummary) => void;
  onDescribe: (item: DeliveryTypeSummary) => void;
  onSetBean: (item: DeliveryTypeSummary) => void;
  onSetAssembly: (item: DeliveryTypeSummary) => void;
  onCopy: (item: DeliveryTypeSummary) => void;
  onDelete: (id: string | number) => void;
}

function DeliveryTypeList({
  dialogsElement,
  items,
  loading,
  error,
  saving,
  onAdd,
  onRefresh,
  onEdit,
  onRename,
  onDescribe,
  onSetBean,
  onSetAssembly,
  onCopy,
  onDelete,
}: DeliveryTypeListProps): React.ReactElement {
  return (
    <div data-testid="delivery-types-panel">
      {dialogsElement}
      <div style={toolbarStyle}>
        <button
          type="button"
          style={buttonStyle}
          data-testid="design-add-delivery-type"
          onClick={onAdd}
        >
          {message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.ADD)}
        </button>
        <button type="button" style={buttonStyle} onClick={onRefresh}>
          {message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.REFRESH)}
        </button>
      </div>
      {loading && <p>{message(MSG.PUBLISH_LOADING)}</p>}
      <DeliveryTypeFormError error={error} />
      {!loading && items.length === 0 && (
        <p style={emptyStyle}>{message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.EMPTY)}</p>
      )}
      <ul style={listStyle}>
        {items.map((t) => (
          <li key={t.deliveryTypeId ?? t.name} style={listItemStyle}>
            <button type="button" style={buttonStyle} onClick={() => onEdit(t)}>
              {t.name}
            </button>
            <span
              style={{ color: "#666" }}
              data-testid={
                t.deliveryTypeId ? `delivery-type-bean-${t.deliveryTypeId}` : undefined
              }
            >
              {t.beanName}
            </span>
            <span
              data-testid={
                t.deliveryTypeId
                  ? `delivery-type-description-${t.deliveryTypeId}`
                  : undefined
              }
            >
              {t.description ?? ""}
            </span>
            <span
              data-testid={
                t.deliveryTypeId ? `delivery-type-assembly-${t.deliveryTypeId}` : undefined
              }
            >
              {deliveryTypeAssemblyLabel(t)}
            </span>
            {t.deliveryTypeId && (
              <>
                <button
                  type="button"
                  style={buttonStyle}
                  data-testid="delivery-type-rename"
                  onClick={() => onRename(t)}
                >
                  {message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.RENAME)}
                </button>
                <button
                  type="button"
                  style={buttonStyle}
                  data-testid="delivery-type-describe"
                  onClick={() => onDescribe(t)}
                >
                  {message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.DESCRIPTION)}
                </button>
                <button
                  type="button"
                  style={buttonStyle}
                  data-testid="delivery-type-set-bean"
                  onClick={() => onSetBean(t)}
                >
                  {message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.BEAN_NAME)}
                </button>
                <button
                  type="button"
                  style={buttonStyle}
                  data-testid="delivery-type-set-assembly"
                  onClick={() => onSetAssembly(t)}
                >
                  {message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.UNPUBLISH_ASSEMBLY)}
                </button>
                <button
                  type="button"
                  style={buttonStyle}
                  data-testid="delivery-type-copy"
                  onClick={() => onCopy(t)}
                >
                  {message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.COPY)}
                </button>
                <button
                  type="button"
                  style={buttonStyle}
                  data-testid="delivery-type-delete"
                  disabled={saving}
                  onClick={() => onDelete(t.deliveryTypeId!)}
                >
                  {message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.DELETE)}
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DeliveryTypesPanel(): React.ReactElement {
  const dialogs = usePublishingDialogs("publish-delivery-type-confirm");
  const [items, setItems] = useState<DeliveryTypeSummary[]>([]);
  const [editing, setEditing] = useState<DeliveryTypeSummary | null>(null);
  const [creating, setCreating] = useState(false);
  const [copying, setCopying] = useState<DeliveryTypeSummary | null>(null);
  const [copyName, setCopyName] = useState("");
  const [renaming, setRenaming] = useState<DeliveryTypeSummary | null>(null);
  const [renameName, setRenameName] = useState("");
  const [describing, setDescribing] = useState<DeliveryTypeSummary | null>(null);
  const [describeText, setDescribeText] = useState("");
  const [beanEditing, setBeanEditing] = useState<DeliveryTypeSummary | null>(null);
  const [beanText, setBeanText] = useState("");
  const [assemblyEditing, setAssemblyEditing] = useState<DeliveryTypeSummary | null>(null);
  const [assemblyFlag, setAssemblyFlag] = useState(false);
  const [name, setName] = useState("");
  const [beanName, setBeanName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { setDirty, confirmIfDirty } = useDirtyForm();

  const setters: DeliveryTypePanelSetters = {
    setItems,
    setCreating,
    setEditing,
    setCopying,
    setRenaming,
    setDescribing,
    setBeanEditing,
    setAssemblyEditing,
    setCopyName,
    setRenameName,
    setDescribeText,
    setBeanText,
    setAssemblyFlag,
    setName,
    setBeanName,
    setDescription,
    setError,
    setSaving,
    setDirty,
  };

  function reload(): void {
    setLoading(true);
    listDeliveryTypes()
      .then(setItems)
      .catch(() => setError(message(MSG.PUBLISH_ERROR)))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    reload();
  }, []);

  function openCreate(): void {
    openCreateDeliveryTypeMode(setters);
  }

  function openCopy(item: DeliveryTypeSummary): void {
    openCopyDeliveryTypeMode(item, setters);
  }

  function closeCopy(): Promise<void> {
    return closeDeliveryTypeMode({
      saving,
      confirmIfDirty,
      onConfirmed: () => {
        setDirty(false);
        setError(null);
        setCopying(null);
      },
    });
  }

  function openRename(item: DeliveryTypeSummary): void {
    openRenameDeliveryTypeMode(item, setters);
  }

  function closeRename(): Promise<void> {
    return closeDeliveryTypeMode({
      saving,
      confirmIfDirty,
      onConfirmed: () => {
        setDirty(false);
        setError(null);
        setRenaming(null);
      },
    });
  }

  function openDescribe(item: DeliveryTypeSummary): void {
    openDescribeDeliveryTypeMode(item, setters);
  }

  function closeDescribe(): Promise<void> {
    return closeDeliveryTypeMode({
      saving,
      confirmIfDirty,
      onConfirmed: () => {
        setDirty(false);
        setError(null);
        setDescribing(null);
      },
    });
  }

  function openSetBean(item: DeliveryTypeSummary): void {
    openSetBeanDeliveryTypeMode(item, setters);
  }

  function closeSetBean(): Promise<void> {
    return closeDeliveryTypeMode({
      saving,
      confirmIfDirty,
      onConfirmed: () => {
        setDirty(false);
        setError(null);
        setBeanEditing(null);
      },
    });
  }

  function openSetAssembly(item: DeliveryTypeSummary): void {
    openSetAssemblyDeliveryTypeMode(item, setters);
  }

  function closeSetAssembly(): Promise<void> {
    return closeDeliveryTypeMode({
      saving,
      confirmIfDirty,
      onConfirmed: () => {
        setDirty(false);
        setError(null);
        setAssemblyEditing(null);
      },
    });
  }

  function openEdit(item: DeliveryTypeSummary): void {
    openEditDeliveryTypeMode(item, setters);
  }

  function closeEditor(): Promise<void> {
    return closeDeliveryTypeMode({
      saving,
      skipSavingGuard: true,
      confirmIfDirty,
      onConfirmed: () => {
        setDirty(false);
        setCreating(false);
        setEditing(null);
        setRenaming(null);
        setDescribing(null);
        setBeanEditing(null);
        setAssemblyEditing(null);
      },
    });
  }

  function save(): Promise<void> {
    return saveDeliveryTypeAction({
      editing,
      name,
      beanName,
      description,
      setters,
      reload,
    });
  }

  function copyType(): Promise<void> {
    return copyDeliveryTypeAction({ copying, saving, copyName, items, setters });
  }

  function renameType(): Promise<void> {
    return renameDeliveryTypeAction({ renaming, saving, renameName, items, setters });
  }

  function saveDescription(): Promise<void> {
    return saveDeliveryTypeDescriptionAction({
      describing,
      saving,
      describeText,
      items,
      setters,
    });
  }

  function saveBean(): Promise<void> {
    return saveDeliveryTypeBeanAction({ beanEditing, saving, beanText, items, setters });
  }

  function saveAssembly(): Promise<void> {
    return saveDeliveryTypeAssemblyAction({
      assemblyEditing,
      saving,
      assemblyFlag,
      items,
      setters,
    });
  }

  function remove(id: string | number): Promise<void> {
    return deleteDeliveryTypeAction({
      id,
      saving,
      items,
      setters,
      confirmDelete: () =>
        dialogs.confirm(message(MSG.PUBLISH_CONFIRM_DELETE_DESIGN)),
    });
  }

  if (assemblyEditing) {
    return (
      <DeliveryTypeAssemblyForm
        item={assemblyEditing}
        assemblyFlag={assemblyFlag}
        error={error}
        saving={saving}
        onFlagChange={(checked) => {
          setAssemblyFlag(checked);
          setDirty(true);
        }}
        onSubmit={() => void saveAssembly()}
        onCancel={closeSetAssembly}
      />
    );
  }

  if (beanEditing) {
    return (
      <DeliveryTypeTextFieldForm
        testId="delivery-type-bean-form"
        heading={message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.BEAN_NAME_HEADING)}
        infoLines={[
          { label: message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.NAME), testId: "delivery-type-bean-form-name", value: beanEditing.name },
          {
            label: message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.DESCRIPTION),
            testId: "delivery-type-bean-form-description",
            value: beanEditing.description,
          },
        ]}
        inputId="delivery-type-bean-name"
        inputLabel={`* ${message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.BEAN_NAME)}`}
        value={beanText}
        submitTestId="delivery-type-bean-submit"
        submitLabel={message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.SAVE_BEAN_NAME)}
        cancelTestId="delivery-type-bean-cancel"
        error={error}
        saving={saving}
        onValueChange={(value) => {
          setBeanText(value);
          setDirty(true);
        }}
        onSubmit={() => void saveBean()}
        onCancel={closeSetBean}
      />
    );
  }

  if (describing) {
    return (
      <DeliveryTypeTextFieldForm
        testId="delivery-type-describe-form"
        heading={message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.DESCRIPTION_HEADING)}
        infoLines={[
          { label: message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.NAME), testId: "delivery-type-describe-name", value: describing.name },
          {
            label: message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.BEAN_NAME),
            testId: "delivery-type-describe-bean",
            value: describing.beanName,
          },
        ]}
        inputId="delivery-type-describe-description"
        inputLabel={message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.DESCRIPTION)}
        value={describeText}
        submitTestId="delivery-type-describe-submit"
        submitLabel={message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.SAVE_DESCRIPTION)}
        cancelTestId="delivery-type-describe-cancel"
        error={error}
        saving={saving}
        onValueChange={(value) => {
          setDescribeText(value);
          setDirty(true);
        }}
        onSubmit={() => void saveDescription()}
        onCancel={closeDescribe}
      />
    );
  }

  if (renaming) {
    return (
      <DeliveryTypeTextFieldForm
        testId="delivery-type-rename-form"
        heading={message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.RENAME_DELIVERY_TYPE)}
        infoLines={[
          {
            label: message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.BEAN_NAME),
            testId: "delivery-type-rename-bean",
            value: renaming.beanName,
          },
          {
            label: message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.DESCRIPTION),
            testId: "delivery-type-rename-description",
            value: renaming.description,
          },
        ]}
        inputId="delivery-type-rename-name"
        inputLabel={`* ${message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.NAME)}`}
        value={renameName}
        submitTestId="delivery-type-rename-submit"
        submitLabel={message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.RENAME_DELIVERY_TYPE)}
        cancelTestId="delivery-type-rename-cancel"
        error={error}
        saving={saving}
        onValueChange={(value) => {
          setRenameName(value);
          setDirty(true);
        }}
        onSubmit={() => void renameType()}
        onCancel={closeRename}
      />
    );
  }

  if (copying) {
    return (
      <DeliveryTypeTextFieldForm
        testId="delivery-type-copy-form"
        heading={message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.COPY_DELIVERY_TYPE)}
        infoLines={[
          {
            label: message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.BEAN_NAME),
            testId: "delivery-type-copy-bean",
            value: copying.beanName,
          },
          {
            label: message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.DESCRIPTION),
            testId: "delivery-type-copy-description",
            value: copying.description,
          },
        ]}
        sourceName={copying.name}
        sourceId={copying.deliveryTypeId}
        inputId="delivery-type-copy-name"
        inputLabel={`* ${message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.NEW_NAME)}`}
        value={copyName}
        submitTestId="delivery-type-copy-submit"
        submitLabel={message(MSG.PUBLISH.DESIGN.DELIVERY_TYPES.COPY_DELIVERY_TYPE)}
        cancelTestId="delivery-type-copy-cancel"
        error={error}
        saving={saving}
        onValueChange={(value) => {
          setCopyName(value);
          setDirty(true);
        }}
        onSubmit={() => void copyType()}
        onCancel={closeCopy}
      />
    );
  }

  if (creating || editing) {
    return (
      <DeliveryTypeEditorForm
        editingItem={editing}
        name={name}
        beanName={beanName}
        description={description}
        error={error}
        saving={saving}
        onNameChange={(value) => {
          setName(value);
          setDirty(true);
        }}
        onBeanNameChange={(value) => {
          setBeanName(value);
          setDirty(true);
        }}
        onDescriptionChange={(value) => {
          setDescription(value);
          setDirty(true);
        }}
        onSubmit={() => void save()}
        onCancel={closeEditor}
      />
    );
  }

  return (
    <DeliveryTypeList
      dialogsElement={dialogs.element}
      items={items}
      loading={loading}
      error={error}
      saving={saving}
      onAdd={openCreate}
      onRefresh={reload}
      onEdit={openEdit}
      onRename={openRename}
      onDescribe={openDescribe}
      onSetBean={openSetBean}
      onSetAssembly={openSetAssembly}
      onCopy={openCopy}
      onDelete={(id) => void remove(id)}
    />
  );
}
