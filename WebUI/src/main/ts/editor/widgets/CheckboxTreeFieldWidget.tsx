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

import React, { useEffect, useMemo, useState } from "react";
import { message } from "../../i18n/message";
import type { CategoryNode } from "../../workflowAdmin/category/CategoriesSection";
import {
  orderedCheckboxTreeValue,
  parseCheckboxTreeValue,
} from "../checkboxTreeField";
import { EDITOR_MSG } from "../messages";
import styles from "../EditorHost.module.css";

export interface CheckboxTreeFieldWidgetProps {
  name: string;
  /** Semicolon-delimited selected category node ids (legacy applet format). */
  value: string;
  readOnly: boolean;
  invalid?: boolean;
  describedById?: string;
  required?: boolean;
  /** DOM id of the row's visible label text (group naming). */
  labelledById?: string;
  onChange: (value: string) => void;
  /** Taxonomy tree loader; the host binds it with a stable identity. */
  loadTree: () => Promise<CategoryNode[]>;
}

/**
 * Taxonomy tree widget for {@code sys_CheckBoxTree} / {@code sys_CheckBoxTreeJS}
 * (#8341, parent #4530). Renders the category tree from the category-management
 * REST surface with one checkbox per selectable node, and keeps the legacy
 * semicolon-delimited node-id value format so stored content round-trips.
 * A failed load degrades to a plain text input instead of hiding the value.
 */
export function CheckboxTreeFieldWidget({
  name,
  value,
  readOnly,
  invalid,
  describedById,
  required,
  labelledById,
  onChange,
  loadTree,
}: CheckboxTreeFieldWidgetProps): React.ReactElement {
  const [nodes, setNodes] = useState<CategoryNode[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    setFailed(false);
    void loadTree()
      .then((list) => {
        if (!cancelled) {
          setNodes(list);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNodes([]);
          setFailed(true);
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadTree]);

  const selected = useMemo(() => new Set(parseCheckboxTreeValue(value)), [value]);

  const toggle = (id: string): void => {
    if (readOnly || id === "") {
      return;
    }
    const next = new Set(selected);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    onChange(orderedCheckboxTreeValue(nodes, next));
  };

  if (!loaded) {
    return (
      <div className={styles.linkRow}>
        <input
          className={`${styles.input} ${styles.readonly}`}
          data-testid={`editor-field-${name}`}
          data-editor-kind="checkboxtree"
          name={name}
          value={value}
          disabled
          aria-busy="true"
          aria-labelledby={labelledById}
          aria-describedby={describedById}
          readOnly
        />
        <span className={styles.status} role="status">
          {message(EDITOR_MSG.CHECKBOXTREE_LOADING)}
        </span>
      </div>
    );
  }

  if (failed) {
    return (
      <div className={styles.linkRow}>
        <input
          className={styles.input}
          data-testid={`editor-field-${name}`}
          data-editor-kind="checkboxtree"
          data-editor-tree-failed="true"
          name={name}
          value={value}
          readOnly={readOnly}
          aria-invalid={invalid ? true : undefined}
          aria-required={required ? true : undefined}
          aria-labelledby={labelledById}
          aria-describedby={describedById}
          onChange={(e) => onChange(e.target.value)}
        />
        <span className={styles.status} role="alert">
          {message(EDITOR_MSG.CHECKBOXTREE_LOAD_FAILED)}
        </span>
      </div>
    );
  }

  const renderNode = (node: CategoryNode, depth: number): React.ReactElement => (
    <li
      key={node.id !== "" ? node.id : `${depth}:${node.title}`}
      className={styles.checkboxTreeItem}
    >
      <label
        className={styles.checkboxTreeLabel}
        style={{ paddingInlineStart: `${depth * 16}px` }}
      >
        <input
          type="checkbox"
          disabled={readOnly || !node.selectable}
          checked={node.selectable && selected.has(node.id)}
          data-testid={`editor-checkboxtree-${name}-${node.id || node.title}`}
          onChange={() => toggle(node.id)}
        />
        <span>{node.title}</span>
      </label>
      {node.childNodes.length > 0 ? (
        <ul className={styles.checkboxTreeList}>
          {node.childNodes.map((child) => renderNode(child, depth + 1))}
        </ul>
      ) : null}
    </li>
  );

  const hasSelectable = treeHasSelectable(nodes);

  return (
    <div
      className={styles.checkboxTree}
      role="group"
      aria-label={labelledById ? undefined : message(EDITOR_MSG.CHECKBOXTREE_GROUP)}
      aria-labelledby={labelledById}
      aria-describedby={describedById}
      aria-invalid={invalid ? true : undefined}
      data-testid={`editor-field-${name}`}
      data-editor-kind="checkboxtree"
    >
      {hasSelectable ? (
        <ul className={styles.checkboxTreeList}>
          {nodes.map((node) => renderNode(node, 0))}
        </ul>
      ) : (
        <span className={styles.status}>{message(EDITOR_MSG.CHECKBOXTREE_EMPTY)}</span>
      )}
    </div>
  );
}

/** True when the tree has at least one selectable node at any depth. */
function treeHasSelectable(nodes: readonly CategoryNode[]): boolean {
  return nodes.some(
    (node) => node.selectable || treeHasSelectable(node.childNodes),
  );
}
